// Telas da versão nova no tamanho do iPhone, com dados FICTÍCIOS, para ver sem precisar do computador.
// Rode depois do mês fictício (Supabase LOCAL e `npm run dev` no ar):
//
//   npm run mes-ficticio && node scripts/dev/vitrine-iphone.mjs
//
// Acrescenta chamados, preventivas, equipamentos, ocorrências, obras, ideias e contratos fictícios (sem mexer nos
// pagamentos de novembro) e grava as capturas em saida/iphone/ (fora do Git) com um indice.json.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CONTAS_TESTE, entrar, ok, sql } from '../../tests/apoio.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:8360/v2/';
const SAIDA = new URL('../../saida/iphone/', import.meta.url).pathname;
const IPHONE = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

// ---------- dados fictícios dos outros setores ----------
async function dados() {
  if (sql(`select count(*) from public.m360_periodos`) === '0') throw new Error('Rode antes: npm run mes-ficticio');
  if (sql(`select count(*) from public.m360_equipamentos`) !== '0') return; // já preparado
  const s = await entrar('sindico'), z = await entrar('zeladora'), p = await entrar('portaria');

  const eq = {};
  for (const [k, nome, local] of [['elev', 'Elevador do bloco 1', 'Bloco 1'], ['bomba', 'Bomba d’água do reservatório', 'Casa de máquinas'],
    ['portao', 'Portão da garagem', 'Garagem']]) {
    eq[k] = ok(await s.from('m360_equipamentos').insert({ nome, local, fornecedor_nome: k === 'elev' ? 'Elevadores Fictícios Ltda' : null })
      .select().single(), nome);
  }
  ok(await s.from('m360_planos_preventivos').insert([
    { equipamento_id: eq.bomba.id, titulo: 'Revisão mensal da bomba', intervalo: 1, unidade: 'mes', proximo_vencimento: '2026-12-08',
      responsavel: 'zeladora', checklist: [{ id: 'i1', texto: 'Verificar ruído' }, { id: 'i2', texto: 'Conferir pressão no manômetro' },
        { id: 'i3', texto: 'Limpar o cesto do pré-filtro' }] },
    { equipamento_id: eq.elev.id, titulo: 'Manutenção mensal do elevador', intervalo: 1, unidade: 'mes', proximo_vencimento: '2026-12-15',
      responsavel: 'fornecedor', fornecedor_nome: 'Elevadores Fictícios Ltda', checklist: [] },
    { titulo: 'Limpeza da caixa d’água', intervalo: 6, unidade: 'mes', proximo_vencimento: '2027-01-20', responsavel: 'fornecedor',
      checklist: [] },
    { equipamento_id: eq.portao.id, titulo: 'Lubrificar trilhos do portão', intervalo: 3, unidade: 'mes', proximo_vencimento: '2026-12-03',
      responsavel: 'zeladora', checklist: [{ id: 'i1', texto: 'Limpar trilho' }, { id: 'i2', texto: 'Lubrificar roldanas' }] },
  ]), 'preventivas');

  // Chamados: três da portaria (um urgente aguardando fornecedor, um em aberto, um concluído), dois da zeladora e do síndico.
  const lampada = ok(await p.from('m360_chamados').insert({ descricao: 'Lâmpada queimada no hall do bloco 2', local_tipo: 'area_comum',
    area: 'Hall do bloco 2' }).select().single(), 'c1');
  ok(await z.from('m360_chamados').insert({ descricao: 'Torneira da área gourmet pingando', local_tipo: 'area_comum', area: 'Área gourmet' }), 'c2');
  const portao = ok(await p.from('m360_chamados').insert({ descricao: 'Portão de veículos não fecha. A folha para no meio do curso e volta a abrir.',
    local_tipo: 'area_comum', area: 'Acesso da garagem', prioridade: 'urgente' }).select().single(), 'c3');
  ok(await s.from('m360_chamados').update({ equipamento_id: eq.portao.id, atribuido_a: z.uid, fornecedor_nome: 'Automação Fictícia Ltda',
    status: 'aguardando_fornecedor' }).eq('id', portao.id), 'c3 fornecedor');
  const interfone = ok(await p.from('m360_chamados').insert({ descricao: 'Interfone do apartamento sem som', local_tipo: 'apartamento', bloco: 3,
    apto: '304' }).select().single(), 'c4');
  const c5 = ok(await s.from('m360_chamados').insert({ descricao: 'Trocar lâmpadas da garagem do bloco 4', local_tipo: 'area_comum',
    area: 'Garagem do bloco 4', atribuido_a: z.uid }).select().single(), 'c5');
  ok(await z.from('m360_chamados').update({ status: 'concluido' }).eq('id', c5.id), 'c5 concluído');
  ok(await s.from('m360_chamados').update({ status: 'concluido' }).eq('id', lampada.id), 'c1 concluído');
  // Horários plausíveis de abertura e de última atualização (o histórico acompanha o mesmo deslocamento).
  const deslocar = (id, intervalo) => sql(`
    alter table public.m360_chamados disable trigger m360_chamados_tocar;
    alter table public.m360_chamados disable trigger m360_chamados_historico;
    update public.m360_chamados set criado_em = criado_em - interval '${intervalo}', atualizado_em = atualizado_em - interval '${intervalo}',
           concluido_em = concluido_em - interval '${intervalo}' where id = '${id}';
    update public.m360_historico set em = em - interval '${intervalo}' where tabela = 'm360_chamados' and registro_id = '${id}';
    alter table public.m360_chamados enable trigger m360_chamados_historico;
    alter table public.m360_chamados enable trigger m360_chamados_tocar;`);
  deslocar(portao.id, '47 minutes');
  deslocar(interfone.id, '1 day 2 hours');
  deslocar(lampada.id, '3 days 5 hours');
  deslocar(c5.id, '2 days 1 hour');

  ok(await s.from('m360_ocorrencias').insert({ bloco: 3, apto: '204', categoria: 'barulho', acao: 'aviso_whatsapp',
    data_fato: '2026-11-28T23:40:00-03:00', descricao: 'Som alto depois das 22h, relatado pela portaria (ocorrência fictícia).' }), 'o1');
  const o2 = ok(await s.from('m360_ocorrencias').insert({ bloco: 1, apto: '102', categoria: 'estacionamento', acao: 'notificacao',
    status: 'notificada', data_fato: '2026-12-01T19:15:00-03:00', descricao: 'Carro parado na vaga de visitantes por três dias (ocorrência fictícia).' })
    .select().single(), 'o2');
  ok(await s.from('m360_notificacoes').insert({ ocorrencia_id: o2.id, tipo: 'notificacao', data: '2026-12-02', prazo: '2026-12-09',
    descricao: 'Notificação entregue pela portaria; prazo de 7 dias para responder.', acompanhar: true }), 'notificação');

  ok(await s.from('m360_obras').insert([
    { titulo: 'Pintura da fachada do bloco 4', valor_aprovado_centavos: 4800000, aprovado_em: '2026-10-15',
      aprovacao_referencia: 'Assembleia de 15/10/2026', status: 'em_andamento', inicio: '2026-11-16', fim_previsto: '2027-02-28' },
    { titulo: 'Troca do piso do salão de festas', valor_aprovado_centavos: 1850000, aprovado_em: '2026-10-15', status: 'planejada' },
  ]), 'obras');
  ok(await s.from('m360_ideias').insert([
    { texto: 'Carregador para carro elétrico na garagem, com cobrança por unidade', categoria: 'melhorias' },
    { texto: 'Iluminação do jardim com LED e sensor de presença', categoria: 'melhorias' },
    { texto: 'Festa junina no salão de festas', categoria: 'eventos' },
  ]), 'ideias');
  const hoje = sql(`select public.m360_hoje()`);
  const dias = (n) => sql(`select ('${hoje}'::date + ${n})::text`);
  ok(await s.from('m360_contratos').insert([
    { fornecedor_nome: 'Elevadores Fictícios Ltda', objeto: 'Manutenção mensal dos elevadores', vencimento: dias(20), antecedencia_dias: 30,
      valor_mensal_centavos: 120000, setor: 'manutencoes' },
    { fornecedor_nome: 'Seguradora Fictícia', objeto: 'Seguro predial', vencimento: dias(200), antecedencia_dias: 45, setor: 'administrativo' },
  ]), 'contratos');
}

// ---------- capturas ----------
const indice = [];
let navegador;

async function sessao(papel, tema = 'claro') {
  navegador ??= await chromium.launch({ args: ['--lang=pt-BR'], env: { ...process.env, LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR' } });
  const ctx = await navegador.newContext(IPHONE);
  await ctx.addInitScript((t) => localStorage.setItem('m360.tema', t), tema);
  const pg = await ctx.newPage();
  await pg.goto(BASE);
  if (papel) {
    const c = CONTAS_TESTE[papel];
    await pg.fill('input[name=usuario]', c.login);
    await pg.fill('input[name=senha]', c.senha);
    await pg.click('button[type=submit]');
    await pronto(pg);
  }
  return pg;
}
async function pronto(pg) {
  await pg.waitForFunction(() => { const t = document.querySelector('#tela'); return t && t.dataset.rota === (location.hash || '#/'); },
    null, { timeout: 15000 });
  await pg.waitForLoadState('networkidle');
  await pg.waitForTimeout(250);
}
async function ir(pg, rota) { await pg.goto(BASE + rota); await pronto(pg); }

// Tela inteira (rolagem) sem a barra de atalhos, e a barra à parte: a página mostra a barra fixa no rodapé do celular.
async function capturar(pg, id, papel, titulo, texto) {
  const barra = pg.locator('.atalhos');
  let arquivoBarra = null;
  if (await barra.count() && await barra.isVisible()) {
    arquivoBarra = `barra-${papel}-${id}.jpg`;
    await barra.screenshot({ path: SAIDA + arquivoBarra, type: 'jpeg', quality: 82 });
  }
  const css = await pg.addStyleTag({ content: '.atalhos{display:none!important} .toast-area{display:none!important}' });
  await pg.screenshot({ path: `${SAIDA}${id}.jpg`, fullPage: true, type: 'jpeg', quality: 82 });
  await css.evaluate((e) => e.remove());
  indice.push({ id, papel, titulo, texto, imagem: `${id}.jpg`, barra: arquivoBarra });
  console.log('captura:', id);
}

try {
  mkdirSync(SAIDA, { recursive: true });
  await dados();
  if (process.argv.includes('--so-dados')) { console.log('Dados fictícios dos outros setores prontos.'); process.exit(0); }

  let pg = await sessao(null);
  await capturar(pg, 'entrada', 'todos', 'Entrada', 'Usuário e senha; cada pessoa tem a sua conta.');
  await pg.context().close();

  pg = await sessao('sindico');
  await capturar(pg, 'central', 'sindico', 'Central', 'Os 5 setores com resumo real e "Entrar".');
  await ir(pg, '#/enviar');
  await capturar(pg, 'enviar', 'sindico', 'Enviar documento', 'Câmera, foto ou PDF. O original fica guardado em área privada.');
  await ir(pg, '#/s/administrativo');
  await capturar(pg, 'administrativo', 'sindico', 'Administrativo', 'Documentos a classificar, busca, contratos com lembrete.');
  const doc = sql(`select d.id from public.m360_documentos d join public.m360_arquivos a on a.id = d.arquivo_id
                   where a.nome_original = 'pix-serralheria.png' limit 1`);
  await ir(pg, `#/documento/${doc}`);
  await capturar(pg, 'conferir', 'sindico', 'Conferir documento', 'Original e campos; sem leitura automática, preencher à mão.');
  await ir(pg, '#/gastos');
  await capturar(pg, 'gastos', 'sindico', 'Gastos do mês', 'Cada pagamento do caixa aberto, com "Nota pendente" onde falta nota.');
  await ir(pg, '#/s/financeiro');
  await capturar(pg, 'financeiro', 'sindico', 'Financeiro', 'Caixa aberto, pendências, revisão e fechamentos.');
  await ir(pg, '#/fechamento');
  await capturar(pg, 'fechamento', 'sindico', 'Fechar caixa', 'Prévia com o corte explicado; justificativa em cada pendência.');
  await ir(pg, '#/s/juridico');
  await capturar(pg, 'juridico', 'sindico', 'Jurídico', 'Só o síndico. Ocorrências por unidade e notificações a acompanhar.');
  await ir(pg, '#/s/manutencoes');
  await capturar(pg, 'manutencoes', 'sindico', 'Manutenções', 'Chamados, preventivas e equipamentos.');
  const portao = sql(`select id from public.m360_chamados where descricao like 'Portão de veículos%' limit 1`);
  await ir(pg, `#/chamado/${portao}`);
  await capturar(pg, 'chamado', 'sindico', 'Um chamado', 'Situação, responsável e histórico de cada mudança.');
  await ir(pg, '#/s/obras');
  await capturar(pg, 'obras', 'sindico', 'Obras e Melhorias', 'Aprovado, pago e saldo de cada obra; ideias que nunca viram despesa.');
  await pg.context().close();

  pg = await sessao('sindico', 'escuro');
  await capturar(pg, 'central-escuro', 'sindico', 'Central no tema escuro', 'O tema escolhido fica lembrado.');
  await pg.context().close();

  pg = await sessao('zeladora');
  await capturar(pg, 'zeladora', 'zeladora', 'Zeladora', 'Só o trabalho dela: serviços atribuídos, preventivas e abrir chamado.');
  await ir(pg, '#/chamado/novo');
  await capturar(pg, 'novo-chamado', 'zeladora', 'Fotografar e abrir chamado', 'Foto, local e descrição; confirmado só quando foto e registro estão no servidor.');
  await pg.context().close();

  pg = await sessao('portaria');
  await capturar(pg, 'portaria', 'portaria', 'Portaria', 'Abre chamados e acompanha os seus. Jurídico e Financeiro não aparecem.');
  await pg.context().close();

  writeFileSync(SAIDA + 'indice.json', JSON.stringify(indice, null, 2));
  console.log(`${indice.length} telas em ${SAIDA}`);
} finally {
  await navegador?.close();
}
