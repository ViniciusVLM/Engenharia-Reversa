import * as v from '../lib/validar.js';
import { naoEncontrado, conflito } from '../lib/http.js';
import { exigir } from '../lib/permissoes.js';
import { hoje } from '../lib/datas.js';

export const TIPOS_CONTA = { receita: 'Receita', deducao: 'Dedução da receita', custo: 'Custo', despesa: 'Despesa' };

// ------------------------------------------------------------------ relatórios

/** Orçamento mensal x realizado (contas a pagar não canceladas da competência) por centro de custo. */
export function orcamentoPorCentro(db, comp) {
  const linhas = db.todos(
    `SELECT cc.id, cc.codigo, cc.nome, cc.orcamento_mensal orcamento,
            COALESCE((SELECT SUM(t.valor) FROM titulos t
                      WHERE t.centro_custo_id = cc.id AND t.tipo = 'pagar' AND t.status != 'cancelado' AND t.competencia = ?), 0) realizado
     FROM centros_custo cc WHERE cc.ativo = 1 ORDER BY cc.codigo`, comp,
  );
  const semCentro = db.um(
    `SELECT COALESCE(SUM(valor), 0) v FROM titulos WHERE centro_custo_id IS NULL AND tipo = 'pagar' AND status != 'cancelado' AND competencia = ?`, comp,
  ).v;
  const comPercentual = linhas.map((l) => ({ ...l, percentual: l.orcamento ? Math.round((l.realizado / l.orcamento) * 1000) / 10 : null }));
  return {
    competencia: comp,
    centros: comPercentual,
    semCentro,
    totalOrcado: linhas.reduce((s, l) => s + l.orcamento, 0),
    totalRealizado: linhas.reduce((s, l) => s + l.realizado, 0) + semCentro,
    estourados: comPercentual.filter((l) => l.orcamento && l.realizado > l.orcamento).length,
  };
}

export function resumoProjetos(db) {
  return db.todos(
    `SELECT p.*, cc.codigo || ' — ' || cc.nome centro_custo_nome,
            COALESCE((SELECT SUM(valor) FROM titulos t WHERE t.projeto_id = p.id AND t.tipo = 'pagar' AND t.status != 'cancelado'), 0) realizado,
            COALESCE((SELECT SUM(valor) FROM titulos t WHERE t.projeto_id = p.id AND t.tipo = 'pagar' AND t.status = 'pago'), 0) pago,
            COALESCE((SELECT SUM(valor) FROM titulos t WHERE t.projeto_id = p.id AND t.tipo = 'receber' AND t.status != 'cancelado'), 0) receita
     FROM projetos p LEFT JOIN centros_custo cc ON cc.id = p.centro_custo_id ORDER BY p.status, p.codigo`,
  ).map((p) => ({ ...p, percentual: p.orcamento ? Math.round((p.realizado / p.orcamento) * 1000) / 10 : null }));
}

/**
 * DRE gerencial por competência, a partir dos títulos classificados em contas contábeis.
 * Receitas vêm de contas a receber; deduções, custos e despesas de contas a pagar.
 */
export function dre(db, comp) {
  const contas = db.todos(
    `SELECT cb.id, cb.codigo, cb.nome, cb.tipo,
            COALESCE(SUM(CASE WHEN t.tipo = 'receber' THEN t.valor ELSE 0 END), 0) receber,
            COALESCE(SUM(CASE WHEN t.tipo = 'pagar' THEN t.valor ELSE 0 END), 0) pagar
     FROM contas_contabeis cb
     LEFT JOIN titulos t ON t.conta_contabil_id = cb.id AND t.status != 'cancelado' AND t.competencia = ?
     GROUP BY cb.id ORDER BY cb.codigo`, comp,
  ).map((c) => ({ ...c, valor: c.tipo === 'receita' ? c.receber - c.pagar : c.pagar - c.receber }));
  const naoClassificado = db.um(
    `SELECT COALESCE(SUM(CASE WHEN tipo='receber' THEN valor END),0) receber, COALESCE(SUM(CASE WHEN tipo='pagar' THEN valor END),0) pagar
     FROM titulos WHERE conta_contabil_id IS NULL AND status != 'cancelado' AND competencia = ?`, comp,
  );
  const total = (tipo) => contas.filter((c) => c.tipo === tipo).reduce((s, c) => s + c.valor, 0);
  const receitaBruta = total('receita');
  const deducoes = total('deducao');
  const receitaLiquida = receitaBruta - deducoes;
  const custos = total('custo');
  const lucroBruto = receitaLiquida - custos;
  const despesas = total('despesa');
  return {
    competencia: comp,
    grupos: Object.keys(TIPOS_CONTA).map((tipo) => ({ tipo, rotulo: TIPOS_CONTA[tipo], contas: contas.filter((c) => c.tipo === tipo && c.valor) })),
    receitaBruta, deducoes, receitaLiquida, custos, lucroBruto, despesas,
    resultado: lucroBruto - despesas,
    margem: receitaLiquida ? Math.round(((lucroBruto - despesas) / receitaLiquida) * 1000) / 10 : null,
    naoClassificado,
  };
}

// ------------------------------------------------------------------ rotas

export function registrar(r) {
  // Centros de custo
  r.get('/api/centros-custo', ({ db, query }) =>
    db.todos(`SELECT * FROM centros_custo ${query.todos ? '' : 'WHERE ativo = 1'} ORDER BY codigo`));
  r.post('/api/centros-custo', ({ db, corpo, usuario, status }) => {
    exigir(usuario, 'editar_cadastros_gerenciais');
    const codigo = v.texto(corpo.codigo, 'Código', { obrigatorio: true, max: 20 });
    if (db.um('SELECT id FROM centros_custo WHERE codigo = ?', codigo)) throw conflito('Já existe um centro de custo com este código.');
    status(201);
    return { id: db.executar('INSERT INTO centros_custo (codigo, nome, orcamento_mensal) VALUES (?, ?, ?)',
      codigo, v.texto(corpo.nome, 'Nome', { obrigatorio: true, max: 100 }), v.centavos(corpo.orcamento_mensal, 'Orçamento mensal') ?? 0).id };
  });
  r.put('/api/centros-custo/:id', ({ db, params, corpo, usuario }) => {
    exigir(usuario, 'editar_cadastros_gerenciais');
    const { alteracoes } = db.executar('UPDATE centros_custo SET nome = ?, orcamento_mensal = ?, ativo = ? WHERE id = ?',
      v.texto(corpo.nome, 'Nome', { obrigatorio: true, max: 100 }), v.centavos(corpo.orcamento_mensal, 'Orçamento mensal') ?? 0,
      corpo.ativo === false ? 0 : 1, Number(params.id));
    if (!alteracoes) throw naoEncontrado('Centro de custo');
    return { ok: true };
  });

  // Projetos
  r.get('/api/projetos', ({ db, query }) =>
    db.todos(`SELECT p.*, cc.codigo || ' — ' || cc.nome centro_custo_nome FROM projetos p
              LEFT JOIN centros_custo cc ON cc.id = p.centro_custo_id ${query.todos ? '' : "WHERE p.status = 'ativo'"} ORDER BY p.codigo`));
  const lerProjeto = (db, c) => {
    const d = {
      nome: v.texto(c.nome, 'Nome', { obrigatorio: true, max: 120 }),
      centro_custo_id: v.id(c.centro_custo_id, 'Centro de custo'),
      inicio: v.data(c.inicio, 'Início'),
      fim: v.data(c.fim, 'Fim'),
      orcamento: v.centavos(c.orcamento, 'Orçamento') ?? 0,
      status: v.opcao(c.status, 'Status', ['ativo', 'encerrado'], { padrao: 'ativo' }),
    };
    if (d.centro_custo_id && !db.um('SELECT id FROM centros_custo WHERE id = ?', d.centro_custo_id)) throw conflito('Centro de custo não encontrado.');
    if (d.inicio && d.fim && d.fim < d.inicio) throw conflito('Fim do projeto não pode ser antes do início.');
    return d;
  };
  r.post('/api/projetos', ({ db, corpo, usuario, status }) => {
    exigir(usuario, 'editar_cadastros_gerenciais');
    const codigo = v.texto(corpo.codigo, 'Código', { obrigatorio: true, max: 20 });
    if (db.um('SELECT id FROM projetos WHERE codigo = ?', codigo)) throw conflito('Já existe um projeto com este código.');
    const d = lerProjeto(db, corpo);
    status(201);
    return { id: db.executar('INSERT INTO projetos (codigo, nome, centro_custo_id, inicio, fim, orcamento, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      codigo, d.nome, d.centro_custo_id, d.inicio, d.fim, d.orcamento, d.status).id };
  });
  r.put('/api/projetos/:id', ({ db, params, corpo, usuario }) => {
    exigir(usuario, 'editar_cadastros_gerenciais');
    const d = lerProjeto(db, corpo);
    const { alteracoes } = db.executar('UPDATE projetos SET nome=?, centro_custo_id=?, inicio=?, fim=?, orcamento=?, status=? WHERE id=?',
      d.nome, d.centro_custo_id, d.inicio, d.fim, d.orcamento, d.status, Number(params.id));
    if (!alteracoes) throw naoEncontrado('Projeto');
    return { ok: true };
  });

  // Plano de contas
  r.get('/api/contas-contabeis', ({ db }) => db.todos('SELECT * FROM contas_contabeis ORDER BY codigo'));
  r.post('/api/contas-contabeis', ({ db, corpo, usuario, status }) => {
    exigir(usuario, 'editar_cadastros_gerenciais');
    const codigo = v.texto(corpo.codigo, 'Código', { obrigatorio: true, max: 20 });
    if (db.um('SELECT id FROM contas_contabeis WHERE codigo = ?', codigo)) throw conflito('Já existe uma conta com este código.');
    status(201);
    return { id: db.executar('INSERT INTO contas_contabeis (codigo, nome, tipo) VALUES (?, ?, ?)',
      codigo, v.texto(corpo.nome, 'Nome', { obrigatorio: true, max: 120 }), v.opcao(corpo.tipo, 'Tipo', Object.keys(TIPOS_CONTA))).id };
  });

  // Relatórios
  r.get('/api/gerencial/orcamento', ({ db, query, usuario }) => {
    exigir(usuario, 'gerencial');
    return orcamentoPorCentro(db, v.competencia(query.competencia ?? hoje().slice(0, 7)));
  });
  r.get('/api/gerencial/projetos', ({ db, usuario }) => {
    exigir(usuario, 'gerencial');
    return resumoProjetos(db);
  });
  r.get('/api/gerencial/dre', ({ db, query, usuario }) => {
    exigir(usuario, 'gerencial');
    return dre(db, v.competencia(query.competencia ?? hoje().slice(0, 7)));
  });
}
