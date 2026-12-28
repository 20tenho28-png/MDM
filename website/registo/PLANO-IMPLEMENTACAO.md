# Plano de implementação do registo (90 dias), para pessoas e para agentes

Este ficheiro é a lista de tarefas de código do plano de 90 dias e o estado de cada uma. Uma sessão nova (uma pessoa ou um agente) lê primeiro o `LEIA-ME.md`, depois este ficheiro e depois o `AGENTES.md`, que diz passo a passo como se escolhe, entrega, revê e propõe uma tarefa. As regras abaixo são o resumo; no pormenor manda o `AGENTES.md`. O `PLANO-MELHORIAS.md` continua a ser o mapa geral dos módulos; este é o que se faz agora e por que ordem.

Não entram aqui dados de clientes, preços nem credenciais. Este ficheiro não é publicado no site (`publica.py`, `NAO_PUBLICAR`).

## Decisões do dono (29/11/2026)

- A faturação e todos os documentos com preços saem de um programa certificado ligado por API. O registo não emite documentos fiscais.
- Nenhuma alteração entra em produção sem o OK do dono. O agente deixa o pedido de alteração pronto, com os testes a passar e revisto; quem junta ao ramo principal é o dono.
- 30/11/2026: junta-se quando está verde. O dono autoriza a sessão a juntar sozinha um pedido de alteração de uma tarefa do plano quando cumpre todas as condições da secção 11 do `AGENTES.md`; avisa o dono por notificação a cada junção. Substitui a decisão anterior. Continua a ser do dono o que está em «O que nunca é automático».
- Os agentes trabalham três noites por semana, mais um planeamento semanal.
- As tarefas agendadas só se ligam depois de a tarefa 0.1 estar feita. Sem testes de browser, nenhuma alteração automática é segura.
- Logo que a 0.1 esteja feita e revista, ligam-se as tarefas agendadas com troca automática de nível: cada tarefa corre no nível mais barato que a consegue fazer e só sobe pela regra 2.
- O aspeto e o uso seguem o monday.com e o Odoo: limpo, simples, fácil para quem não é técnico.
- 30/11/2026: o iPad antigo (iOS 12) deixa de ser suportado. O alvo são os browsers atuais em iPad e computador.
- 30/11/2026: o dono tem pouco tempo para perguntas. As sessões decidem sozinhas o que se pode desfazer e dizem-no; perguntam só o que não se pode (secção 9 do `AGENTES.md`). As notificações mantêm-se.
- 30/11/2026: as sessões usam o conjunto completo de skills do Superpowers que está em `.claude/skills/`, da forma que a secção 14 do `AGENTES.md` diz.
- 30/11/2026: piloto automático. As tarefas que não precisam de nada do dono avançam já, sem esperar pela 1.4 nem pelo número da fase anterior: 2.1, 2.3, 2.5 e 3.3, testadas contra respostas simuladas do programa de faturação. Quando chegarem as credenciais, a 1.4 confirma tudo contra o programa verdadeiro.
- 01/12/2026: a sessão aplica sozinha no projeto real o SQL de um pedido de alteração revisto e com as verificações verdes, incluindo o que apaga ou muda dados; confirma o resultado com uma consulta e avisa o dono. O plano do Supabase é o gratuito, sem cópias automáticas: antes de SQL que apaga ou muda dados, a sessão guarda uma cópia das linhas afetadas. Substitui a regra de pedir aprovação a cada alteração.
- 01/12/2026: o programa de faturação (TOConline) e a contabilidade ficam parados por agora. As tarefas 1.4, 2.2 e 3.4 passam a «Em pausa», a função da 2.1 fica no repositório sem ser publicada, e os pontos fiscais e o pedido de credenciais ao contabilista saem da lista do dono. Não se pergunta por eles até o dono os retomar.
- Primeiro usa-se o registo, depois constrói-se mais. Nada fora desta lista durante os 90 dias.

## Níveis

| Nível | Papel | Faz |
| --- | --- | --- |
| 3 | Planeia | Uma vez por semana: revê este ficheiro, reordena pelo que ficou feito ou bloqueado, escreve o relatório para o dono |
| 2 | Distribui e revê | Parte a tarefa em passos com critério de aceitação, escolhe o nível que executa, revê cada alteração antes de a propor ao dono |
| 1 | Executa | Tarefas médias: código e testes num ramo próprio |
| 0 | Executa | Tarefas simples: textos, configuração, correções pequenas |

Que modelo ocupa cada nível decide-se nas tarefas agendadas, não aqui.

## Regras

1. Cada tarefa começa no nível mais baixo que a consegue fazer (coluna «Nível inicial»).
2. Se o critério de aceitação falhar duas vezes, a tarefa sobe um nível e a razão fica escrita na linha da tarefa.
3. Quem revê está sempre um nível acima de quem executou.
4. Se falhar no nível 3, a tarefa fica «Bloqueada» com a razão e passa para a lista do dono. Não se tenta outra vez sozinha.
5. Uma tarefa de cada vez por sessão. Um ramo e um pedido de alteração por tarefa, em rascunho.
6. Antes de propor: `python3 website/build.py --check`, `python3 website/publica.py` e os testes de browser do registo, todos a passar.
7. Ao acabar, a sessão muda o estado da tarefa neste ficheiro, no mesmo pedido de alteração.
8. Interface: um ecrã por função e uma ação principal por linha; listas e quadros ao estilo do monday.com e do Odoo, com muito espaço, poucas cores e texto curto; o que é secundário fica em «⋯» ou em «Mais». Reutilizam-se os componentes que o registo já tem (Tabela, Quadro, cartões) antes de criar outros. Qualquer ecrã novo ou mudado leva capturas de antes e depois no pedido de alteração, em computador e em iPad.

## O que nunca é automático

- SQL no projeto real que não venha de um pedido de alteração revisto e com as verificações verdes.
- Credenciais do programa de faturação e logins da equipa: nunca no código, nos testes nem neste repositório.
- Documentos fiscais reais: os testes fazem-se com respostas simuladas ou numa empresa de teste.
- Mensagens a clientes: o sistema só prepara rascunhos.
- Apagar dados.
- Juntar ao ramo principal um pedido de alteração que não cumpra as condições da secção 11 do `AGENTES.md` (por exemplo, um que traga SQL ainda por aplicar no projeto real).

## Tarefas

Estados: Por fazer, Em curso, Em revisão, Feita, Bloqueada (com a razão).

| N.º | Tarefa | Nível inicial | Critério de aceitação | Precisa do dono | Estado |
| --- | --- | --- | --- | --- | --- |
| 0.1 | Repor os testes de browser do registo no repositório, com dados inventados | 2 | Um só comando corre tudo; correm no CI; apanham um erro posto de propósito | Não | Feita (pedido n.º 62, junto a 30/11/2026) |
| 0.2 | Cópia semanal da base de dados para a Drive | 1 | Um ficheiro novo por semana e uma reposição testada | Plano pago da base de dados | Código feito (pedido n.º 89): cópia semanal dentro da base (`copias.sql`), ficheiro guardado pelo Admin no computador e reposição testada (`REPOR.md`). Substitui a cópia para a Drive, que pedia o plano pago. Falta publicar e aplicar o SQL |
| 0.3 | Retirar o suporte ao iPad antigo: tirar do `build.py --check` as proibições do iOS 12, tirar o bloco SEM-GAP e o teste que o ativa, atualizar o `LEIA-ME.md` | 1 | Os testes de browser passam; a página fica igual em Safari e Chrome atuais (capturas de antes e depois) | Não | Feita (pedido n.º 63, junto a 30/11/2026) |
| 1.1 | Logins e papéis do escritório e dos técnicos | 0 | Cada pessoa entra e vê o seu ecrã | Nomes e emails | Código feito (pedidos n.º 85 e 86); faltam as contas dos técnicos e do Luis Martins. Papéis Admin (o antigo «chefe»), escritório e técnico; `papeis.sql` e `relatorios.sql` aplicados no projeto real a 06/12/2026 e confirmados. Três contas de Admin criadas a 30/11/2026; faltam o email do Luis Martins (escritório) e os nomes e emails dos técnicos |
| 1.2 | Importar do Excel as folhas de obra abertas, os orçamentos por decidir e os PAT em curso | 1 | As contagens do registo batem com as do Excel | Rever a lista antes de importar | Feita (pedido n.º 64, junto a 30/11/2026) |
| 1.3 | Relatório semanal de controlo: números emitidos no Excel contra pedidos do registo | 1 | Sai todas as semanas a percentagem de pedidos novos que estão no registo com dono, próxima ação e data | Não | Feita (pedido n.º 67, junto a 30/11/2026) |
| 1.4 | Teste da API do programa de faturação: cliente, orçamento, fatura com adiantamento, recibo, guia de transporte | 2 | Os cinco documentos criados numa empresa de teste, ou a lista dos que a API não cria | Credenciais | Em pausa: faturação e contabilidade paradas por decisão do dono (01/12/2026) |
| 2.1 | Ligação ao programa de faturação num servidor (função), com renovação do acesso e tratamento de erros | 2 | Testes com respostas simuladas; nenhuma credencial no código | Não | Feita contra respostas simuladas (pedido n.º 73, junto a 01/12/2026; SQL aplicado); falta a confirmação da 1.4 e publicar a função |
| 2.2 | Botão «Faturar» a partir da folha de obra | 1 | Folha concluída gera a fatura sem reescrever; sem rede fica em «Por faturar» | Não | Em pausa: faturação e contabilidade paradas por decisão do dono (01/12/2026) |
| 2.3 | Folha de obra: orçamento e PAT escolhidos de lista, estado em lista fechada, data de execução, n.º da fatura | 1 | Não se grava uma folha com um orçamento que não existe | Não | Feita (pedido n.º 72, junto a 30/11/2026) |
| 2.4 | Campos de gases fluorados no relatório de intervenção e no equipamento | 1 | Cada equipamento do relatório tem um campo de nota «Carga adicional ou deteção de fuga», que nunca bloqueia nada, vai para o histórico da ficha e, quando preenchido, para o PDF do cliente | Não | Feita, simplificada por decisão do dono (05/12/2026): só uma nota por equipamento (carga adicional ou deteção de fuga); sem cálculo de t CO2e nem bloqueios |
| 2.5 | Guardar o PDF do relatório e preparar o envio ao cliente | 1 | O PDF abre a partir do pedido; o envio fica em rascunho | Não | Feita (pedido n.º 73, junto a 01/12/2026; SQL aplicado) |
| 3.1 | Técnicos, faltas e férias na agenda | 1 | A sugestão de horas não marca em dias de ausência | Horários e ausências | Feita (pedido n.º 80, junto a 04/12/2026; `agenda.sql` aplicado no projeto real e confirmado): ausências, feriados e dias e almoço por técnico; faltam os horários e as ausências verdadeiras, que o escritório põe na agenda |
| 3.2 | Lista de contratos e visitas do ano geradas | 2 | Cada contrato tem as visitas do ano na agenda | Autorizar a leitura dos contratos | Feita com dados inventados (pedido n.º 80, junto a 04/12/2026; `contratos.sql` aplicado no projeto real e confirmado): Agenda › Contratos e as visitas do ano; os contratos verdadeiros esperam a autorização da leitura |
| 3.3 | Ficha de equipamento criada a partir do relatório | 1 | Um toque cria a ficha com marca, modelo, série e gás | Não | Feita (pedido n.º 71, junto a 30/11/2026) |
| 3.4 | Valores por receber por idade e lembretes em rascunho | 1 | Os totais batem com o programa de faturação | Não | Em pausa: faturação e contabilidade paradas por decisão do dono (01/12/2026) |
| 4.1 | Calendário interativo: arrastar os pedidos de «Por marcar» e as marcações para as vagas dos técnicos, com confirmação, cores por estado e legenda | 2 | Arrastar (rato e toque) e tocar no pedido e depois na vaga marcam e remarcam pela `agenda_marcar`; cancelar não grava; ausências e feriados não aceitam; o técnico não arrasta; sem rede nada se perde (`registo-agenda`, secção 17) | Não | Feita (pedido n.º 84, junto a 06/12/2026; SQL aplicado no projeto real e confirmado) |
| 4.2 | Folha de obra a partir da visita e ecrã «Hoje» do técnico: «Começar» em cada marcação abre o relatório de intervenção ou a folha de obra já preenchidos e ligados à marcação («Continuar» a segunda vez), «Cheguei» no histórico, «Em curso» e «Feita» à vista, e «O meu dia» simples para iPhone e iPad | 2 | Começar abre o documento certo preenchido e ligado; a segunda vez diz «Continuar»; «Cheguei» regista no histórico; o Hoje do técnico mostra só as dele, por hora; funciona sem rede; alvos de 44 px (`registo-hoje-tecnico`) | Não | Feita (pedido n.º 84, junto a 06/12/2026; SQL aplicado no projeto real e confirmado) |
| 4.3 | Caixa única de leads: Hoje › Leads com todas as leads sem decisão (Novo, Visita por marcar, orçamento à espera, pausa do cliente), origem e canal, entrada, último contacto e canal, dono, próxima ação e sinais, ordem por urgência, contadores e filtros, uma ação principal por linha e o alerta «Cliente sem resposta» com os dias | 2 | Mostra todas as leads sem decisão e nenhuma fechada; ordem por urgência; filtros e contadores; a ação principal certa por situação (rascunho ou ligação do canal de origem, agenda da 4.1, «Mudar»), nada enviado sozinho; o técnico não vê o ecrã; sem rede com a cópia do aparelho (`registo-leads`) | Não | Feita (pedido n.º 84, junto a 06/12/2026; SQL aplicado no projeto real e confirmado) |
| 4.4 | WhatsApp Business Cloud API, só a entrada de mensagens: a função `whatsapp-entrada` do Netlify (verificação e assinatura da Meta) entrega cada mensagem a `mensagem_whatsapp` (`whatsapp.sql`); telefone com pedido aberto junta-se ao histórico, regista o contacto e põe «Responder no WhatsApp» para hoje; telefone novo cria o pedido; sinal «Mensagem nova no WhatsApp» na caixa de leads e «Responder» pela ligação `wa.me`; o registo nunca envia | 2 | Testes com respostas simuladas (verificação, assinatura, sem variáveis, várias mensagens, nova tentativa sem duplicar) e com a base de dados de teste e a página (`registo-whatsapp`); nada enviado | Conta Meta Business, número, app, variáveis de ambiente no Netlify e chave em `segredos` (passos no `LEIA-ME.md`) | Código feito (pedido n.º 84, junto a 06/12/2026; `whatsapp.sql` aplicado no projeto real e confirmado); à espera da configuração da Meta pelo dono |
| 1.5 | Tirar os valores em euros do pedido (`pedidos.dados`: valor, fatura, linhas do orçamento, custos da folha de obra, colunas `fatura_*`, vistas e rascunhos dos seguimentos) para uma tabela que só o Admin e o escritório leem, sem estragar a gravação, a sincronização nem a fila sem rede | 2 | Com a sessão de um técnico, a API não devolve nenhum valor em euros; o Admin e o escritório gravam e leem como antes, também sem rede; cópia das linhas antes de mudar dados no projeto real | Confirmar antes de mover os dados no projeto real | Código feito (pedido n.º 89, `valores.sql`): sem mover dados, o técnico passa a ler por um caminho próprio sem valores, e a base repõe-nos quando ele grava. Volta-se atrás só com SQL. Falta publicar e aplicar o SQL |
| 4.5 | Menos toques para o secretário e o técnico: a folha de obra abre num toque a partir de qualquer cartão com visita, e as tarefas do dia a dia fazem-se sem passos repetidos nem segundas consultas | 2 | Contagem de toques antes e depois para cada tarefa, com um teste que falha se voltarem a subir (`registo-poucos-toques`) | Não | Feita (pedido n.º 86, junto a 07/12/2026) |
| 4.6 | Agenda com datas, bolhas por marcar e menos passos entre estados (pedido do dono de 07/12/2026: «há muitos processos entre fases de pedidos»; «a agenda ainda não tem data»; pedidos agendados na grelha e os por marcar em bolha por baixo, para arrastar e confirmar a data mais tarde): (1) a agenda diz a semana e o dia com datas, com «Hoje», setas e campo de data; (2) a grelha só tem marcações, os pedidos por marcar são bolhas por baixo, e uma data pode ficar provisória («Por confirmar», `agenda-provisoria.sql`), confirmar-se num toque ou desmarcar-se arrastando de volta para a faixa; (3) o passo seguinte do pedido num só toque, com «Desfazer», a partir da Tabela, do Quadro e da ficha; (4) varrer os ecrãs do escritório e do técnico à procura de erros (sem erros de JavaScript nem texto cortado; alvos pequenos no iPad corrigidos, `registo-ipad` secção 14); (5) vista de mês (pedido do dono de 08/12/2026: «a agenda não devia ter um calendário?»): seletor «Semana» | «Mês» («Dia» | «Mês» no telemóvel) guardado no aparelho, calendário de segunda a domingo com as marcações do dia em etiquetas (cor, ícone e aspeto do estado, até 3 e «+N»), feriados e ausências assinalados, tocar no dia abre a semana (com uma bolha escolhida, com as vagas acesas), o técnico só vê as dele, e um mês fora das semanas lidas pede o intervalo à vista da grelha, sem SQL novo | 2 | Datas e setas certas em 1366x768, iPad e telemóvel (`registo-agenda`, secção 18); bolhas, provisória, confirmar e desmarcar com «Desfazer», técnico sem bolhas nem provisórias de outros (`registo-agenda-bolhas`); o mês, com o relógio parado, dias e colunas, hoje, setas, «Hoje», «Ir para», firme e provisória, «+N», tocar no dia, escolha guardada, técnico só com as dele, sem rede (`registo-agenda-mes`); contagem de toques de cada mudança de estado, antes e depois, com limite que falha se voltar a subir (`registo-poucos-toques`) | `agenda-provisoria.sql` por aplicar no projeto real (o dono autoriza) | Feita (pedido n.º 87, junto a 09/12/2026; `agenda-provisoria.sql` aplicado no projeto real no mesmo dia) |
| 5.1 | Pedido novo: menos campos, reconhecer o cliente, teclado (Bloco 2 do plano de 09/12/2026) | 2 | Suite `registo-pedido-novo` | | Código feito (pedido n.º 89) |
| 5.2 | Ficha com um só passo seguinte (Bloco 3) | 2 | Suite `registo-ficha` | | Código feito (pedido n.º 89) |
| 5.3 | O técnico no terreno (Bloco 4) | 2 | Suite `registo-tecnico-terreno` | | Código feito (pedido n.º 89) |
| 5.4 | Filtros iguais em todas as vistas, favoritos, histórico ao lado da ficha (Bloco 5) | 2 | Suite `registo-flexibilidade` | | Código feito e revisto (pedido n.º 89) |
| 5.5 | Escritório pela agenda, visita no telemóvel em oito toques, entrega e conferência, campos e nomes em Definições (Bloco 6 e entrega de um colega do dono, 27/12/2026) | 2 | Suites `registo-escritorio`, `registo-campos`, `registo-visita-movel` e as que as completam | | Código feito e revisto (pedido n.º 89) |
| 5.6 | Preparar a publicação: valores fechados ao técnico na base, cópia de segurança semanal, lista de publicação e de volta atrás ensaiada | 3 | Suites `registo-valores`, `registo-seguranca`, `registo-copias` e `registo-publicar` | Autorizar a publicação | Código feito e revisto (pedido n.º 89); falta correr o SQL na base real |
| 5.7 | Piloto: um técnico e o escritório usam o registo a sério durante duas semanas | | O técnico usa-o em 8 de 10 dias; nenhuma hora nem valor corrigido à mão por culpa da app | Contas, ensaio nos aparelhos, publicar | Por fazer |

As tarefas 2.x só começam depois da 1.4, e as 3.x depois das 2.x, salvo decisão do dono. Decisão de 30/11/2026: 2.1, 2.3, 2.5 e 3.3 avançam já.

Fase 4 (agendamento e encaminhamento das leads): pedida pelo dono a 05/12/2026, «fluxo de agendamento e calendário interativo com os estados dos pedidos e encaminhamento perfeito para não perder nenhuma lead», simples e para computador e iPad. O número de sucesso desta fase fica por definir pelo dono.

## O que fica com o dono e com o escritório

- Usar o registo todos os dias e fazer a reunião da manhã a partir dele.
- Fechar ou confirmar os pedidos antigos por confirmar.
- Juntar os pedidos de alteração que a sessão não pode juntar sozinha.
- Testar nos iPads verdadeiros, o antigo e o novo.
- Ler o relatório semanal e decidir o que está bloqueado.

## Um número por fase

| Fase | Número de sucesso |
| --- | --- |
| 1. Um só sítio para os pedidos | 90 % dos pedidos novos da semana estão no registo com dono, próxima ação e data |
| 2. Do trabalho feito à fatura | Zero trabalhos concluídos há mais de 5 dias úteis sem fatura |
| 3. Agenda e contratos | 100 % das visitas de contrato devidas no mês estão marcadas ou feitas |

Não se começa a fase seguinte sem o número da anterior cumprido.
