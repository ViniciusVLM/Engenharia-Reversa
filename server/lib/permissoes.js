import { ErroHttp } from './http.js';

export const PERFIS = {
  admin: 'Administrador',
  diretor: 'Diretoria',
  gestor: 'Gestor',
  operador: 'Operador',
};

/**
 * Matriz de permissões por ação. Ações não listadas são liberadas a todos os usuários logados.
 * Mantida num único lugar para ser exibida também na tela de usuários.
 */
export const PERMISSOES = {
  aprovar_nivel_1: { rotulo: 'Aprovar compras (nível 1)', perfis: ['admin', 'diretor', 'gestor'] },
  aprovar_nivel_2: { rotulo: 'Aprovar compras (nível 2)', perfis: ['admin', 'diretor'] },
  homologar_fornecedor: { rotulo: 'Homologar e bloquear fornecedores', perfis: ['admin', 'diretor', 'gestor'] },
  ver_salarios: { rotulo: 'Ver salários e folha', perfis: ['admin', 'diretor', 'gestor'] },
  fechar_folha: { rotulo: 'Calcular, fechar e reabrir folha', perfis: ['admin', 'diretor'] },
  fechar_apuracao: { rotulo: 'Fechar apuração fiscal', perfis: ['admin', 'diretor'] },
  configurar_processos: { rotulo: 'Criar e configurar processos', perfis: ['admin', 'gestor'] },
  gerencial: { rotulo: 'Ver orçamento e DRE gerencial', perfis: ['admin', 'diretor', 'gestor'] },
  editar_cadastros_gerenciais: { rotulo: 'Editar centros de custo, projetos e plano de contas', perfis: ['admin', 'diretor'] },
  administrar: { rotulo: 'Gerenciar usuários, alçadas e ver auditoria', perfis: ['admin'] },
};

export const pode = (usuario, acao) => !!usuario && (PERMISSOES[acao]?.perfis.includes(usuario.perfil) ?? true);

export function exigir(usuario, acao) {
  if (!pode(usuario, acao)) {
    throw new ErroHttp(403, `Seu perfil (${PERFIS[usuario?.perfil] ?? 'sem perfil'}) não permite: ${PERMISSOES[acao].rotulo.toLowerCase()}.`);
  }
}

export const permissoesDo = (perfil) => Object.keys(PERMISSOES).filter((a) => PERMISSOES[a].perfis.includes(perfil));
