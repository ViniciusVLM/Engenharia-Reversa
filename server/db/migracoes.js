/**
 * Migrações incrementais. O schema.sql é a versão 1; cada item abaixo leva o banco
 * à versão seguinte (controle por PRAGMA user_version). Nunca altere uma migração
 * já publicada — crie uma nova.
 */
export const MIGRACOES = [
  {
    versao: 2,
    descricao: 'Usuários e auditoria, gestão gerencial, alçadas, homologação e processos v2',
    sql: `
      ALTER TABLE usuarios ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1;

      CREATE TABLE auditoria (
        id         INTEGER PRIMARY KEY,
        usuario_id INTEGER,
        usuario    TEXT,
        metodo     TEXT NOT NULL,
        rota       TEXT NOT NULL,
        status     INTEGER NOT NULL,
        em         TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX idx_auditoria_em ON auditoria (em);

      CREATE TABLE centros_custo (
        id               INTEGER PRIMARY KEY,
        codigo           TEXT NOT NULL UNIQUE,
        nome             TEXT NOT NULL,
        orcamento_mensal INTEGER NOT NULL DEFAULT 0,
        ativo            INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE projetos (
        id              INTEGER PRIMARY KEY,
        codigo          TEXT NOT NULL UNIQUE,
        nome            TEXT NOT NULL,
        centro_custo_id INTEGER REFERENCES centros_custo(id),
        inicio          TEXT,
        fim             TEXT,
        orcamento       INTEGER NOT NULL DEFAULT 0,
        status          TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'encerrado'))
      );

      CREATE TABLE contas_contabeis (
        id     INTEGER PRIMARY KEY,
        codigo TEXT NOT NULL UNIQUE,
        nome   TEXT NOT NULL,
        tipo   TEXT NOT NULL CHECK (tipo IN ('receita', 'deducao', 'custo', 'despesa'))
      );

      ALTER TABLE departamentos ADD COLUMN centro_custo_id INTEGER REFERENCES centros_custo(id);
      ALTER TABLE produtos ADD COLUMN conta_contabil_id INTEGER REFERENCES contas_contabeis(id);
      ALTER TABLE parceiros ADD COLUMN homologacao TEXT NOT NULL DEFAULT 'homologado';

      ALTER TABLE titulos ADD COLUMN centro_custo_id INTEGER REFERENCES centros_custo(id);
      ALTER TABLE titulos ADD COLUMN projeto_id INTEGER REFERENCES projetos(id);
      ALTER TABLE titulos ADD COLUMN conta_contabil_id INTEGER REFERENCES contas_contabeis(id);
      ALTER TABLE titulos ADD COLUMN competencia TEXT;
      UPDATE titulos SET competencia = substr(vencimento, 1, 7);

      ALTER TABLE solicitacoes ADD COLUMN centro_custo_id INTEGER REFERENCES centros_custo(id);
      ALTER TABLE solicitacoes ADD COLUMN projeto_id INTEGER REFERENCES projetos(id);
      ALTER TABLE solicitacoes ADD COLUMN niveis INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE solicitacoes ADD COLUMN nivel_atual INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE pedidos ADD COLUMN centro_custo_id INTEGER REFERENCES centros_custo(id);
      ALTER TABLE pedidos ADD COLUMN projeto_id INTEGER REFERENCES projetos(id);

      CREATE TABLE aprovacoes (
        id             INTEGER PRIMARY KEY,
        solicitacao_id INTEGER NOT NULL REFERENCES solicitacoes(id) ON DELETE CASCADE,
        nivel          INTEGER NOT NULL,
        decisao        TEXT NOT NULL CHECK (decisao IN ('aprovada', 'reprovada')),
        usuario_id     INTEGER,
        usuario        TEXT NOT NULL,
        comentario     TEXT,
        em             TEXT NOT NULL DEFAULT (datetime('now'))
      );

      ALTER TABLE fases ADD COLUMN destinos TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE fases ADD COLUMN cancelamento INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE campos ADD COLUMN fase_id INTEGER REFERENCES fases(id) ON DELETE CASCADE;
      ALTER TABLE campos ADD COLUMN condicao TEXT;
      ALTER TABLE automacoes ADD COLUMN condicao TEXT;

      CREATE TABLE card_anexos (
        id      INTEGER PRIMARY KEY,
        card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        nome    TEXT NOT NULL,
        tipo    TEXT NOT NULL,
        tamanho INTEGER NOT NULL,
        arquivo TEXT NOT NULL,
        usuario TEXT,
        em      TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE card_checklist (
        id      INTEGER PRIMARY KEY,
        card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        texto   TEXT NOT NULL,
        feito   INTEGER NOT NULL DEFAULT 0,
        ordem   INTEGER NOT NULL DEFAULT 0
      );
    `,
  },
];
