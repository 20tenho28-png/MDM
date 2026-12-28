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

-- A entrega do técnico («entregaTecnica» no pedido): o relatório assinado que ele passou ao escritório, a conferência e os
-- fechos. Olha sempre para o resultado final do documento que chega e nunca para o número de passos: sem rede, o escritório
-- confere, fatura e regista o pagamento, e tudo chega junto, num só documento. O que é inválido continua a ser recusado, e
-- o técnico nunca confere, fatura nem fecha.
-- Pedidos sem entrega (os antigos, e os que o escritório leva à mão) não mudam, a não ser quando é o técnico a fechar.
-- As mensagens das recusas aparecem no ecrã de quem gravou: dizem o que fazer.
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
  v_ri text; v_ass text; v_ass_antes text;
begin
  if tecnico and estado in ('faturado', 'resolvido') and estado is distinct from antes
     and not (estado = 'faturado' and passo_antes = 'faturado' and new.dados ->> 'fatura' is not distinct from old.dados ->> 'fatura') then
    raise exception 'Só o escritório pode registar a fatura ou fechar o pedido.';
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
  -- «semAssinatura» diz a verdade: aparece enquanto falta a assinatura e sai quando o técnico assina.
  if coalesce(v_ass, '') like 'data:image/%;base64,_%' then entrega := entrega - 'semAssinatura';
  elsif mesma and anterior ->> 'semAssinatura' = 'true' then entrega := entrega || '{"semAssinatura": true}'::jsonb; end if;

  -- 6. A conferência faz-se com a folha de obra; só depois se fatura ou se fecha.
  if entrega ->> 'conferidaEm' is not null and (nova or anterior ->> 'conferidaEm' is null) and not com_folha then
    raise exception 'A conferência exige a folha de obra: abre o relatório e prepara a folha.';
  end if;
  if estado in ('faturado', 'resolvido') and (nova or estado is distinct from antes) then
    if entrega ->> 'conferidaEm' is null or not com_folha then
      raise exception 'Confere o relatório e guarda a folha de obra primeiro.';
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
create trigger registo_confere_entrega before update of dados on public.pedidos
  for each row execute function public.registo_valida_entrega();
