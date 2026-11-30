import * as v from '../lib/validar.js';
import { conflito, naoEncontrado, invalido } from '../lib/http.js';
import { exigir, pode, PERFIS, PERMISSOES } from '../lib/permissoes.js';
import { gerarHash } from '../lib/auth.js';
import { hoje, somarDias } from '../lib/datas.js';
import { alcadas } from './compras.js';
import { orcamentoPorCentro } from './gerencial.js';

// ------------------------------------------------------------------ pendências do usuário

export function notificacoes(db, usuario) {
  const d = hoje();
  const lista = [];
  const add = (gravidade, titulo, texto, link) => lista.push({ gravidade, titulo, texto, link });

  for (const nivel of [1, 2]) {
    if (!pode(usuario, `aprovar_nivel_${nivel}`)) continue;
    const pendentes = db.todos(
      `SELECT s.id, s.numero, s.solicitante FROM solicitacoes s
       WHERE s.status = 'pendente' AND s.nivel_atual = ? AND s.niveis >= ?
         AND NOT EXISTS (SELECT 1 FROM aprovacoes a WHERE a.solicitacao_id = s.id AND a.usuario_id = ?)
         AND lower(trim(s.solicitante)) != lower(trim(?))
       ORDER BY s.id`, nivel - 1, nivel, usuario.id, usuario.nome,
    );
    for (const s of pendentes) add('alta', `${s.numero} aguarda sua aprovação`, `Nível ${nivel} · solicitada por ${s.solicitante}`, `#/compras/solicitacoes/${s.id}`);
  }

  const meusCards = db.todos(
    `SELECT c.id, c.titulo, c.vencimento, c.pipe_id, p.nome pipe FROM cards c JOIN pipes p ON p.id = c.pipe_id
     WHERE c.concluido_em IS NULL AND c.vencimento IS NOT NULL AND c.vencimento <= ? AND c.responsavel = ? ORDER BY c.vencimento`,
    somarDias(d, 1), usuario.nome,
  );
  for (const c of meusCards) {
    add(c.vencimento < d ? 'alta' : 'media', c.vencimento < d ? 'Seu card está atrasado' : 'Seu card vence amanhã', `${c.titulo} · ${c.pipe}`, `#/processos/${c.pipe_id}?card=${c.id}`);
  }

  const vencidos = db.um(`SELECT COUNT(*) n, COALESCE(SUM(valor),0) v FROM titulos WHERE tipo='pagar' AND status='aberto' AND vencimento < ?`, d);
  if (vencidos.n) add('alta', `${vencidos.n} pagamento(s) vencido(s)`, 'Regularize para evitar juros e multa.', '#/financeiro?aba=pagar&status=vencido');

  if (pode(usuario, 'ver_salarios')) {
    const contratos = db.um(
      `SELECT COUNT(*) n FROM colaboradores WHERE status='ativo' AND vinculo IN ('aprendiz','estagiario') AND fim_contrato <= ?`, somarDias(d, 30),
    ).n;
    if (contratos) add('media', `${contratos} contrato(s) de aprendiz/estágio terminando`, 'Nos próximos 30 dias. Planeje efetivação ou encerramento.', '#/rh');
  }
  if (pode(usuario, 'homologar_fornecedor')) {
    const pend = db.um(`SELECT COUNT(*) n FROM parceiros WHERE ativo = 1 AND homologacao = 'pendente'`).n;
    if (pend) add('media', `${pend} fornecedor(es) aguardando homologação`, 'Pedidos de compra ficam bloqueados até a homologação.', '#/cadastros?aba=parceiros');
  }
  if (pode(usuario, 'gerencial')) {
    const orc = orcamentoPorCentro(db, d.slice(0, 7));
    for (const c of orc.centros.filter((x) => x.orcamento && x.realizado > x.orcamento)) {
      add('media', `Orçamento estourado: ${c.nome}`, `${c.percentual}% do orçamento do mês já comprometido.`, '#/gerencial');
    }
  }
  const estoque = db.um('SELECT COUNT(*) n FROM produtos WHERE ativo = 1 AND estoque <= 5').n;
  if (estoque) add('info', `${estoque} produto(s) com estoque baixo`, 'Até 5 unidades disponíveis.', '#/cadastros');

  const ordem = { alta: 0, media: 1, info: 2 };
  return lista.sort((a, b) => ordem[a.gravidade] - ordem[b.gravidade]);
}

// ------------------------------------------------------------------ busca global

export function buscar(db, termo, usuario) {
  const t = `%${termo}%`;
  const grupos = [];
  const grupo = (rotulo, itens) => itens.length && grupos.push({ rotulo, itens });
  grupo('Cards', db.todos(
    `SELECT c.id, c.titulo, p.nome pipe, c.pipe_id FROM cards c JOIN pipes p ON p.id = c.pipe_id WHERE c.titulo LIKE ? OR c.dados LIKE ? ORDER BY c.atualizado_em DESC LIMIT 6`, t, t,
  ).map((c) => ({ titulo: c.titulo, detalhe: c.pipe, link: `#/processos/${c.pipe_id}?card=${c.id}` })));
  grupo('Solicitações de compra', db.todos(
    `SELECT id, numero, solicitante, status FROM solicitacoes WHERE numero LIKE ? OR justificativa LIKE ? OR solicitante LIKE ? ORDER BY id DESC LIMIT 5`, t, t, t,
  ).map((s) => ({ titulo: s.numero, detalhe: `${s.solicitante} · ${s.status}`, link: `#/compras/solicitacoes/${s.id}` })));
  grupo('Pedidos de compra', db.todos(
    `SELECT pe.id, pe.numero, f.nome FROM pedidos pe JOIN parceiros f ON f.id = pe.fornecedor_id WHERE pe.numero LIKE ? OR f.nome LIKE ? ORDER BY pe.id DESC LIMIT 5`, t, t,
  ).map((p) => ({ titulo: p.numero, detalhe: p.nome, link: `#/compras/pedidos/${p.id}` })));
  grupo('Notas fiscais', db.todos(
    `SELECT n.id, n.numero, n.tipo, p.nome FROM notas n JOIN parceiros p ON p.id = n.parceiro_id WHERE CAST(n.numero AS TEXT) = ? OR p.nome LIKE ? ORDER BY n.id DESC LIMIT 5`, termo, t,
  ).map((n) => ({ titulo: `NF ${n.numero} (${n.tipo === 'saida' ? 'saída' : 'entrada'})`, detalhe: n.nome, link: `#/fiscal/notas/${n.id}` })));
  grupo('Contas a pagar e receber', db.todos(
    `SELECT id, descricao, tipo, vencimento FROM titulos WHERE descricao LIKE ? AND status = 'aberto' ORDER BY vencimento LIMIT 5`, t,
  ).map((x) => ({ titulo: x.descricao, detalhe: `${x.tipo === 'pagar' ? 'A pagar' : 'A receber'} · vence ${x.vencimento.split('-').reverse().join('/')}`, link: `#/financeiro?aba=${x.tipo}&busca=${encodeURIComponent(termo)}` })));
  grupo('Fornecedores e clientes', db.todos(
    `SELECT id, nome, tipo FROM parceiros WHERE ativo = 1 AND (nome LIKE ? OR documento LIKE ?) LIMIT 5`, t, t,
  ).map((p) => ({ titulo: p.nome, detalhe: p.tipo, link: '#/cadastros?aba=parceiros' })));
  grupo('Produtos', db.todos(
    `SELECT id, codigo, descricao FROM produtos WHERE ativo = 1 AND (codigo LIKE ? OR descricao LIKE ?) LIMIT 5`, t, t,
  ).map((p) => ({ titulo: p.descricao, detalhe: p.codigo, link: '#/cadastros' })));
  grupo('Colaboradores', db.todos(
    `SELECT id, nome, cargo FROM colaboradores WHERE nome LIKE ? OR cargo LIKE ? LIMIT 5`, t, t,
  ).map((c) => ({ titulo: c.nome, detalhe: c.cargo ?? '', link: pode(usuario, 'ver_salarios') ? `#/rh/colaboradores/${c.id}` : '#/rh' })));
  grupo('Projetos e centros de custo', [
    ...db.todos(`SELECT codigo, nome FROM projetos WHERE codigo LIKE ? OR nome LIKE ? LIMIT 4`, t, t).map((p) => ({ titulo: `${p.codigo} — ${p.nome}`, detalhe: 'Projeto', link: '#/gerencial?aba=projetos' })),
    ...db.todos(`SELECT codigo, nome FROM centros_custo WHERE codigo LIKE ? OR nome LIKE ? LIMIT 4`, t, t).map((c) => ({ titulo: `${c.codigo} — ${c.nome}`, detalhe: 'Centro de custo', link: '#/gerencial' })),
  ]);
  return grupos;
}

// ------------------------------------------------------------------ rotas

export function registrar(r) {
  r.get('/api/notificacoes', ({ db, usuario }) => notificacoes(db, usuario));

  r.get('/api/busca', ({ db, query, usuario }) => {
    const termo = String(query.q ?? '').trim();
    return termo.length < 2 ? [] : buscar(db, termo.slice(0, 80), usuario);
  });

  r.get('/api/perfis', () => ({
    perfis: Object.entries(PERFIS).map(([chave, rotulo]) => ({ chave, rotulo })),
    permissoes: Object.entries(PERMISSOES).map(([chave, p]) => ({ chave, ...p })),
  }));

  // Usuários
  r.get('/api/usuarios', ({ db, usuario }) => {
    exigir(usuario, 'administrar');
    return db.todos(`SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.criado_em,
                       (SELECT MAX(em) FROM auditoria a WHERE a.usuario_id = u.id) ultima_acao
                     FROM usuarios u ORDER BY u.ativo DESC, u.nome`);
  });
  r.post('/api/usuarios', ({ db, corpo, usuario, status }) => {
    exigir(usuario, 'administrar');
    const email = v.texto(corpo.email, 'E-mail', { obrigatorio: true, max: 150 }).toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw invalido('E-mail inválido.');
    if (db.um('SELECT id FROM usuarios WHERE email = ?', email)) throw conflito('Já existe um usuário com este e-mail.');
    const senha = v.texto(corpo.senha, 'Senha', { obrigatorio: true, max: 100 });
    if (senha.length < 8) throw invalido('A senha precisa ter ao menos 8 caracteres.');
    status(201);
    return { id: db.executar('INSERT INTO usuarios (nome, email, perfil, senha_hash) VALUES (?, ?, ?, ?)',
      v.texto(corpo.nome, 'Nome', { obrigatorio: true, max: 100 }), email, v.opcao(corpo.perfil, 'Perfil', Object.keys(PERFIS)), gerarHash(senha)).id };
  });
  r.put('/api/usuarios/:id', ({ db, params, corpo, usuario }) => {
    exigir(usuario, 'administrar');
    const alvo = db.um('SELECT * FROM usuarios WHERE id = ?', Number(params.id));
    if (!alvo) throw naoEncontrado('Usuário');
    const perfil = v.opcao(corpo.perfil, 'Perfil', Object.keys(PERFIS), { padrao: alvo.perfil });
    const ativo = corpo.ativo === undefined ? !!alvo.ativo : !!corpo.ativo;
    if (alvo.id === usuario.id && (perfil !== 'admin' || !ativo)) throw conflito('Você não pode remover o próprio acesso de administrador.');
    if (alvo.perfil === 'admin' && (perfil !== 'admin' || !ativo)) {
      const outros = db.um(`SELECT COUNT(*) n FROM usuarios WHERE perfil = 'admin' AND ativo = 1 AND id != ?`, alvo.id).n;
      if (!outros) throw conflito('O sistema precisa de ao menos um administrador ativo.');
    }
    db.executar('UPDATE usuarios SET nome = ?, perfil = ?, ativo = ? WHERE id = ?',
      v.texto(corpo.nome, 'Nome', { max: 100 }) ?? alvo.nome, perfil, ativo, alvo.id);
    return { ok: true };
  });
  r.post('/api/usuarios/:id/senha', ({ db, params, corpo, usuario }) => {
    if (Number(params.id) !== usuario.id) exigir(usuario, 'administrar');
    const senha = v.texto(corpo.senha, 'Nova senha', { obrigatorio: true, max: 100 });
    if (senha.length < 8) throw invalido('A senha precisa ter ao menos 8 caracteres.');
    const { alteracoes } = db.executar('UPDATE usuarios SET senha_hash = ? WHERE id = ?', gerarHash(senha), Number(params.id));
    if (!alteracoes) throw naoEncontrado('Usuário');
    return { ok: true };
  });

  // Alçadas de aprovação de compras
  r.get('/api/alcadas', ({ db }) => alcadas(db));
  r.put('/api/alcadas', ({ db, corpo, usuario }) => {
    exigir(usuario, 'administrar');
    const dados = { limiteNivel1: v.centavos(corpo.limiteNivel1, 'Limite do nível 1', { obrigatorio: true, positivo: true }) };
    db.definirConfig('alcadas', dados);
    return dados;
  });

  // Auditoria
  r.get('/api/auditoria', ({ db, query, usuario }) => {
    exigir(usuario, 'administrar');
    const where = [];
    const p = [];
    if (query.usuario_id) { where.push('usuario_id = ?'); p.push(Number(query.usuario_id)); }
    if (query.rota) { where.push('rota LIKE ?'); p.push(`%${query.rota}%`); }
    if (query.erros) where.push('status >= 400');
    return db.todos(`SELECT * FROM auditoria ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 300`, ...p);
  });
}
