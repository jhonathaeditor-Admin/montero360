#!/usr/bin/env node
// Migração dos dados do Montero360 antigo → tabelas m360_*, com relatório de conferência e reversão.
//
//   node scripts/migracao/migrar.mjs simular  [--local] [--email-sindico=EMAIL]   ← só lê e relata (padrão seguro)
//   node scripts/migracao/migrar.mjs executar [--local] [--email-sindico=EMAIL] [--confirmo-producao]
//   node scripts/migracao/migrar.mjs conferir [--local]                            ← compara antigo × novo, registro a registro
//   node scripts/migracao/migrar.mjs reverter [--local] [--simular] [--confirmo-producao] [--forcar]
//        (no Supabase publicado, sem --confirmo-producao a reversão só SIMULA e relata o que seria removido)
//
// Credenciais vêm SÓ do ambiente (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY), nunca do código. --local usa o Supabase local.
// As tabelas antigas (chamados, ocorrencias, ideias, usuarios) são apenas LIDAS: o app antigo continua funcionando.
// A senha antiga (texto puro) não é lida. Nada das tabelas do Vagas é tocado.
// Relatório: saida/migracao/<data-hora>-<modo>/relatorio.md (+ .json). Contém dados de moradores: guarde em local privado.
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapearChamado, mapearIdeia, mapearOcorrencia, mapearUsuario } from './legado.mjs';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DOMINIO = 'contas.montero360.invalid';
const ORIGEM_CONTA = 'migracao-legado';
const TABELAS_NOVAS = { chamados: 'm360_chamados', ocorrencias: 'm360_ocorrencias', ideias: 'm360_ideias' };
const COLUNAS_USUARIO = ['id, username, label, role, ativo, acesso_painel, acesso_chamados, acesso_ocorrencias, acesso_ideias, pode_abrir_chamado',
  'id, username, label, role, ativo'];

// ---------------------------------------------------------------------------------------
export async function conectar({ local }) {
  if (local) {
    const { ambiente } = await import('../dev/ambiente.mjs');
    const a = ambiente();
    return { db: cliente(a.url, a.service), host: new URL(a.url).host, local: true };
  }
  const url = process.env.SUPABASE_URL, chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (nunca no código), ou use --local.');
  return { db: cliente(url, chave), host: new URL(url).host, local: /^(127\.0\.0\.1|localhost)(:|$)/.test(new URL(url).host) };
}
const cliente = (url, chave) => createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

function ok(r, contexto) {
  if (r.error) throw new Error(`${contexto}: ${r.error.message}`);
  return r.data;
}
const tabelaAusente = (e) => /does not exist|Could not find the table|schema cache|relation .* does not exist/i.test(e?.message ?? '');

async function lerTudo(db, tabela, colunas = '*') {
  const linhas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db.from(tabela).select(colunas).order('id').range(de, de + 999);
    if (error) {
      if (de === 0 && tabelaAusente(error)) return { ausente: true, linhas: [] };
      throw Object.assign(new Error(`${tabela}: ${error.message}`), { causa: error });
    }
    linhas.push(...data);
    if (data.length < 1000) return { ausente: false, linhas };
  }
}

async function lerOrigem(db) {
  const origem = {};
  for (const t of ['chamados', 'ocorrencias', 'ideias']) origem[t] = await lerTudo(db, t);
  for (const [i, colunas] of COLUNAS_USUARIO.entries()) {
    try { origem.usuarios = await lerTudo(db, 'usuarios', colunas); break; } catch (e) {
      if (i === COLUNAS_USUARIO.length - 1 || !/column/i.test(e.message)) throw e;
    }
  }
  return origem;
}

// Impressão digital das tabelas antigas: igual antes e depois = nada foi alterado nelas.
function impressao(linhas) {
  return createHash('sha256').update(JSON.stringify(linhas)).digest('hex').slice(0, 16);
}

async function idsLegados(db, tabela, colunas = 'id, id_legado') {
  const mapa = new Map();
  for (let de = 0; ; de += 1000) {
    const data = ok(await db.from(tabela).select(colunas).not('id_legado', 'is', null).order('id_legado').range(de, de + 999), tabela);
    for (const r of data) mapa.set(Number(r.id_legado), r);
    if (data.length < 1000) return mapa;
  }
}

async function usuariosAuth(db) {
  const todos = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`contas: ${error.message}`);
    todos.push(...data.users);
    if (data.users.length < 200) return todos;
  }
}

function lotes(lista, n = 100) { const r = []; for (let i = 0; i < lista.length; i += n) r.push(lista.slice(i, i + n)); return r; }

function novoRelatorio(modo, host) {
  return {
    modo, destino: host, iniciado_em: new Date().toISOString(), grafias: new Map(), contas: [], senha_sindico: null,
    tabelas: Object.fromEntries(['usuarios', 'chamados', 'ocorrencias', 'ideias'].map((t) => [t, {
      ausente: false, lidos: 0, migrados_agora: 0, ja_migrados: 0, nao_migrados: [], falhas: [], avisos: [], amostras: [], autor_desconhecido: 0, contagens: {},
    }])),
    fotos: { recuperadas: 0, irrecuperaveis: 0, ja_tratadas: 0, detalhes: [] },
    conferencia: null, impressoes: {}, reversao: null,
  };
}

// ---------------------------------------------------------------------------------------
// Contas: criadas com senha aleatória que ninguém vê (o síndico gera uma temporária em Configurações → Contas),
// troca obrigatória no primeiro acesso. O síndico é ligado à conta existente pelo e-mail informado.
async function migrarContas(db, usuarios, rel, { simular, emailSindico }) {
  const perfis = ok(await db.from('m360_perfis').select('user_id, login, papel, ativo, id_legado'), 'perfis');
  const auth = await usuariosAuth(db);
  const t = rel.tabelas.usuarios;
  for (const u of usuarios) {
    t.lidos++;
    const { perfil, avisos } = mapearUsuario(u, rel.grafias);
    const item = { id_legado: perfil.id_legado, login: perfil.login, nome: perfil.nome, papel: perfil.papel, ativo: perfil.ativo, acao: '', avisos };
    rel.contas.push(item);
    if (avisos.length) t.avisos.push({ id: perfil.id_legado, avisos });
    if (perfis.some((p) => Number(p.id_legado) === perfil.id_legado)) { item.acao = 'já migrada'; t.ja_migrados++; continue; }
    let alvo = null;
    if (perfil.papel === 'sindico' && emailSindico) {
      const a = auth.find((x) => x.email?.toLowerCase() === emailSindico.toLowerCase());
      if (a) alvo = perfis.find((p) => p.user_id === a.id) ?? { user_id: a.id, semPerfil: true };
    }
    alvo ??= perfis.find((p) => p.login === perfil.login);
    if (alvo && !alvo.semPerfil && alvo.id_legado !== null && alvo.id_legado !== undefined) alvo = null; // já ligada a outra conta antiga
    if (simular) { item.acao = alvo ? 'seria ligada à conta existente' : 'seria criada'; t.migrados_agora++; continue; }
    try {
      if (alvo && !alvo.semPerfil) {
        ok(await db.from('m360_perfis').update({ id_legado: perfil.id_legado }).eq('user_id', alvo.user_id), 'ligar conta');
        item.acao = 'ligada à conta existente (mantém senha e papel atuais)';
        if (alvo.papel !== perfil.papel) item.avisos.push(`papel antigo "${perfil.papel}" ≠ papel atual "${alvo.papel}": mantido o atual`);
      } else {
        let userId = alvo?.user_id;
        let senhaVisivel = null;
        if (!userId) {
          const email = perfil.papel === 'sindico' && emailSindico ? emailSindico : `${perfil.login}@${DOMINIO}`;
          const senha = randomBytes(18).toString('base64url');
          if (perfil.papel === 'sindico') senhaVisivel = senha;
          const r = await db.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: perfil.nome, origem: ORIGEM_CONTA } });
          if (r.error) throw new Error(r.error.message);
          userId = r.data.user.id;
        }
        ok(await db.from('m360_perfis').insert({ user_id: userId, ...perfil }), 'perfil');
        perfis.push({ user_id: userId, login: perfil.login, papel: perfil.papel, ativo: perfil.ativo, id_legado: perfil.id_legado });
        item.acao = alvo ? 'perfil criado para a conta existente' : 'criada (troca de senha obrigatória)';
        if (senhaVisivel) rel.senha_sindico = { login: perfil.login, senha: senhaVisivel };
      }
      t.migrados_agora++;
    } catch (e) {
      item.acao = 'falhou';
      t.falhas.push({ id: perfil.id_legado, motivo: e.message });
    }
  }
}

// A "Zeladora" do app antigo vira a conta de zeladora: a migrada, se for uma só; senão a única existente.
async function contaZeladora(db) {
  const z = ok(await db.from('m360_perfis').select('user_id, id_legado').eq('papel', 'zeladora').eq('ativo', true), 'zeladora');
  const migradas = z.filter((p) => p.id_legado !== null);
  if (migradas.length === 1) return migradas[0].user_id;
  return z.length === 1 ? z[0].user_id : null;
}

// ---------------------------------------------------------------------------------------
async function migrarTabela(db, nome, linhas, mapear, rel, { simular }) {
  const t = rel.tabelas[nome];
  const ja = await idsLegados(db, TABELAS_NOVAS[nome]);
  const novos = [];
  const fotos = new Map();
  for (const linha of linhas) {
    t.lidos++;
    const id = Number(linha.id);
    const m = mapear(linha);
    if (m.pular) { t.nao_migrados.push({ id, motivo: m.pular }); continue; }
    if (m.avisos.length) t.avisos.push({ id, avisos: m.avisos });
    for (const [k, n] of Object.entries(m.contagens ?? {})) t.contagens[k] = (t.contagens[k] ?? 0) + n;
    if (m.foto) fotos.set(id, m.foto);
    t.autor_desconhecido++;
    if (t.amostras.length < 5) t.amostras.push({ antigo: resumoAntigo(nome, linha), novo: m.registro });
    if (ja.has(id)) { t.ja_migrados++; continue; }
    novos.push(m.registro);
  }
  if (simular) {
    t.migrados_agora = novos.length;
    for (const [id, f] of fotos) contarFoto(rel, nome, id, f, ja.has(id) ? 'ja' : 'nova');
    return;
  }
  for (const lote of lotes(novos)) {
    const r = await db.from(TABELAS_NOVAS[nome]).insert(lote).select('id, id_legado');
    if (!r.error) { r.data.forEach((x) => ja.set(Number(x.id_legado), x)); t.migrados_agora += r.data.length; continue; }
    for (const reg of lote) { // lote recusado: um a um, para apontar o registro com problema
      const um = await db.from(TABELAS_NOVAS[nome]).insert(reg).select('id, id_legado').single();
      if (um.error) t.falhas.push({ id: reg.id_legado, motivo: um.error.message });
      else { ja.set(Number(um.data.id_legado), um.data); t.migrados_agora++; }
    }
  }
  await migrarFotos(db, nome, fotos, ja, rel);
}

function resumoAntigo(nome, l) {
  const campos = { chamados: ['id', 'tipo', 'prio', 'local', 'bloco', 'apto', 'area', 'descricao', 'forn', 'atrib', 'status', 'criado_em'],
    ocorrencias: ['id', 'bloco', 'apto', 'data_ocorr', 'data_reg', 'categoria', 'acao', 'multa', 'descricao', 'status', 'juridico', 'criado_em'],
    ideias: ['id', 'texto', 'categoria', 'arquivada', 'criado_em'] }[nome];
  const r = Object.fromEntries(campos.filter((c) => c in l).map((c) => [c, l[c]]));
  if (l.foto) r.foto = `(${String(l.foto).length} caracteres)`;
  return r;
}

function contarFoto(rel, nome, id, f, estado) {
  if (estado === 'ja') { rel.fotos.ja_tratadas++; return; }
  if (f.recuperavel) rel.fotos.recuperadas++; else rel.fotos.irrecuperaveis++;
  rel.fotos.detalhes.push({ tabela: nome, id, recuperavel: f.recuperavel, detalhe: f.recuperavel ? `${f.mime}, ${f.bytes.length} bytes` : f.detalhe });
}

// Foto inteira → Storage privado + anexo. Incompleta → anexo marcado como irrecuperável (o app mostra "Reanexar").
async function migrarFotos(db, nome, fotos, mapa, rel) {
  if (!fotos.size) return;
  const entidade = nome === 'chamados' ? 'chamado' : 'ocorrencia';
  const bucket = nome === 'chamados' ? 'm360-operacional' : 'm360-juridico';
  const papel = nome === 'chamados' ? 'foto_abertura' : 'evidencia';
  const ids = [...fotos.keys()].map((id) => mapa.get(id)?.id).filter(Boolean);
  const tratados = new Set();
  for (const lote of lotes(ids, 150)) {
    const anx = ok(await db.from('m360_anexos').select('entidade_id, legado_irrecuperavel, arquivo:m360_arquivos(origem_legado)').eq('entidade', entidade).in('entidade_id', lote), 'anexos');
    anx.filter((a) => a.legado_irrecuperavel || a.arquivo?.origem_legado).forEach((a) => tratados.add(a.entidade_id));
  }
  for (const [idLegado, f] of fotos) {
    const novo = mapa.get(idLegado);
    if (!novo) continue;
    if (tratados.has(novo.id)) { rel.fotos.ja_tratadas++; continue; }
    try {
      if (f.recuperavel) {
        const caminho = `legado/${nome}/${idLegado}.${f.ext}`;
        const up = await db.storage.from(bucket).upload(caminho, f.bytes, { contentType: f.mime, upsert: true });
        if (up.error) throw new Error(`Storage: ${up.error.message}`);
        let arq = ok(await db.from('m360_arquivos').select('id').eq('bucket', bucket).eq('caminho', caminho).maybeSingle(), 'arquivo');
        arq ??= ok(await db.from('m360_arquivos').insert({ bucket, caminho, nome_original: `${nome}-${idLegado}.${f.ext}`, mime: f.mime, tamanho: f.bytes.length,
          sha256: createHash('sha256').update(f.bytes).digest('hex'), enviado_por: null, origem_legado: `${nome}.foto#${idLegado}` }).select('id').single(), 'arquivo');
        ok(await db.from('m360_anexos').insert({ arquivo_id: arq.id, entidade, entidade_id: novo.id, papel, criado_por: null }), 'anexo');
      } else {
        ok(await db.from('m360_anexos').insert({ arquivo_id: null, entidade, entidade_id: novo.id, papel, legado_irrecuperavel: true,
          legado_detalhe: f.detalhe, criado_por: null }), 'anexo');
      }
      contarFoto(rel, nome, idLegado, f, 'nova');
    } catch (e) {
      rel.tabelas[nome].falhas.push({ id: idLegado, motivo: `foto: ${e.message}` });
    }
  }
}

// ---------------------------------------------------------------------------------------
// Conferência registro a registro: o que foi migrado bate com o antigo?
async function conferir(db, origem, rel) {
  const zeladora = await contaZeladora(db);
  const res = { conferidos: 0, iguais: 0, divergencias: [], faltando: [] };
  const comparar = async (nome, linhas, mapear, campos) => {
    const novos = await idsLegados(db, TABELAS_NOVAS[nome], `id, id_legado, ${campos.join(', ')}`);
    for (const l of linhas) {
      const m = mapear(l);
      if (m.pular) continue;
      const n = novos.get(Number(l.id));
      res.conferidos++;
      if (!n) { res.faltando.push({ tabela: nome, id: Number(l.id) }); continue; }
      const dif = campos.filter((c) => !igual(c, m.registro[c], n[c]));
      if (dif.length) res.divergencias.push({ tabela: nome, id: Number(l.id), campos: dif.map((c) => ({ campo: c, esperado: m.registro[c], gravado: n[c] })) });
      else res.iguais++;
    }
  };
  await comparar('chamados', origem.chamados.linhas, (l) => mapearChamado(l, { zeladora }),
    ['tipo', 'prioridade', 'local_tipo', 'bloco', 'apto', 'area', 'descricao', 'fornecedor_nome', 'status', 'status_legado', 'criado_em', 'autor_desconhecido']);
  await comparar('ocorrencias', origem.ocorrencias.linhas, (l) => mapearOcorrencia(l),
    ['bloco', 'apto', 'data_fato', 'categoria', 'acao', 'multa_centavos', 'descricao', 'nota_interna', 'status', 'status_legado', 'enviado_juridico', 'criado_em']);
  await comparar('ideias', origem.ideias.linhas, (l) => mapearIdeia(l), ['texto', 'categoria', 'expansao_ia', 'arquivada', 'criado_em']);
  rel.conferencia = res;
  return res;
}
function igual(campo, esperado, gravado) {
  if (esperado === undefined) return true; // o banco preencheu (ex.: data da migração quando não havia data)
  if (esperado === null || gravado === null) return esperado === gravado;
  if (/_em$|^data_/.test(campo)) return Date.parse(esperado) === Date.parse(gravado);
  return String(esperado) === String(gravado);
}

// ---------------------------------------------------------------------------------------
// Reversão: remove só o que a migração criou. Se algo novo já depende dos registros migrados, não apaga (explica o quê).
async function reverter(db, rel, { simular, forcar }) {
  const ids = {};
  for (const [nome, tabela] of Object.entries(TABELAS_NOVAS)) ids[nome] = [...(await idsLegados(db, tabela)).values()].map((r) => r.id);
  const todos = [...ids.chamados, ...ids.ocorrencias];
  const bloqueios = [];
  const contar = async (rotulo, consulta) => { const n = (await consulta).count ?? 0; if (n) bloqueios.push(`${rotulo}: ${n}`); };
  for (const lote of lotes(ids.chamados, 150)) {
    await contar('documentos ligados a chamados migrados', db.from('m360_documentos').select('id', { count: 'exact', head: true }).in('chamado_id', lote));
  }
  for (const lote of lotes(ids.ocorrencias, 150)) {
    await contar('notificações em ocorrências migradas', db.from('m360_notificacoes').select('id', { count: 'exact', head: true }).in('ocorrencia_id', lote));
    await contar('ocorrências novas marcadas como duplicata de migradas', db.from('m360_ocorrencias').select('id', { count: 'exact', head: true }).in('duplicata_de', lote).is('id_legado', null));
  }
  const anexosMigracao = [];
  for (const lote of lotes(todos, 150)) {
    const anx = ok(await db.from('m360_anexos').select('id, arquivo_id, legado_irrecuperavel, arquivo:m360_arquivos(bucket, caminho, origem_legado)').in('entidade_id', lote), 'anexos');
    for (const a of anx) {
      if (a.legado_irrecuperavel || a.arquivo?.origem_legado) anexosMigracao.push(a);
      else bloqueios.push(`foto/arquivo anexado depois da migração (anexo ${a.id})`);
    }
  }
  const alterados = [];
  for (const [nome, tabela] of Object.entries(TABELAS_NOVAS)) {
    for (const lote of lotes(ids[nome], 150)) {
      const h = ok(await db.from('m360_historico').select('registro_id').eq('tabela', tabela).eq('acao', 'alterado').in('registro_id', lote), 'histórico');
      alterados.push(...new Set(h.map((x) => `${nome}:${x.registro_id}`)));
    }
  }
  const contas = ok(await db.from('m360_perfis').select('user_id, login, id_legado').not('id_legado', 'is', null), 'perfis');
  const auth = new Map((await usuariosAuth(db)).map((u) => [u.id, u]));
  rel.reversao = { removidos: { chamados: ids.chamados.length, ocorrencias: ids.ocorrencias.length, ideias: ids.ideias.length, anexos: anexosMigracao.length },
    alterados_depois: alterados.length, bloqueios, contas: [], executada: false };
  if (bloqueios.length) { rel.reversao.motivo = 'Há registros novos que dependem dos migrados: nada foi apagado.'; return rel.reversao; }
  if (alterados.length && !forcar) { rel.reversao.motivo = `${alterados.length} registro(s) migrado(s) foram alterados depois (ex.: chamado concluído). Reverter perde essas alterações: repita com --forcar se for mesmo o caso.`; return rel.reversao; }
  if (simular) { rel.reversao.motivo = 'Simulação: nada foi apagado.'; return rel.reversao; }

  // 1) anexos e arquivos da migração (e os objetos no Storage)
  for (const lote of lotes(anexosMigracao.map((a) => a.id), 150)) {
    ok(await db.from('m360_anexos').update({ substituido_por: null }).in('substituido_por', lote), 'anexos');
    ok(await db.from('m360_anexos').delete().in('id', lote), 'anexos');
  }
  const arquivos = anexosMigracao.filter((a) => a.arquivo?.origem_legado);
  for (const a of arquivos) {
    ok(await db.from('m360_arquivos').delete().eq('id', a.arquivo_id), 'arquivo');
    const r = await db.storage.from(a.arquivo.bucket).remove([a.arquivo.caminho]);
    if (r.error) throw new Error(`Storage: ${r.error.message}`);
  }
  // 2) registros migrados e seu histórico
  for (const [nome, tabela] of Object.entries(TABELAS_NOVAS)) {
    if (nome === 'ocorrencias') for (const lote of lotes(ids[nome], 150)) ok(await db.from(tabela).update({ duplicata_de: null }).in('duplicata_de', lote), 'duplicatas');
    for (const lote of lotes(ids[nome], 150)) {
      ok(await db.from(tabela).delete().in('id', lote), tabela);
      ok(await db.from('m360_historico').delete().eq('tabela', tabela).in('registro_id', lote), 'histórico');
    }
  }
  // 3) contas: criadas pela migração e nunca usadas → apagadas; usadas → desativadas; ligadas a contas já existentes → só desligadas
  for (const p of contas) {
    const u = auth.get(p.user_id);
    if (u?.user_metadata?.origem === ORIGEM_CONTA && !u.last_sign_in_at) {
      const r = await db.auth.admin.deleteUser(p.user_id);
      if (r.error) throw new Error(`conta ${p.login}: ${r.error.message}`);
      rel.reversao.contas.push({ login: p.login, acao: 'apagada' });
    } else if (u?.user_metadata?.origem === ORIGEM_CONTA) {
      ok(await db.from('m360_perfis').update({ ativo: false, id_legado: null }).eq('user_id', p.user_id), 'perfil');
      rel.reversao.contas.push({ login: p.login, acao: 'já tinha sido usada: desativada (não apagada)' });
    } else {
      ok(await db.from('m360_perfis').update({ id_legado: null }).eq('user_id', p.user_id), 'perfil');
      rel.reversao.contas.push({ login: p.login, acao: 'conta existente: só desligada do registro antigo' });
    }
  }
  rel.reversao.executada = true;
  return rel.reversao;
}

// ---------------------------------------------------------------------------------------
function relatorioMarkdown(rel) {
  const L = [];
  const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const titulo = { simular: 'Simulação (nada foi gravado)', executar: 'Execução', conferir: 'Conferência', reverter: 'Reversão' }[rel.modo];
  L.push(`# Migração do Montero360 antigo — ${titulo}`, '', `Destino: \`${rel.destino}\` · início ${quando(rel.iniciado_em)} · fim ${quando(rel.terminado_em)} (horário de Brasília)`, '',
    '> Este relatório contém dados de moradores e da equipe. Guarde em local privado; não publique.', '');
  if (rel.erro) L.push(`**Interrompida:** ${rel.erro}`, '');
  if (rel.modo !== 'reverter') {
    L.push('## Resumo', '', '| Origem | Lidos | Migrados nesta execução | Já migrados antes | Não migrados | Falhas |', '|---|---:|---:|---:|---:|---:|');
    for (const [nome, t] of Object.entries(rel.tabelas)) {
      L.push(`| ${nome}${t.ausente ? ' (tabela não existe)' : ''} | ${t.lidos} | ${t.migrados_agora} | ${t.ja_migrados} | ${t.nao_migrados.length} | ${t.falhas.length} |`);
    }
    L.push('', `Conta de fechamento por tabela: lidos = migrados nesta execução + já migrados + não migrados + falhas.`, '');
    const contagens = Object.entries(rel.tabelas).flatMap(([nome, t]) => Object.entries(t.contagens).filter(([, n]) => n).map(([k, n]) => `${nome}: ${k} — ${n}`));
    if (contagens.length) {
      L.push('## Datas corrigidas', '', 'O app antigo preenchia data/hora com o horário UTC (3 h à frente de Brasília) sem indicar o fuso. Quando a data em UTC coincide com o momento do cadastro, ela foi convertida corretamente:', '');
      contagens.forEach((c) => L.push(`- ${c}`));
      L.push('');
    }
    L.push('## Autores', '', `O app antigo não registrava quem criou cada registro: ${rel.tabelas.chamados.autor_desconhecido} chamado(s), ${rel.tabelas.ocorrencias.autor_desconhecido} ocorrência(s) e ${rel.tabelas.ideias.autor_desconhecido} ideia(s) ficam como “autor desconhecido (sistema anterior)”.`, '');
    L.push('## Grafias antigas encontradas', '', '| Campo | Valor antigo | Valor novo | Quantidade | Reconhecida |', '|---|---|---|---:|---|');
    for (const g of [...rel.grafias.values()].sort((a, b) => a.campo.localeCompare(b.campo) || b.quantidade - a.quantidade)) {
      L.push(`| ${g.campo} | ${g.original === null || g.original === '' ? '(vazio)' : `“${g.original}”`} | ${g.valor} | ${g.quantidade} | ${g.conhecido ? 'sim' : '**não — confira**'} |`);
    }
    L.push('', '## Contas', '', '| Id antigo | Usuário | Nome | Papel | Ativa | Ação | Observações |', '|---|---|---|---|---|---|---|');
    for (const c of rel.contas) L.push(`| ${c.id_legado} | ${c.login} | ${c.nome} | ${c.papel} | ${c.ativo ? 'sim' : 'não'} | ${c.acao} | ${c.avisos.join('; ')} |`);
    L.push('', 'As senhas antigas não foram lidas nem migradas. Cada conta nova entra com senha temporária gerada pelo síndico em **Configurações → Contas → Redefinir senha** e troca no primeiro acesso.', '');
    L.push('## Fotos', '', `Recuperadas (arquivo inteiro, guardado em área privada): **${rel.fotos.recuperadas}** · Irrecuperáveis (gravadas incompletas pelo app antigo): **${rel.fotos.irrecuperaveis}** · Já tratadas antes: ${rel.fotos.ja_tratadas}`, '',
      'As irrecuperáveis aparecem no registro como “Foto antiga não recuperável”, com o botão **Reanexar** para o síndico.', '');
    for (const f of rel.fotos.detalhes) L.push(`- ${f.tabela} #${f.id}: ${f.recuperavel ? 'recuperada' : 'irrecuperável'} — ${f.detalhe}`);
    L.push('', '## Registros não migrados e falhas', '');
    let algum = false;
    for (const [nome, t] of Object.entries(rel.tabelas)) {
      for (const x of t.nao_migrados) { algum = true; L.push(`- ${nome} #${x.id}: não migrado — ${x.motivo} (continua no app antigo)`); }
      for (const x of t.falhas) { algum = true; L.push(`- ${nome} #${x.id}: **falha** — ${x.motivo}`); }
    }
    if (!algum) L.push('Nenhum.');
    L.push('', '## Avisos por registro', '');
    algum = false;
    for (const [nome, t] of Object.entries(rel.tabelas)) for (const a of t.avisos) { algum = true; L.push(`- ${nome} #${a.id}: ${a.avisos.join('; ')}`); }
    if (!algum) L.push('Nenhum.');
    L.push('', '## Amostras (antigo → novo)', '');
    for (const [nome, t] of Object.entries(rel.tabelas)) {
      for (const a of t.amostras) L.push(`- **${nome} #${a.antigo.id}**`, `  - antigo: \`${JSON.stringify(a.antigo)}\``, `  - novo: \`${JSON.stringify(a.novo)}\``);
    }
  }
  if (rel.conferencia) {
    const c = rel.conferencia;
    L.push('', '## Conferência registro a registro', '', `${c.iguais} de ${c.conferidos} registro(s) iguais ao antigo (campo a campo).`);
    for (const f of c.faltando) L.push(`- ${f.tabela} #${f.id}: **não encontrado** no novo`);
    for (const d of c.divergencias) L.push(`- ${d.tabela} #${d.id}: ${d.campos.map((x) => `${x.campo} esperado ${JSON.stringify(x.esperado)}, gravado ${JSON.stringify(x.gravado)}`).join('; ')}`);
  }
  if (Object.keys(rel.impressoes).length) {
    L.push('', '## Tabelas antigas intocadas', '', '| Tabela | Impressão antes | Impressão depois |', '|---|---|---|');
    for (const [t, v] of Object.entries(rel.impressoes)) L.push(`| ${t} | ${v.antes} | ${v.depois ?? '—'} |`);
  }
  if (rel.reversao) {
    const r = rel.reversao;
    L.push('', '## Reversão', '', r.executada ? '**Executada.**' : `**Não executada.** ${r.motivo ?? ''}`, '',
      `Registros migrados: ${r.removidos.chamados} chamado(s), ${r.removidos.ocorrencias} ocorrência(s), ${r.removidos.ideias} ideia(s), ${r.removidos.anexos} anexo(s).`,
      `Alterados depois da migração: ${r.alterados_depois}.`);
    for (const b of r.bloqueios) L.push(`- bloqueio: ${b}`);
    for (const c of r.contas) L.push(`- conta ${c.login}: ${c.acao}`);
  }
  L.push('', '## Como reverter', '', 'As tabelas antigas não são alteradas. Para desfazer a migração: `node scripts/migracao/migrar.mjs reverter` (primeiro sem `--confirmo-producao` para ver o que seria removido; veja docs/MIGRACAO.md).', '');
  return L.join('\n');
}

function salvarRelatorio(rel) {
  rel.terminado_em = new Date().toISOString();
  const carimbo = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(/[: ]/g, '-').slice(0, 16);
  const dir = join(RAIZ, 'saida', 'migracao', `${carimbo}-${rel.modo}-${randomBytes(2).toString('hex')}`);
  mkdirSync(dir, { recursive: true });
  const json = { ...rel, grafias: [...rel.grafias.values()], senha_sindico: undefined };
  writeFileSync(join(dir, 'relatorio.json'), JSON.stringify(json, null, 2), { mode: 0o600 });
  writeFileSync(join(dir, 'relatorio.md'), relatorioMarkdown(rel), { mode: 0o600 });
  return dir;
}

// ---------------------------------------------------------------------------------------
export async function rodar(modo, opcoes = {}) {
  if (!['simular', 'executar', 'conferir', 'reverter'].includes(modo)) throw new Error('Modo: simular | executar | conferir | reverter');
  const { db, host, local } = await conectar({ local: opcoes.local });
  if (modo === 'executar' && !local && !opcoes.confirmoProducao) {
    throw new Error(`"executar" no Supabase publicado (${host}) altera produção: rode antes "simular" e repita com --confirmo-producao quando autorizado.`);
  }
  const rel = novoRelatorio(modo, host);
  try {
    if (modo === 'reverter') {
      const simular = Boolean(opcoes.simular) || (!local && !opcoes.confirmoProducao);
      await reverter(db, rel, { simular, forcar: opcoes.forcar });
    } else {
      const origem = await lerOrigem(db);
      for (const t of Object.keys(origem)) {
        rel.tabelas[t].ausente = origem[t].ausente;
        rel.impressoes[t] = { antes: impressao(origem[t].linhas) };
      }
      if (modo === 'conferir') {
        for (const t of Object.keys(origem)) rel.tabelas[t].lidos = origem[t].linhas.length;
        await conferir(db, origem, rel);
      } else {
        const simular = modo === 'simular';
        await migrarContas(db, origem.usuarios.linhas, rel, { simular, emailSindico: opcoes.emailSindico });
        let zeladora = await contaZeladora(db);
        if (simular) { // a conta antiga da zeladora ainda não existe: a simulação mostra a quem ficaria atribuído
          const z = rel.contas.filter((c) => c.papel === 'zeladora' && c.ativo);
          if (z.length === 1) zeladora = `(conta migrada "${z[0].login}")`;
        }
        await migrarTabela(db, 'chamados', origem.chamados.linhas, (l) => mapearChamado(l, { zeladora }, rel.grafias), rel, { simular });
        await migrarTabela(db, 'ocorrencias', origem.ocorrencias.linhas, (l) => mapearOcorrencia(l, rel.grafias), rel, { simular });
        await migrarTabela(db, 'ideias', origem.ideias.linhas, (l) => mapearIdeia(l, rel.grafias), rel, { simular });
        if (!simular) await conferir(db, origem, rel);
      }
      const depois = await lerOrigem(db);
      for (const t of Object.keys(depois)) rel.impressoes[t].depois = impressao(depois[t].linhas);
    }
  } catch (e) {
    rel.erro = e.message;
  }
  rel.pasta = salvarRelatorio(rel);
  return rel;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [modo = 'simular', ...resto] = process.argv.slice(2);
  const f = Object.fromEntries(resto.map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
  const rel = await rodar(modo, { local: Boolean(f.local), emailSindico: f['email-sindico'], confirmoProducao: Boolean(f['confirmo-producao']), forcar: Boolean(f.forcar), simular: Boolean(f.simular) })
    .catch((e) => { console.error(`Erro: ${e.message}`); process.exit(2); });
  console.log(`Relatório: ${rel.pasta}/relatorio.md`);
  for (const [t, x] of Object.entries(rel.tabelas)) if (x.lidos || rel.modo !== 'reverter') console.log(`  ${t}: lidos ${x.lidos}, migrados agora ${x.migrados_agora}, já migrados ${x.ja_migrados}, não migrados ${x.nao_migrados.length}, falhas ${x.falhas.length}`);
  if (rel.conferencia) console.log(`  conferência: ${rel.conferencia.iguais}/${rel.conferencia.conferidos} iguais, ${rel.conferencia.divergencias.length} divergência(s), ${rel.conferencia.faltando.length} faltando`);
  if (rel.reversao) console.log(`  reversão: ${rel.reversao.executada ? 'executada' : `não executada — ${rel.reversao.motivo}`}`);
  // A senha temporária do síndico criado agora aparece SÓ aqui, uma vez (não vai para o relatório).
  if (rel.senha_sindico) console.log(`\n  Conta do síndico criada: usuário ${rel.senha_sindico.login} · senha temporária (anote agora; troca obrigatória no 1º acesso): ${rel.senha_sindico.senha}`);
  if (rel.erro) { console.error(`Interrompida: ${rel.erro}`); process.exit(1); }
}
