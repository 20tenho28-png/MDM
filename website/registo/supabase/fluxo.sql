-- O Admin gere apenas esta chave. As restantes políticas continuam a valer.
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

-- A passagem do trabalho concluído tem de apontar para o relatório que o técnico assinou.
-- Não altera pedidos antigos. Uma pausa ou um regresso à obra não é uma entrega.
create or replace function public.registo_valida_entrega()
returns trigger language plpgsql set search_path = '' as $$
declare
  entrega jsonb := new.dados -> 'entregaTecnica';
  anterior jsonb := old.dados -> 'entregaTecnica';
  tecnico boolean := public.papel() = 'tecnico';
  estado text := new.dados ->> 'estado';
  anterior_estado text := old.dados ->> 'estado';
begin
  if tecnico and estado in ('faturado','resolvido') and estado is distinct from anterior_estado
     and (entrega is not null or anterior is not null) then
    raise exception 'Só o escritório pode registar a fatura ou fechar a entrega.';
  end if;
  if anterior is not null and anterior_estado in ('por_faturar','faturado') and estado in ('por_faturar','faturado','resolvido') then
    if entrega ->> 'ri' is distinct from anterior ->> 'ri' or entrega ->> 'em' is distinct from anterior ->> 'em'
       or (anterior ->> 'conferidaEm' is not null and entrega ->> 'conferidaEm' is distinct from anterior ->> 'conferidaEm') then
      raise exception 'A referência da entrega não pode ser alterada.';
    end if;
    if not exists (
      select 1 from jsonb_array_elements(new.dados -> 'ris') d
      join jsonb_array_elements(old.dados -> 'ris') o on o ->> 'id' = d ->> 'id'
      where d ->> 'id' = entrega ->> 'ri' and d ->> 'assTec' = o ->> 'assTec'
        and nullif(d ->> 'assTec','') is not null
    ) then raise exception 'Preserva a assinatura do relatório entregue.'; end if;
    if estado = 'resolvido' and estado is distinct from anterior_estado then
      if anterior ->> 'conferidaEm' is null or jsonb_typeof(new.dados -> 'folha') is distinct from 'object' then
        raise exception 'Falta a conferência da folha de obra.';
      end if;
      if new.dados ->> 'garantiaSemCobranca' = 'true' then
        if anterior_estado <> 'por_faturar' or nullif(new.dados ->> 'fatura','') is not null
            or nullif(new.dados ->> 'dataPagamento','') is not null then
          raise exception 'Uma garantia sem cobrança não tem fatura nem pagamento.';
        end if;
      elsif anterior_estado <> 'faturado' or nullif(new.dados ->> 'dataPagamento','') is null then
        raise exception 'Regista o pagamento antes de fechar o pedido.';
      end if;
    end if;
  end if;
  if tecnico and (entrega ->> 'conferidaEm') is distinct from (anterior ->> 'conferidaEm')
    and entrega ->> 'conferidaEm' is not null then
    raise exception 'Só o escritório pode conferir o trabalho.';
  end if;
  if new.dados ->> 'estado' = 'por_faturar' and
    ((tecnico and old.dados ->> 'estado' in ('visita_marcada','em_execucao'))
     or (entrega is not null and (entrega ->> 'em') is distinct from (anterior ->> 'em'))) then
    if not exists (
      select 1 from jsonb_array_elements(new.dados -> 'ris') d
       where d ->> 'id' = entrega ->> 'ri'
         and d ->> 'assTec' like 'data:image/%;base64,_%'
    ) then raise exception 'Falta a assinatura do técnico no relatório entregue.'; end if;
  end if;
  if anterior is not null and anterior ->> 'conferidaEm' is null and old.dados ->> 'estado' = 'por_faturar' then
    if new.dados ->> 'estado' = 'faturado' then
      raise exception 'Confere o relatório e guarda a folha de obra primeiro.';
    end if;
    if new.dados ->> 'estado' = 'por_faturar' and
       (entrega is null or (entrega ->> 'conferidaEm' is not null and jsonb_typeof(new.dados -> 'folha') is distinct from 'object')) then
      raise exception 'A conferência exige a entrega e a folha de obra.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.registo_valida_entrega() from public, anon, authenticated;
drop trigger if exists registo_confere_entrega on public.pedidos;
create trigger registo_confere_entrega before update of dados on public.pedidos
  for each row execute function public.registo_valida_entrega();
