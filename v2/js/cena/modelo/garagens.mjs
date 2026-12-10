// Vagas (pintura no piso) e a cobertura ATUAL das fileiras de vagas.
// Existência da cobertura: informação do síndico (confirmada). Altura, módulo, perfis e telha: provisórios até haver
// projeto, foto atual ou vídeo do drone — ficam marcados assim no mapa de cobertura e na prancha de conferência.
import * as THREE from 'three';
import { caixa, drapear, juntar, malha, dentro, ret, uvMetros } from './geo.mjs';

/** Perfil I com abas chanfradas (a aresta pega a luz no close da transição Manutenções → Obras). */
export function perfilI(altura, largura, aba, alma, chanfro = 0.006) {
  const s = new THREE.Shape();
  const h = altura / 2, b = largura / 2, t = alma / 2, c = chanfro;
  s.moveTo(-b + c, -h); s.lineTo(b - c, -h); s.lineTo(b, -h + c); s.lineTo(b, -h + aba); s.lineTo(t, -h + aba); s.lineTo(t, h - aba);
  s.lineTo(b, h - aba); s.lineTo(b, h - c); s.lineTo(b - c, h); s.lineTo(-b + c, h); s.lineTo(-b, h - c); s.lineTo(-b, h - aba);
  s.lineTo(-t, h - aba); s.lineTo(-t, -h + aba); s.lineTo(-b, -h + aba); s.lineTo(-b, -h + c); s.closePath();
  return s;
}

function viga(perfil, comprimento) {
  const g = new THREE.ExtrudeGeometry(perfil, { depth: comprimento, bevelEnabled: false, steps: 1 });
  return g; // eixo da viga em +Z local, de 0 a comprimento
}

/** Lado de fundo da fileira (onde ficam os pilares): o lado encostado em muro, prédio ou outra fileira. */
function ladoDoFundo(f, obstaculos, lote) {
  const ao = f.orient === 'x'; // vagas compridas em X → fileira corre em Z; fundos em x0 ou x1
  const amostras = (lado) => {
    let n = 0;
    for (let i = 0; i <= 6; i++) {
      const s = i / 6;
      const p = ao ? [lado < 0 ? f.x0 - 0.9 : f.x1 + 0.9, f.z0 + (f.z1 - f.z0) * s] : [f.x0 + (f.x1 - f.x0) * s, lado < 0 ? f.z0 - 0.9 : f.z1 + 0.9];
      if (!dentro(p, lote) || obstaculos.some((o) => dentro(p, o))) n++;
    }
    return n;
  };
  const a = amostras(-1), b = amostras(1);
  if (a !== b) return a > b ? -1 : 1;
  // empate: fundo para o lado mais perto da divisa
  const meio = ao ? (f.x0 + f.x1) / 2 : (f.z0 + f.z1) / 2;
  return ao ? (meio < 44 ? -1 : 1) : (meio < -60 ? -1 : 1);
}

export function montarGaragens(dados, relevo, m) {
  const grupo = new THREE.Group(); grupo.name = 'garagens';
  const cob = dados.cobertura_vagas.parametros;
  const vagas = new Map(dados.vagas.map((v) => [v.id, v]));

  // --- pintura: linhas amarelas laterais de cada vaga (fotos 2023) ---
  const linhas = [], pne = [];
  const todas = [...dados.vagas, ...dados.visitantes.map((v) => ({ ...v, orient: v.lx > v.lz ? 'x' : 'z' }))];
  for (const v of todas) {
    const e = 0.1;
    if (v.orient === 'x') {
      for (const z of [v.z - v.lz / 2, v.z + v.lz / 2]) linhas.push(drapear(ret(v.x, z, v.lx, e), relevo, { dy: 0.012, passo: 2 }));
    } else {
      for (const x of [v.x - v.lx / 2, v.x + v.lx / 2]) linhas.push(drapear(ret(x, v.z, e, v.lz), relevo, { dy: 0.012, passo: 2 }));
    }
    if (v.pne) pne.push(drapear(ret(v.x, v.z, v.lx * 0.5, v.lz * 0.5), relevo, { dy: 0.011, passo: 2 }));
  }
  m.faixaAmarela ??= new THREE.MeshStandardMaterial({ color: '#d9a623', roughness: 0.7, envMap: m.asfalto.envMap, name: 'faixaAmarela' });
  m.faixaAzul ??= new THREE.MeshStandardMaterial({ color: '#2b5ea8', roughness: 0.7, envMap: m.asfalto.envMap, name: 'faixaAzul' });
  grupo.add(malha(juntar(linhas), m.faixaAmarela, 'vagas-pintura', { sombra: false }));
  if (pne.length) grupo.add(malha(juntar(pne), m.faixaAzul, 'vagas-pne', { sombra: false }));

  // --- cobertura por fileira ---
  const lote = dados.lote.poligono;
  // Fileiras vizinhas na mesma linha que o ensaio de drone mostra sob UMA cobertura contínua (DRN: F03 a F14, vista de
  // cima e o acesso da garagem): a telha corre de ponta a ponta, sem os vãos de 1–2,4 m entre as fileiras da planta.
  // As vagas e a pintura continuam por fileira; só a cobertura (pilares, vigas, terças, telha) é uma peça só.
  const grupos = (dados.drone?.cobertura_vagas?.continuas ?? []).map((g) => dados.fileiras.filter((f) => g.includes(f.id))).filter((fs) => fs.length > 1);
  const membro = new Set(grupos.flat().map((f) => f.id));
  const fileirasCob = [...dados.fileiras.filter((f) => !membro.has(f.id)), ...grupos.map((fs) => ({
    id: `${fs[0].id}-${fs.at(-1).id}`, orient: fs[0].orient,
    x0: Math.min(...fs.map((f) => f.x0)), x1: Math.max(...fs.map((f) => f.x1)), z0: Math.min(...fs.map((f) => f.z0)), z1: Math.max(...fs.map((f) => f.z1)) }))];
  const obst = [...dados.torres.map((t) => ret(t.x, t.z, t.lx, t.lz)), ...dados.areas.filter((a) => a.tipo !== 'lazer').map((a) => ret(a.x, a.z, a.lx, a.lz)),
    ...fileirasCob.map((f) => [[f.x0, f.z0], [f.x1, f.z0], [f.x1, f.z1], [f.x0, f.z1]])];
  const pilares = new Map(), vigas = [], tercas = [], telhas = [], rufos = [], ancoras = [];
  const H = cob.altura_livre, beiral = cob.beiral, mod = cob.modulo_pilares;
  const pI = perfilI(0.15, 0.1, 0.012, 0.008);

  for (const f of fileirasCob) {
    const ao = f.orient === 'x';
    const fundo = ladoDoFundo(f, obst.filter((o) => !(o[0][0] === f.x0 && o[0][1] === f.z0)), lote);
    // eixo s ao longo da fileira; eixo d na profundidade (0 no fundo → prof na frente)
    const s0 = ao ? f.z0 : f.x0, s1 = ao ? f.z1 : f.x1;
    const linhaFundo = ao ? (fundo < 0 ? f.x0 : f.x1) : (fundo < 0 ? f.z0 : f.z1);
    const prof = ao ? f.x1 - f.x0 : f.z1 - f.z0;
    const sentido = -fundo; // do fundo para a frente
    const P = (s, d) => (ao ? [linhaFundo + sentido * d, s] : [s, linhaFundo + sentido * d]);
    const comp = s1 - s0, n = Math.max(1, Math.round(comp / mod)), passo = comp / n;
    const yBase = (s, d) => relevo(...P(s, d));
    const alturaFundo = H + 0.25, alturaFrente = H + 0.25 - (prof + beiral) * 0.05; // caimento de 5 % para a frente (pista)
    // A cobertura é UM plano por fileira: altura livre garantida nas pontas e variação linear ao longo da fileira; os
    // pilares (e não a telha) absorvem o desnível do piso. Assim nenhuma viga atravessa a telha.
    const hA = yBase(s0, 0.15), hB = yBase(s1, 0.15);
    const plano = (s, d) => hA + (hB - hA) * ((s - s0) / comp) + alturaFundo - (alturaFundo - alturaFrente) * (d / prof);
    for (let i = 0; i <= n; i++) {
      const s = s0 + Math.min(comp - 0.06, Math.max(0.06, i * passo));
      const [px, pz] = P(s, 0.15);
      const chave = `${px.toFixed(1)},${pz.toFixed(1)}`;
      const y0 = yBase(s, 0.15), topoViga = plano(s, 0);
      if (!pilares.has(chave)) pilares.set(chave, caixa(px, y0 - 0.1, pz, 0.1, topoViga - y0 + 0.1, 0.1));
      // viga em balanço do pilar até o beiral
      const g = viga(pI, prof + beiral - 0.1);
      g.rotateX(Math.atan2(alturaFundo - alturaFrente, prof)); // acompanha o caimento
      const ang = ao ? (sentido > 0 ? Math.PI / 2 : -Math.PI / 2) : (sentido > 0 ? 0 : Math.PI);
      g.rotateY(ang);
      g.translate(px, topoViga - 0.075, pz);
      vigas.push(g);
      ancoras.push({ id: `${f.id}-V${String(i + 1).padStart(2, '0')}`, fileira: f.id, pos: [px, topoViga, pz], sentido: ao ? [sentido, 0, 0] : [0, 0, sentido] });
    }
    // terças ao longo da fileira e telha por cima (espessura real; ondas no normal map), no mesmo plano
    for (const d of [0.25, prof * 0.36, prof * 0.68, prof + beiral - 0.2]) {
      const [a0, b0] = P(s0 - 0.15, d), [a1, b1] = P(s1 + 0.15, d);
      const y0 = plano(s0 - 0.15, d), y1 = plano(s1 + 0.15, d);
      const L = Math.hypot(a1 - a0, b1 - b0), g = new THREE.BoxGeometry(ao ? 0.05 : L, 0.1, ao ? L : 0.05);
      g.translate(0, 0.05, 0);
      // inclina a terça ao longo da fileira para acompanhar o plano
      if (ao) g.rotateX(-Math.atan2(y1 - y0, b1 - b0)); else g.rotateZ(Math.atan2(y1 - y0, a1 - a0));
      g.translate((a0 + a1) / 2, (y0 + y1) / 2, (b0 + b1) / 2);
      tercas.push(g);
    }
    const cantos = [P(s0 - 0.2, -0.05), P(s1 + 0.2, -0.05), P(s1 + 0.2, prof + beiral), P(s0 - 0.2, prof + beiral)];
    const gT = new THREE.BufferGeometry();
    const yC = [plano(s0 - 0.2, -0.05), plano(s1 + 0.2, -0.05), plano(s1 + 0.2, prof + beiral), plano(s0 - 0.2, prof + beiral)].map((y) => y + 0.1);
    const topo = cantos.map((c, k) => [...c, yC[k]]);
    const yB = Math.min(yC[2], yC[3]);
    const esp = 0.04;
    const v = []; const quad = (a, b, c, d) => v.push(a, b, c, a, c, d);
    const T = topo.map(([x, z, y]) => [x, y, z]), B = topo.map(([x, z, y]) => [x, y - esp, z]);
    quad(T[0], T[3], T[2], T[1]); quad(B[0], B[1], B[2], B[3]);
    for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4; quad(T[k], T[k1], B[k1], B[k]); }
    gT.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v.flat()), 3));
    telhas.push(uvTelha(gT, ao));
    // rufo (arremate) na frente: cantoneira com aresta chanfrada
    const [r0x, r0z] = P(s0 - 0.2, prof + beiral), [r1x, r1z] = P(s1 + 0.2, prof + beiral);
    const rufo = new THREE.BoxGeometry(ao ? 0.03 : Math.hypot(r1x - r0x, r1z - r0z), 0.14, ao ? Math.hypot(r1x - r0x, r1z - r0z) : 0.03);
    const yr0 = yC[3], yr1 = yC[2];
    if (ao) rufo.rotateX(-Math.atan2(yr1 - yr0, r1z - r0z)); else rufo.rotateZ(Math.atan2(yr1 - yr0, r1x - r0x));
    rufo.translate((r0x + r1x) / 2, (yr0 + yr1) / 2 - 0.05, (r0z + r1z) / 2);
    rufos.push(rufo);
  }
  grupo.add(malha(juntar([...pilares.values()]), m.aco, 'cobertura-pilares'));
  grupo.add(malha(juntar(vigas.map((g) => uvMetros(g))), m.aco, 'cobertura-vigas'));
  grupo.add(malha(juntar(tercas), m.aco, 'cobertura-tercas'));
  grupo.add(malha(juntar(rufos), m.aluminio, 'cobertura-rufos'));
  grupo.add(malha(juntar(telhas), m.telha, 'cobertura-telhas'));
  return {
    grupo, ancoras,
    cobertura: [
      { id: 'vagas', nome: `${dados.vagas.length} vagas (posição e medidas)`, status: 'confirmado', fonte: 'VAG + F01', zona: 'garagens' },
      { id: 'cobertura-vagas', nome: 'Cobertura das vagas (existência)', status: 'confirmado', fonte: dados.drone ? 'SIN + DRN (fileiras e cor confirmadas nas fotos)' : 'SIN', zona: 'garagens' },
      ...(grupos.length ? [{ id: 'cobertura-vagas-continua', nome: `Cobertura contínua sobre ${grupos.map((fs) => `${fs[0].id}–${fs.at(-1).id}`).join(', ')} (sem os vãos entre as fileiras da planta)`, status: 'confirmado', fonte: 'DRN (vista de cima e acesso da garagem)', zona: 'garagens' }] : []),
      { id: 'cobertura-vagas-detalhe', nome: 'Cobertura: altura, módulo, perfis e telha', status: 'provisorio', fonte: '—', obs: dados.cobertura_vagas.parametros_status, zona: 'garagens' },
    ],
  };
}

function uvTelha(g, ao) {
  // ondas da telha correm do fundo para a frente: u perpendicular à fileira
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = ao ? p.getZ(i) : p.getX(i); uv[i * 2 + 1] = ao ? p.getX(i) : p.getZ(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
