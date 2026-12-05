// Funções puras da migração do app antigo: grafias, blocos, datas (UTC × hora local), fotos cortadas e contas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarFoto, bloco, categoriaIdeia, dataDoId, horaAntiga, instante, loginSeguro, mapearChamado, mapearIdeia,
  mapearOcorrencia, mapearUsuario, traduzir } from '../../scripts/migracao/legado.mjs';

// PNG 1×1 completo (fictício) e versões cortadas
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const dataUrl = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;

test('grafias antigas: acento e caixa não importam; desconhecida cai no padrão e é contada', () => {
  const g = new Map();
  assert.deepEqual(traduzir('status_chamado', 'Concluído', g), { valor: 'concluido', conhecido: true, original: 'Concluído' });
  assert.equal(traduzir('status_chamado', 'Em Execucao', g).valor, 'em_execucao');
  assert.equal(traduzir('status_chamado', ' em   execução ', g).valor, 'em_execucao');
  const x = traduzir('status_chamado', 'Status Estranho', g);
  traduzir('status_chamado', 'Status Estranho', g);
  assert.deepEqual([x.valor, x.conhecido], ['aberto', false]);
  assert.equal(g.get('status_chamado\u0000Status Estranho').quantidade, 2);
  assert.equal(traduzir('papel', 'custom').conhecido, false);
  assert.equal(categoriaIdeia('Automações').valor, 'automacoes');
  assert.deepEqual([categoriaIdeia('Sei lá').valor, categoriaIdeia('Sei lá').conhecido], ['outros', false]);
});

test('bloco: "Bloco 2", "2", 2 e "B2" → 2; fora de 1 a 4 → nulo', () => {
  assert.deepEqual(['Bloco 2', '2', 2, 'B2', 'Bloco 9', '', null, 'Bloco 0'].map(bloco), [2, 2, 2, 2, null, null, null, null]);
});

test('datas: sem fuso = Brasília; só data = meio-dia aproximado; id antigo (Date.now) dá a data de cadastro', () => {
  assert.deepEqual(instante('2026-08-20T22:10'), { valor: '2026-08-20T22:10:00-03:00', aproximado: false });
  assert.deepEqual(instante('2026-08-20'), { valor: '2026-08-20T12:00:00-03:00', aproximado: true });
  assert.equal(instante('2026-08-21T01:15:00+00:00').valor, '2026-08-21T01:15:00.000Z');
  assert.equal(instante('lixo').invalido, true);
  assert.equal(dataDoId(1751400000001), '2025-07-01T20:00:00.001Z');
  assert.equal(dataDoId(42), null);
});

test('hora antiga: o app sugeria a hora em UTC; o cadastro (com fuso) decide qual foi gravada', () => {
  const criado = '2026-08-02T02:45:00Z'; // 23:45 de 01/08 em Brasília
  // registro não editado: "02:45" sem fuso é UTC (bate com o cadastro)
  assert.deepEqual(horaAntiga('2026-08-02T02:45', criado), { valor: '2026-08-02T02:45:00.000Z', aproximado: false, utc: true });
  // registro digitado em hora local: fica como Brasília
  assert.equal(horaAntiga('2026-08-01T23:44', criado).valor, '2026-08-01T23:44:00-03:00');
  // fato digitado: hora local, a menos que assim ficasse depois do cadastro
  assert.equal(horaAntiga('2026-08-01T23:40', criado, { digitavel: true }).utc, false);
  assert.equal(horaAntiga('2026-08-02T02:40', criado, { digitavel: true }).utc, true);
  assert.equal(horaAntiga('2026-08-02T02:40', null, { digitavel: true }).valor, '2026-08-02T02:40:00-03:00');
});

test('fotos: arquivo inteiro é recuperável; cortado em 2.000 caracteres ou só endereço → reanexar', () => {
  const ok = analisarFoto(dataUrl('image/png', PNG));
  assert.deepEqual([ok.recuperavel, ok.mime, ok.ext, ok.bytes.equals(PNG)], [true, 'image/png', 'png', true]);
  const cortada = analisarFoto(dataUrl('image/png', PNG).slice(0, 60));
  assert.equal(cortada.recuperavel, false);
  assert.match(cortada.detalhe, /incompleta.*Reanexe/);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20), Buffer.from([0xff, 0xd9])]);
  assert.equal(analisarFoto(dataUrl('image/jpg', jpeg)).recuperavel, true);
  assert.equal(analisarFoto(dataUrl('image/jpeg', jpeg.subarray(0, 20))).recuperavel, false);
  assert.match(analisarFoto('https://exemplo.invalid/f.jpg').detalhe, /endereço externo/);
  assert.equal(analisarFoto(''), null);
  assert.equal(analisarFoto(null), null);
});

test('contas: senha antiga ignorada; papel desconhecido vira portaria inativa; login seguro', () => {
  const u = { id: 4, username: 'Porteiro 2', senha: 'senha-ficticia-teste', label: 'Porteiro noturno', role: 'custom', ativo: true, acesso_juridico: true };
  const { perfil, avisos } = mapearUsuario(u);
  assert.deepEqual(perfil, { papel: 'portaria', nome: 'Porteiro noturno', login: 'porteiro.2', ativo: false, deve_trocar_senha: true, id_legado: 4 });
  assert.doesNotMatch(JSON.stringify({ perfil, avisos }), /senha-ficticia/);
  assert.match(avisos.join(), /INATIVA.*acesso_juridico/);
  assert.equal(loginSeguro('ab', 1751400000123), 'conta.000123');
  assert.equal(loginSeguro('Zeladora', 2), 'zeladora');
  assert.equal(mapearUsuario({ id: 2, username: 'zeladora', role: 'Zeladora' }).perfil.papel, 'zeladora');
});

test('chamado: sem autor (autor desconhecido), situação original guardada, "Zeladora" vira a conta da zeladora', () => {
  const r = mapearChamado({ id: 1751400000003, tipo: 'Corretiva', prio: 'Urgente', local: 'apto', bloco: 'Bloco 3', apto: '304b', descricao: ' Vazamento ',
    forn: '', atrib: 'Zeladora', status: 'Aguardando Fornecedor', criado_em: '2026-07-03T10:00:00-03:00' }, { zeladora: 'uuid-zeladora' });
  assert.deepEqual(r.registro, { id_legado: 1751400000003, tipo: 'corretiva', prioridade: 'urgente', local_tipo: 'apartamento', bloco: 3, apto: '304B', area: null,
    descricao: 'Vazamento', fornecedor_nome: null, atribuido_a: 'uuid-zeladora', status: 'aguardando_fornecedor', status_legado: 'Aguardando Fornecedor',
    criado_por: null, autor_desconhecido: true, criado_em: '2026-07-03T13:00:00.000Z' });
  assert.equal(r.foto, null);
  const semBloco = mapearChamado({ id: 1751400000009, local: 'apto', apto: '101', status: 'Aberto', atrib: 'Zeladora' }, {});
  assert.equal(semBloco.registro.bloco, null);
  assert.match(semBloco.avisos.join('|'), /apartamento sem bloco informado/);
  assert.match(semBloco.avisos.join('|'), /sem descrição/);
  assert.match(semBloco.avisos.join('|'), /deduzida do identificador antigo/);
  assert.equal(semBloco.registro.criado_em, '2025-07-01T20:00:00.009Z');
  assert.match(semBloco.avisos.join('|'), /não há uma única conta de zeladora/);
});

test('ocorrência: multa em centavos exatos; bloco ou apartamento inválido fica de fora com motivo', () => {
  const base = { id: 1751500000002, bloco: 'Bloco 1', apto: '101', data_ocorr: '2026-08-20T22:10', data_reg: '2026-08-21T01:15', categoria: 'Barulho',
    acao: 'Multa', multa: 150.5, descricao: 'Som alto', status: 'Multada', juridico: true, data_juridico: '2026-08-22T10:00', criado_em: '2026-08-21T01:15:30Z' };
  const r = mapearOcorrencia(base);
  assert.equal(r.registro.multa_centavos, 15050);
  assert.equal(mapearOcorrencia({ ...base, multa: '0,1' }).registro.multa_centavos, 10);
  assert.equal(mapearOcorrencia({ ...base, multa: '19,99' }).registro.multa_centavos, 1999);
  assert.equal(r.registro.data_registro, '2026-08-21T01:15:00.000Z');
  assert.equal(r.registro.data_fato, '2026-08-20T22:10:00-03:00');
  assert.deepEqual(r.contagens, { 'data do registro convertida de UTC': 1, 'data do fato convertida de UTC': 0 });
  assert.equal(r.registro.enviado_juridico_em, '2026-08-22T10:00:00-03:00');
  assert.match(mapearOcorrencia({ ...base, bloco: 'Bloco 9' }).pular, /bloco "Bloco 9" inválido/);
  assert.match(mapearOcorrencia({ ...base, apto: '' }).pular, /apartamento "" inválido/);
  // Fato igual ao registro (valor sugerido, não editado): mesmo fuso do registro
  const igual = mapearOcorrencia({ ...base, data_ocorr: base.data_reg });
  assert.equal(igual.registro.data_fato, '2026-08-21T01:15:00.000Z');
});

test('ideia: arquivada preservada; sem texto fica de fora', () => {
  const r = mapearIdeia({ id: 1751600000002, texto: 'Portão automático', categoria: 'Automação', arquivada: 'true', criado_em: '2026-07-10T10:00:00-03:00' });
  assert.deepEqual([r.registro.categoria, r.registro.arquivada, r.registro.arquivada_em], ['automacoes', true, '2026-07-10T13:00:00.000Z']);
  assert.equal(mapearIdeia({ id: 1, texto: '   ' }).pular, 'ideia sem texto');
});
