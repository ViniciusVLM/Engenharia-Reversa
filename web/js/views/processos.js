import { get, post, put, patch, del, sessao } from '../api.js';
import {
  h, iconeInline, limpar, fmt, icone, cabecalho, campo, lerForm, lerMoeda, modal, formularioModal, confirmar, toast, acao, vazio, etiqueta, hojeIso,
} from '../ui.js';

const TIPOS = [
  ['texto', 'Texto curto'], ['texto_longo', 'Texto longo'], ['numero', 'Número'], ['moeda', 'Valor (R$)'], ['data', 'Data'],
  ['email', 'E-mail'], ['selecao', 'Lista de opções'], ['parceiro', 'Fornecedor / cliente'], ['produto', 'Produto'], ['departamento', 'Departamento'],
  ['centro_custo', 'Centro de custo'], ['projeto', 'Projeto'], ['conta_contabil', 'Conta contábil'],
];
const ROTULO_TIPO = Object.fromEntries(TIPOS);
const TIPOS_REF = ['produto', 'parceiro', 'departamento', 'centro_custo', 'projeto', 'conta_contabil'];
const OPERADORES = [
  ['igual', 'é igual a'], ['diferente', 'é diferente de'], ['preenchido', 'está preenchido'],
  ['vazio', 'está vazio'], ['maior', 'é maior que'], ['menor', 'é menor que'],
];
const SEM_VALOR = ['preenchido', 'vazio'];
const podeConfigurar = () => sessao.pode('configurar_processos');

async function carregarReferencias() {
  const [produtos, parceiros, departamentos, centros, projetos, contas] = await Promise.all([
    get('/api/produtos'), get('/api/parceiros'), get('/api/departamentos'),
    get('/api/centros-custo', { todos: 1 }), get('/api/projetos', { todos: 1 }), get('/api/contas-contabeis'),
  ]);
  const cod = (x) => `${x.codigo} · ${x.nome}`;
  return {
    opcoes: {
      produto: produtos.map((p) => [p.id, `${p.codigo} · ${p.descricao}`]),
      parceiro: parceiros.map((p) => [p.id, p.nome]),
      departamento: departamentos.map((d) => [d.id, d.nome]),
      centro_custo: centros.map((c) => [c.id, cod(c)]),
      projeto: projetos.map((p) => [p.id, cod(p)]),
      conta_contabil: contas.map((c) => [c.id, cod(c)]),
    },
  };
}

/** Mesma regra do servidor (server/modulos/processos.js → avaliarCondicao). */
function avaliarCondicao(condicao, dados) {
  if (!condicao?.campo) return true;
  const atual = dados?.[condicao.campo];
  const vazio = atual === null || atual === undefined || atual === '';
  const comparar = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
  switch (condicao.operador ?? 'igual') {
    case 'preenchido': return !vazio;
    case 'vazio': return vazio;
    case 'diferente': return !comparar(atual, condicao.valor);
    case 'maior': return !vazio && Number(atual) > Number(condicao.valor);
    case 'menor': return !vazio && Number(atual) < Number(condicao.valor);
    default: return comparar(atual, condicao.valor);
  }
}

function textoCondicao(condicao, campos) {
  if (!condicao?.campo) return null;
  const rotulo = campos.find((c) => c.chave === condicao.campo)?.rotulo ?? condicao.campo;
  const op = OPERADORES.find(([k]) => k === (condicao.operador ?? 'igual'))?.[1] ?? '=';
  return SEM_VALOR.includes(condicao.operador) ? `${rotulo} ${op}` : `${rotulo} ${op} "${condicao.valor}"`;
}

function valorLegivel(c, valor, refs) {
  if (valor == null || valor === '') return '—';
  switch (c.tipo) {
    case 'moeda': return fmt.moeda(valor);
    case 'data': return fmt.data(valor);
    case 'numero': return fmt.numero(valor);
    default:
      if (TIPOS_REF.includes(c.tipo)) return refs.opcoes[c.tipo].find(([id]) => String(id) === String(valor))?.[1] ?? `#${valor}`;
      return String(valor);
  }
}

function campoDoPipe(c, valor, refs) {
  const base = { rotulo: c.rotulo, nome: `dado:${c.chave}`, valor, obrigatorio: !!c.obrigatorio };
  let el;
  switch (c.tipo) {
    case 'texto_longo': el = campo({ ...base, tipo: 'textarea', largo: true }); break;
    case 'numero': el = campo({ ...base, tipo: 'number' }); break;
    case 'moeda': el = campo({ ...base, tipo: 'moeda' }); break;
    case 'data': el = campo({ ...base, tipo: 'date' }); break;
    case 'email': el = campo({ ...base, tipo: 'email' }); break;
    case 'selecao': el = campo({ ...base, tipo: 'select', opcoes: c.opcoes.map((o) => [o, o]) }); break;
    default:
      el = TIPOS_REF.includes(c.tipo) ? campo({ ...base, tipo: 'select', opcoes: refs.opcoes[c.tipo] }) : campo(base);
  }
  el.dataset.chave = c.chave;
  return el;
}

/** Valores atuais do formulário (moeda em centavos), sobrepostos aos já gravados no card. */
function valoresAtuais(form, base = {}) {
  const valores = { ...base };
  for (const el of form.querySelectorAll('[name^="dado:"]')) {
    const chave = el.name.slice(5);
    const bruto = el.value.trim();
    if (!bruto) { delete valores[chave]; continue; }
    if (el.dataset.moeda) {
      const c = lerMoeda(bruto);
      if (!Number.isNaN(c)) valores[chave] = c;
    } else if (el.type === 'number') valores[chave] = Number(bruto);
    else valores[chave] = bruto;
  }
  return valores;
}

/** Mostra/oculta campos condicionais conforme os valores do formulário (na ordem dos campos, como o servidor). */
function aplicarCondicoes(form, campos, base = {}) {
  const valores = valoresAtuais(form, base);
  for (const c of campos) {
    const visivel = avaliarCondicao(c.condicao, valores);
    if (!visivel) delete valores[c.chave];
    form.querySelector(`[data-chave="${CSS.escape(c.chave)}"]`)?.classList.toggle('oculto', !visivel);
  }
}

/** Lê o formulário enviando só os campos visíveis. */
function payloadDoForm(form) {
  const bruto = lerForm(form);
  const dados = {};
  const resto = {};
  for (const [k, valor] of Object.entries(bruto)) {
    if (!k.startsWith('dado:')) { resto[k] = valor; continue; }
    const chave = k.slice(5);
    if (form.querySelector(`[data-chave="${CSS.escape(chave)}"]`)?.classList.contains('oculto')) continue;
    dados[chave] = valor;
  }
  return { ...resto, dados };
}

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function tamanhoLegivel(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

const MIME_ANEXO = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const MAX_ANEXO = 5 * 1024 * 1024;

function lerBase64(arquivo) {
  return new Promise((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(',')[1] ?? '');
    leitor.onerror = () => erro(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

async function baixarAnexo(a) {
  const resp = await fetch(`${sessao.servidor}/api/anexos/${a.id}`, { headers: { Authorization: `Bearer ${sessao.token}` } });
  if (!resp.ok) throw new Error(resp.status === 404 ? 'Anexo não encontrado.' : `Erro ${resp.status} ao baixar o anexo.`);
  const url = URL.createObjectURL(await resp.blob());
  const link = h('a', { href: url, download: a.nome, style: { display: 'none' } });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const ROTAS_VINCULO = {
  solicitacao: (id) => `#/compras/solicitacoes/${id}`,
  colaborador: (id) => `#/rh/colaboradores/${id}`,
  titulo: () => '#/financeiro?aba=pagar',
};

/** Grupos de formulário: inicial + um por fase que tenha campos. */
function gruposDeCampos(pipe) {
  const grupos = [{ fase: null, titulo: 'Formulário inicial', campos: pipe.campos.filter((c) => c.fase_id === null) }];
  for (const f of pipe.fases) {
    const campos = pipe.campos.filter((c) => c.fase_id === f.id);
    if (campos.length) grupos.push({ fase: f, titulo: f.nome, campos });
  }
  return grupos;
}

function imprimirCard(c, pipe, refs) {
  const janela = window.open('', '_blank');
  if (!janela) { toast('Permita pop-ups para imprimir o card.', 'erro'); return; }
  const linha = (r, v) => `<tr><th>${escapar(r)}</th><td>${escapar(v)}</td></tr>`;
  const grupos = gruposDeCampos(pipe).map((g) => {
    const preenchidos = g.campos.filter((x) => c.dados[x.chave] != null && c.dados[x.chave] !== '');
    if (!preenchidos.length) return '';
    return `<h2>${escapar(g.fase ? `Fase: ${g.titulo}` : g.titulo)}</h2><table>${preenchidos.map((x) => linha(x.rotulo, valorLegivel(x, c.dados[x.chave], refs))).join('')}</table>`;
  }).join('');
  const checklist = c.checklist.length
    ? `<h2>Checklist</h2><ul class="check">${c.checklist.map((i) => `<li>${i.feito ? '☑' : '☐'} ${escapar(i.texto)}</li>`).join('')}</ul>` : '';
  const anexos = c.anexos.length
    ? `<h2>Anexos</h2><ul>${c.anexos.map((a) => `<li>${escapar(a.nome)} (${escapar(tamanhoLegivel(a.tamanho))}), ${escapar(a.usuario ?? '')}, ${escapar(fmt.dataHora(a.em))}</li>`).join('')}</ul>` : '';
  const historico = `<h2>Histórico</h2><ul>${c.eventos.map((e) => `<li><b>${escapar(fmt.dataHora(e.em))}</b> · ${escapar(e.texto)}${e.usuario ? ` <i>(${escapar(e.usuario)})</i>` : ''}</li>`).join('')}</ul>`;
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(c.titulo)}</title>
<style>
  body { font: 13px/1.5 system-ui, sans-serif; color: #111; margin: 32px; }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 14px; margin: 20px 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
  table { border-collapse: collapse; width: 100%; } th, td { text-align: left; vertical-align: top; padding: 4px 8px; border-bottom: 1px solid #eee; }
  th { width: 35%; color: #555; font-weight: 600; } ul { padding-left: 18px; margin: 0; } ul.check { list-style: none; padding: 0; }
  .meta { color: #555; } @media print { body { margin: 12mm; } }
</style></head><body>
<h1>${escapar(c.titulo)}</h1>
<p class="meta">${escapar(pipe.nome)} · card #${c.id} · impresso em ${escapar(new Date().toLocaleString('pt-BR'))}</p>
<table>${linha('Fase atual', c.fase.nome)}${linha('Responsável', c.responsavel ?? '—')}${linha('Prazo', fmt.data(c.vencimento))}${linha('Criado em', fmt.dataHora(c.criado_em))}${c.vinculos.length ? linha('Registros gerados', c.vinculos.map((v) => v.rotulo).join(', ')) : ''}</table>
${grupos}${checklist}${anexos}${historico}
</body></html>`);
  janela.document.close();
  janela.focus();
  setTimeout(() => janela.print(), 300);
}

// ------------------------------------------------------------------ lista de pipes

export async function lista(alvo) {
  const pipes = await get('/api/pipes');

  const novo = () => formularioModal({
    titulo: 'Novo processo',
    campos: [
      campo({ rotulo: 'Nome', nome: 'nome', obrigatorio: true, largo: true }),
      campo({ rotulo: 'Descrição', nome: 'descricao', tipo: 'textarea', largo: true }),
      campo({ rotulo: 'Fases (separadas por vírgula)', nome: 'fases', valor: 'Caixa de entrada, Em andamento, Concluído', largo: true, ajuda: 'A última fase marca o card como concluído. Dá para mudar depois.' }),
      campo({ rotulo: 'Cor', nome: 'cor', tipo: 'color', valor: '#f15060' }),
    ],
    rotulo: 'Criar processo',
    enviar: async (v) => {
      const pipe = await post('/api/pipes', { ...v, fases: (v.fases ?? '').split(',').map((s) => s.trim()).filter(Boolean) });
      location.hash = `#/processos/${pipe.id}/configurar`;
    },
  });
  const botaoNovo = podeConfigurar() ? h('button', { class: 'btn primario', onclick: novo }, icone('novo'), 'Novo processo') : null;

  alvo.append(
    cabecalho('Processos', {
      sub: 'Fluxos em kanban, com campos próprios e automações que conversam com Compras, RH e Financeiro.',
      acoes: botaoNovo ? [botaoNovo] : null,
    }),
    pipes.length
      ? h('div', { class: 'grade grade-3' }, pipes.map((p) => h('a', { class: 'cartao pipe-cartao', href: `#/processos/${p.id}`, style: { '--pipe': p.cor } },
          h('h2', null, p.nome),
          h('p', { class: 'mudo' }, p.descricao ?? ''),
          h('div', { class: 'numeros' },
            h('div', null, h('b', null, p.abertos), 'em aberto'),
            h('div', null, h('b', null, p.concluidos), 'concluídos'),
            h('div', null, h('b', { class: p.atrasados ? 'erro-txt' : '' }, p.atrasados), 'atrasados'),
            h('div', null, h('b', null, p.automacoes), 'automações'),
          ))))
      : h('div', { class: 'cartao' }, vazio('Nenhum processo ainda', 'Crie o primeiro fluxo para organizar o trabalho do time.',
          botaoNovo ? h('button', { class: 'btn primario', onclick: novo }, 'Novo processo') : null)),
  );
}

// ------------------------------------------------------------------ quadro kanban

export async function quadro(alvo, { params, query }) {
  const id = Number(params[0]);
  let busca = query.busca ?? '';
  const [pipeInicial, refs] = await Promise.all([get(`/api/pipes/${id}`, { busca }), carregarReferencias()]);
  let pipe = pipeInicial;
  const area = h('div');

  async function atualizar() {
    pipe = await get(`/api/pipes/${id}`, { busca });
    desenhar();
  }

  function cartaoCard(c) {
    const atrasado = c.vencimento && !c.concluido_em && c.vencimento < hojeIso();
    const destaque = pipe.campos.find((x) => x.tipo === 'moeda' && c.dados[x.chave] != null)
      ?? pipe.campos.find((x) => ['selecao', 'departamento', 'produto', 'centro_custo'].includes(x.tipo) && c.dados[x.chave] != null);
    const el = h('button', { class: 'card-k', type: 'button', draggable: 'true', onclick: () => abrirCard(c.id) },
      h('div', { class: 'faixa', style: { background: pipe.cor } }),
      h('div', { class: 'titulo' }, c.titulo),
      destaque ? h('div', { class: 'fraco' }, `${destaque.rotulo}: ${valorLegivel(destaque, c.dados[destaque.chave], refs)}`) : null,
      h('div', { class: 'meta' },
        c.responsavel ? h('span', null, c.responsavel) : null,
        c.vencimento ? h('span', { class: atrasado ? 'atrasado' : '' }, `${atrasado ? 'Atrasado · ' : 'Prazo '}${fmt.data(c.vencimento)}`) : null,
        c.checklist_total ? h('span', { title: 'Checklist', 'aria-label': `Checklist ${c.checklist_feitos} de ${c.checklist_total}` }, iconeInline('check'), `${c.checklist_feitos}/${c.checklist_total}`) : null,
        c.anexos ? h('span', { title: 'Anexos', 'aria-label': `${c.anexos} anexo(s)` }, iconeInline('anexo'), `${c.anexos}`) : null,
        c.vinculos.length ? h('span', { title: 'Registros gerados por automação' }, iconeInline('raio'), c.vinculos.map((v) => v.rotulo).join(', ')) : null,
      ),
    );
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(c.id)); el.classList.add('arrastando'); });
    el.addEventListener('dragend', () => el.classList.remove('arrastando'));
    return el;
  }

  function desenhar() {
    const colunas = pipe.fases.map((f) => {
      const col = h('section', { class: `coluna ${f.cancelamento ? 'cancelamento' : ''}`, 'aria-label': f.nome },
        h('div', { class: 'coluna-topo' },
          h('h3', null, f.nome, h('span', { class: 'qtd' }, f.cards.length)),
          h('div', null,
            f.automacoes ? h('span', { class: 'raio', title: 'Esta fase dispara automações' }, iconeInline('raio'), 'automação') : null,
            f.cancelamento ? h('span', { class: 'fraco' }, ' cancelamento') : f.concluida ? h('span', { class: 'fraco' }, ' final') : null),
        ),
        h('div', { class: 'coluna-cards' }, f.cards.length ? f.cards.map(cartaoCard) : h('p', { class: 'fraco', style: { padding: '8px 2px' } }, 'Sem cards')),
      );
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('alvo'); });
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('alvo'); });
      col.addEventListener('drop', async (e) => {
        e.preventDefault();
        col.classList.remove('alvo');
        const cardId = Number(e.dataTransfer.getData('text/plain'));
        const card = pipe.fases.flatMap((x) => x.cards).find((c) => c.id === cardId);
        if (!card || card.fase_id === f.id) return;
        await mover(cardId, f.id);
      });
      return col;
    });
    limpar(area, h('div', { class: 'kanban' }, colunas));
  }

  async function mover(cardId, faseId) {
    const antes = pipe.fases.flatMap((x) => x.cards).find((c) => c.id === cardId)?.vinculos.length ?? 0;
    const r = await acao(null, () => post(`/api/cards/${cardId}/mover`, { fase_id: faseId }));
    if (r) {
      const novos = r.vinculos.length - antes;
      const fase = pipe.fases.find((f) => f.id === r.fase_id);
      const pulou = fase && r.fase_id !== faseId ? ` Automação levou o card para "${fase.nome}".` : '';
      toast(novos > 0 ? `Card movido. Automação executou: ${r.vinculos.slice(-novos).map((v) => v.rotulo).join(', ')}.${pulou}` : `Card movido.${pulou}`);
    }
    await atualizar();
    return r;
  }

  function novoCard() {
    const iniciais = pipe.campos.filter((c) => c.fase_id === null);
    const form = h('form', { class: 'form-grade', onsubmit: (e) => e.preventDefault() },
      campo({ rotulo: 'Título', nome: 'titulo', obrigatorio: true, largo: true }),
      campo({ rotulo: 'Responsável', nome: 'responsavel' }),
      campo({ rotulo: 'Prazo', nome: 'vencimento', tipo: 'date' }),
      iniciais.map((c) => campoDoPipe(c, null, refs)),
    );
    const reavaliar = () => aplicarCondicoes(form, iniciais);
    form.addEventListener('input', reavaliar);
    form.addEventListener('change', reavaliar);
    reavaliar();
    modal({
      titulo: `Novo card · ${pipe.nome}`, corpo: form, largo: true,
      acoes: [{ rotulo: 'Cancelar' }, {
        rotulo: 'Criar card', classe: 'primario',
        executar: async () => { await post(`/api/pipes/${id}/cards`, payloadDoForm(form)); toast('Card criado.'); await atualizar(); },
      }],
    });
  }

  async function abrirCard(cardId) {
    const corpo = h('div', { class: 'pilha' });
    const titulo = h('h2');
    const janela = modal({ titulo, corpo, gaveta: true, largo: true });
    const caixaChecklist = h('div', { class: 'pilha' });
    const caixaAnexos = h('div', { class: 'pilha' });
    const caixaHistorico = h('ul', { class: 'linha-tempo' });
    let cardAtual = null;

    const desenharHistorico = (eventos) => limpar(caixaHistorico, eventos.map((e) => h('li', { class: e.tipo },
      h('span', { class: 'ponto' }),
      h('div', null, h('div', null, e.texto), h('div', { class: 'fraco' }, `${e.usuario ?? ''} · ${fmt.dataHora(e.em)}`)))));

    async function recarregarLaterais() {
      cardAtual = await get(`/api/cards/${cardId}`);
      desenharChecklist(cardAtual.checklist);
      desenharAnexos(cardAtual.anexos);
      desenharHistorico(cardAtual.eventos);
      atualizar();
    }

    function desenharChecklist(lista) {
      const feitos = lista.filter((i) => i.feito).length;
      const entrada = h('input', { class: 'entrada', placeholder: 'Novo item do checklist', 'aria-label': 'Novo item do checklist', maxlength: '200' });
      const adicionar = h('button', { class: 'btn pequeno', type: 'button' }, icone('novo'), 'Adicionar');
      const enviar = async () => {
        if (!entrada.value.trim()) return;
        const r = await acao(adicionar, () => post(`/api/cards/${cardId}/checklist`, { texto: entrada.value }));
        if (r) { cardAtual = r; desenharChecklist(r.checklist); desenharHistorico(r.eventos); atualizar(); }
      };
      adicionar.onclick = enviar;
      entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); enviar(); } });
      limpar(caixaChecklist,
        h('div', { class: 'secao-titulo' }, h('h3', null, 'Checklist'), lista.length ? h('span', { class: 'fraco' }, `${feitos}/${lista.length} concluídos`) : null),
        lista.length ? h('div', { class: 'barra-progresso', role: 'progressbar', 'aria-label': 'Progresso do checklist', 'aria-valuemin': '0', 'aria-valuemax': String(lista.length), 'aria-valuenow': String(feitos) },
          h('span', { style: { width: `${(feitos / lista.length) * 100}%` } })) : null,
        lista.length ? h('ul', { class: 'checklist' }, lista.map((i) => {
          const marcador = h('input', { type: 'checkbox', checked: !!i.feito });
          marcador.addEventListener('change', async () => {
            const r = await acao(null, () => patch(`/api/checklist/${i.id}`, { feito: marcador.checked }));
            if (r) { cardAtual = r; desenharChecklist(r.checklist); desenharHistorico(r.eventos); atualizar(); } else marcador.checked = !marcador.checked;
          });
          return h('li', { class: i.feito ? 'feito' : '' },
            h('label', { class: 'checkbox' }, marcador, i.texto),
            h('button', { class: 'btn fantasma pequeno', type: 'button', 'aria-label': `Remover item "${i.texto}"`, onclick: async () => {
              const r = await acao(null, () => del(`/api/checklist/${i.id}`));
              if (r) { cardAtual = r; desenharChecklist(r.checklist); atualizar(); }
            } }, icone('lixo')));
        })) : h('p', { class: 'fraco' }, 'Nenhum item. Use o checklist para tarefas que precisam ser feitas nesta etapa.'),
        h('div', { class: 'linha-add' }, entrada, adicionar),
      );
    }

    function desenharAnexos(lista) {
      const seletor = h('input', { type: 'file', class: 'sr', accept: '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx', 'aria-label': 'Escolher arquivo para anexar' });
      const botao = h('button', { class: 'btn pequeno', type: 'button', onclick: () => seletor.click() }, icone('anexo'), 'Anexar arquivo');
      seletor.addEventListener('change', async () => {
        const arquivo = seletor.files?.[0];
        if (!arquivo) return;
        const ext = arquivo.name.split('.').pop()?.toLowerCase() ?? '';
        const tipo = MIME_ANEXO[ext];
        if (!tipo) { toast('Tipo de arquivo não permitido. Envie PDF, imagem, Word, Excel, TXT ou CSV.', 'erro'); return; }
        if (arquivo.size > MAX_ANEXO) { toast('O arquivo passa de 5 MB.', 'erro'); return; }
        const r = await acao(botao, async () => post(`/api/cards/${cardId}/anexos`, { nome: arquivo.name, tipo, conteudo: await lerBase64(arquivo) }), 'Arquivo anexado.');
        if (r) { cardAtual = r; desenharAnexos(r.anexos); desenharHistorico(r.eventos); atualizar(); }
      });
      limpar(caixaAnexos,
        h('div', { class: 'secao-titulo' }, h('h3', null, 'Anexos'), h('span', { class: 'fraco' }, 'PDF, imagem, Word, Excel, TXT ou CSV · até 5 MB')),
        lista.length ? h('ul', { class: 'anexos' }, lista.map((a) => {
          const baixar = h('button', { class: 'btn pequeno', type: 'button' }, 'Baixar');
          baixar.onclick = () => acao(baixar, () => baixarAnexo(a));
          return h('li', null,
            iconeInline('anexo'),
            h('span', { class: 'nome' }, a.nome),
            h('span', { class: 'fraco' }, `${tamanhoLegivel(a.tamanho)} · ${a.usuario ?? ''} · ${fmt.dataHora(a.em)}`),
            baixar,
            h('button', { class: 'btn fantasma pequeno', type: 'button', 'aria-label': `Remover anexo ${a.nome}`, onclick: async () => {
              if (!(await confirmar(`Remover o anexo "${a.nome}"?`, { perigo: true, rotulo: 'Remover' }))) return;
              const r = await acao(null, () => del(`/api/anexos/${a.id}`), 'Anexo removido.');
              if (r) { cardAtual = r; desenharAnexos(r.anexos); desenharHistorico(r.eventos); atualizar(); }
            } }, icone('lixo')));
        })) : h('p', { class: 'fraco' }, 'Nenhum anexo.'),
        h('div', null, botao, seletor),
      );
    }

    async function desenharCard() {
      const c = await get(`/api/cards/${cardId}`);
      cardAtual = c;
      titulo.textContent = c.titulo;
      const faseAtual = pipe.fases.find((f) => f.id === c.fase_id) ?? c.fase;
      const destinos = (c.fase.destinos?.length ? c.fase.destinos : pipe.fases.filter((f) => f.id !== c.fase_id).map((f) => f.id))
        .map((fid) => pipe.fases.find((f) => f.id === fid)).filter(Boolean);
      let sujo = false;

      // Formulário: campos gerais + inicial + fases até a atual
      const grupos = gruposDeCampos(pipe).filter((g) => !g.fase || g.fase.ordem <= faseAtual.ordem);
      const todosVisiveis = grupos.flatMap((g) => g.campos);
      const form = h('form', { class: 'pilha', onsubmit: (e) => e.preventDefault() },
        h('div', { class: 'form-grade' },
          campo({ rotulo: 'Título', nome: 'titulo', valor: c.titulo, obrigatorio: true, largo: true }),
          campo({ rotulo: 'Responsável', nome: 'responsavel', valor: c.responsavel }),
          campo({ rotulo: 'Prazo', nome: 'vencimento', tipo: 'date', valor: c.vencimento }),
        ),
        grupos.filter((g) => g.campos.length).map((g) => {
          const atual = g.fase && g.fase.id === c.fase_id;
          return h('section', { class: `secao-form ${atual ? 'atual' : ''}`, 'aria-label': g.titulo },
            h('div', { class: 'secao-titulo' },
              h('h3', null, g.fase ? `Fase: ${g.titulo}` : g.titulo),
              atual ? h('span', { class: 'etiqueta acento' }, 'Preencha para avançar') : null),
            h('div', { class: 'form-grade' }, g.campos.map((x) => campoDoPipe(x, c.dados[x.chave], refs))));
        }),
      );
      const reavaliar = () => { sujo = true; aplicarCondicoes(form, todosVisiveis, c.dados); };
      form.addEventListener('input', reavaliar);
      form.addEventListener('change', reavaliar);
      aplicarCondicoes(form, todosVisiveis, c.dados);

      const salvar = h('button', { class: 'btn primario', type: 'button' }, 'Salvar alterações');
      salvar.addEventListener('click', async () => {
        const ok = await acao(salvar, () => put(`/api/cards/${cardId}`, payloadDoForm(form)), 'Card salvo.');
        if (ok) { await atualizar(); await desenharCard(); }
      });

      async function irPara(fase, botao) {
        if (sujo) {
          const salvo = await acao(botao, () => put(`/api/cards/${cardId}`, payloadDoForm(form)));
          if (!salvo) return;
          sujo = false;
        }
        await mover(cardId, fase.id);
        await desenharCard();
      }
      const primario = destinos.find((f) => !f.cancelamento);
      const painelMover = h('div', { class: 'painel-mover', role: 'group', 'aria-label': 'Mover card para' },
        destinos.length ? destinos.map((f) => {
          const b = h('button', { type: 'button', class: `btn ${f.cancelamento ? 'perigo' : f === primario ? 'primario' : ''}` }, f.nome, icone('seta'));
          b.addEventListener('click', () => irPara(f, b));
          return b;
        }) : h('span', { class: 'fraco' }, 'Nenhuma fase de destino disponível.'));

      // Resumo (campos preenchidos e visíveis)
      const preenchidos = pipe.campos.filter((x) => c.dados[x.chave] != null && c.dados[x.chave] !== '' && avaliarCondicao(x.condicao, c.dados));
      const resumo = h('details', { class: 'cartao', open: true },
        h('summary', { class: 'cartao-corpo', style: { cursor: 'pointer', fontWeight: '600' } }, 'Resumo do card'),
        h('div', { class: 'cartao-corpo', style: { paddingTop: '0' } },
          h('dl', { class: 'resumo' },
            h('dt', null, 'Fase atual'), h('dd', null, faseAtual.nome),
            h('dt', null, 'Responsável'), h('dd', null, c.responsavel ?? '—'),
            h('dt', null, 'Prazo'), h('dd', { class: c.vencimento && !c.concluido_em && c.vencimento < hojeIso() ? 'erro-txt' : '' }, fmt.data(c.vencimento)),
            preenchidos.map((x) => [h('dt', null, x.rotulo), h('dd', null, valorLegivel(x, c.dados[x.chave], refs))]),
          )));

      const comentario = h('textarea', { class: 'entrada', placeholder: 'Escreva um comentário...', 'aria-label': 'Comentário', style: { minHeight: '60px' } });
      const comentar = h('button', { class: 'btn pequeno', type: 'button' }, 'Comentar');
      comentar.addEventListener('click', async () => {
        if (!comentario.value.trim()) return;
        const ok = await acao(comentar, () => post(`/api/cards/${cardId}/comentarios`, { texto: comentario.value }));
        if (ok) { comentario.value = ''; await recarregarLaterais(); }
      });

      desenharChecklist(c.checklist);
      desenharAnexos(c.anexos);
      desenharHistorico(c.eventos);

      limpar(corpo,
        h('div', { class: 'gaveta-topo-acoes' },
          h('div', null, h('span', { class: 'fraco' }, 'Fase atual: '), etiqueta(faseAtual.cancelamento ? 'cancelado' : faseAtual.concluida ? 'pago' : 'aberto', faseAtual.nome)),
          h('button', { class: 'btn pequeno', type: 'button', onclick: () => imprimirCard(cardAtual ?? c, pipe, refs) }, icone('imprimir'), 'Imprimir / PDF')),
        h('div', { class: 'pilha', style: { gap: '8px' } }, h('h3', null, 'Mover card para'), painelMover),
        c.vinculos.length
          ? h('div', { class: 'aviso-caixa' }, h('div', { class: 'fraco', style: { marginBottom: '6px' } }, 'Registros criados pelas automações'),
              h('div', { class: 'chips' }, c.vinculos.map((v) => h('a', { class: 'chip', href: ROTAS_VINCULO[v.tipo]?.(v.id) ?? '#', onclick: () => janela.fechar() }, iconeInline('raio'), v.rotulo))))
          : null,
        resumo,
        form,
        h('div', { class: 'form-acoes' },
          h('button', { class: 'btn perigo', type: 'button', onclick: async () => {
            if (!(await confirmar('Excluir este card, os anexos e todo o histórico?', { perigo: true, rotulo: 'Excluir' }))) return;
            if (await acao(null, () => del(`/api/cards/${cardId}`), 'Card excluído.')) { janela.fechar(); await atualizar(); }
          } }, 'Excluir'),
          salvar,
        ),
        caixaChecklist,
        caixaAnexos,
        h('h3', null, 'Histórico'),
        h('div', { class: 'pilha' }, comentario, h('div', { class: 'form-acoes' }, comentar)),
        caixaHistorico,
      );
    }
    await desenharCard().catch((e) => { toast(e.message, 'erro'); janela.fechar(); });
  }

  const campoBusca = h('input', { class: 'entrada busca', type: 'search', placeholder: 'Buscar cards por título ou responsável', value: busca, 'aria-label': 'Buscar cards' });
  let espera;
  campoBusca.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(() => { busca = campoBusca.value.trim(); atualizar(); }, 250);
  });

  alvo.append(
    cabecalho(pipe.nome, {
      trilha: [{ rotulo: 'Processos', href: '#/processos' }],
      sub: pipe.descricao,
      acoes: [
        podeConfigurar() ? h('a', { class: 'btn', href: `#/processos/${id}/configurar` }, icone('config'), 'Configurar') : null,
        h('button', { class: 'btn primario', onclick: novoCard }, icone('novo'), 'Novo card'),
      ],
    }),
    h('div', { class: 'filtros' }, campoBusca,
      h('span', { class: 'fraco' }, 'Arraste os cards entre as fases, ou abra o card para mudar de fase.')),
    area,
  );
  desenhar();
  if (query.card) abrirCard(Number(query.card));
}

// ------------------------------------------------------------------ configuração do pipe

/** Editor de condição (campo + operador + valor). Devolve { el, valor() }. */
function editorCondicao({ campos, atual, rotulo }) {
  const idLista = `opcoes-cond-${Math.random().toString(36).slice(2)}`;
  const selCampo = campo({ rotulo, nome: 'cond_campo', tipo: 'select', valor: atual?.campo, vazioRotulo: 'Sempre (sem condição)', opcoes: campos.map((c) => [c.chave, c.rotulo]) });
  const selOperador = campo({ rotulo: 'Operador', nome: 'cond_operador', tipo: 'select', valor: atual?.operador ?? 'igual', vazioRotulo: null, opcoes: OPERADORES });
  const entValor = campo({ rotulo: 'Valor', nome: 'cond_valor', valor: atual?.valor ?? '', attrs: { list: idLista } });
  const lista = h('datalist', { id: idLista });
  const sincronizar = () => {
    const escolhido = campos.find((c) => c.chave === selCampo.querySelector('select').value);
    const op = selOperador.querySelector('select').value;
    selOperador.classList.toggle('oculto', !escolhido);
    entValor.classList.toggle('oculto', !escolhido || SEM_VALOR.includes(op));
    limpar(lista, (escolhido?.opcoes ?? []).map((o) => h('option', { value: o })));
  };
  selCampo.querySelector('select').addEventListener('change', sincronizar);
  selOperador.querySelector('select').addEventListener('change', sincronizar);
  sincronizar();
  return {
    el: [selCampo, selOperador, entValor, lista],
    valor() {
      const chave = selCampo.querySelector('select').value;
      if (!chave) return null;
      const operador = selOperador.querySelector('select').value;
      const valor = entValor.querySelector('input').value.trim();
      if (!SEM_VALOR.includes(operador) && !valor) throw new Error('Informe o valor da condição.');
      return { campo: chave, operador, valor: SEM_VALOR.includes(operador) ? null : valor };
    },
  };
}

export async function configurar(alvo, { params }) {
  const id = Number(params[0]);
  if (!podeConfigurar()) {
    alvo.append(
      cabecalho('Configurar processo', { trilha: [{ rotulo: 'Processos', href: '#/processos' }] }),
      h('div', { class: 'cartao' }, vazio('Sem permissão', 'Seu perfil não permite criar ou configurar processos.', h('a', { class: 'btn', href: `#/processos/${id}` }, 'Ver quadro'))),
    );
    return;
  }
  const [pipeInicial, acoes] = await Promise.all([get(`/api/pipes/${id}`), get('/api/automacoes/acoes')]);
  let pipe = pipeInicial;
  const conteudo = h('div', { class: 'pilha' });

  const executar = async (botao, fn, msg) => {
    const r = await acao(botao, fn, msg);
    if (r && r.id === id) { pipe = r; desenhar(); }
    return r;
  };

  function secaoDados() {
    const form = h('form', { class: 'form-grade', onsubmit: (e) => e.preventDefault() },
      campo({ rotulo: 'Nome', nome: 'nome', valor: pipe.nome, obrigatorio: true }),
      campo({ rotulo: 'Cor', nome: 'cor', tipo: 'color', valor: pipe.cor }),
      campo({ rotulo: 'Descrição', nome: 'descricao', tipo: 'textarea', valor: pipe.descricao, largo: true }),
    );
    const salvar = h('button', { class: 'btn primario', type: 'button' }, 'Salvar');
    salvar.onclick = () => executar(salvar, () => put(`/api/pipes/${id}`, lerForm(form)), 'Processo atualizado.');
    const excluir = h('button', { class: 'btn perigo', type: 'button' }, 'Excluir processo');
    excluir.onclick = async () => {
      if (!(await confirmar(`Excluir "${pipe.nome}" com todos os cards e automações? Os registros já criados nos módulos continuam existindo.`, { perigo: true, rotulo: 'Excluir' }))) return;
      if (await acao(excluir, () => del(`/api/pipes/${id}`), 'Processo excluído.')) location.hash = '#/processos';
    };
    return h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Dados do processo')),
      h('div', { class: 'cartao-corpo pilha' }, form, h('div', { class: 'form-acoes' }, excluir, salvar)));
  }

  function editarDestinos(f) {
    const outras = pipe.fases.filter((x) => x.id !== f.id);
    const form = h('form', { class: 'pilha', onsubmit: (e) => e.preventDefault() },
      h('p', { class: 'mudo' }, 'Marque para quais fases o card pode ir a partir desta. Sem nenhuma marcada, o card pode ir para qualquer fase. Automações de "mover" não seguem esta regra.'),
      outras.map((o) => h('label', { class: 'checkbox' },
        h('input', { type: 'checkbox', name: 'destino', value: String(o.id), checked: f.destinos.includes(o.id) }),
        o.nome, o.cancelamento ? h('span', { class: 'fraco' }, ' (cancelamento)') : null)));
    modal({
      titulo: `Destinos a partir de "${f.nome}"`, corpo: form,
      acoes: [{ rotulo: 'Cancelar' }, {
        rotulo: 'Salvar', classe: 'primario',
        executar: async () => {
          const ids = [...form.querySelectorAll('input[name=destino]:checked')].map((i) => Number(i.value));
          pipe = await put(`/api/fases/${f.id}`, { destinos: ids });
          desenhar();
          toast('Destinos atualizados.');
        },
      }],
    });
  }

  function secaoFases() {
    const itens = pipe.fases.map((f, i) => {
      const nome = h('input', { class: 'entrada cresce', value: f.nome, 'aria-label': `Nome da fase ${i + 1}` });
      const final = h('input', { type: 'checkbox', checked: !!f.concluida });
      const cancel = h('input', { type: 'checkbox', checked: !!f.cancelamento });
      const salvar = () => executar(null, () => put(`/api/fases/${f.id}`, { nome: nome.value, concluida: final.checked, cancelamento: cancel.checked }), 'Fase atualizada.');
      nome.addEventListener('change', salvar);
      final.addEventListener('change', salvar);
      cancel.addEventListener('change', salvar);
      const trocar = (j) => {
        const ids = pipe.fases.map((x) => x.id);
        [ids[i], ids[j]] = [ids[j], ids[i]];
        executar(null, () => post(`/api/pipes/${id}/fases/ordem`, { ids }));
      };
      const nomesDestino = f.destinos.map((d) => pipe.fases.find((x) => x.id === d)?.nome).filter(Boolean);
      return h('div', { class: 'config-item' },
        h('span', { class: 'fraco', style: { width: '18px' } }, i + 1),
        nome,
        h('label', { class: 'checkbox fraco' }, final, 'Fase final'),
        h('label', { class: 'checkbox fraco' }, cancel, 'Cancelamento'),
        f.cards.length ? h('span', { class: 'fraco' }, `${f.cards.length} card(s)`) : null,
        f.campos ? h('span', { class: 'fraco' }, `${f.campos} campo(s)`) : null,
        h('button', { class: 'btn pequeno', type: 'button', onclick: () => editarDestinos(f) }, 'Destinos'),
        h('button', { class: 'btn fantasma pequeno', 'aria-label': `Subir fase ${f.nome}`, disabled: i === 0, onclick: () => trocar(i - 1) }, icone('cima')),
        h('button', { class: 'btn fantasma pequeno', 'aria-label': `Descer fase ${f.nome}`, disabled: i === pipe.fases.length - 1, onclick: () => trocar(i + 1) }, icone('baixo')),
        h('button', { class: 'btn fantasma pequeno', 'aria-label': `Excluir fase ${f.nome}`, onclick: () => executar(null, () => del(`/api/fases/${f.id}`), 'Fase excluída.') }, icone('lixo')),
        h('div', { class: 'resumo-destinos' }, nomesDestino.length ? `Pode ir para: ${nomesDestino.join(', ')}` : 'Pode ir para qualquer fase'),
      );
    });
    const nova = h('input', { class: 'entrada cresce', placeholder: 'Nome da nova fase', 'aria-label': 'Nova fase' });
    const add = h('button', { class: 'btn', type: 'button' }, icone('novo'), 'Adicionar fase');
    add.onclick = () => nova.value.trim() && executar(add, () => post(`/api/pipes/${id}/fases`, { nome: nova.value }), 'Fase adicionada.');
    return h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Fases'), h('span', { class: 'fraco' }, 'Final = concluído · Cancelamento não exige campos da fase')),
      h('div', { class: 'cartao-corpo config-lista' }, itens, h('div', { class: 'config-item' }, nova, add)));
  }

  function modalCampo(c) {
    const novo = !c;
    const outros = pipe.campos.filter((x) => !c || x.id !== c.id);
    const tipo = novo ? campo({ rotulo: 'Tipo', nome: 'tipo', tipo: 'select', opcoes: TIPOS, valor: 'texto', vazioRotulo: null }) : null;
    const opcoes = novo ? campo({ rotulo: 'Opções (separadas por vírgula)', nome: 'opcoes', largo: true }) : null;
    if (novo) {
      opcoes.classList.add('oculto');
      tipo.querySelector('select').addEventListener('change', (e) => opcoes.classList.toggle('oculto', e.target.value !== 'selecao'));
    }
    const condicao = editorCondicao({ campos: outros, atual: c?.condicao, rotulo: 'Mostrar somente se' });
    const form = h('form', { class: 'form-grade', onsubmit: (e) => e.preventDefault() },
      campo({ rotulo: 'Rótulo', nome: 'rotulo', valor: c?.rotulo, obrigatorio: true }),
      tipo, opcoes,
      campo({
        rotulo: 'Formulário', nome: 'fase_id', tipo: 'select', valor: c?.fase_id, vazioRotulo: 'Formulário inicial',
        opcoes: pipe.fases.map((f) => [f.id, `Fase: ${f.nome}`]),
        ajuda: 'Campos de uma fase são preenchidos quando o card chega nela e, se obrigatórios, travam o avanço.',
      }),
      campo({ rotulo: 'Obrigatório', nome: 'obrigatorio', tipo: 'checkbox', valor: !!c?.obrigatorio }),
      h('div', { class: 'campo largo' }, h('span', null, 'Condição de exibição'), h('small', { class: 'ajuda' }, 'Opcional. O campo só aparece (e só é exigido) quando a condição for verdadeira.')),
      condicao.el,
    );
    modal({
      titulo: novo ? 'Novo campo' : `Editar campo "${c.rotulo}"`, corpo: form, largo: true,
      acoes: [{ rotulo: 'Cancelar' }, {
        rotulo: novo ? 'Adicionar' : 'Salvar', classe: 'primario',
        executar: async () => {
          const v = lerForm(form);
          const corpo = { rotulo: v.rotulo, obrigatorio: v.obrigatorio, fase_id: v.fase_id, condicao: condicao.valor() };
          if (novo) {
            corpo.tipo = v.tipo;
            corpo.opcoes = (v.opcoes ?? '').split(',').map((s) => s.trim()).filter(Boolean);
            pipe = await post(`/api/pipes/${id}/campos`, corpo);
          } else {
            pipe = await put(`/api/campos/${c.id}`, corpo);
          }
          desenhar();
          toast(novo ? 'Campo adicionado.' : 'Campo atualizado.');
        },
      }],
    });
  }

  function secaoCampos() {
    const itens = pipe.campos.map((c) => {
      const cond = textoCondicao(c.condicao, pipe.campos);
      return h('div', { class: 'config-item' },
        h('div', { class: 'cresce' }, h('b', null, c.rotulo), c.obrigatorio ? h('span', { class: 'erro-txt' }, ' *') : null,
          h('div', { class: 'fraco' }, `${ROTULO_TIPO[c.tipo] ?? c.tipo}${c.opcoes.length ? ': ' + c.opcoes.join(', ') : ''} · ${c.fase_nome ? `Fase: ${c.fase_nome}` : 'Formulário inicial'}`),
          cond ? h('div', { class: 'fraco' }, `Aparece se ${cond}`) : null),
        h('button', { class: 'btn pequeno', type: 'button', onclick: () => modalCampo(c) }, 'Editar'),
        h('button', { class: 'btn fantasma pequeno', 'aria-label': `Excluir campo ${c.rotulo}`, onclick: () => executar(null, () => del(`/api/campos/${c.id}`), 'Campo excluído.') }, icone('lixo')),
      );
    });
    return h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Campos do card'), h('button', { class: 'btn pequeno', onclick: () => modalCampo(null) }, icone('novo'), 'Novo campo')),
      h('div', { class: 'cartao-corpo config-lista' }, itens.length ? itens : h('p', { class: 'fraco' }, 'Nenhum campo. Cards terão só título, responsável e prazo.')));
  }

  function secaoAutomacoes() {
    const itens = pipe.automacoes.map((a) => {
      const def = acoes.find((x) => x.chave === a.acao);
      const ligacoes = Object.entries(a.mapeamento).flatMap(([k, m]) => {
        const p = def?.parametros.find((x) => x.chave === k);
        if (p?.tipos.includes('_fase')) return [];
        const origem = m.campo === '_titulo' ? 'título do card' : m.campo ? pipe.campos.find((c) => c.chave === m.campo)?.rotulo ?? m.campo : `"${p?.fixos?.find(([v]) => v === m.valor)?.[1] ?? m.valor}"`;
        return [`${p?.rotulo ?? k} ← ${origem}`];
      });
      const ativo = h('input', { type: 'checkbox', checked: !!a.ativo });
      ativo.addEventListener('change', () => executar(null, () => patch(`/api/automacoes/${a.id}`, { ativo: ativo.checked }), ativo.checked ? 'Automação ativada.' : 'Automação pausada.'));
      return h('div', { class: 'config-item', style: { alignItems: 'flex-start' } },
        h('div', { class: 'cresce' },
          h('div', null, iconeInline('raio'), ' Quando o card entrar em ', h('b', null, a.fase_nome),
            a.condicao_texto ? [', se ', h('b', null, a.condicao_texto)] : null,
            ' → ', h('b', null, a.acao_rotulo), a.destino_nome ? [' ', h('b', null, `"${a.destino_nome}"`)] : null,
            ' ', h('span', { class: 'etiqueta acento' }, def?.modulo ?? '')),
          ligacoes.length ? h('div', { class: 'fraco', style: { marginTop: '4px' } }, ligacoes.join(' · ')) : null),
        h('label', { class: 'checkbox fraco' }, ativo, 'Ativa'),
        h('button', { class: 'btn fantasma pequeno', 'aria-label': 'Excluir automação', onclick: () => executar(null, () => del(`/api/automacoes/${a.id}`), 'Automação removida.') }, icone('lixo')),
      );
    });
    return h('div', { class: 'cartao' },
      h('div', { class: 'cartao-topo' }, h('h2', null, 'Automações'), h('button', { class: 'btn pequeno', onclick: novaAutomacao }, icone('raio'), 'Nova automação')),
      h('div', { class: 'cartao-corpo config-lista' },
        itens.length ? itens : h('p', { class: 'fraco' }, 'Automações criam registros nos módulos ou movem o card quando ele chega numa fase. Ex.: card em "Aprovada" vira solicitação de compra.')));
  }

  function novaAutomacao() {
    const mapa = h('div', { class: 'form-grade' });
    const fase = campo({ rotulo: 'Quando o card entrar na fase', nome: 'fase_id', tipo: 'select', opcoes: pipe.fases.map((f) => [f.id, f.nome]), obrigatorio: true });
    const acaoSel = campo({ rotulo: 'Executar a ação', nome: 'acao', tipo: 'select', opcoes: acoes.map((a) => [a.chave, `${a.modulo}: ${a.rotulo}`]), obrigatorio: true });
    const condicao = editorCondicao({ campos: pipe.campos, atual: null, rotulo: 'Executar somente se' });

    function desenharMapa() {
      const def = acoes.find((a) => a.chave === acaoSel.querySelector('select').value);
      if (!def) return limpar(mapa, h('p', { class: 'fraco campo largo' }, 'Escolha uma ação para ligar os campos.'));
      const faseGatilho = fase.querySelector('select').value;
      limpar(mapa,
        h('p', { class: 'fraco campo largo' }, 'Ligue cada informação da ação a um campo do card. Os marcados com * são obrigatórios.'),
        def.parametros.map((p) => {
          const opcoes = [];
          if (p.tipos.includes('_titulo')) opcoes.push(['campo:_titulo', 'Título do card']);
          if (p.tipos.includes('_fase')) for (const f of pipe.fases.filter((x) => String(x.id) !== faseGatilho)) opcoes.push([`valor:${f.id}`, `Fase: ${f.nome}`]);
          for (const c of pipe.campos.filter((c) => p.tipos.includes(c.tipo))) opcoes.push([`campo:${c.chave}`, `Campo: ${c.rotulo}`]);
          for (const [v, l] of p.fixos ?? []) opcoes.push([`valor:${v}`, `Sempre: ${l}`]);
          const sugestao = opcoes.find(([v]) => v === `campo:${p.chave}`)?.[0];
          const tiposTexto = p.tipos.filter((t) => !t.startsWith('_')).map((t) => ROTULO_TIPO[t] ?? t).join(' ou ');
          return campo({
            rotulo: p.rotulo, nome: `map:${p.chave}`, tipo: 'select', obrigatorio: p.obrigatorio, opcoes, valor: sugestao,
            vazioRotulo: p.obrigatorio ? 'Selecione...' : 'Não usar',
            ajuda: opcoes.length ? null : `Crie um campo do tipo ${tiposTexto}.`,
          });
        }));
    }
    acaoSel.querySelector('select').addEventListener('change', desenharMapa);
    fase.querySelector('select').addEventListener('change', desenharMapa);
    desenharMapa();

    const form = h('form', { class: 'pilha', onsubmit: (e) => e.preventDefault() },
      h('div', { class: 'form-grade' }, fase, acaoSel),
      mapa,
      h('div', { class: 'form-grade' },
        h('div', { class: 'campo largo' }, h('span', null, 'Condição (opcional)'), h('small', { class: 'ajuda' }, 'A automação só roda quando a condição for verdadeira. Ex.: "Necessita análise jurídica?" é igual a "Não".')),
        condicao.el));
    modal({
      titulo: 'Nova automação', corpo: form, largo: true,
      acoes: [{ rotulo: 'Cancelar' }, {
        rotulo: 'Criar automação', classe: 'primario',
        executar: async () => {
          const v = lerForm(form);
          const mapeamento = {};
          for (const [k, val] of Object.entries(v)) {
            if (!k.startsWith('map:') || !val) continue;
            const [tipo, ...resto] = val.split(':');
            mapeamento[k.slice(4)] = tipo === 'campo' ? { campo: resto.join(':') } : { valor: resto.join(':') };
          }
          pipe = await post(`/api/pipes/${id}/automacoes`, { fase_id: v.fase_id, acao: v.acao, mapeamento, condicao: condicao.valor() });
          desenhar();
          toast('Automação criada.');
        },
      }],
    });
  }

  function desenhar() {
    limpar(conteudo,
      h('div', { class: 'grade grade-2' }, secaoDados(), secaoFases()),
      secaoCampos(),
      secaoAutomacoes(),
    );
  }

  alvo.append(
    cabecalho(`Configurar · ${pipe.nome}`, {
      trilha: [{ rotulo: 'Processos', href: '#/processos' }, { rotulo: pipe.nome, href: `#/processos/${id}` }],
      acoes: [h('a', { class: 'btn primario', href: `#/processos/${id}` }, 'Ver quadro')],
    }),
    conteudo,
  );
  desenhar();
}
