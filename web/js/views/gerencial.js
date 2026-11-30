import { get, sessao } from '../api.js';
import { h, fmt, icone, cabecalho, abas, tabela, campo, kpi, hojeIso, vazio } from '../ui.js';

/** append nativo transforma arrays e null em texto; aqui achatamos e descartamos vazios. */
const anexar = (alvo, ...nos) => alvo.append(...nos.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));

const ABAS = [
  { id: 'orcamento', rotulo: 'Orçamento x realizado' },
  { id: 'projetos', rotulo: 'Projetos' },
  { id: 'dre', rotulo: 'DRE gerencial' },
];

/** Barra fina de consumo do orçamento. A cor muda acima de 100%, sempre acompanhada do texto. */
function barra(percentual, rotulo) {
  if (percentual == null) return h('span', { class: 'fraco' }, 'Sem orçamento');
  const largura = Math.min(100, Math.max(0, percentual));
  const estado = percentual > 100 ? 'estourado' : percentual >= 85 ? 'alerta' : '';
  return h('div', { class: 'consumo' },
    h('div', {
      class: `consumo-trilho ${estado}`, role: 'progressbar', 'aria-label': rotulo,
      'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(percentual)),
      'aria-valuetext': `${fmt.numero(percentual)}% consumido${percentual > 100 ? ', acima do orçamento' : ''}`,
    }, h('div', { class: 'consumo-barra', style: { width: `${largura}%` } })),
    h('span', { class: `consumo-texto ${percentual > 100 ? 'erro-txt' : ''}` },
      `${fmt.numero(percentual)}%`, percentual > 100 ? ' · acima' : ''),
  );
}

function seletorMes(competencia, aba) {
  const c = campo({ rotulo: 'Competência', nome: 'competencia', tipo: 'month', valor: competencia });
  c.querySelector('input').addEventListener('change', (e) => e.target.value && (location.hash = `#/gerencial?aba=${aba}&competencia=${e.target.value}`));
  return c;
}

export async function inicio(alvo, ctx) {
  const aba = ABAS.some((a) => a.id === ctx.query.aba) ? ctx.query.aba : 'orcamento';
  anexar(alvo, cabecalho('Gerencial', { sub: 'Orçamento por centro de custo, acompanhamento de projetos e resultado do mês, a partir dos lançamentos de todos os módulos.' }));
  if (!sessao.pode('gerencial')) {
    anexar(alvo, h('div', { class: 'cartao' }, vazio('Acesso restrito', 'Seu perfil não tem acesso aos relatórios gerenciais. Fale com o administrador.')));
    return;
  }
  anexar(alvo, abas('#/gerencial', ABAS, aba));
  const competencia = /^\d{4}-\d{2}$/.test(ctx.query.competencia ?? '') ? ctx.query.competencia : hojeIso().slice(0, 7);
  if (aba === 'projetos') return projetos(alvo);
  if (aba === 'dre') return demonstrativo(alvo, competencia);
  return orcamento(alvo, competencia);
}

async function orcamento(alvo, competencia) {
  const o = await get('/api/gerencial/orcamento', { competencia });
  const linhas = [...o.centros];
  if (o.semCentro > 0) linhas.push({ id: null, codigo: '—', nome: 'Sem centro de custo', orcamento: 0, realizado: o.semCentro, percentual: null });
  const percentualTotal = o.totalOrcado ? Math.round((o.totalRealizado / o.totalOrcado) * 1000) / 10 : null;

  anexar(alvo, 
    h('div', { class: 'filtros' }, seletorMes(competencia, 'orcamento')),
    h('div', { class: 'grade grade-3', style: { marginBottom: '16px' } },
      kpi({ rotulo: 'Orçado no mês', valor: fmt.moeda(o.totalOrcado), detalhe: `${o.centros.length} centro(s) de custo` }),
      kpi({ rotulo: 'Realizado (contas a pagar)', valor: fmt.moeda(o.totalRealizado), detalhe: percentualTotal != null ? `${fmt.numero(percentualTotal)}% do orçado` : null }),
      kpi({ rotulo: 'Centros acima do orçamento', valor: String(o.estourados), alerta: o.estourados > 0, detalhe: o.estourados ? 'Veja os marcados como "acima"' : 'Todos dentro do orçamento' }),
    ),
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, `Centros de custo · ${fmt.competencia(competencia)}`),
        h('span', { class: 'fraco' }, 'Realizado = contas a pagar da competência, pagas ou não')),
      tabela({
        linhas,
        vazioTexto: 'Nenhum centro de custo cadastrado.',
        rodape: ['Total', fmt.moeda(o.totalOrcado), fmt.moeda(o.totalRealizado), '', ''],
        colunas: [
          { titulo: 'Centro de custo', valor: (c) => h('div', null, h('div', { class: 'principal-txt' }, c.nome), h('div', { class: 'fraco' }, c.codigo)) },
          { titulo: 'Orçamento', num: true, valor: (c) => (c.id ? fmt.moeda(c.orcamento) : '—') },
          { titulo: 'Realizado', num: true, valor: (c) => fmt.moeda(c.realizado) },
          { titulo: 'Consumo', valor: (c) => (c.id ? barra(c.percentual, `Consumo do orçamento de ${c.nome}`) : h('span', { class: 'fraco' }, 'Classifique estes lançamentos')) },
          { titulo: '', valor: (c) => (c.id ? h('a', { href: `#/financeiro?aba=pagar&status=todos&centro_custo_id=${c.id}` }, 'Ver lançamentos') : null) },
        ],
      })),
  );
}

async function projetos(alvo) {
  const lista = await get('/api/gerencial/projetos');
  const ativos = lista.filter((p) => p.status === 'ativo');
  anexar(alvo, 
    h('div', { class: 'grade grade-3', style: { marginBottom: '16px' } },
      kpi({ rotulo: 'Projetos ativos', valor: String(ativos.length) }),
      kpi({ rotulo: 'Orçamento dos ativos', valor: fmt.moeda(ativos.reduce((s, p) => s + p.orcamento, 0)) }),
      kpi({ rotulo: 'Realizado dos ativos', valor: fmt.moeda(ativos.reduce((s, p) => s + p.realizado, 0)),
        detalhe: `${fmt.moeda(ativos.reduce((s, p) => s + p.pago, 0))} já pago` }),
    ),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      vazioTexto: 'Nenhum projeto cadastrado. Cadastre em Cadastros → Projetos.',
      colunas: [
        { titulo: 'Projeto', valor: (p) => h('div', null, h('div', { class: 'principal-txt' }, p.nome), h('div', { class: 'fraco' }, `${p.codigo}${p.status === 'encerrado' ? ' · encerrado' : ''}`)) },
        { titulo: 'Centro de custo', valor: (p) => p.centro_custo_nome ?? '—' },
        { titulo: 'Período', valor: (p) => (p.inicio || p.fim ? `${fmt.data(p.inicio)} a ${fmt.data(p.fim)}` : '—') },
        { titulo: 'Orçamento', num: true, valor: (p) => fmt.moeda(p.orcamento) },
        { titulo: 'Realizado', num: true, valor: (p) => fmt.moeda(p.realizado) },
        { titulo: 'Pago', num: true, valor: (p) => fmt.moeda(p.pago) },
        { titulo: 'Receita', num: true, valor: (p) => (p.receita ? fmt.moeda(p.receita) : '—') },
        { titulo: 'Consumo', valor: (p) => barra(p.percentual, `Consumo do orçamento de ${p.nome}`) },
      ],
    })),
  );
}

async function demonstrativo(alvo, competencia) {
  const d = await get('/api/gerencial/dre', { competencia });
  const grupo = (tipo) => d.grupos.find((g) => g.tipo === tipo)?.contas ?? [];
  const valor = (v, { negativo = false, forte = false } = {}) => {
    const exibido = negativo && v ? -v : v;
    return h(forte ? 'b' : 'span', { class: exibido < 0 ? 'erro-txt' : '' }, fmt.moeda(exibido));
  };
  const linhas = [];
  const total = (rotulo, v, opcoes = {}) => linhas.push(h('tr', { class: `dre-total ${opcoes.final ? 'dre-final' : ''}` },
    h('th', { scope: 'row' }, rotulo), h('td', { class: 'num' }, valor(v, { ...opcoes, forte: true }))));
  const contas = (tipo, negativo) => {
    for (const c of grupo(tipo)) {
      linhas.push(h('tr', { class: 'dre-conta' },
        h('td', null, h('span', { class: 'fraco' }, `${c.codigo} `), c.nome),
        h('td', { class: 'num' }, valor(c.valor, { negativo }))));
    }
    if (!grupo(tipo).length) linhas.push(h('tr', { class: 'dre-conta' }, h('td', { class: 'fraco' }, 'Sem lançamentos'), h('td', { class: 'num fraco' }, '—')));
  };
  total('Receita bruta', d.receitaBruta); contas('receita', false);
  total('(−) Deduções da receita', d.deducoes, { negativo: true }); contas('deducao', true);
  total('= Receita líquida', d.receitaLiquida);
  total('(−) Custos', d.custos, { negativo: true }); contas('custo', true);
  total('= Lucro bruto', d.lucroBruto);
  total('(−) Despesas', d.despesas, { negativo: true }); contas('despesa', true);
  total('= Resultado do mês', d.resultado, { final: true });

  const nc = d.naoClassificado;
  anexar(alvo, 
    h('div', { class: 'filtros' }, seletorMes(competencia, 'dre')),
    h('div', { class: 'grade grade-3', style: { marginBottom: '16px' } },
      kpi({ rotulo: 'Receita líquida', valor: fmt.moeda(d.receitaLiquida) }),
      kpi({ rotulo: 'Resultado do mês', valor: fmt.moeda(d.resultado), alerta: d.resultado < 0 }),
      kpi({ rotulo: 'Margem líquida', valor: d.margem == null ? '—' : `${fmt.numero(d.margem)}%`, alerta: d.margem != null && d.margem < 0 }),
    ),
    nc.receber || nc.pagar
      ? h('div', { class: 'aviso-caixa atencao', style: { marginBottom: '16px' } }, icone('fiscal'),
          ` Lançamentos sem conta contábil ficaram fora da DRE: ${fmt.moeda(nc.receber)} a receber e ${fmt.moeda(nc.pagar)} a pagar. Classifique-os no Financeiro.`)
      : null,
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, `DRE gerencial · ${fmt.competencia(competencia)}`), h('span', { class: 'fraco' }, 'Regime de competência, a partir dos títulos')),
      h('div', { class: 'tabela-wrap' }, h('table', { class: 'tabela dre' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Linha'), h('th', { scope: 'col', class: 'num' }, 'Valor'))),
        h('tbody', null, linhas)))),
    h('p', { class: 'fraco', style: { marginTop: '10px' } }, 'Visão gerencial simplificada: não substitui a DRE contábil oficial.'),
  );
}
