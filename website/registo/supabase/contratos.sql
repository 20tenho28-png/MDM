-- Contratos de manutenção e as visitas do ano (tarefa 3.2 do plano, 12/2026)
-- Cada contrato é de um cliente (ficha em «clientes») e diz quantas visitas por ano leva, de quando a quando, os
-- equipamentos e os locais, os meses ou a semana preferidos e uma nota. Não leva preços nem valores: a base de dados
-- recusa as chaves de preço (regra contratos_sem_precos), e o técnico não vê contratos nem visitas.
--
-- «Gerar visitas do ano» escreve o plano do ano em contrato_visitas (uma linha por visita devida, com a data alvo e o fim
-- da janela). Não cria pedidos nem marcações: um pedido (manutenção, origem «contrato», visita por marcar) só nasce quando
-- o escritório toca «Marcar» numa visita (contrato_visita_pedido), e marca-se depois com a agenda de sempre
-- (agenda_sugerir, agenda_marcar). Assim um ano de visitas futuras não entra nos prazos, nos seguimentos, nos números
-- nem na numeração dos pedidos antes de tempo. Gerar duas vezes nunca duplica (uma linha por contrato, ano e n).
--
-- Corre depois de papeis.sql, seguimentos.sql e agenda.sql (usa do_escritorio, seg_patch, seg_dia_envio e a tabela
-- marcacoes). Só acrescenta: duas tabelas, funções e uma vista. Pode correr-se outra vez sem estragar nada.
-- Todas as tabelas novas têm a coluna «empresa» (hoje sempre «mdm»), como as da agenda.

do $$
begin
  if to_regprocedure('public.do_escritorio()') is null then
    raise exception 'Corra primeiro supabase/papeis.sql: os contratos usam do_escritorio().';
  end if;
  if to_regprocedure('public.seg_patch(text, jsonb, text, text)') is null then
    raise exception 'Corra primeiro supabase/seguimentos.sql: os contratos usam as funções dele.';
  end if;
  if to_regclass('public.marcacoes') is null then
    raise exception 'Corra primeiro supabase/agenda.sql: as visitas dos contratos marcam-se na agenda.';
  end if;
end $$;

-- ---------- Tabelas ----------

-- O id é texto («CT» e um uuid sem traços), para uma importação futura ser só inserir linhas.
create table if not exists public.contratos (
  id text primary key default ('CT' || replace(gen_random_uuid()::text, '-', '')),
  empresa text not null default 'mdm',
  cliente_id text not null references public.clientes(id) on update cascade,
  dados jsonb not null default '{}',
  versao integer not null default 1,
  criado timestamptz not null default now(),
  atualizado timestamptz not null default now(),
  atualizado_por text
);
create index if not exists contratos_cliente_idx on public.contratos (cliente_id);
-- Sem preços na base de dados: os valores e a faturação são decisões do dono e o técnico nunca os vê. Recusa qualquer
-- chave (a qualquer nível, maiúsculas ou minúsculas) com valor, preço ou fatura no nome; as palavras nos textos não contam.
alter table public.contratos drop constraint if exists contratos_sem_precos;
alter table public.contratos add constraint contratos_sem_precos check (not jsonb_path_exists(dados,
  'lax $.** ? (@.type() == "object").keyvalue().key ? (@ like_regex "valor|pre[cç]o|fatur" flag "i")'));
-- O que o plano do ano precisa: o início e um ritmo aceite (1, 2, 3, 4, 6 ou 12 visitas por ano).
alter table public.contratos drop constraint if exists contratos_dados_chk;
alter table public.contratos add constraint contratos_dados_chk check (
  public.seg_data(dados ->> 'inicio') is not null
  and jsonb_typeof(dados -> 'visitasAno') = 'number' and '[1, 2, 3, 4, 6, 12]'::jsonb @> (dados -> 'visitasAno'));

create table if not exists public.contrato_visitas (
  id bigserial primary key,
  empresa text not null default 'mdm',
  contrato_id text not null references public.contratos(id) on update cascade on delete restrict,
  ano int not null check (ano between 2000 and 2100),
  n int not null check (n between 1 and 12),
  data_alvo date not null,
  janela_fim date not null,
  estado text not null default 'prevista' check (estado in ('prevista', 'retirada', 'saltada')),
  motivo text,
  pedido_id text references public.pedidos(id) on delete set null,
  criado timestamptz not null default now(),
  criado_por text,
  unique (contrato_id, ano, n)
);
create index if not exists contrato_visitas_pedido_idx on public.contrato_visitas (pedido_id);
create index if not exists contrato_visitas_data_idx on public.contrato_visitas (data_alvo);

-- Quem mudou o contrato e quando (a página grava com controlo de versão: update ... where versao = v).
create or replace function public.ct_carimbo()
returns trigger language plpgsql set search_path = public as $$
begin
  new.atualizado := now();
  new.atualizado_por := coalesce(nullif(auth.jwt() ->> 'email', ''), new.atualizado_por);
  return new;
end $$;
drop trigger if exists contratos_carimbo on public.contratos;
create trigger contratos_carimbo before insert or update on public.contratos for each row execute function public.ct_carimbo();

-- Só o chefe e o escritório leem e escrevem; o técnico chega às visitas pelos pedidos e pela agenda (autorizado()).
alter table public.contratos enable row level security;
alter table public.contrato_visitas enable row level security;
drop policy if exists "contratos: escritorio" on public.contratos;
create policy "contratos: escritorio" on public.contratos for all to authenticated
  using (public.do_escritorio()) with check (public.do_escritorio());
drop policy if exists "contrato_visitas: escritorio" on public.contrato_visitas;
create policy "contrato_visitas: escritorio" on public.contrato_visitas for all to authenticated
  using (public.do_escritorio()) with check (public.do_escritorio());
revoke all on public.contratos, public.contrato_visitas from public, anon, authenticated;
-- Um contrato não se apaga: acaba-se com a data de fim. As visitas só se escrevem pelas funções abaixo.
grant select, insert, update on public.contratos to authenticated;
grant select on public.contrato_visitas to authenticated;
revoke all on sequence public.contrato_visitas_id_seq from public, anon, authenticated;

-- ---------- O plano do ano ----------
-- As funções que devolvem linhas dizem quantas costumam devolver (rows 12, rows 1): com a estimativa de origem (1000) a
-- vista e a cobertura pareciam enormes ao planeador, que as compilava (JIT) em cada leitura, centenas de milissegundos.
-- As datas de um contrato num ano, sempre uma por mês e tantas como as visitas. O ritmo ancora no mês de início (de
-- 12/visitas em 12/visitas meses), por isso continua de um ano para o outro. Com tantos meses preferidos como visitas,
-- usam-se esses; com mais, cada mês do ritmo passa para o mês preferido livre mais perto; com menos, cada mês preferido
-- toma o lugar do mês do ritmo mais perto e os outros meses do ritmo ficam (nenhuma visita se perde). A data alvo é o
-- primeiro dia útil do mês (ou da semana preferida: 1.ª é de 1 a 7, 2.ª de 8 a 14, 3.ª de 15 a 21, 4.ª de 22 ao fim do
-- mês) e a janela acaba no fim desse mês ou dessa semana. Caem as janelas sem dia útil desde o início (acabam antes dele,
-- ou não sobra nenhum dia útil: a data alvo nunca passa para o mês seguinte), e as que começam depois do fim quando não
-- renova todos os anos. n é o lugar do mês no plano do ano inteiro (sem cortes); a chave das visitas é o mês, não n.
create or replace function public.ct_datas(p_inicio date, p_fim date, p_renova boolean, p_visitas int, p_meses int[], p_semana int, p_ano int)
returns table (n int, data_alvo date, janela_fim date)
language plpgsql immutable rows 12 set search_path = public as $$
declare
  v_passo int; v_ini_mes int; v_base int[] := '{}'; v_meses int[] := '{}'; v_pref int[]; v_usados int[] := '{}';
  m int; p int; v_melhor int; v_dist int; v_d int; k int := 0; v_ini date; v_fim date; v_alvo date;
begin
  if p_inicio is null or p_ano is null or p_visitas is null or p_visitas not in (1, 2, 3, 4, 6, 12) then return; end if;
  v_passo := 12 / p_visitas;
  v_ini_mes := extract(month from p_inicio)::int;
  for m in 1..12 loop
    if ((m - v_ini_mes) % v_passo + v_passo) % v_passo = 0 then v_base := v_base || m; end if;
  end loop;
  v_pref := array(select distinct x from unnest(coalesce(p_meses, '{}'::int[])) x where x between 1 and 12 order by x);
  if cardinality(v_pref) = p_visitas then
    v_meses := v_pref;
  elsif cardinality(v_pref) > p_visitas then
    -- Mais meses preferidos do que visitas: cada mês do ritmo vai para o preferido livre mais perto (há sempre um livre).
    foreach m in array v_base loop
      v_melhor := null; v_dist := 99;
      foreach p in array v_pref loop
        continue when p = any(v_usados);
        v_d := least(abs(p - m), 12 - abs(p - m));
        if v_d < v_dist then v_dist := v_d; v_melhor := p; end if;
      end loop;
      v_meses := v_meses || v_melhor; v_usados := v_usados || v_melhor;
    end loop;
    v_meses := array(select x from unnest(v_meses) x order by x);
  elsif cardinality(v_pref) > 0 then
    -- Menos meses preferidos do que visitas: cada preferido toma o lugar do mês do ritmo ainda não trocado mais perto (o
    -- próprio mês, se já é do ritmo). Um preferido nunca repete um mês do ritmo que fica, porque esse estaria a distância 0.
    v_meses := v_base;
    foreach p in array v_pref loop
      v_melhor := null; v_dist := 99;
      foreach m in array v_base loop
        continue when m = any(v_usados);
        v_d := least(abs(p - m), 12 - abs(p - m));
        if v_d < v_dist then v_dist := v_d; v_melhor := m; end if;
      end loop;
      v_meses := array_replace(v_meses, v_melhor, -p);
      v_usados := v_usados || v_melhor;
    end loop;
    v_meses := array(select abs(x) from unnest(v_meses) x order by abs(x));
  else
    v_meses := v_base;
  end if;

  foreach m in array v_meses loop
    k := k + 1;
    if p_semana between 1 and 4 then
      v_ini := make_date(p_ano, m, (p_semana - 1) * 7 + 1);
      v_fim := case when p_semana = 4 then (make_date(p_ano, m, 1) + interval '1 month' - interval '1 day')::date else v_ini + 6 end;
    else
      v_ini := make_date(p_ano, m, 1);
      v_fim := (v_ini + interval '1 month' - interval '1 day')::date;
    end if;
    continue when v_fim < p_inicio;
    v_alvo := public.seg_dia_envio(greatest(v_ini, p_inicio));
    continue when v_alvo > v_fim;
    continue when not coalesce(p_renova, false) and p_fim is not null and v_alvo > p_fim;
    n := k; data_alvo := v_alvo; janela_fim := v_fim;
    return next;
  end loop;
end $$;

-- O mesmo, a partir do JSON do contrato (dados).
create or replace function public.ct_plano(p_dados jsonb, p_ano int)
returns table (n int, data_alvo date, janela_fim date)
language sql immutable rows 12 set search_path = public as $$
  select x.n, x.data_alvo, x.janela_fim
  from public.ct_datas(public.seg_data(p_dados ->> 'inicio'), public.seg_data(p_dados ->> 'fim'),
         coalesce(p_dados ->> 'renovaAnual', 'false') = 'true',
         case when jsonb_typeof(p_dados -> 'visitasAno') = 'number' then (p_dados ->> 'visitasAno')::numeric::int end,
         case when jsonb_typeof(p_dados -> 'mesesPreferidos') = 'array'
              then array(select (e #>> '{}')::numeric::int from jsonb_array_elements(p_dados -> 'mesesPreferidos') e where jsonb_typeof(e) = 'number') end,
         case when jsonb_typeof(p_dados -> 'semanaPreferida') = 'number' then (p_dados ->> 'semanaPreferida')::numeric::int end,
         p_ano) x;
$$;

-- A posição de uma visita entre as do contrato nesse ano (para «visita 1 de 3»), pelo mês da data alvo: no primeiro ano
-- as janelas antes do início não contam. Uma visita fora do plano (com pedido, de antes de o contrato mudar) fica sem
-- ordem (a página diz «fora do plano»); de é sempre o número de visitas do plano do ano.
drop view if exists public.v_contrato_visitas;
drop function if exists public.ct_posicao(jsonb, int, int);
create or replace function public.ct_posicao(p_dados jsonb, p_ano int, p_data date)
returns table (ordem int, de int)
language sql immutable rows 1 set search_path = public as $$
  select case when coalesce(bool_or(date_trunc('month', x.data_alvo) = date_trunc('month', p_data)), false)
              then (count(*) filter (where date_trunc('month', x.data_alvo) <= date_trunc('month', p_data)))::int end,
         count(*)::int
  from public.ct_plano(p_dados, p_ano) x;
$$;

-- Gerar (ou acertar) as visitas de um contrato num ano. Nunca duplica e nunca apaga. A visita de cada mês do plano é a
-- linha desse mês (a chave é o mês, não n, porque n muda de sentido quando muda o ritmo):
-- * uma visita com pedido, ou saltada, nunca muda e fica com o mês dela: se esse mês está no plano, é a visita dele; se
--   não está (o contrato mudou depois de a marcar), fica como está, fora do plano;
-- * um mês do plano sem visita fica com uma visita sem pedido de um mês que já não está no plano (muda-lhe a data, e
--   uma retirada volta a prevista); se não há nenhuma, cria-se uma nova (com o n do plano, ou o primeiro livre);
-- * as visitas sem pedido que ficam sem mês do plano passam a «retirada».
-- No ano corrente não se criam nem se mudam para as janelas que acabaram antes de p_desde (por omissão o dia 1 do mês
-- corrente): usar o registo pela primeira vez em dezembro não cria onze visitas atrasadas por contrato. Um contrato
-- inativo não tem plano: as visitas sem pedido ficam todas «retirada».
create or replace function public.contrato_gerar(p_contrato text, p_ano int, p_desde date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; x record; r record; v_cri int := 0; v_atu int := 0; v_ret int := 0; v_desde date; v_quem text := public.seg_quem();
  v_inativo boolean; v_usadas bigint[] := '{}'; v_falta_alvo date[] := '{}'; v_falta_fim date[] := '{}'; v_falta_n int[] := '{}';
  i int; v_n int; v_id bigint;
begin
  if not public.do_escritorio() then raise exception 'sem permissão' using errcode = '42501'; end if;
  select * into c from public.contratos where id = p_contrato for update;
  if not found then raise exception 'contrato não encontrado' using errcode = 'P0001'; end if;
  v_inativo := coalesce(c.dados ->> 'ativo', 'true') = 'false';
  v_desde := coalesce(p_desde, case when p_ano = extract(year from public.seg_hoje())::int then date_trunc('month', public.seg_hoje())::date end);
  -- 1. Cada mês do plano fica com a visita desse mês (primeiro a com pedido ou saltada, depois a prevista).
  for x in select * from public.ct_plano(c.dados, p_ano) q where not v_inativo order by q.data_alvo loop
    select v.id, v.data_alvo, v.janela_fim, v.estado, (v.pedido_id is not null or v.estado = 'saltada') as fixa into r
      from public.contrato_visitas v
     where v.contrato_id = c.id and v.ano = p_ano and v.id <> all(v_usadas)
       and date_trunc('month', v.data_alvo) = date_trunc('month', x.data_alvo)
     order by (v.pedido_id is not null or v.estado = 'saltada') desc, (v.estado = 'prevista') desc, v.n
     limit 1;
    if found then
      v_usadas := v_usadas || r.id;
      if not r.fixa and (v_desde is null or x.janela_fim >= v_desde)
         and (r.data_alvo, r.janela_fim, r.estado) is distinct from (x.data_alvo, x.janela_fim, 'prevista') then
        update public.contrato_visitas set data_alvo = x.data_alvo, janela_fim = x.janela_fim, estado = 'prevista', motivo = null where id = r.id;
        v_atu := v_atu + 1;
      end if;
    elsif v_desde is null or x.janela_fim >= v_desde then
      v_falta_alvo := v_falta_alvo || x.data_alvo; v_falta_fim := v_falta_fim || x.janela_fim; v_falta_n := v_falta_n || x.n;
    end if;
  end loop;
  -- 2. Os meses do plano ainda sem visita: uma visita sem pedido que sobrou (de um mês fora do plano), ou uma nova.
  for i in 1 .. coalesce(array_length(v_falta_alvo, 1), 0) loop
    select v.id into r from public.contrato_visitas v
     where v.contrato_id = c.id and v.ano = p_ano and v.id <> all(v_usadas) and v.pedido_id is null and v.estado in ('prevista', 'retirada')
     order by (v.estado = 'prevista') desc, v.n limit 1;
    if found then
      update public.contrato_visitas set data_alvo = v_falta_alvo[i], janela_fim = v_falta_fim[i], estado = 'prevista', motivo = null where id = r.id;
      v_usadas := v_usadas || r.id; v_atu := v_atu + 1;
    else
      v_n := v_falta_n[i];
      if exists (select 1 from public.contrato_visitas v where v.contrato_id = c.id and v.ano = p_ano and v.n = v_n) then
        select min(k) into v_n from generate_series(1, 12) k
         where not exists (select 1 from public.contrato_visitas v where v.contrato_id = c.id and v.ano = p_ano and v.n = k);
        if v_n is null then raise exception 'o contrato já tem 12 visitas em %', p_ano using errcode = 'P0001'; end if;
      end if;
      insert into public.contrato_visitas (contrato_id, ano, n, data_alvo, janela_fim, criado_por)
        values (c.id, p_ano, v_n, v_falta_alvo[i], v_falta_fim[i], v_quem) returning id into v_id;
      v_usadas := v_usadas || v_id; v_cri := v_cri + 1;
    end if;
  end loop;
  -- 3. As que ficaram sem mês do plano, sem pedido: retiradas (nunca apagadas).
  update public.contrato_visitas v set estado = 'retirada', motivo = 'Já não faz parte do plano do contrato'
    where v.contrato_id = c.id and v.ano = p_ano and v.estado = 'prevista' and v.pedido_id is null and v.id <> all(v_usadas);
  get diagnostics v_ret = row_count;
  return jsonb_build_object('criadas', v_cri, 'atualizadas', v_atu, 'retiradas', v_ret) || case when v_inativo then '{"inativo": true}'::jsonb else '{}'::jsonb end;
end $$;

-- O mesmo para todos os contratos ativos.
create or replace function public.contrato_gerar_todos(p_ano int, p_desde date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; r jsonb; v_cri int := 0; v_atu int := 0; v_ret int := 0; v_n int := 0;
begin
  if not public.do_escritorio() then raise exception 'sem permissão' using errcode = '42501'; end if;
  for c in select id from public.contratos where coalesce(dados ->> 'ativo', 'true') <> 'false' order by id loop
    r := public.contrato_gerar(c.id, p_ano, p_desde);
    v_cri := v_cri + (r ->> 'criadas')::int; v_atu := v_atu + (r ->> 'atualizadas')::int; v_ret := v_ret + (r ->> 'retiradas')::int; v_n := v_n + 1;
  end loop;
  return jsonb_build_object('contratos', v_n, 'criadas', v_cri, 'atualizadas', v_atu, 'retiradas', v_ret);
end $$;

-- «Marcar» uma visita: o pedido dela (manutenção, origem «contrato», visita por marcar), criado só agora. Se a visita já
-- tem um pedido vivo, devolve esse. Um pedido perdido conta como vivo só se foi fechado «sem fatura (garantia ou
-- contrato)» (a visita foi feita); perdido por outra razão, cria-se um novo. O número é o seguinte do ano corrente
-- (PEDnnnn_AAAA), com o mesmo cadeado e o mesmo formato de pedido_do_site (site.sql). Não leva valor nem preços.
create or replace function public.contrato_visita_pedido(p_visita bigint)
returns text language plpgsql security definer set search_path = public as $$
declare
  v record; c record; cl jsonb; d jsonb; v_id text; v_max int; v_ordem int; v_de int; v_eq jsonb; v_desc text; v_txt text;
  v_ano int := extract(year from public.seg_hoje())::int; v_hoje date := public.seg_hoje();
  v_agora text := public.seg_iso(public.seg_agora()); v_quem text := public.seg_quem(); v_tel text; v_email text;
begin
  if not public.do_escritorio() then raise exception 'sem permissão' using errcode = '42501'; end if;
  select * into v from public.contrato_visitas where id = p_visita for update;
  if not found then raise exception 'visita não encontrada' using errcode = 'P0001'; end if;
  if v.pedido_id is not null then
    select p.dados into d from public.pedidos p where p.id = v.pedido_id;
    if d is not null and not (d ->> 'estado' = 'perdido' and coalesce(d ->> 'motivo', '') <> 'Sem fatura (garantia ou contrato)') then
      return v.pedido_id;
    end if;
  end if;
  if v.estado <> 'prevista' then raise exception 'esta visita já não está prevista (%)', v.estado using errcode = 'P0001'; end if;
  select * into c from public.contratos where id = v.contrato_id;
  if coalesce(c.dados ->> 'ativo', 'true') = 'false'
     or (coalesce(c.dados ->> 'renovaAnual', 'false') <> 'true' and public.seg_data(c.dados ->> 'fim') < v.data_alvo) then
    raise exception 'o contrato já não está ativo nesta data: «Gerar visitas do ano» acerta as visitas' using errcode = 'P0001';
  end if;
  select x.dados into cl from public.clientes x where x.id = c.cliente_id;
  cl := coalesce(cl, '{}'::jsonb);
  select x.ordem, x.de into v_ordem, v_de from public.ct_posicao(c.dados, v.ano, v.data_alvo) x;
  v_txt := case when v_ordem is null then 'visita fora do plano de ' || v.ano else 'visita ' || v_ordem || ' de ' || v_de || ' de ' || v.ano end;
  v_eq := case when jsonb_typeof(c.dados -> 'equipamentos') = 'array' then c.dados -> 'equipamentos' else '[]'::jsonb end;
  v_desc := concat_ws(E'\n',
    'Manutenção do contrato: ' || v_txt || ', até ' || to_char(v.janela_fim, 'DD/MM/YYYY') || '.',
    (select 'Equipamentos: ' || string_agg(concat_ws(' ', e ->> 'tipo', e ->> 'marca', e ->> 'modelo', case when coalesce(e ->> 'serie', '') <> '' then 'n.º ' || (e ->> 'serie') end,
                                                     case when coalesce(e ->> 'local', '') <> '' then '(' || (e ->> 'local') || ')' end), '; ') || '.'
       from jsonb_array_elements(v_eq) e having count(*) > 0),
    case when coalesce(c.dados ->> 'locais', '') <> '' then 'Locais: ' || (c.dados ->> 'locais') end,
    case when coalesce(c.dados ->> 'nota', '') <> '' then 'Nota: ' || (c.dados ->> 'nota') end);
  v_tel := nullif(btrim(coalesce(cl ->> 'telefone', '')), '');
  v_email := nullif(btrim(coalesce(cl ->> 'email', '')), '');
  v_txt := 'Pedido criado a partir do contrato: ' || v_txt;

  perform pg_advisory_xact_lock(hashtext('pedidos_numero'));
  select coalesce(max((regexp_match(id, '^PED(\d{4})_(\d{4})$'))[1]::int), 0) into v_max
    from (select p.id from public.pedidos p union all select e.pedido_id from public.eventos e) n where id ~ ('^PED\d{4}_' || v_ano || '$'); -- com os apagados: um número não volta a servir
  v_id := 'PED' || lpad((v_max + 1)::text, 4, '0') || '_' || v_ano;
  insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values (v_id, jsonb_build_object(
    'cliente', coalesce(nullif(cl ->> 'nome', ''), c.cliente_id),
    'contacto', coalesce(v_tel, v_email),
    'email', v_email,
    'contactoNome', nullif(cl ->> 'contacto', ''),
    'canal', case when v_tel is null and v_email is not null then 'email' else 'telefone' end,
    'localidade', coalesce(nullif(cl ->> 'morada', ''), nullif(cl ->> 'localidade', '')),
    'tipo', 'manutencao',
    'origem', 'contrato',
    'unidades', greatest(jsonb_array_length(v_eq), 1),
    'dataImposta', false,
    'descricao', v_desc,
    'dataPedido', v_hoje::text,
    'estado', 'visita_por_marcar',
    'entrouNoEstado', v_agora,
    'criado', v_agora,
    'prioridade', 'P3',
    'prioridadeEntrada', 'P3',
    'dono', coalesce(nullif(cl ->> 'dono', ''), v_quem),
    'proximaAcao', 'Marcar a manutenção do contrato',
    'dataProximaAcao', v_hoje::text,
    'dataAlvo', v.data_alvo::text,
    'contrato', jsonb_build_object('id', c.id, 'visita', v.id, 'ano', v.ano, 'n', v.n, 'ordem', v_ordem, 'de', v_de),
    'acumuladoH', 0, 'seguimentos', 0, 'escalado', false, 'porConfirmar', false,
    'num', null, 'valor', null,
    'atualizado', v_agora, 'atualizadoPor', v_quem,
    'historico', jsonb_build_array(jsonb_build_object('em', v_agora, 'texto', v_txt, 'por', v_quem))
  ), 1, now(), coalesce(auth.jwt() ->> 'email', v_quem));
  insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (v_id, v_quem, v_txt, 'visita_por_marcar', 'P3');
  update public.contrato_visitas set pedido_id = v_id where id = v.id;
  return v_id;
end $$;

-- Saltar uma visita (o cliente recusou ou cancelou): sai da conta do mês, com o motivo. Ainda sem botão na página: quem
-- o pode fazer e se conta como falhada é decisão do dono (por agora, só chefe e escritório, e não conta).
create or replace function public.contrato_visita_saltar(p_visita bigint, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.do_escritorio() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then raise exception 'falta o motivo' using errcode = 'P0001'; end if;
  update public.contrato_visitas set estado = 'saltada', motivo = left(btrim(p_motivo), 300) where id = p_visita and estado = 'prevista';
  if not found then raise exception 'visita não encontrada ou já não prevista' using errcode = 'P0001'; end if;
end $$;

-- ---------- Vista e cobertura do mês ----------

-- O estado de cada visita, para a lista dos contratos e a agenda: retirada, saltada, feita (marcação feita, pedido por
-- faturar, faturado ou resolvido, ou fechado «sem fatura (garantia ou contrato)»), marcada (marcação marcada ou
-- confirmada, em qualquer dia) ou por_marcar. Um pedido perdido por outra razão volta a por_marcar.
create view public.v_contrato_visitas with (security_invoker = true) as
select v.id, v.contrato_id, c.cliente_id, coalesce(nullif(cl.dados ->> 'nome', ''), c.cliente_id) as cliente,
       v.ano, v.n, pos.ordem, pos.de,
       v.data_alvo, v.janela_fim, v.estado, v.motivo, v.pedido_id, p.dados ->> 'estado' as estado_pedido,
       m.id as marcacao_id, m.inicio as marcacao_inicio, m.estado as marcacao_estado,
       (select array_agg(t.nome order by array_position(m.tecnicos, t.id)) from public.tecnicos t where t.id = any(m.tecnicos)) as tecnicos,
       case
         when v.estado in ('retirada', 'saltada') then v.estado
         when p.dados ->> 'estado' = 'perdido' and coalesce(p.dados ->> 'motivo', '') <> 'Sem fatura (garantia ou contrato)' then 'por_marcar'
         when m.estado = 'feita' or p.dados ->> 'estado' in ('por_faturar', 'faturado', 'resolvido')
              or (p.dados ->> 'estado' = 'perdido' and p.dados ->> 'motivo' = 'Sem fatura (garantia ou contrato)') then 'feita'
         when m.estado in ('marcada', 'confirmada') then 'marcada'
         else 'por_marcar' end as estado_visita
from public.contrato_visitas v
join public.contratos c on c.id = v.contrato_id
left join public.clientes cl on cl.id = c.cliente_id
left join public.pedidos p on p.id = v.pedido_id
cross join lateral public.ct_posicao(c.dados, v.ano, v.data_alvo) pos
left join lateral (
  select x.id, x.inicio, x.estado, x.tecnicos from public.marcacoes x
  where v.pedido_id is not null and x.pedido_id = v.pedido_id and x.estado in ('marcada', 'confirmada', 'feita')
  order by (x.estado = 'feita') desc, x.inicio desc limit 1
) m on true;

-- O número da fase 3 para um mês dado (nunca lê o dia de hoje: serve os testes e o relatório semanal). Conta pelo plano
-- dos contratos ativos (ct_plano), não só pelas visitas já geradas, para um ano novo antes de «Gerar» não parecer em dia:
-- devidas: os meses do plano nesse mês, menos os da visita saltada; marcadas, feitas e por_marcar: o estado da visita
-- desse mês; sem_gerar: devidas ainda sem visita gerada (contam em por_marcar); atrasadas: visitas previstas de meses
-- anteriores que continuam por marcar.
drop function if exists public.contratos_cobertura(date);
create function public.contratos_cobertura(p_mes date)
returns table (devidas int, marcadas int, feitas int, por_marcar int, atrasadas int, sem_gerar int)
language sql stable security invoker rows 1 set search_path = public as $$
  with i as (select date_trunc('month', p_mes)::date as de, (date_trunc('month', p_mes) + interval '1 month')::date as ate),
  pl as (
    select c.id as contrato_id
      from public.contratos c cross join i
      cross join lateral public.ct_plano(c.dados, extract(year from i.de)::int) q
     where coalesce(c.dados ->> 'ativo', 'true') <> 'false' and q.data_alvo >= i.de and q.data_alvo < i.ate),
  x as (
    select v.estado, v.estado_visita
      from pl cross join i
      left join lateral (
        select y.estado, y.estado_visita from public.v_contrato_visitas y
         where y.contrato_id = pl.contrato_id and y.estado in ('prevista', 'saltada') and y.data_alvo >= i.de and y.data_alvo < i.ate
         order by (y.estado = 'prevista') desc, y.n limit 1) v on true)
  select count(*) filter (where x.estado is distinct from 'saltada')::int,
         count(*) filter (where x.estado = 'prevista' and x.estado_visita = 'marcada')::int,
         count(*) filter (where x.estado = 'prevista' and x.estado_visita = 'feita')::int,
         count(*) filter (where x.estado is null or (x.estado = 'prevista' and x.estado_visita = 'por_marcar'))::int,
         (select count(*) from public.v_contrato_visitas y, i where y.estado = 'prevista' and y.janela_fim < i.de and y.estado_visita = 'por_marcar')::int,
         count(*) filter (where x.estado is null)::int
  from x;
$$;

-- ---------- Permissões ----------
revoke all on public.v_contrato_visitas from public, anon, authenticated;
grant select on public.v_contrato_visitas to authenticated;

do $$
declare f text;
begin
  -- Interna (gatilho).
  execute 'revoke all on function public.ct_carimbo() from public, anon, authenticated';
  -- A página do escritório (cada uma confirma do_escritorio(), ou lê com RLS).
  foreach f in array array['ct_datas(date, date, boolean, int, int[], int, int)', 'ct_plano(jsonb, int)', 'ct_posicao(jsonb, int, date)', 'contrato_gerar(text, int, date)',
                           'contrato_gerar_todos(int, date)', 'contrato_visita_pedido(bigint)', 'contrato_visita_saltar(bigint, text)',
                           'contratos_cobertura(date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'contratos') then
      alter publication supabase_realtime add table public.contratos;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'contrato_visitas') then
      alter publication supabase_realtime add table public.contrato_visitas;
    end if;
  end if;
end $$;
