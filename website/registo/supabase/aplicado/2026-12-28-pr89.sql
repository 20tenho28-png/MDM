-- Registo MDM: atualização da base de dados (28/12/2026).
-- Colar tudo no SQL Editor do Supabase e carregar em Run, uma vez. Ou entra tudo, ou não entra nada.
-- Não apaga pedidos nem clientes. No fim aparece uma linha com «resultado»: tem de dizer TUDO CERTO.
begin;
do $$
begin
  if length('ção') <> 3 then raise exception 'Os acentos estragaram-se ao copiar: não se mudou nada. Diga ao Claude.'; end if;
  if to_regclass('copias.copias') is null or not exists (select 1 from copias.copias where tipo = 'manual' and motivo = 'antes de publicar') then
    raise exception 'Falta a cópia de segurança «antes de publicar»: não se mudou nada.';
  end if;
end $$;
-- ===== seguimentos.sql =====
do $$
begin
  if to_regprocedure('public.papel()') is null then raise exception 'Corra primeiro supabase/papeis.sql: o motor distingue o contacto do técnico do do escritório.'; end if;
end $$;
revoke all on public.seguimentos from anon;
grant select, insert, update, delete on public.seguimentos to authenticated;
grant usage, select on sequence public.seguimentos_id_seq to authenticated;
create or replace function public.seg_aceite(d jsonb)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(btrim(d ->> 'dataAceite'), '') <> ''
      or case when jsonb_typeof(d -> 'ris') = 'array' then jsonb_array_length(d -> 'ris') > 0 else false end
      or coalesce(jsonb_typeof(d -> 'ri'), '') = 'object'
      or coalesce(jsonb_typeof(d -> 'folha'), '') = 'object'
      or case when jsonb_typeof(d -> 'fechosAnteriores') = 'array' then jsonb_array_length(d -> 'fechosAnteriores') > 0 else false end;
$$;
create or replace function public.seg_pago(d jsonb)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(d ->> 'estado', '') = 'faturado' and coalesce(btrim(d ->> 'dataPagamento'), '') <> '';
$$;
create or replace function public.seg_sequencia_de(d jsonb)
returns text language sql immutable set search_path = public as $$
  select case
    when coalesce(d ->> 'porConfirmar', 'false') = 'true' then null
    when d ->> 'estado' in ('novo', 'visita_por_marcar') and coalesce(d #>> '{contrato,id}', '') = '' and not public.seg_aceite(d) then 'A'
    when d ->> 'estado' = 'espera_cliente' and d ->> 'esperaMotivo' = 'pausa' then 'B'
    when d ->> 'estado' = 'espera_cliente' then 'C'
    when d ->> 'estado' = 'faturado' and not public.seg_pago(d) then 'D'
  end;
$$;
create or replace function public.seg_valor_fatura(d jsonb)
returns text language sql immutable set search_path = public as $$
  select public.seg_eur(t) || case when public.seg_numero(d ->> 'faturaIva') = 0 then '' else ' com IVA' end
  from (select public.seg_numero(d ->> 'faturaTotal') as t) x where t is not null;
$$;
create or replace function public.seg_poe_valor(texto text, quem text, v text)
returns text language sql immutable set search_path = public as $$
  select case when v is not null then replace(texto, quem, v) else
    replace(regexp_replace(regexp_replace(texto, '[[:space:]]*\([[:space:]]*' || e || '[[:space:]]*\)', '', 'g'),
      ',?[[:space:]]+no (valor|montante|total) de ' || e || ',?', '', 'g'), quem, 'o valor da fatura') end
  from (select regexp_replace(quem, '([{}.()])', '\\\1', 'g') as e) x;
$$;
create or replace function public.seg_texto(cfg jsonb, seq text, num int, canal text, d jsonb, hoje date, out assunto text, out texto text)
language plpgsql stable set search_path = public as $$
declare
  t jsonb := cfg -> 'textos' -> seq -> num;
  dfat date := public.seg_data(d ->> 'dataFatura');
  subs text[][];
begin
  if t is null or jsonb_typeof(t) <> 'object' then assunto := null; texto := ''; return; end if;
  subs := array[
    ['{nome}', coalesce(nullif(btrim(d ->> 'contactoNome'), ''), nullif(btrim(d ->> 'cliente'), ''), 'cliente')],
    ['{orc}', coalesce(d ->> 'num', '')],
    ['{valor}', public.seg_eur(public.seg_numero(d ->> 'valor'))],
    ['{falta}', public.seg_falta(d)],
    ['{fatura}', coalesce(d ->> 'fatura', '')],
    ['{data_fatura}', coalesce(to_char(dfat, 'DD/MM/YYYY'), '')],
    ['{dias}', coalesce((hoje - dfat)::text, '')],
    ['{assinatura}', coalesce(cfg ->> 'assinatura', '')]];
  texto := coalesce(t ->> case canal when 'email' then 'email' when 'telefone' then 'telefone' else 'whatsapp' end, '');
  assunto := case when canal = 'email' then t ->> 'email_assunto' end;
  texto := public.seg_poe_valor(texto, '{valor_fatura}', public.seg_valor_fatura(d));
  assunto := public.seg_poe_valor(assunto, '{valor_fatura}', public.seg_valor_fatura(d));
  for i in 1 .. array_length(subs, 1) loop
    texto := replace(texto, subs[i][1], subs[i][2]);
    assunto := replace(assunto, subs[i][1], subs[i][2]);
  end loop;
end $$;
create or replace function public.seg_sincronizar(p_id text, d jsonb, p_hoje date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  hoje date := coalesce(p_hoje, public.seg_hoje());
  cfg jsonb := public.seg_cfg();
  v_seq text := public.seg_sequencia_de(d);
  v_entrada text := coalesce(d ->> 'entrouNoEstado', d ->> 'criado', '');
  fer boolean := coalesce((cfg ->> 'saltarFeriados')::boolean, true);
  sem_resposta boolean := d ->> 'estado' = 'perdido' and coalesce(d ->> 'motivo', '') ilike 'sem resposta%';
  c record; v_ciclo int; v_canal text; v_txt record; v_ancora date; ja_aceite boolean;
begin
  -- Fechar o que já não se aplica. Mudar de estado depois de um contacto conta como resposta do cliente
  -- (aceitou, recusou, pediu revisão, pagou), exceto a perda por silêncio.
  -- Um ciclo A num pedido já aceite que não mudou de estado (aberto antes de a regra existir, ou o aceite, o relatório
  -- ou a folha de obra chegaram depois) fecha como «aceite»: não houve resposta nova do cliente a contar.
  for c in select distinct s.sequencia, s.ciclo from public.seguimentos s
           where s.pedido_id = p_id and s.fechado_em is null and s.sequencia is distinct from v_seq loop
    ja_aceite := c.sequencia = 'A' and not sem_resposta and d ->> 'estado' in ('novo', 'visita_por_marcar') and public.seg_aceite(d)
      and exists (select 1 from public.seguimentos x where x.pedido_id = p_id and x.sequencia = c.sequencia and x.ciclo = c.ciclo and x.entrada = v_entrada);
    if not sem_resposta and not ja_aceite then
      update public.seguimentos s set estado = 'respondido', resultado = coalesce(s.resultado || '; ', '') || case when public.seg_pago(d) then 'pago' else 'mudou para ' || coalesce(d ->> 'estado', '?') end
        where s.id = (select x.id from public.seguimentos x where x.pedido_id = p_id and x.sequencia = c.sequencia and x.ciclo = c.ciclo
                      and x.estado = 'enviado' order by x.numero desc limit 1);
    end if;
    update public.seguimentos s set estado = 'cancelado', resultado = coalesce(s.resultado, case when ja_aceite then 'pedido já aceite' else 'mudou de estado' end)
      where s.pedido_id = p_id and s.sequencia = c.sequencia and s.ciclo = c.ciclo and s.estado = 'pendente';
    update public.seguimentos s set fechado_em = public.seg_agora(),
        fecho = case when sem_resposta then 'perdido' when ja_aceite then 'aceite' else 'mudou_estado' end
      where s.pedido_id = p_id and s.sequencia = c.sequencia and s.ciclo = c.ciclo and s.fechado_em is null;
  end loop;

  if v_seq is null then return; end if;
  -- Já há um ciclo ativo, ou já houve um para esta entrada no estado (o cliente respondeu e a ação é outra).
  if exists (select 1 from public.seguimentos s where s.pedido_id = p_id and s.sequencia = v_seq
             and (s.fechado_em is null or s.entrada = v_entrada)) then
    return;
  end if;

  select coalesce(max(s.ciclo), 0) + 1 into v_ciclo from public.seguimentos s where s.pedido_id = p_id and s.sequencia = v_seq;
  v_canal := public.seg_canal(d);
  if v_seq in ('A', 'B') then
    -- A mensagem inicial fica pronta já; o relógio só começa quando o escritório a envia.
    select * into v_txt from public.seg_texto(cfg, v_seq, 0, v_canal, d, hoje);
    insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, assunto, rascunho)
      values (p_id, v_seq, v_ciclo, 0, v_entrada, public.seg_dia_envio(hoje, fer), v_canal, v_txt.assunto, v_txt.texto)
      on conflict do nothing;
  else
    -- O orçamento ou a fatura já foram enviados: são a âncora (passo 0, já enviado).
    v_ancora := case v_seq
      when 'C' then coalesce(public.seg_data(d ->> 'dataEnvio'), public.seg_data(v_entrada), hoje)
      else coalesce(public.seg_data(d ->> 'dataFatura'), public.seg_data(v_entrada), hoje) end;
    if v_ancora > hoje then v_ancora := hoje; end if;
    insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, ancora, devido_em, canal, estado, enviado_em, enviado_por, resultado)
      values (p_id, v_seq, v_ciclo, 0, v_entrada, v_ancora, v_ancora,
              case when v_seq = 'C' and d ->> 'enviadoPorOnde' in ('email', 'whatsapp') then d ->> 'enviadoPorOnde' else v_canal end,
              'enviado', v_ancora::timestamp at time zone 'Europe/Lisbon',
              case when v_seq = 'C' then d ->> 'enviadoPor' end,
              case when v_seq = 'C' then 'orçamento ' || coalesce(d ->> 'num', '') else 'fatura ' || coalesce(d ->> 'fatura', '') end)
      on conflict do nothing;
  end if;
end $$;
create or replace function public.seg_fecha_resposta(p_pedido text, p_resposta text, p_cancelado text)
returns int language plpgsql security definer set search_path = public as $$
declare c record; n int := 0;
begin
  for c in select distinct sequencia, ciclo from public.seguimentos where pedido_id = p_pedido and fechado_em is null
           and (sequencia <> 'D' or public.papel() is distinct from 'tecnico') loop
    update public.seguimentos set estado = 'respondido', resultado = p_resposta
      where id = (select id from public.seguimentos where pedido_id = p_pedido and sequencia = c.sequencia and ciclo = c.ciclo
                  and estado = 'enviado' order by numero desc limit 1);
    update public.seguimentos set estado = 'cancelado', resultado = p_cancelado
      where pedido_id = p_pedido and sequencia = c.sequencia and ciclo = c.ciclo and estado = 'pendente';
    update public.seguimentos set fechado_em = public.seg_agora(), fecho = 'respondeu'
      where pedido_id = p_pedido and sequencia = c.sequencia and ciclo = c.ciclo and fechado_em is null;
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.seg_volta(p_id text, antes jsonb, depois jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_seq text := public.seg_sequencia_de(depois); v_entrada text := coalesce(depois ->> 'entrouNoEstado', depois ->> 'criado', ''); c record;
begin
  if v_seq is null or v_seq is not distinct from public.seg_sequencia_de(antes) then return false; end if;
  select s.ciclo, s.entrada, s.fecho, s.fechado_em into c from public.seguimentos s
    where s.pedido_id = p_id and s.sequencia = v_seq order by s.ciclo desc, s.numero limit 1;
  if not found or c.fechado_em is null then return false; end if;
  -- Uma entrada nova no estado é depois do fecho do ciclo e da entrada anterior: essa começa um ciclo novo (seg_sincronizar).
  if c.entrada <> v_entrada and not coalesce(public.instante_de(v_entrada) <= least(c.fechado_em, public.instante_de(antes ->> 'entrouNoEstado')), false) then return false; end if;
  if not (c.fecho = 'mudou_estado' or (c.fecho = 'perdido' and antes ->> 'estado' = 'perdido'
      and (jsonb_typeof(antes -> 'perdidoSilencio') is distinct from 'object' or antes #>> '{perdidoSilencio,reabertoEm}' is not null))) then return false; end if;
  update public.seguimentos s set fechado_em = null, fecho = null,
      estado = case s.estado when 'cancelado' then 'pendente' when 'respondido' then 'enviado' else s.estado end,
      resultado = case s.estado when 'cancelado' then nullif(nullif(s.resultado, 'mudou de estado'), 'pago')
                    when 'respondido' then nullif(regexp_replace(s.resultado, '(; )?(mudou para [a-z_?]+|pago)$', ''), '') else s.resultado end
    where s.pedido_id = p_id and s.sequencia = v_seq and s.ciclo = c.ciclo;
  return true;
end $$;
create or replace function public.seg_do_modelo(texto text, modelo text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(texto, '') ~ ('^' || replace(regexp_replace(coalesce(modelo, ''), '([][\\.^$*+?(){}|])', '\\\1', 'g'), '987654', '-?[0-9]+') || '$');
$$;
create or replace function public.seg_refaz(p_id text, antes jsonb, depois jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := public.seg_cfg(); hoje date := public.seg_hoje(); s record; c record; m record; n record; v_dia date; v_dev date;
  fer boolean := coalesce((cfg ->> 'saltarFeriados')::boolean, true);
begin
  for s in select z.* from public.seguimentos z where z.pedido_id = p_id and z.fechado_em is null and z.numero = 0 and z.sequencia in ('C', 'D')
             and coalesce(z.resultado, '') not in ('reaberto', 'recomeçado') loop
    v_dia := public.seg_data(depois ->> case s.sequencia when 'C' then 'dataEnvio' else 'dataFatura' end);
    continue when v_dia is null or v_dia is not distinct from public.seg_data(antes ->> case s.sequencia when 'C' then 'dataEnvio' else 'dataFatura' end);
    v_dia := least(v_dia, hoje);
    update public.seguimentos set ancora = v_dia where id = s.id;
    for c in select z.id, z.numero from public.seguimentos z where z.pedido_id = p_id and z.sequencia = s.sequencia and z.ciclo = s.ciclo and z.estado = 'pendente' loop
      -- O mesmo dia que seg_proximo dava: contado da data certa, e nunca antes do dia seguinte ao lembrete anterior.
      v_dev := public.seg_dia_envio(greatest(v_dia + (public.seg_dias(cfg, s.sequencia, depois ->> 'prioridade' = 'P1'))[c.numero],
        (select max((z.enviado_em at time zone 'Europe/Lisbon')::date) + 1 from public.seguimentos z
          where z.pedido_id = p_id and z.sequencia = s.sequencia and z.ciclo = s.ciclo and z.numero between 1 and c.numero - 1)), fer);
      update public.seguimentos set devido_em = v_dev where id = c.id and v_dev is not null;
    end loop;
  end loop;

  for s in select z.* from public.seguimentos z where z.pedido_id = p_id and z.estado = 'pendente' and z.fechado_em is null loop
    v_dia := greatest(hoje, s.devido_em);
    select * into n from public.seg_texto(cfg, s.sequencia, s.numero, s.canal, depois, v_dia);
    select * into m from public.seg_texto(cfg, s.sequencia, s.numero, s.canal, antes, v_dia);
    continue when n.texto is not distinct from m.texto and n.assunto is not distinct from m.assunto;
    continue when s.rascunho is not distinct from n.texto and s.assunto is not distinct from n.assunto;
    select * into m from public.seg_texto(cfg, s.sequencia, s.numero, s.canal, antes, coalesce(public.seg_data(antes ->> 'dataFatura'), hoje) + 987654);
    if public.seg_do_modelo(s.rascunho, m.texto) and (m.assunto is null or public.seg_do_modelo(s.assunto, m.assunto)) then
      update public.seguimentos set rascunho = n.texto, assunto = n.assunto, resultado = null where id = s.id;
    else
      update public.seguimentos set resultado = 'dados mudaram' where id = s.id;
    end if;
  end loop;
end $$;
create or replace function public.seg_gatilho()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if nullif(new.dados ->> 'contactoCliente', '') is not null
       and (new.dados ->> 'contactoCliente') is distinct from (old.dados ->> 'contactoCliente') then
      perform public.seg_fecha_resposta(new.id, 'contacto registado', 'contacto registado');
    end if;
    perform public.seg_refaz(new.id, old.dados, new.dados);
    -- Os que voltam com «Desfazer» também seguem os dados com que o pedido voltou.
    if public.seg_volta(new.id, old.dados, new.dados) then perform public.seg_refaz(new.id, old.dados, new.dados); end if;
  end if;
  perform public.seg_sincronizar(new.id, new.dados);
  return null;
end $$;
create or replace function public.seg_patch(p_id text, patch jsonb, p_nota text, p_por text)
returns void language plpgsql security definer set search_path = public as $$
declare v_agora text := public.seg_iso(public.seg_agora());
begin
  update public.pedidos p set
    dados = (p.dados || patch || jsonb_build_object('atualizado', v_agora, 'atualizadoPor', p_por))
      || jsonb_build_object('historico',
           coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(case when jsonb_typeof(p.dados -> 'historico') = 'array' then p.dados -> 'historico' else '[]'::jsonb end)
                     with ordinality h(e, o) where o > jsonb_array_length(case when jsonb_typeof(p.dados -> 'historico') = 'array' then p.dados -> 'historico' else '[]'::jsonb end) - 60), '[]'::jsonb)
           || case when p_nota is null then '[]'::jsonb else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('em', v_agora, 'texto', p_nota, 'por', p_por))) end),
    versao = p.versao + 1, atualizado = now(), atualizado_por = p_por
  where p.id = p_id;
  if p_nota is not null then
    insert into public.eventos (pedido_id, em, por, texto, estado, prioridade)
      select p.id, public.seg_agora(), p_por, p_nota, p.dados ->> 'estado', p.dados ->> 'prioridade' from public.pedidos p where p.id = p_id;
  end if;
end $$;
create or replace function public.seg_diario(p_hoje date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  hoje date := coalesce(p_hoje, public.seg_hoje());
  cfg jsonb := public.seg_cfg();
  fer boolean := coalesce((cfg ->> 'saltarFeriados')::boolean, true);
  r record; x record; v_txt record; v_acao record; d jsonb; s jsonb; v_ancora date; v_dias int;
  n_rasc int := 0; n_perd int := 0; n_esc int := 0; n_dec int := 0; n_pr int := 0; v_chefe text; v_pr record;
  dia_util boolean := public.seg_util(coalesce(p_hoje, public.seg_hoje()), true);
begin
  for r in select p.id, p.dados from public.pedidos p
           where p.dados ->> 'estado' in ('novo','visita_por_marcar','visita_marcada','orcamento_por_fazer','espera_cliente','espera_fornecedor','em_execucao','por_faturar','faturado')
              or exists (select 1 from public.seguimentos z where z.pedido_id = p.id and z.fechado_em is null) loop
    perform public.seg_sincronizar(r.id, r.dados, hoje);
  end loop;

  for x in select p.id as pid, p.dados as pd, q.* from public.pedidos p cross join lateral public.seg_proximo(p.id) q
           where exists (select 1 from public.seguimentos z where z.pedido_id = p.id and z.fechado_em is null) loop
    -- A próxima ação que o motor tinha escrito («Aguardar resposta; sem resposta fica perdido a ...») acompanha a data
    -- de seg_proximo quando a regra ou a configuração mudam: a página e a base de dados dizem o mesmo dia. Só mexe no
    -- texto do motor, nunca numa ação escrita por uma pessoa; sem nota nem evento.
    -- O mesmo com «Enviar ...» quando a data da fatura ou do envio se corrigiu e o lembrete passou para mais tarde (seg_refaz).
    if x.devido > hoje and (x.tipo in ('perdido', 'decidir') and coalesce(x.pd ->> 'proximaAcao', '') like 'Aguardar resposta; sem resposta %'
        or x.tipo = 'enviar' and x.numero > 0 and coalesce(x.pd ->> 'proximaAcao', '') like 'Enviar ' || x.rotulo || ' por %') then
      select * into v_acao from public.seg_acao(x.pid);
      if v_acao.acao is not null and (v_acao.acao is distinct from x.pd ->> 'proximaAcao' or v_acao.data::text is distinct from x.pd ->> 'dataProximaAcao') then
        perform public.seg_patch(x.pid, public.seg_patch_acao(v_acao.acao, v_acao.data), null, 'motor');
      end if;
    end if;
    continue when x.devido is null or x.devido > hoje;
    if x.tipo = 'passo' then
      select * into v_txt from public.seg_texto(cfg, x.sequencia, x.numero, x.canal, x.pd, hoje);
      insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, assunto, rascunho)
        select x.pid, x.sequencia, x.ciclo, x.numero, z.entrada, x.devido, x.canal, v_txt.assunto, v_txt.texto
        from public.seguimentos z where z.pedido_id = x.pid and z.sequencia = x.sequencia and z.ciclo = x.ciclo and z.numero = 0
        on conflict do nothing;
      if found then
        n_rasc := n_rasc + 1;
        select * into v_acao from public.seg_acao(x.pid);
        perform public.seg_patch(x.pid, public.seg_patch_acao(v_acao.acao, v_acao.data)
            || jsonb_build_object('dono', coalesce(nullif(x.pd ->> 'dono', ''), nullif(cfg ->> 'chefe', ''))),
          'Rascunho pronto: ' || x.rotulo || ' (' || public.seg_canal_txt(x.canal) || ')', 'motor');
      end if;
    elsif x.tipo = 'decidir' then
      -- Aceite, em execução ou por faturar: nunca perdido por silêncio. Uma ação interna para hoje e um evento; o ciclo
      -- fecha, por isso não se repete (a sincronização não abre outro para a mesma entrada no estado).
      continue when not dia_util;
      update public.seguimentos z set fechado_em = public.seg_agora(), fecho = 'escalado'
        where z.pedido_id = x.pid and z.sequencia = x.sequencia and z.ciclo = x.ciclo and z.fechado_em is null;
      perform public.seg_patch(x.pid, jsonb_build_object(
          'proximaAcao', 'Cliente sem resposta depois do aceite: decidir', 'dataProximaAcao', hoje::text,
          'dono', coalesce(nullif(x.pd ->> 'dono', ''), nullif(btrim(coalesce(cfg ->> 'chefe', '')), '')),
          'silencioEscalado', jsonb_build_object('sequencia', x.sequencia, 'ciclo', x.ciclo, 'em', hoje::text)),
        'Cliente sem resposta depois do aceite: o pedido não se perde sozinho, fica para decisão interna', 'motor');
      n_dec := n_dec + 1;
    elsif x.tipo = 'perdido' then
      -- A perda nunca cai em sábado, domingo ou feriado: se a tarefa só correr num desses dias, espera pelo dia útil.
      continue when not dia_util;
      s := cfg -> 'sequencias' -> x.sequencia;
      update public.seguimentos z set fechado_em = public.seg_agora(), fecho = 'perdido'
        where z.pedido_id = x.pid and z.sequencia = x.sequencia and z.ciclo = x.ciclo and z.fechado_em is null;
      perform public.seg_patch(x.pid, jsonb_build_object(
          'estado', 'perdido', 'motivo', coalesce(s ->> 'motivo', 'sem resposta'), 'dataFecho', hoje::text,
          'proximaAcao', null, 'dataProximaAcao', null, 'entrouNoEstado', public.seg_iso(public.seg_agora()),
          'acumuladoH', 0, 'esperaDe', null, 'esperaMotivo', null,
          'perdidoSilencio', jsonb_build_object('sequencia', x.sequencia, 'ciclo', x.ciclo, 'em', hoje::text,
             'estado', x.pd ->> 'estado', 'esperaMotivo', x.pd -> 'esperaMotivo', 'esperaDe', x.pd -> 'esperaDe', 'dono', x.pd -> 'dono')),
        'Perdido por silêncio: ' || coalesce(s ->> 'motivo', 'sem resposta') || '. Reabre-se num toque em Seguimentos.', 'motor');
      n_perd := n_perd + 1;
    end if;
  end loop;

  -- Pagamento: depois dos 60 dias, a cobrança passa ao chefe, com P1. Nunca fica perdido.
  v_dias := coalesce((cfg -> 'sequencias' -> 'D' ->> 'escalarDepoisDia')::int, 60);
  v_chefe := nullif(btrim(coalesce(cfg ->> 'chefe', '')), '');
  for r in select p.id, p.dados from public.pedidos p
           where p.dados ->> 'estado' = 'faturado' and not public.seg_pago(p.dados) and coalesce(p.dados ->> 'cobrancaEscalada', '') = '' loop
    v_ancora := coalesce(public.seg_data(r.dados ->> 'dataFatura'),
      (select min(z.ancora) from public.seguimentos z where z.pedido_id = r.id and z.sequencia = 'D' and z.numero = 0));
    continue when v_ancora is null or hoje - v_ancora <= v_dias;
    perform public.seg_patch(r.id, jsonb_build_object(
        'prioridade', 'P1', 'dono', coalesce(v_chefe, nullif(r.dados ->> 'dono', '')),
        'proximaAcao', 'Cobrança em atraso: fatura ' || coalesce(r.dados ->> 'fatura', '') || ' com ' || (hoje - v_ancora) || ' dias',
        'dataProximaAcao', hoje::text, 'cobrancaEscalada', hoje::text,
        'prioridadeAntesCobranca', r.dados -> 'prioridade'),
      'Cobrança em atraso (' || (hoje - v_ancora) || ' dias): tarefa P1 para ' || coalesce(v_chefe, 'o Admin'), 'motor');
    n_esc := n_esc + 1;
  end loop;

  -- Primeira resposta em atraso (pedidos do site): uma ação interna e um evento, uma só vez; o dono que o pedido já tem
  -- não muda. A ação que lá estava fica entre parênteses, se não era a de origem («Responder ao cliente»).
  for r in select p.id, p.dados from public.pedidos p
           where p.dados ->> 'estado' = 'novo' and p.dados -> 'primeiraRespostaAtraso' is null
             and (p.dados ->> 'origem' = 'site' or coalesce(btrim(p.dados ->> 'referenciaSite'), '') <> '') loop
    select * into v_pr from public.seg_primeira_resposta(r.dados, public.seg_agora());
    continue when not coalesce(v_pr.atrasado, false);
    perform public.seg_patch(r.id, jsonb_build_object(
        'proximaAcao', 'Primeira resposta em atraso'
          || case when coalesce(btrim(r.dados ->> 'proximaAcao'), '') in ('', 'Responder ao cliente') then ''
                  else ' (' || btrim(r.dados ->> 'proximaAcao') || ')' end,
        'dataProximaAcao', hoje::text,
        'dono', coalesce(nullif(btrim(coalesce(r.dados ->> 'dono', '')), ''), public.seg_dono_site(cfg)),
        'primeiraRespostaAtraso', jsonb_build_object('em', hoje::text, 'horas', round(v_pr.horas, 1), 'prazo', v_pr.prazo)),
      'Primeira resposta em atraso: ' || replace(round(v_pr.horas, 1)::text, '.', ',') || ' h úteis sem contacto (prazo '
        || coalesce(nullif(r.dados ->> 'prioridade', ''), 'P3') || ': ' || replace(v_pr.prazo::text, '.', ',') || ' h úteis)', 'motor');
    n_pr := n_pr + 1;
  end loop;

  -- A última corrida fica em config; a segunda corrida no mesmo dia não a muda.
  insert into public.config (chave, valor) values ('seguimentos_motor', jsonb_build_object('dia', hoje::text, 'em', public.seg_iso(public.seg_agora()),
      'rascunhos', n_rasc, 'perdidos', n_perd, 'escaladas', n_esc, 'decisoes', n_dec, 'primeiraResposta', n_pr))
    on conflict (chave) do update set valor = excluded.valor, versao = public.config.versao + 1, atualizado = now()
    where coalesce(public.config.valor ->> 'dia', '') < excluded.valor ->> 'dia'
       or n_rasc + n_perd + n_esc + n_dec + n_pr > 0;
  return jsonb_build_object('dia', hoje, 'rascunhos', n_rasc, 'perdidos', n_perd, 'escaladas', n_esc, 'decisoes', n_dec, 'primeiraResposta', n_pr);
end $$;
create or replace function public.seg_editar(p_id bigint, p_texto text default null, p_assunto text default null, p_canal text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s record; v_txt record; v_d jsonb;
begin
  perform public.seg_exigir();
  select * into s from public.seguimentos where id = p_id for update;
  if not found or s.estado <> 'pendente' then raise exception 'este seguimento já não está pendente' using errcode = 'P0001'; end if;
  if p_texto is null and p_canal in ('whatsapp','email','telefone') and p_canal <> s.canal then
    select p.dados into v_d from public.pedidos p where p.id = s.pedido_id;
    select * into v_txt from public.seg_texto(public.seg_cfg(), s.sequencia, s.numero, p_canal, v_d, public.seg_hoje());
    update public.seguimentos set canal = p_canal, rascunho = v_txt.texto, assunto = v_txt.assunto, resultado = null where id = p_id;
  else
    update public.seguimentos set rascunho = coalesce(p_texto, rascunho), assunto = coalesce(p_assunto, assunto),
      canal = case when p_canal in ('whatsapp','email','telefone') then p_canal else canal end, resultado = null where id = p_id;
  end if;
end $$;
create or replace view public.v_dias_pagamento with (security_invoker = true) as
select id as pedido_id, dados ->> 'cliente' as cliente, fatura_num, fatura_data, pagamento_data,
       pagamento_data - fatura_data as dias, fatura_valor, fatura_adiantamento,
       date_trunc('month', pagamento_data)::date as mes
from public.pedidos
where fatura_data is not null and pagamento_data is not null
union all
select p.id, p.dados ->> 'cliente', nullif(btrim(f.v ->> 'fatura'), ''), public.seg_data(f.v ->> 'dataFatura'), public.seg_data(f.v ->> 'dataPagamento'),
       public.seg_data(f.v ->> 'dataPagamento') - public.seg_data(f.v ->> 'dataFatura'), public.seg_numero(f.v ->> 'valorFatura'),
       coalesce(f.v ->> 'adiantamento', '') = 'true', date_trunc('month', public.seg_data(f.v ->> 'dataPagamento'))::date
from public.pedidos p cross join lateral jsonb_array_elements(case when jsonb_typeof(p.dados -> 'fechosAnteriores') = 'array' then p.dados -> 'fechosAnteriores' else '[]'::jsonb end) f(v)
where public.seg_data(f.v ->> 'dataFatura') is not null and public.seg_data(f.v ->> 'dataPagamento') is not null;
revoke all on public.v_seguimentos_hoje, public.v_seg_proximo, public.v_violacoes, public.v_taxa_resposta,
  public.v_perdidos_silencio, public.v_perdidos_silencio_lista, public.v_dias_pagamento from anon, public;
grant select on public.v_seguimentos_hoje, public.v_seg_proximo, public.v_violacoes, public.v_taxa_resposta,
  public.v_perdidos_silencio, public.v_perdidos_silencio_lista, public.v_dias_pagamento to authenticated;
do $$
declare f text;
begin
  -- Internas: só o gatilho, a tarefa diária e as outras funções as chamam.
  foreach f in array array['seg_sincronizar(text, jsonb, date)', 'seg_gatilho()', 'seg_patch(text, jsonb, text, text)', 'seg_diario(date)',
                           'seg_cron()', 'seg_novo_ciclo(text, text, text, text)', 'seg_fecha_resposta(text, text, text)',
                           'seg_volta(text, jsonb, jsonb)', 'seg_refaz(text, jsonb, jsonb)', 'seg_do_modelo(text, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- O que a página chama (cada uma confirma que a conta está em colaboradores) e as regras que as vistas e seg_proximo leem
  -- com as permissões de quem chama (só olham para o JSON que recebem; fechadas a quem não entrou).
  foreach f in array array['seg_enviar(bigint, text, text, text, text)', 'seg_desfazer(bigint)', 'seg_editar(bigint, text, text, text)',
                           'seg_respondeu(text, text)', 'seg_reabrir(text)', 'seg_recomecar(text)', 'seg_correr()',
                           'seg_proximo(text)', 'seg_acao(text)', 'seg_cfg()', 'seg_quem()',
                           'seg_espera_perda(jsonb)', 'seg_aceite(jsonb)', 'seg_pago(jsonb)', 'seg_protegido(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
do $$
declare r record; v_velho text;
begin
  for r in select s.id, s.rascunho, p.dados from public.seguimentos s join public.pedidos p on p.id = s.pedido_id
           where s.sequencia = 'D' and s.estado = 'pendente' and s.fechado_em is null and s.rascunho is not null loop
    v_velho := public.seg_eur(coalesce(public.seg_numero(r.dados ->> 'valorFatura'), public.seg_numero(r.dados ->> 'valor')));
    if v_velho <> '' and strpos(replace(r.rascunho, v_velho || ' com IVA', ''), v_velho) > 0 then
      update public.seguimentos set rascunho = public.seg_poe_valor(r.rascunho, v_velho, public.seg_valor_fatura(r.dados)),
        assunto = public.seg_poe_valor(assunto, v_velho, public.seg_valor_fatura(r.dados)) where id = r.id;
    end if;
  end loop;
end $$;
-- ===== agenda.sql =====
create or replace function public.ag_dia_txt(d date)
returns text language sql stable set search_path = public as $$
  select to_char(d, case when extract(year from d) = extract(year from public.seg_hoje()) then 'DD/MM' else 'DD/MM/YYYY' end);
$$;
create or replace function public.ag_marcar(p_pedido text, p_tipo text, p_tecnicos uuid[], p_inicio timestamptz, p_fim timestamptz,
                                            p_origem text, p_notas text, p_id bigint, p_quem text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  d jsonb; v_id bigint; v_nomes text; v_dia date := (p_inicio at time zone 'Europe/Lisbon')::date;
  v_hora text := to_char(p_inicio at time zone 'Europe/Lisbon', 'HH24:MI'); patch jsonb := '{}'; v_nota text; v_mudou boolean := p_id is not null;
begin
  select p.dados into d from public.pedidos p where p.id = p_pedido for update;
  if d is null then raise exception 'pedido não encontrado' using errcode = 'P0001'; end if;
  select string_agg(t.nome, ' e ' order by array_position(p_tecnicos, t.id)) into v_nomes from public.tecnicos t where t.id = any(p_tecnicos);
  if p_id is null then
    insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, origem, zona, notas, criado_por)
      values (p_pedido, p_tipo, coalesce(p_tecnicos, '{}'), p_inicio, p_fim, p_origem, public.ag_zona(d ->> 'localidade'), p_notas, p_quem)
      returning id into v_id;
  else
    update public.marcacoes set tipo = p_tipo, tecnicos = coalesce(p_tecnicos, '{}'), inicio = p_inicio, fim = p_fim,
      notas = coalesce(p_notas, notas), estado = case when estado = 'cancelada' then 'marcada' else estado end
      where id = p_id and pedido_id = p_pedido returning id into v_id;
    if v_id is null then raise exception 'marcação não encontrada' using errcode = 'P0001'; end if;
  end if;

  if p_tipo = 'instalacao' then
    patch := jsonb_build_object('obra', coalesce(d -> 'obra', '{}'::jsonb) || jsonb_build_object('dataInstalacao', v_dia::text, 'equipa', v_nomes),
                                'proximaAcao', 'Instalar e trazer o RI assinado', 'dataProximaAcao', v_dia::text);
    v_nota := 'Instalação ' || case when v_mudou then 'mudada para ' else 'marcada para ' end || public.ag_dia_txt(v_dia) || coalesce(' com ' || v_nomes, '');
  else
    patch := jsonb_build_object('dataVisita', v_dia::text, 'horaVisita', v_hora, 'ultimoContacto', public.seg_iso(public.seg_agora()),
                                'proximaAcao', 'Fazer a visita' || coalesce(' (' || v_nomes || ')', ''), 'dataProximaAcao', v_dia::text);
    if d ->> 'estado' in ('novo', 'visita_por_marcar') then
      patch := patch || jsonb_build_object('estado', 'visita_marcada', 'entrouNoEstado', public.seg_iso(public.seg_agora()), 'acumuladoH', 0);
    end if;
    if v_mudou then patch := patch || jsonb_build_object('remarcacoes', coalesce(public.seg_numero(d ->> 'remarcacoes'), 0) + 1); end if;
    v_nota := case p_tipo when 'manutencao' then 'Manutenção' when 'reparacao' then 'Reparação' else 'Visita' end
              || case when v_mudou then ' mudada para ' else ' marcada para ' end || public.ag_dia_txt(v_dia) || ' às ' || v_hora
              || coalesce(' com ' || v_nomes, '') || case when p_origem = 'cliente' then ' (o cliente escolheu pela ligação)' else '' end;
  end if;
  perform public.seg_patch(p_pedido, patch, v_nota, coalesce(p_quem, 'cliente'));
  return v_id;
end $$;
create or replace function public.agenda_marcar(p_pedido text, p_tipo text, p_tecnicos uuid[], p_inicio timestamptz, p_fim timestamptz,
                                                p_notas text default null, p_id bigint default null, p_confirmar boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb; avisos text[] := '{}'; r record; v_dia date; v_d0 date := (p_inicio at time zone 'Europe/Lisbon')::date;
  v_d1 date := (p_fim at time zone 'Europe/Lisbon')::date; v_fer text;
begin
  perform public.seg_exigir();
  perform public.ag_reserva(p_tecnicos);
  if not coalesce(p_confirmar, false) then
    cfg := public.ag_cfg();
    for r in select t.nome, public.ag_ausencia_marc(t.id, p_tipo, p_inicio, p_fim) as txt,
                    (select public.ag_dia_txt((x.inicio at time zone 'Europe/Lisbon')::date) || to_char(x.inicio at time zone 'Europe/Lisbon', ', HH24:MI') || ' a ' || to_char(x.fim at time zone 'Europe/Lisbon', 'HH24:MI')
                       from public.marcacoes x
                      where t.id = any(x.tecnicos) and x.estado not in ('cancelada', 'proposta') and x.id is distinct from p_id
                        and x.inicio < p_fim and x.fim > p_inicio
                      order by x.inicio, x.id limit 1) as outra
             from public.tecnicos t
             where t.id = any(coalesce(p_tecnicos, '{}')) order by array_position(p_tecnicos, t.id) loop
      if r.txt is not null then avisos := avisos || (r.nome || ': ' || r.txt); end if;
      -- por cima de outra marcação do mesmo técnico (a própria, quando se muda, não conta)
      if r.outra is not null then avisos := avisos || (r.nome || ' tem outra marcação à mesma hora (' || r.outra || ')'); end if;
    end loop;
    -- uma instalação salta os feriados do meio: só conta o primeiro e o último dia
    for v_dia in select g::date from generate_series(v_d0::timestamp, v_d1::timestamp, interval '1 day') g
                 where p_tipo <> 'instalacao' or g::date in (v_d0, v_d1) loop
      v_fer := public.ag_feriado(v_dia, cfg);
      if v_fer is not null then avisos := avisos || (public.ag_dia_txt(v_dia) || ' é feriado (' || v_fer || ')'); end if;
    end loop;
    if cardinality(avisos) > 0 then
      raise exception 'confirmar: %', array_to_string(avisos, '. ') using errcode = 'P0001';
    end if;
  end if;
  return public.ag_marcar(p_pedido, p_tipo, p_tecnicos, p_inicio, p_fim, 'escritorio', p_notas, p_id, public.seg_quem());
end $$;
create or replace function public.agenda_cancelar(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare m record; d jsonb; v_dia text;
begin
  perform public.seg_exigir();
  update public.marcacoes set estado = 'cancelada' where id = p_id and estado <> 'cancelada' returning * into m;
  if not found then return; end if;
  select p.dados into d from public.pedidos p where p.id = m.pedido_id;
  v_dia := ((m.inicio at time zone 'Europe/Lisbon')::date)::text;
  if m.tipo <> 'instalacao' and d ->> 'estado' = 'visita_marcada' and d ->> 'dataVisita' = v_dia then
    perform public.seg_patch(m.pedido_id, jsonb_build_object('estado', 'visita_por_marcar', 'entrouNoEstado', public.seg_iso(public.seg_agora()),
        'dataVisita', null, 'horaVisita', null, 'proximaAcao', 'Marcar outra vez a visita', 'dataProximaAcao', public.seg_hoje()::text),
      'Visita de ' || public.ag_dia_txt((m.inicio at time zone 'Europe/Lisbon')::date) || to_char(m.inicio at time zone 'Europe/Lisbon', ' HH24:MI') || ' cancelada', public.seg_quem());
  elsif m.tipo = 'instalacao' and d ->> 'estado' in ('em_execucao', 'espera_fornecedor') and d #>> '{obra,dataInstalacao}' = v_dia then
    perform public.seg_patch(m.pedido_id, jsonb_build_object(
        'obra', (case when jsonb_typeof(d -> 'obra') = 'object' then d -> 'obra' else '{}'::jsonb end) - 'dataInstalacao' - 'equipa',
        'proximaAcao', 'Remarcar a obra', 'dataProximaAcao', public.seg_hoje()::text),
      'Instalação de ' || public.ag_dia_txt((m.inicio at time zone 'Europe/Lisbon')::date) || ' cancelada: a obra fica por marcar', public.seg_quem());
  else
    perform public.seg_patch(m.pedido_id, '{}'::jsonb, 'Marcação de ' || public.ag_dia_txt((m.inicio at time zone 'Europe/Lisbon')::date) || to_char(m.inicio at time zone 'Europe/Lisbon', ' HH24:MI') || ' cancelada', public.seg_quem());
  end if;
end $$;
create or replace view public.v_por_marcar with (security_invoker = true) as
select p.id as pedido_id, p.dados ->> 'cliente' as cliente, p.dados ->> 'localidade' as localidade, public.ag_zona(p.dados ->> 'localidade') as zona,
       coalesce(p.dados ->> 'prioridade', 'P3') as prioridade, p.dados ->> 'tipo' as tipo_pedido, p.dados ->> 'estado' as estado,
       public.ag_tipo_de(p.dados) as tipo, nullif(p.dados ->> 'dono', '') as dono, p.dados ->> 'contacto' as contacto,
       public.seg_hoje() - coalesce(public.seg_data(p.dados ->> 'entrouNoEstado'), public.seg_data(p.dados ->> 'criado'), public.seg_hoje()) as dias_espera
from public.pedidos p
where coalesce(p.dados ->> 'porConfirmar', 'false') <> 'true'
  and (p.dados ->> 'estado' in ('novo', 'visita_por_marcar')
       or (p.dados ->> 'estado' = 'em_execucao' and coalesce(p.dados -> 'obra' ->> 'dataInstalacao', '') = ''
           and jsonb_typeof(p.dados -> 'relatorioDevolvido') is distinct from 'object'))
  and not exists (select 1 from public.marcacoes m where m.pedido_id = p.id and m.estado not in ('cancelada', 'feita') and m.fim > now());
revoke all on public.v_agenda, public.v_agenda_conflitos, public.v_por_marcar from anon, public;
grant select on public.v_agenda, public.v_agenda_conflitos, public.v_por_marcar to authenticated;
do $$
declare f text;
begin
  -- Internas (gatilho e funções chamadas por outras).
  foreach f in array array['ag_marcar(text, text, uuid[], timestamptz, timestamptz, text, text, bigint, text)', 'ag_gatilho()',
                           'ag_link(text)', 'ag_opcoes(text)', 'ag_livre(uuid, timestamptz, timestamptz, bigint)', 'ag_cfg()', 'ag_reserva(uuid[])',
                           'ag_link_falhou(text, text)', 'ag_dia_txt(date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- A página do registo (cada uma confirma que a conta está em colaboradores, ou lê com RLS; as três últimas são ajudas que a
  -- vista de conflitos e a sugestão chamam com os direitos de quem as usa).
  foreach f in array array['agenda_sugerir(text, int, text, bigint, date)', 'agenda_marcar(text, text, uuid[], timestamptz, timestamptz, text, bigint, boolean)',
                           'agenda_cancelar(bigint)', 'agenda_estado(bigint, text)', 'agenda_links_para(text[])', 'agenda_novo_token(uuid)',
                           'ag_feriado(date, jsonb)', 'ag_util(date, jsonb)', 'ag_ausencia(uuid, timestamptz, timestamptz)', 'ag_ausencia_marc(uuid, text, timestamptz, timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Públicas: só estas três, cada uma presa a um token secreto.
  foreach f in array array['agenda_link_ver(text)', 'agenda_link_marcar(text, int)', 'agenda_ical(text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.ag_cfg() to authenticated;
-- ===== contratos.sql =====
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
revoke all on public.v_contrato_visitas from public, anon, authenticated;
grant select on public.v_contrato_visitas to authenticated;
-- ===== site.sql =====
create or replace function public.tel_num(d text)
returns text language sql immutable set search_path = public as $$
  select case when n like '351%' and (fora or length(n) > 9) then case when length(n) = 12 then n else '' end
              when fora then case when length(n) between 8 and 15 then n else '' end
              when length(n) = 9 then '351' || n else '' end
  from (select d ~ '^(\+|00)[1-9]' as fora, regexp_replace(d, '^(\+|00)', '') as n) x;
$$;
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
revoke all on function public.pedido_do_site(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.pedido_do_site(text, text, text, text, text, text, text, text, text) to anon, authenticated, service_role;
revoke all on public.v_funil_canal from public, anon, authenticated;
grant select on public.v_funil_canal to authenticated;
revoke all on public.v_primeiro_contacto from public, anon, authenticated;
grant select on public.v_primeiro_contacto to authenticated;
revoke all on public.v_escalados_hoje from public, anon, authenticated;
grant select on public.v_escalados_hoje to authenticated;
-- ===== whatsapp.sql =====
create or replace function public.mensagem_whatsapp(p_chave text, p_id_mensagem text, p_telefone text, p_nome text, p_texto text,
  p_tipo text, p_quando timestamptz, p_tipo_pedido text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_msg text := left(nullif(btrim(coalesce(p_id_mensagem, '')), ''), 200);
  v_dig text := left(regexp_replace(coalesce(p_telefone, ''), '[^0-9]', '', 'g'), 20);
  v_tel text[] := nullif(public.tels_norm(p_telefone), '{}');
  v_nome text := left(nullif(btrim(coalesce(p_nome, '')), ''), 120);
  v_tipo text := case when p_tipo in ('texto','imagem','video','audio','documento','autocolante','localizacao','contactos','botao','reacao') then p_tipo else 'outro' end;
  v_texto text := left(nullif(btrim(coalesce(p_texto, '')), ''), 4096);
  v_quando timestamptz := coalesce(p_quando, now());
  v_em text := to_char(coalesce(p_quando, now()) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_agora text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_hoje text := to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD');
  v_ano int := extract(year from (now() at time zone 'Europe/Lisbon'))::int;
  v_dono_site text := public.seg_dono_site(coalesce((select c.valor from public.config c where c.chave = 'seguimentos'), '{}'::jsonb));
  v_acao constant text := 'Responder no WhatsApp';
  v_ja record;
  v_id text;
  v_d jsonb;
  v_rot text;
  v_nota text;
  v_n int;
  v_antes text;
  v_hist jsonb;
  v_max int;
  v_tipo_ped text := case when p_tipo_pedido in ('instalacao','manutencao','reparacao','obra') then p_tipo_pedido else null end;
  v_prio text;
  v_dup text;
begin
  select hash into v_hash from public.segredos where nome = 'whatsapp_entrada';
  if v_hash is null or p_chave is null or encode(extensions.digest(p_chave, 'sha256'), 'hex') <> v_hash then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if v_msg is null then
    raise exception 'falta o id da mensagem' using errcode = '22023';
  end if;
  -- O mesmo cadeado dos números dos pedidos (pedido_do_site, contrato_visita_pedido): duas mensagens do mesmo número
  -- novo, ao mesmo tempo, dão um só pedido, e a mesma mensagem entregue duas vezes ao mesmo tempo entra uma vez.
  perform pg_advisory_xact_lock(hashtext('pedidos_numero'));
  select m.pedido_id into v_ja from public.mensagens_whatsapp m where m.id_mensagem = v_msg;
  if found then
    return jsonb_build_object('pedido', v_ja.pedido_id, 'acao', 'repetida');
  end if;

  v_rot := case v_tipo when 'texto' then null when 'imagem' then 'imagem' when 'video' then 'vídeo' when 'audio' then 'áudio'
    when 'documento' then 'documento' when 'autocolante' then 'autocolante' when 'localizacao' then 'localização'
    when 'contactos' then 'contacto partilhado' when 'botao' then 'resposta a um botão' when 'reacao' then 'reação'
    else 'mensagem de outro tipo' end;
  v_nota := 'Mensagem do WhatsApp' || coalesce(' (' || v_rot || ')', '') || coalesce(': ' || left(v_texto, 1000), '');

  -- Um pedido aberto com o mesmo telefone: o mais recente.
  if v_tel is not null then
    select o.id, o.dados into v_id, v_d
      from public.pedidos o
     where coalesce(o.dados ->> 'estado', '') not in ('resolvido', 'perdido')
       and public.tels_norm(o.dados ->> 'contacto') && v_tel
     order by public.instante_de(o.dados ->> 'criado') desc nulls last, o.id desc
     limit 1
     for update;
  end if;

  if v_id is not null then
    v_n := case when coalesce(v_d -> 'whatsappNovo', 'null'::jsonb) = 'null'::jsonb or (v_d -> 'whatsappNovo') ? 'visto' then 0
      else coalesce(public.numero_de(v_d -> 'whatsappNovo' ->> 'n'), 0)::int end + 1;
    v_antes := nullif(btrim(coalesce(v_d ->> 'proximaAcao', '')), '');
    v_hist := coalesce(v_d -> 'historico', '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('em', v_em, 'texto', v_nota, 'canal', 'whatsapp', 'por', 'whatsapp'));
    if v_antes is distinct from v_acao then
      v_hist := v_hist || jsonb_build_array(jsonb_build_object('em', v_agora, 'por', 'whatsapp',
        'texto', 'Próxima ação: ' || v_acao || ' (hoje)' || coalesce('; antes: ' || v_antes, '')));
    end if;
    update public.pedidos set
      dados = v_d || jsonb_build_object(
        'historico', v_hist,
        'contactoCliente', v_agora,
        'proximaAcao', v_acao,
        'dataProximaAcao', v_hoje,
        'dono', coalesce(nullif(btrim(coalesce(v_d ->> 'dono', '')), ''), v_dono_site),
        'whatsappNovo', jsonb_build_object('em', v_em, 'n', v_n, 'id', v_msg),
        'atualizado', v_agora),
      versao = versao + 1, atualizado = now(), atualizado_por = 'whatsapp'
     where id = v_id;
    insert into public.mensagens_whatsapp (id_mensagem, pedido_id, telefone, nome, tipo, texto, quando, pedido_novo)
      values (v_msg, v_id, nullif(v_dig, ''), v_nome, v_tipo, v_texto, v_quando, false);
    insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (v_id, 'whatsapp',
      'Mensagem do WhatsApp recebida' || coalesce(' (' || v_rot || ')', '') || ': próxima ação «' || v_acao || '»', v_d ->> 'estado', v_d ->> 'prioridade');
    return jsonb_build_object('pedido', v_id, 'acao', 'juntou');
  end if;

  -- Sem pedido aberto: um pedido novo, como os do site.
  select coalesce(max((regexp_match(id, '^PED(\d{4})_(\d{4})$'))[1]::int), 0) into v_max
    from (select p.id from public.pedidos p union all select e.pedido_id from public.eventos e) n where id ~ ('^PED\d{4}_' || v_ano || '$'); -- com os apagados: um número não volta a servir
  v_id := 'PED' || lpad((v_max + 1)::text, 4, '0') || '_' || v_ano;
  v_prio := case v_tipo_ped when 'reparacao' then 'P1' when 'obra' then 'P2' else 'P3' end;
  if v_nome is not null then
    select o.id into v_dup
      from public.pedidos o
     where coalesce(o.dados ->> 'estado', '') not in ('resolvido', 'perdido')
       and public.nome_norm(o.dados ->> 'cliente') = public.nome_norm(v_nome)
     order by public.instante_de(o.dados ->> 'criado') nulls last, o.id
     limit 1;
  end if;
  insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values (v_id, jsonb_build_object(
    'cliente', coalesce(v_nome, 'Contacto do WhatsApp'),
    'contacto', case when v_dig <> '' then '+' || v_dig end,
    'canal', 'whatsapp',
    'tipo', v_tipo_ped,
    'origem', 'whatsapp',
    'descricao', left(v_nota, 3000),
    'dataPedido', v_hoje,
    'estado', 'novo',
    'entrouNoEstado', v_agora,
    'criado', v_agora,
    'prioridade', v_prio,
    'prioridadeEntrada', v_prio,
    'dono', v_dono_site,
    'proximaAcao', v_acao,
    'dataProximaAcao', v_hoje,
    'acumuladoH', 0, 'seguimentos', 0, 'escalado', false, 'porConfirmar', false,
    'num', null, 'valor', null, 'dataImposta', false,
    'atualizado', v_agora, 'atualizadoPor', 'whatsapp',
    'whatsappNovo', jsonb_build_object('em', v_em, 'n', 1, 'id', v_msg),
    'historico', jsonb_build_array(
        jsonb_build_object('em', v_agora, 'por', 'whatsapp', 'texto', 'Pedido do WhatsApp: entrou em Novo, ' || coalesce('dono ' || v_dono_site, 'sem dono')),
        jsonb_build_object('em', v_em, 'texto', v_nota, 'canal', 'whatsapp', 'por', 'whatsapp'))
      || case when v_dup is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('em', v_agora, 'por', 'whatsapp', 'texto',
           'Possível duplicado: já há ' || v_dup || ' aberto com o mesmo nome. Nada foi juntado; ver os dois antes de responder.')) end
  ) || case when v_dup is null then '{}'::jsonb else jsonb_build_object('possivelDuplicado', jsonb_build_object('de', v_dup, 'por', 'nome')) end,
  1, now(), 'whatsapp');
  insert into public.mensagens_whatsapp (id_mensagem, pedido_id, telefone, nome, tipo, texto, quando, pedido_novo)
    values (v_msg, v_id, nullif(v_dig, ''), v_nome, v_tipo, v_texto, v_quando, true);
  insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (v_id, 'whatsapp',
    'Pedido do WhatsApp' || case when v_dup is null then '' else ' (possível duplicado de ' || v_dup || ', mesmo nome)' end, 'novo', v_prio);
  return jsonb_build_object('pedido', v_id, 'acao', 'novo');
end;
$$;
revoke all on function public.mensagem_whatsapp(text, text, text, text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mensagem_whatsapp(text, text, text, text, text, text, timestamptz, text) to anon, service_role;
-- ===== fluxo.sql =====
drop policy if exists "fluxo inserir" on public.config;
drop policy if exists "fluxo atualizar" on public.config;
drop policy if exists "fluxo apagar" on public.config;
create policy "fluxo inserir" on public.config as restrictive for insert to authenticated
  with check (chave <> 'registo_fluxo' or public.papel() = 'chefe');
create policy "fluxo atualizar" on public.config as restrictive for update to authenticated
  using (chave <> 'registo_fluxo' or public.papel() = 'chefe')
  with check (chave <> 'registo_fluxo' or public.papel() = 'chefe');
create policy "fluxo apagar" on public.config as restrictive for delete to authenticated
  using (chave <> 'registo_fluxo' or public.papel() = 'chefe');
create or replace function public.registo_ri_fixo(r jsonb, livre_cli boolean, livre_tec boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb) from jsonb_each(case when jsonb_typeof(r) = 'object' then r else '{}'::jsonb end) x
    where x.value not in ('null'::jsonb, '""'::jsonb, 'false'::jsonb, '[]'::jsonb, '{}'::jsonb)
      and x.key not in ('id', 'grupo', 'pag', 'de', 'guardadoEm', 'totalMin', 'pdf', 'cliNomeAuto')
      and not (livre_cli and x.key in ('assCli', 'cliNome', 'cliObs', 'assinadoEm')) and not (livre_tec and x.key = 'assTec');
$$;
revoke all on function public.registo_ri_fixo(jsonb, boolean, boolean) from public, anon, authenticated;
grant execute on function public.registo_ri_fixo(jsonb, boolean, boolean) to authenticated;
create or replace function public.registo_valida_entrega()
returns trigger language plpgsql set search_path = '' as $$
declare
  tecnico boolean := coalesce(public.papel() = 'tecnico', false);
  estado text := new.dados ->> 'estado';
  antes text := old.dados ->> 'estado';
  -- Em pausa, conta o estado para onde o pedido volta («esperaDe»).
  passo text := coalesce(case when new.dados ->> 'estado' in ('espera_cliente', 'espera_fornecedor') then nullif(new.dados ->> 'esperaDe', '') end, new.dados ->> 'estado', '');
  passo_antes text := coalesce(case when old.dados ->> 'estado' in ('espera_cliente', 'espera_fornecedor') then nullif(old.dados ->> 'esperaDe', '') end, old.dados ->> 'estado', '');
  entrega jsonb := nullif(new.dados -> 'entregaTecnica', 'null'::jsonb);
  anterior jsonb := nullif(old.dados -> 'entregaTecnica', 'null'::jsonb);
  ris jsonb := case when jsonb_typeof(new.dados -> 'ris') = 'array' then new.dados -> 'ris'
                    when jsonb_typeof(new.dados -> 'ri') = 'object' then jsonb_build_array(new.dados -> 'ri') else '[]'::jsonb end;
  ris_antes jsonb := case when jsonb_typeof(old.dados -> 'ris') = 'array' then old.dados -> 'ris'
                          when jsonb_typeof(old.dados -> 'ri') = 'object' then jsonb_build_array(old.dados -> 'ri') else '[]'::jsonb end;
  com_folha boolean := coalesce(jsonb_typeof(new.dados -> 'folha') = 'object', false);
  contava boolean; mesma boolean := false; nova boolean; fecho_antigo boolean := false;
  v_ri text; v_ass text; v_ass_antes text; d_antes jsonb; d_depois jsonb;
begin
  if tg_op = 'INSERT' and not tecnico then return new; end if;
  if tecnico and estado in ('faturado', 'resolvido') and estado is distinct from antes
     and not (estado = 'faturado' and passo_antes = 'faturado' and new.dados ->> 'fatura' is not distinct from old.dados ->> 'fatura') then
    raise exception 'Só o escritório pode registar a fatura ou fechar o pedido.';
  end if;
  -- E de lá também não o tira: um pedido reaberto pelo técnico voltava a «Por faturar» com a fatura e o pagamento lá dentro.
  if tecnico and ((antes in ('faturado', 'resolvido') and estado is distinct from antes) or (passo_antes in ('faturado', 'resolvido') and passo is distinct from passo_antes)) then
    raise exception 'O escritório já faturou ou fechou este pedido: só ele lhe pode mudar o estado.';
  end if;
  if tecnico then
    -- O fecho sem fatura é do escritório: a marca que o técnico mande não conta (pode sair com o pedido de volta ao trabalho).
    if nullif(new.dados -> 'semFatura', 'null'::jsonb) is distinct from nullif(old.dados -> 'semFatura', 'null'::jsonb)
       and (nullif(new.dados -> 'semFatura', 'null'::jsonb) is not null or passo in ('por_faturar', 'faturado', 'resolvido')) then
      new.dados := (new.dados - 'semFatura') || case when old.dados ? 'semFatura' then jsonb_build_object('semFatura', old.dados -> 'semFatura') else '{}'::jsonb end;
    end if;
    -- Um pedido novo dele nasce sem fatura e por conferir (também o que ele repõe depois de o terem apagado).
    if tg_op = 'INSERT' then
      new.dados := new.dados - array['fatura', 'dataFatura', 'valorFatura', 'adiantamento', 'dataPagamento', 'garantiaSemCobranca', 'cobrancaEscalada'];
      if entrega is not null then
        entrega := entrega - array['conferidaEm', 'por'];
        new.dados := new.dados || jsonb_build_object('entregaTecnica', entrega);
      end if;
    end if;
  end if;

  -- 1. O pedido está a ser trabalhado, ou voltou ao trabalho (devolvido ao técnico, reaberto, depois de uma pausa): a
  --    entrega que tinha acabou, e com ela a conferência. O relatório volta a poder mudar e a entrega seguinte é outra.
  if passo not in ('por_faturar', 'faturado', 'resolvido', 'perdido') then
    if new.dados ? 'entregaTecnica' then new.dados := new.dados - 'entregaTecnica'; end if;
    return new;
  end if;
  contava := passo_antes in ('por_faturar', 'faturado', 'resolvido', 'perdido');

  -- 2. As páginas de antes desta regra não conhecem a entrega. Uma gravação delas no mesmo passo (a assinatura do cliente
  --    logo a seguir ao fecho, uma pausa) chega sem ela: fica a que lá está. Uma entrega que sobrou de antes de o pedido
  --    voltar ao trabalho não é uma entrega nova: sai.
  if entrega is null and anterior is not null and passo = passo_antes
     and (estado in ('espera_cliente', 'espera_fornecedor')
          or (estado is not distinct from antes and new.dados ->> 'entrouNoEstado' is not distinct from old.dados ->> 'entrouNoEstado')) then
    entrega := anterior;
  elsif entrega is not null and anterior is not null and not contava and entrega ->> 'em' is not distinct from anterior ->> 'em' then
    entrega := null;
  end if;

  -- 3. O técnico fechou o trabalho numa página de antes desta regra: sem dizer que relatório entrega e, muitas vezes, sem
  --    assinar. O trabalho que fez entra na mesma (senão ficava preso no telemóvel), mas por conferir: o escritório vê que
  --    falta a assinatura e, antes de faturar, confere-o ou devolve-o. Na página de agora a assinatura é obrigatória e a
  --    entrega vem sempre escrita.
  if tecnico and estado = 'por_faturar' and entrega is null and not (passo_antes in ('por_faturar', 'faturado') and anterior is null) then
    select x.d ->> 'id', x.d ->> 'assTec' into v_ri, v_ass from jsonb_array_elements(ris) with ordinality x(d, n)
      order by (x.d ->> 'concluidaSim' = 'true') desc nulls last, x.n desc limit 1;
    fecho_antigo := true;
    entrega := jsonb_build_object('ri', v_ri, 'em', coalesce(nullif(new.dados ->> 'entrouNoEstado', ''), to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
    if coalesce(v_ass, '') like 'data:image/%;base64,_%' then
      new.dados := new.dados || '{"proximaAcao": "Conferir o relatório e preparar a folha de obra"}'::jsonb;
    else
      entrega := entrega || '{"semAssinatura": true}'::jsonb;
      new.dados := new.dados || '{"proximaAcao": "Conferir o relatório: o técnico fechou o trabalho sem assinar"}'::jsonb;
    end if;
  end if;

  if entrega is null then
    if anterior is not null and passo_antes in ('por_faturar', 'faturado') and estado in ('faturado', 'resolvido') then
      raise exception 'A referência da entrega não pode ser alterada.';
    end if;
    if new.dados ? 'entregaTecnica' then new.dados := new.dados - 'entregaTecnica'; end if;
    return new;
  end if;

  -- 4. A mesma entrega: o relatório, a hora, a assinatura do técnico e a conferência já feita não mudam.
  mesma := contava and anterior is not null and entrega ->> 'em' is not distinct from anterior ->> 'em';
  nova := not mesma;
  select d ->> 'assTec' into v_ass from jsonb_array_elements(ris) d where d ->> 'id' = entrega ->> 'ri' limit 1;
  if mesma then
    if entrega ->> 'ri' is distinct from anterior ->> 'ri'
       or (anterior ->> 'conferidaEm' is not null and entrega ->> 'conferidaEm' is distinct from anterior ->> 'conferidaEm') then
      raise exception 'A referência da entrega não pode ser alterada.';
    end if;
    select d ->> 'assTec' into v_ass_antes from jsonb_array_elements(ris_antes) d where d ->> 'id' = anterior ->> 'ri' limit 1;
    if nullif(v_ass_antes, '') is not null and v_ass is distinct from v_ass_antes then
      raise exception 'Preserva a assinatura do relatório entregue.';
    end if;
  else
    -- 5. Uma entrega nova: aponta para o relatório que o técnico assinou e nasce por conferir (a conferência de uma entrega
    --    anterior não serve). Só o escritório repõe uma entrega sem assinatura (desfazer uma devolução).
    if contava and passo_antes = 'faturado' then raise exception 'A referência da entrega não pode ser alterada.'; end if;
    if coalesce(v_ass, '') not like 'data:image/%;base64,_%' and not fecho_antigo and (tecnico or coalesce(entrega ->> 'semAssinatura', '') <> 'true') then
      raise exception 'Falta a assinatura do técnico no relatório entregue.';
    end if;
    if entrega ->> 'conferidaEm' is not null and entrega ->> 'conferidaEm' = anterior ->> 'conferidaEm' then
      raise exception 'A conferência era de outra entrega: confere outra vez o relatório.';
    end if;
  end if;
  if tecnico and entrega ->> 'conferidaEm' is not null and (nova or anterior ->> 'conferidaEm' is null) then
    raise exception 'Só o escritório pode conferir o trabalho.';
  end if;
  -- O técnico já não muda o que entregou (horas, texto, materiais, assinaturas): só junta a assinatura que falta. Se desfez a
  -- entrega e voltou a entregar, é outra entrega e pode vir corrigida, mas não depois de o escritório a ter conferido.
  if tecnico and contava and anterior is not null and (mesma or anterior ->> 'conferidaEm' is not null) then
    select x.d into d_antes from jsonb_array_elements(ris_antes) with ordinality x(d, n) where coalesce(x.d ->> 'id', 'riL' || (x.n - 1)) = anterior ->> 'ri' limit 1;
    select x.d into d_depois from jsonb_array_elements(ris) with ordinality x(d, n) where coalesce(x.d ->> 'id', 'riL' || (x.n - 1)) = anterior ->> 'ri' limit 1;
    if d_antes is not null and public.registo_ri_fixo(d_depois, coalesce(d_antes ->> 'assCli', '') = '', coalesce(d_antes ->> 'assTec', '') = '')
         is distinct from public.registo_ri_fixo(d_antes, coalesce(d_antes ->> 'assCli', '') = '', coalesce(d_antes ->> 'assTec', '') = '') then
      raise exception 'Este relatório já foi entregue ao escritório e já não muda. Se há alguma coisa a corrigir, pede ao escritório para o devolver e tenta outra vez.';
    end if;
    if mesma then entrega := anterior; end if;
  end if;
  -- «semAssinatura» diz a verdade: aparece enquanto falta a assinatura e sai quando o técnico assina.
  if coalesce(v_ass, '') like 'data:image/%;base64,_%' then entrega := entrega - 'semAssinatura';
  elsif mesma and anterior ->> 'semAssinatura' = 'true' then entrega := entrega || '{"semAssinatura": true}'::jsonb; end if;

  -- 6. A conferência faz-se com a folha de obra; só depois se fatura ou se fecha.
  if entrega ->> 'conferidaEm' is not null and (nova or anterior ->> 'conferidaEm' is null) and not com_folha then
    raise exception 'A conferência exige a folha de obra: abre o relatório e prepara a folha.';
  end if;
  if estado in ('faturado', 'resolvido') and (nova or estado is distinct from antes) then
    if entrega ->> 'conferidaEm' is null or not com_folha then
      raise exception 'Confere o relatório e guarda a folha de obra primeiro. Se não vês «Conferir relatório», esta página é antiga e está em conflito com as regras novas: recarrega-a.';
    end if;
    if estado = 'resolvido' and (new.dados ->> 'garantiaSemCobranca' = 'true' or new.dados ->> 'semFatura' = 'contrato') then
      -- Uma fatura que já estava paga é de antes de o pedido ser reaberto: fica no pedido e não impede o fecho.
      if passo_antes = 'faturado' or ((nullif(new.dados ->> 'fatura', '') is not null or nullif(new.dados ->> 'dataPagamento', '') is not null)
           and not (nullif(old.dados ->> 'dataPagamento', '') is not null and new.dados ->> 'fatura' is not distinct from old.dados ->> 'fatura'
                    and new.dados ->> 'dataPagamento' is not distinct from old.dados ->> 'dataPagamento')) then
        raise exception 'Um fecho sem fatura (garantia ou contrato) não pode ter fatura nem pagamento.';
      end if;
    elsif estado = 'resolvido' and nullif(new.dados ->> 'dataPagamento', '') is null then
      raise exception 'Regista a fatura e o pagamento antes de fechar o pedido.';
    elsif nullif(new.dados ->> 'fatura', '') is null then
      raise exception 'Falta o número da fatura.';
    end if;
  end if;

  if entrega is distinct from new.dados -> 'entregaTecnica' then
    new.dados := new.dados || jsonb_build_object('entregaTecnica', entrega);
  end if;
  return new;
end;
$$;
revoke all on function public.registo_valida_entrega() from public, anon, authenticated;
drop trigger if exists registo_confere_entrega on public.pedidos;
create trigger registo_confere_entrega before insert or update of dados on public.pedidos
  for each row execute function public.registo_valida_entrega();
-- ===== valores.sql =====
do $$
begin
  if to_regprocedure('public.do_escritorio()') is null then raise exception 'Corra primeiro supabase/papeis.sql.'; end if;
  if to_regprocedure('public.seg_proximo(text)') is null then raise exception 'Corra primeiro supabase/seguimentos.sql.'; end if;
  if to_regclass('public.marcacoes') is null then raise exception 'Corra primeiro supabase/agenda.sql.'; end if;
end $$;
create or replace function public.val_campos()
returns text[] language sql immutable set search_path = public as $$
  select array['valor', 'valorFatura', 'faturaIva', 'faturaTotal', 'fatura', 'dataFatura', 'dataPagamento', 'adiantamento', 'probabilidade', 'cobrancaEscalada',
    'prioridadeAntesCobranca', 'garantiaSemCobranca', 'custo', 'custos', 'custoUnit', 'venda', 'vendas', 'preco', 'precos', 'margem', 'margens',
    'lucro', 'totalCustos', 'totalDebito', 'vun', 'vtot', 'fechosAnteriores'];
$$;
create or replace function public.val_procura()
returns text language sql immutable set search_path = public as $$
  select '"(' || array_to_string(public.val_campos(), '|') || ')": (?!null|"")';
$$;
create or replace function public.val_tem(j jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(j) = 'object' then
    return (j - array['assTec', 'assCli', 'ris'])::text ~ public.val_procura() or (j ? 'ris' and public.val_tem(j -> 'ris'));
  elsif jsonb_typeof(j) = 'array' then
    return exists (select 1 from jsonb_array_elements(j) e(v) where (case when jsonb_typeof(e.v) = 'object' then e.v - array['assTec', 'assCli'] else e.v end)::text ~ public.val_procura());
  end if;
  return false;
end $$;
create or replace function public.val_tira(j jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb;
begin
  if jsonb_typeof(j) = 'object' then
    select coalesce(jsonb_object_agg(x.key, case when x.key in ('vun', 'vtot') then '""'::jsonb
                                                 when jsonb_typeof(x.value) in ('object', 'array') then public.val_tira(x.value) else x.value end), '{}'::jsonb)
      into r from jsonb_each(j) x where x.key in ('vun', 'vtot') or x.key <> all(public.val_campos());
    return r;
  elsif jsonb_typeof(j) = 'array' then
    select coalesce(jsonb_agg(case when jsonb_typeof(x.v) in ('object', 'array') then public.val_tira(x.v) else x.v end order by x.n), '[]'::jsonb)
      into r from jsonb_array_elements(j) with ordinality x(v, n);
    return r;
  end if;
  return j;
end $$;
create or replace function public.val_texto(t text)
returns text language plpgsql immutable set search_path = public as $$
declare e constant text := '\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
begin
  if t is null then return null; end if;
  if strpos(t, '€') > 0 then
    t := regexp_replace(t, '[' || e || ']*\([^()]*€[^()]*\)', '', 'g');
    t := regexp_replace(t, ',?[' || e || ']*(?:no valor de[' || e || ']+)?-?[0-9][0-9.' || e || ']*(?:,[0-9]+)?[' || e || ']*k?€'
      || '(?:[' || e || ']*(?:\+[' || e || ']*IVA|[sc]/[' || e || ']*IVA|com IVA|sem IVA))?', '', 'g');
  end if;
  if strpos(t, '·') > 0 then t := regexp_replace(t, '[' || e || ']+·[' || e || ']*$', ''); end if;
  return t;
end $$;
create or replace function public.val_cobranca(t text)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  return coalesce(t ~ 'Cobrança em atraso|Aguardar o pagamento|(^|[^A-Za-z0-9_])Pagamento( [0-9]+/[0-9]+|: fatura emitida)|^Próxima ação: Com o escritório \(', false);
end $$;
create or replace function public.val_acao(t text)
returns text language plpgsql immutable set search_path = public as $$
begin
  return case when public.val_cobranca(t) or t ~ '^Emitir a fatura' then 'Com o escritório' else public.val_texto(t) end;
end $$;
create or replace function public.val_nota(t text)
returns text language plpgsql immutable set search_path = public as $$
begin
  if strpos(t, '(Pago)') > 0 then t := regexp_replace(t, '[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*\(Pago\)', '', 'g'); end if;
  return public.val_texto(t);
end $$;
create or replace function public.val_hist(h jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; v_txt text := h::text;
begin
  if jsonb_typeof(h) is distinct from 'array' then return h; end if;
  if v_txt ~ public.val_procura() then h := public.val_tira(h);
  elsif v_txt !~ '€|\(Pago\)|·|Cobrança em|Aguardar o|Pagamento|Com o escritório \(' then return h; end if;
  select coalesce(jsonb_agg(case when x.t ~ '€|\(Pago\)|·' then case when jsonb_typeof(x.v) = 'object' then x.v || jsonb_build_object('texto', public.val_nota(x.t)) else to_jsonb(public.val_nota(x.t)) end
                                 else x.v end order by x.n), '[]'::jsonb)
    into r from (select e.v, e.n, case jsonb_typeof(e.v) when 'object' then e.v ->> 'texto' when 'string' then e.v #>> '{}' end as t from jsonb_array_elements(h) with ordinality e(v, n)) x
    where x.t is null or not (x.t ~ 'Cobrança em|Aguardar o|Pagamento|Com o escritório' and public.val_cobranca(x.t));
  return r;
end $$;
create or replace function public.val_folha(f jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(f) = 'object' then
    coalesce((select jsonb_object_agg(x.key, case when x.key in ('trabalhos', 'observacoes') and jsonb_typeof(x.value) = 'string' then to_jsonb(public.val_texto(x.value #>> '{}'))
                                                  when x.key = 'estado' and x.value = '"faturada"'::jsonb then '"concluida"'::jsonb else x.value end)
       from jsonb_each(f) x where jsonb_typeof(x.value) not in ('object', 'array') and x.key in ('num', 'numProv', 'provPor', 'emissao', 'cliente', 'morada', 'refInterna', 'pedidoPor', 'local',
         'instalacao', 'pat', 'orcamento', 'estado', 'dataExecucao', 'trabalhos', 'observacoes', 'executante', 'tipo', 'tipoOutro', 'taxaDeslocacao', 'marcacao', 'guardadaEm', 'doRI')), '{}'::jsonb)
    || jsonb_build_object('linhas', coalesce((select jsonb_agg(jsonb_build_object('g', l.v -> 'g', 'ref', l.v -> 'ref', 'desc', to_jsonb(public.val_texto(l.v ->> 'desc')), 'qtd', l.v -> 'qtd') order by l.n)
       from jsonb_array_elements(case when jsonb_typeof(f -> 'linhas') = 'array' then f -> 'linhas' else '[]'::jsonb end) with ordinality l(v, n) where jsonb_typeof(l.v) = 'object'), '[]'::jsonb))
  end;
end $$;
create or replace function public.val_opcoes(c jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return jsonb_build_object('recomendada', c -> 'recomendada', 'comuns', '[]'::jsonb, 'cliente', '{}'::jsonb, 'opcoes', coalesce((
    select jsonb_agg(jsonb_build_object('k', o.v -> 'k', 'titulo', to_jsonb(public.val_texto(o.v ->> 'titulo')), 'marca', o.v -> 'marca', 'linhas', '[]'::jsonb) order by o.n)
    from jsonb_array_elements(case when jsonb_typeof(c -> 'opcoes') = 'array' then c -> 'opcoes' else '[]'::jsonb end) with ordinality o(v, n) where jsonb_typeof(o.v) = 'object'), '[]'::jsonb));
end $$;
create or replace function public.val_orcamento(o jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(o) = 'object' then
    coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(o) x
      where x.key in ('v', 'num', 'rev', 'revBase', 'data', 'emitidoEm', 'enviadoRev', 'enviadoEm', 'tipoPedido') and jsonb_typeof(x.value) not in ('object', 'array')), '{}'::jsonb)
    || public.val_opcoes(o)
    || jsonb_build_object(
      'aceite', case when jsonb_typeof(o -> 'aceite') = 'object' then (select jsonb_object_agg(x.key, case when x.key = 'titulo' then to_jsonb(public.val_texto(x.value #>> '{}')) else x.value end)
        from jsonb_each(o -> 'aceite') x where x.key in ('rev', 'k', 'titulo', 'marca', 'unico')) end,
      'ultimoPdf', case when jsonb_typeof(o -> 'ultimoPdf') = 'object' then jsonb_build_object('rev', o #> '{ultimoPdf,rev}', 'data', o #> '{ultimoPdf,data}',
        'emitidoEm', o #> '{ultimoPdf,emitidoEm}', 'conteudo', public.val_opcoes(o #> '{ultimoPdf,conteudo}')) end,
      'anteriores', coalesce((select jsonb_agg(jsonb_build_object('rev', a.v -> 'rev', 'data', a.v -> 'data', 'emitidoEm', a.v -> 'emitidoEm', 'conteudo', public.val_opcoes(a.v -> 'conteudo')) order by a.n)
        from jsonb_array_elements(case when jsonb_typeof(o -> 'anteriores') = 'array' then o -> 'anteriores' else '[]'::jsonb end) with ordinality a(v, n) where jsonb_typeof(a.v) = 'object'), '[]'::jsonb))
  end;
end $$;
create or replace function public.val_resto(d jsonb, fora text[])
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := d - (public.val_campos() || fora || array['folha', 'orcamento', 'historico', 'proximaAcao']
  || case when d ->> 'estado' = 'resolvido' or coalesce(d ->> 'dataPagamento', '') <> '' then array['motivo', 'dataFecho'] else '{}'::text[] end);
begin
  if d ? 'dataProximaAcao' and public.val_cobranca(d ->> 'proximaAcao') then r := r || '{"dataProximaAcao": null}'::jsonb; end if;
  return case when public.val_tem(r) then public.val_tira(r) else r end;
end $$;
create or replace function public.sem_valores(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := '{}';
begin
  if d is null then return null; end if;
  if jsonb_typeof(d) <> 'object' then return r; end if;
  d := d || '{}'::jsonb; -- descomprime-o uma vez, e não em cada linha daqui para baixo
  if d ? 'historico' then r := r || jsonb_build_object('historico', public.val_hist(d -> 'historico')); end if;
  if d ? 'proximaAcao' then r := r || jsonb_build_object('proximaAcao', to_jsonb(public.val_acao(d ->> 'proximaAcao'))); end if;
  if jsonb_typeof(d -> 'folha') = 'object' then r := r || jsonb_build_object('folha', public.val_folha(d -> 'folha')); end if;
  if jsonb_typeof(d -> 'orcamento') = 'object' then r := r || jsonb_build_object('orcamento', public.val_orcamento(d -> 'orcamento')); end if;
  return public.val_resto(d, '{}') || r; -- o grande (os relatórios, com as assinaturas) copia-se uma só vez
end $$;
create or replace function public.sem_valores_cliente(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb;
begin
  if d is null then return null; end if;
  if jsonb_typeof(d) <> 'object' then return '{}'::jsonb; end if;
  r := public.val_tira(d - 'historico');
  if d ? 'historico' then r := r || jsonb_build_object('historico', public.val_hist(d -> 'historico')); end if;
  return r;
end $$;
create or replace function public.val_leve(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(d) = 'object' then public.val_resto(d, array['ris', 'ri'])
    || jsonb_build_object('proximaAcao', to_jsonb(public.val_acao(d ->> 'proximaAcao')))
    || case when jsonb_typeof(d -> 'ris') = 'array' and jsonb_array_length(d -> 'ris') > 0 or jsonb_typeof(d -> 'ri') = 'object' then '{"ris": [{}]}'::jsonb else '{}'::jsonb end
    || case when jsonb_typeof(d -> 'folha') = 'object' or case when jsonb_typeof(d -> 'fechosAnteriores') = 'array' then jsonb_array_length(d -> 'fechosAnteriores') > 0 else false end
         then '{"folha": {}}'::jsonb else '{}'::jsonb end end;
end $$;
create or replace function public.val_repoe(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; c constant text[] := public.val_campos();
begin
  if jsonb_typeof(p) = 'object' then
    g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
    select coalesce(jsonb_object_agg(x.key, case when x.key = any(c) then coalesce(g -> x.key, x.value)
                                                 when jsonb_typeof(x.value) in ('object', 'array') then public.val_repoe(g -> x.key, x.value) else x.value end), '{}'::jsonb)
      into r from jsonb_each(p) x where x.key <> all(c) or g ? x.key or x.value in ('null'::jsonb, '""'::jsonb);
    -- O que p não traz: os campos de dinheiro, e o que tinha algum lá dentro.
    select r || coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb) into r
      from jsonb_each(g) x where not (p ? x.key) and (x.key = any(c) or (jsonb_typeof(x.value) in ('object', 'array') and public.val_tem(x.value)));
    return r;
  elsif jsonb_typeof(p) = 'array' then
    g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
    -- Os elementos com id emparelham-se pelo id; os outros, pela posição.
    select coalesce(jsonb_agg(public.val_repoe(case when x.v ? 'id' then (select y.v from jsonb_array_elements(g) y(v) where y.v -> 'id' = x.v -> 'id' limit 1)
                                                    else g -> (x.n - 1)::int end, x.v) order by x.n), '[]'::jsonb)
      into r from jsonb_array_elements(p) with ordinality x(v, n);
    select r || coalesce(jsonb_agg(y.v order by y.n), '[]'::jsonb) into r from jsonb_array_elements(g) with ordinality y(v, n)
      where public.val_tem(y.v) and case when y.v ? 'id' then not exists (select 1 from jsonb_array_elements(p) x(v) where x.v -> 'id' = y.v -> 'id') else y.n > jsonb_array_length(p) end;
    return r;
  end if;
  return p;
end $$;
create or replace function public.val_repoe_materiais(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  r jsonb; m jsonb; i int; j int; alvo int; ocupadas int[] := '{}'; postas int[] := '{}'; n int := jsonb_array_length(p);
  nomes text[]; vazias boolean[]; d1 text; tem boolean;
begin
  -- Sem os preços que vieram do técnico.
  select coalesce(jsonb_agg(public.val_repoe(null, x.v) order by x.n), '[]'::jsonb), array_agg(lower(btrim(coalesce(x.v ->> 'desc', ''))) order by x.n),
      array_agg(btrim(concat(x.v ->> 'desc', x.v ->> 'qtd')) = '' order by x.n)
    into r, nomes, vazias from jsonb_array_elements(p) with ordinality x(v, n);
  if jsonb_typeof(g) is distinct from 'array' then return r; end if;
  -- 1: as linhas que ficaram no sítio. 2: as que mudaram de linha. 3: os preços que sobram.
  for passo in 1..3 loop
    for i in 0 .. jsonb_array_length(g) - 1 loop
      m := g -> i; alvo := null;
      continue when jsonb_typeof(m) <> 'object' or i = any(postas);
      tem := public.val_tem(m); d1 := lower(btrim(coalesce(m ->> 'desc', '')));
      if passo = 1 then
        if i < n and nomes[i + 1] = d1 then alvo := i; end if;
      elsif passo = 2 then
        select k.k - 1 into alvo from generate_series(1, n) k(k) where d1 <> '' and nomes[k.k] = d1 and not (k.k - 1 = any(ocupadas)) order by k.k limit 1;
      elsif tem then
        if i < n and not (i = any(ocupadas)) and not vazias[i + 1] then alvo := i;
        else
          select k.k - 1 into j from generate_series(1, n) k(k) where vazias[k.k] and not (k.k - 1 = any(ocupadas)) order by k.k limit 1;
          if j is null then r := r || jsonb_build_array(m); else r := jsonb_set(r, array[j::text], m); ocupadas := ocupadas || j; end if;
        end if;
      end if;
      continue when alvo is null;
      if tem or alvo = i then
        r := jsonb_set(r, array[alvo::text], (r -> alvo) || coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(m) x where x.key = any(public.val_campos())), '{}'::jsonb));
      end if;
      ocupadas := ocupadas || alvo; postas := postas || i;
    end loop;
  end loop;
  return r;
end $$;
create or replace function public.val_repoe_ri(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; ga jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then return p; end if;
  g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
  r := public.val_repoe(g - array['materiais', 'assinados'], p - array['materiais', 'assinados']);
  if jsonb_typeof(p -> 'materiais') = 'array' then r := r || jsonb_build_object('materiais', public.val_repoe_materiais(g -> 'materiais', p -> 'materiais'));
  elsif public.val_tem(g -> 'materiais') then r := r || jsonb_build_object('materiais', g -> 'materiais'); elsif p ? 'materiais' then r := r || jsonb_build_object('materiais', p -> 'materiais'); end if;
  ga := case when jsonb_typeof(g -> 'assinados') = 'array' then g -> 'assinados' else '[]'::jsonb end;
  if jsonb_typeof(p -> 'assinados') = 'array' or public.val_tem(ga) then
    r := r || jsonb_build_object('assinados', (
      select coalesce(jsonb_agg(case when jsonb_typeof(x.v) = 'object' then public.val_repoe((ga -> (x.n - 1)::int) - 'ri', x.v - 'ri')
                 || case when x.v ? 'ri' then jsonb_build_object('ri', public.val_repoe_ri(case when x.n <= jsonb_array_length(ga) then ga -> (x.n - 1)::int -> 'ri' else g end, x.v -> 'ri')) else '{}'::jsonb end
               else x.v end order by x.n), '[]'::jsonb)
        from jsonb_array_elements(case when jsonb_typeof(p -> 'assinados') = 'array' then p -> 'assinados' else '[]'::jsonb end) with ordinality x(v, n))
      || coalesce((select jsonb_agg(y.v order by y.n) from jsonb_array_elements(ga) with ordinality y(v, n)
           where public.val_tem(y.v) and y.n > case when jsonb_typeof(p -> 'assinados') = 'array' then jsonb_array_length(p -> 'assinados') else 0 end), '[]'::jsonb));
  end if;
  return r;
end $$;
create or replace function public.val_repoe_ris(g jsonb, p jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with gl as (select y.v, coalesce(y.v ->> 'id', 'riL' || (y.n - 1)) as id, y.n from jsonb_array_elements(case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end) with ordinality y(v, n)),
       pl as (select x.v, coalesce(x.v ->> 'id', 'riL' || (x.n - 1)) as id, x.n from jsonb_array_elements(p) with ordinality x(v, n))
  select coalesce((select jsonb_agg(public.val_repoe_ri((select gl.v from gl where gl.id = pl.id order by gl.n limit 1), pl.v) order by pl.n) from pl), '[]'::jsonb)
      || coalesce((select jsonb_agg(gl.v order by gl.n) from gl where public.val_tem(gl.v) and not exists (select 1 from pl where pl.id = gl.id)), '[]'::jsonb);
$$;
create or replace function public.val_repoe_hist(g jsonb, p jsonb, acao text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_novas jsonb := '[]'; x jsonb; t text; v_ver text := public.val_acao(acao); n int;
begin
  g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
  if jsonb_typeof(p) is distinct from 'array' then return g; end if;
  for x in select e.v from jsonb_array_elements(p) with ordinality e(v, n) where jsonb_typeof(e.v) = 'object' order by e.n loop
    t := x ->> 'texto';
    if acao is not null and v_ver is distinct from acao and starts_with(t, 'Próxima ação: ' || btrim(v_ver) || ' (') then
      t := 'Próxima ação: ' || acao || substr(t, length('Próxima ação: ' || btrim(v_ver)) + 1);
      x := x || jsonb_build_object('texto', t);
    end if;
    continue when exists (select 1 from jsonb_array_elements(g || v_novas) y(v) where jsonb_typeof(y.v) = 'object' and y.v ->> 'em' is not distinct from x ->> 'em'
      and case when public.val_cobranca(t) then public.val_cobranca(y.v ->> 'texto') else not public.val_cobranca(y.v ->> 'texto') and public.val_nota(y.v ->> 'texto') is not distinct from public.val_nota(t) end);
    -- A nota da página para uma ação da cobrança que já não é a de agora: a verdadeira entrou na gravação de então.
    continue when starts_with(t, 'Próxima ação: Com o escritório (');
    v_novas := v_novas || jsonb_build_array(x);
  end loop;
  if jsonb_array_length(v_novas) = 0 then return g; end if;
  n := jsonb_array_length(g);
  return coalesce((select jsonb_agg(y.v order by y.n) from jsonb_array_elements(g) with ordinality y(v, n) where y.n > jsonb_array_length(g) - 60), '[]'::jsonb) || v_novas;
end $$;
create or replace function public.val_autor(g jsonb, h jsonb, quem text)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(h) is distinct from 'array' or quem is null then return h; end if;
  g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
  return coalesce((select jsonb_agg(case when jsonb_typeof(x.v) = 'object' and x.v ->> 'por' is distinct from quem and not exists (select 1 from jsonb_array_elements(g) y(v) where y.v = x.v)
                                         then x.v || jsonb_build_object('por', quem) else x.v end order by x.n) from jsonb_array_elements(h) with ordinality x(v, n)), '[]'::jsonb);
end $$;
create or replace function public.val_opcao_base(c jsonb, op jsonb)
returns numeric language sql immutable set search_path = public as $$
  select coalesce(sum(sign(z.q * z.c) * floor((abs(z.q * z.c) + 500) / 1000)), 0) from (
    select round(public.numero_de(l.v ->> 'preco') * 100) as c, round(public.numero_de(l.v ->> 'qtd') * 1000) as q
    from jsonb_array_elements(coalesce(case when jsonb_typeof(op -> 'linhas') = 'array' then op -> 'linhas' end, '[]'::jsonb)
      || coalesce(case when jsonb_typeof(c -> 'comuns') = 'array' then c -> 'comuns' end, '[]'::jsonb)) l(v)) z
  where z.c is not null and z.q is not null;
$$;
create or replace function public.val_aceite(o jsonb, po jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare c jsonb; op jsonb; v_rev text := po #>> '{aceite,rev}'; v_k text := po #>> '{aceite,k}'; b numeric; ti text; ma text;
begin
  if jsonb_typeof(o) is distinct from 'object' or jsonb_typeof(po -> 'aceite') is distinct from 'object' or v_rev is null or v_k is null
     or (v_rev is not distinct from o #>> '{aceite,rev}' and v_k is not distinct from o #>> '{aceite,k}') then return '{}'::jsonb; end if;
  if o #>> '{ultimoPdf,rev}' = v_rev then c := o #> '{ultimoPdf,conteudo}';
  else select a.v -> 'conteudo' into c from jsonb_array_elements(case when jsonb_typeof(o -> 'anteriores') = 'array' then o -> 'anteriores' else '[]'::jsonb end) a(v) where a.v ->> 'rev' = v_rev limit 1; end if;
  select x.v into op from jsonb_array_elements(case when jsonb_typeof(c -> 'opcoes') = 'array' then c -> 'opcoes' else '[]'::jsonb end) x(v) where x.v ->> 'k' = v_k limit 1;
  if op is null then return '{}'::jsonb; end if;
  b := public.val_opcao_base(c, op); ti := coalesce(op ->> 'titulo', ''); ma := coalesce(op ->> 'marca', '');
  return jsonb_build_object('valor', trim_scale(b / 100), 'orcamento', o
    || jsonb_build_object('v', coalesce(public.numero_de(o ->> 'v'), 0) + 1, 'aceite', jsonb_build_object('rev', po #> '{aceite,rev}', 'k', v_k, 'titulo', ti, 'marca', ma, 'base', trim_scale(b),
         'unico', (ti <> '' or ma <> '') and (select count(*) = 1 from jsonb_array_elements(c -> 'opcoes') x(v) where coalesce(x.v ->> 'titulo', '') = ti and coalesce(x.v ->> 'marca', '') = ma)))
    || case when po ->> 'enviadoRev' = v_rev and o ->> 'enviadoRev' is distinct from v_rev then jsonb_build_object('enviadoRev', po -> 'enviadoRev', 'enviadoEm', po -> 'enviadoEm') else '{}'::jsonb end);
end $$;
create or replace function public.repoe_valores(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  r jsonb; gl jsonb; k text; do_escritorio text[] := array['folha', 'orcamento'];
  fora text[] := array['ris', 'ri', 'historico', 'proximaAcao', 'primeiroContacto'];
begin
  g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
  -- O motivo e a data do fecho de um pedido resolvido ou já pago ele não os lê, por isso ficam. Um pedido pago que o escritório reabriu
  -- e que o técnico dá por perdido leva o motivo dele.
  if (g ->> 'estado' = 'resolvido' and p ->> 'estado' = 'resolvido') or (coalesce(g ->> 'dataPagamento', '') <> '' and (p ->> 'estado' is distinct from 'perdido' or coalesce(p ->> 'motivo', '') = ''))
    then do_escritorio := do_escritorio || array['motivo', 'dataFecho']; end if;
  fora := fora || do_escritorio;
  -- Os textos dos seguimentos trocam {fatura}, {valor_fatura} e os outros pelos dados do pedido (seg_texto). Um nome escrito com
  -- essas chavetas fazia o motor escrever os valores num rascunho que o técnico lê: num pedido gravado por ele não ficam.
  foreach k in array array['cliente', 'contactoNome', 'num'] loop
    if jsonb_typeof(p -> k) = 'string' and p ->> k ~ '[{}]' then p := p || jsonb_build_object(k, translate(p ->> k, '{}', '()')); end if;
  end loop;
  if jsonb_typeof(p -> 'falta') = 'array' then
    p := p || jsonb_build_object('falta', coalesce((select jsonb_agg(to_jsonb(translate(x.t, '{}', '()')) order by x.n) from jsonb_array_elements_text(p -> 'falta') with ordinality x(t, n)), '[]'::jsonb));
  elsif jsonb_typeof(p -> 'falta') = 'string' then p := p || jsonb_build_object('falta', translate(p ->> 'falta', '{}', '()')); end if;

  r := public.val_repoe(g - fora, p - fora);
  foreach k in array do_escritorio loop
    if g ? k then r := r || jsonb_build_object(k, g -> k); end if;
  end loop;
  r := r || public.val_aceite(g -> 'orcamento', p -> 'orcamento');

  gl := case when jsonb_typeof(g -> 'ris') = 'array' then g -> 'ris' when jsonb_typeof(g -> 'ri') = 'object' then jsonb_build_array(g -> 'ri') end;
  if jsonb_typeof(p -> 'ris') = 'array' then r := r || jsonb_build_object('ris', public.val_repoe_ris(gl, p -> 'ris'));
  elsif jsonb_typeof(p -> 'ri') = 'object' then r := r || jsonb_build_object('ri', public.val_repoe_ri(g -> 'ri', p -> 'ri'));
  elsif public.val_tem(gl) then r := r || jsonb_build_object('ris', gl);
  else r := r || case when p ? 'ris' then jsonb_build_object('ris', p -> 'ris') else '{}'::jsonb end || case when p ? 'ri' then jsonb_build_object('ri', p -> 'ri') else '{}'::jsonb end; end if;

  if g ? 'historico' or p ? 'historico' then r := r || jsonb_build_object('historico', public.val_repoe_hist(g -> 'historico', p -> 'historico', g ->> 'proximaAcao')); end if;
  -- A ação que ele deixou como a leu é a guardada (a da cobrança, ou a que tinha um valor).
  if p ? 'proximaAcao' then r := r || jsonb_build_object('proximaAcao',
    case when g ->> 'proximaAcao' is not null and btrim(public.val_acao(p ->> 'proximaAcao')) = btrim(public.val_acao(g ->> 'proximaAcao')) then g -> 'proximaAcao' else p -> 'proximaAcao' end); end if;
  -- A data de uma ação da cobrança também não lhe chega: se ele não escreveu outra, é a guardada.
  if public.val_cobranca(g ->> 'proximaAcao') and r ->> 'proximaAcao' is not distinct from g ->> 'proximaAcao' and coalesce(p ->> 'dataProximaAcao', '') = '' and g ? 'dataProximaAcao' then
    r := r || jsonb_build_object('dataProximaAcao', g -> 'dataProximaAcao');
  end if;
  -- O primeiro contacto grava-se uma vez e nunca muda (seg_primeiro_contacto).
  if coalesce(btrim(g ->> 'primeiroContacto'), '') <> '' then r := r || jsonb_build_object('primeiroContacto', g -> 'primeiroContacto');
  elsif p ? 'primeiroContacto' then r := r || jsonb_build_object('primeiroContacto', p -> 'primeiroContacto'); end if;
  return r;
end $$;
create or replace function public.pedido_por_usar(p_id text)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_ano text := substring(p_id from '^PED\d{4}_(\d{4})$'); v_max int;
begin
  if not exists (select 1 from public.eventos e where e.pedido_id = p_id) then return; end if;
  select max(substring(n.id from 4 for 4)::int) into v_max
    from (select x.id from public.pedidos x union all select e.pedido_id from public.eventos e) n where n.id ~ ('^PED\d{4}_' || v_ano || '$');
  raise exception 'duplicate key: o número % já foi de um pedido apagado', p_id using errcode = '23505',
    hint = coalesce('PED' || lpad((v_max + 1)::text, 4, '0') || '_' || v_ano, '');
end $$;
create or replace function public.guardar_pedido_tecnico(p_id text, p_dados jsonb, p_versao integer, p_evento text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  a record; d jsonb; v_email text := auth.jwt() ->> 'email'; v_ver text; v_nova integer;
  v_nome text := (select coalesce(nullif(btrim(c.nome), ''), split_part(c.email, '@', 1)) from public.colaboradores c where lower(c.email) = lower(v_email) limit 1);
begin
  if not public.autorizado() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_id is null or jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'pedido inválido' using errcode = '22023'; end if;
  select x.dados, x.versao, x.atualizado_por into a from public.pedidos x where x.id = p_id for update;
  if p_versao > 0 and a.versao is not null and a.dados ->> 'criado' is distinct from p_dados ->> 'criado' then
    raise exception 'Este pedido foi apagado entretanto e o número % é agora de outro pedido. Não se gravou nada.', p_id using errcode = 'P0001';
  end if;
  if p_versao = 0 then
    if a.versao is null then perform public.pedido_por_usar(p_id); end if;
    d := public.repoe_valores('{}'::jsonb, p_dados);
    if d ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(null, d -> 'historico', v_nome)); end if;
    if a.versao is not null then
      if a.versao = 1 and a.atualizado_por is not distinct from v_email and a.dados = d then return a.versao; end if;
      raise exception 'duplicate key value violates unique constraint "pedidos_pkey"' using errcode = '23505';
    end if;
    insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values (p_id, d, 1, now(), v_email);
    v_nova := 1;
  else
    if a.versao is not null then d := public.repoe_valores(a.dados, p_dados); end if;
    if d ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(a.dados -> 'historico', d -> 'historico', v_nome)); end if;
    if a.versao is distinct from p_versao then
      if a.versao > p_versao and d = a.dados then return a.versao; end if;
      raise exception 'conflito: o pedido % foi alterado entretanto', p_id using errcode = 'P0001';
    end if;
    update public.pedidos set dados = d, versao = versao + 1, atualizado = now(), atualizado_por = v_email where id = p_id returning versao into v_nova;
  end if;
  if p_evento is not null then
    v_ver := public.val_acao(a.dados ->> 'proximaAcao');
    if v_ver is distinct from a.dados ->> 'proximaAcao' then
      p_evento := replace(p_evento, 'Próxima ação: ' || btrim(v_ver) || ' (', 'Próxima ação: ' || (a.dados ->> 'proximaAcao') || ' (');
    end if;
    insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (p_id, v_email, p_evento, d ->> 'estado', d ->> 'prioridade');
  end if;
  return v_nova;
end $$;
create or replace function public.guardar_pedido(p_id text, p_dados jsonb, p_versao integer, p_evento text default null)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_nova integer;
  v_email text := auth.jwt() ->> 'email';
begin
  if not public.autorizado() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if not public.do_escritorio() then
    return public.guardar_pedido_tecnico(p_id, p_dados, p_versao, p_evento);
  end if;
  if p_versao = 0 then
    if not exists (select 1 from public.pedidos x where x.id = p_id) then perform public.pedido_por_usar(p_id); end if;
    insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
      values (p_id, p_dados, 1, now(), v_email);
    v_nova := 1;
  else
    update public.pedidos
      set dados = p_dados, versao = versao + 1, atualizado = now(), atualizado_por = v_email
      where id = p_id and versao = p_versao and dados ->> 'criado' is not distinct from p_dados ->> 'criado'
      returning versao into v_nova;
    if v_nova is null then
      -- O mesmo número com outro «criado» é outro pedido: o que esta alteração conhecia foi apagado.
      if exists (select 1 from public.pedidos x where x.id = p_id and x.dados ->> 'criado' is distinct from p_dados ->> 'criado') then
        raise exception 'Este pedido foi apagado entretanto e o número % é agora de outro pedido. Não se gravou nada.', p_id using errcode = 'P0001';
      end if;
      raise exception 'conflito: o pedido % foi alterado entretanto', p_id using errcode = 'P0001';
    end if;
  end if;
  if p_evento is not null then
    insert into public.eventos (pedido_id, por, texto, estado, prioridade)
      values (p_id, v_email, p_evento, p_dados ->> 'estado', p_dados ->> 'prioridade');
  end if;
  return v_nova;
end;
$$;
create or replace function public.guardar_cliente(p_id text, p_dados jsonb, p_versao integer)
returns integer language plpgsql security definer set search_path = public as $$
declare a record; d jsonb := p_dados; v_email text := auth.jwt() ->> 'email'; v_nova integer;
begin
  if not public.autorizado() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if coalesce(p_id, '') = '' or jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'ficha inválida' using errcode = '22023'; end if;
  select x.dados, x.versao into a from public.clientes x where x.id = p_id for update;
  if coalesce(a.versao, 0) <> p_versao then return null; end if;
  if not public.do_escritorio() then
    d := public.val_repoe(a.dados - 'historico', p_dados - 'historico');
    if p_dados ? 'historico' or a.dados ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(a.dados -> 'historico', public.val_repoe_hist(a.dados -> 'historico', p_dados -> 'historico', null), v_email)); end if;
  end if;
  if p_versao = 0 then
    insert into public.clientes (id, dados, versao, atualizado, atualizado_por) values (p_id, d, 1, now(), v_email) on conflict (id) do nothing returning versao into v_nova;
  else
    update public.clientes set dados = d, versao = versao + 1, atualizado = now(), atualizado_por = v_email where id = p_id returning versao into v_nova;
  end if;
  return v_nova;
end $$;
create or replace function public.ve_valores()
returns boolean language sql stable security invoker set search_path = public as $$
  select case when current_user in ('anon', 'authenticated') then public.do_escritorio() else true end;
$$;
create or replace function public.pode_ler()
returns boolean language sql stable security invoker set search_path = public as $$
  select case when current_user in ('anon', 'authenticated') then public.autorizado() else true end;
$$;
create or replace view public.v_pedidos with (security_barrier = true) as
  select p.id, case when (select public.ve_valores()) then p.dados else public.sem_valores(p.dados) end as dados, p.versao
  from public.pedidos p where (select public.pode_ler());
create or replace view public.v_clientes with (security_barrier = true) as
  select c.id, case when (select public.ve_valores()) then c.dados else public.sem_valores_cliente(c.dados) end as dados, c.versao
  from public.clientes c where (select public.pode_ler());
create or replace view public.v_pedidos_leve with (security_barrier = true) as
  select p.id, case when (select public.ve_valores()) then p.dados else public.val_leve(p.dados) end as dados
  from public.pedidos p where (select public.pode_ler());
create or replace view public.v_tecnicos with (security_barrier = true) as
  select t.id, t.empresa, t.nome, t.cor, t.telefone, t.email, t.competencias, t.zonas, t.horario, t.ativo,
    case when (select public.ve_valores()) or lower(t.email) = lower((select auth.jwt()) ->> 'email') then t.ical_token end as ical_token, t.criado
  from public.tecnicos t where (select public.pode_ler());
do $$
declare v text; d text; n text; f regprocedure; v_sp text := current_setting('search_path');
begin
  perform set_config('search_path', 'pg_catalog', true); -- com isto os nomes saem com o esquema à frente
  foreach v in array array['v_agenda', 'v_agenda_conflitos'] loop
    d := pg_get_viewdef(to_regclass('public.' || v)::oid);
    n := regexp_replace(d, '\mpublic\.tecnicos (?=[a-z])', 'public.v_tecnicos ', 'g');
    if n <> d then execute format('create or replace view public.%I with (security_invoker = true) as %s', v, n); end if;
    if strpos(pg_get_viewdef(to_regclass('public.' || v)::oid), 'public.v_tecnicos') = 0 then raise exception 'A vista % não passou a ler por v_tecnicos.', v; end if;
  end loop;
  foreach f in array array['public.agenda_sugerir(text, int, text, bigint, date)'::regprocedure, 'public.ag_ausencia_marc(uuid, text, timestamptz, timestamptz)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := regexp_replace(d, '\mpublic\.tecnicos\M', 'public.v_tecnicos', 'g');
    if n <> d then execute n; end if;
    if strpos(pg_get_functiondef(f), 'public.v_tecnicos') = 0 then raise exception 'A função % não passou a ler por v_tecnicos.', f; end if;
  end loop;
  foreach v in array array['v_agenda', 'v_agenda_conflitos', 'v_por_marcar', 'v_seguimentos_hoje', 'v_seg_proximo', 'v_violacoes', 'v_perdidos_silencio_lista'] loop
    if to_regclass('public.' || v) is null then continue; end if;
    d := pg_get_viewdef(to_regclass('public.' || v)::oid);
    n := regexp_replace(d, '\mpublic\.pedidos (?=[a-z])', 'public.v_pedidos_leve ', 'g');
    n := regexp_replace(n, '\mpublic\.pedidos\M', 'public.v_pedidos_leve pedidos', 'g');
    if n <> d then execute format('create or replace view public.%I with (security_invoker = true) as %s', v, n); end if;
    if strpos(pg_get_viewdef(to_regclass('public.' || v)::oid), 'public.v_pedidos_leve') = 0 then raise exception 'A vista % não passou a ler por v_pedidos_leve.', v; end if;
  end loop;
  foreach f in array array['public.agenda_sugerir(text, int, text, bigint, date)'::regprocedure, 'public.seg_proximo(text)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := regexp_replace(d, '\mpublic\.pedidos\M', 'public.v_pedidos_leve', 'g');
    if n <> d then execute n; end if;
    if strpos(pg_get_functiondef(f), 'public.v_pedidos_leve') = 0 then raise exception 'A função % não passou a ler por v_pedidos_leve.', f; end if;
  end loop;
  perform set_config('search_path', v_sp, true);
end $$;
create table if not exists public.pedidos_sinal (
  id text primary key,
  versao integer not null default 0,
  atualizado timestamptz not null default now()
);
create table if not exists public.clientes_sinal (
  id text primary key,
  versao integer not null default 0,
  atualizado timestamptz not null default now()
);
alter table public.pedidos_sinal enable row level security;
alter table public.clientes_sinal enable row level security;
drop policy if exists "pedidos_sinal: ler" on public.pedidos_sinal;
create policy "pedidos_sinal: ler" on public.pedidos_sinal for select to authenticated using ((select public.autorizado()));
drop policy if exists "clientes_sinal: ler" on public.clientes_sinal;
create policy "clientes_sinal: ler" on public.clientes_sinal for select to authenticated using ((select public.autorizado()));
revoke all on public.pedidos_sinal, public.clientes_sinal from public, anon, authenticated;
grant select on public.pedidos_sinal, public.clientes_sinal to authenticated;
grant select, insert, update, delete on public.pedidos_sinal, public.clientes_sinal to service_role;
create or replace function public.val_sinal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then execute format('delete from public.%I where id = $1', tg_table_name || '_sinal') using old.id; return null; end if;
  execute format('insert into public.%I as s (id, versao, atualizado) values ($1, $2, now()) on conflict (id) do update set versao = excluded.versao, atualizado = excluded.atualizado', tg_table_name || '_sinal')
    using new.id, new.versao;
  return null;
end $$;
drop trigger if exists pedidos_sinal on public.pedidos;
create trigger pedidos_sinal after insert or update or delete on public.pedidos for each row execute function public.val_sinal();
drop trigger if exists clientes_sinal on public.clientes;
create trigger clientes_sinal after insert or update or delete on public.clientes for each row execute function public.val_sinal();
insert into public.pedidos_sinal (id, versao) select id, versao from public.pedidos on conflict (id) do nothing;
insert into public.clientes_sinal (id, versao) select id, versao from public.clientes on conflict (id) do nothing;
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['pedidos_sinal', 'clientes_sinal'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
create or replace function public.val_guarda_seguimento()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.sequencia in ('C', 'D') and pg_trigger_depth() = 1 and public.papel() = 'tecnico'
     and (new.rascunho is distinct from old.rascunho or new.assunto is distinct from old.assunto or new.canal is distinct from old.canal
          or (new.estado is distinct from old.estado and (new.estado in ('enviado', 'pendente')))) then
    raise exception 'sem permissão: este seguimento é do escritório' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists seguimentos_guarda on public.seguimentos;
create trigger seguimentos_guarda before update on public.seguimentos for each row execute function public.val_guarda_seguimento();
create or replace function public.val_guarda_tecnicos()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.papel() = 'tecnico' then raise exception 'sem permissão: os técnicos da agenda só os mudam o Admin e o escritório' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists tecnicos_guarda on public.tecnicos;
create trigger tecnicos_guarda before insert or update or delete on public.tecnicos for each row execute function public.val_guarda_tecnicos();
do $$
declare f text;
begin
  -- Limpar e confirmar quem lê: as vistas e as regras chamam-nas com a sessão de quem lê. Só olham para o que recebem.
  foreach f in array array['val_campos()', 'val_procura()', 'val_tem(jsonb)', 'val_tira(jsonb)', 'val_texto(text)', 'val_cobranca(text)', 'val_acao(text)', 'val_nota(text)', 'val_hist(jsonb)',
      'val_folha(jsonb)', 'val_opcoes(jsonb)', 'val_orcamento(jsonb)', 'val_resto(jsonb, text[])', 'sem_valores(jsonb)', 'sem_valores_cliente(jsonb)', 'val_leve(jsonb)', 've_valores()', 'pode_ler()',
      -- Gravar: cada uma confirma a conta (pedido_por_usar só diz se um número já serviu).
      'pedido_por_usar(text)', 'guardar_pedido(text, jsonb, integer, text)', 'guardar_pedido_tecnico(text, jsonb, integer, text)', 'guardar_cliente(text, jsonb, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  -- Internas: só as funções de gravar e os gatilhos.
  foreach f in array array['val_repoe(jsonb, jsonb)', 'val_repoe_materiais(jsonb, jsonb)', 'val_repoe_ri(jsonb, jsonb)', 'val_repoe_ris(jsonb, jsonb)', 'val_repoe_hist(jsonb, jsonb, text)', 'val_autor(jsonb, jsonb, text)',
      'val_opcao_base(jsonb, jsonb)', 'val_aceite(jsonb, jsonb)', 'repoe_valores(jsonb, jsonb)', 'val_sinal()', 'val_guarda_seguimento()', 'val_guarda_tecnicos()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos from public, anon, authenticated;
grant select on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos to authenticated;
grant select on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos to service_role;
drop policy if exists "pedidos: colaboradores" on public.pedidos;
drop policy if exists "pedidos: ler" on public.pedidos;
drop policy if exists "pedidos: criar" on public.pedidos;
drop policy if exists "pedidos: mudar" on public.pedidos;
create policy "pedidos: ler" on public.pedidos for select to authenticated using ((select public.do_escritorio()));
create policy "pedidos: criar" on public.pedidos for insert to authenticated with check ((select public.do_escritorio()));
create policy "pedidos: mudar" on public.pedidos for update to authenticated using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
drop policy if exists "clientes: colaboradores" on public.clientes;
create policy "clientes: colaboradores" on public.clientes for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
drop policy if exists "eventos: ler" on public.eventos;
drop policy if exists "eventos: acrescentar" on public.eventos;
create policy "eventos: ler" on public.eventos for select to authenticated using ((select public.do_escritorio()));
create policy "eventos: acrescentar" on public.eventos for insert to authenticated with check ((select public.do_escritorio()));
drop policy if exists "seguimentos: colaboradores" on public.seguimentos;
drop policy if exists "seguimentos: ler" on public.seguimentos;
create policy "seguimentos: colaboradores" on public.seguimentos for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
create policy "seguimentos: ler" on public.seguimentos for select to authenticated
  using ((select public.autorizado()) and sequencia in ('A', 'B') and strpos(concat(assunto, ' ', rascunho, ' ', resultado), '€') = 0);
drop policy if exists "tecnicos: colaboradores" on public.tecnicos;
drop policy if exists "tecnicos: ler a sua" on public.tecnicos;
create policy "tecnicos: colaboradores" on public.tecnicos for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
create policy "tecnicos: ler a sua" on public.tecnicos for select to authenticated
  using ((select public.autorizado()) and lower(email) = lower((select auth.jwt()) ->> 'email'));
drop policy if exists "config: ler" on public.config;
create policy "config: ler" on public.config for select to authenticated
  using ((select public.do_escritorio()) or ((select public.autorizado())
    and chave not in ('objetivos', 'orcamento_motor', 'orcamento', 'orcamento_numero', 'tarifas') and not public.val_tem(valor)));
do $$
begin
  if to_regclass('public.mensagens_whatsapp') is not null then
    drop policy if exists "mensagens_whatsapp: ler" on public.mensagens_whatsapp;
    create policy "mensagens_whatsapp: ler" on public.mensagens_whatsapp for select to authenticated using ((select public.do_escritorio()));
  end if;
end $$;
commit;
select case when x.funcoes and x.valores and x.entrega and x.mudancas = 0 then 'TUDO CERTO'
            when x.funcoes and x.valores and x.entrega then 'ENTROU, com ' || x.mudancas || ' linhas mudadas desde a cópia: diga ao Claude'
            else 'ALGO FALTOU: diga ao Claude' end as resultado,
       x.pedidos, x.clientes, x.mudancas as mudancas_desde_a_copia, x.funcoes as funcoes_iguais, x.valores as valores_fechados, x.entrega as entrega_conferida
from (select (select count(*) from public.pedidos) as pedidos, (select count(*) from public.clientes) as clientes,
        (select count(*) from copias.mudancas((select max(id) from copias.copias where motivo = 'antes de publicar')) m where m.mudanca <> 'colunas' and m.mudanca <> 'tabela nova') as mudancas,
        (select md5(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' || md5(replace(p.prosrc, chr(13), '')) || p.prosecdef, '|'
             order by p.proname collate "C", pg_get_function_identity_arguments(p.oid) collate "C"))
           from pg_proc p where p.pronamespace = 'public'::regnamespace and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')) = '52897c27ac1ee654be5f9bc8e9910156' as funcoes,
        to_regclass('public.v_pedidos') is not null as valores,
        exists (select 1 from pg_trigger where tgname = 'registo_confere_entrega') as entrega) x;
