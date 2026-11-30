import { sessao, get, post, put } from '../api.js';
import { h, iconeInline, fmt, cabecalho, campo, toast, abas, tabela, etiqueta, formularioModal, acao, confirmar, kpi, lerMoeda } from '../ui.js';
import { aplicarTema } from '../app.js';

let eventoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); eventoInstalar = e; });

export async function inicio(alvo, ctx) {
  const admin = sessao.pode('administrar');
  const itens = [
    { id: 'conta', rotulo: 'Minha conta' },
    { id: 'permissoes', rotulo: 'Perfis e permissões' },
    ...(admin ? [{ id: 'usuarios', rotulo: 'Usuários' }, { id: 'alcadas', rotulo: 'Alçadas de compra' }, { id: 'auditoria', rotulo: 'Auditoria' }] : []),
  ];
  const aba = itens.some((i) => i.id === ctx.query.aba) ? ctx.query.aba : 'conta';
  alvo.append(cabecalho('Ajustes'), abas('#/ajustes', itens, aba));
  if (aba === 'permissoes') return permissoes(alvo);
  if (aba === 'usuarios') return usuarios(alvo, ctx);
  if (aba === 'alcadas') return alcadas(alvo, ctx);
  if (aba === 'auditoria') return auditoria(alvo, ctx);
  return conta(alvo);
}

async function conta(alvo) {
  let tema = 'auto';
  try { tema = localStorage.getItem('alicerce.tema') || 'auto'; } catch { /* sem storage */ }
  const saude = await get('/api/saude').catch(() => null);
  const u = sessao.usuario;

  const seletorTema = campo({ rotulo: 'Tema', nome: 'tema', tipo: 'select', valor: tema, vazioRotulo: null,
    opcoes: [['auto', 'Automático (segue o sistema)'], ['claro', 'Claro'], ['escuro', 'Escuro']] });
  seletorTema.querySelector('select').addEventListener('change', (e) => {
    try { localStorage.setItem('alicerce.tema', e.target.value); } catch { /* ignora */ }
    aplicarTema();
  });

  const trocarSenha = () => formularioModal({
    titulo: 'Trocar minha senha',
    campos: [campo({ rotulo: 'Nova senha (mín. 8 caracteres)', nome: 'senha', tipo: 'password', obrigatorio: true, largo: true, attrs: { autocomplete: 'new-password', minlength: '8' } })],
    rotulo: 'Salvar',
    enviar: async (v) => { await post(`/api/usuarios/${u.id}/senha`, v); toast('Senha alterada.'); },
  });

  const instalado = window.matchMedia('(display-mode: standalone)').matches;
  alvo.append(h('div', { class: 'grade grade-2' },
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Conta')),
      h('div', { class: 'cartao-corpo pilha' },
        h('dl', { class: 'dl' },
          h('div', null, h('dt', null, 'Usuário'), h('dd', null, u?.nome ?? '—')),
          h('div', null, h('dt', null, 'E-mail'), h('dd', null, u?.email ?? '—')),
          h('div', null, h('dt', null, 'Perfil'), h('dd', null, u?.perfilRotulo ?? '—')),
        ),
        seletorTema,
        h('div', { class: 'form-acoes', style: { justifyContent: 'flex-start' } },
          h('button', { class: 'btn', onclick: trocarSenha }, 'Trocar senha'),
          h('button', { class: 'btn perigo', onclick: () => { sessao.sair(); location.hash = '#/login'; window.dispatchEvent(new Event('alicerce:sessao')); } }, 'Sair')),
      ),
    ),
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Aplicativo e servidor')),
      h('div', { class: 'cartao-corpo pilha' },
        h('p', { class: 'mudo' }, 'O navegador e o app usam a mesma API. Instale o app para abrir o Alicerce em tela cheia, pela tela inicial do celular ou do computador.'),
        instalado
          ? h('div', { class: 'aviso-caixa' }, 'Você está usando o app instalado.')
          : h('button', {
              class: 'btn primario',
              onclick: async () => {
                if (eventoInstalar) { eventoInstalar.prompt(); eventoInstalar = null; }
                else toast('No iPhone: Compartilhar → "Adicionar à Tela de Início". No Android/Chrome: menu ⋮ → "Instalar app".');
              },
            }, 'Instalar app'),
        h('dl', { class: 'dl' },
          h('div', null, h('dt', null, 'Servidor'), h('dd', null, sessao.servidor || location.origin)),
          h('div', null, h('dt', null, 'Status'), h('dd', { class: saude ? 'ok-txt' : 'erro-txt' }, saude ? 'Conectado' : 'Sem conexão')),
        ),
        h('p', { class: 'fraco' }, 'Para conectar a outro servidor, saia e use "Conectar a outro servidor" na tela de login.'),
      ),
    ),
  ));
}

async function permissoes(alvo) {
  const { perfis, permissoes: lista } = await get('/api/perfis');
  alvo.append(
    h('p', { class: 'mudo', style: { marginBottom: '12px' } }, 'O que cada perfil pode fazer. A API confere a permissão em toda chamada; esconder o botão na tela é só conveniência.'),
    h('div', { class: 'cartao' }, h('div', { class: 'tabela-wrap' }, h('table', { class: 'tabela matriz-permissoes' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Ação'), perfis.map((p) => h('th', { scope: 'col' }, p.rotulo)))),
      h('tbody', null, lista.map((a) => h('tr', null,
        h('td', null, a.rotulo),
        perfis.map((p) => h('td', null, a.perfis.includes(p.chave)
          ? h('span', { class: 'ok-txt' }, iconeInline('check', 'Permitido'))
          : h('span', { class: 'fraco', 'aria-label': 'Não permitido' }, '—')))))),
    ))),
    h('p', { class: 'fraco', style: { marginTop: '10px' } }, 'Ações que não aparecem na tabela (criar cards, solicitações, lançar títulos, emitir notas) são liberadas a todos os perfis.'),
  );
}

async function usuarios(alvo, { recarregar }) {
  const [lista, { perfis }] = await Promise.all([get('/api/usuarios'), get('/api/perfis')]);
  const opcoesPerfil = perfis.map((p) => [p.chave, p.rotulo]);
  const rotuloPerfil = Object.fromEntries(opcoesPerfil);

  const novo = () => formularioModal({
    titulo: 'Novo usuário',
    campos: [
      campo({ rotulo: 'Nome', nome: 'nome', obrigatorio: true }),
      campo({ rotulo: 'E-mail', nome: 'email', tipo: 'email', obrigatorio: true }),
      campo({ rotulo: 'Perfil', nome: 'perfil', tipo: 'select', opcoes: opcoesPerfil, valor: 'operador', vazioRotulo: null }),
      campo({ rotulo: 'Senha inicial (mín. 8)', nome: 'senha', tipo: 'password', obrigatorio: true, attrs: { autocomplete: 'new-password' } }),
    ],
    rotulo: 'Criar usuário',
    enviar: async (v) => { await post('/api/usuarios', v); toast('Usuário criado.'); recarregar(); },
  });
  const editar = (u) => formularioModal({
    titulo: `Editar ${u.nome}`,
    campos: [
      campo({ rotulo: 'Nome', nome: 'nome', valor: u.nome, obrigatorio: true }),
      campo({ rotulo: 'Perfil', nome: 'perfil', tipo: 'select', opcoes: opcoesPerfil, valor: u.perfil, vazioRotulo: null }),
      campo({ rotulo: 'Ativo', nome: 'ativo', tipo: 'checkbox', valor: !!u.ativo }),
    ],
    enviar: async (v) => { await put(`/api/usuarios/${u.id}`, v); toast('Usuário atualizado.'); recarregar(); },
  });
  const redefinir = (u) => formularioModal({
    titulo: `Nova senha para ${u.nome}`,
    campos: [campo({ rotulo: 'Nova senha (mín. 8)', nome: 'senha', tipo: 'password', obrigatorio: true, largo: true, attrs: { autocomplete: 'new-password' } })],
    rotulo: 'Redefinir',
    enviar: async (v) => { await post(`/api/usuarios/${u.id}/senha`, v); toast('Senha redefinida.'); },
  });

  alvo.append(
    h('div', { class: 'filtros' }, h('button', { class: 'btn primario', onclick: novo }, 'Novo usuário')),
    h('div', { class: 'cartao' }, tabela({
      linhas: lista,
      colunas: [
        { titulo: 'Nome', valor: (u) => h('div', null, h('div', { class: 'principal-txt' }, u.nome), h('div', { class: 'fraco' }, u.email)) },
        { titulo: 'Perfil', valor: (u) => h('span', { class: 'etiqueta acento' }, rotuloPerfil[u.perfil] ?? u.perfil) },
        { titulo: 'Situação', valor: (u) => (u.ativo ? etiqueta('ativo') : h('span', { class: 'etiqueta' }, 'Inativo')) },
        { titulo: 'Última ação', valor: (u) => (u.ultima_acao ? fmt.dataHora(u.ultima_acao) : '—') },
        { titulo: '', valor: (u) => h('div', { class: 'acoes-linha' },
          h('button', { class: 'btn pequeno', onclick: () => editar(u) }, 'Editar'),
          h('button', { class: 'btn pequeno fantasma', onclick: () => redefinir(u) }, 'Senha')) },
      ],
    })),
  );
}

async function alcadas(alvo, { recarregar }) {
  const a = await get('/api/alcadas');
  const limite = campo({ rotulo: 'Limite para aprovação só do gestor (R$)', nome: 'limiteNivel1', tipo: 'moeda', valor: a.limiteNivel1, obrigatorio: true });
  const salvar = h('button', { class: 'btn primario' }, 'Salvar alçada');
  salvar.onclick = async () => {
    const valor = lerMoeda(limite.querySelector('input').value);
    if (!(valor > 0)) return toast('Informe um valor maior que zero.', 'erro');
    if (!(await confirmar(`Novas solicitações acima de ${fmt.moeda(valor)} passarão a exigir aprovação da diretoria. As já abertas não mudam.`))) return;
    if (await acao(salvar, () => put('/api/alcadas', { limiteNivel1: valor }), 'Alçada atualizada.')) recarregar();
  };
  alvo.append(h('div', { class: 'grade grade-2' },
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Regra de aprovação de compras')),
      h('div', { class: 'cartao-corpo pilha' },
        h('ul', { class: 'lista-simples', style: { margin: '0 -18px' } },
          h('li', null, h('span', null, `Até ${fmt.moeda(a.limiteNivel1)}`), h('b', null, 'Gestor')),
          h('li', null, h('span', null, `Acima de ${fmt.moeda(a.limiteNivel1)}`), h('b', null, 'Gestor → Diretoria'))),
        limite,
        h('div', { class: 'form-acoes' }, salvar),
      )),
    h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Como funciona')),
      h('div', { class: 'cartao-corpo pilha mudo' },
        h('p', null, 'O valor estimado da solicitação (quantidade × custo de cada produto) define quantos níveis de aprovação ela precisa.'),
        h('p', null, 'Segregação de funções: quem aprovou um nível não pode aprovar o seguinte, nem mesmo o administrador.'),
        h('p', null, 'Cada decisão fica registrada com usuário, data e comentário no detalhe da solicitação.'),
      )),
  ));
}

async function auditoria(alvo, { query }) {
  const [registros, usuariosLista] = await Promise.all([
    get('/api/auditoria', { usuario_id: query.usuario_id, erros: query.erros }),
    get('/api/usuarios'),
  ]);
  const navegar = (m) => {
    const q = new URLSearchParams({ aba: 'auditoria', usuario_id: query.usuario_id ?? '', erros: query.erros ?? '', ...m });
    for (const [k, v] of [...q]) if (!v) q.delete(k);
    location.hash = `#/ajustes?${q}`;
  };
  const fUsuario = campo({ rotulo: 'Usuário', nome: 'usuario_id', tipo: 'select', valor: query.usuario_id, vazioRotulo: 'Todos', opcoes: usuariosLista.map((u) => [u.id, u.nome]) });
  fUsuario.querySelector('select').addEventListener('change', (e) => navegar({ usuario_id: e.target.value }));
  const fErros = campo({ rotulo: 'Só tentativas recusadas', nome: 'erros', tipo: 'checkbox', valor: !!query.erros });
  fErros.querySelector('input').addEventListener('change', (e) => navegar({ erros: e.target.checked ? '1' : '' }));
  const recusas = registros.filter((r) => r.status >= 400).length;

  const METODO = { POST: 'Criou / executou', PUT: 'Alterou', PATCH: 'Alterou', DELETE: 'Excluiu' };
  const acaoDe = (r) => (r.rota === '/api/auth/login' ? 'Entrou no sistema' : METODO[r.metodo] ?? r.metodo);
  alvo.append(
    h('div', { class: 'grade grade-2', style: { marginBottom: '16px' } },
      kpi({ rotulo: 'Ações listadas', valor: registros.length, detalhe: 'Últimas 300 alterações' }),
      kpi({ rotulo: 'Tentativas recusadas', valor: recusas, alerta: recusas > 0, detalhe: 'Sem permissão, dados inválidos ou conflito' }),
    ),
    h('div', { class: 'filtros' }, fUsuario, h('div', { style: { alignSelf: 'end' } }, fErros)),
    h('div', { class: 'cartao' }, tabela({
      linhas: registros,
      vazioTexto: 'Nenhuma ação registrada com esses filtros.',
      colunas: [
        { titulo: 'Quando', valor: (r) => fmt.dataHora(r.em) },
        { titulo: 'Usuário', valor: (r) => r.usuario ?? '—' },
        { titulo: 'Ação', valor: acaoDe },
        { titulo: 'Onde', valor: (r) => h('code', { style: { fontSize: '12px' } }, r.rota) },
        { titulo: 'Resultado', valor: (r) => (r.status < 400
          ? h('span', { class: 'etiqueta ok' }, 'Concluída')
          : h('span', { class: 'etiqueta erro' }, r.status === 403 ? 'Sem permissão' : r.status === 401 ? 'Não autenticado' : `Recusada (${r.status})`)) },
      ],
    })),
  );
}
