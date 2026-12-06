// Exporta a cena-mestre (tema claro) para glTF binário, em metros, com os nomes estáveis das malhas e as câmeras
// nomeadas (vista aérea inicial, fim do Explorar, repouso de Obras e do Jurídico) — para abrir em Blender ou outro
// programa 3D e conferir a geometria fora deste pipeline.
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
  for (const [nome, t, formato] of [['orbita', 0, 'paisagem'], ['explorar', 1, 'retrato'], ['chegada-obras', 1, 'paisagem'], ['juridico', 1, 'paisagem'], ['juridico-B3-frente', 1, 'paisagem']]) {
    const p = pose(nome, t, formato, formato === 'retrato' ? 0.75 : 16 / 9);
    const c = new THREE.PerspectiveCamera(p.fov, formato === 'retrato' ? 0.75 : 16 / 9, p.perto ?? 0.3, p.longe ?? 3000);
    c.name = `cam-${nome}-${formato}`; c.position.fromArray(p.pos); c.lookAt(new THREE.Vector3().fromArray(p.alvo));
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
