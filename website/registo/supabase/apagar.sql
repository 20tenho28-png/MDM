-- Apagar pedidos: só o Admin (papel «chefe») e o escritório (decisão do dono de 07/12/2026).
-- Corre-se no SQL Editor do projeto Supabase da MDM depois de migracao.sql e papeis.sql (usa public.autorizado() e
-- public.do_escritorio()). Pode correr outra vez sem estragar. Não mexe em dados: só nas regras.
--
-- O que muda:
-- * public.apagar_pedido recusa quem não é Admin nem escritório (o técnico deixa de poder apagar pela app ou pela API).
-- * A regra «pedidos: colaboradores» (migracao.sql) dava a qualquer colaborador tudo, apagar incluído. Fica dividida:
--   ler, criar e mudar continuam para todos os colaboradores (o técnico precisa dos pedidos na rua); apagar uma linha de
--   pedidos fica só para o Admin e o escritório. Na app, apagar passa sempre por apagar_pedido, que deixa «Pedido apagado»
--   em eventos.
-- As regras de ler, criar e mudar deste ficheiro dão ao técnico a tabela com os valores: depois de o correr, corre-se valores.sql, que
-- lha fecha e lhe dá os pedidos sem eles.

create or replace function public.apagar_pedido(p_id text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.do_escritorio() then
    raise exception 'sem permissão: só o Admin e o escritório apagam pedidos' using errcode = '42501';
  end if;
  insert into public.eventos (pedido_id, por, texto)
    values (p_id, auth.jwt() ->> 'email', 'Pedido apagado');
  delete from public.pedidos where id = p_id;
end;
$$;
revoke all on function public.apagar_pedido(text) from public, anon;
grant execute on function public.apagar_pedido(text) to authenticated;

drop policy if exists "pedidos: colaboradores" on public.pedidos;
drop policy if exists "pedidos: ler" on public.pedidos;
drop policy if exists "pedidos: criar" on public.pedidos;
drop policy if exists "pedidos: mudar" on public.pedidos;
drop policy if exists "pedidos: apagar" on public.pedidos;
create policy "pedidos: ler" on public.pedidos
  for select to authenticated using (public.autorizado());
create policy "pedidos: criar" on public.pedidos
  for insert to authenticated with check (public.autorizado());
create policy "pedidos: mudar" on public.pedidos
  for update to authenticated using (public.autorizado()) with check (public.autorizado());
create policy "pedidos: apagar" on public.pedidos
  for delete to authenticated using (public.do_escritorio());
