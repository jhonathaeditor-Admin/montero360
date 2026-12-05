// Montero360 — migração dos dados do app antigo (index.html publicado) para as tabelas m360_*.
//
// O que foi OBSERVADO no código do app antigo (não no levantamento):
//   • 4 tabelas no mesmo Supabase: chamados, ocorrencias, ideias, usuarios (gravadas por upsert com id = Date.now()).
//   • chamados:    id, tipo, prio, local ('apto'|'area'), bloco ('Bloco 1'…), apto, area, descricao, forn, atrib ('' | 'Zeladora'),
//                  status ('Aberto','Aguardando Fornecedor','Em Execucao','Concluido'), foto, criado_em.  Sem autor.
//   • ocorrencias: id, bloco, apto, data_ocorr / data_reg (datetime-local, sem fuso), categoria, acao, multa (reais),
//                  descricao, nota, foto, status ('Aberta','Notificada','Multada','Resolvida'), juridico, data_juridico, criado_em.
//   • ideias:      id, texto, categoria, ai_expansao, arquivada, criado_em.
//   • usuarios:    id, username, senha (texto puro — NUNCA lida nem migrada), label, role, ativo, acesso_*.
//   • As fotos eram gravadas com foto.substring(0, 2000): quase sempre ficaram INCOMPLETAS (irrecuperáveis).
//   • setDefaultDates() preenchia data_ocorr e data_reg com new Date().toISOString().slice(0, 16): hora em UTC
//     (3 h à frente de Brasília) sem indicar o fuso. Quem não mexia no campo gravava UTC; quem digitava, hora local.
//
// Este módulo só tem funções puras: linha antiga → registro novo + o que precisa aparecer no relatório.

export const FUSO = '-03:00'; // America/Sao_Paulo (sem horário de verão desde 2019)

export function semAcento(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const MAPAS = {
  status_chamado: { 'aberto': 'aberto', 'aguardando fornecedor': 'aguardando_fornecedor', 'aguardando': 'aguardando_fornecedor',
    'em execucao': 'em_execucao', 'em andamento': 'em_execucao', 'concluido': 'concluido', 'finalizado': 'concluido', 'cancelado': 'cancelado' },
  tipo_chamado: { 'corretiva': 'corretiva', 'manut. corretiva': 'corretiva', 'preventiva': 'preventiva', 'manut. preventiva': 'preventiva',
    'ocorrencia informal': 'ocorrencia_informal' },
  prioridade: { 'urgente': 'urgente', 'normal': 'normal', 'baixa': 'baixa' },
  status_ocorrencia: { 'aberta': 'aberta', 'notificada': 'notificada', 'multada': 'multada', 'resolvida': 'resolvida' },
  categoria_ocorrencia: { 'barulho': 'barulho', 'animais': 'animais', 'animal': 'animais', 'estacionamento': 'estacionamento',
    'conduta': 'conduta', 'outros': 'outros', 'outro': 'outros' },
  acao_ocorrencia: { 'aviso whatsapp': 'aviso_whatsapp', 'aviso': 'aviso_whatsapp', 'notificacao': 'notificacao', 'multa': 'multa', 'nenhuma': 'nenhuma' },
  papel: { 'sindico': 'sindico', 'zeladora': 'zeladora', 'zelador': 'zeladora', 'portaria': 'portaria', 'porteiro': 'portaria' },
};
// Valor usado quando a grafia antiga não é reconhecida (sempre relatado; o original fica guardado quando há coluna para isso).
const PADRAO = { status_chamado: 'aberto', tipo_chamado: 'corretiva', prioridade: 'normal', status_ocorrencia: 'aberta',
  categoria_ocorrencia: 'outros', acao_ocorrencia: 'nenhuma', papel: 'portaria' };

// Traduz uma grafia antiga. Devolve { valor, conhecido, original } e registra a ocorrência em `grafias`.
export function traduzir(campo, original, grafias) {
  const chave = semAcento(original);
  const achado = MAPAS[campo]?.[chave];
  const r = { valor: achado ?? PADRAO[campo] ?? null, conhecido: Boolean(achado), original: original ?? null };
  if (grafias) {
    const k = `${campo}\u0000${original ?? ''}`;
    const g = grafias.get(k) ?? { campo, original: original ?? null, valor: r.valor, conhecido: r.conhecido, quantidade: 0 };
    g.quantidade += 1;
    grafias.set(k, g);
  }
  return r;
}

export function categoriaIdeia(original, grafias) {
  const s = semAcento(original);
  const regras = [[/melhor/, 'melhorias'], [/problem|defeit|reclama/, 'problemas'], [/automa/, 'automacoes'], [/event|festa|confraterniz/, 'eventos'],
    [/fornec|prestador/, 'fornecedores'], [/^outr/, 'outros']];
  const achado = regras.find(([re]) => re.test(s))?.[1];
  const r = { valor: achado ?? 'outros', conhecido: Boolean(achado), original: original ?? null };
  if (grafias) {
    const k = `categoria_ideia\u0000${original ?? ''}`;
    const g = grafias.get(k) ?? { campo: 'categoria_ideia', original: original ?? null, valor: r.valor, conhecido: r.conhecido, quantidade: 0 };
    g.quantidade += 1;
    grafias.set(k, g);
  }
  return r;
}

// 'Bloco 2', '2', 2, 'B2' → 2. Fora de 1..4 → null.
export function bloco(v) {
  const m = String(v ?? '').match(/\d+/);
  const n = m ? Number(m[0]) : NaN;
  return n >= 1 && n <= 4 ? n : null;
}

// Instante: ISO com fuso fica como está; data/hora sem fuso (datetime-local) é hora de Brasília; só data → meio-dia, aproximada.
export function instante(v) {
  if (v === null || v === undefined || v === '') return { valor: null, aproximado: false };
  if (typeof v === 'number' || /^\d{12,14}$/.test(String(v))) {
    const d = new Date(Number(v));
    return Number.isNaN(d.getTime()) ? { valor: null, aproximado: false, invalido: true } : { valor: d.toISOString(), aproximado: false };
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { valor: `${s}T12:00:00${FUSO}`, aproximado: true };
  const semFuso = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(\.\d+)?)?$/);
  if (semFuso) return { valor: `${semFuso[1]}T${semFuso[2]}${semFuso[3]?.slice(0, 3) ?? ':00'}${FUSO}`, aproximado: false };
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? { valor: null, aproximado: false, invalido: true } : { valor: d.toISOString(), aproximado: false };
}

// Data/hora antiga sem fuso: UTC (padrão do app antigo, sem edição) ou hora local (digitada)?
// Referência confiável: criado_em (gravado com fuso). Tolerância de 15 minutos.
const TOLERANCIA = 15 * 60 * 1000;
export function horaAntiga(v, criadoIso, { digitavel = false } = {}) {
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/);
  const local = instante(v);
  if (!m || !criadoIso || !local.valor) return { ...local, utc: false };
  const utc = new Date(`${m[1]}T${m[2]}${m[3] ?? ':00'}Z`).toISOString();
  const criado = Date.parse(criadoIso);
  if (!digitavel) {
    // data do registro: preenchida automaticamente; se em UTC bate com o cadastro, era UTC
    return Math.abs(Date.parse(utc) - criado) <= TOLERANCIA ? { valor: utc, aproximado: false, utc: true } : { ...local, utc: false };
  }
  // data do fato: digitada (hora local), a menos que assim ficasse DEPOIS do cadastro e em UTC não
  if (Date.parse(local.valor) > criado + TOLERANCIA && Date.parse(utc) <= criado + TOLERANCIA) return { valor: utc, aproximado: false, utc: true };
  return { ...local, utc: false };
}

// O id antigo é Date.now() do momento do cadastro: serve para deduzir a data quando criado_em falta.
export function dataDoId(id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n < Date.UTC(2015, 0, 1) || n > Date.UTC(2035, 0, 1)) return null;
  return new Date(n).toISOString();
}

function criadoEm(linha, avisos) {
  const c = instante(linha.criado_em);
  if (c.valor) return c.valor;
  const d = dataDoId(linha.id);
  if (d) { avisos.push('data de cadastro ausente: deduzida do identificador antigo'); return d; }
  avisos.push('data de cadastro ausente: usada a data da migração');
  return null;
}

const texto = (v) => { const s = String(v ?? '').trim(); return s || null; };

// ---------------------------------------------------------------------------------------
// Fotos: o app antigo cortava a foto (data URL) em 2.000 caracteres. Só é recuperável se o arquivo estiver inteiro.
export function analisarFoto(foto) {
  if (foto === null || foto === undefined || String(foto).trim() === '') return null;
  const s = String(foto).trim();
  const m = s.match(/^data:(image\/(jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]*)$/);
  const incompleta = `Foto gravada incompleta no sistema anterior (${s.length.toLocaleString('pt-BR')} caracteres guardados; o app antigo cortava em 2.000). Reanexe a foto original, se ainda existir.`;
  if (!m) {
    return { recuperavel: false, detalhe: /^https?:\/\//.test(s) ? 'Foto do sistema anterior guardada só como endereço externo: reanexe o arquivo.' : incompleta };
  }
  const mime = m[2] === 'jpg' ? 'image/jpeg' : m[1];
  const bytes = Buffer.from(m[3].replace(/\s+/g, ''), 'base64');
  let inteira = false;
  if (mime === 'image/jpeg') inteira = bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
  else if (mime === 'image/png') {
    const iend = bytes.lastIndexOf(Buffer.from('IEND'));
    inteira = bytes.length > 8 && bytes[0] === 0x89 && bytes.toString('latin1', 1, 4) === 'PNG' && iend > 0 && iend + 8 === bytes.length;
  } else if (mime === 'image/webp') inteira = bytes.length > 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.readUInt32LE(4) + 8 === bytes.length;
  else if (mime === 'image/gif') inteira = bytes.length > 6 && bytes.toString('latin1', 0, 3) === 'GIF' && bytes.at(-1) === 0x3b;
  if (!inteira) return { recuperavel: false, detalhe: incompleta };
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[mime];
  return { recuperavel: true, mime, bytes, ext };
}

// ---------------------------------------------------------------------------------------
// Contas. A senha antiga (texto puro) não é lida: cada conta recebe senha nova e troca obrigatória.
export function loginSeguro(username, id) {
  let l = semAcento(username).replace(/[^a-z0-9._-]+/g, '.').replace(/^[._-]+|[._-]+$/g, '').slice(0, 40);
  if (l.length < 3) l = `conta.${String(id).slice(-6)}`;
  return l;
}

export function mapearUsuario(u, grafias) {
  const avisos = [];
  const p = traduzir('papel', u.role, grafias);
  const acessos = Object.fromEntries(Object.entries(u).filter(([k]) => /^acesso_|^pode_/.test(k)));
  let papel = p.valor;
  let ativo = u.ativo !== false;
  if (!p.conhecido) {
    // "custom"/"user": o papel não se deduz com segurança. Menor acesso (portaria) e conta inativa até o síndico decidir.
    papel = 'portaria';
    ativo = false;
    avisos.push(`papel antigo "${u.role ?? ''}" sem equivalente: criada como portaria INATIVA para o síndico confirmar (acessos antigos: ${JSON.stringify(acessos)})`);
  }
  const login = loginSeguro(u.username, u.id);
  if (login !== semAcento(u.username)) avisos.push(`usuário "${u.username ?? ''}" ajustado para "${login}"`);
  return {
    perfil: { papel, nome: texto(u.label) ?? texto(u.username) ?? `Conta ${u.id}`, login, ativo, deve_trocar_senha: true, id_legado: Number(u.id) },
    avisos,
  };
}

// ---------------------------------------------------------------------------------------
export function mapearChamado(c, ctx, grafias) {
  const avisos = [];
  const st = traduzir('status_chamado', c.status, grafias);
  const tipo = traduzir('tipo_chamado', c.tipo, grafias);
  const prio = traduzir('prioridade', c.prio, grafias);
  if (!st.conhecido) avisos.push(`situação "${c.status ?? ''}" desconhecida: ficou "aberto" (original guardado)`);
  if (!tipo.conhecido) avisos.push(`tipo "${c.tipo ?? ''}" desconhecido: ficou "corretiva"`);
  if (!prio.conhecido) avisos.push(`prioridade "${c.prio ?? ''}" desconhecida: ficou "normal"`);
  const local = semAcento(c.local);
  const ehApto = local === 'apto' || local === 'apartamento' || (!local && (c.apto || c.bloco));
  const b = ehApto ? bloco(c.bloco) : null;
  if (ehApto && b === null) avisos.push(texto(c.bloco) ? `bloco "${c.bloco}" inválido: ficou sem bloco` : 'apartamento sem bloco informado');
  let descricao = texto(c.descricao);
  if (!descricao) { descricao = '(sem descrição no sistema anterior)'; avisos.push('sem descrição'); }
  let atribuido = null;
  if (semAcento(c.atrib) === 'zeladora') {
    atribuido = ctx.zeladora ?? null;
    if (!atribuido) avisos.push('atribuído à "Zeladora" no app antigo, mas não há uma única conta de zeladora para ligar');
  } else if (texto(c.atrib)) avisos.push(`atribuição antiga "${c.atrib}" sem conta correspondente`);
  return {
    registro: {
      id_legado: Number(c.id), tipo: tipo.valor, prioridade: prio.valor, local_tipo: ehApto ? 'apartamento' : 'area_comum',
      bloco: b, apto: ehApto ? (texto(c.apto)?.toUpperCase().slice(0, 12) ?? null) : null, area: texto(c.area),
      descricao, fornecedor_nome: texto(c.forn), atribuido_a: atribuido, status: st.valor, status_legado: texto(c.status),
      criado_por: null, autor_desconhecido: true, criado_em: criadoEm(c, avisos) ?? undefined,
    },
    foto: analisarFoto(c.foto),
    avisos,
  };
}

export function mapearOcorrencia(o, grafias) {
  const avisos = [];
  const b = bloco(o.bloco);
  const apto = texto(o.apto)?.toUpperCase();
  if (b === null) return { pular: `bloco "${o.bloco ?? ''}" inválido (o Jurídico exige bloco 1 a 4)` };
  if (!apto || apto.length > 12) return { pular: `apartamento "${o.apto ?? ''}" inválido` };
  const st = traduzir('status_ocorrencia', o.status, grafias);
  const cat = traduzir('categoria_ocorrencia', o.categoria, grafias);
  const acao = traduzir('acao_ocorrencia', o.acao, grafias);
  if (!st.conhecido) avisos.push(`situação "${o.status ?? ''}" desconhecida: ficou "aberta" (original guardado)`);
  if (!cat.conhecido) avisos.push(`categoria "${o.categoria ?? ''}" desconhecida: ficou "outros"`);
  if (!acao.conhecido) avisos.push(`ação "${o.acao ?? ''}" desconhecida: ficou "nenhuma"`);
  const criado = criadoEm(o, avisos);
  const reg = horaAntiga(o.data_reg, criado);
  // Campo do fato igual ao do registro = valor sugerido pelo app, sem edição: mesmo fuso do registro.
  const fato = String(o.data_ocorr ?? '').trim() && String(o.data_ocorr).trim() === String(o.data_reg ?? '').trim()
    ? reg : horaAntiga(o.data_ocorr, criado, { digitavel: true });
  if (fato.invalido) avisos.push(`data do fato "${o.data_ocorr}" ilegível`);
  const registro = reg.valor ?? criado;
  let multa = null;
  if (o.multa !== null && o.multa !== undefined && o.multa !== '') {
    const n = Number(String(o.multa).replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) multa = Math.round(n * 100);
    else avisos.push(`multa "${o.multa}" ilegível`);
  }
  let descricao = texto(o.descricao);
  if (!descricao) { descricao = '(sem descrição no sistema anterior)'; avisos.push('sem descrição'); }
  const juridico = o.juridico === true || o.juridico === 'true';
  return {
    registro: {
      id_legado: Number(o.id), bloco: b, apto, data_fato: fato.valor, data_fato_aproximada: fato.aproximado || !fato.valor,
      data_registro: registro ?? undefined, categoria: cat.valor, acao: acao.valor, multa_centavos: multa, descricao,
      nota_interna: texto(o.nota), status: st.valor, status_legado: texto(o.status), enviado_juridico: juridico,
      enviado_juridico_em: juridico ? (instante(o.data_juridico).valor ?? criado ?? undefined) : null,
      criado_por: null, autor_desconhecido: true, criado_em: criado ?? undefined,
    },
    foto: analisarFoto(o.foto),
    contagens: { 'data do registro convertida de UTC': reg.utc ? 1 : 0, 'data do fato convertida de UTC': fato.utc ? 1 : 0 },
    avisos,
  };
}

export function mapearIdeia(i, grafias) {
  const avisos = [];
  const cat = categoriaIdeia(i.categoria, grafias);
  if (!cat.conhecido && texto(i.categoria)) avisos.push(`categoria "${i.categoria}" sem equivalente: ficou "outros"`);
  const t = texto(i.texto);
  if (!t) return { pular: 'ideia sem texto' };
  const arquivada = i.arquivada === true || i.arquivada === 'true';
  const criado = criadoEm(i, avisos);
  return {
    registro: {
      id_legado: Number(i.id), texto: t, categoria: cat.valor, expansao_ia: texto(i.ai_expansao), arquivada,
      arquivada_em: arquivada ? (criado ?? undefined) : null, criado_por: null, autor_desconhecido: true, criado_em: criado ?? undefined,
    },
    avisos,
  };
}
