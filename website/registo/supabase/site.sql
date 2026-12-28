-- Entrada dos pedidos do site no registo: o que já corre no projeto Supabase da MDM e não estava no repositório, escrito
-- aqui a partir do que lá está (só esquema, nenhuma linha de nenhuma tabela, nenhuma chave).
-- Corre-se no SQL Editor do projeto Supabase da MDM, depois de migracao.sql, painel.sql e seguimentos.sql (usa a tabela
-- pedidos, as funções data_de e instante_de e a coluna calculada pagamento_data). Pode correr outra vez sem estragar nada.
--
-- * segredos: o resumo (SHA-256) de chaves que só o servidor conhece. Ninguém da API a lê ou escreve (RLS ligada, sem
--   regras, sem privilégios para anon nem authenticated); só o SQL Editor e a chave de serviço lhe chegam. A linha
--   «site_entrada» guarda o resumo da chave que a ponte do site envia (a função do Netlify
--   netlify/functions/submission-created.mjs, que a lê da variável de ambiente SITE_ENTRADA_CHAVE); põe-se (e muda-se)
--   à mão no SQL Editor, com a chave no sítio de <a chave>, e a chave em si nunca se escreve num ficheiro do repositório:
--     insert into public.segredos (nome, hash) values ('site_entrada', encode(extensions.digest('<a chave>', 'sha256'), 'hex'))
--       on conflict (nome) do update set hash = excluded.hash, atualizado = now();
-- * pedido_do_site(): a entrada do formulário do site. Quem a chama (a ponte do Netlify, sem sessão, com a chave
--   publicável; é ela que traduz o serviço do site para um dos quatro tipos, e o que não for um deles entra sem tipo)
--   tem de enviar a chave certa; com a chave errada, ou sem a linha em segredos, recusa com «sem permissão». Cria o pedido «novo»,
--   com o número seguinte do ano (PEDnnnn_AAAA), e o evento correspondente. O dono é o dos pedidos do site escolhido em
--   Definições › Seguimentos (config «seguimentos», «donoSite»); sem ele, o «chefe»; sem os dois, entra sem dono. A mesma referência do site devolve o pedido
--   que já existe. Se chegar sem telefone nem email, entra na mesma (o prazo continua a contar) com a próxima ação
--   «Completar contacto (ver email do Netlify, ref. X)» e a nota «sem telefone nem email» no histórico e no evento.
--   Possível duplicado (entrega 7): se já houver outro pedido aberto com o mesmo telefone (só os dígitos, sem o
--   indicativo 351) ou o mesmo email (em minúsculas), o pedido novo entra na mesma, com dados.possivelDuplicado (o
--   número do outro e se foi pelo telefone ou pelo email) e uma nota no histórico. Nada se junta sozinho.
--   É a única função que anon corre para além das ligações de marcação (agenda.sql); os privilégios de anon nas
--   tabelas foram retirados (migracao.sql).
-- * tel_norm() e email_norm(): o telefone só com os dígitos, sem 00351 nem 351 à frente (nulo com menos de 9 dígitos),
--   e o primeiro email do texto em minúsculas. tels_norm(): os telefones de um contacto, um a um («912 000 111 / 213 000 222» são
--   dois). A página compara da mesma maneira no aviso «Já tem PEDxxxx aberto».
-- * origem_canal() e v_funil_canal: de que canal veio cada pedido (site, WhatsApp, telefone, presencial, ou «contrato»,
--   as visitas dos contratos de manutenção, contratos.sql) e o funil de cada
--   um por mês. Só a equipa autorizada lê a vista (as regras das tabelas aplicam-se por baixo, via security_invoker).
-- * Tempo até ao primeiro contacto (entrega 8): v_funil_canal conta do registo do pedido ao primeiro contacto real
--   (dados.primeiroContacto, gravado uma só vez pelo gatilho seg_primeiro_contacto, seguimentos.sql), e não ao último,
--   que crescia a cada seguimento e dava zero nos pedidos registados à mão; a coluna nova
--   mediana_horas_uteis_ate_contacto é a mediana em horas úteis. v_primeiro_contacto dá o mesmo por canal, nos últimos
--   90 dias, para o Painel. Os pedidos sem primeiro contacto (os de antes deste SQL, e os ainda sem contacto) não entram
--   na mediana: contam em sem_contacto_registado.
-- * v_escalados_hoje: o bloco «Escalados hoje» do Painel (só leitura). Os pedidos do site em Novo, sem contacto com o
--   cliente, com o prazo da primeira resposta passado (seg_primeira_resposta, seguimentos.sql), com o dia em que a
--   tarefa diária os escalou (nulo se ainda não correu desde que passaram o prazo).

create table if not exists public.segredos (
  nome text primary key,
  hash text not null,
  atualizado timestamptz not null default now()
);
alter table public.segredos enable row level security;
revoke all on table public.segredos from public, anon, authenticated;
grant select, insert, update, delete on table public.segredos to service_role;

create or replace function public.origem_canal(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when nullif(btrim(coalesce(t,'')),'') is null then 'sem_origem'
    when lower(btrim(t)) = 'contrato' then 'contrato'
    when lower(t) like '%whats%' then 'whatsapp'
    when lower(t) ~ '(site|web|form|imap|email|e-mail|mail)' then 'site'
    when lower(t) ~ '(telef|chamada|call|tlm|movel|móvel|fixo)' then 'telefone'
    when lower(t) ~ '(presencial|balc|walk|loja|escrit)' then 'presencial'
    else 'outro' end
$$;
revoke all on function public.origem_canal(text) from public, anon;
grant execute on function public.origem_canal(text) to authenticated;

create or replace function public.tel_norm(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when length(d) >= 9 then d end
  from (select case when x like '00351%' and length(x) > 11 then substr(x, 6)
                    when x like '351%' and length(x) > 9 then substr(x, 4)
                    else x end as d
        from (select regexp_replace(coalesce(t, ''), '[^0-9]', '', 'g') as x) a) b
$$;
revoke all on function public.tel_norm(text) from public, anon;
grant execute on function public.tel_norm(text) to authenticated;

-- Um número escrito só com algarismos (e o «+» à frente, se o tiver): com o indicativo do país, ou '' se não estiver certo. Válido:
-- 9 algarismos, com ou sem o 351, ou 8 a 15 com o indicativo de outro país.
create or replace function public.tel_num(d text)
returns text language sql immutable set search_path = public as $$
  select case when n like '351%' and (fora or length(n) > 9) then case when length(n) = 12 then n else '' end
              when fora then case when length(n) between 8 and 15 then n else '' end
              when length(n) = 9 then '351' || n else '' end
  from (select d ~ '^(\+|00)[1-9]' as fora, regexp_replace(d, '^(\+|00)', '') as n) x;
$$;
-- Os telefones de um contacto, para comparar um a um: só os dígitos, sem o indicativo de Portugal. A mesma conta de telefonesDe e
-- telsDe, na página: quem muda um lado muda o outro (a suite registo-escritorio-casos compara os dois). Os espaços vão escritos um
-- a um porque o «\s» do JavaScript apanha o espaço que não parte e o do Postgres não.
create or replace function public.tels_norm(t text)
returns text[] language plpgsql immutable set search_path = public as $$
declare
  e constant text := '\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  r text[] := '{}'; v_troco text; gs text[]; k int; a int; b int; n text; achou int;
begin
  for v_troco in select m[1] from regexp_matches(regexp_replace(coalesce(t, ''), '[^' || e || ',;<>()]+@[^' || e || ',;<>()]*', ' | ', 'g'),
      '\(?(?:\+|00)?\(?[0-9][0-9' || e || '.()-]*', 'g') m loop
    -- Dois números só com um espaço entre eles separam-se pelos grupos de algarismos («912 000 111 213 000 222»).
    gs := array(select m[1] from regexp_matches(v_troco, '\+?[0-9]+', 'g') m);
    k := cardinality(gs); a := 1;
    while a <= k loop
      achou := null;
      if a = 1 or gs[a] !~ '^00(?!351)' then -- a meio, «001» é o fim de um código postal, não um indicativo
        for b in a .. k loop
          n := public.tel_num(array_to_string(gs[a:b], ''));
          -- Um número português a meio do troço começa por 2, 3 ou 6 a 9; um de fora só acaba onde começa outro.
          if n <> '' and (case when n like '351%' then (b = k and a = 1) or n ~ '^351(?!351)[236-9]' else b = k or public.tel_num(array_to_string(gs[b + 1:k], '')) <> '' end) then
            achou := b; exit;
          end if;
        end loop;
      end if;
      if achou is null then a := a + 1; continue; end if;
      if length(n) = 12 and n like '351%' then n := substr(n, 4); end if;
      if not n = any(r) then r := r || n; end if;
      a := achou + 1;
    end loop;
  end loop;
  -- Num texto sem nenhum telefone certo valem os dígitos todos, como sempre.
  if cardinality(r) = 0 and public.tel_norm(t) is not null then r := array[public.tel_norm(t)]; end if;
  return r;
end $$;
revoke all on function public.tel_num(text), public.tels_norm(text) from public, anon;
grant execute on function public.tel_num(text), public.tels_norm(text) to authenticated;

create or replace function public.email_norm(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select lower((regexp_match(coalesce(t, ''), '[^[:space:]<>,;()]+@[^[:space:]<>,;()]+'))[1])
$$;
revoke all on function public.email_norm(text) from public, anon;
grant execute on function public.email_norm(text) to authenticated;

create or replace function public.pedido_do_site(p_chave text, p_referencia text, p_formulario text, p_cliente text, p_telefone text,
  p_email text, p_tipo text, p_localidade text, p_descricao text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_id text;
  v_ano int := extract(year from (now() at time zone 'Europe/Lisbon'))::int;
  v_hoje date := (now() at time zone 'Europe/Lisbon')::date;
  v_agora text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_max int;
  v_tipo text := case when p_tipo in ('instalacao','manutencao','reparacao','obra') then p_tipo else null end;
  v_prio text;
  v_contacto text;
  v_cliente text := left(nullif(btrim(coalesce(p_cliente, '')), ''), 120);
  v_ref text := left(nullif(btrim(coalesce(p_referencia, '')), ''), 60);
  v_texto text;
  v_dono text := public.seg_dono_site(coalesce((select c.valor from public.config c where c.chave = 'seguimentos'), '{}'::jsonb));
  v_tel text[] := nullif(public.tels_norm(p_telefone), '{}');
  v_mail text := public.email_norm(p_email);
  v_dup text;
  v_dup_por text;
begin
  select hash into v_hash from public.segredos where nome = 'site_entrada';
  if v_hash is null or p_chave is null or encode(extensions.digest(p_chave, 'sha256'), 'hex') <> v_hash then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if v_ref is not null then
    select id into v_id from public.pedidos where dados ->> 'referenciaSite' = v_ref limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('pedidos_numero'));
  select coalesce(max((regexp_match(id, '^PED(\d{4})_(\d{4})$'))[1]::int), 0) into v_max
    from (select p.id from public.pedidos p union all select e.pedido_id from public.eventos e) n where id ~ ('^PED\d{4}_' || v_ano || '$'); -- com os apagados: um número não volta a servir
  v_id := 'PED' || lpad((v_max + 1)::text, 4, '0') || '_' || v_ano;
  v_prio := case v_tipo when 'reparacao' then 'P1' when 'obra' then 'P2' else 'P3' end;
  v_contacto := coalesce(nullif(btrim(coalesce(p_telefone, '')), ''), nullif(btrim(coalesce(p_email, '')), ''));
  v_texto := 'Pedido do site' || case when v_ref is not null then ' (' || v_ref || ')' else '' end
    || case when v_contacto is null then ', sem telefone nem email' else '' end;
  -- Possível duplicado: outro pedido aberto com o mesmo telefone ou email (o mais antigo). Entra na mesma.
  if v_tel is not null or v_mail is not null then
    select o.id, case when v_tel is not null and public.tels_norm(o.dados ->> 'contacto') && v_tel then 'telefone' else 'email' end
      into v_dup, v_dup_por
      from public.pedidos o
     where coalesce(o.dados ->> 'estado', '') not in ('resolvido', 'perdido')
       and ((v_tel is not null and public.tels_norm(o.dados ->> 'contacto') && v_tel)
         or (v_mail is not null and (public.email_norm(o.dados ->> 'contacto') = v_mail or public.email_norm(o.dados ->> 'email') = v_mail)))
     order by public.instante_de(o.dados ->> 'criado') nulls last, o.id
     limit 1;
  end if;
  insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values (v_id, jsonb_build_object(
    'cliente', coalesce(v_cliente, 'Pedido do site'),
    'contacto', left(v_contacto, 120),
    'email', left(nullif(btrim(coalesce(p_email, '')), ''), 120),
    'canal', case when nullif(btrim(coalesce(p_telefone, '')), '') is null and coalesce(p_email, '') like '%@%' then 'email' else 'telefone' end,
    'localidade', left(nullif(btrim(coalesce(p_localidade, '')), ''), 200),
    'tipo', v_tipo,
    'origem', 'site',
    'referenciaSite', v_ref,
    'formularioSite', left(coalesce(p_formulario, ''), 40),
    'descricao', left(coalesce(p_descricao, ''), 3000),
    'dataPedido', to_char(v_hoje, 'YYYY-MM-DD'),
    'estado', 'novo',
    'entrouNoEstado', v_agora,
    'criado', v_agora,
    'prioridade', v_prio,
    'prioridadeEntrada', v_prio,
    'dono', v_dono,
    'proximaAcao', case when v_contacto is null
      then 'Completar contacto (ver email do Netlify' || case when v_ref is not null then ', ref. ' || v_ref else '' end || ')'
      else 'Responder ao cliente' end,
    'dataProximaAcao', to_char(v_hoje, 'YYYY-MM-DD'),
    'acumuladoH', 0, 'seguimentos', 0, 'escalado', false, 'porConfirmar', false,
    'num', null, 'valor', null, 'dataImposta', false,
    'atualizado', v_agora, 'atualizadoPor', 'site',
    'historico', jsonb_build_array(jsonb_build_object('em', v_agora, 'por', 'site', 'texto', v_texto || ': entrou em Novo, ' || coalesce('dono ' || v_dono, 'sem dono')))
      || case when v_dup is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('em', v_agora, 'por', 'site', 'texto',
           'Possível duplicado: já há ' || v_dup || ' aberto com o mesmo ' || v_dup_por || '. Nada foi juntado; ver os dois antes de responder.')) end
  ) || case when v_dup is null then '{}'::jsonb else jsonb_build_object('possivelDuplicado', jsonb_build_object('de', v_dup, 'por', v_dup_por)) end,
  1, now(), 'site');
  insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (v_id, 'site',
    v_texto || case when v_dup is null then '' else ' (possível duplicado de ' || v_dup || ', mesmo ' || v_dup_por || ')' end, 'novo', v_prio);
  return v_id;
end;
$$;
-- Só o visitante do site (anon, com a chave certa) e a chave de serviço; a equipa com sessão não a usa.
revoke all on function public.pedido_do_site(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.pedido_do_site(text, text, text, text, text, text, text, text, text) to anon, authenticated, service_role;

create or replace view public.v_funil_canal with (security_invoker = true) as
  with p as (
    select public.origem_canal(pedidos.dados ->> 'origem') as canal,
      coalesce(public.data_de(pedidos.dados ->> 'dataPedido'), (public.instante_de(pedidos.dados ->> 'criado') at time zone 'Europe/Lisbon')::date) as dia,
      public.instante_de(pedidos.dados ->> 'criado') as entrada,
      public.instante_de(pedidos.dados ->> 'primeiroContacto') as primeiro_contacto,
      public.data_de(pedidos.dados ->> 'dataVisita') is not null as com_visita,
      public.data_de(pedidos.dados ->> 'dataAceite') is not null as aceite,
      (pedidos.dados ->> 'estado') = 'perdido' as perdido,
      nullif(pedidos.dados ->> 'num', '') is not null as com_num,
      public.data_de(pedidos.dados ->> 'dataEnvio') is not null or coalesce((pedidos.dados ->> 'envioConfirmado')::boolean, false) as com_envio,
      pedidos.pagamento_data is not null as pago
    from public.pedidos
  ), q as (
    select p.canal, p.dia, p.entrada, p.primeiro_contacto, p.com_visita, p.aceite, p.perdido, p.com_num, p.com_envio, p.pago,
      p.com_num and p.com_envio or p.aceite or p.perdido and p.com_num as orcamento_enviado
    from p
  )
  select to_char(date_trunc('month', dia::timestamptz), 'YYYY-MM') as mes,
    canal,
    count(*) as pedidos,
    count(*) filter (where com_visita) as visitas,
    count(*) filter (where orcamento_enviado) as orcamentos_enviados,
    count(*) filter (where aceite) as aceites,
    count(*) filter (where pago) as pagos,
    count(*) filter (where perdido) as perdidos,
    round(100.0 * count(*) filter (where aceite)::numeric / nullif(count(*), 0)::numeric, 1) as pct_pedido_aceite,
    round(avg(extract(epoch from primeiro_contacto - entrada) / 3600.0) filter (where primeiro_contacto >= entrada), 1) as horas_ate_contacto,
    count(*) filter (where primeiro_contacto is null) as sem_contacto_registado,
    round((percentile_cont(0.5) within group (order by public.horas_uteis(entrada, primeiro_contacto))
      filter (where primeiro_contacto >= entrada))::numeric, 1) as mediana_horas_uteis_ate_contacto
  from q
  where dia is not null
  group by (to_char(date_trunc('month', dia::timestamptz), 'YYYY-MM')), canal;
revoke all on public.v_funil_canal from public, anon, authenticated;
grant select on public.v_funil_canal to authenticated;

create or replace view public.v_primeiro_contacto with (security_invoker = true) as
  with p as (
    select public.origem_canal(pedidos.dados ->> 'origem') as canal,
      public.instante_de(pedidos.dados ->> 'criado') as entrada,
      public.instante_de(pedidos.dados ->> 'primeiroContacto') as primeiro,
      coalesce(public.data_de(pedidos.dados ->> 'dataPedido'), (public.instante_de(pedidos.dados ->> 'criado') at time zone 'Europe/Lisbon')::date) as dia
    from public.pedidos
  )
  select canal,
    count(*) as pedidos,
    count(*) filter (where primeiro >= entrada) as com_contacto,
    round((percentile_cont(0.5) within group (order by public.horas_uteis(entrada, primeiro)) filter (where primeiro >= entrada))::numeric, 1) as mediana_horas_uteis
  from p
  where dia >= public.seg_hoje() - 90
  group by canal;
revoke all on public.v_primeiro_contacto from public, anon, authenticated;
grant select on public.v_primeiro_contacto to authenticated;

create or replace view public.v_escalados_hoje with (security_invoker = true) as
  select p.id, p.dados ->> 'cliente' as cliente, nullif(btrim(coalesce(p.dados ->> 'dono', '')), '') as dono,
    coalesce(nullif(p.dados ->> 'prioridade', ''), 'P3') as prioridade,
    public.instante_de(p.dados ->> 'criado') as entrada,
    round(pr.horas, 1) as horas_uteis, pr.prazo as prazo_horas,
    public.data_de(p.dados -> 'primeiraRespostaAtraso' ->> 'em') as escalado_em,
    p.dados ->> 'proximaAcao' as acao
  from public.pedidos p
  cross join lateral public.seg_primeira_resposta(p.dados, public.seg_agora()) pr
  where p.dados ->> 'estado' = 'novo' and pr.atrasado;
revoke all on public.v_escalados_hoje from public, anon, authenticated;
grant select on public.v_escalados_hoje to authenticated;
