import { get, post, put, del, sessao } from '../api.js';
import { h, fmt, icone, cabecalho, abas, tabela, etiqueta, campo, lerForm, acao, toast, formularioModal, confirmar } from '../ui.js';

/** append nativo transforma arrays e null em texto; aqui achatamos e descartamos vazios. */
const anexar = (alvo, ...nos) => alvo.append(...nos.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));

const ABAS = [
  { id: 'produtos', rotulo: 'Produtos' },
  { id: 'parceiros', rotulo: 'Fornecedores e clientes' },
  { id: 'departamentos', rotulo: 'Departamentos' },
  { id: 'centros', rotulo: 'Centros de custo' },
  { id: 'projetos', rotulo: 'Projetos' },
  { id: 'contas', rotulo: 'Plano de contas' },
  { id: 'empresa', rotulo: 'Empresa' },
];
const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'].map((u) => [u, u]);
const TIPOS_CONTA = [['receita', 'Receita'], ['deducao', 'Dedução da receita'], ['custo', 'Custo'], ['despesa', 'Despesa']];
const HOMOLOGACAO = { pendente: ['aviso', 'Aguardando homologação'], homologado: ['ok', 'Homologado'], bloqueado: ['erro', 'Bloqueado'] };

const selo = (tom, texto) => h('span', { class: `etiqueta ${tom}` }, texto);
const podeGerencial = () => sessao.pode('editar_cadastros_gerenciais');

export async function inicio(alvo, ctx) {
  const aba = ctx.query.aba ?? 'produtos';
  anexar(alvo, cabecalho('Cadastros', { sub: 'Base compartilhada por todos os módulos.' }), abas('#/cadastros', ABAS, aba));
  const telas = { parceiros, departamentos, centros, projetos, contas, empresa };
  return (telas[aba] ?? produtos)(alvo, ctx);
}

async function produtos(alvo, { recarregar }) {
  const [lista, contas] = await Promise.all([get('/api/produtos'), get('/api/contas-contabeis')]);
  const formulario = (p = {}) => formularioModal({
    titulo: p.id ? `Editar ${p.descricao}` : 'Novo produto', largo: true,
    campos: [
      campo({ rotulo: 'Código', nome: 'codigo', valor: p.codigo, obrigatorio: true }),
      campo({ rotulo: 'Descrição', nome: 'descricao', valor: p.descricao, obrigatorio: true }),
      campo({ rotulo: 'Unidade', nome: 'unidade', valor: p.unidade ?? 'UN' }),
      campo({ rotulo: 'NCM', nome: 'ncm', valor: p.ncm }),
      campo({ rotulo: 'Custo (R$)', nome: 'custo', tipo: 'moeda', valor: p.custo }),
      campo({ rotulo: 'Preço de venda (R$)', nome: 'preco', tipo: 'moeda', valor: p.preco }),
      campo({ rotulo: 'ICMS (%)', nome: 'aliq_icms', tipo: 'number', valor: p.aliq_icms ?? 18 }),
      campo({ rotulo: 'IPI (%)', nome: 'aliq_ipi', tipo: 'number', valor: p.aliq_ipi ?? 0 }),
      campo({ rotulo: 'PIS (%)', nome: 'aliq_pis', tipo: 'number', valor: p.aliq_pis ?? 1.65 }),
      campo({ rotulo: 'COFINS (%)', nome: 'aliq_cofins', tipo: 'number', valor: p.aliq_cofins ?? 7.6 }),
      campo({ rotulo: 'Conta contábil (compras)', nome: 'conta_contabil_id', tipo: 'select', valor: p.conta_contabil_id, vazioRotulo: 'Não classificar',
        opcoes: contas.filter((c) => c.tipo !== 'receita').map((c) => [c.id, `${c.codigo} · ${c.nome}`]), ajuda: 'Usada para classificar as compras deste produto na DRE.' }),
      p.id ? null : campo({ rotulo: 'Estoque inicial', nome: 'estoque', tipo: 'number', valor: 0, ajuda: 'Depois disso, o estoque só muda por notas de entrada e saída.' }),
    ],
    enviar: async (v) => {
      if (p.id) await put(`/api/produtos/${p.id}`, v); else await post('/api/produtos', v);
      toast('Produto salvo.');
      recarregar();
    },
  });
  anexar(alvo, 
    h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: () => formulario() }, icone('novo'), 'Novo produto')),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      aoClicar: formulario,
      colunas: [
        { titulo: 'Código', valor: (p) => h('span', { class: 'principal-txt' }, p.codigo) },
        { titulo: 'Descrição', valor: (p) => p.descricao },
        { titulo: 'Conta', valor: (p) => p.conta_contabil_nome ?? h('span', { class: 'fraco' }, 'Não classificada') },
        { titulo: 'Custo', num: true, valor: (p) => fmt.moeda(p.custo) },
        { titulo: 'Preço', num: true, valor: (p) => fmt.moeda(p.preco) },
        { titulo: 'Margem', num: true, valor: (p) => (p.preco ? `${Math.round(((p.preco - p.custo) / p.preco) * 100)}%` : '—') },
        { titulo: 'ICMS / IPI', num: true, valor: (p) => `${fmt.pct(p.aliq_icms)} / ${fmt.pct(p.aliq_ipi)}` },
        { titulo: 'Estoque', num: true, valor: (p) => h('span', { class: p.estoque <= 5 ? 'erro-txt' : '' }, `${fmt.numero(p.estoque)} ${p.unidade}`) },
      ],
    })),
  );
}

async function parceiros(alvo, { recarregar, query }) {
  const todos = await get('/api/parceiros');
  const soPendentes = query.filtro === 'pendentes';
  const lista = soPendentes ? todos.filter((p) => p.homologacao === 'pendente') : todos;
  const pendentes = todos.filter((p) => p.homologacao === 'pendente').length;
  const podeHomologar = sessao.pode('homologar_fornecedor');

  const formulario = (p = {}) => formularioModal({
    titulo: p.id ? `Editar ${p.nome}` : 'Novo fornecedor / cliente',
    campos: [
      campo({ rotulo: 'Nome / razão social', nome: 'nome', valor: p.nome, obrigatorio: true, largo: true }),
      campo({ rotulo: 'Tipo', nome: 'tipo', tipo: 'select', valor: p.tipo ?? 'fornecedor', vazioRotulo: null, opcoes: [['fornecedor', 'Fornecedor'], ['cliente', 'Cliente'], ['ambos', 'Fornecedor e cliente']] }),
      campo({ rotulo: 'CNPJ / CPF', nome: 'documento', valor: p.documento }),
      campo({ rotulo: 'UF', nome: 'uf', tipo: 'select', valor: p.uf ?? 'SP', vazioRotulo: null, opcoes: UFS, ajuda: 'Define se a operação é interestadual (CFOP e ICMS).' }),
      campo({ rotulo: 'E-mail', nome: 'email', tipo: 'email', valor: p.email }),
      campo({ rotulo: 'Telefone', nome: 'telefone', valor: p.telefone }),
      p.id ? null : h('p', { class: 'fraco campo largo' }, 'Fornecedores novos entram como "aguardando homologação" e só recebem pedidos depois de homologados.'),
    ],
    enviar: async (v) => {
      if (p.id) await put(`/api/parceiros/${p.id}`, v); else await post('/api/parceiros', v);
      toast('Cadastro salvo.');
      recarregar();
    },
  });
  const inativar = async (p, botao) => {
    if (!(await confirmar(`Inativar "${p.nome}"? O histórico é mantido.`, { perigo: true, rotulo: 'Inativar' }))) return;
    if (await acao(botao, () => del(`/api/parceiros/${p.id}`), 'Cadastro inativado.')) recarregar();
  };
  const homologar = async (p, status, botao) => {
    const msg = { homologado: `${p.nome} homologado. Já pode receber pedidos.`, bloqueado: `${p.nome} bloqueado para compras.`, pendente: `${p.nome} voltou para "aguardando homologação".` }[status];
    if (status === 'bloqueado' && !(await confirmar(`Bloquear "${p.nome}"? Novos pedidos para este fornecedor ficam impedidos.`, { perigo: true, rotulo: 'Bloquear' }))) return;
    if (await acao(botao, () => post(`/api/parceiros/${p.id}/homologacao`, { status }), msg)) recarregar();
  };
  const botoesHomologacao = (p) => {
    if (!podeHomologar || p.tipo === 'cliente') return [];
    const botao = (rotulo, status, classe = 'fantasma') => { const b = h('button', { class: `btn pequeno ${classe}` }, rotulo); b.onclick = () => homologar(p, status, b); return b; };
    if (p.homologacao === 'pendente') return [botao('Homologar', 'homologado', 'primario'), botao('Bloquear', 'bloqueado')];
    if (p.homologacao === 'homologado') return [botao('Bloquear', 'bloqueado')];
    return [botao('Voltar a pendente', 'pendente')];
  };

  anexar(alvo, 
    h('div', { class: 'filtros' },
      h('button', { class: 'btn primario', onclick: () => formulario() }, icone('novo'), 'Novo cadastro'),
      h('a', { class: `btn ${soPendentes ? 'primario' : ''}`, href: soPendentes ? '#/cadastros?aba=parceiros' : '#/cadastros?aba=parceiros&filtro=pendentes', 'aria-pressed': String(soPendentes) },
        soPendentes ? 'Mostrar todos' : `Aguardando homologação (${pendentes})`)),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      aoClicar: formulario,
      vazioTexto: soPendentes ? 'Nenhum fornecedor aguardando homologação.' : 'Nenhum cadastro.',
      colunas: [
        { titulo: 'Nome', valor: (p) => h('span', { class: 'principal-txt' }, p.nome) },
        { titulo: 'Tipo', valor: (p) => etiqueta({ fornecedor: 'entrada', cliente: 'saida', ambos: 'pendente' }[p.tipo], { fornecedor: 'Fornecedor', cliente: 'Cliente', ambos: 'Ambos' }[p.tipo]) },
        { titulo: 'Homologação', valor: (p) => (p.tipo === 'cliente' ? h('span', { class: 'fraco' }, '—') : selo(...(HOMOLOGACAO[p.homologacao] ?? ['', p.homologacao]))) },
        { titulo: 'CNPJ / CPF', valor: (p) => p.documento ?? '—' },
        { titulo: 'UF', valor: (p) => p.uf },
        { titulo: '', valor: (p) => {
          const b = h('button', { class: 'btn pequeno fantasma' }, 'Inativar');
          b.onclick = () => inativar(p, b);
          return h('div', { class: 'acoes-linha' }, ...botoesHomologacao(p), b);
        } },
      ],
    })),
  );
}

async function departamentos(alvo, { recarregar }) {
  const [lista, centros] = await Promise.all([get('/api/departamentos'), get('/api/centros-custo')]);
  const opcoesCentro = centros.map((c) => [c.id, `${c.codigo} · ${c.nome}`]);
  const formulario = (d = {}) => formularioModal({
    titulo: d.id ? `Editar ${d.nome}` : 'Novo departamento',
    campos: [
      campo({ rotulo: 'Nome', nome: 'nome', valor: d.nome, obrigatorio: true }),
      campo({ rotulo: 'Centro de custo', nome: 'centro_custo_id', tipo: 'select', valor: d.centro_custo_id, vazioRotulo: 'Nenhum', opcoes: opcoesCentro,
        ajuda: 'Compras e folha deste departamento caem neste centro de custo.' }),
    ],
    enviar: async (v) => {
      if (d.id) await put(`/api/departamentos/${d.id}`, v); else await post('/api/departamentos', v);
      toast('Departamento salvo.');
      recarregar();
    },
  });
  anexar(alvo, 
    h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: () => formulario() }, icone('novo'), 'Novo departamento')),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      aoClicar: formulario,
      colunas: [
        { titulo: 'Departamento', valor: (d) => h('span', { class: 'principal-txt' }, d.nome) },
        { titulo: 'Centro de custo', valor: (d) => d.centro_custo_nome ?? h('span', { class: 'fraco' }, 'Nenhum') },
        { titulo: 'Colaboradores ativos', num: true, valor: (d) => d.colaboradores },
      ],
    })),
  );
}

const avisoSomenteLeitura = () =>
  h('p', { class: 'fraco', style: { marginBottom: '12px' } }, icone('cadeado'), ' Somente leitura: só administrador e diretoria editam este cadastro.');

async function centros(alvo, { recarregar }) {
  const lista = await get('/api/centros-custo', { todos: 1 });
  const pode = podeGerencial();
  const formulario = (c = {}) => formularioModal({
    titulo: c.id ? `Editar ${c.codigo} · ${c.nome}` : 'Novo centro de custo',
    campos: [
      campo({ rotulo: 'Código', nome: 'codigo', valor: c.codigo, obrigatorio: true, attrs: c.id ? { disabled: true } : {} }),
      campo({ rotulo: 'Nome', nome: 'nome', valor: c.nome, obrigatorio: true }),
      campo({ rotulo: 'Orçamento mensal (R$)', nome: 'orcamento_mensal', tipo: 'moeda', valor: c.orcamento_mensal, ajuda: 'Comparado com as contas a pagar da competência em Gerencial.' }),
      c.id ? campo({ rotulo: 'Ativo', nome: 'ativo', tipo: 'checkbox', valor: !!c.ativo }) : null,
    ],
    enviar: async (v) => {
      if (c.id) await put(`/api/centros-custo/${c.id}`, v); else await post('/api/centros-custo', v);
      toast('Centro de custo salvo.');
      recarregar();
    },
  });
  anexar(alvo, 
    pode ? h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: () => formulario() }, icone('novo'), 'Novo centro de custo')) : avisoSomenteLeitura(),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      aoClicar: pode ? formulario : null,
      rodape: ['Total', '', fmt.moeda(lista.filter((c) => c.ativo).reduce((s, c) => s + c.orcamento_mensal, 0)), ''],
      colunas: [
        { titulo: 'Código', valor: (c) => h('span', { class: 'principal-txt' }, c.codigo) },
        { titulo: 'Nome', valor: (c) => c.nome },
        { titulo: 'Orçamento mensal', num: true, valor: (c) => fmt.moeda(c.orcamento_mensal) },
        { titulo: 'Situação', valor: (c) => (c.ativo ? selo('ok', 'Ativo') : selo('', 'Inativo')) },
      ],
    })),
  );
}

async function projetos(alvo, { recarregar }) {
  const [lista, centrosLista] = await Promise.all([get('/api/projetos', { todos: 1 }), get('/api/centros-custo')]);
  const pode = podeGerencial();
  const formulario = (p = {}) => formularioModal({
    titulo: p.id ? `Editar ${p.codigo} · ${p.nome}` : 'Novo projeto', largo: true,
    campos: [
      campo({ rotulo: 'Código', nome: 'codigo', valor: p.codigo, obrigatorio: true, attrs: p.id ? { disabled: true } : {} }),
      campo({ rotulo: 'Nome', nome: 'nome', valor: p.nome, obrigatorio: true }),
      campo({ rotulo: 'Centro de custo', nome: 'centro_custo_id', tipo: 'select', valor: p.centro_custo_id, vazioRotulo: 'Nenhum', opcoes: centrosLista.map((c) => [c.id, `${c.codigo} · ${c.nome}`]) }),
      campo({ rotulo: 'Início', nome: 'inicio', tipo: 'date', valor: p.inicio }),
      campo({ rotulo: 'Fim', nome: 'fim', tipo: 'date', valor: p.fim }),
      campo({ rotulo: 'Orçamento total (R$)', nome: 'orcamento', tipo: 'moeda', valor: p.orcamento }),
      campo({ rotulo: 'Status', nome: 'status', tipo: 'select', valor: p.status ?? 'ativo', vazioRotulo: null, opcoes: [['ativo', 'Ativo'], ['encerrado', 'Encerrado']] }),
    ],
    enviar: async (v) => {
      if (p.id) await put(`/api/projetos/${p.id}`, v); else await post('/api/projetos', v);
      toast('Projeto salvo.');
      recarregar();
    },
  });
  anexar(alvo, 
    pode ? h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: () => formulario() }, icone('novo'), 'Novo projeto')) : avisoSomenteLeitura(),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      aoClicar: pode ? formulario : null,
      colunas: [
        { titulo: 'Código', valor: (p) => h('span', { class: 'principal-txt' }, p.codigo) },
        { titulo: 'Nome', valor: (p) => p.nome },
        { titulo: 'Centro de custo', valor: (p) => p.centro_custo_nome ?? '—' },
        { titulo: 'Período', valor: (p) => `${fmt.data(p.inicio)} a ${fmt.data(p.fim)}` },
        { titulo: 'Orçamento', num: true, valor: (p) => fmt.moeda(p.orcamento) },
        { titulo: 'Status', valor: (p) => (p.status === 'ativo' ? selo('ok', 'Ativo') : selo('', 'Encerrado')) },
      ],
    })),
  );
}

async function contas(alvo, { recarregar }) {
  const lista = await get('/api/contas-contabeis');
  const pode = podeGerencial();
  const rotuloTipo = Object.fromEntries(TIPOS_CONTA);
  const nova = () => formularioModal({
    titulo: 'Nova conta contábil',
    campos: [
      campo({ rotulo: 'Código', nome: 'codigo', obrigatorio: true, ajuda: 'Ex.: 5.2.05' }),
      campo({ rotulo: 'Nome', nome: 'nome', obrigatorio: true }),
      campo({ rotulo: 'Tipo', nome: 'tipo', tipo: 'select', opcoes: TIPOS_CONTA, valor: 'despesa', vazioRotulo: null, ajuda: 'Define em que linha da DRE a conta aparece.' }),
    ],
    enviar: async (v) => { await post('/api/contas-contabeis', v); toast('Conta criada.'); recarregar(); },
  });
  anexar(alvo, 
    pode ? h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: nova }, icone('novo'), 'Nova conta')) : avisoSomenteLeitura(),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      colunas: [
        { titulo: 'Código', valor: (c) => h('span', { class: 'principal-txt' }, c.codigo) },
        { titulo: 'Nome', valor: (c) => c.nome },
        { titulo: 'Tipo', valor: (c) => rotuloTipo[c.tipo] ?? c.tipo },
      ],
    })),
  );
}

async function empresa(alvo) {
  const e = await get('/api/empresa');
  const form = h('form', { class: 'form-grade', onsubmit: (ev) => ev.preventDefault() },
    campo({ rotulo: 'Razão social', nome: 'nome', valor: e.nome, obrigatorio: true, largo: true }),
    campo({ rotulo: 'CNPJ', nome: 'cnpj', valor: e.cnpj }),
    campo({ rotulo: 'UF', nome: 'uf', tipo: 'select', valor: e.uf, vazioRotulo: null, opcoes: UFS, ajuda: 'Base para identificar operações interestaduais.' }),
  );
  const salvar = h('button', { class: 'btn primario', type: 'button' }, 'Salvar');
  salvar.onclick = () => acao(salvar, () => put('/api/empresa', lerForm(form)), 'Dados da empresa salvos.');
  anexar(alvo, h('div', { class: 'cartao' }, h('div', { class: 'cartao-corpo pilha' }, form, h('div', { class: 'form-acoes' }, salvar))));
}
