import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../server/lib/db.js';
import { criarApp } from '../server/app.js';
import { popularDemo } from '../server/db/seed.js';
import { avaliarCondicao } from '../server/modulos/processos.js';

// v2: perfis e permissões, alçadas, homologação, gerencial, processos com fases/condições,
// anexos, checklist, auditoria, busca, pendências e migração de bancos antigos.
process.env.ALICERCE_HOJE = '2026-11-27';
const pasta = mkdtempSync(join(tmpdir(), 'alicerce-v2-'));
process.env.ALICERCE_ANEXOS = join(pasta, 'anexos');

let servidor;
let base;
let db;
const tokens = {};

async function chamar(quem, metodo, caminho, corpo) {
  const r = await fetch(base + caminho, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(tokens[quem] ? { Authorization: `Bearer ${tokens[quem]}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  let dados = texto;
  try { dados = JSON.parse(texto); } catch { /* binário/texto */ }
  return { status: r.status, dados, headers: r.headers };
}
const como = (quem) => ({
  get: (c) => chamar(quem, 'GET', c),
  post: (c, b = {}) => chamar(quem, 'POST', c, b),
  put: (c, b = {}) => chamar(quem, 'PUT', c, b),
});
const admin = como('admin');
const gestor = como('gestor');
const diretoria = como('diretoria');
const operador = como('operador');

before(async () => {
  db = abrirBanco(':memory:');
  popularDemo(db);
  servidor = criarApp(db, { log: false });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
  for (const quem of ['admin', 'gestor', 'diretoria', 'operador']) {
    const r = await chamar(null, 'POST', '/api/auth/login', { email: `${quem}@alicerce.dev`, senha: 'alicerce123' });
    assert.equal(r.status, 200, `login ${quem}`);
    tokens[quem] = r.dados.token;
  }
});

after(() => {
  servidor.close();
  db.fechar();
  rmSync(pasta, { recursive: true, force: true });
});

test('Login devolve perfil e permissões; operador não aprova, não vê salários nem fecha folha', async () => {
  const eu = (await operador.get('/api/auth/eu')).dados;
  assert.equal(eu.perfil, 'operador');
  assert.deepEqual(eu.permissoes, []);
  const pendente = (await admin.get('/api/compras/solicitacoes?status=pendente')).dados[0];
  const r = await operador.post(`/api/compras/solicitacoes/${pendente.id}/aprovar`);
  assert.equal(r.status, 403);
  assert.match(r.dados.erro, /Operador/);
  assert.equal((await operador.get('/api/rh/folhas')).status, 403);
  assert.equal((await operador.post('/api/rh/folhas/2026-11/reabrir')).status, 403);
  const colaboradores = (await operador.get('/api/rh/colaboradores')).dados;
  assert.ok(colaboradores.length && colaboradores.every((c) => c.salario === null), 'salários ocultos');
  assert.equal((await operador.get('/api/usuarios')).status, 403);
});

test('Alçada: acima do limite exige gestor e diretoria, com segregação de funções', async () => {
  const notebook = (await admin.get('/api/produtos?busca=NTB')).dados[0];
  const sc = (await operador.post('/api/compras/solicitacoes', { itens: [{ produto_id: notebook.id, quantidade: 2 }] })).dados;
  assert.equal(sc.niveis, 2, 'R$ 6.400 > R$ 5.000');

  assert.equal((await diretoria.get(`/api/compras/solicitacoes/${sc.id}`)).dados.nivel_atual, 0);
  assert.equal((await gestor.post(`/api/compras/solicitacoes/${sc.id}/aprovar`, { comentario: 'ok' })).dados.status, 'pendente');
  // gestor não tem alçada para o nível 2, e mesmo quem tem não pode aprovar duas vezes
  assert.equal((await gestor.post(`/api/compras/solicitacoes/${sc.id}/aprovar`)).status, 403);
  const final = (await diretoria.post(`/api/compras/solicitacoes/${sc.id}/aprovar`)).dados;
  assert.equal(final.status, 'aprovada');
  assert.deepEqual(final.aprovacoes.map((a) => [a.nivel, a.usuario]), [[1, 'Marina Duarte'], [2, 'Helena Castro']]);

  const pequena = (await operador.post('/api/compras/solicitacoes', { itens: [{ produto_id: notebook.id, quantidade: 1 }] })).dados;
  assert.equal(pequena.niveis, 1);
  const r1 = await diretoria.post(`/api/compras/solicitacoes/${pequena.id}/aprovar`);
  assert.equal(r1.dados.status, 'aprovada');
  const r2 = await diretoria.post(`/api/compras/solicitacoes/${pequena.id}/aprovar`);
  assert.equal(r2.status, 409);
});

test('Quem pede não aprova a própria solicitação', async () => {
  const papel = (await admin.get('/api/produtos?busca=PAP')).dados[0];
  const sc = (await gestor.post('/api/compras/solicitacoes', { itens: [{ produto_id: papel.id, quantidade: 1 }] })).dados;
  assert.equal(sc.solicitante, 'Marina Duarte');
  const r = await gestor.post(`/api/compras/solicitacoes/${sc.id}/aprovar`);
  assert.equal(r.status, 409);
  assert.ok(!(await gestor.get('/api/notificacoes')).dados.some((p) => p.titulo.startsWith(sc.numero)));
  assert.equal((await diretoria.post(`/api/compras/solicitacoes/${sc.id}/aprovar`)).dados.status, 'aprovada');
});

test('Segregação: quem aprovou o nível 1 não aprova o nível 2', async () => {
  const notebook = (await admin.get('/api/produtos?busca=NTB')).dados[0];
  const sc = (await operador.post('/api/compras/solicitacoes', { itens: [{ produto_id: notebook.id, quantidade: 3 }] })).dados;
  await diretoria.post(`/api/compras/solicitacoes/${sc.id}/aprovar`);
  const r = await diretoria.post(`/api/compras/solicitacoes/${sc.id}/aprovar`);
  assert.equal(r.status, 409);
  assert.match(r.dados.erro, /outra pessoa/);
});

test('Fornecedor pendente não recebe pedido até ser homologado; operador não homologa', async () => {
  const pendente = (await admin.get('/api/parceiros?tipo=fornecedor')).dados.find((p) => p.homologacao === 'pendente');
  const papel = (await admin.get('/api/produtos?busca=PAP')).dados[0];
  const pedido = { fornecedor_id: pendente.id, itens: [{ produto_id: papel.id, quantidade: 1 }] };
  const bloqueado = await admin.post('/api/compras/pedidos', pedido);
  assert.equal(bloqueado.status, 409);
  assert.match(bloqueado.dados.erro, /homologado/);
  assert.equal((await operador.post(`/api/parceiros/${pendente.id}/homologacao`, { status: 'homologado' })).status, 403);
  assert.equal((await gestor.post(`/api/parceiros/${pendente.id}/homologacao`, { status: 'homologado' })).status, 200);
  assert.equal((await admin.post('/api/compras/pedidos', pedido)).status, 201);
  // cadastro novo de fornecedor já nasce pendente
  const novo = await admin.post('/api/parceiros', { tipo: 'fornecedor', nome: 'Fornecedor Novo Ltda', uf: 'SP' });
  assert.equal((await admin.get(`/api/parceiros/${novo.dados.id}`)).dados.homologacao, 'pendente');
});

test('Gerencial: orçamento por centro de custo bate com os títulos e a DRE fecha', async () => {
  const orc = (await admin.get('/api/gerencial/orcamento?competencia=2026-11')).dados;
  const titulos = db.todos(`SELECT centro_custo_id, SUM(valor) v FROM titulos WHERE tipo='pagar' AND status!='cancelado' AND competencia='2026-11' GROUP BY centro_custo_id`);
  for (const c of orc.centros) assert.equal(c.realizado, titulos.find((t) => t.centro_custo_id === c.id)?.v ?? 0, c.nome);
  assert.ok(orc.estourados >= 1, 'a demonstração tem um centro de custo acima do orçamento');

  const dre = (await admin.get('/api/gerencial/dre?competencia=2026-11')).dados;
  assert.equal(dre.receitaLiquida, dre.receitaBruta - dre.deducoes);
  assert.equal(dre.resultado, dre.receitaLiquida - dre.custos - dre.despesas);
  assert.ok(dre.receitaBruta > 0 && dre.despesas > 0);
  assert.equal((await operador.get('/api/gerencial/dre')).status, 403);
});

test('Processos v2: destinos permitidos, formulário da fase, campo condicional e roteamento automático', async () => {
  const pipe = (await admin.get('/api/pipes')).dados.find((p) => p.nome === 'Pedidos de serviço');
  const detalhe = (await admin.get(`/api/pipes/${pipe.id}`)).dados;
  const fase = Object.fromEntries(detalhe.fases.map((f) => [f.nome, f.id]));
  const cc = (await admin.get('/api/centros-custo')).dados[0];
  const forn = (await admin.get('/api/parceiros?tipo=fornecedor')).dados.find((p) => p.homologacao === 'homologado');
  const base = { centro_custo: cc.id, fornecedor: forn.id, valor: 150000, vencimento: '2026-12-20', descricao: 'Teste' };

  // condicional: "contrato assinado" só é obrigatório quando precisa de jurídico
  assert.equal((await admin.post(`/api/pipes/${pipe.id}/cards`, { titulo: 'X', dados: { ...base, juridico: 'Sim' } })).status, 422);
  const semJuridico = (await admin.post(`/api/pipes/${pipe.id}/cards`, { titulo: 'Serviço sem jurídico', dados: { ...base, juridico: 'Não', contrato_assinado: 'Sim' } })).dados;
  assert.equal(semJuridico.dados.contrato_assinado, undefined, 'campo oculto é descartado');

  // destino não permitido
  const pulo = await admin.post(`/api/cards/${semJuridico.id}/mover`, { fase_id: fase['Concluído'] });
  assert.equal(pulo.status, 409);
  assert.match(pulo.dados.erro, /só pode ir para/);

  await admin.post(`/api/cards/${semJuridico.id}/mover`, { fase_id: fase['Aprovação do gestor'] });
  // campo obrigatório da fase bloqueia o avanço, mas não a volta
  const semParecer = await admin.post(`/api/cards/${semJuridico.id}/mover`, { fase_id: fase['Jurídico'] });
  assert.equal(semParecer.status, 422);
  assert.match(semParecer.dados.erro, /Parecer do gestor/);
  await admin.put(`/api/cards/${semJuridico.id}`, { dados: { parecer_gestor: 'De acordo.' } });
  const movido = (await admin.post(`/api/cards/${semJuridico.id}/mover`, { fase_id: fase['Jurídico'] })).dados;
  assert.equal(movido.fase_id, fase['Programação de pagamento'], 'sem jurídico, a automação pula a fase');
  assert.equal(movido.vinculos.length, 1, 'e a fase seguinte lança a conta a pagar');
  const titulo = (await admin.get(`/api/financeiro/titulos/${movido.vinculos[0].id}`)).dados;
  assert.equal(titulo.valor, 150000);
  assert.equal(titulo.centro_custo_id, cc.id);

  // com jurídico, para na fase Jurídico
  const comJuridico = (await admin.post(`/api/pipes/${pipe.id}/cards`, { titulo: 'Com jurídico', dados: { ...base, juridico: 'Sim', contrato_assinado: 'Não', parecer_gestor: 'ok' } })).dados;
  await admin.post(`/api/cards/${comJuridico.id}/mover`, { fase_id: fase['Aprovação do gestor'] });
  assert.equal((await admin.post(`/api/cards/${comJuridico.id}/mover`, { fase_id: fase['Jurídico'] })).dados.fase_id, fase['Jurídico']);
  // cancelar não exige os campos da fase
  assert.equal((await admin.post(`/api/cards/${comJuridico.id}/mover`, { fase_id: fase['Cancelado'] })).status, 200);
});

test('Condições: operadores de comparação', () => {
  const d = { valor: 1500, status: 'Sim', vazio: '' };
  assert.ok(avaliarCondicao({ campo: 'status', valor: 'sim' }, d));
  assert.ok(avaliarCondicao({ campo: 'status', operador: 'diferente', valor: 'Não' }, d));
  assert.ok(avaliarCondicao({ campo: 'valor', operador: 'maior', valor: '1000' }, d));
  assert.ok(!avaliarCondicao({ campo: 'valor', operador: 'menor', valor: '1000' }, d));
  assert.ok(avaliarCondicao({ campo: 'vazio', operador: 'vazio' }, d));
  assert.ok(!avaliarCondicao({ campo: 'vazio', operador: 'preenchido' }, d));
  assert.ok(avaliarCondicao(null, d));
});

test('Configurar processo exige permissão; automação com ciclo é barrada', async () => {
  assert.equal((await operador.post('/api/pipes', { nome: 'Não pode' })).status, 403);
  const p = (await gestor.post('/api/pipes', { nome: 'Ciclo', fases: ['A', 'B', 'C'] })).dados;
  const [a, b, c] = p.fases;
  await gestor.post(`/api/pipes/${p.id}/automacoes`, { fase_id: b.id, acao: 'mover_para_fase', mapeamento: { fase: { valor: c.id } } });
  await gestor.post(`/api/pipes/${p.id}/automacoes`, { fase_id: c.id, acao: 'mover_para_fase', mapeamento: { fase: { valor: b.id } } });
  const card = (await gestor.post(`/api/pipes/${p.id}/cards`, { titulo: 'gira' })).dados;
  const r = await gestor.post(`/api/cards/${card.id}/mover`, { fase_id: b.id });
  assert.equal(r.status, 409);
  assert.match(r.dados.erro, /ciclo/);
  assert.equal((await gestor.get(`/api/cards/${card.id}`)).dados.fase_id, a.id, 'nada foi gravado');
});

test('Checklist e anexos do card (upload, download e limites)', async () => {
  const pipes = (await admin.get('/api/pipes')).dados;
  const req = (await admin.get(`/api/pipes/${pipes.find((p) => p.nome === 'Requisições internas').id}`)).dados;
  const cardId = req.fases[0].cards[0].id;

  const d = (await admin.post(`/api/cards/${cardId}/checklist`, { texto: 'Conferir documentos' })).dados;
  assert.equal(d.checklist.length, 1);
  const marcado = await chamar('admin', 'PATCH', `/api/checklist/${d.checklist[0].id}`, { feito: true });
  assert.equal(marcado.dados.checklist[0].feito, 1);
  const quadro = (await admin.get(`/api/pipes/${req.id}`)).dados.fases[0].cards.find((c) => c.id === cardId);
  assert.deepEqual([quadro.checklist_feitos, quadro.checklist_total], [1, 1]);

  const conteudo = Buffer.from('conteúdo do contrato').toString('base64');
  const up = await admin.post(`/api/cards/${cardId}/anexos`, { nome: 'contrato.txt', tipo: 'text/plain', conteudo });
  assert.equal(up.status, 201);
  const anexo = up.dados.anexos.at(-1);
  const baixado = await admin.get(`/api/anexos/${anexo.id}`);
  assert.equal(baixado.status, 200);
  assert.equal(baixado.dados, 'conteúdo do contrato');
  assert.match(baixado.headers.get('content-disposition'), /contrato\.txt/);
  assert.equal((await chamar(null, 'GET', `/api/anexos/${anexo.id}`)).status, 401, 'download exige login');
  assert.equal((await admin.post(`/api/cards/${cardId}/anexos`, { nome: 'x.exe', tipo: 'application/x-msdownload', conteudo })).status, 422);
  const grande = Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64');
  assert.equal((await admin.post(`/api/cards/${cardId}/anexos`, { nome: 'g.pdf', tipo: 'application/pdf', conteudo: grande })).status, 422);
});

test('Auditoria registra alterações e recusas; busca e pendências respondem por perfil', async () => {
  const log = (await admin.get('/api/auditoria?erros=1')).dados;
  assert.ok(log.some((l) => l.status === 403 && l.usuario === 'Camila Rocha'), 'recusa do operador registrada');
  assert.ok((await admin.get('/api/auditoria')).dados.every((l) => l.metodo !== 'GET'), 'leituras não poluem a auditoria');

  const busca = (await operador.get('/api/busca?q=notebook')).dados;
  assert.ok(busca.some((g) => g.rotulo === 'Produtos'));
  assert.deepEqual((await operador.get('/api/busca?q=a')).dados, []);

  const pendGestor = (await gestor.get('/api/notificacoes')).dados;
  assert.ok(pendGestor.some((p) => /aguarda sua aprovação/.test(p.titulo)));
  const pendOperador = (await operador.get('/api/notificacoes')).dados;
  assert.ok(!pendOperador.some((p) => /aprovação|homologação|Orçamento/.test(p.titulo)));
});

test('Usuários: admin cria e desativa; último admin é protegido; desativado perde a sessão', async () => {
  const novo = await admin.post('/api/usuarios', { nome: 'Temporário', email: 'temp@alicerce.dev', perfil: 'operador', senha: 'senhasegura1' });
  assert.equal(novo.status, 201);
  const login = await chamar(null, 'POST', '/api/auth/login', { email: 'temp@alicerce.dev', senha: 'senhasegura1' });
  tokens.temp = login.dados.token;
  assert.equal((await como('temp').get('/api/auth/eu')).status, 200);
  await admin.put(`/api/usuarios/${novo.dados.id}`, { ativo: false });
  assert.equal((await como('temp').get('/api/auth/eu')).status, 401);
  const eu = (await admin.get('/api/auth/eu')).dados;
  assert.equal((await admin.put(`/api/usuarios/${eu.id}`, { perfil: 'operador' })).status, 409);
});

test('Migração: banco da v1 abre na v2 sem perder dados', () => {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
  const caminho = join(pasta, 'v1.db');
  const v1 = new DatabaseSync(caminho);
  v1.exec(readFileSync(join(raiz, 'server/db/schema.sql'), 'utf8'));
  v1.exec(`INSERT INTO titulos (tipo, descricao, valor, vencimento) VALUES ('pagar', 'Antigo', 1000, '2026-05-10')`);
  v1.close();
  const migrado = abrirBanco(caminho);
  assert.equal(migrado.versao(), 2);
  const t = migrado.um(`SELECT * FROM titulos WHERE descricao = 'Antigo'`);
  assert.equal(t.competencia, '2026-05', 'competência preenchida a partir do vencimento');
  assert.equal(migrado.um('SELECT COUNT(*) n FROM centros_custo').n, 0);
  migrado.fechar();
  const reaberto = abrirBanco(caminho);
  assert.equal(reaberto.versao(), 2, 'abrir de novo não reaplica');
  reaberto.fechar();
});
