-- Entrada das mensagens do WhatsApp no registo (tarefa 4.4). Só RECEBE: o registo nunca envia mensagens a clientes.
-- Corre-se no SQL Editor do projeto Supabase da MDM, depois de migracao.sql, painel.sql, seguimentos.sql e site.sql (usa a
-- tabela pedidos, a tabela segredos, tels_norm(), instante_de() e seg_dono_site()). Pode correr outra vez sem estragar nada:
-- só cria o que falta e troca as funções; não muda nenhuma linha.
--
-- * Quem a chama é a função do Netlify netlify/functions/whatsapp-entrada.mjs, o endereço («webhook») que a WhatsApp
--   Business Cloud API da Meta chama a cada mensagem recebida. A função confere a assinatura da Meta e só depois chama
--   mensagem_whatsapp(), com a chave da variável de ambiente WHATSAPP_ENTRADA_CHAVE. A base de dados guarda só o resumo
--   dela (tabela segredos, linha «whatsapp_entrada»); põe-se (e muda-se) à mão no SQL Editor, com a chave no sítio de
--   <a chave>, e a chave em si nunca se escreve num ficheiro do repositório:
--     insert into public.segredos (nome, hash) values ('whatsapp_entrada', encode(extensions.digest('<a chave>', 'sha256'), 'hex'))
--       on conflict (nome) do update set hash = excluded.hash, atualizado = now();
-- * mensagens_whatsapp: uma linha por mensagem recebida (o id da Meta é a chave: a mesma mensagem nunca entra duas vezes),
--   com o pedido onde ficou. Texto, ou só o tipo e a legenda (imagem, vídeo, documento); nenhum ficheiro é descarregado.
--   RLS ligada; a equipa autorizada (colaboradores) só lê; anon não tem nada; ninguém da API escreve.
-- * mensagem_whatsapp(): sem a chave certa recusa com «sem permissão». A mesma mensagem outra vez devolve o pedido onde
--   ficou, sem mexer em nada («repetida»). Se houver um pedido aberto com o mesmo telefone (tels_norm, um a um, como os duplicados
--   do site; o mais recente), a mensagem junta-se ao histórico dele (marcada com canal «whatsapp»), o contacto do
--   cliente fica registado (dados.contactoCliente: o gatilho seg_gatilho fecha os seguimentos ativos, por isso o pedido
--   já não fica perdido por silêncio, como na entrega 5), a próxima ação interna passa a «Responder no WhatsApp» para hoje
--   (a que lá estava fica escrita no histórico), um pedido sem dono recebe o dos pedidos do site, e fica a marca
--   dados.whatsappNovo {em, n, id} que a caixa de leads mostra até alguém marcar como vista ou registar o contacto
--   (a página escreve whatsappNovo.visto). O estado, a prioridade e o nome do cliente não mudam. Sem pedido aberto
--   («novo»), cria o pedido «Novo» com origem e canal WhatsApp, o nome do perfil, o telefone, a mensagem na descrição e
--   no histórico, o dono dos pedidos do site (seg_dono_site, como pedido_do_site), a prioridade pela triagem de sempre (o
--   tipo vem da ponte: reparação P1, obra P2, o resto P3) e, se houver outro pedido aberto com o mesmo nome, a marca
--   possivelDuplicado {de, por: 'nome'}, como os do site. Nada se junta nem se apaga sozinho. Um evento por mensagem.
--   É a única função deste ficheiro que anon corre, e só com a chave.

create table if not exists public.mensagens_whatsapp (
  id_mensagem text primary key,
  pedido_id text references public.pedidos(id) on delete set null,
  telefone text,
  nome text,
  tipo text not null,
  texto text,
  quando timestamptz not null,
  recebida timestamptz not null default now(),
  pedido_novo boolean not null default false
);
create index if not exists mensagens_whatsapp_pedido_idx on public.mensagens_whatsapp (pedido_id, quando);
alter table public.mensagens_whatsapp enable row level security;
revoke all on table public.mensagens_whatsapp from public, anon, authenticated;
grant select on table public.mensagens_whatsapp to authenticated;
grant select, insert, update, delete on table public.mensagens_whatsapp to service_role;
drop policy if exists "mensagens_whatsapp: ler" on public.mensagens_whatsapp;
create policy "mensagens_whatsapp: ler" on public.mensagens_whatsapp
  for select to authenticated using (public.autorizado());

-- O nome para comparar: minúsculas, sem acentos, espaços simples.
create or replace function public.nome_norm(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(btrim(regexp_replace(lower(translate(coalesce(t, ''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn')), '\s+', ' ', 'g')), '')
$$;
revoke all on function public.nome_norm(text) from public, anon;
grant execute on function public.nome_norm(text) to authenticated;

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
-- Só a ponte do Netlify (anon, com a chave certa) e a chave de serviço; a equipa com sessão não a usa.
revoke all on function public.mensagem_whatsapp(text, text, text, text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.mensagem_whatsapp(text, text, text, text, text, text, timestamptz, text) to anon, service_role;
