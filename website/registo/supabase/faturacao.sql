-- Ligação ao programa de faturação (TOConline), tarefa 2.1 do plano: as duas tabelas da função do servidor
-- functions/faturacao (Supabase Edge Function). Corre-se no SQL Editor do projeto Supabase da MDM depois de
-- migracao.sql e papeis.sql; pode correr outra vez sem estragar nem apagar nada. Aplicá-lo ao projeto real é do dono.
--
-- * faturacao_ligacao: uma só linha (id = 1) com o acesso OAuth2 ao TOConline (access token, refresh token, quando
--   expira). A função renova-o sozinha e grava aqui os tokens novos. O primeiro refresh token não vem daqui: é o
--   segredo TOCONLINE_REFRESH_TOKEN da função (Edge Functions, Secrets).
-- * faturacao_pedidos: a chave de idempotência de cada «Faturar» (e de cada recibo) e o documento que deu, para um
--   pedido repetido devolver o mesmo documento em vez de criar outro. Um «em_curso» que fique preso quer dizer que a
--   criação ficou a meio sem resposta: confirma-se no TOConline e apaga-se a linha à mão, no SQL Editor.
--
-- Ninguém da API lhes chega (nem anon, nem chefe, escritório ou técnico): RLS ligada, sem regras, e sem privilégios
-- para anon e authenticated. Só a chave de serviço (service_role), que só a função tem, lê e escreve.

create table if not exists public.faturacao_ligacao (
  id smallint primary key default 1,
  access_token text,
  refresh_token text,
  expira_em timestamptz,
  atualizado_em timestamptz not null default now(),
  constraint faturacao_ligacao_uma_linha check (id = 1)
);
-- semente: resumo (SHA-256) do refresh token inicial que deu origem aos tokens; se o segredo TOCONLINE_REFRESH_TOKEN
-- mudar (nova autorização no TOConline), a função recomeça por ele.
alter table public.faturacao_ligacao add column if not exists semente text;

create table if not exists public.faturacao_pedidos (
  chave text primary key,
  acao text not null,
  estado text not null default 'em_curso',
  resultado jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint faturacao_pedidos_estado_chk check (estado in ('em_curso', 'feito')),
  constraint faturacao_pedidos_chave_chk check (length(chave) between 1 and 200)
);

alter table public.faturacao_ligacao enable row level security;
alter table public.faturacao_pedidos enable row level security;

revoke all on table public.faturacao_ligacao from public, anon, authenticated;
revoke all on table public.faturacao_pedidos from public, anon, authenticated;
grant select, insert, update, delete on table public.faturacao_ligacao to service_role;
grant select, insert, update, delete on table public.faturacao_pedidos to service_role;
