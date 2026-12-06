# Plano do caminho da lead (registo MDM)

Auditoria de 05/12/2026: quatro auditores (entrada, seguimento, agenda, controlo), cada falha verificada por um revisor cético. 39 falhas confirmadas, agrupadas em 8 entregas.

## Estado em 06/12/2026

Tudo o que está abaixo como feito entrou no pedido de alterações n.º 84 (ainda por juntar e com SQL por aplicar).

| Entrega | Estado |
|---|---|
| 1. Travões à perda automática | Feita com a regra do dono (1 semana). Falta: orçamentos enviados pedirem decisão de pessoa ou perderem-se sozinhos; se só a data de aceite conta como aceite |
| 2. Ponte do site | Feita. Falta o dono criar `SITE_ENTRADA_CHAVE` no Netlify e enviar um pedido de teste; lista de pedidos do site por entrar não feita |
| 3. Dono desde a entrada | Feita a parte decidida (dono do site em Definições, secretário por omissão; primeira resposta em atraso; «Escalados hoje»). Falta: quem é o chefe, horas até subir, resumo diário |
| 4. Visita sem becos | Feita a parte sem decisões (cancelar instalação, duração das vagas, ligação falhada). Faltam as 6 perguntas da entrega |
| 5. Redes de segurança | Feita |
| 6. Agenda e pedido a dizer o mesmo | Feita |
| 7. Duplicados e apagar com cópia | Feitos os avisos de duplicado. Falta: quem pode apagar e quanto tempo se guarda a cópia |
| 8. Números de confiança | Feito o primeiro contacto gravado uma vez. Faltam listas de origens e motivos de perda e o horário de trabalho |

Decisões do dono (05/12/2026): os pedidos do site entram pelo encaminhamento do Netlify; o dono dos pedidos do site é o secretário (os técnicos de campo foram mencionados sem detalhe); a perda por silêncio espera 1 semana.

A fase 4 (calendário interativo, «Começar» e «O meu dia», caixa de leads, entrada do WhatsApp) está em PLANO-IMPLEMENTACAO.md.

---


Para o dono da empresa. Junta as falhas confirmadas pelas quatro análises (entrada, seguimento, agenda, controlo), sem repetições, em 8 entregas pequenas. Cada entrega é um pedido de alterações independente, com testes.

Regras que valem para todas as entregas:

- O sistema continua a nunca enviar mensagens a clientes; só prepara rascunhos.
- Dados de clientes, preços e chaves nunca entram no repositório.
- Aplicar SQL na base de dados real é sempre um passo do dono.

Todos os caminhos de ficheiros começam em `website/` (as linhas citadas são as da auditoria de 05/12/2026 e deslocaram-se com as entregas). Abreviaturas: `index.html` é `registo/index.html`; os `.sql` estão em `registo/supabase/`.

## Resumo e ordem

Ordenado pelo risco de perder uma lead e, em caso de empate, pelo esforço.

| N.º | Entrega | Risco de perder lead | Esforço | Posso avançar sem perguntar? |
|---|---|---|---|---|
| 1 | Travões à perda automática | Alto | Pequeno | Não, 3 perguntas |
| 2 | Ponte do site dentro do repositório | Alto | Médio | Não, 4 perguntas |
| 3 | Dono desde a entrada e escalada | Alto | Médio | Não, 4 perguntas |
| 4 | Visita sem becos | Alto | Médio | Não, 6 perguntas |
| 5 | Redes de segurança no registo | Médio | Pequeno | Sim |
| 6 | Agenda e pedido a dizer o mesmo | Médio | Médio | Sim |
| 7 | Duplicados e apagar com cópia | Médio | Médio | Não, 2 perguntas |
| 8 | Números em que se pode confiar | Baixo | Médio | Não, 4 perguntas |

As entregas 5 e 6 podem começar já, enquanto responde às perguntas das outras.

---

## A. Entregas que posso fazer sem perguntar

### Entrega 5: Redes de segurança no registo

**O que resolve.** Pequenas proteções que evitam perdas silenciosas sem mudar nenhuma regra do negócio.

- **Contacto registado trava a perda.** Hoje, se o cliente liga e o escritório regista com «Registar contacto» ou «Falei agora com o cliente», a sequência continua e o pedido pode ser dado por perdido no dia seguinte. Só o botão «Respondeu» a trava.
- **Perdidos por silêncio à vista.** A lista só mostra os da semana corrente; os de sexta a domingo desaparecem na segunda. Passa a mostrar os últimos 14 dias ainda não reabertos, ou até alguém marcar «Visto».
- **Aviso de pedido novo do site.** Hoje a lista recarrega em silêncio. Passa a haver um aviso «Pedido novo do site» com botão para abrir e um selo na linha, só dentro da aplicação.
- **Pedido do site sem contacto.** Se chegar sem telefone nem email, fica com a ação «Completar contacto (ver email do Netlify, ref. X)» e o prazo continua a contar.
- **Tarefa diária e chefe.** Aviso quando a tarefa das 07:00 nunca correu, e aviso enquanto o «chefe» estiver vazio na configuração.
- **Histórico completo.** Cada gravação passa a guardar nos eventos todas as notas dessa gravação, e não só a última.

**Falhas que cobre.**

- Contacto não trava: `index.html:5931-5937`, `:5540`, `:10918-10926`; `seguimentos.sql:641-660`, `:330-345`, `:518-529`.
- Lista de perdidos: `index.html:9509`, `:9540-9541`, `:1591`; `seguimentos.sql:772-780`.
- Sem aviso na app: `site.sql:84-109`; `index.html:11899-11910`, `:1408`, `:4990`.
- Sem contacto: `site.sql:82`, `:85-88`; `index.html:9427`, `:2260`.
- Motor e chefe: `index.html:9500-9505`, `:9518`; `seguimentos.sql:134`, `:533-542`.
- Eventos: `index.html:5955`, `:5969`, `:5672-5675`, `:11667-11671`; `migracao.sql:109-112`.

**Como se testa.**

- Ciclo C com todos os passos enviados, contacto gravado depois, tarefa diária no dia de perda: o estado não muda.
- Página com o relógio numa segunda-feira e um fecho por silêncio no sábado anterior: aparece na lista.
- Pedido com `atualizadoPor = 'site'` inserido com a página aberta: aparece o aviso e o selo, e nada é enviado ao cliente.
- Caso novo em `tests/registo-acessos.mjs` com telefone e email vazios.
- Teste de página para os avisos com `segMotor` nulo e com chefe vazio.
- Transição com escalada gera um evento com os dois textos.

**Esforço.** Pequeno.

### Entrega 6: Agenda e pedido a dizer o mesmo

**O que resolve.** Hoje a agenda e o pedido podem contradizer-se sem ninguém ser avisado.

- **«Feita» pede o passo seguinte.** Tocar em «Feita» abre «Fechar o trabalho» em vez de deixar o pedido parado em «Visita marcada». Ao contrário, fechar o trabalho marca a visita como feita.
- **Visita sem técnico ou de técnico desativado.** Passa a ser alerta em «Hoje». Ao desativar um técnico, a página diz quantas visitas futuras ele tem.
- **Pedido mudou de estado, visita ficou.** Alerta «o pedido já não está em Visita marcada: cancelar ou repor». Só avisa, não cancela nada sozinho.
- **Sobreposição avisada antes de gravar.** Marcar por cima de outra visita pede confirmação. Dois clientes deixam de poder ficar com a mesma vaga pela ligação.

**Falhas que cobre.**

- «Feita»: `agenda.sql:503-509`; `index.html:9877-9885`, `:10120`, `:10242`, `:5750-5814`.
- Sem técnico: `agenda.sql:702-706`, `:749-757`, `:653`; `index.html:10676`, `:10694-10697`, `:10890`.
- Estados desencontrados: `agenda.sql:512-521`, `:746`, `:564`; `index.html:10578-10579`, `:5411`, `:5451-5452`.
- Sobreposição: `agenda.sql:458-483`, `:414-452`, `:621`, `:630`; `index.html:9947-9972`.

**Como se testa.**

- Em `tests/registo-agenda.mjs`: tocar «Feita» mostra o formulário de fecho; fechar o trabalho deixa a marcação como «feita».
- Marcação sem técnico dá linha na vista de conflitos e alerta em «Hoje».
- Mudar o estado do pedido na suite de base de dados faz aparecer a linha «estado».
- Marcar à mão por cima pede confirmação; duas escolhas pela ligação para o mesmo técnico e hora, a segunda recebe «ocupada».

**Esforço.** Médio.

**Nota.** Se preferir que a marcação caia sozinha quando o pedido muda de estado, diga; por omissão fica só o aviso. Antes de fechar o alerta de estado, verifico em `contratos.sql` se os pedidos de contrato devem ficar de fora.

---

## B. Entregas que precisam de decisão do dono

### Entrega 1: Travões à perda automática

**O que resolve.** Hoje o sistema pode dar um negócio por perdido sozinho em três situações erradas.

- **Cedo demais.** A perda cai no dia seguinte ao último seguimento, mesmo ao sábado ou domingo.
- **Trabalho já aceite ou por faturar.** Uma pausa «Falta resposta do cliente» numa obra em execução ou por faturar acaba em «perdido» ao fim dos lembretes.
- **Obra aceite tratada como lead nova.** «Aceitou: marcar a obra» cria o rascunho «Primeiro contacto»; se for enviado, o negócio ganho pode ser dado por perdido ao dia 7 e as marcações futuras canceladas. O mesmo acontece depois de «É preciso voltar» e de uma visita cancelada.

**Falhas que cobre.**

- Perda no dia seguinte: `seguimentos.sql:140`, `:247-256`, `:424`, `:518-529`, `:842-843`; `index.html:9660`.
- Depois do aceite: `seguimentos.sql:235`, `:139`, `:531`; `index.html:2035`, `:5453-5454`, `:5677`.
- Obra aceite com ciclo A: `seguimentos.sql:230-239`, `:343-368`, `:409-420`; `index.html:5421`, `:5896`, `:5411`, `:5429`, `:5437`, `:5796`; `agenda.sql:495`.

**Como se testa.**

- Último passo enviado numa sexta: sábado, domingo e segunda sem perda.
- Pedido em «por faturar» com pausa e todos os passos enviados: estado inalterado, ação de escalada e evento.
- Pedido com data de aceite em «Visita por marcar»: não nasce seguimento A.
- Pedido sem aceite continua a perder-se ao dia 7 (não regredir).

**Esforço.** Pequeno.

**Perguntas ao dono.**

1. Quantos dias úteis se espera depois do último seguimento antes de dar um pedido por perdido? A proposta é 2.
2. Os orçamentos enviados perdem-se sozinhos, ou passam a pedir a decisão de uma pessoa («Decidir: fechar ou ligar»)? Se depender do valor, a partir de quanto?
3. Confirma que, depois do aceite, o silêncio do cliente passa ao chefe em vez de fechar o pedido? Nesse caso, quer um rascunho com texto próprio ou só uma tarefa interna, e ao fim de quantos dias sem marcar a obra? E uma visita cancelada pelo cliente volta a ter perda automática?

**Posso adiantar sem resposta.** Impedir a perda ao sábado, domingo e feriado, e deixar de criar o «Primeiro contacto» em pedidos já aceites ou com relatórios.

### Entrega 2: Ponte do site dentro do repositório

**O que resolve.** O site publicado só entrega o pedido ao Netlify. O código que o leva ao registo não está no repositório e a documentação contradiz-se sobre se existe. Se essa ligação parar, o cliente vê «Pedido recebido», o email chega, e o registo fica sem a lead, sem ninguém ser avisado.

- **Ponte versionada.** Função do Netlify acionada pela submissão, com a chave em variável de ambiente e nova tentativa em caso de erro.
- **Tradução do serviço.** O site envia «Avaria: Ar condicionado» e a função só aceita quatro tipos; sem tradução, uma avaria entra sem tipo e com prioridade P3.
- **Reconciliação.** Lista dos pedidos do site por entrar e indicador da hora do último pedido recebido do site.
- **Falha de rede no site.** Duas novas tentativas com a mesma referência, pedido guardado no aparelho para reenviar e, nas avarias, ligação de WhatsApp com o resumo já escrito.
- **Spam.** Rotina semanal com responsável para ver a pasta de spam do Netlify.

**Falhas que cobre.**

- Ponte: `site/assets/assistant.js:52`, `:55`, `:110`, `:113`; `registo/publica_registo.py:6-7`; `PLANO-5-ESTRELAS.md:83`, `:702`; `site.sql:62`, `:69-76`, `:81`; `tests/registo-acessos.mjs:39`; `tests/encaminhamento.mjs`; `netlify/functions` só tem `agenda-ics.mts` e `proposta.mts`.
- Falha de envio: `site/assets/assistant.js:24`, `:54-61`, `:112-118`.
- Spam: `site/assets/assistant.js:38-40`, `:84-85`; `site/formularios.html:11`, `:26`; `README.md`, secção do Netlify.

**Como se testa.**

- Suite nova que entrega à função uma submissão com os campos do site, na base de testes, e confirma o pedido criado: avaria dá reparação e P1.
- Segundo caso com a base a falhar: nova tentativa sem duplicar.
- Em `tests/site-novo.mjs`: servidor a falhar à primeira, segunda tentativa com a mesma referência e aviso com a saída alternativa.

**Esforço.** Médio.

**Perguntas ao dono.**

1. Como chegam hoje os pedidos do site ao registo: ponte externa (onde?), cópia à mão a partir do email, ou o Apps Script (`google/pedidos.gs`)? Se o Apps Script estiver em uso, também deve criar o pedido no registo?
2. Autoriza criar a variável de ambiente com a chave no Netlify? A chave nunca entra no repositório.
3. Aprova o texto do aviso de falha visto pelo cliente, e o WhatsApp pode ser oferecido também nos pedidos comerciais? A regra atual é só telefone para o comercial.
4. Quem revê a pasta de spam do Netlify e com que frequência?

### Entrega 3: Dono desde a entrada e escalada

**O que resolve.** O pedido do site nasce sem dono. Não aparece na fila pessoal de ninguém e, se ninguém tocar em «Enviar», fica dias em «Novo», apenas vermelho num ecrã que pode não ser aberto. A subida de prioridade só existe ao desenhar o ecrã; na base nada muda.

- **Dono à entrada.** Lido da configuração (por tipo, com recurso ao chefe).
- **Primeira resposta em atraso.** A tarefa diária passa a tratar o caso: atribui dono se faltar, escreve a ação «Primeira resposta em atraso» e um evento, uma só vez.
- **Escalada gravada.** Pedidos com prazo passado ficam com a escalada registada e aparecem num bloco «Escalados hoje» no Painel, sem mudar o dono.
- **Resumo diário interno (opcional).** Só para a equipa, nunca para clientes.

**Falhas que cobre.**

- Sem dono: `site.sql:101`, `:107`; `index.html:10970`, `:10989`, `:11002`, `:4932`, `:4979-4985`; `painel.sql:254-256`; `seguimentos.sql:515`, `:593-598`.
- Primeira resposta não escala: `seguimentos.sql:134`, `:406-410`, `:505-530`; `index.html:5672-5675`.
- Escalada só no ecrã: `index.html:2313-2318`, `:5668-5675`; `painel.sql:249-252`; `seguimentos.sql:533-548`.
- Sem aviso fora da página: `seguimentos.sql:487-557`, `:842-843`; `painel.sql:101`.

**Como se testa.**

- Em `tests/registo-acessos.mjs`: o pedido do site nasce com o dono da configuração; com a configuração vazia mantém o comportamento atual.
- Pedido criado, data avançada dois dias úteis, tarefa diária: dono, evento, e a segunda corrida não muda nada.
- Em `tests/registo-hoje-numeros.mjs`: pedido do site aparece na fila por omissão do escritório.
- Se houver resumo: servidor de email simulado, só endereços internos recebem.

**Esforço.** Médio.

**Perguntas ao dono.**

1. Quem é o dono por omissão dos pedidos do site: uma pessoa fixa, o chefe, ou uma pessoa por tipo de pedido?
2. Quem é o «chefe» na configuração? Hoje vem vazio.
3. Ao fim de quantas horas úteis a primeira resposta em falta sobe ao chefe, e nessa altura o pedido muda de dono ou só ganha um aviso? As avarias (P1) fora de horas têm tratamento diferente?
4. Quer um resumo diário interno? Se sim, por que canal, para que endereços, a que horas, e pode levar mais do que o número e a prioridade do pedido?

### Entrega 4: Visita sem becos

**O que resolve.** Vários momentos da visita não têm saída certa e dependem de memória.

- **Visita para orçamento.** «Fechar o trabalho» não tem a opção «falta o orçamento»: o técnico só pode escolher «concluído» (vai para «Por faturar» sem nada a faturar) ou «é preciso voltar». O prazo do orçamento não começa a contar.
- **Cancelar uma instalação.** O pedido fica com a data antiga, fora de «Por marcar» e sem botão para remarcar.
- **Cliente não estava.** Não existe esse desfecho nem motivo de cancelamento.
- **Confirmação na véspera.** Nada a pede. Passa a haver a lista «Confirmar para amanhã» com rascunho pronto.
- **Ligação do cliente.** Quando falha (sem horas ou expirada), ninguém na MDM fica a saber. Oferece sempre vagas de 60 minutos, mesmo para manutenções grandes e obras já aceites.

**Falhas que cobre.**

- Orçamento: `index.html:5694`, `:5796`, `:10983`, `:5408`.
- Cancelar: `agenda.sql:486-501`, `:436-437`, `:744-746`; `index.html:10577-10580`.
- Falta do cliente: `agenda.sql:51`, `:507`, `:486`, `:445`; `index.html:10118-10124`.
- Véspera: `index.html:10119`, `:10878-10893`, `:6002`, `:1699`.
- Ligação falhada: `agenda.sql:580-614`, `:586-589`, `:623`, `:544-548`; `marcar/index.html:134`, `:171`, `:192`; `index.html:9888-9902`.
- Vagas de 60 minutos: `agenda.sql:535`, `:302-303`, `:633-635`, `:186`, `:564`, `:173-180`; `index.html:10576`.

**Como se testa.**

- Fechar com a opção nova: estado, próxima ação e data certos; as três opções antigas sem alteração.
- Marcar instalação e cancelar: o pedido aparece em «Por marcar» com ação para hoje.
- Botão «Cliente não estava» em `tests/registo-agenda.mjs` e função na suite de base de dados.
- Relógio fixo: a marcação de amanhã aparece na lista e sai ao confirmar.
- Ligação expirada ou sem opções deixa a nota e a ação uma só vez.
- Manutenção de 4 unidades recebe vagas de 180 minutos; pedido já aceite não recebe ligação.

**Esforço.** Médio (é a entrega maior; se preferir, divide-se em duas).

**Perguntas ao dono.**

1. Depois de uma visita para orçamento, quem fica dono do orçamento: o técnico que foi ou o escritório? E que texto quer na opção?
2. Ao cancelar, o motivo passa a ser pedido? Se sim, qual a lista de motivos?
3. Quando o cliente não está: que texto leva o rascunho, quantas faltas até fechar o pedido, e cobra-se deslocação?
4. Que texto leva o rascunho de confirmação da véspera e a partir de que hora aparece a lista?
5. O cliente pode cancelar ou mudar a visita pela mesma ligação? Até quantas horas antes?
6. O cliente pode alguma vez escolher sozinho o dia de uma instalação? E «Aceitou: marcar a obra» deve levar o pedido para «Em execução» em vez de «Visita por marcar»?

**Posso adiantar sem resposta.** A correção do cancelamento da instalação, a duração certa das vagas e a nota quando a ligação falha.

### Entrega 7: Duplicados e apagar com cópia

**O que resolve.**

- **Duplicados.** O mesmo cliente que envia o pedido curto, depois o completo e ainda liga fica com três pedidos sem ligação. O aviso «Já tem PEDxxxx aberto» só existe no tablet e só pelo nome. Passa a aparecer em todos os aparelhos e também pelo telefone e pelo email. O pedido do site entra na mesma, marcado como possível duplicado. Fundir continua manual.
- **Apagar.** Hoje qualquer colaborador, incluindo o técnico, apaga um pedido sem cópia. Passa a ser só para o escritório, com cópia guardada antes de apagar.

**Falhas que cobre.**

- Duplicados: `site.sql:73-76`; `site/assets/assistant.js:46`, `:105`; `index.html:11124`, `:5341`, `:11137-11149`, `:4255`, `:11165-11172`.
- Apagar: `migracao.sql:119-135`; `seguimentos.sql:89`; `index.html:11067-11069`, `:11947`.

**Como se testa.**

- Em `tests/registo-acessos.mjs`: dois pedidos do site com referências diferentes e o mesmo telefone em formatos diferentes, o segundo fica marcado.
- Em `tests/registo-entrada.mjs`: escrever no computador um telefone já existente mostra o aviso.
- Em `tests/registo-papeis.mjs`: o técnico é recusado; o escritório apaga e a cópia existe.

**Esforço.** Médio.

**Perguntas ao dono.**

1. O segundo pedido do mesmo contacto fica como pedido ligado ao primeiro ou como nota no pedido aberto? Se um dia se juntarem pedidos, o que acontece ao histórico e aos seguimentos do absorvido?
2. Quem pode apagar (só o chefe, ou chefe e escritório) e durante quanto tempo se guarda a cópia, sendo dados de clientes?

### Entrega 8: Números em que se pode confiar

**O que resolve.** Não se perde nenhuma lead por isto, mas a gerência decide com números errados.

- **Tempo até ao primeiro contacto.** Hoje usa o último contacto: cresce a cada seguimento, e num pedido registado à mão dá sempre zero. Nem aparece na aplicação. Passa a gravar-se uma só vez e a mostrar-se no Painel, por canal.
- **Origem.** Não é obrigatória, falta «Presencial» e o email é somado ao canal «site».
- **Motivos de perda.** Garantias e casos resolvidos ao telefone contam como perdidos, e os motivos automáticos aparecem em linhas diferentes de «Sem resposta».
- **Horário e datas.** Um pedido que entra ao sábado aparece na segunda como «atrasado desde sábado». O SQL conta das 9h às 18h e o site anuncia das 8h às 17h.

**Falhas que cobre.**

- Primeiro contacto: `site.sql:122`, `:144`; `index.html:11172`, `:4049`, `:5791`, `:5843`, `:5850`, `:5883`, `:5934`, `:9901`, `:10926`, `:4930`; `agenda.sql:440`; `seguimentos.sql:596`, `:657`.
- Origem: `index.html:11020`, `:11050`, `:11056`, `:11168-11170`, `:2049`; `site.sql:37`, `:40`, `:42`.
- Motivos: `index.html:2052`, `:5401-5402`, `:5436`, `:9662`, `:5107-5109`; `seguimentos.sql:138-140`, `:523`; `painel.sql:344`, `:358-362`, `:445-451`; `site.sql:125`, `:142`.
- Horário: `site.sql:59`, `:102-103`; `seguimentos.sql:354-356`; `index.html:2764`, `:2774`; `painel.sql:76-80`; `data/site.json:20`.

**Como se testa.**

- Pedido com dois contactos em dias diferentes: o tempo usa o primeiro e não muda com o segundo.
- Gravar sem origem é recusado; email e presencial ficam em canais próprios; «formulário do site» continua a ser «site».
- Um fecho em garantia não altera a percentagem de perdidos.
- Relógio num sábado: a próxima ação fica datada para segunda-feira.

**Esforço.** Médio.

**Perguntas ao dono.**

1. Qual o objetivo de tempo de primeira resposta por prioridade (hoje 4, 9 e 18 horas úteis, marcado como provisório)? Uma chamada atendida conta como primeiro contacto feito?
2. Qual a lista final de origens (por exemplo recomendação, Google, cliente antigo)? O email passa a ser canal próprio?
3. Qual a lista fechada de motivos de perda? Um trabalho em garantia ou resolvido ao telefone conta como perda, como ganho sem valor, ou fica fora das taxas?
4. Que horário de trabalho se usa nos prazos: 9h às 18h ou 8h às 17h?

---

## Fica fora destas 8 entregas

- **Conflitos de alterações feitas sem rede.** Hoje resolvem-se pelo documento inteiro («por cima» ou «deitar fora»), e não campo a campo (`migracao.sql:101-107`; `seguimentos.sql:457-463`; `index.html:11692-11703`, `:11826-11840`). Gravidade baixa e esforço grande. Proponho tratá-la depois, com um cenário novo em `tests/registo-sem-rede.mjs`.

## O que já está bem feito

- O sistema nunca envia mensagens sozinho: só prepara rascunhos, e o relógio só começa quando a pessoa confirma «Sim, enviei».
- A entrada manual exige nome, dono, próxima ação e data; cada mudança de estado também.
- O pedido do site está protegido por chave, não duplica com a mesma referência e nasce com prioridade por tipo e próxima ação.
- A numeração dos pedidos não tem colisões, mesmo com números criados sem rede.
- Há sequências de seguimento por fase, configuráveis, só em dias úteis e com feriados; um rascunho por enviar nunca leva à perda.
- A tarefa diária tem recurso se o agendamento falhar, e a cobrança com mais de 60 dias sobe ao chefe uma só vez.
- Perder um pedido à mão exige motivo de lista fechada, e a perda por silêncio reabre-se num toque.
- A agenda tem técnicos com competências, zonas e horários, sugestão de vagas, ausências e feriados respeitados, e uma vista de conflitos mostrada em «Hoje».
- A ligação do cliente é secreta, de uso único, volta a confirmar a vaga e oferece sempre o telefone.
- O trabalho sem rede é sólido: fila local, repetição e conflitos visíveis.
- Há papéis de chefe, escritório e técnico, acessos fechados na base de dados e registo de eventos que só acrescenta.
- O site valida os campos, pede consentimento, tem isco contra robôs e não apaga o formulário quando o envio falha.