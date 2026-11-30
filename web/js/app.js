import { sessao, get } from './api.js';
import { h, icone, limpar, carregando, erroView, modal } from './ui.js';

const MENU = [
  { id: 'painel', rotulo: 'Início', href: '#/', icone: 'painel', grupo: 'Geral' },
  { id: 'processos', rotulo: 'Processos', href: '#/processos', icone: 'processos', grupo: 'Geral' },
  { id: 'compras', rotulo: 'Compras', href: '#/compras', icone: 'compras', grupo: 'Módulos' },
  { id: 'financeiro', rotulo: 'Financeiro', href: '#/financeiro', icone: 'financeiro', grupo: 'Módulos' },
  { id: 'fiscal', rotulo: 'Fiscal', href: '#/fiscal', icone: 'fiscal', grupo: 'Módulos' },
  { id: 'rh', rotulo: 'RH', href: '#/rh', icone: 'rh', grupo: 'Módulos' },
  { id: 'gerencial', rotulo: 'Gerencial', href: '#/gerencial', icone: 'gerencial', grupo: 'Módulos' },
  { id: 'cadastros', rotulo: 'Cadastros', href: '#/cadastros', icone: 'cadastros', grupo: 'Sistema' },
  { id: 'ajustes', rotulo: 'Ajustes', href: '#/ajustes', icone: 'ajustes', grupo: 'Sistema' },
];

const ROTAS = [
  [/^\/$/, 'painel', 'painel'],
  [/^\/processos$/, 'processos', 'lista'],
  [/^\/processos\/(\d+)$/, 'processos', 'quadro'],
  [/^\/processos\/(\d+)\/configurar$/, 'processos', 'configurar'],
  [/^\/compras$/, 'compras', 'inicio'],
  [/^\/compras\/solicitacoes\/nova$/, 'compras', 'novaSolicitacao'],
  [/^\/compras\/solicitacoes\/(\d+)$/, 'compras', 'solicitacao'],
  [/^\/compras\/pedidos\/novo$/, 'compras', 'novoPedido'],
  [/^\/compras\/pedidos\/(\d+)$/, 'compras', 'pedido'],
  [/^\/financeiro$/, 'financeiro', 'inicio'],
  [/^\/financeiro\/contas\/(\d+)$/, 'financeiro', 'extrato'],
  [/^\/fiscal$/, 'fiscal', 'inicio'],
  [/^\/fiscal\/notas\/nova$/, 'fiscal', 'novaNota'],
  [/^\/fiscal\/notas\/(\d+)$/, 'fiscal', 'nota'],
  [/^\/rh$/, 'rh', 'inicio'],
  [/^\/rh\/colaboradores\/novo$/, 'rh', 'novoColaborador'],
  [/^\/rh\/colaboradores\/(\d+)$/, 'rh', 'colaborador'],
  [/^\/rh\/folha\/(\d{4}-\d{2})$/, 'rh', 'folha'],
  [/^\/gerencial$/, 'gerencial', 'inicio'],
  [/^\/cadastros$/, 'cadastros', 'inicio'],
  [/^\/ajustes$/, 'ajustes', 'inicio'],
];

const raiz = document.getElementById('raiz');
let principal = null;
let geracao = 0;

export function aplicarTema() {
  let tema = 'auto';
  try { tema = localStorage.getItem('alicerce.tema') || 'auto'; } catch { /* sem storage */ }
  if (tema === 'auto') document.documentElement.removeAttribute('data-tema');
  else document.documentElement.dataset.tema = tema;
}

function lerHash() {
  const bruto = location.hash.replace(/^#/, '') || '/';
  const [caminho, qs] = bruto.split('?');
  return { caminho: caminho || '/', query: Object.fromEntries(new URLSearchParams(qs ?? '')) };
}

const menuVisivel = () => MENU.filter((m) => m.id !== 'gerencial' || sessao.pode('gerencial'));

function botoesTopo() {
  return [
    h('button', { class: 'btn-topo', type: 'button', onclick: abrirBusca, 'aria-label': 'Buscar (Ctrl+K)', title: 'Buscar (Ctrl+K)' }, icone('busca'), h('span', { class: 'rotulo-topo' }, 'Buscar'), h('kbd', null, 'Ctrl K')),
    h('button', { class: 'btn-topo', type: 'button', onclick: abrirPendencias, 'aria-label': 'Pendências', title: 'Pendências' },
      icone('sino'), h('span', { class: 'rotulo-topo' }, 'Pendências'), h('span', { class: 'contador-pendencias oculto', dataset: { pendencias: '1' } })),
  ];
}

function montarLayout() {
  const itens = menuVisivel();
  const grupos = [...new Set(itens.map((m) => m.grupo))];
  const u = sessao.usuario;
  const lateral = h('aside', { class: 'lateral' },
    h('a', { class: 'marca', href: '#/' }, h('img', { src: '/icons/icone.svg', alt: '' }), h('div', null, 'Alicerce', h('small', null, 'ERP + processos'))),
    h('div', { class: 'acoes-topo' }, botoesTopo()),
    h('nav', { class: 'nav', 'aria-label': 'Módulos' }, grupos.map((g) => [
      h('div', { class: 'nav-grupo' }, g),
      itens.filter((m) => m.grupo === g).map((m) => h('a', { href: m.href, dataset: { modulo: m.id } }, icone(m.icone), m.rotulo)),
    ])),
    h('div', { class: 'lateral-rodape' },
      h('b', null, u?.nome ?? ''), h('div', { class: 'fraco' }, u?.perfilRotulo ?? ''),
      h('a', { href: '#/ajustes' }, 'Ajustes e sair')),
  );
  const topoMovel = h('header', { class: 'topo-movel' },
    h('a', { class: 'marca', href: '#/' }, h('img', { src: '/icons/icone.svg', alt: '' }), 'Alicerce'),
    h('div', { class: 'acoes-topo' }, botoesTopo()));
  const inferior = h('nav', { class: 'barra-inferior', 'aria-label': 'Navegação' },
    ['painel', 'processos', 'compras', 'financeiro'].map((id) => {
      const m = MENU.find((x) => x.id === id);
      return h('a', { href: m.href, dataset: { modulo: m.id } }, icone(m.icone), m.rotulo);
    }),
    h('button', { type: 'button', dataset: { modulo: 'mais' }, onclick: abrirMais }, icone('mais'), 'Mais'),
  );
  principal = h('main', { class: 'principal', id: 'conteudo', tabindex: '-1' });
  limpar(raiz, topoMovel, h('div', { class: 'app' }, lateral, principal), inferior);
  atualizarPendencias(true);
}

// ------------------------------------------------------------------ pendências

let pendencias = [];
let ultimaConsulta = 0;
async function atualizarPendencias(forcar = false) {
  if (!sessao.token || (!forcar && Date.now() - ultimaConsulta < 30_000)) return;
  ultimaConsulta = Date.now();
  try { pendencias = await get('/api/notificacoes'); } catch { return; }
  const urgentes = pendencias.filter((p) => p.gravidade !== 'info').length;
  for (const el of raiz.querySelectorAll('[data-pendencias]')) {
    el.textContent = urgentes > 9 ? '9+' : String(urgentes);
    el.classList.toggle('oculto', !urgentes);
  }
}

async function abrirPendencias() {
  await atualizarPendencias(true);
  const icones = { alta: 'erro', media: 'aviso', info: 'info' };
  const m = modal({
    titulo: 'O que espera por você',
    corpo: pendencias.length
      ? h('ul', { class: 'lista-pendencias' }, pendencias.map((p) => h('li', null,
          h('a', { href: p.link, onclick: () => m.fechar() },
            h('span', { class: `etiqueta ${icones[p.gravidade]}` }, { alta: 'Urgente', media: 'Atenção', info: 'Aviso' }[p.gravidade]),
            h('span', null, h('b', null, p.titulo), h('span', { class: 'fraco' }, p.texto))))))
      : h('div', { class: 'vazio' }, h('strong', null, 'Tudo em dia'), h('p', null, 'Nenhuma pendência para o seu perfil agora.')),
  });
}

// ------------------------------------------------------------------ busca global

function abrirBusca() {
  const entrada = h('input', { class: 'entrada', type: 'search', placeholder: 'Cards, pedidos, notas, pessoas, fornecedores...', 'aria-label': 'Buscar em todo o sistema', autocomplete: 'off' });
  const resultados = h('div', { class: 'resultados-busca', role: 'listbox' }, h('p', { class: 'fraco' }, 'Digite ao menos 2 letras.'));
  let espera;
  let consulta = 0;
  entrada.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(async () => {
      const termo = entrada.value.trim();
      const minha = ++consulta;
      if (termo.length < 2) return limpar(resultados, h('p', { class: 'fraco' }, 'Digite ao menos 2 letras.'));
      let grupos;
      try { grupos = await get('/api/busca', { q: termo }); } catch (e) { return limpar(resultados, h('p', { class: 'erro-txt' }, e.message)); }
      if (minha !== consulta) return;
      limpar(resultados, grupos.length
        ? grupos.map((g) => h('section', null, h('h3', null, g.rotulo),
            g.itens.map((i) => h('a', { class: 'resultado', href: i.link, role: 'option', onclick: () => m.fechar() }, h('b', null, i.titulo), h('span', { class: 'fraco' }, i.detalhe)))))
        : h('p', { class: 'fraco' }, `Nada encontrado para "${termo}".`));
    }, 200);
  });
  entrada.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    const primeiro = resultados.querySelector('.resultado');
    if (!primeiro) return;
    e.preventDefault();
    if (e.key === 'Enter') primeiro.click(); else primeiro.focus();
  });
  resultados.addEventListener('keydown', (e) => {
    const lista = [...resultados.querySelectorAll('.resultado')];
    const i = lista.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && i < lista.length - 1) { e.preventDefault(); lista[i + 1].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? lista[i - 1] : entrada).focus(); }
  });
  const m = modal({ titulo: 'Buscar', corpo: h('div', { class: 'pilha' }, entrada, resultados), largo: true });
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && sessao.token) {
    e.preventDefault();
    if (!document.querySelector('.sobreposicao')) abrirBusca();
  }
});

function abrirMais() {
  const m = modal({
    titulo: 'Módulos',
    corpo: h('nav', { class: 'nav' }, menuVisivel().filter((x) => !['painel', 'processos', 'compras', 'financeiro'].includes(x.id))
      .map((x) => h('a', { href: x.href, onclick: () => m.fechar() }, icone(x.icone), x.rotulo))),
  });
}

function marcarAtivo(modulo) {
  for (const a of raiz.querySelectorAll('[data-modulo]')) {
    const ativo = a.dataset.modulo === modulo || (a.dataset.modulo === 'mais' && ['fiscal', 'rh', 'gerencial', 'cadastros', 'ajustes'].includes(modulo));
    a.classList.toggle('ativo', ativo);
    if (a.tagName === 'A') a.toggleAttribute('aria-current', a.dataset.modulo === modulo);
  }
}

async function rotear() {
  const { caminho, query } = lerHash();
  const minha = ++geracao;

  if (!sessao.token) {
    principal = null;
    document.documentElement.dataset.modulo = 'painel';
    const { render } = await import('./views/login.js');
    return render(raiz);
  }
  if (caminho === '/login') { location.hash = '#/'; return; }
  if (!principal || !principal.isConnected) montarLayout();

  const rota = ROTAS.map(([re, mod, fn]) => ({ m: re.exec(caminho), mod, fn })).find((r) => r.m);
  if (!rota) {
    limpar(principal, erroView(new Error('Página não encontrada.')));
    return;
  }
  marcarAtivo(rota.mod === 'painel' ? 'painel' : rota.mod);
  document.documentElement.dataset.modulo = rota.mod; // troca a cor de identidade da página
  limpar(principal, carregando());
  atualizarPendencias();

  const alvo = h('div');
  // append nativo transforma null em texto "null" e listas em "[object ...]": filtra e achata
  const appendNativo = alvo.append.bind(alvo);
  alvo.append = (...filhos) => appendNativo(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false));
  try {
    const modulo = await import(`./views/${rota.mod}.js`);
    await modulo[rota.fn](alvo, { params: rota.m.slice(1), query, recarregar: rotear });
    if (minha !== geracao) return; // usuário já navegou para outra página
    limpar(principal, alvo);
    principal.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (e) {
    if (minha !== geracao) return;
    console.error(e);
    limpar(principal, erroView(e, rotear));
  }
}

aplicarTema();
window.addEventListener('hashchange', rotear);
window.addEventListener('alicerce:sessao', () => { principal = null; ultimaConsulta = 0; rotear(); });
window.addEventListener('alicerce:pendencias', () => atualizarPendencias(true));
setInterval(() => atualizarPendencias(), 60_000);

// perfil e permissões podem mudar no servidor: atualiza antes de montar o menu
(async () => {
  if (sessao.token) {
    try { sessao.atualizarUsuario(await get('/api/auth/eu')); } catch { /* 401 já leva ao login */ }
  }
  rotear();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* app funciona sem SW */ });
}
