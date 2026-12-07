-- Marcações provisórias na agenda («data por confirmar com o cliente»; pedido do dono de 07/12/2026).
-- Corre-se no SQL Editor do projeto Supabase da MDM depois de agenda.sql (e de seguimentos.sql, que tem seg_patch). Pode
-- correr outra vez sem estragar. Não mexe em dados: só substitui uma função.
--
-- A tabela marcacoes já tinha o estado «proposta» (agenda.sql: não conta para ocupar vagas nem entra na lista iCal dos
-- técnicos). Faltava poder pôr uma marcação nesse estado: agenda_estado só aceitava marcada, confirmada e feita. A
-- página marca como sempre (agenda_marcar) e, se o escritório escolher «Marcar como provisória», passa a marcação a
-- «proposta» por aqui; «Confirmar data» passa-a a «confirmada».
--
-- O que muda em agenda_estado(p_id, p_estado):
-- * aceita também 'proposta';
-- * ao passar a 'proposta', o pedido fica com a ação «Confirmar a data com o cliente» para hoje (uma nota no histórico);
-- * ao sair de 'proposta' para marcada ou confirmada, a ação volta a ser a da visita (ou da instalação), no dia dela;
-- * as outras mudanças de estado fazem o que faziam (só mudam o estado da marcação).
-- A assinatura não muda, por isso os privilégios que agenda.sql deu ficam como estão.

create or replace function public.agenda_estado(p_id bigint, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_antes text; m record; v_dia text; v_nomes text;
begin
  perform public.seg_exigir();
  if p_estado not in ('proposta', 'marcada', 'confirmada', 'feita') then raise exception 'estado inválido' using errcode = 'P0001'; end if;
  select x.estado into v_antes from public.marcacoes x where x.id = p_id;
  update public.marcacoes set estado = p_estado where id = p_id and estado <> 'cancelada' returning * into m;
  if not found or v_antes is not distinct from p_estado then return; end if;
  v_dia := ((m.inicio at time zone 'Europe/Lisbon')::date)::text;
  if p_estado = 'proposta' then
    perform public.seg_patch(m.pedido_id,
      jsonb_build_object('proximaAcao', 'Confirmar a data com o cliente', 'dataProximaAcao', public.seg_hoje()::text),
      'Marcação de ' || to_char(m.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI') || ' provisória: falta confirmar a data com o cliente', public.seg_quem());
  elsif v_antes = 'proposta' and p_estado in ('marcada', 'confirmada') then
    select string_agg(t.nome, ' e ' order by array_position(m.tecnicos, t.id)) into v_nomes from public.tecnicos t where t.id = any(m.tecnicos);
    perform public.seg_patch(m.pedido_id,
      jsonb_build_object('proximaAcao', case when m.tipo = 'instalacao' then 'Instalar e trazer o RI assinado' else 'Fazer a visita' || coalesce(' (' || v_nomes || ')', '') end,
                         'dataProximaAcao', v_dia),
      'Data de ' || to_char(m.inicio at time zone 'Europe/Lisbon', 'DD/MM HH24:MI') || case when p_estado = 'confirmada' then ' confirmada com o cliente' else ' marcada' end, public.seg_quem());
  end if;
end $$;
