import { post, sessao } from '../api.js';
import { h, limpar, campo, lerForm, toast } from '../ui.js';
import { ilustracao } from '../ilustracoes.js';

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
      toast(`Que bom te ver, ${r.usuario.nome.split(' ')[0]}.`);
      if (location.hash === '' || location.hash === '#/login') location.hash = '#/';
      window.dispatchEvent(new Event('alicerce:sessao'));
    } catch (err) {
      erro.textContent = err.message;
      erro.classList.remove('oculto');
    } finally {
      botao.disabled = false;
    }
  }

  limpar(raiz, h('div', { class: 'login-tela' },
    h('section', { class: 'login-arte', 'aria-label': 'Sobre o Alicerce' },
      h('div', { class: 'marca-grande' }, h('img', { src: '/icons/icone.svg', alt: '' }), 'Alicerce'),
      h('div', { class: 'pilha' },
        h('h1', null, 'A base da operação, num lugar só.'),
        h('p', null, 'Compras, pessoas, dinheiro e notas ligados por processos que o seu time desenha, do pedido ao pagamento.'),
        h('div', { class: 'modulos-login', 'aria-hidden': 'true' }, ['Processos', 'Compras', 'RH', 'Financeiro', 'Fiscal', 'Gerencial'].map((m) => h('span', null, m)))),
      ilustracao('login'),
    ),
    h('div', { class: 'login-form-lado' }, h('div', { class: 'cartao login-caixa' },
      h('h2', null, 'Entrar'),
      h('p', { class: 'mudo', style: { marginBottom: '18px' } }, 'Use um dos usuários de demonstração abaixo.'),
      form,
      h('p', { class: 'fraco', style: { marginTop: '16px' } }, 'Dados fictícios. A senha de todos os usuários é alicerce123. Troque de perfil para ver as permissões e as alçadas de aprovação mudarem.'),
    )),
  ));
}
