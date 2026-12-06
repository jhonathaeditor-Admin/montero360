// Exporta a cena-mestre (tema claro) para glTF binário, em metros, com os nomes estáveis das malhas e as câmeras
// nomeadas A–E (cam-A-aerea-…, cam-B-orbita-…, cam-C-percurso-…, cam-D-…, cam-E-…) — para abrir em Blender ou outro
// programa 3D e conferir a geometria fora deste pipeline. A fonte editável continua sendo o código (v2/js/cena/).
//   node scripts/cena360/exportar-glb.mjs   → saida/cena360/mestre/spazio-montero.glb
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirEstudio, RAIZ } from './estudio.mjs';

const SAIDA = join(RAIZ, 'saida/cena360/mestre');
mkdirSync(SAIDA, { recursive: true });
const e = await abrirEstudio({ largura: 640, altura: 360 });
await e.chamar('carregar', 'claro', 'condominio');
const b64 = await e.pagina.evaluate(async () => {
  const THREE = await import('three');
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const { pose } = await import('/app/js/cena/tomadas.mjs');
  const s = window.cena._estado;
  const raiz = new THREE.Group(); raiz.name = 'SpazioMontero';
  // só a geometria (luzes do acumulador e ajudantes ficam de fora)
  for (const filho of [...s.cena.children]) if (filho.isGroup || filho.isMesh) raiz.add(filho.clone(true));
  const cams = new THREE.Group(); cams.name = 'cameras';
  // Câmeras com função (briefing, seção 4B): A aérea de orientação · B órbita · C percurso a pé · D zonas (garagem,
  // lazer, área técnica) · E fachada selecionável e corte Manutenções → Obras. Mesmas poses do app e do render.
  const livre = (pos, alvo, fov) => ({ pos, alvo, fov });
  const lista = [
    ['A-aerea-paisagem', pose('orbita', 0, 'paisagem', 16 / 9), 16 / 9], ['A-aerea-retrato', pose('orbita', 0, 'retrato', 0.75), 0.75],
    ['B-orbita-090', pose('orbita', 0.25, 'paisagem', 16 / 9), 16 / 9], ['B-orbita-180', pose('orbita', 0.5, 'paisagem', 16 / 9), 16 / 9], ['B-orbita-270', pose('orbita', 0.75, 'paisagem', 16 / 9), 16 / 9],
    ['C-percurso-inicio', pose('percurso', 0), 16 / 9], ['C-percurso-meio', pose('percurso', 0.5), 16 / 9], ['C-percurso-fim', pose('percurso', 1), 16 / 9],
    ['C-explorar-fim-retrato', pose('explorar', 1, 'retrato', 0.75), 0.75],
    ['D-garagem-F18', pose('chegada-obras', 1, 'paisagem', 16 / 9), 16 / 9],
    ['D-lazer', livre([70, 1.6, -96], [74, 1, -80], 58), 16 / 9], ['D-area-tecnica', livre([64, 5, -24], [77, 2, -4], 50), 16 / 9],
    ['E-juridico-repouso', pose('juridico', 1, 'paisagem', 16 / 9), 16 / 9], ['E-fachada-B3-frente', pose('juridico-B3-frente', 1, 'paisagem', 16 / 9), 16 / 9],
    ['E-fachada-B4-fundos', pose('juridico-B4-fundos', 1, 'paisagem', 16 / 9), 16 / 9],
    ['E-obras-viga-close', pose('obras-revelar', 0, 'paisagem', 16 / 9), 16 / 9], ['E-obras-fileira', pose('obras-revelar', 1, 'paisagem', 16 / 9), 16 / 9],
  ];
  for (const [nome, p, aspecto] of lista) {
    const c = new THREE.PerspectiveCamera(p.fov, aspecto, p.perto ?? 0.1, p.longe ?? 3000);
    c.name = `cam-${nome}`; c.position.fromArray(p.pos); c.lookAt(new THREE.Vector3().fromArray(p.alvo));
    cams.add(c);
  }
  raiz.add(cams);
  const buf = await new GLTFExporter().parseAsync(raiz, { binary: true, onlyVisible: true, maxTextureSize: 1024 });
  let txt = ''; const u8 = new Uint8Array(buf);
  for (let i = 0; i < u8.length; i += 0x8000) txt += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(txt);
});
await e.fechar();
const arq = join(SAIDA, 'spazio-montero.glb');
writeFileSync(arq, Buffer.from(b64, 'base64'));
console.log(`${arq}: ${(Buffer.byteLength(b64, 'base64') / 1048576).toFixed(1)} MB`);
