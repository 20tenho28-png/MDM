-- Cópias de segurança do registo da MDM (12/2026)
-- O plano do Supabase é o gratuito, sem cópias automáticas. Este ficheiro dá duas redes, sem serviços nem credenciais novas:
--   1. Dentro da base: uma cópia de todas as tabelas de trabalho por semana, ao domingo às 23:00 de Lisboa (pg_cron), e as
--      que se pedirem à mão antes de uma mudança: select copias.guardar('antes de publicar');
--      Serve para enganos: um pedido apagado, uma mudança em massa, um SQL que correu mal.
--   2. Fora da base: o Admin descarrega um ficheiro JSON com tudo, em Definições (funções copia_computador_*).
--      Serve para o caso de se perder o projeto inteiro.
-- Como se repõe, com os comandos: REPOR.md, nesta pasta.
--
-- Corre-se no SQL Editor do projeto Supabase da MDM depois de papeis.sql e seguimentos.sql (usa papel() e seg_agora()).
-- Pode correr outra vez sem estragar nada. Não mexe em nenhuma tabela do registo: só as lê.
--
-- * Tudo fica no esquema «copias», que a API do Supabase não mostra (só mostra «public»), sem direitos para anon,
--   authenticated nem service_role, e com a RLS ligada sem regras. Só o SQL Editor e o pg_cron lhe chegam. As únicas
--   portas para fora são as quatro funções public.copia_computador_*, e cada uma recusa quem não for Admin (papel «chefe»).
-- * O que entra: todas as tabelas do esquema public, lidas do catálogo (copias.lista). Uma tabela nova entra sozinha.
--   Ficam de fora os segredos (segredos, com os resumos das chaves, e faturacao_ligacao, com o acesso ao programa de
--   faturação), as tabelas das extensões e as cópias antigas (com «copia», «backup» ou «bak» no nome). Cada cópia escreve
--   em «fora» o que não levou. Uma tabela nova com segredos tem de se juntar à lista em copias.lista.
--   Também não levam pedidos_sinal e clientes_sinal (valores.sql): só dizem que linha mudou, e os gatilhos refazem-nos.
-- * O que não entra: as contas de entrada (Authentication) e os PDF dos relatórios (Storage), que não são tabelas de public.
-- * Tamanho: cada linha guarda-se uma só vez (copias.conteudo, pela chave md5), e uma cópia é a lista das linhas que
--   tinha. Um pedido que não mudou não ocupa outra vez, e são as assinaturas em imagem dos relatórios que pesam.
-- * Cada cópia tira-se toda no mesmo instante e confere-se logo a seguir: volta-se a ler o que ficou gravado e comparam-se
--   o número de linhas e o resumo md5 de cada tabela. Se não bater certo, dá erro e fica tudo como estava. Só depois de
--   conferida se apagam as mais antigas (ficam 8 semanais, 10 pedidas à mão e as tiradas sozinhas antes de repor nos
--   últimos 30 dias, sejam quantas forem: repor muitos pedidos um a um não apaga a cópia de antes do primeiro).
-- * O ficheiro do computador não leva o que abre portas sem palavra-passe: o endereço do calendário de cada técnico
--   (tecnicos.ical_token) e as ligações dos clientes para marcar a visita (agenda_links, e o endereço dentro dos textos já
--   enviados). Refazem-se, como REPOR.md explica. As cópias de dentro da base continuam a tê-los.

do $$
begin
  if to_regprocedure('public.papel()') is null then
    raise exception 'Corra primeiro supabase/papeis.sql: a cópia para o computador é só do Admin.';
  end if;
  if to_regprocedure('public.seg_agora()') is null then
    raise exception 'Corra primeiro supabase/seguimentos.sql: a cópia da semana usa o relógio dele.';
  end if;
end $$;

create schema if not exists copias;
revoke all on schema copias from public, anon, authenticated, service_role;

-- ---------- Tabelas ----------

create table if not exists copias.copias (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('semanal', 'manual', 'reposicao', 'computador', 'ficheiro')),
  motivo text not null,
  em timestamptz not null default now(),
  por text,
  linhas bigint not null default 0,
  fora text[] not null default '{}'          -- as tabelas de public que esta cópia não levou
);
-- Uma linha por cópia e tabela: a lista das linhas que a tabela tinha (a chave de cada uma e o md5 do que dizia).
create table if not exists copias.tabelas (
  copia bigint not null references copias.copias(id) on delete cascade,
  tabela text not null,
  linhas bigint not null,
  md5 text not null,
  chaves text[] not null,
  resumos uuid[] not null,
  primary key (copia, tabela)
);
-- O que cada linha dizia, uma só vez, mesmo que esteja em várias cópias.
create table if not exists copias.conteudo (
  resumo uuid primary key,
  linha jsonb not null
);
-- Quando o Admin guardou uma cópia num computador.
create table if not exists copias.descargas (
  em timestamptz primary key default now(),
  por text
);
-- Onde o \copy põe as linhas do ficheiro do computador, antes de copias.ler_ficheiro().
create table if not exists copias.ficheiro (
  n bigint generated always as identity primary key,
  linha text not null
);

alter table copias.copias enable row level security;
alter table copias.tabelas enable row level security;
alter table copias.conteudo enable row level security;
alter table copias.descargas enable row level security;
alter table copias.ficheiro enable row level security;

-- ---------- O que entra numa cópia ----------

-- As tabelas de trabalho (ou, com false, as que ficam de fora).
create or replace function copias.lista(p_dentro boolean default true)
returns setof text language sql stable set search_path = '' as $$
  select c.relname::text from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition
    and p_dentro = (c.relname not in ('segredos', 'faturacao_ligacao', 'pedidos_sinal', 'clientes_sinal')
      and c.relname !~* '(^|_)(copias?|backups?|bak)(_|[0-9]|$)'
      and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'))
  order by 1;
$$;

-- As colunas da chave primária, pela ordem dela (vazio: a tabela não tem).
create or replace function copias.chave_colunas(p_tabela text)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(a.attname::text order by k.n), '{}')
  from pg_index i cross join unnest(i.indkey::int2[]) with ordinality k(num, n)
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.num
  where i.indrelid = format('public.%I', p_tabela)::regclass and i.indisprimary;
$$;

-- O SQL que dá a linha da tabela «t» em JSON, sem as colunas calculadas (a base volta a calculá-las), e o que dá a chave
-- dela em texto (sem chave primária, o md5 da linha).
-- p_sem_codigos: como a linha vai no ficheiro do computador, sem o código do calendário nem as ligações dos clientes.
drop function if exists copias.linha_sql(text);
create or replace function copias.linha_sql(p_tabela text, p_sem_codigos boolean default false)
returns text language sql stable set search_path = '' as $$
  select case when not p_sem_codigos then x.linha
    when p_tabela = 'tecnicos' then '(' || x.linha || ' - ''ical_token'')'
    when p_tabela = 'seguimentos' then '(' || x.linha || ' || jsonb_build_object(''rascunho'', regexp_replace(t.rascunho, ''[0-9a-f]{64}'', ''(ligação retirada da cópia)'', ''g'')))'
    else x.linha end
  from (select 'to_jsonb(t.*)' || coalesce(' - ' || quote_literal(array_agg(a.attname::text)) || '::text[]', '') as linha
        from pg_attribute a where a.attrelid = format('public.%I', p_tabela)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated <> '') x;
$$;
create or replace function copias.chave_sql(p_tabela text)
returns text language sql stable set search_path = '' as $$
  select coalesce('concat_ws('' | '', ' || string_agg(format('to_jsonb(t.%I) #>> ''{}''', x), ', ' order by n) || ')', 'md5((' || copias.linha_sql(p_tabela) || ')::text)')
  from unnest(copias.chave_colunas(p_tabela)) with ordinality c(x, n);
$$;

-- ---------- Guardar, conferir e apagar as antigas ----------

-- Volta a ler o que ficou gravado de uma cópia. Nulo: está certa; senão, as tabelas que não batem certo.
create or replace function copias.conferir(p_copia bigint)
returns text language sql stable set search_path = '' as $$
  select string_agg(t.tabela, ', ' order by t.tabela)
  from copias.tabelas t
  cross join lateral (
    select count(*) as n, md5(coalesce(string_agg(y.r::text, ',' order by y.r), '')) as m
    from (select md5(c.linha::text)::uuid as r from unnest(t.resumos) u(resumo) join copias.conteudo c on c.resumo = u.resumo) y) v
  where t.copia = p_copia and (v.n <> t.linhas or v.m <> t.md5);
$$;

-- A fotografia. Um só comando lê todas as tabelas, por isso é tudo do mesmo instante, mesmo com gente a gravar. O fuso
-- fica fixo em UTC: as horas escrevem-se sempre da mesma maneira e a mesma linha dá sempre o mesmo md5.
create or replace function copias.fotografar(p_tipo text, p_motivo text, p_por text default null)
returns bigint language plpgsql set search_path = '' set timezone = 'UTC' as $$
declare v_id bigint; v_tabelas text[]; v_fora text[]; v_sql text; v_mal text; v_sem boolean := p_tipo = 'computador';
begin
  lock table copias.copias in share row exclusive mode;   -- uma de cada vez: outra não apaga linhas que esta está a usar
  v_tabelas := array(select x from copias.lista() x where not (v_sem and x = 'agenda_links'));
  v_fora := array(select x from (select copias.lista(false) union select copias.lista()) y(x) where x <> all (v_tabelas) order by x);
  insert into copias.copias (tipo, motivo, por, fora) values (p_tipo, p_motivo, p_por, v_fora) returning id into v_id;
  select string_agg(format('select %L::text as tabela, %s as chave, %s as linha from public.%I t', x, copias.chave_sql(x), copias.linha_sql(x, v_sem), x), ' union all ')
    into v_sql from unnest(v_tabelas) x;
  execute 'with f as materialized (select y.*, md5(y.linha::text)::uuid as resumo from (' || v_sql || ') y),
    c as (insert into copias.conteudo (resumo, linha) select resumo, linha from f on conflict do nothing)
    insert into copias.tabelas (copia, tabela, linhas, md5, chaves, resumos)
    select $1, x.tabela, count(f.resumo), md5(coalesce(string_agg(f.resumo::text, '','' order by f.resumo), '''')),
      coalesce(array_agg(f.chave order by f.chave collate "C", f.resumo) filter (where f.resumo is not null), ''{}''),
      coalesce(array_agg(f.resumo order by f.chave collate "C", f.resumo) filter (where f.resumo is not null), ''{}'')
    from unnest($2) x(tabela) left join f on f.tabela = x.tabela group by x.tabela' using v_id, v_tabelas;
  v_mal := copias.conferir(v_id);
  if v_mal is not null then
    raise exception 'A cópia não ficou igual aos dados (%). Não se guardou esta nem se apagou nenhuma antiga.', v_mal;
  end if;
  update copias.copias set linhas = (select sum(t.linhas) from copias.tabelas t where t.copia = v_id) where id = v_id;
  return v_id;
end $$;

-- Apaga as cópias a mais de cada tipo, e as linhas que já não estão em nenhuma. Chama-se só depois de a nova estar conferida.
-- As de antes de repor contam-se por dias, não por número: a de antes do primeiro pedido tem de cá estar depois do último.
create or replace function copias.limpar(p_fica bigint default null)
returns void language plpgsql set search_path = '' as $$
begin
  delete from copias.copias k using (select id, tipo, row_number() over (partition by tipo order by id desc) as n from copias.copias) x
    where k.id = x.id and k.id is distinct from p_fica
      and case x.tipo when 'reposicao' then k.em < now() - interval '30 days'
        else x.n > case x.tipo when 'semanal' then 8 when 'computador' then 2 when 'ficheiro' then 2 else 10 end end;
  if found then
    delete from copias.conteudo c where not exists (select 1 from (select distinct unnest(t.resumos) as r from copias.tabelas t) u where u.r = c.resumo);
  end if;
end $$;

-- À mão, antes de uma mudança: select copias.guardar('antes de publicar');
create or replace function copias.guardar(p_motivo text)
returns text language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Escreve o motivo, por exemplo: select copias.guardar(''antes de publicar'');'; end if;
  v_id := copias.fotografar('manual', btrim(p_motivo));
  perform copias.limpar();
  return (select format('Cópia %s guardada e conferida: %s tabelas, %s linhas. Ficou de fora: %s.', k.id,
    (select count(*) from copias.tabelas t where t.copia = k.id), k.linhas, coalesce(nullif(array_to_string(k.fora, ', '), ''), 'nada')) from copias.copias k where k.id = v_id);
end $$;

-- A da semana. O pg_cron corre em UTC: duas marcações (22:00 e 23:00 UTC) e só a que cai às 23:00 de domingo em Lisboa faz
-- o trabalho, de verão e de inverno (como seg_cron, em seguimentos.sql).
create or replace function copias.semanal()
returns void language plpgsql set search_path = '' as $$
declare v_lisboa timestamp := public.seg_agora() at time zone 'Europe/Lisbon';
begin
  if extract(isodow from v_lisboa) = 7 and extract(hour from v_lisboa) = 23 then
    perform copias.fotografar('semanal', 'cópia da semana', 'pg_cron');
    perform copias.limpar();
  end if;
end $$;

-- ---------- Ver o que mudou ----------

-- Os campos diferentes entre duas versões da mesma linha, com o valor antigo e o novo (os do JSON «dados», um a um). Só os
-- que existem nas duas: uma coluna que entrou ou saiu da tabela aparece à parte em copias.mudancas.
create or replace function copias.diferencas(p_antes jsonb, p_agora jsonb)
returns text language sql immutable set search_path = '' as $$
  with topo as (select a.key as k, a.value as antes, p_agora -> a.key as agora from jsonb_each(p_antes) a where p_agora ? a.key and a.value is distinct from p_agora -> a.key),
  campos as (
    select k, antes, agora from topo where not (jsonb_typeof(antes) = 'object' and jsonb_typeof(agora) = 'object')
    union all
    select t.k || '.' || s.k, t.antes -> s.k, t.agora -> s.k
    from topo t cross join lateral (select jsonb_object_keys(t.antes) union select jsonb_object_keys(t.agora)) s(k)
    where jsonb_typeof(t.antes) = 'object' and jsonb_typeof(t.agora) = 'object' and t.antes -> s.k is distinct from t.agora -> s.k)
  select string_agg(format('%s: %s passou a %s', k, coalesce(left(antes #>> '{}', 40), '(vazio)'), coalesce(left(agora #>> '{}', 40), '(vazio)')), '; ' order by k) from campos;
$$;

-- select * from copias.mudancas(12);  ou só uma tabela:  select * from copias.mudancas(12, 'pedidos');
-- O número da versão não conta como mudança: sobe em cada gravação, e numa linha reposta sobe de propósito.
create or replace function copias.mudancas(p_copia bigint, p_tabela text default null)
returns table (tabela text, chave text, mudanca text, detalhe text) language plpgsql stable set search_path = '' set timezone = 'UTC' as $$
declare r copias.tabelas; v_tem text[]; v_tinha text[]; v_sem boolean; v_fora text[];
begin
  select k.tipo in ('computador', 'ficheiro'), k.fora into v_sem, v_fora from copias.copias k where k.id = p_copia;
  if not found then raise exception 'Não há a cópia %. As que há: select * from copias.copias order by id desc;', p_copia; end if;
  for r in select t.* from copias.tabelas t where t.copia = p_copia and (p_tabela is null or t.tabela = p_tabela) order by t.tabela loop
    if to_regclass(format('public.%I', r.tabela)) is null then
      return query select r.tabela, null::text, 'tabela que já não existe'::text, format('tinha %s linhas', r.linhas); continue;
    end if;
    if r.linhas > 0 then
      v_tinha := array(select jsonb_object_keys(c.linha) from copias.conteudo c where c.resumo = r.resumos[1]);
      v_tem := array(select a.attname::text from pg_attribute a where a.attrelid = format('public.%I', r.tabela)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        and not (v_sem and r.tabela = 'tecnicos' and a.attname = 'ical_token'));   -- o ficheiro nunca o leva: não é uma mudança
      if not (v_tem @> v_tinha and v_tinha @> v_tem) then
        return query select r.tabela, null::text, 'colunas'::text, format('entraram: %s; saíram: %s',
          coalesce((select string_agg(x, ', ') from unnest(v_tem) x where x <> all (v_tinha)), 'nenhuma'), coalesce((select string_agg(x, ', ') from unnest(v_tinha) x where x <> all (v_tem)), 'nenhuma'));
      end if;
    end if;
    return query execute format('select %L::text, coalesce(a.chave, b.chave), case when b.chave is null then ''apagada'' when a.chave is null then ''nova'' else ''mudada'' end, d.texto
      from unnest($1, $2) a(chave, resumo)
      full join (select %s as chave, %s as linha from public.%I t) b on b.chave = a.chave
      left join copias.conteudo c on c.resumo = a.resumo and b.chave is not null and md5(b.linha::text)::uuid <> a.resumo
      left join lateral (select copias.diferencas(c.linha - ''versao'', b.linha - ''versao'') as texto) d on true
      where a.chave is null or b.chave is null or d.texto is not null order by 2', r.tabela, copias.chave_sql(r.tabela), copias.linha_sql(r.tabela, v_sem), r.tabela) using r.chaves, r.resumos;
  end loop;
  if p_tabela is null then
    return query select x, null::text, 'tabela nova'::text, null::text from copias.lista() x where x <> all (v_fora) and not exists (select 1 from copias.tabelas t where t.copia = p_copia and t.tabela = x);
  end if;
end $$;

-- ---------- Repor ----------

-- Escreve linhas numa tabela (a que já existir com a mesma chave fica como a escrita), com os gatilhos da tabela
-- desligados: não nascem seguimentos nem notas, e nenhuma regra de passagem recusa um estado antigo. Se algo falhar, a
-- transação volta atrás e os gatilhos ficam como estavam. Só as colunas que a linha traz e que a tabela ainda tem.
create or replace function copias.escrever(p_tabela text, p_linhas jsonb[])
returns void language plpgsql set search_path = '' as $$
declare v_rel regclass := format('public.%I', p_tabela)::regclass; v_chave text[] := copias.chave_colunas(p_tabela); v_colunas text; v_mudar text; v_gatilhos text[]; g text;
begin
  if coalesce(cardinality(p_linhas), 0) = 0 then return; end if;
  select string_agg(format('%I', a.attname), ', ' order by a.attnum),
         string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' order by a.attnum) filter (where a.attname <> all (v_chave) and a.attidentity <> 'a')
    into v_colunas, v_mudar
    from pg_attribute a where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and p_linhas[1] ? a.attname::text;
  v_gatilhos := array(select t.tgname::text from pg_trigger t where t.tgrelid = v_rel and not t.tgisinternal and t.tgenabled = 'O');
  foreach g in array v_gatilhos loop execute format('alter table public.%I disable trigger %I', p_tabela, g); end loop;
  execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from unnest($1) l(linha) cross join lateral jsonb_populate_record(null::public.%1$I, l.linha)', p_tabela, v_colunas)
    || case when cardinality(v_chave) = 0 then '' else format(' on conflict (%s) do %s', (select string_agg(format('%I', x), ', ') from unnest(v_chave) x), coalesce('update set ' || v_mudar, 'nothing')) end
    using p_linhas;
  foreach g in array v_gatilhos loop execute format('alter table public.%I enable trigger %I', p_tabela, g); end loop;
end $$;

-- As tabelas pela ordem em que se podem escrever: primeiro as que as outras referem (pedidos antes de marcacoes).
create or replace function copias.por_ordem(p_tabelas text[])
returns text[] language plpgsql stable set search_path = '' as $$
declare v_faltam text[] := p_tabelas; v_feitas text[] := '{}'; v_agora text[];
begin
  while cardinality(v_faltam) > 0 loop
    v_agora := array(select x from unnest(v_faltam) x where not exists (
      select 1 from pg_constraint k join unnest(v_faltam) y on k.confrelid = format('public.%I', y)::regclass
      where k.contype = 'f' and k.conrelid = format('public.%I', x)::regclass and y <> x) order by x);
    if cardinality(v_agora) = 0 then raise exception 'Estas tabelas referem-se umas às outras em círculo: %', array_to_string(v_faltam, ', '); end if;
    v_feitas := v_feitas || v_agora;
    v_faltam := array(select x from unnest(v_faltam) x where x <> all (v_agora));
  end loop;
  return v_feitas;
end $$;

-- O número da versão de uma linha reposta: sobe sempre, para um aparelho com uma alteração antiga por enviar dar conflito em
-- vez de gravar por cima. De uma linha apagada não se sabe a última versão que teve: sobe 100, para nenhum a ter igual.
create or replace function copias.com_versao(p_linha jsonb, p_agora jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_linha -> 'versao') = 'number'
    then p_linha || jsonb_build_object('versao', greatest((p_linha ->> 'versao')::int, coalesce((p_agora ->> 'versao')::int, (p_linha ->> 'versao')::int + 99)) + 1) else p_linha end;
$$;

-- Depois de repor, os seguimentos recomeçam a contar de hoje: os dias entre a cópia e a reposição não são silêncio do
-- cliente. Sem isto, um pedido «perdido por silêncio» que se repunha voltava a perder-se na manhã seguinte, e num projeto
-- reposto a primeira tarefa diária perdia pedidos e fazia de uma vez todos os rascunhos em atraso.
-- * A, B e C: o seguimento a seguir fica à distância de sempre do anterior, contada de hoje; quando já só falta a perda (ou
--   a decisão interna), espera-se outra vez «esperaPerdaDias». Muda-se a âncora, o dia de onde se contam os dias (e que pode
--   ficar à frente de hoje); o dia em que cada mensagem foi enviada fica como era.
-- * D (faturas por pagar): a idade da fatura não recomeça. Num projeto reposto (p_dias: os dias entre a cópia e hoje), os
--   lembretes andam esses dias para a frente, para não saírem todos juntos.
-- * Um rascunho por enviar com a data passada fica para hoje. A próxima ação só muda se for a que o motor lá escreveu.
-- Sem p_pedido, faz todos. Devolve quantos pedidos tinham seguimentos a correr.
create or replace function copias.recomecar(p_pedido text default null, p_dias int default 0)
returns int language plpgsql set search_path = '' as $$
declare
  cfg jsonb := public.seg_cfg(); v_hoje date := public.seg_hoje(); v_envio date; v_passos int[]; n int; v_n int := 0;
  r record; c record; v_antes record; v_depois record;
begin
  v_envio := public.seg_dia_envio(v_hoje, coalesce((cfg ->> 'saltarFeriados')::boolean, true));
  for r in select p.id, p.dados from public.pedidos p where (p_pedido is null or p.id = p_pedido)
             and exists (select 1 from public.seguimentos s where s.pedido_id = p.id and s.fechado_em is null) loop
    select * into v_antes from public.seg_acao(r.id);
    for c in select s.sequencia, s.ciclo, max(s.numero) as ultimo, bool_or(s.estado = 'pendente') as por_enviar
             from public.seguimentos s where s.pedido_id = r.id and s.fechado_em is null group by s.sequencia, s.ciclo loop
      v_passos := public.seg_dias(cfg, c.sequencia, r.dados ->> 'prioridade' = 'P1'); n := cardinality(v_passos) - 1;
      update public.seguimentos s set ancora = case
          when c.sequencia = 'D' then s.ancora + p_dias
          when c.ultimo >= n and not c.por_enviar then greatest(s.ancora, v_hoje + public.seg_espera_perda(cfg) - v_passos[n + 1])
          else greatest(s.ancora, v_hoje - coalesce(v_passos[c.ultimo], 0)) end
        where s.pedido_id = r.id and s.sequencia = c.sequencia and s.ciclo = c.ciclo and s.numero = 0 and s.ancora is not null;
    end loop;
    update public.seguimentos s set devido_em = v_envio where s.pedido_id = r.id and s.fechado_em is null and s.estado = 'pendente' and s.devido_em < v_envio;
    select * into v_depois from public.seg_acao(r.id);
    if v_depois.acao is not null and (r.dados ->> 'proximaAcao' = v_antes.acao or r.dados ->> 'proximaAcao' like 'Aguardar resposta; %')
       and (v_depois.acao is distinct from r.dados ->> 'proximaAcao' or v_depois.data::text is distinct from r.dados ->> 'dataProximaAcao') then
      update public.pedidos p set dados = p.dados || public.seg_patch_acao(v_depois.acao, v_depois.data), versao = p.versao + 1 where p.id = r.id;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Repõe uma linha como estava numa cópia: select copias.repor(12, 'pedidos', 'PED0004_2026');
-- * Antes de mexer, guarda uma cópia do estado atual (tipo «reposicao»): dá para desfazer repondo a partir dela.
-- * Um pedido volta com o que está preso a ele, também como estava: seguimentos, marcações, ligações do cliente, visita do
--   contrato, mensagens e cálculo do orçamento. Sem isso, um pedido dado como perdido por engano voltava aberto mas com os
--   seguimentos fechados e a visita cancelada, e ficava esquecido. O que nasceu depois da cópia (uma marcação nova) fica.
--   Os seguimentos a correr recomeçam a contar de hoje (copias.recomecar), e a resposta diz até quando.
-- * Numa linha de outra tabela só volta ela e, se tinha sido apagada, o que se apagou com ela.
-- * Um número de pedido apagado pode já ser de outro pedido (antes de valores.sql o registo reutilizava o último). Nesse caso recusa, e repõe-se
--   com um número livre: select copias.repor(12, 'pedidos', 'PED0004_2026', 'PED0099_2026');
create or replace function copias.repor(p_copia bigint, p_tabela text, p_chave text, p_como text default null)
returns text language plpgsql set search_path = '' set timezone = 'UTC' as $$
declare
  v_colunas text[]; v_nova text := coalesce(p_como, p_chave); v_linha jsonb; v_agora jsonb; v_quando text; v_igual boolean;
  v_ligadas int := 0; v_filhas jsonb[]; v_onde text[] := '{}'; v_plano jsonb := '[]'; f record; i int; v_sem boolean; v_prox record; v_espera text := '';
begin
  select to_char(k.em at time zone 'Europe/Lisbon', 'DD/MM/YYYY'), k.tipo in ('computador', 'ficheiro') into v_quando, v_sem from copias.copias k where k.id = p_copia;
  if v_quando is null then raise exception 'Não há a cópia %. As que há: select * from copias.copias order by id desc;', p_copia; end if;
  select c.linha into v_linha from copias.tabelas t join copias.conteudo c on c.resumo = t.resumos[array_position(t.chaves, p_chave)]
    where t.copia = p_copia and t.tabela = p_tabela;
  if v_linha is null then raise exception 'A cópia % não tem «%» na tabela %.', p_copia, p_chave, p_tabela; end if;
  v_colunas := copias.chave_colunas(p_tabela);
  if p_como is not null then
    if cardinality(v_colunas) <> 1 then raise exception 'Só se muda o número numa tabela com uma só coluna na chave.'; end if;
    if p_tabela = 'pedidos' and p_como !~ '^PED\d{4,}_\d{4}$' then raise exception '«%» não é um número de pedido: escreve um livre, por exemplo PED0099_2026.', p_como; end if;
    v_linha := v_linha || jsonb_build_object(v_colunas[1], p_como);
  end if;
  execute format('select %s from public.%I t where %s = $1', copias.linha_sql(p_tabela, v_sem), p_tabela, copias.chave_sql(p_tabela)) into v_agora using v_nova;
  if p_como is not null and v_agora is not null then raise exception '«%» já existe na tabela %: escolhe um número livre.', p_como, p_tabela; end if;
  if p_tabela = 'pedidos' and v_agora is not null and v_agora #>> '{dados,criado}' is distinct from v_linha #>> '{dados,criado}' then
    raise exception '% é agora o número de outro pedido (%). Repõe com um número livre: select copias.repor(%, ''pedidos'', ''%'', ''PED9999_AAAA'');',
      p_chave, coalesce(v_agora #>> '{dados,cliente}', 'sem nome'), p_copia, p_chave;
  end if;
  v_igual := coalesce(v_agora - 'versao' = v_linha - 'versao', false);
  -- Um pedido já reposto só difere da cópia na data que o motor escreve na próxima ação («Aguardar resposta; ... a 04/01»).
  if p_tabela = 'pedidos' and v_agora #>> '{dados,proximaAcao}' like 'Aguardar resposta; %' and v_linha #>> '{dados,proximaAcao}' like 'Aguardar resposta; %' then
    v_igual := v_agora - 'versao' - 'dados' = v_linha - 'versao' - 'dados'
      and (v_agora -> 'dados') - '{proximaAcao,dataProximaAcao}'::text[] = (v_linha -> 'dados') - '{proximaAcao,dataProximaAcao}'::text[];
  end if;

  -- As linhas presas a esta que já não estão como na cópia: apagadas, sem ligação a ninguém ou (num pedido) mudadas. As que
  -- entretanto passaram para outro ficam como estão.
  if p_tabela = 'pedidos' or v_agora is null then
    for f in
      select t.tabela, x.coluna, t.chaves, t.resumos
      from (select k.conrelid as rel, a.attname::text as coluna from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
              where k.contype = 'f' and k.confrelid = format('public.%I', p_tabela)::regclass and cardinality(k.conkey) = 1
            union
            -- tabelas presas ao pedido só pelo nome da coluna, sem chave estrangeira (orcamento_calculo)
            select a.attrelid, a.attname::text from pg_attribute a where p_tabela = 'pedidos' and a.attname = 'pedido_id' and not a.attisdropped) x
      join pg_class c on c.oid = x.rel and c.relnamespace = 'public'::regnamespace
      join copias.tabelas t on t.copia = p_copia and t.tabela = c.relname
      order by array_position(copias.por_ordem(array(select y.tabela from copias.tabelas y where y.copia = p_copia and to_regclass(format('public.%I', y.tabela)) is not null)), t.tabela)
    loop
      execute format('select array_agg(copias.com_versao(c.linha, b.linha) || jsonb_build_object(%1$L, $3))
        from unnest($1, $2) a(chave, resumo) join copias.conteudo c on c.resumo = a.resumo
        left join lateral (select %2$s as linha from public.%3$I t where %4$s = a.chave and %5$L) b on true
        where c.linha ->> %1$L = $4 and (b.linha ->> %1$L is null or (b.linha ->> %1$L = $3 and b.linha - %6$L::text[] <> c.linha - %6$L::text[]))',
        f.coluna, copias.linha_sql(f.tabela, v_sem), f.tabela, copias.chave_sql(f.tabela),
        -- com um número novo, uma tabela que tem o número do pedido como chave não tem lá nada ainda (a do número antigo fica)
        p_como is null or f.coluna <> all (copias.chave_colunas(f.tabela)),
        -- as datas que uma reposição já recomeçou (copias.recomecar) não contam como mudança: repor outra vez não faz nada
        case f.tabela when 'seguimentos' then '{versao,ancora,devido_em}' else '{versao}' end)
        into v_filhas using f.chaves, f.resumos, v_nova, p_chave;
      if v_filhas is not null then
        v_onde := v_onde || f.tabela; v_plano := v_plano || jsonb_build_array(to_jsonb(v_filhas)); v_ligadas := v_ligadas + cardinality(v_filhas);
      end if;
    end loop;
  end if;
  if v_igual and v_ligadas = 0 then return format('%s já está como na cópia %s: nada mudou.', v_nova, p_copia); end if;

  -- Uma só cópia de antes, mesmo que o mesmo comando reponha muitas linhas.
  if not exists (select 1 from copias.copias k where k.tipo = 'reposicao' and k.em = now()) then
    perform copias.fotografar('reposicao', format('antes de repor %s em %s a partir da cópia %s', v_nova, p_tabela, p_copia));
  end if;
  if not v_igual then perform copias.escrever(p_tabela, array[copias.com_versao(v_linha, v_agora)]); end if;
  for i in 1 .. cardinality(v_onde) loop
    perform copias.escrever(v_onde[i], array(select x from jsonb_array_elements(v_plano -> (i - 1)) x));
  end loop;
  if p_tabela = 'pedidos' then
    perform copias.recomecar(v_nova);
    select q.tipo, to_char(q.devido, 'DD/MM/YYYY') as dia into v_prox from public.seg_proximo(v_nova) q where q.sequencia <> 'D' order by q.devido limit 1;
    if found then
      v_espera := ' Os seguimentos recomeçam a contar de hoje: ' || case v_prox.tipo when 'enviar' then 'há um por enviar.' when 'passo' then 'o próximo é a ' || v_prox.dia || '.'
        when 'decidir' then 'sem resposta, passa a decisão interna a ' || v_prox.dia || '.' else 'sem resposta, fica perdido a ' || v_prox.dia || '.' end;
    end if;
    insert into public.eventos (pedido_id, por, texto, estado, prioridade)
      values (v_nova, 'reposição', 'Pedido reposto como estava na cópia de ' || v_quando || case when v_espera = '' then '' else '; os seguimentos recomeçam a contar de hoje' end, v_linha #>> '{dados,estado}', v_linha #>> '{dados,prioridade}');
  end if;
  perform copias.limpar(p_copia);
  return format('%s reposto como estava na cópia %s (%s)%s.%s', v_nova, p_copia, v_quando,
    case v_ligadas when 0 then '' when 1 then ', com 1 linha ligada a ele' else format(', com %s linhas ligadas a ele', v_ligadas) end, v_espera);
end $$;

-- Lê o ficheiro do computador (posto em copias.ficheiro com o \copy de REPOR.md), confere-o e fica com ele como mais uma
-- cópia. Serve para repor tudo num projeto novo, mas também para ver e repor um pedido de há mais de 8 semanas.
create or replace function copias.ler_ficheiro()
returns text language plpgsql set search_path = '' as $$
declare v_1 bigint; v_fim bigint; v_n bigint; v_cab jsonb; v_id bigint; v_mal text;
begin
  lock table copias.copias in share row exclusive mode;
  select min(n), max(n), count(*) into v_1, v_fim, v_n from copias.ficheiro;
  if v_n = 0 then raise exception 'Falta pôr o ficheiro na base: corre primeiro o \copy de REPOR.md.'; end if;
  begin
    v_cab := ((select linha from copias.ficheiro where n = v_1) || ']}')::jsonb;
  exception when others then v_cab := null;
  end;
  if v_cab ->> 'formato' is distinct from 'registo-copia-1' then raise exception 'Este ficheiro não é uma cópia do registo. Esvazia (truncate copias.ficheiro;) e repete o \copy com o ficheiro certo.'; end if;
  if v_n <> (v_cab ->> 'linhas')::bigint + 2 or (select btrim(linha) from copias.ficheiro where n = v_fim) <> ']}' then
    raise exception 'O ficheiro devia ter % linhas de dados e chegaram %. Esvazia (truncate copias.ficheiro;) e repete o \copy uma só vez; se repetir, o ficheiro está cortado.', v_cab ->> 'linhas', v_n - 2;
  end if;
  insert into copias.copias (tipo, motivo, em, por, linhas, fora)
    values ('ficheiro', 'ficheiro guardado no computador', (v_cab ->> 'em')::timestamptz, v_cab ->> 'por', (v_cab ->> 'linhas')::bigint, array(select jsonb_array_elements_text(v_cab -> 'fora'))) returning id into v_id;
  with l as materialized (select x.j ->> 0 as tabela, x.j ->> 1 as chave, x.j -> 2 as linha, md5((x.j -> 2)::text)::uuid as resumo
      from (select rtrim(linha, E', \r')::jsonb as j from copias.ficheiro where n > v_1 and n < v_fim) x),
    c as (insert into copias.conteudo (resumo, linha) select resumo, linha from l on conflict do nothing)
  insert into copias.tabelas (copia, tabela, linhas, md5, chaves, resumos)
    select v_id, x ->> 'tabela', (x ->> 'linhas')::bigint, x ->> 'md5',
      coalesce(array_agg(l.chave order by l.chave collate "C", l.resumo) filter (where l.resumo is not null), '{}'), coalesce(array_agg(l.resumo order by l.chave collate "C", l.resumo) filter (where l.resumo is not null), '{}')
    from jsonb_array_elements(v_cab -> 'tabelas') x left join l on l.tabela = x ->> 'tabela' group by x;
  v_mal := copias.conferir(v_id);
  if v_mal is not null then raise exception 'O ficheiro não está inteiro ou foi mudado (%). Não se gravou nada.', v_mal; end if;
  truncate copias.ficheiro;
  perform copias.limpar(v_id);
  return format('Ficheiro lido e conferido: é a cópia %s, com %s linhas.', v_id, v_cab ->> 'linhas');
end $$;

-- Repõe tudo num projeto novo, depois de correr nele os SQL desta pasta: select * from copias.repor_tudo(1);
-- Recusa se a base já tiver dados (menos config e colaboradores, que os SQL e quem monta o projeto podem ter escrito: essas
-- ficam como na cópia). Acerta as sequências e compara tudo com a cópia: «igual» tem de dar t em todas as tabelas. Só depois
-- de comparar recomeça os seguimentos a contar de hoje (copias.recomecar), para a primeira tarefa diária não perder pedidos
-- nem fazer de uma vez os rascunhos dos dias que passaram desde a cópia.
create or replace function copias.repor_tudo(p_copia bigint)
returns table (tabela text, na_copia bigint, na_base bigint, igual boolean) language plpgsql set search_path = '' as $$
declare r copias.tabelas; v_tabelas text[]; v_mal text; v_ha boolean; v_x text; i int; s record;
begin
  if not exists (select 1 from copias.copias k where k.id = p_copia) then raise exception 'Não há a cópia %. As que há: select * from copias.copias order by id desc;', p_copia; end if;
  v_tabelas := array(select t.tabela from copias.tabelas t where t.copia = p_copia);
  select string_agg(x, ', ') into v_mal from unnest(v_tabelas) x where to_regclass(format('public.%I', x)) is null;
  if v_mal is not null then raise exception 'Faltam tabelas neste projeto (%): corre primeiro todos os SQL da pasta supabase, pela ordem do LEIA-ME.', v_mal; end if;
  foreach v_x in array v_tabelas loop
    continue when v_x in ('config', 'colaboradores');
    execute format('select exists (select 1 from public.%I)', v_x) into v_ha;
    if v_ha then v_mal := concat_ws(', ', v_mal, v_x); end if;
  end loop;
  if v_mal is not null then raise exception 'Este projeto já tem dados (%). Repor tudo é só para um projeto novo e vazio; para um engano usa copias.repor.', v_mal; end if;
  if 'config' = any (v_tabelas) then delete from public.config; end if;
  if 'colaboradores' = any (v_tabelas) then delete from public.colaboradores; end if;
  foreach v_x in array copias.por_ordem(v_tabelas) loop
    select t.* into r from copias.tabelas t where t.copia = p_copia and t.tabela = v_x;
    for i in 0 .. (r.linhas - 1) / 200 loop   -- às 200 de cada vez: as assinaturas pesam
      perform copias.escrever(v_x, array(select c.linha from unnest(r.resumos[i * 200 + 1 : (i + 1) * 200]) u(resumo) join copias.conteudo c on c.resumo = u.resumo));
    end loop;
    for s in select a.attname, pg_get_serial_sequence(format('public.%I', v_x), a.attname) as nome from pg_attribute a
             where a.attrelid = format('public.%I', v_x)::regclass and a.attnum > 0 and not a.attisdropped loop
      if s.nome is not null then execute format('select setval(%L, coalesce(max(%2$I), 1), max(%2$I) is not null) from public.%3$I', s.nome, s.attname, v_x); end if;
    end loop;
  end loop;
  foreach v_x in array (select array_agg(x order by x) from unnest(v_tabelas) x) loop
    tabela := v_x;
    select t.linhas into na_copia from copias.tabelas t where t.copia = p_copia and t.tabela = v_x;
    execute format('select count(*) from public.%I', v_x) into na_base;
    igual := na_copia = na_base and not exists (select 1 from copias.mudancas(p_copia, v_x) m where m.mudanca <> 'colunas');
    return next;
  end loop;
  select greatest(public.seg_hoje() - (k.em at time zone 'Europe/Lisbon')::date, 0) into i from copias.copias k where k.id = p_copia;
  raise notice 'Os seguimentos recomeçam a contar de hoje (% pedidos à espera de resposta ou de pagamento).', copias.recomecar(null, i);
end $$;

-- ---------- A cópia no computador (Definições, só o Admin) ----------
-- A página chama: comecar (tira uma cópia, que fica parada enquanto se descarrega, e diz em quantas partes vem), parte (uma
-- vez por parte) e feita (só quando a pessoa confirma que o ficheiro ficou guardado). Em partes de cerca de 2 MB: uma resposta com tudo de uma vez podia
-- passar do tempo ou da memória do plano gratuito. As partes são texto, escrito pela base: a página só as junta.

create or replace function copias.so_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if public.papel() is distinct from 'chefe' then raise exception 'sem permissão: só o Admin guarda cópias' using errcode = '42501'; end if;
end $$;

create or replace function copias.partes(p_copia bigint)
returns table (n bigint, tabela text, chave text, resumo uuid, parte int) language sql stable set search_path = '' as $$
  select x.n, x.tabela, x.chave, x.resumo, ((sum(x.tam) over (order by x.n) - x.tam) / 2000000)::int + 1
  from (select row_number() over (order by t.tabela collate "C", u.i) as n, t.tabela, u.chave, u.resumo, pg_column_size(c.linha) + 100 as tam
        from copias.tabelas t cross join lateral unnest(t.chaves, t.resumos) with ordinality u(chave, resumo, i) join copias.conteudo c on c.resumo = u.resumo
        where t.copia = p_copia) x;
$$;

create or replace function public.copia_computador_estado()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform copias.so_admin();
  return jsonb_build_object('ultima', (select max(d.em) from copias.descargas d), 'por', (select d.por from copias.descargas d order by d.em desc limit 1),
    'semanal', (select max(k.em) from copias.copias k where k.tipo = 'semanal'));
end $$;

create or replace function public.copia_computador_comecar()
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare v_id bigint; v_cab text; k copias.copias;
begin
  perform copias.so_admin();
  v_id := copias.fotografar('computador', 'cópia para o computador', auth.jwt() ->> 'email');
  perform copias.limpar();
  select * into k from copias.copias where id = v_id;
  -- A primeira linha do ficheiro; depois vem uma linha por linha de tabela, e «]}» a fechar.
  v_cab := jsonb_build_object('formato', 'registo-copia-1', 'em', k.em, 'por', k.por, 'linhas', k.linhas, 'fora', k.fora, 'tabelas',
    (select jsonb_agg(jsonb_build_object('tabela', t.tabela, 'linhas', t.linhas, 'md5', t.md5) order by t.tabela) from copias.tabelas t where t.copia = v_id))::text;
  return jsonb_build_object('copia', v_id, 'linhas', k.linhas, 'partes', (select coalesce(max(p.parte), 0) from copias.partes(v_id) p), 'cabecalho', left(v_cab, -1) || ', "dados": [');
end $$;

create or replace function public.copia_computador_parte(p_copia bigint, p_parte int)
returns text language plpgsql stable security definer set search_path = '' set statement_timeout = '60s' as $$
begin
  perform copias.so_admin();
  if not exists (select 1 from copias.copias k where k.id = p_copia and k.tipo = 'computador') then raise exception 'Esta cópia já não está na base: começa outra vez.'; end if;
  return (select string_agg(format('[%s, %s, %s]', to_json(p.tabela), to_json(p.chave), c.linha), E',\n' order by p.n)
    from copias.partes(p_copia) p join copias.conteudo c on c.resumo = p.resumo where p.parte = p_parte);
end $$;

create or replace function public.copia_computador_feita(p_copia bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform copias.so_admin();
  if not exists (select 1 from copias.copias k where k.id = p_copia and k.tipo = 'computador') then raise exception 'Esta cópia já não está na base: começa outra vez.'; end if;
  insert into copias.descargas (por) values (auth.jwt() ->> 'email') on conflict do nothing;
  return public.copia_computador_estado();
end $$;

-- ---------- Permissões ----------
revoke all on all tables in schema copias from public, anon, authenticated, service_role;
revoke all on all sequences in schema copias from public, anon, authenticated, service_role;
revoke all on all functions in schema copias from public, anon, authenticated, service_role;
revoke all on function public.copia_computador_estado(), public.copia_computador_comecar(), public.copia_computador_parte(bigint, int), public.copia_computador_feita(bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.copia_computador_estado(), public.copia_computador_comecar(), public.copia_computador_parte(bigint, int), public.copia_computador_feita(bigint)
  to authenticated;

-- ---------- Domingo às 23:00 (pg_cron) ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('mdm-copia-2200utc', '0 22 * * 0', 'select copias.semanal()');
    perform cron.schedule('mdm-copia-2300utc', '0 23 * * 0', 'select copias.semanal()');
  else
    raise notice 'pg_cron não está disponível: a cópia da semana não corre sozinha. Corra select copias.guardar(''cópia da semana''); à mão.';
  end if;
end $$;
