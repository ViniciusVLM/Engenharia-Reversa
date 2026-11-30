# Alicerce ERP

Um ERP com **motor de processos em kanban** e quatro módulos integrados: **Compras, RH, Financeiro e Fiscal**. Funciona no **navegador** e como **aplicativo instalável** (PWA). Os dois usam a mesma API e o mesmo login.

Este é um projeto de estudo de **engenharia reversa**: a ideia foi entender como ferramentas como Pipefy (processos) e TOTVS (ERP) se organizam e reconstruir o essencial do zero, com nome e código próprios. Não é afiliado a nenhuma dessas empresas.

> Ambiente de demonstração: todos os dados (empresa, pessoas, CNPJs, valores) são fictícios.

## O que ele faz

**Processos (estilo Pipefy).** Quadros kanban com fases, campos personalizados (texto, valor, data, lista, produto, fornecedor, centro de custo, projeto, conta contábil...), **formulários por fase** (ex.: parecer obrigatório para sair da aprovação), **campos condicionais** (só aparecem conforme outra resposta), **regras de movimentação** (de qual fase o card pode ir para qual), checklist, anexos, impressão em PDF, histórico e **automações com condição**: quando um card entra numa fase, o sistema cria um registro em outro módulo ou move o card sozinho (ex.: "sem análise jurídica, pula o Jurídico").

| Processo de exemplo | Quando o card chega em... | A automação... |
|---|---|---|
| Admissão de jovens talentos | Admitido | admite o colaborador no **RH** |
| Requisições internas | Aprovada | cria uma solicitação em **Compras** |
| Contratos de serviços | Ativo | lança uma conta a pagar no **Financeiro** |
| Pedidos de serviço | Jurídico | se não precisa de jurídico, **move** para Programação de pagamento, que lança a conta a pagar com centro de custo e projeto |

**Compras.** Solicitação → aprovação **por alçada de valor** (gestor; acima do limite, gestor e diretoria, com segregação de funções: quem aprovou um nível não aprova o outro) → pedido de compra (só para **fornecedor homologado**, com preço negociado e condição 30/60/90) → recebimento. Centro de custo e projeto acompanham a compra até a conta a pagar.

**Fiscal.** NF de entrada (gerada pelo recebimento) e NF de venda com cálculo de ICMS, IPI, PIS e COFINS, CFOP automático (dentro/fora do estado), prévia dos tributos antes de emitir, cancelamento e **apuração mensal** (débitos − créditos, com crédito transportado para o mês seguinte). A apuração fechada vira guias no Financeiro.

**Financeiro.** Contas a pagar e a receber (manuais ou geradas pelos outros módulos), parcelamento, baixa e estorno com movimento bancário, contas bancárias com extrato e **fluxo de caixa projetado**.

**Gerencial.** Centros de custo com orçamento mensal, projetos com orçamento total e plano de contas. Relatórios de **orçamento x realizado** por centro de custo, acompanhamento de projetos e **DRE gerencial** por competência, alimentados automaticamente por compras, vendas, folha e impostos.

**Usuários e controle.** Perfis (administrador, diretoria, gestor, operador) com permissões checadas pela API em toda chamada; **auditoria** de toda alteração e de toda tentativa recusada; **central de pendências** com o que espera por você (aprovações da sua alçada, cards atrasados, contratos de aprendiz terminando, orçamento estourado); **busca global** (Ctrl+K) em cards, pedidos, notas, pessoas e fornecedores.

**RH.** Colaboradores **CLT, jovens aprendizes e estagiários**, com as regras de cada vínculo: contrato de aprendizagem/estágio com término obrigatório e limite de 2 anos, alerta de contratos terminando, e **folha de pagamento** com INSS progressivo, IRRF (incluindo a redução de 2026), FGTS de 8% (CLT) ou 2% (aprendiz), salário proporcional em admissão/desligamento e memória de cálculo de cada holerite. Fechar a folha lança salários, FGTS, INSS e IRRF no Financeiro.

### Como os módulos conversam

```
 Processo (card) ──automação──► Compras / RH / Financeiro

 Solicitação ─► Pedido ─► Recebimento ─┬─► NF de entrada (Fiscal) ─► crédito de impostos
                                       ├─► Estoque +
                                       └─► Contas a pagar (Financeiro)

 NF de venda (Fiscal) ─┬─► Estoque −
                       ├─► Contas a receber (Financeiro)
                       └─► débito de impostos ─► Apuração ─► Guias a pagar (Financeiro)

 Folha (RH) ─► Salários, FGTS, INSS e IRRF a pagar (Financeiro)
```

Cada passo que mexe em mais de um módulo roda numa **transação**: ou tudo é gravado, ou nada.

## Identidade visual

O visual imita material impresso em risografia: fundo de papel quente com textura de grão, tinta escura para a estrutura e uma cor de impressão para cada módulo (Processos coral, Compras mostarda, Financeiro verde, Fiscal azul, RH rosa, Gerencial violeta, Cadastros petróleo). As ilustrações são SVGs desenhados à mão em `web/js/ilustracoes.js`, com duas tintas sobrepostas, meio-tom e contorno levemente fora de registro, e mudam de cor conforme o módulo. Títulos em Bricolage Grotesque, texto em Instrument Sans e códigos em IBM Plex Mono. Todas as cores de texto passam no contraste AA nos temas claro e escuro.

## Rodar

Requer **Node.js 22.13 ou mais novo**. Não há dependências para instalar.

```bash
npm start
```

Abra `http://localhost:3000`. A tela de login tem quatro usuários de demonstração, todos com a senha `alicerce123`: `admin@`, `diretoria@`, `gestor@` e `operador@alicerce.dev`. Troque de perfil para ver as permissões e as alçadas funcionando. No primeiro início o banco é criado em `dados/alicerce.db` com uma empresa de demonstração e cerca de dois meses de movimento.

```bash
npm run reset   # apaga o banco e recria a demonstração
npm test        # testes de regras, fluxos completos pela API, permissões e migração
npm run dev     # reinicia o servidor ao salvar arquivos
```

Variáveis de ambiente opcionais: `PORT`, `HOST`, `ALICERCE_BANCO` (caminho do banco), `ALICERCE_SEGREDO` (segredo dos tokens), `ALICERCE_CORS_ORIGEM` e `ALICERCE_SEM_DEMO=1` (não cria a demonstração).

## Usar como aplicativo

O front-end é um PWA, ou seja, pode ser instalado:

- **Celular na mesma rede:** rode `npm start`. O terminal mostra o endereço da rede local (ex.: `http://192.168.0.10:3000`). Abra esse endereço no celular.
- **Android/Chrome:** menu ⋮ → *Instalar app*. **iPhone/Safari:** Compartilhar → *Adicionar à Tela de Início*.
- **Outro servidor:** na tela de login, *Conectar a outro servidor* aponta o app para qualquer instância da API. A API aceita CORS com token Bearer, então um app nativo (React Native, Flutter, Capacitor) também pode consumi-la.

O app instalado abre em tela cheia, tem navegação inferior no celular e carrega a interface mesmo sem rede. Os dados sempre vêm do servidor e não ficam em cache no aparelho.

## Estrutura

```
server/
  index.js            sobe o servidor e cria a demonstração no primeiro uso
  app.js              HTTP: API REST em /api + arquivos do front-end
  lib/                banco (SQLite nativo do Node), roteador, autenticação, validação, datas
  dominio/            regras puras: tabelas INSS/IRRF, cálculo de folha e de impostos
  modulos/            cadastros, compras, fiscal, financeiro, rh, processos, painel
  db/schema.sql       modelo de dados v1 (valores em centavos)
  db/migracoes.js     migrações incrementais (bancos antigos são atualizados ao abrir)
  db/seed.js          empresa de demonstração
web/
  index.html, sw.js, manifest.webmanifest   casca do PWA
  js/app.js           rotas e layout · js/api.js cliente da API · js/ui.js componentes
  js/views/           uma tela por módulo
test/                 node:test — regras e fluxos ponta a ponta
```

Decisões de projeto:

- **Sem dependências.** O backend usa só a biblioteca padrão do Node (`node:http`, `node:sqlite`, `node:crypto`) e o front-end é JavaScript puro, sem framework e sem build.
- **Dinheiro em centavos** (inteiros) para não haver erro de arredondamento de ponto flutuante.
- **Regras de negócio isoladas em `server/dominio/`**: funções puras, fáceis de testar e de atualizar quando a legislação muda.
- **Autenticação** com senha em `scrypt` e token assinado (HMAC-SHA256), sem estado no servidor.

## Limites conhecidos (importante)

O projeto é demonstrativo e **não substitui um ERP homologado**:

- **Notas fiscais são simuladas.** Não há transmissão à SEFAZ, certificado digital nem XML/DANFE oficiais. A chave de acesso é gerada localmente.
- **Cálculo fiscal simplificado.** Considera regime não cumulativo, ICMS interestadual fixo de 12% e ICMS excluído da base de PIS/COFINS. Ficam de fora: substituição tributária, DIFAL, FCP, benefícios fiscais, Simples Nacional e os novos IBS/CBS da reforma tributária.
- **Folha simplificada.** Ficam de fora: férias, 13º, rescisão, horas extras, INSS patronal, eSocial e feriados no cálculo do 5º dia útil.
- **Tabelas de INSS/IRRF** estão em `server/dominio/tabelas.js` como valores de referência para 2025 e 2026. **Confira com a contabilidade** antes de qualquer uso real.
- **Permissões por perfil fixo.** Os quatro perfis têm permissões definidas em `server/lib/permissoes.js`. Ainda não há perfis personalizados nem restrição por departamento.

## Próximos passos

Assistente com IA (perguntas sobre os dados e lançamento a partir de PDF de nota ou boleto), formulário público que cria card, notificações push no celular, cota legal de aprendizes, férias e 13º no RH, conciliação bancária (OFX) e exportação de relatórios.

## Licença

MIT
