// Chamados: abertura com foto (confirmada só depois de conferida no servidor) e detalhe com andamento.
import { dados, funcao, mensagemErro, rpc, sb } from './api.js';
import { anexar, conferirNoServidor, escolherArquivo, galeria, salvarArquivo } from './arquivos.js';
import { ehSindico, estado, papel } from './estado.js';
import { moldeSetor } from './molde.js';
import { ir } from './rotas.js';
import { icone } from './icones.js';
import { aviso, campo, comBotao, confirmar, dataHoraBR, entrada, h, limpar, selo, seletor, toast, toastErro } from './ui.js';

export const ROTULO_STATUS = { aberto: 'Aberto', aguardando_fornecedor: 'Aguardando fornecedor', em_execucao: 'Em execução', concluido: 'Concluído', cancelado: 'Cancelado' };
export const TOM_STATUS = { aberto: 'ambar', aguardando_fornecedor: 'ambar', em_execucao: 'ouro', concluido: 'verde', cancelado: '' };
export const ROTULO_PRIORIDADE = { urgente: 'Urgente', normal: 'Normal', baixa: 'Baixa' };
const BLOCOS = [['', '—'], ['1', 'Bloco 1'], ['2', 'Bloco 2'], ['3', 'Bloco 3'], ['4', 'Bloco 4']];

// Assunto de um chamado para listas: a primeira frase da descrição, curta.
export function assuntoChamado(descricao) {
  const primeira = String(descricao ?? '').split(/(?<=[.!?])\s|\n/)[0].replace(/[.!?]+$/, '').trim();
  return primeira.length > 72 ? `${primeira.slice(0, 70).trimEnd()}…` : primeira;
}

// Foto escolhida na tela inicial (Portaria), entregue ao formulário de chamado na tela seguinte.
let fotoReservada = null;
export function reservarFoto(arquivo) { fotoReservada = arquivo; }

export function localChamado(c) {
  if (c.local_tipo === 'apartamento') return `Bloco ${c.bloco ?? '?'} · Apto ${c.apto ?? '?'}`;
  return c.area || 'Área comum';
}

// ---------------------------------------------------------------------------------------
export async function telaNovoChamado({ params }) {
  const tela = moldeSetor('manutencoes', { titulo: 'Abrir chamado', subtitulo: 'Foto, local e o que está acontecendo.' });
  const equips = dados(await sb.from('m360_equipamentos').select('id, nome, local').eq('ativo', true).order('nome'));
  const equipe = ehSindico() ? await rpc('m360_equipe') : [];

  let foto = null;
  let criado = null;      // evita chamado duplicado ao tentar de novo
  let arquivoSalvo = null;
  const previa = h('div', { class: 'previa-foto', 'data-teste': 'previa-foto' });
  const botaoFoto = h('button', { class: 'btn primario largo', type: 'button', 'data-teste': 'tirar-foto', onclick: async () => {
    const f = await escolherArquivo({ aceitar: 'image/*', camera: true });
    if (f) definirFoto(f);
  } }, icone('camera'), 'Fotografar o problema');
  const inputFoto = h('input', { type: 'file', accept: 'image/*', class: 'oculto', 'data-teste': 'arquivo-foto', onchange: (e) => e.target.files[0] && definirFoto(e.target.files[0]) });
  function definirFoto(f) {
    if (!f.type.startsWith('image/') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)) { toast('Escolha uma foto.', 'erro'); return; }
    foto = f; arquivoSalvo = null;
    const url = URL.createObjectURL(f);
    limpar(previa, h('img', { src: url, alt: 'Prévia da foto' }), h('button', { class: 'btn pequeno', type: 'button', onclick: () => { foto = null; limpar(previa); } }, 'Remover foto'));
    limpar(botaoFoto, icone('camera'), 'Trocar foto');
    botaoFoto.classList.remove('primario');
  }
  if (fotoReservada) { const f = fotoReservada; fotoReservada = null; queueMicrotask(() => definirFoto(f)); }

  const localTipo = seletor([['area_comum', 'Área comum'], ['apartamento', 'Apartamento']], 'area_comum', { 'data-teste': 'local-tipo' });
  const bloco = seletor(BLOCOS, '', { 'data-teste': 'bloco' });
  const apto = entrada({ inputmode: 'numeric', maxlength: '12', 'data-teste': 'apto' });
  const area = entrada({ placeholder: 'Ex.: Salão de festas, garagem do bloco 2', 'data-teste': 'area' });
  const equip = seletor([['', '— nenhum —'], ...equips.map((e) => [e.id, e.local ? `${e.nome} (${e.local})` : e.nome])], params.equipamento ?? '');
  const prioridade = seletor(Object.entries(ROTULO_PRIORIDADE), 'normal', { 'data-teste': 'prioridade' });
  const descricao = h('textarea', { rows: 4, 'data-teste': 'descricao', placeholder: 'O que está acontecendo?' });
  const tipo = seletor([['corretiva', 'Corretiva'], ['preventiva', 'Preventiva'], ['ocorrencia_informal', 'Ocorrência informal']], 'corretiva');
  const atribuir = seletor([['', '— ninguém ainda —'], ...equipe.filter((p) => p.papel === 'zeladora').map((p) => [p.user_id, p.nome])], '');
  const fornecedor = entrada({ placeholder: 'Opcional' });
  const grupoApto = h('div', { class: 'grade2' }, campo('Bloco', bloco), campo('Apartamento', apto));
  const grupoArea = campo('Local na área comum', area);
  const ajustarLocal = () => { const ap = localTipo.value === 'apartamento'; grupoApto.hidden = !ap; grupoArea.hidden = ap; };
  localTipo.addEventListener('change', ajustarLocal);
  ajustarLocal();

  const melhorar = h('button', { class: 'btn pequeno', type: 'button', onclick: () => comBotao(melhorar, async () => {
    if (descricao.value.trim().length < 5) { toast('Escreva a descrição primeiro.'); return; }
    const { status, json } = await funcao('melhorar-texto', { modo: 'revisar_descricao', texto: descricao.value.trim() });
    if (status !== 200) { toast(json.mensagem || 'Revisão indisponível agora.', 'erro'); return; }
    if (await confirmar('Usar o texto revisado?', json.texto, { sim: 'Usar este texto', nao: 'Manter o meu' })) descricao.value = json.texto;
  }, 'Revisando…') }, icone('sugestao', { tamanho: 18 }), 'Revisar texto');

  const progresso = h('div', { class: 'progresso', hidden: true }, h('span', { style: { width: '0%' } }));
  const status = h('div', { 'aria-live': 'polite' });
  const enviar = h('button', { class: 'btn primario largo', type: 'submit', 'data-teste': 'enviar-chamado' }, 'Enviar chamado');

  const form = h('form', { class: 'campos', onsubmit: async (ev) => {
    ev.preventDefault();
    limpar(status);
    const d = descricao.value.trim();
    if (!d) { toast('Descreva o problema.', 'erro'); descricao.focus(); return; }
    if (localTipo.value === 'apartamento' && (!bloco.value || !apto.value.trim())) { toast('Informe bloco e apartamento.', 'erro'); return; }
    await comBotao(enviar, async () => {
      try {
        // 1) foto no Storage privado (com progresso)
        if (foto && !arquivoSalvo) {
          progresso.hidden = false;
          ({ arquivo: arquivoSalvo } = await salvarArquivo('m360-operacional', foto, { aoProgredir: (p) => { progresso.firstChild.style.width = `${Math.round(p * 100)}%`; } }));
        }
        // 2) chamado (uma única vez)
        if (!criado) {
          const reg = {
            tipo: ehSindico() ? tipo.value : 'corretiva', prioridade: prioridade.value, local_tipo: localTipo.value,
            bloco: localTipo.value === 'apartamento' ? Number(bloco.value) : null, apto: localTipo.value === 'apartamento' ? apto.value.trim().toUpperCase() : null,
            area: localTipo.value === 'area_comum' ? (area.value.trim() || null) : null, equipamento_id: equip.value || null, descricao: d,
          };
          if (ehSindico()) { reg.atribuido_a = atribuir.value || null; reg.fornecedor_nome = fornecedor.value.trim() || null; }
          criado = dados(await sb.from('m360_chamados').insert(reg).select('id, numero').single());
        }
        // 3) foto ligada ao chamado
        if (arquivoSalvo && !criado.anexado) {
          await anexar(arquivoSalvo.id, 'chamado', criado.id, 'foto_abertura');
          criado.anexado = true;
        }
        // 4) confere de volta no servidor: o chamado e a foto precisam ser recuperáveis
        const volta = dados(await sb.from('m360_chamados').select('id, numero, status').eq('id', criado.id).maybeSingle());
        if (!volta) throw new Error('O chamado não pôde ser lido de volta.');
        if (arquivoSalvo) {
          const anx = dados(await sb.from('m360_anexos').select('id').eq('entidade', 'chamado').eq('entidade_id', criado.id).eq('arquivo_id', arquivoSalvo.id));
          if (!anx.length) throw new Error('A foto não ficou ligada ao chamado.');
          await conferirNoServidor(arquivoSalvo);
        }
        limpar(tela.area, h('div', { 'data-teste': 'chamado-confirmado' },
          aviso(`Chamado nº ${volta.numero} registrado`, arquivoSalvo ? 'A foto foi junto. Você acompanha a situação em “Meus chamados”.' : 'Você acompanha a situação em “Meus chamados”.', 'verde'),
          h('div', { class: 'acoes' }, h('a', { class: 'btn primario', href: '#/' }, ehSindico() ? 'Voltar à Central' : 'Ver meus chamados'),
            h('a', { class: 'btn', href: `#/chamado/${criado.id}` }, 'Ver este chamado'), h('a', { class: 'btn discreto', href: '#/chamado/novo?foto=1' }, 'Abrir outro'))));
        tela.area.querySelector('a')?.focus();
      } catch (e) {
        limpar(status, aviso(criado ? `Chamado nº ${criado.numero} criado, mas o envio não terminou` : 'O chamado não foi enviado',
          `${mensagemErro(e)} A foto e o texto continuam aqui; nada será duplicado.`, 'verm'),
          h('div', { class: 'acoes' }, h('button', { class: 'btn primario', type: 'button', 'data-teste': 'tentar-de-novo', onclick: () => form.requestSubmit() }, icone('atualizar', { tamanho: 18 }), 'Tentar de novo')));
      }
    }, 'Enviando…');
  } },
    h('div', { class: 'bloco' }, h('h3', {}, 'Foto'), botaoFoto, inputFoto, previa, progresso),
    h('div', { class: 'grade2' }, campo('Onde', localTipo), campo('Prioridade', prioridade)),
    grupoApto, grupoArea,
    equips.length ? campo('Equipamento (opcional)', equip) : null,
    campo(h('span', {}, 'Descrição ', melhorar), descricao),
    ehSindico() ? h('div', { class: 'grade2' }, campo('Tipo', tipo), campo('Atribuir à zeladora', atribuir)) : null,
    ehSindico() ? campo('Fornecedor', fornecedor) : null,
    status, enviar);
  tela.area.append(form);
  return tela;
}

// ---------------------------------------------------------------------------------------
export async function telaChamado({ id }) {
  const c = dados(await sb.from('m360_chamados').select('*').eq('id', id).maybeSingle());
  if (!c) throw new Error('Chamado não encontrado ou fora do seu perfil.');
  const [equipeL, hist, equipNome] = await Promise.all([
    rpc('m360_equipe'),
    sb.from('m360_historico').select('acao, mudancas, por, em').eq('tabela', 'm360_chamados').eq('registro_id', id).order('em'),
    c.equipamento_id ? sb.from('m360_equipamentos').select('nome').eq('id', c.equipamento_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const nomes = Object.fromEntries(equipeL.map((p) => [p.user_id, p.nome]));
  const souAtribuida = c.atribuido_a === estado.perfil.user_id;
  const podeAndamento = ehSindico() || (papel() === 'zeladora' && souAtribuida);
  const tela = moldeSetor('manutencoes', { titulo: `Chamado nº ${c.numero}`, subtitulo: localChamado(c) });
  const fechado = ['concluido', 'cancelado'].includes(c.status);

  tela.area.append(h('div', { class: 'bloco' },
    h('div', { class: 'chips' }, selo(ROTULO_STATUS[c.status], TOM_STATUS[c.status]), c.prioridade === 'urgente' ? selo('Urgente', 'verm') : selo(ROTULO_PRIORIDADE[c.prioridade]),
      c.status_legado ? selo(`situação antiga: ${c.status_legado}`) : null),
    h('p', { style: { whiteSpace: 'pre-wrap' } }, c.descricao),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Aberto em'), h('span', {}, dataHoraBR(c.criado_em))),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Por'), h('span', {}, c.autor_desconhecido ? 'autor desconhecido (sistema anterior)' : nomes[c.criado_por] ?? '—')),
    h('div', { class: 'linha-resumo' }, h('span', {}, 'Atribuído a'), h('span', {}, nomes[c.atribuido_a] ?? 'ninguém')),
    c.fornecedor_nome ? h('div', { class: 'linha-resumo' }, h('span', {}, 'Fornecedor'), h('span', {}, c.fornecedor_nome)) : null,
    equipNome.data ? h('div', { class: 'linha-resumo' }, h('span', {}, 'Equipamento'), h('span', {}, equipNome.data.nome)) : null,
    c.concluido_em ? h('div', { class: 'linha-resumo' }, h('span', {}, 'Concluído em'), h('span', {}, dataHoraBR(c.concluido_em))) : null));

  const mudar = async (campos, msg) => {
    try { dados(await sb.from('m360_chamados').update(campos).eq('id', id)); toast(msg, 'ok'); ir(`/chamado/${id}`); } catch (e) { toastErro(e); }
  };
  if (podeAndamento && !fechado) {
    const b = (st, texto) => h('button', { class: `btn ${st === 'concluido' ? 'primario' : ''}`, disabled: c.status === st, 'data-teste': `status-${st}`, onclick: () => mudar({ status: st }, `Situação: ${ROTULO_STATUS[st]}.`) }, texto);
    tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Andamento'), h('div', { class: 'acoes' },
      b('em_execucao', 'Em execução'), b('aguardando_fornecedor', 'Aguardando fornecedor'), b('concluido', 'Concluído'))));
  }
  if (ehSindico()) {
    const atribuir = seletor([['', '— ninguém —'], ...equipeL.filter((p) => p.papel === 'zeladora').map((p) => [p.user_id, p.nome])], c.atribuido_a ?? '');
    const prioridade = seletor(Object.entries(ROTULO_PRIORIDADE), c.prioridade);
    const fornecedor = entrada({ value: c.fornecedor_nome ?? '' });
    const salvar = h('button', { class: 'btn', onclick: () => mudar({ atribuido_a: atribuir.value || null, prioridade: prioridade.value, fornecedor_nome: fornecedor.value.trim() || null }, 'Chamado atualizado.') }, 'Salvar');
    tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Gestão (síndico)'),
      h('div', { class: 'grade2' }, campo('Atribuir à zeladora', atribuir), campo('Prioridade', prioridade)), campo('Fornecedor', fornecedor),
      h('div', { class: 'acoes' }, salvar,
        h('a', { class: 'btn', href: `#/enviar?setor=manutencoes&chamado=${id}${c.equipamento_id ? `&equipamento=${c.equipamento_id}` : ''}` }, icone('documento', { tamanho: 18 }), 'Enviar nota ou comprovante deste serviço'),
        fechado ? h('button', { class: 'btn', onclick: () => mudar({ status: 'aberto' }, 'Chamado reaberto.') }, 'Reabrir')
          : h('button', { class: 'btn perigo', onclick: async () => { if (await confirmar('Cancelar este chamado?', 'Ele continua no histórico.', { sim: 'Cancelar chamado', perigo: true })) mudar({ status: 'cancelado' }, 'Chamado cancelado.'); } }, 'Cancelar chamado'))));
    const docs = dados(await sb.from('m360_documentos').select('id, tipo, valor_centavos, emitente_nome, status').eq('chamado_id', id));
    if (docs.length) tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Documentos deste chamado'), docs.map((d) => h('a', { class: 'item', href: `#/documento/${d.id}` }, h('div', { class: 'principal' }, h('div', { class: 't' }, d.emitente_nome ?? d.tipo)), h('div', { class: 'lado' }, d.status)))));
  }
  tela.area.append(await galeria('chamado', id, {
    titulo: 'Fotos', podeAdicionar: !fechado || ehSindico(), papelNovo: papel() === 'zeladora' ? 'foto_execucao' : 'foto',
  }));
  const linhas = dados(hist).filter((x) => x.acao === 'criado' || x.mudancas?.status || x.mudancas?.atribuido_a);
  tela.area.append(h('div', { class: 'bloco' }, h('h3', {}, 'Histórico'), h('ul', { class: 'lista' }, linhas.map((x) => h('li', { class: 'item' }, h('div', { class: 'principal' },
    h('div', { class: 't' }, x.acao === 'criado' ? 'Chamado aberto' : x.mudancas.status ? `Situação: ${ROTULO_STATUS[x.mudancas.status.de] ?? '—'} → ${ROTULO_STATUS[x.mudancas.status.para] ?? '—'}` : `Atribuição: ${nomes[x.mudancas.atribuido_a.para] ?? 'ninguém'}`),
    h('div', { class: 's' }, `${dataHoraBR(x.em)} · ${nomes[x.por] ?? 'sistema'}`)))))));
  return tela;
}
