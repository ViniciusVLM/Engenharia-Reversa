import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import * as v from '../lib/validar.js';
import { naoEncontrado, conflito, invalido, ErroHttp } from '../lib/http.js';
import { exigir } from '../lib/permissoes.js';
import { criarSolicitacao } from './compras.js';
import { admitirColaborador } from './rh.js';
import { criarTitulo } from './financeiro.js';

export const TIPOS_CAMPO = [
  'texto', 'texto_longo', 'numero', 'moeda', 'data', 'email', 'selecao',
  'parceiro', 'produto', 'departamento', 'centro_custo', 'projeto', 'conta_contabil',
];
const TABELA_REFERENCIA = {
  parceiro: 'parceiros', produto: 'produtos', departamento: 'departamentos',
  centro_custo: 'centros_custo', projeto: 'projetos', conta_contabil: 'contas_contabeis',
};
const OPERADORES = ['igual', 'diferente', 'preenchido', 'vazio', 'maior', 'menor'];

const slug = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'campo';

const json = (s, padrao) => {
  if (s === null || s === undefined) return padrao;
  try { return JSON.parse(s); } catch { return padrao; }
};

// ------------------------------------------------------------------ condições

/** Avalia uma condição simples sobre os dados do card. Sem condição = verdadeiro. */
export function avaliarCondicao(condicao, dados) {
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

export function descreverCondicao(condicao, campos) {
  if (!condicao?.campo) return null;
  const rotulo = condicao.campo === '_titulo' ? 'Título' : campos.find((c) => c.chave === condicao.campo)?.rotulo ?? condicao.campo;
  const op = { igual: '=', diferente: '≠', maior: '>', menor: '<', preenchido: 'preenchido', vazio: 'vazio' }[condicao.operador ?? 'igual'];
  return ['preenchido', 'vazio'].includes(condicao.operador) ? `${rotulo} ${op}` : `${rotulo} ${op} "${condicao.valor}"`;
}

function lerCondicao(db, pipeId, bruto) {
  if (!bruto || !bruto.campo) return null;
  const operador = v.opcao(bruto.operador, 'Operador da condição', OPERADORES, { padrao: 'igual' });
  if (!db.um('SELECT id FROM campos WHERE pipe_id = ? AND chave = ?', pipeId, bruto.campo)) throw invalido('O campo usado na condição não existe neste processo.');
  const valor = ['preenchido', 'vazio'].includes(operador) ? null : v.texto(bruto.valor, 'Valor da condição', { obrigatorio: true, max: 200 });
  return { campo: bruto.campo, operador, valor };
}

// ------------------------------------------------------------------ automações

function normalizarVinculo(valor) {
  const s = slug(valor ?? '');
  if (s.includes('aprendiz')) return 'aprendiz';
  if (s.includes('estag')) return 'estagiario';
  if (s.includes('clt') || s.includes('efetivo')) return 'clt';
  return valor;
}

const numeroOuNulo = (x) => (x === null || x === undefined || x === '' ? null : Number(x));

/**
 * Catálogo de ações das automações. Cada parâmetro aceita campos dos tipos listados,
 * o título do card (`_titulo`), uma fase do próprio processo (`_fase`) ou um valor fixo (`fixos`).
 */
export const ACOES = {
  criar_solicitacao_compra: {
    rotulo: 'Criar solicitação de compra',
    modulo: 'Compras',
    parametros: [
      { chave: 'produto', rotulo: 'Produto', tipos: ['produto'], obrigatorio: true },
      { chave: 'quantidade', rotulo: 'Quantidade', tipos: ['numero'], obrigatorio: true },
      { chave: 'departamento', rotulo: 'Departamento', tipos: ['departamento'] },
      { chave: 'centro_custo', rotulo: 'Centro de custo', tipos: ['centro_custo'] },
      { chave: 'projeto', rotulo: 'Projeto', tipos: ['projeto'] },
      { chave: 'justificativa', rotulo: 'Justificativa', tipos: ['texto', 'texto_longo', '_titulo'] },
    ],
    executar(db, p, card, usuario) {
      const s = criarSolicitacao(db, {
        solicitante: card.responsavel || usuario,
        departamentoId: numeroOuNulo(p.departamento),
        centroCustoId: numeroOuNulo(p.centro_custo),
        projetoId: numeroOuNulo(p.projeto),
        justificativa: p.justificativa ?? `Gerada pelo card #${card.id} — ${card.titulo}`,
        itens: [{ produto_id: p.produto, quantidade: p.quantidade }],
        origemCardId: card.id,
      });
      return { tipo: 'solicitacao', id: s.id, rotulo: s.numero, texto: `Solicitação de compra ${s.numero} criada` };
    },
  },
  admitir_colaborador: {
    rotulo: 'Admitir colaborador no RH',
    modulo: 'RH',
    parametros: [
      { chave: 'nome', rotulo: 'Nome', tipos: ['texto', '_titulo'], obrigatorio: true },
      { chave: 'vinculo', rotulo: 'Vínculo', tipos: ['selecao'], obrigatorio: true, fixos: [['clt', 'CLT'], ['aprendiz', 'Jovem aprendiz'], ['estagiario', 'Estagiário']] },
      { chave: 'salario', rotulo: 'Salário / bolsa', tipos: ['moeda'], obrigatorio: true },
      { chave: 'admissao', rotulo: 'Data de admissão', tipos: ['data'], obrigatorio: true },
      { chave: 'fim_contrato', rotulo: 'Fim do contrato', tipos: ['data'] },
      { chave: 'instituicao', rotulo: 'Instituição / entidade formadora', tipos: ['texto'] },
      { chave: 'departamento', rotulo: 'Departamento', tipos: ['departamento'] },
      { chave: 'cargo', rotulo: 'Cargo', tipos: ['texto'] },
      { chave: 'email', rotulo: 'E-mail', tipos: ['email', 'texto'] },
    ],
    executar(db, p, card) {
      const id = admitirColaborador(
        db,
        {
          nome: p.nome, email: p.email, cargo: p.cargo, departamento_id: p.departamento,
          vinculo: normalizarVinculo(p.vinculo), salario: p.salario, admissao: p.admissao,
          fim_contrato: p.fim_contrato, instituicao: p.instituicao,
        },
        { origemCardId: card.id },
      );
      return { tipo: 'colaborador', id, rotulo: p.nome, texto: `Colaborador "${p.nome}" admitido no RH` };
    },
  },
  lancar_titulo: {
    rotulo: 'Lançar título no Financeiro',
    modulo: 'Financeiro',
    parametros: [
      { chave: 'tipo', rotulo: 'Tipo', tipos: ['selecao'], obrigatorio: true, fixos: [['pagar', 'Conta a pagar'], ['receber', 'Conta a receber']] },
      { chave: 'valor', rotulo: 'Valor', tipos: ['moeda'], obrigatorio: true },
      { chave: 'vencimento', rotulo: 'Vencimento', tipos: ['data'], obrigatorio: true },
      { chave: 'descricao', rotulo: 'Descrição', tipos: ['texto', '_titulo'] },
      { chave: 'parceiro', rotulo: 'Fornecedor / cliente', tipos: ['parceiro'] },
      { chave: 'centro_custo', rotulo: 'Centro de custo', tipos: ['centro_custo'] },
      { chave: 'projeto', rotulo: 'Projeto', tipos: ['projeto'] },
      { chave: 'conta_contabil', rotulo: 'Conta contábil', tipos: ['conta_contabil'] },
    ],
    executar(db, p, card) {
      const tipo = v.opcao(p.tipo, 'Tipo do título', ['pagar', 'receber']);
      const id = criarTitulo(db, {
        tipo,
        descricao: p.descricao ?? card.titulo,
        parceiroId: numeroOuNulo(p.parceiro),
        categoria: 'outros',
        origem: 'card',
        origemId: card.id,
        valor: v.centavos(p.valor, 'Valor', { obrigatorio: true, positivo: true }),
        vencimento: v.data(p.vencimento, 'Vencimento', { obrigatorio: true }),
        centroCustoId: numeroOuNulo(p.centro_custo),
        projetoId: numeroOuNulo(p.projeto),
        contaContabilId: numeroOuNulo(p.conta_contabil),
      });
      return { tipo: 'titulo', id, rotulo: `Título #${id}`, texto: `Conta a ${tipo} lançada no Financeiro` };
    },
  },
  mover_para_fase: {
    rotulo: 'Mover o card para outra fase',
    modulo: 'Processos',
    repetivel: true,
    parametros: [{ chave: 'fase', rotulo: 'Fase de destino', tipos: ['_fase'], obrigatorio: true }],
    executar(db, p) {
      return { mover: Number(p.fase) };
    },
  },
};

function resolverParametros(acao, mapeamento, card) {
  const valores = {};
  for (const p of acao.parametros) {
    const m = mapeamento[p.chave];
    let valor = null;
    if (m?.campo === '_titulo') valor = card.titulo;
    else if (m?.campo) valor = card.dados[m.campo];
    else if (m && 'valor' in m) valor = m.valor;
    if (valor === '' || valor === undefined) valor = null;
    if (valor === null && p.obrigatorio) throw invalido(`Preencha o campo ligado a "${p.rotulo}" antes de mover o card.`);
    if (valor !== null) valores[p.chave] = valor;
  }
  return valores;
}

// ------------------------------------------------------------------ dados do card

const campoVisivel = (c, dados) => avaliarCondicao(json(c.condicao, null), dados);

function validarValor(db, c, valor) {
  switch (c.tipo) {
    case 'numero': return v.numero(valor, c.rotulo);
    case 'moeda': return v.centavos(valor, c.rotulo);
    case 'data': return v.data(valor, c.rotulo);
    case 'email': {
      const e = v.texto(valor, c.rotulo, { max: 150 });
      if (!/^\S+@\S+\.\S+$/.test(e)) throw invalido(`"${c.rotulo}" não é um e-mail válido.`);
      return e;
    }
    case 'selecao':
      if (!json(c.opcoes, []).includes(valor)) throw invalido(`"${c.rotulo}": opção inválida.`);
      return valor;
    default: {
      const tabela = TABELA_REFERENCIA[c.tipo];
      if (tabela) {
        const id = v.id(valor, c.rotulo);
        if (!db.um(`SELECT id FROM ${tabela} WHERE id = ?`, id)) throw invalido(`"${c.rotulo}": registro não encontrado.`);
        return id;
      }
      return v.texto(valor, c.rotulo, { max: c.tipo === 'texto_longo' ? 5000 : 500 });
    }
  }
}

/**
 * Valida e normaliza os valores enviados. `exigirDe` define quais campos obrigatórios
 * precisam estar preenchidos (ex.: só os do formulário inicial). Campos ocultos por
 * condição nunca são exigidos e têm o valor descartado.
 */
function validarDados(db, campos, dados, exigirDe = () => false) {
  const saida = {};
  for (const c of campos) {
    const valor = dados?.[c.chave];
    if (valor !== undefined && valor !== null && valor !== '') saida[c.chave] = validarValor(db, c, valor);
  }
  for (const c of campos) {
    if (!campoVisivel(c, saida)) { delete saida[c.chave]; continue; }
    if (c.obrigatorio && exigirDe(c) && (saida[c.chave] === undefined)) throw invalido(`O campo "${c.rotulo}" é obrigatório.`);
  }
  return saida;
}

function camposPendentesDaFase(campos, faseId, dados) {
  return campos.filter((c) => c.fase_id === faseId && c.obrigatorio && campoVisivel(c, dados) && (dados[c.chave] === undefined || dados[c.chave] === null || dados[c.chave] === ''));
}

function registrarEvento(db, cardId, tipo, texto, usuario) {
  db.executar('INSERT INTO card_eventos (card_id, tipo, texto, usuario) VALUES (?, ?, ?, ?)', cardId, tipo, texto, usuario);
}

function lerCard(db, id) {
  const c = db.um('SELECT * FROM cards WHERE id = ?', id);
  if (!c) throw naoEncontrado('Card');
  return { ...c, dados: json(c.dados, {}), vinculos: json(c.vinculos, []) };
}

const camposDoPipe = (db, pipeId) => db.todos('SELECT * FROM campos WHERE pipe_id = ? ORDER BY ordem, id', pipeId);

export function criarCard(db, pipeId, { titulo, dados, responsavel, vencimento }, usuario) {
  if (!db.um('SELECT id FROM pipes WHERE id = ?', pipeId)) throw naoEncontrado('Pipe');
  const primeira = db.um('SELECT * FROM fases WHERE pipe_id = ? ORDER BY ordem, id LIMIT 1', pipeId);
  if (!primeira) throw conflito('O pipe não tem fases.');
  const dadosValidos = validarDados(db, camposDoPipe(db, pipeId), dados, (c) => c.fase_id === null);
  return db.transacao(() => {
    const id = db.executar(
      'INSERT INTO cards (pipe_id, fase_id, titulo, dados, responsavel, vencimento) VALUES (?, ?, ?, ?, ?, ?)',
      pipeId, primeira.id, v.texto(titulo, 'Título', { obrigatorio: true, max: 200 }), JSON.stringify(dadosValidos),
      v.texto(responsavel, 'Responsável', { max: 100 }), v.data(vencimento, 'Vencimento'),
    ).id;
    registrarEvento(db, id, 'criado', `Card criado em "${primeira.nome}"`, usuario);
    return id;
  });
}

const MAX_ENCADEAMENTO = 5;

/**
 * Move o card e executa as automações da fase de destino.
 * Regras: destinos permitidos da fase de origem; campos obrigatórios da fase atual para
 * avançar (voltar ou cancelar não exige); condições das automações.
 * `sistema` = movimento feito por automação (ignora destinos permitidos).
 */
export function moverCard(db, cardId, faseId, usuario, { sistema = false, nivel = 0 } = {}) {
  const card = lerCard(db, cardId);
  const destino = db.um('SELECT * FROM fases WHERE id = ? AND pipe_id = ?', faseId, card.pipe_id);
  if (!destino) throw invalido('Fase de destino não pertence a este pipe.');
  if (destino.id === card.fase_id) return lerCard(db, cardId);
  const origem = db.um('SELECT * FROM fases WHERE id = ?', card.fase_id);
  const campos = camposDoPipe(db, card.pipe_id);

  try {
    if (!sistema) {
      const permitidos = json(origem.destinos, []);
      if (permitidos.length && !permitidos.includes(destino.id)) {
        const nomes = db.todos(`SELECT nome FROM fases WHERE id IN (${permitidos.map(() => '?').join(',')}) ORDER BY ordem`, ...permitidos).map((f) => `"${f.nome}"`);
        throw conflito(`De "${origem.nome}" o card só pode ir para ${nomes.join(', ')}.`);
      }
      const avancando = destino.ordem > origem.ordem && !destino.cancelamento;
      if (avancando) {
        const faltando = camposPendentesDaFase(campos, origem.id, card.dados);
        if (faltando.length) throw invalido(`Para sair de "${origem.nome}", preencha: ${faltando.map((c) => c.rotulo).join(', ')}.`);
      }
    }

    db.transacao(() => {
      db.executar(
        `UPDATE cards SET fase_id = ?, atualizado_em = datetime('now'), concluido_em = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?`,
        destino.id, destino.concluida, card.id,
      );
      registrarEvento(db, card.id, 'movido', `${sistema ? 'Automação moveu' : 'Movido'} de "${origem.nome}" para "${destino.nome}"`, sistema ? 'Automação' : usuario);

      const vinculos = [...card.vinculos];
      let proximaFase = null;
      for (const a of db.todos('SELECT * FROM automacoes WHERE fase_id = ? AND ativo = 1 ORDER BY id', destino.id)) {
        const acao = ACOES[a.acao];
        if (!acao) continue;
        if (!acao.repetivel && vinculos.some((x) => x.automacao_id === a.id)) continue; // não duplica registros
        if (!avaliarCondicao(json(a.condicao, null), card.dados)) continue;
        try {
          const r = acao.executar(db, resolverParametros(acao, json(a.mapeamento, {}), card), card, usuario);
          if (r.mover) {
            proximaFase ??= r.mover;
          } else {
            vinculos.push({ automacao_id: a.id, tipo: r.tipo, id: r.id, rotulo: r.rotulo });
            registrarEvento(db, card.id, 'automacao', r.texto, 'Automação');
          }
        } catch (e) {
          throw new ErroHttp(e.status ?? 500, `Automação "${acao.rotulo}" não pôde rodar: ${e.message}`);
        }
      }
      db.executar('UPDATE cards SET vinculos = ? WHERE id = ?', JSON.stringify(vinculos), card.id);
      if (proximaFase && proximaFase !== destino.id) {
        if (nivel >= MAX_ENCADEAMENTO) throw conflito('As automações moveram o card vezes demais seguidas. Revise as regras (possível ciclo).');
        moverCard(db, card.id, proximaFase, usuario, { sistema: true, nivel: nivel + 1 });
      }
    });
  } catch (e) {
    if (nivel === 0) registrarEvento(db, card.id, 'erro', `Tentativa de mover para "${destino.nome}" bloqueada. ${e.message}`, usuario);
    throw e;
  }
  return lerCard(db, cardId);
}

// ------------------------------------------------------------------ anexos

const TIPOS_ANEXO = {
  'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
  'text/plain': 'txt', 'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};
const MAX_ANEXO = 5 * 1024 * 1024;

const pastaAnexos = (db) => process.env.ALICERCE_ANEXOS || (db.pastaDados ? join(db.pastaDados, 'anexos') : join(tmpdir(), 'alicerce-anexos'));

function salvarAnexo(db, cardId, { nome, tipo, conteudo }, usuario) {
  lerCard(db, cardId);
  const nomeLimpo = v.texto(nome, 'Nome do arquivo', { obrigatorio: true, max: 150 }).replace(/[\\/:*?"<>|]+/g, '_');
  if (!TIPOS_ANEXO[tipo]) throw invalido('Tipo de arquivo não permitido. Envie PDF, imagem, Word, Excel, TXT ou CSV.');
  const bytes = Buffer.from(String(conteudo ?? ''), 'base64');
  if (!bytes.length) throw invalido('Arquivo vazio.');
  if (bytes.length > MAX_ANEXO) throw invalido('O arquivo passa de 5 MB.');
  const pasta = pastaAnexos(db);
  mkdirSync(pasta, { recursive: true });
  const arquivo = `${cardId}-${randomBytes(8).toString('hex')}.${TIPOS_ANEXO[tipo]}`;
  writeFileSync(join(pasta, arquivo), bytes);
  const id = db.executar('INSERT INTO card_anexos (card_id, nome, tipo, tamanho, arquivo, usuario) VALUES (?, ?, ?, ?, ?, ?)',
    cardId, nomeLimpo, tipo, bytes.length, arquivo, usuario).id;
  registrarEvento(db, cardId, 'anexo', `Anexo "${nomeLimpo}" adicionado`, usuario);
  return id;
}

// ------------------------------------------------------------------ pipes

export function criarPipe(db, { nome, descricao, cor, fases }) {
  const nomes = Array.isArray(fases) && fases.length ? fases : ['Caixa de entrada', 'Em andamento', 'Concluído'];
  return db.transacao(() => {
    const id = db.executar(
      'INSERT INTO pipes (nome, descricao, cor) VALUES (?, ?, ?)',
      v.texto(nome, 'Nome', { obrigatorio: true, max: 80 }), v.texto(descricao, 'Descrição', { max: 300 }),
      /^#[0-9a-f]{6}$/i.test(cor ?? '') ? cor : '#4f46e5',
    ).id;
    nomes.forEach((n, i) =>
      db.executar('INSERT INTO fases (pipe_id, nome, ordem, concluida) VALUES (?, ?, ?, ?)', id, v.texto(n, 'Fase', { obrigatorio: true, max: 60 }), i, i === nomes.length - 1),
    );
    return id;
  });
}

function lerFaseDoPipe(db, pipeId, faseId) {
  const id = v.id(faseId, 'Fase');
  if (id && !db.um('SELECT id FROM fases WHERE id = ? AND pipe_id = ?', id, pipeId)) throw invalido('A fase escolhida não pertence a este processo.');
  return id;
}

export function criarCampo(db, pipeId, corpo) {
  const rotulo = v.texto(corpo.rotulo, 'Rótulo', { obrigatorio: true, max: 80 });
  const tipo = v.opcao(corpo.tipo, 'Tipo', TIPOS_CAMPO, { padrao: 'texto' });
  let chave = slug(corpo.chave || rotulo);
  let n = 2;
  while (db.um('SELECT id FROM campos WHERE pipe_id = ? AND chave = ?', pipeId, chave)) chave = `${slug(rotulo)}_${n++}`;
  const opcoes = tipo === 'selecao' ? v.lista(corpo.opcoes, 'Opções', { min: 1 }).map((o) => String(o).trim()).filter(Boolean) : [];
  const ordem = db.um('SELECT COALESCE(MAX(ordem), -1) + 1 o FROM campos WHERE pipe_id = ?', pipeId).o;
  const condicao = lerCondicao(db, pipeId, corpo.condicao);
  return db.executar(
    'INSERT INTO campos (pipe_id, chave, rotulo, tipo, obrigatorio, opcoes, ordem, fase_id, condicao) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    pipeId, chave, rotulo, tipo, !!corpo.obrigatorio, JSON.stringify(opcoes), ordem,
    lerFaseDoPipe(db, pipeId, corpo.fase_id), condicao ? JSON.stringify(condicao) : null,
  ).id;
}

export function criarAutomacao(db, pipeId, corpo) {
  const faseId = lerFaseDoPipe(db, pipeId, corpo.fase_id);
  if (!faseId) throw invalido('Escolha a fase que dispara a automação.');
  const acaoChave = v.opcao(corpo.acao, 'Ação', Object.keys(ACOES));
  const acao = ACOES[acaoChave];
  const mapeamento = corpo.mapeamento && typeof corpo.mapeamento === 'object' ? corpo.mapeamento : {};
  const campos = db.todos('SELECT chave, rotulo, tipo FROM campos WHERE pipe_id = ?', pipeId);
  const limpo = {};
  for (const p of acao.parametros) {
    const m = mapeamento[p.chave];
    if (m?.campo) {
      if (m.campo === '_titulo') {
        if (!p.tipos.includes('_titulo')) throw invalido(`"${p.rotulo}" não aceita o título do card.`);
      } else {
        const campo = campos.find((c) => c.chave === m.campo);
        if (!campo) throw invalido(`Campo "${m.campo}" não existe neste pipe.`);
        if (!p.tipos.includes(campo.tipo)) throw invalido(`"${p.rotulo}" não aceita campos do tipo ${campo.tipo}.`);
      }
      limpo[p.chave] = { campo: m.campo };
    } else if (m && 'valor' in m && m.valor !== '' && m.valor !== null) {
      if (p.fixos && !p.fixos.some(([k]) => k === m.valor)) throw invalido(`Valor fixo inválido para "${p.rotulo}".`);
      if (p.tipos.includes('_fase')) {
        lerFaseDoPipe(db, pipeId, m.valor);
        if (Number(m.valor) === faseId) throw invalido('A fase de destino precisa ser diferente da fase que dispara a automação.');
      }
      limpo[p.chave] = { valor: p.tipos.includes('_fase') ? Number(m.valor) : m.valor };
    } else if (p.obrigatorio) {
      throw invalido(`Ligue "${p.rotulo}" a um campo do pipe${p.fixos || p.tipos.includes('_fase') ? ' ou escolha um valor fixo' : ''}.`);
    }
  }
  const condicao = lerCondicao(db, pipeId, corpo.condicao);
  return db.executar('INSERT INTO automacoes (pipe_id, fase_id, acao, mapeamento, condicao) VALUES (?, ?, ?, ?, ?)',
    pipeId, faseId, acaoChave, JSON.stringify(limpo), condicao ? JSON.stringify(condicao) : null).id;
}

function detalharPipe(db, id, busca) {
  const pipe = db.um('SELECT * FROM pipes WHERE id = ?', id);
  if (!pipe) throw naoEncontrado('Pipe');
  const fasesBase = db.todos('SELECT * FROM fases WHERE pipe_id = ? ORDER BY ordem, id', id);
  const nomeFase = (fid) => fasesBase.find((f) => f.id === fid)?.nome;
  pipe.campos = camposDoPipe(db, id).map((c) => ({ ...c, opcoes: json(c.opcoes, []), condicao: json(c.condicao, null), fase_nome: nomeFase(c.fase_id) ?? null }));
  pipe.automacoes = db.todos('SELECT a.*, f.nome fase_nome FROM automacoes a JOIN fases f ON f.id = a.fase_id WHERE a.pipe_id = ? ORDER BY f.ordem, a.id', id)
    .map((a) => {
      const condicao = json(a.condicao, null);
      const mapeamento = json(a.mapeamento, {});
      return {
        ...a, mapeamento, condicao,
        condicao_texto: descreverCondicao(condicao, pipe.campos),
        acao_rotulo: ACOES[a.acao]?.rotulo ?? a.acao,
        destino_nome: a.acao === 'mover_para_fase' ? nomeFase(mapeamento.fase?.valor) : null,
      };
    });
  const p = [id];
  let filtro = '';
  if (busca) { filtro = 'AND (c.titulo LIKE ? OR c.responsavel LIKE ?)'; p.push(`%${busca}%`, `%${busca}%`); }
  const cards = db.todos(
    `SELECT c.*,
       (SELECT COUNT(*) FROM card_checklist k WHERE k.card_id = c.id) checklist_total,
       (SELECT COUNT(*) FROM card_checklist k WHERE k.card_id = c.id AND k.feito = 1) checklist_feitos,
       (SELECT COUNT(*) FROM card_anexos x WHERE x.card_id = c.id) anexos
     FROM cards c WHERE c.pipe_id = ? ${filtro} ORDER BY c.atualizado_em DESC`, ...p,
  ).map((c) => ({ ...c, dados: json(c.dados, {}), vinculos: json(c.vinculos, []) }));
  pipe.fases = fasesBase.map((f) => ({
    ...f,
    destinos: json(f.destinos, []),
    automacoes: pipe.automacoes.filter((a) => a.fase_id === f.id).length,
    campos: pipe.campos.filter((c) => c.fase_id === f.id).length,
    cards: cards.filter((c) => c.fase_id === f.id),
  }));
  return pipe;
}

function detalharCard(db, id) {
  const c = lerCard(db, id);
  c.fase = db.um('SELECT * FROM fases WHERE id = ?', c.fase_id);
  c.fase.destinos = json(c.fase.destinos, []);
  c.eventos = db.todos('SELECT * FROM card_eventos WHERE card_id = ? ORDER BY id DESC', c.id);
  c.anexos = db.todos('SELECT id, nome, tipo, tamanho, usuario, em FROM card_anexos WHERE card_id = ? ORDER BY id', c.id);
  c.checklist = db.todos('SELECT * FROM card_checklist WHERE card_id = ? ORDER BY ordem, id', c.id);
  return c;
}

// ------------------------------------------------------------------ rotas

export function registrar(r) {
  r.get('/api/automacoes/acoes', () =>
    Object.entries(ACOES).map(([chave, a]) => ({ chave, rotulo: a.rotulo, modulo: a.modulo, parametros: a.parametros })),
  );

  r.get('/api/pipes', ({ db }) =>
    db.todos(
      `SELECT p.*,
         (SELECT COUNT(*) FROM cards c WHERE c.pipe_id = p.id AND c.concluido_em IS NULL) abertos,
         (SELECT COUNT(*) FROM cards c WHERE c.pipe_id = p.id AND c.concluido_em IS NOT NULL) concluidos,
         (SELECT COUNT(*) FROM cards c WHERE c.pipe_id = p.id AND c.concluido_em IS NULL AND c.vencimento < date('now')) atrasados,
         (SELECT COUNT(*) FROM automacoes a WHERE a.pipe_id = p.id AND a.ativo = 1) automacoes
       FROM pipes p ORDER BY p.nome`,
    ),
  );

  const configurar = (usuario) => exigir(usuario, 'configurar_processos');

  r.post('/api/pipes', ({ db, corpo, status, usuario }) => {
    configurar(usuario);
    status(201);
    return detalharPipe(db, criarPipe(db, corpo));
  });

  r.get('/api/pipes/:id', ({ db, params, query }) => detalharPipe(db, Number(params.id), query.busca));

  r.put('/api/pipes/:id', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const { alteracoes } = db.executar(
      'UPDATE pipes SET nome = ?, descricao = ?, cor = ? WHERE id = ?',
      v.texto(corpo.nome, 'Nome', { obrigatorio: true, max: 80 }), v.texto(corpo.descricao, 'Descrição', { max: 300 }),
      /^#[0-9a-f]{6}$/i.test(corpo.cor ?? '') ? corpo.cor : '#4f46e5', Number(params.id),
    );
    if (!alteracoes) throw naoEncontrado('Pipe');
    return detalharPipe(db, Number(params.id));
  });

  r.delete('/api/pipes/:id', ({ db, params, usuario }) => {
    configurar(usuario);
    db.transacao(() => {
      db.executar('DELETE FROM automacoes WHERE pipe_id = ?', Number(params.id));
      db.executar('DELETE FROM cards WHERE pipe_id = ?', Number(params.id));
      db.executar('DELETE FROM campos WHERE pipe_id = ?', Number(params.id));
      db.executar('DELETE FROM pipes WHERE id = ?', Number(params.id));
    });
    return { ok: true };
  });

  // Fases
  r.post('/api/pipes/:id/fases', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const pipeId = Number(params.id);
    if (!db.um('SELECT id FROM pipes WHERE id = ?', pipeId)) throw naoEncontrado('Pipe');
    const ordem = db.um('SELECT COALESCE(MAX(ordem), -1) + 1 o FROM fases WHERE pipe_id = ?', pipeId).o;
    db.executar('INSERT INTO fases (pipe_id, nome, ordem, concluida) VALUES (?, ?, ?, ?)', pipeId,
      v.texto(corpo.nome, 'Nome da fase', { obrigatorio: true, max: 60 }), ordem, !!corpo.concluida);
    return detalharPipe(db, pipeId);
  });
  r.post('/api/pipes/:id/fases/ordem', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const pipeId = Number(params.id);
    const ids = v.lista(corpo.ids, 'Fases', { min: 1 }).map(Number);
    db.transacao(() => ids.forEach((id, i) => db.executar('UPDATE fases SET ordem = ? WHERE id = ? AND pipe_id = ?', i, id, pipeId)));
    return detalharPipe(db, pipeId);
  });
  r.put('/api/fases/:id', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const f = db.um('SELECT * FROM fases WHERE id = ?', Number(params.id));
    if (!f) throw naoEncontrado('Fase');
    let destinos = json(f.destinos, []);
    if (Array.isArray(corpo.destinos)) {
      destinos = [...new Set(corpo.destinos.map(Number))].filter((d) => d !== f.id);
      for (const d of destinos) lerFaseDoPipe(db, f.pipe_id, d);
    }
    const concluida = corpo.concluida === undefined ? !!f.concluida : !!corpo.concluida;
    const cancelamento = corpo.cancelamento === undefined ? !!f.cancelamento : !!corpo.cancelamento;
    db.executar('UPDATE fases SET nome = ?, concluida = ?, cancelamento = ?, destinos = ? WHERE id = ?',
      v.texto(corpo.nome ?? f.nome, 'Nome', { obrigatorio: true, max: 60 }), concluida || cancelamento, cancelamento, JSON.stringify(destinos), f.id);
    return detalharPipe(db, f.pipe_id);
  });
  r.delete('/api/fases/:id', ({ db, params, usuario }) => {
    configurar(usuario);
    const f = db.um('SELECT * FROM fases WHERE id = ?', Number(params.id));
    if (!f) throw naoEncontrado('Fase');
    if (db.um('SELECT COUNT(*) n FROM cards WHERE fase_id = ?', f.id).n) throw conflito('Mova os cards desta fase antes de excluí-la.');
    if (db.um('SELECT COUNT(*) n FROM fases WHERE pipe_id = ?', f.pipe_id).n <= 1) throw conflito('O pipe precisa de ao menos uma fase.');
    db.transacao(() => {
      for (const outra of db.todos('SELECT id, destinos FROM fases WHERE pipe_id = ?', f.pipe_id)) {
        const d = json(outra.destinos, []);
        if (d.includes(f.id)) db.executar('UPDATE fases SET destinos = ? WHERE id = ?', JSON.stringify(d.filter((x) => x !== f.id)), outra.id);
      }
      db.executar('DELETE FROM fases WHERE id = ?', f.id);
    });
    return detalharPipe(db, f.pipe_id);
  });

  // Campos
  r.post('/api/pipes/:id/campos', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const pipeId = Number(params.id);
    if (!db.um('SELECT id FROM pipes WHERE id = ?', pipeId)) throw naoEncontrado('Pipe');
    criarCampo(db, pipeId, corpo);
    return detalharPipe(db, pipeId);
  });
  r.put('/api/campos/:id', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const c = db.um('SELECT * FROM campos WHERE id = ?', Number(params.id));
    if (!c) throw naoEncontrado('Campo');
    const condicao = corpo.condicao === undefined ? json(c.condicao, null) : lerCondicao(db, c.pipe_id, corpo.condicao);
    if (condicao?.campo === c.chave) throw invalido('Um campo não pode depender dele mesmo.');
    db.executar('UPDATE campos SET rotulo = ?, obrigatorio = ?, fase_id = ?, condicao = ? WHERE id = ?',
      v.texto(corpo.rotulo ?? c.rotulo, 'Rótulo', { obrigatorio: true, max: 80 }),
      corpo.obrigatorio === undefined ? c.obrigatorio : !!corpo.obrigatorio,
      corpo.fase_id === undefined ? c.fase_id : lerFaseDoPipe(db, c.pipe_id, corpo.fase_id),
      condicao ? JSON.stringify(condicao) : null, c.id);
    return detalharPipe(db, c.pipe_id);
  });
  r.delete('/api/campos/:id', ({ db, params, usuario }) => {
    configurar(usuario);
    const c = db.um('SELECT * FROM campos WHERE id = ?', Number(params.id));
    if (!c) throw naoEncontrado('Campo');
    const automacoes = db.todos('SELECT mapeamento, condicao FROM automacoes WHERE pipe_id = ?', c.pipe_id);
    const usado = automacoes.some((a) => Object.values(json(a.mapeamento, {})).some((m) => m.campo === c.chave) || json(a.condicao, null)?.campo === c.chave)
      || db.todos('SELECT condicao FROM campos WHERE pipe_id = ?', c.pipe_id).some((x) => json(x.condicao, null)?.campo === c.chave);
    if (usado) throw conflito('Este campo é usado por uma automação ou por uma condição de outro campo. Remova esse uso antes.');
    db.executar('DELETE FROM campos WHERE id = ?', c.id);
    return detalharPipe(db, c.pipe_id);
  });

  // Automações
  r.post('/api/pipes/:id/automacoes', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const pipeId = Number(params.id);
    if (!db.um('SELECT id FROM pipes WHERE id = ?', pipeId)) throw naoEncontrado('Pipe');
    criarAutomacao(db, pipeId, corpo);
    return detalharPipe(db, pipeId);
  });
  r.patch('/api/automacoes/:id', ({ db, params, corpo, usuario }) => {
    configurar(usuario);
    const a = db.um('SELECT * FROM automacoes WHERE id = ?', Number(params.id));
    if (!a) throw naoEncontrado('Automação');
    db.executar('UPDATE automacoes SET ativo = ? WHERE id = ?', !!corpo.ativo, a.id);
    return detalharPipe(db, a.pipe_id);
  });
  r.delete('/api/automacoes/:id', ({ db, params, usuario }) => {
    configurar(usuario);
    const a = db.um('SELECT * FROM automacoes WHERE id = ?', Number(params.id));
    if (!a) throw naoEncontrado('Automação');
    db.executar('DELETE FROM automacoes WHERE id = ?', a.id);
    return detalharPipe(db, a.pipe_id);
  });

  // Cards
  r.post('/api/pipes/:id/cards', ({ db, params, corpo, usuario, status }) => {
    const id = criarCard(db, Number(params.id), corpo, usuario.nome);
    status(201);
    return lerCard(db, id);
  });
  r.get('/api/cards/:id', ({ db, params }) => detalharCard(db, Number(params.id)));
  r.put('/api/cards/:id', ({ db, params, corpo, usuario }) => {
    const c = lerCard(db, Number(params.id));
    const dados = validarDados(db, camposDoPipe(db, c.pipe_id), { ...c.dados, ...(corpo.dados ?? {}) }, (x) => x.fase_id === null);
    db.executar(
      `UPDATE cards SET titulo = ?, dados = ?, responsavel = ?, vencimento = ?, atualizado_em = datetime('now') WHERE id = ?`,
      v.texto(corpo.titulo ?? c.titulo, 'Título', { obrigatorio: true, max: 200 }), JSON.stringify(dados),
      v.texto(corpo.responsavel === undefined ? c.responsavel : corpo.responsavel, 'Responsável', { max: 100 }),
      v.data(corpo.vencimento === undefined ? c.vencimento : corpo.vencimento, 'Vencimento'), c.id,
    );
    registrarEvento(db, c.id, 'editado', 'Dados do card atualizados', usuario.nome);
    return lerCard(db, c.id);
  });
  r.post('/api/cards/:id/mover', ({ db, params, corpo, usuario }) =>
    moverCard(db, Number(params.id), v.id(corpo.fase_id, 'Fase', { obrigatorio: true }), usuario.nome),
  );
  r.post('/api/cards/:id/comentarios', ({ db, params, corpo, usuario }) => {
    const c = lerCard(db, Number(params.id));
    registrarEvento(db, c.id, 'comentario', v.texto(corpo.texto, 'Comentário', { obrigatorio: true, max: 2000 }), usuario.nome);
    return { ok: true };
  });
  r.delete('/api/cards/:id', ({ db, params }) => {
    const c = lerCard(db, Number(params.id));
    for (const a of db.todos('SELECT arquivo FROM card_anexos WHERE card_id = ?', c.id)) rmSync(join(pastaAnexos(db), a.arquivo), { force: true });
    db.executar('DELETE FROM cards WHERE id = ?', c.id);
    return { ok: true };
  });

  // Checklist
  r.post('/api/cards/:id/checklist', ({ db, params, corpo, usuario }) => {
    const c = lerCard(db, Number(params.id));
    const texto = v.texto(corpo.texto, 'Item', { obrigatorio: true, max: 200 });
    const ordem = db.um('SELECT COALESCE(MAX(ordem), -1) + 1 o FROM card_checklist WHERE card_id = ?', c.id).o;
    db.executar('INSERT INTO card_checklist (card_id, texto, ordem) VALUES (?, ?, ?)', c.id, texto, ordem);
    registrarEvento(db, c.id, 'checklist', `Item de checklist adicionado: "${texto}"`, usuario.nome);
    return detalharCard(db, c.id);
  });
  r.patch('/api/checklist/:id', ({ db, params, corpo, usuario }) => {
    const item = db.um('SELECT * FROM card_checklist WHERE id = ?', Number(params.id));
    if (!item) throw naoEncontrado('Item');
    db.executar('UPDATE card_checklist SET feito = ? WHERE id = ?', !!corpo.feito, item.id);
    registrarEvento(db, item.card_id, 'checklist', `${corpo.feito ? 'Concluído' : 'Reaberto'}: "${item.texto}"`, usuario.nome);
    return detalharCard(db, item.card_id);
  });
  r.delete('/api/checklist/:id', ({ db, params }) => {
    const item = db.um('SELECT * FROM card_checklist WHERE id = ?', Number(params.id));
    if (!item) throw naoEncontrado('Item');
    db.executar('DELETE FROM card_checklist WHERE id = ?', item.id);
    return detalharCard(db, item.card_id);
  });

  // Anexos
  r.post('/api/cards/:id/anexos', ({ db, params, corpo, usuario, status }) => {
    salvarAnexo(db, Number(params.id), corpo, usuario.nome);
    status(201);
    return detalharCard(db, Number(params.id));
  });
  r.get('/api/anexos/:id', ({ db, params, res, cors }) => {
    const a = db.um('SELECT * FROM card_anexos WHERE id = ?', Number(params.id));
    const caminho = a && join(pastaAnexos(db), a.arquivo);
    if (!a || !existsSync(caminho)) throw naoEncontrado('Anexo');
    res.writeHead(200, {
      ...cors,
      'Content-Type': a.tipo,
      'Content-Length': a.tamanho,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(readFileSync(caminho));
  }, { arquivo: true });
  r.delete('/api/anexos/:id', ({ db, params, usuario }) => {
    const a = db.um('SELECT * FROM card_anexos WHERE id = ?', Number(params.id));
    if (!a) throw naoEncontrado('Anexo');
    rmSync(join(pastaAnexos(db), a.arquivo), { force: true });
    db.executar('DELETE FROM card_anexos WHERE id = ?', a.id);
    registrarEvento(db, a.card_id, 'anexo', `Anexo "${a.nome}" removido`, usuario.nome);
    return detalharCard(db, a.card_id);
  });
}
