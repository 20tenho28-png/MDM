-- Relatórios de intervenção em PDF (tarefa 2.5 do plano): o sítio privado onde o registo guarda o PDF de cada RI.
-- Corre-se uma vez no SQL Editor do projeto Supabase da MDM, depois de migracao.sql (usa public.autorizado()). Pode
-- correr outra vez sem estragar nada. Só acrescenta: um bucket privado e as regras de acesso; não mexe em tabelas do registo.
--
-- O que faz:
-- * Bucket «relatorios», privado (sem link público), só PDF, até 5 MB por ficheiro. O ficheiro de cada RI fica em
--   <pedido>/<nome>.pdf, por exemplo PED0004_2026/relatorio-intervencao-OB12-ClienteTeste-2026-11-30.pdf.
-- * Regras (RLS) em storage.objects: quem está em colaboradores (chefe, escritório e técnico) lê, grava e substitui os
--   PDF deste bucket; mais ninguém, nem sem sessão. Ninguém apaga a partir da app (não há regra de apagar).
-- * O técnico pode gravar e ler: o relatório não tem custos nem margens. Leva os valores de venda dos materiais que o
--   cliente já vê no papel (Val. Unit. e Valor Total) e nada da folha de obra (custos, margens, débito).
-- * O cliente recebe um link assinado de 7 dias (criado pela app com a sessão de quem prepara o envio); o bucket nunca
--   fica público.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('relatorios', 'relatorios', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "relatorios: ler" on storage.objects;
create policy "relatorios: ler" on storage.objects
  for select to authenticated
  using (bucket_id = 'relatorios' and public.autorizado());

drop policy if exists "relatorios: gravar" on storage.objects;
create policy "relatorios: gravar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'relatorios' and public.autorizado() and name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9._-]+[.]pdf$');

drop policy if exists "relatorios: substituir" on storage.objects;
create policy "relatorios: substituir" on storage.objects
  for update to authenticated
  using (bucket_id = 'relatorios' and public.autorizado())
  with check (bucket_id = 'relatorios' and public.autorizado() and name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9._-]+[.]pdf$');
