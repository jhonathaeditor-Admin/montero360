// Acumulador de quadros da cena-mestre (roda no Chromium sem tela, WebGL por software).
//
// Cada quadro final é a média de N passadas. A cada passada mudam:
//   - o deslocamento subpixel da câmera (antisserrilhado, sequência de Halton);
//   - a direção do sol dentro do disco solar (penumbra real, não um desfoque de sombra);
//   - uma direção do céu, amostrada no hemisfério, que entra como luz direcional COM sombra: a média dessas luzes é a
//     luz do céu com oclusão (cantos, beirais e o vão sob as coberturas das vagas escurecem como na fotografia);
//   - a posição da câmera no diafragma, quando há profundidade de campo (lente fina, plano de foco preservado).
// O resultado é linear (HDR) até a última etapa, que aplica exposição, curva AgX, sRGB e pontilhado contra faixas.
import * as THREE from 'three';

// O céu é somado com sombra pelas luzes amostradas; a irradiância difusa do mapa de ambiente (sem oclusão) é desligada
// aqui para não iluminar duas vezes. O mapa de ambiente continua valendo para os reflexos (vidro, metal).
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  '#ifndef IBL_DIFUSA\n#define IBL_DIFUSA 0.0\n#endif\n\t\t\tiblIrradiance += getIBLIrradiance( geometryNormal ) * IBL_DIFUSA;',
);

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

// Direções do hemisfério superior, uniformes em ângulo sólido, embaralhadas por uma rotação fixa por quadro.
function direcaoCeu(i, n, rot) {
  const u = (i + 0.5) / n, v = (halton(i + 1, 2) + rot) % 1;
  const z = 0.04 + 0.96 * u; // evita direções rasantes demais (sombras infinitas no horizonte)
  const r = Math.sqrt(1 - z * z), fi = 2 * Math.PI * v;
  return new THREE.Vector3(r * Math.cos(fi), z, r * Math.sin(fi)); // y para cima
}

const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Acumulador {
  constructor(renderer) {
    this.r = renderer;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
      .setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)));
    this.quad.frustumCulled = false;
    this.cenaQuad = new THREE.Scene(); this.cenaQuad.add(this.quad);
    this.camQuad = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.somar = new THREE.ShaderMaterial({
      uniforms: { tex: { value: null } }, vertexShader: VERT, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      fragmentShader: /* glsl */`uniform sampler2D tex; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tex, vUv); }`,
    });
    // Saída: desfaz a pré-multiplicação, aplica exposição, curva de tons e espaço de cor ao que é CENA; o fundo limpo do
    // tema entra depois, já em sRGB (não passa pela curva de tons — o branco do tema continua branco).
    this.saida = new THREE.ShaderMaterial({
      uniforms: { tex: { value: null }, n: { value: 1 }, vinheta: { value: 0 }, fundoTopo: { value: new THREE.Color() }, fundoBase: { value: new THREE.Color() } },
      vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: true, dithering: true,
      fragmentShader: /* glsl */`#include <common>
        #include <dithering_pars_fragment>
        uniform sampler2D tex; uniform float n; uniform float vinheta; uniform vec3 fundoTopo, fundoBase; varying vec2 vUv;
        void main(){
          vec4 s = texture2D(tex, vUv) / n;
          float a = clamp(s.a, 0.0, 1.0);
          vec3 c = a > 1e-4 ? s.rgb / a : vec3(0.0);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          vec3 f = mix(fundoBase, fundoTopo, smoothstep(0.0, 1.0, vUv.y));
          gl_FragColor.rgb = mix(f, gl_FragColor.rgb, a);
          vec2 d = vUv - 0.5; gl_FragColor.rgb *= 1.0 - vinheta * dot(d, d) * 1.6; // queda de luz da lente, discreta
          #include <dithering_fragment>
        }`,
    });
    this.alvos = null;
  }

  #alvos(l, a) {
    if (this.alvos && this.alvos.l === l && this.alvos.a === a) return this.alvos;
    this.alvos?.sub.dispose(); this.alvos?.soma.dispose();
    const op = { type: THREE.FloatType, depthBuffer: true, samples: 0 };
    this.alvos = { l, a, sub: new THREE.WebGLRenderTarget(l, a, { ...op, type: THREE.HalfFloatType }), soma: new THREE.WebGLRenderTarget(l, a, { ...op, depthBuffer: false }) };
    return this.alvos;
  }

  /**
   * Renderiza um quadro acumulado.
   * @param {THREE.Scene} cena
   * @param {THREE.PerspectiveCamera} cam  câmera já posicionada (posição, alvo, fov)
   * @param {object} o
   *   l, a          tamanho em pixels
   *   n             número de passadas (32 para quadros parados, 8–16 em movimento)
   *   sol           { luz: DirectionalLight, direcao: Vector3 (para o sol), raioDisco: rad }
   *   ceu           { luz: DirectionalLight, radiancia: (dir) => Color }  (intensidade já calculada por amostra)
   *   sombra        { centro: Vector3, raio: m }  caixa das sombras ajustada à tomada
   *   dof           { foco: m, abertura: m }  opcional
   *   desvio        [x, y] descentramento da lente em fração do quadro (como uma lente shift)
   *   exposicao, vinheta, rot (0..1, muda o padrão de amostras entre quadros de um vídeo para não "nadar")
   *   antesDaPassada(i, n, rot)  opcional: chamado no começo de cada passada (luzes de área das salas)
   */
  render(cena, cam, o) {
    const { l, a, n = 32 } = o;
    const { sub, soma } = this.#alvos(l, a);
    const r = this.r;
    r.setSize(l, a, false);
    r.setRenderTarget(soma); r.setClearColor(0x000000, 0); r.clear(true, true, true);
    const toneSalvo = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    const posBase = cam.position.clone(), quatBase = cam.quaternion.clone();
    const fPx = (a / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const rot = o.rot ?? 0;
    const desvio = o.desvio ?? [0, 0]; // descentramento de lente (shift), fração do quadro: verticais ficam verticais

    const ajustarSombra = (luz, dir) => {
      const c = o.sombra.centro?.isVector3 ? o.sombra.centro : new THREE.Vector3().fromArray(o.sombra.centro), R = o.sombra.raio; // chegadas.mjs: [x, y, z]
      luz.position.copy(c).addScaledVector(dir, R * 3);
      luz.target.position.copy(c); luz.target.updateMatrixWorld();
      Object.assign(luz.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: R * 0.5, far: R * 6 });
      luz.shadow.camera.updateProjectionMatrix();
      luz.shadow.needsUpdate = true;
    };

    for (let i = 0; i < n; i++) {
      // Luzes de área das salas (painéis de LED): a posição percorre o painel entre as passadas (sombra suave).
      o.antesDaPassada?.(i, n, rot);
      // Sol dentro do disco (amostragem por área, Halton 2/3).
      if (o.sol) {
        const { luz, direcao, raioDisco = 0.008 } = o.sol;
        const ang = 2 * Math.PI * ((halton(i + 1, 3) + rot) % 1), rr = raioDisco * Math.sqrt(halton(i + 1, 2));
        const t1 = new THREE.Vector3().crossVectors(direcao, new THREE.Vector3(0, 1, 0)).normalize();
        if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0);
        const t2 = new THREE.Vector3().crossVectors(direcao, t1).normalize();
        const d = direcao.clone().addScaledVector(t1, Math.cos(ang) * rr).addScaledVector(t2, Math.sin(ang) * rr).normalize();
        ajustarSombra(luz, d);
      }
      if (o.ceu) {
        const d = direcaoCeu(i, n, rot);
        const L = o.ceu.radiancia(d);
        o.ceu.luz.color.copy(L); o.ceu.luz.intensity = 2 * Math.PI;
        ajustarSombra(o.ceu.luz, d);
      }
      // Câmera: subpixel + diafragma.
      let ox = 0, oy = 0;
      cam.position.copy(posBase); cam.quaternion.copy(quatBase);
      if (o.dof && o.dof.abertura > 0) {
        const ang = 2 * Math.PI * ((halton(i + 1, 5) + rot) % 1), rr = o.dof.abertura * Math.sqrt(halton(i + 1, 7));
        const ax = Math.cos(ang) * rr, ay = Math.sin(ang) * rr;
        cam.position.add(new THREE.Vector3(ax, ay, 0).applyQuaternion(quatBase));
        ox -= ax * fPx / o.dof.foco; oy += ay * fPx / o.dof.foco;
      }
      ox += halton(i + 1, 2) - 0.5 + desvio[0] * l; oy += halton(i + 1, 3) - 0.5 + desvio[1] * a;
      cam.setViewOffset(l, a, ox, oy, l, a);
      cam.updateMatrixWorld();

      r.setRenderTarget(sub); r.setClearColor(0x000000, 0); r.clear();
      r.render(cena, cam);
      this.somar.uniforms.tex.value = sub.texture; this.quad.material = this.somar;
      r.setRenderTarget(soma); r.autoClear = false; r.render(this.cenaQuad, this.camQuad); r.autoClear = true;
    }
    cam.clearViewOffset(); cam.position.copy(posBase); cam.quaternion.copy(quatBase); cam.updateMatrixWorld();
    r.toneMapping = toneSalvo;
    r.toneMappingExposure = o.exposicao ?? 1;
    this.saida.uniforms.tex.value = soma.texture; this.saida.uniforms.n.value = n; this.saida.uniforms.vinheta.value = o.vinheta ?? 0.12;
    const [fTopo, fBase] = cena.userData.fundo ?? ['#000000', '#000000'];
    this.saida.uniforms.fundoTopo.value.set(fTopo).convertLinearToSRGB(); this.saida.uniforms.fundoBase.value.set(fBase).convertLinearToSRGB();
    this.quad.material = this.saida;
    r.setRenderTarget(null); r.render(this.cenaQuad, this.camQuad);
  }
}
