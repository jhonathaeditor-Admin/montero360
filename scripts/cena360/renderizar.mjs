// Renderiza os derivados do modo LEVE e os mestres a partir da cena-mestre e os codifica para a web.
//
//   node scripts/cena360/renderizar.mjs [lote...] [--tema claro|escuro] [--formato retrato|paisagem] [--rapido] [--so-manifesto]
//
// Lotes, na ordem de prioridade (o app funciona desde o primeiro): repouso (1º quadro da órbita e quadros finais de cada
// setor e do Jurídico), orbita, setores, obras, explorar, juridico, percurso (câmera C, inspeção), mestres. Padrão: todos.
// Cada quadro vira um PNG em saida/cena360/quadros/ (recuperável: quadros já existentes são pulados); depois WebP/MP4
// em v2/cena/leve/<tema>/<formato>/ e o manifesto v2/cena/manifesto.json (o app só pede o que está nele).
// --rapido: resolução e amostras reduzidas (prova de câmera e exposição; NÃO usar como entrega).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { abrirEstudio, RAIZ } from './estudio.mjs';
import { configurarTomadas, duracaoArcoSala as duracaoArcoSalaTomadas, duracaoChegadaSala, salaParaSala } from '../../v2/js/cena/tomadas.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const args = process.argv.slice(2);
const opc = (nome, padrao) => { const i = args.indexOf(`--${nome}`); return i >= 0 ? args[i + 1] : padrao; };
const rapido = args.includes('--rapido');
const soManifesto = args.includes('--so-manifesto');
const lotes = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--tema', '--formato'].includes(args[i - 1])));
const TEMAS = opc('tema') ? [opc('tema')] : ['claro', 'escuro'];
const FORMATOS = opc('formato') ? [opc('formato')] : ['retrato', 'paisagem'];
const QUADROS = join(RAIZ, 'saida/cena360/quadros');
const WEB = join(RAIZ, 'v2/cena/leve');
const MESTRES = join(RAIZ, 'saida/cena360/mestres');
export const PASSOS_ORBITA = 60; // 6° por vista

// Web: o retrato é 3:4 (cobre a área do palco no celular, 390 × ~540 pt, em 2×); a paisagem é 16:9.
const TAM = { retrato: rapido ? [360, 480] : [720, 960], paisagem: rapido ? [800, 450] : [1440, 810] };
const VIDEO = { retrato: rapido ? [360, 480] : [540, 720], paisagem: rapido ? [640, 360] : [1280, 720] };
const N = { orbita: rapido ? 4 : 12, video: rapido ? 3 : 8, final: rapido ? 4 : 16, mestre: 64 };
const FPS = 24;
const ESTUDIO = ['financeiro'];
// Setores com sala de verdade no condomínio (chegadas.mjs): arco da órbita (12 inícios, a cada 30°) + trecho comum.
const SALAS = ['administrativo', 'manutencoes'];
const INICIOS = Array.from({ length: 12 }, (_, k) => k * 5); // índices da órbita (60 vistas): 0, 5, …, 55
const dois = (i) => String(i).padStart(2, '0');
// trecho comum (revelação → porta → pouso) e sala → sala: a duração vem do plano de velocidades (chegadas.mjs)
const quadrosDe = (seg) => Math.max(9, Math.round(24 * seg));
const DADOS_CENA = JSON.parse(readFileSync(new URL('../../v2/cena/dados/condominio.json', import.meta.url), 'utf8'));
configurarTomadas(DADOS_CENA);
/** Duração (s) do arco de um início da órbita até a revelação da sala — a mesma conta do 3D em alta (tomadas.mjs). */
function duracaoArcoSala(setor, i, formato) {
  if (!DADOS_CENA.salas) return 0.5;
  return duracaoArcoSalaTomadas(setor, i, formato, formato === 'retrato' ? 3 / 4 : 16 / 9);
}
const SETORES = ['administrativo', 'financeiro', 'juridico', 'manutencoes', 'obras'];
const BLOCOS = [1, 2, 3, 4], FACES = ['frente', 'fundos'];

const serie = (n) => Array.from({ length: n }, (_, i) => i / (n - 1)); // 0..1 inclusive
const seg = (tomada, n) => serie(n).map((t) => ({ tomada, t }));
const tomadaChegada = (s) => (ESTUDIO.includes(s) ? `estudio-${s}` : `chegada-${s}`);

function lotesDe(tema, formato) {
  const [l, a] = TAM[formato], [lv, av] = VIDEO[formato];
  const L = [];
  const video = (nome, saida, quadros, extra = {}) => L.push({ nome, saida, quadros, l: lv, a: av, n: N.video, tipo: 'mp4', final: { l, a, n: N.final }, ...extra });
  // 1. repouso: o primeiro quadro da Central e os quadros finais (o app já funciona com eles, sem os vídeos)
  L.push({ nome: 'repouso', saida: 'orbita', quadros: [{ tomada: 'orbita', t: 0 }], l, a, n: N.orbita, tipo: 'orbita', so: [0] });
  for (const s of SETORES) L.push({ nome: 'repouso', saida: `chegada-${s}`, quadros: [], tipo: 'final', final: { l, a, n: N.final, tomada: tomadaChegada(s) }, pose: s === 'juridico' });
  for (const b of BLOCOS) for (const f of FACES) L.push({ nome: 'repouso', saida: `juridico-ir-B${b}-${f}`, quadros: [], tipo: 'final', final: { l, a, n: N.final, tomada: `juridico-B${b}-${f}` }, pose: true });
  // 2. órbita completa
  L.push({ nome: 'orbita', saida: 'orbita', quadros: Array.from({ length: PASSOS_ORBITA }, (_, i) => ({ tomada: 'orbita', t: i / PASSOS_ORBITA })), l, a, n: N.orbita, tipo: 'orbita' });
  // 3. chegadas aos setores (estúdio para administrativo/financeiro/manutenções; condomínio para jurídico/obras)
  for (const s of SETORES) if (!SALAS.includes(s)) video('setores', `chegada-${s}`, seg(tomadaChegada(s), rapido ? 13 : 29), { pose: s === 'juridico' });
  // 3b. salas (Administrativo, Manutenções): trecho comum (revelação → porta → pouso) e um arco por início da órbita.
  // O arco não tem quadro final próprio (o último quadro é o primeiro do trecho comum).
  for (const s of SALAS) {
    video('salas', `chegada-${s}`, seg(`chegada-${s}`, rapido ? 16 : quadrosDe(duracaoChegadaSala(s, formato))));
    // de dentro da outra sala, saindo pela porta (o leve toca direto, sem passar pela órbita)
    const outra = SALAS.find((x) => x !== s), ss = `chegada-${s}-de-${outra}`;
    // a ligação começa no repouso da sala de origem e termina no da sala de destino: o app usa esses dois quadros
    // (pôster e pouso), então ela não tem -inicio.webp nem -final.webp próprios
    video('salas', ss, seg(ss, rapido ? 20 : quadrosDe(salaParaSala(outra, s, formato).duracao)), { semFinal: true, semInicio: true });
    for (const i of INICIOS) {
      const nome = `chegada-${s}-de-${dois(i)}`, n = Math.max(rapido ? 5 : 9, Math.round((rapido ? 12 : 24) * duracaoArcoSala(s, i, formato)));
      // em movimento: menos passadas bastam. Sem -inicio.webp: o 1º quadro do arco é o quadro NN da órbita, já na tela
      video('salas', nome, seg(nome, n), { semFinal: true, semInicio: true, n: rapido ? 3 : 5 });
    }
  }
  // 4. Manutenções → Obras: da bancada da sala da zeladora (fecho no retalho do perfil I com a chave) e, em corte seco,
  // a viga da cobertura recuando até a fileira
  video('obras', 'manutencoes-obras', [...seg('fecho-bancada', rapido ? 10 : 26), ...seg('obras-revelar', rapido ? 18 : 50)]);
  // 5. Explorar
  video('explorar', 'explorar', seg('explorar', rapido ? 49 : 121));
  // 6. Câmera C (inspeção, fora do app): percurso a pé do portão de pedestres ao portão da piscina, 16 s
  if (formato === 'paisagem') video('percurso', 'percurso', seg('percurso', rapido ? 48 : 384), { destino: 'inspecao' });
  // 6. Jurídico: do repouso até cada bloco e face
  for (const b of BLOCOS) for (const f of FACES) video('juridico', `juridico-ir-B${b}-${f}`, seg(`juridico-ir-B${b}-${f}`, rapido ? 8 : 14), { pose: true });
  return L;
}

function lotesMestres(tema) {
  return [
    { nome: 'mestres', saida: `mestre-4k-${tema}`, tomada: 'orbita', formato: 'mestre', l: 3840, a: 2160, n: N.mestre },
    { nome: 'mestres', saida: `mestre-vertical-${tema}`, tomada: 'orbita', formato: 'vertical', l: 1080, a: 1920, n: N.mestre },
  ];
}

function codificarVideo(dir, destino, fps) {
  mkdirSync(join(destino, '..'), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'q%04d.png'),
    '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '21', '-movflags', '+faststart', destino]);
  // conferência: duração, cadência e número de quadros do arquivo entregue
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames,r_frame_rate,width,height:format=duration', '-of', 'json', destino], { encoding: 'utf8' }));
  return { quadros: Number(info.streams[0].nb_read_frames), cadencia: info.streams[0].r_frame_rate, duracao: Number(info.format.duration), l: info.streams[0].width, a: info.streams[0].height };
}

const manifestoArq = join(RAIZ, 'v2/cena/manifesto.json');
function lerManifesto() { try { return JSON.parse(readFileSync(manifestoArq, 'utf8')); } catch { return {}; } }

/** Reconstrói a parte "leve" do manifesto a partir do que existe em v2/cena/leve (preserva "alta"). */
function escreverManifesto(poses) {
  const m = lerManifesto();
  const anterior = m.leve ?? {};
  const leve = { gerado_em: new Date().toISOString() };
  for (const tema of ['claro', 'escuro']) for (const formato of ['retrato', 'paisagem']) {
    const dir = join(WEB, tema, formato);
    if (!existsSync(dir)) continue;
    const arqs = readdirSync(dir);
    const tam = (f) => statSync(join(dir, f)).size;
    const orbita = arqs.filter((f) => /^orbita-\d\d\.webp$/.test(f)).map((f) => Number(f.slice(7, 9))).sort((x, y) => x - y);
    const tomadas = {};
    for (const f of arqs.filter((x) => x.endsWith('-final.webp'))) {
      const nome = f.replace(/-final\.webp$/, '');
      tomadas[nome] = { final: tam(f), video: arqs.includes(`${nome}.mp4`) ? tam(`${nome}.mp4`) : 0, inicio: arqs.includes(`${nome}-inicio.webp`) ? tam(`${nome}-inicio.webp`) : 0 };
    }
    // arcos das salas e ligações sala → sala: só vídeo (o repouso é o do trecho comum da sala)
    for (const f of arqs.filter((x) => /-de-(\d\d|administrativo|manutencoes)\.mp4$/.test(x))) tomadas[f.replace(/\.mp4$/, '')] ??= { final: 0, video: tam(f) };
    const p = { ...(anterior[tema]?.[formato]?.poses ?? {}), ...(poses?.[tema]?.[formato] ?? {}) };
    (leve[tema] ??= {})[formato] = { orbita, tomadas, poses: p };
  }
  const inicial = (f) => { const a = join(WEB, 'claro', f, 'orbita-00.webp'); return existsSync(a) ? statSync(a).size : 0; };
  leve.inicial = Math.max(inicial('retrato'), inicial('paisagem'));
  m.leve = leve;
  mkdirSync(join(manifestoArq, '..'), { recursive: true });
  writeFileSync(manifestoArq, JSON.stringify(m, null, 1));
  return m;
}

async function principal() {
  if (soManifesto) { escreverManifesto(); console.log('manifesto reescrito'); return; }
  const todos = [];
  for (const tema of TEMAS) for (const formato of FORMATOS) for (const lote of lotesDe(tema, formato)) if (!lotes.length || lotes.includes(lote.nome)) todos.push({ ...lote, tema, formato });
  const ORDEM = ['repouso', 'salas', 'orbita', 'setores', 'obras', 'explorar', 'juridico', 'percurso'];
  todos.sort((x, y) => ORDEM.indexOf(x.nome) - ORDEM.indexOf(y.nome));
  const mestres = (!lotes.length || lotes.includes('mestres')) ? TEMAS.flatMap((t) => lotesMestres(t).map((m) => ({ ...m, tema: t }))) : [];
  if (!todos.length && !mestres.length) { console.log('nada a renderizar'); return; }
  const e = await abrirEstudio({ largura: 1280, altura: 720 });
  const disponiveis = await e.chamar('tomadas');
  const relatorio = [];
  const poses = {};
  const existe = (t) => disponiveis.includes(t) || /^juridico(-ir)?-B\d-(frente|fundos)$/.test(t) || (t.startsWith('estudio-') && disponiveis.includes(t.split('-').slice(0, 2).join('-')))
    || (/^chegada-(administrativo|manutencoes)(-de-(\d\d|administrativo|manutencoes))?$|^fecho-bancada$/.test(t) && disponiveis.includes('salas'));
  for (const job of todos) {
    const faltam = [...new Set([...job.quadros.map((q) => q.tomada), job.final?.tomada].filter(Boolean))].filter((t) => !existe(t));
    if (faltam.length) { console.log(`(pulado ${job.saida}: tomada ${faltam.join(', ')} ainda não existe)`); continue; }
    const dir = join(QUADROS, job.tema, job.formato, job.saida);
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now(); let feitos = 0;
    const indices = job.so ?? job.quadros.map((_, i) => i);
    for (const i of indices) {
      const q = job.quadros[i];
      const arq = join(dir, `q${String(i).padStart(4, '0')}.png`);
      if (existsSync(arq) && statSync(arq).size > 0) continue;
      const png = await e.png({ tema: job.tema, tomada: q.tomada, t: q.t, formato: job.formato, l: job.l, a: job.a, n: job.n, rot: (i * 0.618) % 1 });
      writeFileSync(arq, png); feitos++;
      if (feitos % 10 === 0) console.log(`${job.tema}/${job.formato}/${job.saida}: ${i + 1}/${job.quadros.length} (${((Date.now() - t0) / feitos / 1000).toFixed(1)} s/quadro)`);
    }
    // inspeção (câmera C): fica em saida/, não entra no app nem no manifesto
    const web = job.destino === 'inspecao' ? join(RAIZ, 'saida/cena360/inspecao', job.tema) : join(WEB, job.tema, job.formato);
    mkdirSync(web, { recursive: true });
    let video = null;
    if (job.tipo === 'orbita') {
      for (const i of indices) {
        const f = join(dir, `q${String(i).padStart(4, '0')}.png`);
        await sharp(f).webp({ quality: 76, effort: 5 }).toFile(join(web, `orbita-${String(i).padStart(2, '0')}.webp`));
      }
    } else {
      if (job.tipo === 'mp4') {
        video = codificarVideo(dir, join(web, `${job.saida}.mp4`), FPS);
        if (video.quadros !== job.quadros.length) console.log(`ATENÇÃO ${job.saida}: ${video.quadros} quadros no vídeo × ${job.quadros.length} renderizados`);
        if (!job.semInicio) await sharp(join(dir, 'q0000.png')).webp({ quality: 76 }).toFile(join(web, `${job.saida}-inicio.webp`));
      }
      // quadro final (repouso) em resolução cheia: a última pose da tomada (ou a tomada de repouso indicada)
      if (job.semFinal) { /* arco das salas e ligação sala → sala: sem repouso próprio (é o da sala) */ } else {
      const arqF = join(dir, 'final.png');
      const ultima = job.final.tomada ? { tomada: job.final.tomada, t: 1 } : job.quadros.at(-1);
      if (!existsSync(arqF)) writeFileSync(arqF, await e.png({ tema: job.tema, tomada: ultima.tomada, t: ultima.t, formato: job.formato, l: job.final.l, a: job.final.a, n: job.final.n }));
      await sharp(arqF).webp({ quality: 80 }).toFile(join(web, `${job.saida}-final.webp`));
      if (job.pose) {
        // pose da câmera no repouso: o app projeta nela as regiões de toque das unidades (Jurídico)
        const p = await e.pagina.evaluate(async ([tomada, formato, l, a]) => { const m = await import('/app/js/cena/tomadas.mjs'); return m.pose(tomada, 1, formato, l / a); }, [ultima.tomada, job.formato, job.final.l, job.final.a]);
        ((poses[job.tema] ??= {})[job.formato] ??= {})[job.saida] = { pos: p.pos, alvo: p.alvo, fov: p.fov, desvio: p.desvio ?? [0, 0], aspecto: job.final.l / job.final.a };
      }
      }
    }
    const s = (Date.now() - t0) / 1000;
    relatorio.push({ lote: job.nome, tema: job.tema, formato: job.formato, saida: job.saida, quadros: job.quadros.length, renderizados: feitos, segundos: Math.round(s), resolucao: `${job.l ?? job.final.l}×${job.a ?? job.final.a}`, amostras: job.n ?? job.final.n, video });
    console.log(`✓ ${job.tema}/${job.formato}/${job.saida}: ${feitos} quadros em ${s.toFixed(0)} s`);
    escreverManifesto(poses);
  }
  for (const m of mestres) {
    mkdirSync(MESTRES, { recursive: true });
    const arq = join(MESTRES, `${m.saida}.png`);
    const t0 = Date.now();
    if (!existsSync(arq)) writeFileSync(arq, await e.png({ tema: m.tema, tomada: m.tomada, t: 0, formato: m.formato, l: m.l, a: m.a, n: m.n }));
    relatorio.push({ lote: 'mestres', tema: m.tema, saida: m.saida, resolucao: `${m.l}×${m.a}`, amostras: m.n, segundos: Math.round((Date.now() - t0) / 1000) });
    console.log(`✓ mestre ${m.saida} (${m.l}×${m.a}, n=${m.n})`);
  }
  await e.fechar();
  mkdirSync(join(RAIZ, 'saida/cena360'), { recursive: true });
  const rel = join(RAIZ, 'saida/cena360/relatorio-render.json');
  const antigo = existsSync(rel) ? JSON.parse(readFileSync(rel, 'utf8')) : [];
  writeFileSync(rel, JSON.stringify([...antigo, { em: new Date().toISOString(), rapido, itens: relatorio }], null, 1));
  escreverManifesto(poses);
}

await principal();
