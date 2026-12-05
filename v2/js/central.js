// Central do síndico (5 setores com resumo real) e início da equipe (zeladora e portaria).
import { rpc } from './api.js';
import { estado, ROTULO_PAPEL } from './estado.js';
import { brl, dataBR, h, hojeISO, ICONES_SETOR, ROTULOS_SETOR, selo } from './ui.js';

function linha(rotulo, valor, tom) {
  return h('div', { class: 'linha-resumo' }, h('span', {}, rotulo), tom ? selo(valor, tom)
    : h('span', { class: /[a-zà-ú]/i.test(String(valor).replace(/^R\$/, '')) ? 'texto-valor' : 'num' }, valor));
}

function cartao(setor, linhas, alerta) {
  return h('article', { class: 'cartao', 'data-setor': setor, 'data-teste': `cartao-${setor}` },
    h('h2', {}, h('span', { class: 'ico', 'aria-hidden': 'true' }, ICONES_SETOR[setor]), ROTULOS_SETOR[setor]),
    alerta ?? null,
    h('div', { class: 'resumo' }, linhas),
    h('a', { class: 'btn primario largo entrar', href: `#/s/${setor}`, 'data-teste': `entrar-${setor}` }, 'Entrar'));
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export async function telaCentral() {
  const r = await rpc('m360_resumo_central');
  const a = r.administrativo, f = r.financeiro, j = r.juridico, m = r.manutencoes, o = r.obras;
  const prox = m.proxima_preventiva;
  const hoje = hojeISO();
  const obrasLinhas = o.lista.length
    ? o.lista.slice(0, 3).map((x) => h('div', { class: 'linha-resumo' }, h('span', {}, x.titulo),
        h('span', { class: 'num' }, x.saldo_centavos < 0 ? selo(`excedeu ${brl(-x.saldo_centavos)}`, 'verm') : `saldo ${brl(x.saldo_centavos)}`)))
    : [];
  return h('section', { class: 'central' },
    h('div', { class: 'central-titulo' }, h('h1', {}, 'Central'), h('p', { class: 'texto2' }, `Olá, ${estado.perfil.nome}. Escolha um setor.`)),
    h('div', { class: 'cartoes' },
      cartao('administrativo', [
        linha('Documentos a classificar', String(a.documentos_a_classificar), a.documentos_a_classificar ? 'ambar' : null),
        linha('Contratos vencendo', String(a.contratos_vencendo), a.contratos_vencendo ? 'ambar' : null),
        linha('Contratos vencidos', String(a.contratos_vencidos), a.contratos_vencidos ? 'verm' : null),
      ]),
      cartao('financeiro', [
        linha('Caixa aberto', f.periodo_rotulo ?? 'ainda não aberto'),
        linha('Pago no caixa', brl(f.total_pago_centavos)),
        linha('Nota pendente', String(f.notas_pendentes), f.notas_pendentes ? 'ambar' : null),
        linha('Itens para revisar', String(f.revisoes_abertas), f.revisoes_abertas ? 'ambar' : null),
      ]),
      cartao('juridico', [
        linha('Ocorrências em aberto', String(j.ocorrencias_abertas), j.ocorrencias_abertas ? 'ambar' : null),
        linha('Notificações a acompanhar', String(j.notificacoes_acompanhar)),
      ]),
      cartao('manutencoes', [
        linha('Chamados abertos', String(m.abertos)),
        linha('Urgentes', String(m.urgentes), m.urgentes ? 'verm' : null),
        linha('Próxima preventiva', prox ? `${dataBR(prox.data)} · ${prox.titulo}` : 'nenhuma agendada', prox && prox.data < hoje ? 'verm' : null),
      ]),
      cartao('obras', [linha('Em andamento', o.em_andamento ? plural(o.em_andamento, 'obra', 'obras') : 'nenhuma obra'), ...obrasLinhas]),
    ));
}

export async function telaEquipe() {
  const r = await rpc('m360_resumo_operacional');
  const zeladora = r.papel === 'zeladora';
  return h('section', { class: 'central' },
    h('div', { class: 'central-titulo' }, h('h1', {}, `Olá, ${estado.perfil.nome}`), h('p', { class: 'texto2' }, ROTULO_PAPEL[r.papel])),
    h('div', { class: 'cartoes' },
      h('article', { class: 'cartao', 'data-setor': 'manutencoes' },
        h('h2', {}, h('span', { class: 'ico', 'aria-hidden': 'true' }, '📷'), 'Abrir chamado com foto'),
        h('p', { class: 'texto2' }, 'Fotografe o problema, descreva e envie. O chamado só aparece como enviado depois de conferido no servidor.'),
        h('a', { class: 'btn primario largo entrar', href: '#/chamado/novo?foto=1', 'data-teste': 'equipe-novo-chamado' }, 'Fotografar e abrir chamado')),
      h('article', { class: 'cartao', 'data-setor': 'manutencoes' },
        h('h2', {}, h('span', { class: 'ico', 'aria-hidden': 'true' }, '🔧'), zeladora ? 'Meus serviços' : 'Meus chamados'),
        h('div', { class: 'resumo' },
          linha('Abertos por mim', String(r.meus_abertos)),
          zeladora ? linha('Atribuídos a mim', String(r.atribuidos_abertos), r.atribuidos_abertos ? 'ambar' : null) : null),
        h('a', { class: 'btn largo entrar', href: '#/s/manutencoes?aba=chamados' }, 'Ver chamados')),
      zeladora ? h('article', { class: 'cartao', 'data-setor': 'manutencoes' },
        h('h2', {}, h('span', { class: 'ico', 'aria-hidden': 'true' }, '🗓️'), 'Preventivas e checklists'),
        h('div', { class: 'resumo' }, linha('Vencendo em 7 dias', String(r.preventivas_7_dias), r.preventivas_7_dias ? 'ambar' : null)),
        h('a', { class: 'btn largo entrar', href: '#/s/manutencoes?aba=preventivas' }, 'Ver calendário completo')) : null));
}
