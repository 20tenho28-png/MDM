# Repor dados do registo a partir de uma cópia

Para quem corre SQL no projeto Supabase da MDM (SQL Editor). A página não repõe nada: só guarda. As cópias e as funções vêm de `copias.sql`.

Há três origens: a cópia da semana (domingo às 23:00 de Lisboa, ficam 8), as que se pedem à mão (ficam 10) e o ficheiro que o Admin guarda no computador (Definições › Cópia de segurança).

**Como usar os comandos.** Cada bloco é um só comando: cola-se e corre-se um de cada vez, a ler a resposta antes do seguinte. As palavras em MAIÚSCULAS são para trocar: `NUMERO_DA_COPIA` pelo número da cópia (12), `NUMERO_DO_PEDIDO` pelo do pedido (PED0004_2026). Com uma palavra por trocar, o comando dá erro ou não encontra nada: não estraga. O SQL Editor só mostra as primeiras 100 linhas de uma lista: por isso as listas daqui trazem o total ao lado.

## Antes de publicar ou de correr SQL que muda dados

```sql
select copias.guardar('antes de publicar');
```

A resposta tem de dizer «guardada e conferida». Se der erro, não se avança.

## 1. Ver as cópias e o que mudou

As cópias que há, da mais recente para a mais antiga. O número da primeira coluna é o que os outros comandos pedem:

```sql
select id, tipo, motivo, em at time zone 'Europe/Lisbon' as em, linhas from copias.copias order by id desc;
```

Quantas linhas mudaram desde essa cópia, por tabela:

```sql
select tabela, mudanca, count(*) from copias.mudancas(NUMERO_DA_COPIA) group by 1, 2 order by 1, 2;
```

Os pedidos, um a um, com o valor antigo e o novo de cada campo:

```sql
select count(*) over () as total, chave, mudanca, detalhe from copias.mudancas(NUMERO_DA_COPIA, 'pedidos');
```

## 2. Repor um pedido

```sql
select copias.repor(NUMERO_DA_COPIA, 'pedidos', 'NUMERO_DO_PEDIDO');
```

- O pedido volta inteiro ao que era na cópia, com o que está ligado a ele: seguimentos, marcações, ligação do cliente, visita do contrato, mensagens e cálculo do orçamento. Perde-se o que alguém lá mudou depois da cópia; uma marcação nova, feita depois, fica.
- Os seguimentos recomeçam a contar de hoje, para o pedido não ser dado como perdido na manhã seguinte. A resposta diz a data que conta agora («sem resposta, fica perdido a 04/01/2027»).
- Um pedido apagado volta a aparecer. Fica uma linha em `eventos` a dizer que foi reposto.
- Para desfazer: antes de mexer fica guardada uma cópia do tipo `reposicao` (durante 30 dias); repõe-se o mesmo pedido a partir dela.

Se o número já é de outro pedido, a função recusa. Repõe-se com um número livre, no lugar de `NUMERO_LIVRE`:

```sql
select copias.repor(NUMERO_DA_COPIA, 'pedidos', 'NUMERO_DO_PEDIDO', 'NUMERO_LIVRE');
```

### Muitos de uma vez (uma mudança em massa)

Primeiro vê-se a lista. `CAMPO` é o nome do campo que mudou, como aparece no detalhe do ponto 1 (por exemplo `dono`):

```sql
select count(*) over () as total, chave, detalhe from copias.mudancas(NUMERO_DA_COPIA, 'pedidos') where mudanca = 'mudada' and detalhe like '%dados.CAMPO:%';
```

Se são mesmo esses, repõem-se todos com o mesmo `where`. A resposta é um só número, `repostos`: tem de ser igual ao `total` da lista.

```sql
select count(copias.repor(NUMERO_DA_COPIA, 'pedidos', chave)) as repostos from copias.mudancas(NUMERO_DA_COPIA, 'pedidos') where mudanca = 'mudada' and detalhe like '%dados.CAMPO:%';
```

### Outra linha, que não um pedido

**Atenção:** troca a linha inteira. No exemplo, todas as definições dos seguimentos voltam ao que eram na cópia: os textos, os dias e a assinatura que alguém tenha mudado depois perdem-se. Não é preciso para repor um pedido.

```sql
select copias.repor(NUMERO_DA_COPIA, 'config', 'seguimentos');
```

## 3. O projeto perdeu-se: repor tudo a partir do ficheiro do computador

1. Criar um projeto Supabase novo e correr todos os SQL desta pasta, pela ordem da lista `SQL_PRODUCAO` em `website/tests/registo/bd.mjs` (é a ordem que os testes usam).
2. Num computador com o `psql`, com a ligação que o Supabase mostra em «Connect» (Session pooler) e o caminho do ficheiro, uma linha de cada vez:

```
psql "<ligação do projeto novo>"
\encoding UTF8
\copy copias.ficheiro (linha) from 'C:/caminho/registo-mdm-copia-2026-12-28.json' with (format csv, delimiter E'\x02', quote E'\x01')
select copias.ler_ficheiro();
```

3. A resposta diz o número da cópia («é a cópia 1»). Com esse número:

```sql
select * from copias.repor_tudo(NUMERO_DA_COPIA);
```

   A coluna `igual` tem de dar `t` em todas as tabelas. Só funciona num projeto sem dados: numa base com pedidos, recusa. Depois de conferir, os seguimentos recomeçam a contar de hoje: a primeira tarefa das 07:00 não dá pedidos como perdidos nem faz de uma vez os rascunhos dos dias que passaram desde a cópia.

4. O que o ficheiro não leva, e se faz à mão:
   - as contas: criá-las em Authentication › Users com os mesmos emails da tabela `colaboradores`;
   - os segredos: as linhas de `segredos` (comandos no início de `site.sql` e de `whatsapp.sql`) e a autorização do programa de faturação (`faturacao.sql`);
   - os calendários dos técnicos: quem tem o endereço vê nomes, moradas e telefones, por isso não vai no ficheiro. Cada técnico fica com um endereço novo: copia-se em Definições › Agenda («Copiar endereço»), e junta-se outra vez no telemóvel dele. O calendário antigo deixa de atualizar e apaga-se;
   - as ligações para os clientes marcarem a visita (`agenda_links`): as que já foram enviadas deixam de abrir. Não é preciso criá-las: a página faz uma nova quando se volta a enviar a mensagem ou se toca em «Enviar ligação». No texto das mensagens antigas fica «(ligação retirada da cópia)»;
   - os PDF dos relatórios já enviados: voltam a fazer-se a partir do pedido;
   - o endereço e a chave pública do projeto novo, em `registo/index.html`, `marcar/index.html` e `netlify/lib/registo-supabase.mjs`.

## 4. Um pedido de há mais de 8 semanas

O ficheiro do computador também se lê na base de sempre, sem mexer em nada: os comandos `\encoding`, `\copy` e `ler_ficheiro` do ponto 3. Fica como mais uma cópia, e usam-se os pontos 1 e 2 com o número dela. Nunca o `repor_tudo`.

## Confirmar que a cópia da semana corre, e quanto ocupam

O Admin vê um aviso em «Hoje» quando a cópia da semana nunca correu ou tem mais de 8 dias. Quando foi a última:

```sql
select max(em) at time zone 'Europe/Lisbon' as ultima from copias.copias where tipo = 'semanal';
```

As últimas quatro vezes que a tarefa correu, com o erro se o houve (sem linhas nenhumas, a tarefa não está marcada: corre-se outra vez `copias.sql`):

```sql
select status, return_message, start_time from cron.job_run_details where command like '%copias.semanal%' order by start_time desc limit 4;
```

Para não ficar à espera do domingo, tira-se uma à mão com o comando do início. Quanto ocupam as cópias e a base toda:

```sql
select pg_size_pretty(sum(pg_total_relation_size(oid))) as copias, pg_size_pretty(pg_database_size(current_database())) as base from pg_class where relnamespace = 'copias'::regnamespace and relkind = 'r';
```

O plano gratuito dá 500 MB à base toda. Se passar dos 350 MB, avisa o dono.
