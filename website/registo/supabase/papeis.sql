-- Papéis no registo (passo 2 do plano do tablet, 2026-11): chefe (na página, «Admin»), escritório e técnico.
-- Corre-se uma vez no SQL Editor do projeto Supabase da MDM, depois de migracao.sql. Pode correr outra vez sem estragar.
--
-- O que muda:
-- * colaboradores ganha a coluna «papel». Quem já lá está fica «escritorio», que é o que tem hoje: nada muda até alguém
--   ser marcado «tecnico».
-- * Um técnico continua a ler e mudar os pedidos e os clientes (precisa deles na rua), mas a base de dados deixa de lhe
--   dar a faturação (SAF-T) e, em config, as chaves de dinheiro: os objetivos de faturação, o motor de orçamentos
--   (orcamento_motor: custos de fornecedor, fatores de desconto e margens), a tabela de preços do orçamento (orcamento),
--   o contador dos números do orçamento e da folha de obra (orcamento_numero) e as tarifas da folha de obra (tarifas).
--   Decisão do dono de 06/12/2026: o técnico não orçamenta nem fatura; pede o orçamento ao escritório a partir do pedido
--   e vê a folha de obra só para ler, sem preços.
-- * Mudar as chaves de config (prazos, seguimentos, agenda, objetivos, preços, contadores…) fica para o Admin (papel
--   «chefe», que a página mostra como «Admin») e o escritório. O técnico já não avança o contador dos números de
--   orçamento nem o da folha de obra.
-- O resto (margens e custos da folha de obra, números do negócio) esconde-se na página.
-- Ainda por fechar na base de dados: a regra «pedidos: colaboradores» (migracao.sql) dá ao técnico o pedido inteiro, e o
-- JSON do pedido (dados) leva o valor, a fatura, as linhas do orçamento com os preços e os custos da folha de obra; daí
-- também as colunas fatura_num e fatura_valor e as vistas sobre pedidos. A página não lhos mostra, mas quem usar a API com
-- a sessão do técnico lê-os. Fechar isto pede tirar o dinheiro de pedidos.dados para uma tabela só do escritório (como
-- orcamento_calculo) ou um caminho próprio para o técnico: é uma mudança de desenho que fica para decisão do dono.

alter table public.colaboradores add column if not exists papel text not null default 'escritorio';
alter table public.colaboradores drop constraint if exists colaboradores_papel_chk;
alter table public.colaboradores add constraint colaboradores_papel_chk check (papel in ('chefe', 'escritorio', 'tecnico'));

-- O papel de quem tem a sessão aberta (null se não estiver em colaboradores).
create or replace function public.papel()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select c.papel from public.colaboradores c
  where lower(c.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;
revoke all on function public.papel() from public, anon;
grant execute on function public.papel() to authenticated;

-- Autorizado e não técnico: Admin (chefe) ou escritório.
create or replace function public.do_escritorio()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.papel() in ('chefe', 'escritorio'), false);
$$;
revoke all on function public.do_escritorio() from public, anon;
grant execute on function public.do_escritorio() to authenticated;

-- Faturação: só o Admin (chefe) e o escritório.
drop policy if exists "faturacao: colaboradores" on public.faturacao;
drop policy if exists "faturacao: escritorio" on public.faturacao;
create policy "faturacao: escritorio" on public.faturacao
  for all to authenticated
  using (public.do_escritorio()) with check (public.do_escritorio());

-- Config: todos leem, menos as chaves de dinheiro para o técnico; só o Admin (chefe) e o escritório escrevem.
-- Correr outra vez repõe estas regras (as antigas, com a exceção do contador para o técnico, saem).
drop policy if exists "config: colaboradores" on public.config;
drop policy if exists "config: ler" on public.config;
drop policy if exists "config: escrever" on public.config;
drop policy if exists "config: mudar" on public.config;
drop policy if exists "config: apagar" on public.config;
create policy "config: ler" on public.config
  for select to authenticated
  using (public.autorizado() and (public.do_escritorio()
    or chave not in ('objetivos', 'orcamento_motor', 'orcamento', 'orcamento_numero', 'tarifas')));
create policy "config: escrever" on public.config
  for insert to authenticated with check (public.do_escritorio());
create policy "config: mudar" on public.config
  for update to authenticated
  using (public.do_escritorio()) with check (public.do_escritorio());
create policy "config: apagar" on public.config
  for delete to authenticated using (public.do_escritorio());
