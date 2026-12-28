# Repor dados do registo a partir de uma cópia

Para quem corre SQL no projeto Supabase da MDM (SQL Editor). A página não repõe nada: só guarda. As cópias e as funções vêm de `copias.sql`.

Há três origens: a cópia da semana (domingo às 23:00 de Lisboa, ficam 8), as que se pedem à mão (ficam 10) e o ficheiro que o Admin guarda no computador (Definições › Cópia de segurança).

## Antes de publicar ou de correr SQL que muda dados

```sql
select copias.guardar('antes de publicar');
```

A resposta tem de dizer «guardada e conferida». Se der erro, não se avança.

## 1. Ver as cópias e o que mudou

```sql
select id, tipo, motivo, em at time zone 'Europe/Lisbon' as em, linhas from copias.copias order by id desc;

-- quantas linhas mudaram desde a cópia 12, por tabela
select tabela, mudanca, count(*) from copias.mudancas(12) group by 1, 2 order by 1, 2;

-- os pedidos, um a um, com o valor antigo e o novo de cada campo
select * from copias.mudancas(12, 'pedidos');
```

## 2. Repor um pedido, ou outra linha

```sql
select copias.repor(12, 'pedidos', 'PED0004_2026');
select copias.repor(12, 'config', 'seguimentos');
```

- O pedido volta inteiro ao que era na cópia, com o que está ligado a ele: seguimentos, marcações, ligação do cliente, visita do contrato, mensagens e cálculo do orçamento. Perde-se o que alguém lá mudou depois da cópia; uma marcação nova, feita depois, fica.
- Um pedido apagado volta a aparecer. Fica uma linha em `eventos` a dizer que foi reposto.
- Se o número já é de outro pedido, a função recusa. Repõe-se com um número livre: `select copias.repor(12, 'pedidos', 'PED0004_2026', 'PED0099_2026');`
- Para desfazer: antes de mexer fica guardada uma cópia do tipo `reposicao`; repõe-se a mesma linha a partir dela.

Muitos de uma vez (uma mudança em massa). Primeiro vê-se a lista, com o mesmo `where`; só depois se repõe:

```sql
select chave, detalhe from copias.mudancas(12, 'pedidos') where mudanca = 'mudada' and detalhe like '%dados.dono%';
select copias.repor(12, 'pedidos', chave) from copias.mudancas(12, 'pedidos') where mudanca = 'mudada' and detalhe like '%dados.dono%';
```

## 3. O projeto perdeu-se: repor tudo a partir do ficheiro do computador

1. Criar um projeto Supabase novo e correr todos os SQL desta pasta, pela ordem da lista `SQL_PRODUCAO` em `website/tests/registo/bd.mjs` (é a ordem que os testes usam).
2. Num computador com o `psql`, com a ligação que o Supabase mostra em «Connect» (Session pooler) e o caminho do ficheiro:

```
psql "<ligação do projeto novo>"
\encoding UTF8
\copy copias.ficheiro (linha) from 'C:/caminho/registo-mdm-copia-2026-12-28.json' with (format csv, delimiter E'\x02', quote E'\x01')
select copias.ler_ficheiro();
```

3. A resposta diz o número da cópia («é a cópia 1»). Com esse número:

```sql
select * from copias.repor_tudo(1);
```

   A coluna `igual` tem de dar `t` em todas as tabelas. Só funciona num projeto sem dados: numa base com pedidos, recusa.

4. O que o ficheiro não leva, e se faz à mão:
   - as contas: criá-las em Authentication › Users com os mesmos emails da tabela `colaboradores`;
   - os segredos: as linhas de `segredos` (comandos no início de `site.sql` e de `whatsapp.sql`) e a autorização do programa de faturação (`faturacao.sql`);
   - os PDF dos relatórios já enviados: voltam a fazer-se a partir do pedido;
   - o endereço e a chave pública do projeto novo, em `registo/index.html`, `marcar/index.html` e `netlify/lib/registo-supabase.mjs`.

## 4. Um pedido de há mais de 8 semanas

O ficheiro do computador também se lê na base de sempre, sem mexer em nada: os comandos `\encoding`, `\copy` e `ler_ficheiro` do ponto 3. Fica como mais uma cópia, e usam-se os pontos 1 e 2 com o número dela. Nunca o `repor_tudo`.

## Confirmar que a cópia da semana corre, e quanto ocupam

```sql
select max(em) at time zone 'Europe/Lisbon' as ultima from copias.copias where tipo = 'semanal';
select status, return_message, start_time from cron.job_run_details where command like '%copias.semanal%' order by start_time desc limit 4;
select pg_size_pretty(sum(pg_total_relation_size(oid))) as copias, pg_size_pretty(pg_database_size(current_database())) as base from pg_class where relnamespace = 'copias'::regnamespace and relkind = 'r';
```

O plano gratuito dá 500 MB à base toda. Se passar dos 350 MB, avisa o dono.
