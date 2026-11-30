import { post, sessao } from '../api.js';
import { h, limpar, campo, lerForm, toast } from '../ui.js';

export function render(raiz) {
  const servidorAtual = sessao.servidor;
  const erro = h('div', { class: 'aviso-caixa erro oculto', role: 'alert' });
  const servidor = campo({
    rotulo: 'Servidor', nome: 'servidor', valor: servidorAtual,
    ajuda: 'Deixe vazio para usar este mesmo endereço. No app, informe o endereço do servidor (ex.: http://192.168.0.10:3000).',
  });
  servidor.classList.toggle('oculto', !servidorAtual);

  const botao = h('button', { class: 'btn primario', type: 'submit', style: { width: '100%' } }, 'Entrar');
  const DEMO = [
    ['admin@alicerce.dev', 'Administrador', 'acesso total'],
    ['diretoria@alicerce.dev', 'Diretoria', 'aprova nível 2'],
    ['gestor@alicerce.dev', 'Gestor', 'aprova nível 1'],
    ['operador@alicerce.dev', 'Operador', 'sem aprovações'],
  ];
  const escolher = (email) => {
    form.querySelector('[name=email]').value = email;
    form.querySelector('[name=senha]').value = 'alicerce123';
    for (const b of demo.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.email === email));
  };
  const demo = h('div', { class: 'usuarios-demo', role: 'group', 'aria-label': 'Usuários de demonstração' },
    DEMO.map(([email, perfil, nota]) => h('button', { type: 'button', dataset: { email }, 'aria-pressed': String(email === 'admin@alicerce.dev'), onclick: () => escolher(email) },
      h('b', null, perfil), h('small', null, nota))));
  const form = h('form', { class: 'form', onsubmit: enviar },
    campo({ rotulo: 'E-mail', nome: 'email', tipo: 'email', valor: 'admin@alicerce.dev', obrigatorio: true, attrs: { autocomplete: 'username' } }),
    campo({ rotulo: 'Senha', nome: 'senha', tipo: 'password', valor: 'alicerce123', obrigatorio: true, attrs: { autocomplete: 'current-password' } }),
    h('div', { class: 'campo' }, h('span', null, 'Entrar como (demonstração)'), demo),
    servidor,
    erro,
    botao,
    h('button', { type: 'button', class: 'btn fantasma pequeno', onclick: () => servidor.classList.toggle('oculto') }, 'Conectar a outro servidor'),
  );

  async function enviar(e) {
    e.preventDefault();
    const d = lerForm(form);
    sessao.definirServidor(d.servidor);
    botao.disabled = true;
    erro.classList.add('oculto');
    try {
      const r = await post('/api/auth/login', { email: d.email, senha: d.senha });
      sessao.entrar(r.token, r.usuario);
      toast(`Bem-vindo(a), ${r.usuario.nome}!`);
      if (location.hash === '' || location.hash === '#/login') location.hash = '#/';
      window.dispatchEvent(new Event('alicerce:sessao'));
    } catch (err) {
      erro.textContent = err.message;
      erro.classList.remove('oculto');
    } finally {
      botao.disabled = false;
    }
  }

  limpar(raiz, h('div', { class: 'login-tela' }, h('div', { class: 'cartao login-caixa' },
    h('div', { class: 'marca' }, h('img', { src: '/icons/icone.svg', alt: '' }), h('div', null, 'Alicerce ERP', h('small', null, 'Processos · Compras · RH · Financeiro · Fiscal'))),
    form,
    h('p', { class: 'fraco', style: { marginTop: '16px' } }, 'Ambiente de demonstração com dados fictícios. Todos os usuários usam a senha alicerce123 — troque de perfil para ver as permissões e as alçadas de aprovação.'),
  )));
}
