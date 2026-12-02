-- O mínimo do Supabase que os SQL do registo (website/registo/supabase/*.sql) esperam encontrar, para a base de dados
-- local dos testes de browser. Só para testes: nunca se corre no projeto Supabase verdadeiro, e os SQL de produção não
-- mudam por causa dos testes.
--
-- O que imita:
-- * os papéis «anon» e «authenticated» (sem login: o stub entra como postgres e faz SET LOCAL ROLE em cada pedido, como
--   o PostgREST) e os privilégios que o Supabase dá por omissão no esquema public a esses papéis;
-- * auth.jwt(), auth.uid() e auth.role(), lidos da definição «request.jwt.claims» que o stub põe em cada pedido (a mesma
--   que o PostgREST usa);
-- * o esquema «extensions» com o pgcrypto (digest), como no Supabase;
-- * auth.users, com palavras-passe de teste em claro, só para o stub responder a «entrar» (o Supabase guarda-as cifradas
--   e noutro sítio; aqui não há nenhuma palavra-passe verdadeira);
-- * a publicação supabase_realtime (vazia: o tempo real não corre nos testes, só tem de existir para os ALTER PUBLICATION).
-- O pg_cron não se imita: seguimentos.sql já salta a tarefa diária quando a extensão não existe.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- O pgcrypto no esquema «extensions», onde o Supabase o põe (site.sql usa extensions.digest).
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'role', current_user);
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;

-- Contas de teste para o stub (nenhum papel da API lhes chega).
create table if not exists auth.users (
  id uuid primary key,
  email text not null unique,
  senha text not null
);
revoke all on auth.users from anon, authenticated, public;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- O Storage: só as duas tabelas que as regras de relatorios.sql usam (no Supabase têm mais colunas). A RLS vem ligada;
-- os ficheiros em si guarda-os o stub numa pasta temporária.
create schema if not exists storage;
grant usage on schema storage to anon, authenticated, service_role;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated, service_role;
