-- Relatórios de intervenção em PDF (tarefa 2.5 do plano): o sítio privado onde o registo guarda o PDF de cada RI.
-- Corre-se uma vez no SQL Editor do projeto Supabase da MDM, depois de migracao.sql e papeis.sql (usa public.autorizado()
-- e public.do_escritorio()). Pode correr outra vez sem estragar nada. Só acrescenta: um bucket privado e as regras de
-- acesso; não mexe em tabelas do registo.
--
-- O que faz:
-- * Bucket «relatorios», privado (sem link público), só PDF, até 5 MB por ficheiro. O ficheiro de cada RI fica em
--   <pedido>/<nome>.pdf, por exemplo PED0004_2026/relatorio-intervencao-OB12-ClienteTeste-2026-11-30.pdf.
-- * Regras (RLS) em storage.objects: quem está em colaboradores (Admin, isto é o papel «chefe», escritório e técnico)
--   grava PDF novos deste bucket; mais ninguém, nem sem sessão. Ninguém substitui nem apaga a partir da app: cada PDF
--   fica como foi gravado (cada «Guardar PDF» vai para um caminho novo).
-- * Ler: o Admin e o escritório leem todos. O PDF que o Admin ou o escritório gravam leva os valores de venda dos
--   materiais (Val. Unit. e Valor Total); decisão do dono de 06/12/2026: o técnico não vê nenhum valor em euros. Por isso
--   o técnico só lê os PDF que ele próprio gravou (owner = a sua sessão), que a página faz sem esses valores.
-- * O cliente recebe um link assinado de 7 dias (criado pela app com a sessão de quem prepara o envio); o bucket nunca
--   fica público.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('relatorios', 'relatorios', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "relatorios: ler" on storage.objects;
create policy "relatorios: ler" on storage.objects
  for select to authenticated
  using (bucket_id = 'relatorios' and public.autorizado() and (public.do_escritorio() or owner = auth.uid()));

drop policy if exists "relatorios: gravar" on storage.objects;
create policy "relatorios: gravar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'relatorios' and public.autorizado() and name ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9._-]+[.]pdf$');

-- A regra de substituir de uma versão anterior deste ficheiro sai (cada PDF fica como foi gravado).
drop policy if exists "relatorios: substituir" on storage.objects;
