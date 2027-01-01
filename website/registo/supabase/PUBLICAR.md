# Publicar esta versão do registo

Para quem publica, depois de o dono dizer «publica». A suite `website/tests/registo-publicar.mjs` lê as listas daqui e corre-as por cima de uma base igual à que está no ar: se a lista e os ficheiros deixarem de bater certo, a suite falha.

**Feito em 28/12/2026:** a página às 18:07 e o SQL às 21:30, com a cópia «antes de publicar» guardada antes. A base ficou igual a uma instalação nova e nenhum pedido mudou (31). O que se correu está em `aplicado/2026-12-28-pr89.sql`. As contas do Luís Martins (escritório) e do Carlos Melancia (técnico) ficaram ligadas a 31/12/2026, pela secção 5.

**A ordem é: primeiro a página, depois o SQL.** A página nova trabalha com a base de hoje; a página antiga não trabalha bem com a base nova (o escritório deixa de conseguir faturar até recarregar).

## 1. Antes

- O pedido de junção no GitHub está todo verde e junta-se ao `main` sem conflitos.
- Ninguém está a meio de um trabalho no registo (alterações por enviar num aparelho não se perdem, mas é mais simples sem elas).

## 2. A página

1. Juntar o pedido ao `main`. O Netlify publica sozinho em cerca de um minuto.
2. Abrir o registo e confirmar que entra e mostra os pedidos.
3. **Recarregar a página em todos os aparelhos onde está aberta**, também no escritório, antes de passar ao SQL.

## 3. A base de dados

No SQL Editor do projeto Supabase da MDM, um ficheiro de cada vez, por esta ordem. Logo a seguir ao primeiro, a cópia de segurança.

```ordem
copias.sql
papeis.sql
painel.sql
seguimentos.sql
agenda.sql
agenda-provisoria.sql
contratos.sql
site.sql
whatsapp.sql
apagar.sql
fluxo.sql
valores.sql
```

A cópia, depois de `copias.sql` e antes do resto. Tem de responder «guardada e conferida»; se não responder, não se avança:

```sql
select copias.guardar('antes de publicar');
```

Duas regras desta ordem:

- `agenda-provisoria.sql` não mudou, mas corre sempre a seguir a `agenda.sql`. Sem isso perdem-se as datas por confirmar, sem nenhum erro.
- `valores.sql` é sempre o último: os outros repõem regras que ele fecha.

Cada ficheiro pode correr outra vez. Se um der erro, para-se aí: a base fica a funcionar com o que já entrou.

## 4. Confirmar

```sql
select (select count(*) from public.pedidos) as pedidos,
       (select count(*) from public.clientes) as clientes,
       (select count(*) from copias.mudancas((select max(id) from copias.copias))) as mudancas_desde_a_copia,
       to_regclass('public.v_pedidos') is not null as valores_fechados,
       exists (select 1 from pg_trigger where tgname = 'registo_confere_entrega') as entrega_conferida;
```

Os pedidos e os clientes são os de antes, as mudanças são 0 (ou só as que alguém fez entretanto) e as duas últimas colunas dizem `true`. Depois, com a conta do Admin: abrir «Hoje», um pedido e a Agenda.

## 5. Juntar uma pessoa

Só depois da secção 3: antes dela, a base de dados ainda dá os valores ao técnico. Entra-se com o nome e a palavra-passe. Por trás, a conta de «Luís Martins» é `luis.martins@registo.mdmassist.pt`: minúsculas, sem acentos, um ponto entre os nomes. Esse endereço não recebe correio, por isso uma palavra-passe esquecida muda-se no painel do Supabase.

1. **O dono, no painel do Supabase:** Authentication, Users, «Add user», «Create new user». Escreve o endereço, escolhe uma palavra-passe com 12 letras ou mais (o nome é fácil de adivinhar, a palavra-passe não pode ser) e deixa «Auto Confirm User» ligado. A palavra-passe não se escreve em mais lado nenhum.
2. **No SQL Editor**, o nome e o papel (`chefe`, que é o Admin, `escritorio` ou `tecnico`):

```sql
insert into public.colaboradores (email, nome, papel) values ('luis.martins@registo.mdmassist.pt', 'Luís Martins', 'escritorio');
```

3. **Um técnico** entra também na agenda, com o mesmo endereço:

```sql
insert into public.tecnicos (nome, email) values ('NOME DO TÉCNICO', 'nome.apelido@registo.mdmassist.pt');
```

Para tirar o acesso: apagar a linha de `colaboradores` e a conta em Authentication. O histórico fica com o nome.

## 6. Voltar atrás

Nada disto apaga dados.

**Só a página.** No Netlify, em Deploys, abrir a publicação anterior e carregar em «Publish deploy». Demora segundos. A página antiga pede também o passo seguinte, para o escritório conseguir faturar.

**A base de dados.** Por esta ordem:

1. Correr o bloco «VOLTAR» que está no fim de `valores.sql`.
2. Correr o bloco «VOLTAR» que está em `fluxo.sql`.
3. Só se for preciso, correr os ficheiros antigos (os do commit `881ba1d`) por esta ordem:

```voltar
papeis.sql
painel.sql
seguimentos.sql
agenda.sql
agenda-provisoria.sql
contratos.sql
site.sql
whatsapp.sql
apagar.sql
```

Ficam na base a pasta das cópias e algumas funções novas que ninguém usa. Não fazem mal.

**Um pedido estragado ou apagado.** Ver `REPOR.md`: repõe-se um a um, sem mexer nos outros.
