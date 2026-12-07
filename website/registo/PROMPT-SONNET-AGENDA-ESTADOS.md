# Prompt para o Sonnet: agenda com datas, bolhas por marcar e menos passos entre estados

Pedido do dono a 07/12/2026: «gostei do que vi mas há muitos processos entre fases de pedidos; o fluxograma está a
funcionar e as permissões estão bem pensadas; agora otimizar um pouco a UX e retirar passos para facilitar a
transferência entre estados dos pedidos; a agenda ainda não tem data, é preciso tratar disso também, e pensar uma lógica
para aparecerem apenas os pedidos agendados e deixar em bolha por baixo para arrastar e mais tarde voltar para confirmar
a data; testar as funcionalidades internas e acelerar processos».

## Contexto

- Repositório /home/user/MDM, ramo `ccr-8b5f8c4c-nu3pb2` (já atualizado com o `main`, que está no ar em
  https://www.mdmassist.pt/registo/). O registo é `website/registo/index.html` (uma página só) e o SQL está em
  `website/registo/supabase/`. Lê primeiro `website/registo/AGENTES.md`, `LEIA-ME.md` e `PLANO-IMPLEMENTACAO.md`.
- Testes de browser: `website/tests/registo-*.mjs`, com ajudantes em `website/tests/registo/` (Postgres local e stub do
  Supabase). Para não chocar com outros processos, corre sempre com a tua base:
  `MDM_PG_DIR=/var/tmp/mdm-sonnet-pg MDM_PG_PORT=54511 website/tests/registo/correr.sh` (suite completa) ou
  `... node website/tests/registo-agenda.mjs` (uma suite, depois de `node website/tests/registo/bd.mjs arranca` com as
  mesmas variáveis).
- Verificações obrigatórias antes de cada commit: a suite completa com 0 falhadas, `python3 website/build.py --check` e
  `python3 website/publica.py && rm -rf website/public`.
- Papéis: «chefe» (aparece como Admin), «escritorio» e «tecnico» (`souTecnico()`). O técnico não vê valores nem
  faturação, não orçamenta nem apaga, e não arrasta na agenda. Não mexer nestas regras.

## Regras que não se quebram

- Texto da página, comentários e commits em português de Portugal. Nunca usar travessões (os caracteres en dash e em
  dash) em nada do que escreves.
- Nunca enfraquecer nem apagar testes existentes. Se um comportamento muda por este pedido, o teste muda para o novo
  comportamento com a mesma força ou mais, e o commit diz porquê.
- Cada mudança com um teste que falha antes e passa depois.
- Nunca dados de clientes verdadeiros no repositório. Nunca aplicar SQL no projeto Supabase real: se for preciso SQL,
  escreve um ficheiro novo idempotente em `website/registo/supabase/`, junta-o a `SQL_PRODUCAO` em
  `website/tests/registo/bd.mjs` e diz no relatório que falta aplicar (o dono autoriza).
- O registo nunca envia nada ao cliente: só rascunhos.
- Sem janelas do browser novas (`confirm`, `alert`, `prompt`): confirmações dentro da página, com «Desfazer» quando der.
- Não mexer em credenciais.

## O que fazer

### 1. A agenda mostra as datas

Hoje a agenda não deixa ver claramente em que dia se está. Verifica no browser (1366x768 e iPad 1024x768) e corrige:
- o cabeçalho diz a semana ou o dia à vista com datas («Semana de 7 a 11 de dezembro de 2026»);
- cada coluna tem o dia da semana e a data («seg 07/12»), com o dia de hoje destacado;
- setas «semana anterior» e «semana seguinte», «Hoje», e escolher uma data (campo de data) para saltar para essa semana;
- no telemóvel ou ecrã estreito, a vista de um dia com a data no cimo.
Teste: em `registo-agenda.mjs` (secção nova), com o relógio do browser parado, as datas certas aparecem nos cabeçalhos,
as setas e o «Hoje» mudam a semana, e o campo de data salta para a semana certa.

### 2. Só os pedidos marcados na grelha; os por marcar em bolhas por baixo

- A grelha da agenda mostra apenas marcações com data e hora.
- Por baixo da grelha, uma faixa de «bolhas» com os pedidos que precisam de visita ou obra e ainda não têm data (os de
  «Visita por marcar», «Instalação por marcar» e afins: confirma no código quais são, a partir da lista «Por marcar»
  que já existe na tarefa 4.1). Cada bolha: cliente, localidade, tipo e prioridade, pequena, com a cor do estado.
- Arrastar uma bolha para uma vaga de um técnico (rato e toque; também tocar na bolha e depois na vaga) marca pela
  `agenda_marcar` que já existe, com a confirmação na página. Ausências e feriados continuam a recusar.
- **Data por confirmar:** ao largar, a confirmação deixa escolher «Marcar» ou «Marcar como provisória (confirmar com o
  cliente)». A provisória aparece na grelha com um aspeto distinto (tracejado e «?»), e numa lista «Por confirmar» por
  cima das bolhas; um toque em «Confirmar data» passa-a a firme, e arrastá-la de volta para a faixa das bolhas desmarca
  (com «Desfazer»). Vê se `marcacoes` já tem um estado que sirva (por exemplo «por confirmar») antes de criar SQL; se
  for preciso, SQL idempotente em ficheiro novo, como dito acima.
- O técnico vê a grelha e as suas marcações, mas não as bolhas nem as provisórias de outros, e não arrasta.
Teste: suite nova `website/tests/registo-agenda-bolhas.mjs`: a grelha só tem marcados; as bolhas aparecem por baixo;
arrastar e tocar-tocar marcam; a provisória aparece tracejada e na lista «Por confirmar»; confirmar passa a firme;
arrastar para a faixa desmarca e «Desfazer» repõe; o técnico não vê bolhas nem arrasta; sem rede nada se perde.

### 3. Menos passos entre estados do pedido

Mede primeiro, depois corta. Percorre como uma secretária cansada no iPad cada mudança de estado do fluxo (Novo, Visita
por marcar, Visita marcada, Orçamento por fazer, Orçamento enviado, Adjudicado, Instalação marcada, Em execução, Por
faturar, Faturado, Resolvido, Perdido, Pausa): quantos toques, quantos ecrãs, quantas perguntas. Depois:
- o passo seguinte mais provável num só toque a partir da linha da Tabela, do cartão do Quadro e da ficha, com
  «Desfazer» (já existe «Desfazer» nalguns passos: generaliza);
- não pedir no formulário de transição o que a página já sabe (datas de hoje, dono atual, técnico da marcação, valor da
  folha); só pedir o que falta;
- marcar a visita a partir de «Visita por marcar» leva às bolhas da agenda, e largar a bolha muda o estado sozinho;
- arrastar no Quadro entre colunas continua a funcionar e respeita os papéis.
Não mudes o desenho do fluxograma nem as permissões. Teste: estende `website/tests/registo-poucos-toques.mjs` com a
contagem de toques de cada transição, antes e depois, e um limite que falha se voltar a subir.

### 4. Testar as funcionalidades internas

Corre a suite completa e, no browser, percorre os ecrãs do escritório e do técnico à procura de erros de JavaScript,
botões que não fazem nada, textos cortados e alvos pequenos no iPad. Corrige o que for real, com teste.

### 5. Plano

Atualiza `website/registo/PLANO-IMPLEMENTACAO.md`: 4.5 «Feita (pedido n.º 86, junto a 07/12/2026)»; 1.1 «Código feito
(pedidos n.º 85 e 86); faltam as contas dos técnicos e do Luis Martins»; e uma tarefa nova 4.6 com este pedido.

## Como entregar

- Commits pequenos, um por parte (1 a 4), cada um com as três verificações a passar e a terminar com:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01KTRXyoq6oRHPwo1cWkBTxr
  ```
- `git push -u origin ccr-8b5f8c4c-nu3pb2` no fim (repete até 4 vezes se a rede falhar). Não juntes nada ao `main`.
- Relatório final curto: o que fizeste em cada parte, contagem de toques antes e depois por transição, suites e
  resultados, SQL que falta aplicar (se houver), e o que ficou por fazer e porquê.
