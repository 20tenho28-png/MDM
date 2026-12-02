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
-- Sem preços na base de dados: os valores e a faturação são decisões do dono e o técnico nunca os vê.
alter table public.contratos drop constraint if exists contratos_sem_precos;
alter table public.contratos add constraint contratos_sem_precos check (not (dados ?| array['valor', 'preco', 'valorAnual', 'precoAnual']));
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
-- As datas de um contrato num ano. O ritmo ancora no mês de início (de 12/visitas em 12/visitas meses), por isso continua
-- de um ano para o outro. Com tantos meses preferidos como visitas, usam-se esses; com menos ou mais, cada mês do ritmo
-- passa para o mês preferido livre mais perto. A data alvo é o primeiro dia útil do mês (ou da semana preferida: 1.ª é
-- de 1 a 7, 2.ª de 8 a 14, 3.ª de 15 a 21, 4.ª de 22 ao fim do mês) e a janela acaba no fim desse mês ou dessa semana.
-- Caem as janelas que acabam antes do início, e as que começam depois do fim quando não renova todos os anos.
-- n numera o plano do ano inteiro (sem cortes), para não mudar quando o contrato começa a meio do ano.
create or replace function public.ct_datas(p_inicio date, p_fim date, p_renova boolean, p_visitas int, p_meses int[], p_semana int, p_ano int)
returns table (n int, data_alvo date, janela_fim date)
language plpgsql immutable set search_path = public as $$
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
  elsif cardinality(v_pref) > 0 then
    foreach m in array v_base loop
      v_melhor := null; v_dist := 99;
      foreach p in array v_pref loop
        continue when p = any(v_usados);
        v_d := least(abs(p - m), 12 - abs(p - m));
        if v_d < v_dist then v_dist := v_d; v_melhor := p; end if;
      end loop;
      if v_melhor is null then v_meses := v_meses || m; else v_meses := v_meses || v_melhor; v_usados := v_usados || v_melhor; end if;
    end loop;
    v_meses := array(select distinct x from unnest(v_meses) x order by x);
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
    continue when not coalesce(p_renova, false) and p_fim is not null and v_alvo > p_fim;
    n := k; data_alvo := v_alvo; janela_fim := greatest(v_fim, v_alvo);
    return next;
  end loop;
end $$;

-- O mesmo, a partir do JSON do contrato (dados).
create or replace function public.ct_plano(p_dados jsonb, p_ano int)
returns table (n int, data_alvo date, janela_fim date)
language sql immutable set search_path = public as $$
  select x.n, x.data_alvo, x.janela_fim
  from public.ct_datas(public.seg_data(p_dados ->> 'inicio'), public.seg_data(p_dados ->> 'fim'),
         coalesce(p_dados ->> 'renovaAnual', 'false') = 'true',
         case when jsonb_typeof(p_dados -> 'visitasAno') = 'number' then (p_dados ->> 'visitasAno')::numeric::int end,
         case when jsonb_typeof(p_dados -> 'mesesPreferidos') = 'array'
              then array(select (e #>> '{}')::numeric::int from jsonb_array_elements(p_dados -> 'mesesPreferidos') e where jsonb_typeof(e) = 'number') end,
         case when jsonb_typeof(p_dados -> 'semanaPreferida') = 'number' then (p_dados ->> 'semanaPreferida')::numeric::int end,
         p_ano) x;
$$;

-- A posição de uma visita entre as do contrato nesse ano (para «visita 1 de 3»): n é o lugar no ritmo do ano inteiro
-- (a chave), e no primeiro ano as janelas antes do início não contam. Uma visita que saiu do plano (retirada) fica com n.
create or replace function public.ct_posicao(p_dados jsonb, p_ano int, p_n int)
returns table (ordem int, de int)
language sql immutable set search_path = public as $$
  select case when coalesce(bool_or(x.n = p_n), false) then (count(*) filter (where x.n <= p_n))::int else p_n end,
         greatest(count(*)::int, case when coalesce(bool_or(x.n = p_n), false) then 0 else p_n end)
  from public.ct_plano(p_dados, p_ano) x;
$$;

-- Gerar (ou acertar) as visitas de um contrato num ano. Nunca duplica e nunca apaga:
-- * cria as que faltam (on conflict não faz nada);
-- * muda a data das que ainda estão previstas sem pedido (o contrato mudou), e volta a pôr previstas as retiradas que
--   voltaram ao plano;
-- * as que já não estão no plano, sem pedido, ficam «retirada»; uma visita com pedido ou saltada nunca muda.
-- No ano corrente salta as janelas que acabaram antes de p_desde (por omissão o dia 1 do mês corrente): usar o registo
-- pela primeira vez em dezembro não cria onze visitas atrasadas por contrato. n continua o do ano inteiro.
create or replace function public.contrato_gerar(p_contrato text, p_ano int, p_desde date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; x record; k int; v_cri int := 0; v_atu int := 0; v_ret int := 0; v_desde date; v_quem text := public.seg_quem();
begin
  if not public.do_escritorio() then raise exception 'sem permissão' using errcode = '42501'; end if;
  select * into c from public.contratos where id = p_contrato for update;
  if not found then raise exception 'contrato não encontrado' using errcode = 'P0001'; end if;
  if coalesce(c.dados ->> 'ativo', 'true') = 'false' then
    return jsonb_build_object('criadas', 0, 'atualizadas', 0, 'retiradas', 0, 'inativo', true);
  end if;
  v_desde := coalesce(p_desde, case when p_ano = extract(year from public.seg_hoje())::int then date_trunc('month', public.seg_hoje())::date end);
  for x in select * from public.ct_plano(c.dados, p_ano) loop
    continue when v_desde is not null and x.janela_fim < v_desde;
    insert into public.contrato_visitas (contrato_id, ano, n, data_alvo, janela_fim, criado_por)
      values (c.id, p_ano, x.n, x.data_alvo, x.janela_fim, v_quem)
      on conflict (contrato_id, ano, n) do nothing;
    get diagnostics k = row_count;
    if k > 0 then v_cri := v_cri + 1; continue; end if;
    update public.contrato_visitas v set data_alvo = x.data_alvo, janela_fim = x.janela_fim, estado = 'prevista', motivo = null
      where v.contrato_id = c.id and v.ano = p_ano and v.n = x.n and v.pedido_id is null and v.estado in ('prevista', 'retirada')
        and (v.data_alvo, v.janela_fim, v.estado) is distinct from (x.data_alvo, x.janela_fim, 'prevista');
    get diagnostics k = row_count;
    v_atu := v_atu + k;
  end loop;
  update public.contrato_visitas v set estado = 'retirada', motivo = 'Já não faz parte do plano do contrato'
    where v.contrato_id = c.id and v.ano = p_ano and v.estado = 'prevista' and v.pedido_id is null
      and not exists (select 1 from public.ct_plano(c.dados, p_ano) q where q.n = v.n);
  get diagnostics v_ret = row_count;
  return jsonb_build_object('criadas', v_cri, 'atualizadas', v_atu, 'retiradas', v_ret);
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
  select x.dados into cl from public.clientes x where x.id = c.cliente_id;
  cl := coalesce(cl, '{}'::jsonb);
  select x.ordem, x.de into v_ordem, v_de from public.ct_posicao(c.dados, v.ano, v.n) x;
  v_eq := case when jsonb_typeof(c.dados -> 'equipamentos') = 'array' then c.dados -> 'equipamentos' else '[]'::jsonb end;
  v_desc := concat_ws(E'\n',
    'Manutenção do contrato: visita ' || v_ordem || ' de ' || v_de || ' de ' || v.ano || ', até ' || to_char(v.janela_fim, 'DD/MM/YYYY') || '.',
    (select 'Equipamentos: ' || string_agg(concat_ws(' ', e ->> 'tipo', e ->> 'marca', e ->> 'modelo', case when coalesce(e ->> 'serie', '') <> '' then 'n.º ' || (e ->> 'serie') end,
                                                     case when coalesce(e ->> 'local', '') <> '' then '(' || (e ->> 'local') || ')' end), '; ') || '.'
       from jsonb_array_elements(v_eq) e having count(*) > 0),
    case when coalesce(c.dados ->> 'locais', '') <> '' then 'Locais: ' || (c.dados ->> 'locais') end,
    case when coalesce(c.dados ->> 'nota', '') <> '' then 'Nota: ' || (c.dados ->> 'nota') end);
  v_tel := nullif(btrim(coalesce(cl ->> 'telefone', '')), '');
  v_email := nullif(btrim(coalesce(cl ->> 'email', '')), '');
  v_txt := 'Pedido criado a partir do contrato: visita ' || v_ordem || ' de ' || v_de || ' de ' || v.ano;

  perform pg_advisory_xact_lock(hashtext('pedidos_numero'));
  select coalesce(max((regexp_match(id, '^PED(\d{4})_(\d{4})$'))[1]::int), 0) into v_max
    from public.pedidos where id ~ ('^PED\d{4}_' || v_ano || '$');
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
    'historico', jsonb_build_array(jsonb_build_object('em', v_agora, 'texto', v_txt))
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

drop view if exists public.v_contrato_visitas;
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
cross join lateral public.ct_posicao(c.dados, v.ano, v.n) pos
left join lateral (
  select x.id, x.inicio, x.estado, x.tecnicos from public.marcacoes x
  where v.pedido_id is not null and x.pedido_id = v.pedido_id and x.estado in ('marcada', 'confirmada', 'feita')
  order by (x.estado = 'feita') desc, x.inicio desc limit 1
) m on true;

-- O número da fase 3 para um mês dado (nunca lê o dia de hoje: serve os testes e o relatório semanal).
-- devidas: as visitas previstas com a data alvo nesse mês (as saltadas e retiradas não contam); atrasadas: as de meses
-- anteriores que continuam por marcar.
create or replace function public.contratos_cobertura(p_mes date)
returns table (devidas int, marcadas int, feitas int, por_marcar int, atrasadas int)
language sql stable security invoker set search_path = public as $$
  with x as (select * from public.v_contrato_visitas where estado = 'prevista'),
       i as (select date_trunc('month', p_mes)::date as de, (date_trunc('month', p_mes) + interval '1 month')::date as ate)
  select count(*) filter (where x.data_alvo >= i.de and x.data_alvo < i.ate)::int,
         count(*) filter (where x.data_alvo >= i.de and x.data_alvo < i.ate and x.estado_visita = 'marcada')::int,
         count(*) filter (where x.data_alvo >= i.de and x.data_alvo < i.ate and x.estado_visita = 'feita')::int,
         count(*) filter (where x.data_alvo >= i.de and x.data_alvo < i.ate and x.estado_visita = 'por_marcar')::int,
         count(*) filter (where x.janela_fim < i.de and x.estado_visita = 'por_marcar')::int
  from x cross join i;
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
  foreach f in array array['ct_datas(date, date, boolean, int, int[], int, int)', 'ct_plano(jsonb, int)', 'ct_posicao(jsonb, int, int)', 'contrato_gerar(text, int, date)',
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
