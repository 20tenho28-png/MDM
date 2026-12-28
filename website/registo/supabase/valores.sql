-- Nenhum valor em euros nem dado de faturação para o técnico, também na base de dados (tarefa 1.5 do plano, 28/12/2026).
-- Corre-se no SQL Editor do projeto Supabase da MDM, DEPOIS de todos os outros ficheiros desta pasta. Pode correr outra vez
-- sem estragar. Não muda, não move nem apaga dados dos pedidos: só regras, funções, vistas e duas tabelas de sinal.
--
-- Quando corre: só depois de a página nova estar publicada e aberta uma vez, com rede, em cada aparelho dos técnicos. Uma
-- página antiga, com a sessão de um técnico, deixa de conseguir ler os pedidos. Convém o mesmo nos do escritório: uma página antiga
-- não sabe passar à frente de um número que já foi de um pedido apagado, e não regista um pedido novo logo a seguir.
-- Se algum destes voltar a correr, este ficheiro tem de correr a seguir, porque eles repõem as regras antigas (o técnico
-- volta a ler os valores, ou deixa de ver a agenda): migracao.sql, papeis.sql, apagar.sql, seguimentos.sql, agenda.sql e
-- whatsapp.sql. Voltar atrás: o bloco do fim.
--
-- O que muda:
-- * Pedidos: a tabela fica como está, com os documentos completos. O Admin e o escritório leem e gravam como antes. O técnico
--   deixa de a ler e de lhe escrever: lê a vista v_pedidos, que devolve o mesmo documento sem os valores (sem_valores), e
--   grava por guardar_pedido, que para ele parte do documento guardado e repõe tudo o que lhe foi escondido (repoe_valores).
--   Uma gravação do técnico não apaga, não muda e não escreve nenhum valor.
-- * O que sai do documento do técnico: os campos de val_campos(), a qualquer profundidade; da folha de obra só ficam o
--   cabeçalho, os textos e as linhas com referência, designação e quantidade; do orçamento só ficam o número, a revisão, as
--   datas e as opções com a letra, o título e a marca (para dizer qual o cliente aceitou); os preços dos materiais do
--   relatório ficam em branco; a próxima ação e o histórico passam pelas regras que a página já usava (val_acao, val_hist), e uma
--   ação da cobrança vai sem data (menos os dias do lembrete, dava a data da fatura).
-- * Os textos que uma pessoa escreve para o técnico ler (descrição, notas do pedido e da ficha, notas da marcação, o texto do
--   relatório, as colunas da equipa) passam como estão: se alguém lá escrever um valor, o técnico lê-o, como até aqui.
-- * Fichas de cliente: o mesmo, com v_clientes e guardar_cliente (o que se esconde é o valor do contrato).
-- * Seguimentos: o técnico só lê as sequências A e B, e nenhum rascunho com «€». O orçamento enviado (C) e a cobrança (D) são
--   do escritório.
-- * eventos e mensagens_whatsapp: só o Admin e o escritório (a página do técnico nunca os leu).
-- * tecnicos: só o Admin e o escritório escrevem. O técnico lê a equipa por v_tecnicos, sem o código do calendário dos outros.
-- * O autor das linhas que o técnico junta ao histórico é o da sessão dele, seja o que for que lá venha escrito.
-- * config: nenhuma chave que tenha lá dentro um campo de dinheiro com valor.
-- * Tempo real: o técnico ouve pedidos_sinal e clientes_sinal, que só dizem que linha mudou e em que versão.
-- * As vistas da agenda e dos seguimentos passam a ler os pedidos por v_pedidos_leve, para o técnico continuar a tê-las. As
--   vistas do Painel ficam como estão: sem a tabela, o técnico recebe-as vazias.
--
-- O conselheiro do Supabase avisa que v_pedidos, v_clientes, v_pedidos_leve e v_tecnicos são vistas «security definer». É de propósito:
-- são o caminho do técnico para tabelas que ele não lê. Cada uma confirma quem lê e limpa o documento antes de o devolver, e
-- só se filtra e ordena pelo que ela devolve (security_barrier).

do $$
begin
  if to_regprocedure('public.do_escritorio()') is null then raise exception 'Corra primeiro supabase/papeis.sql.'; end if;
  if to_regprocedure('public.seg_proximo(text)') is null then raise exception 'Corra primeiro supabase/seguimentos.sql.'; end if;
  if to_regclass('public.marcacoes') is null then raise exception 'Corra primeiro supabase/agenda.sql.'; end if;
end $$;

-- ---------- O que é dinheiro ----------
-- As funções que correm em cada pedido lido vão em plpgsql: as consultas delas preparam-se só na primeira chamada.

-- Os campos que nunca chegam ao técnico, a qualquer profundidade do documento. Um campo novo com dinheiro junta-se aqui.
-- «vun» e «vtot» (o valor unitário e o total dos materiais do relatório) ficam em branco em vez de sair: a linha do papel
-- continua inteira e não se percebe se tinha preço. «fechosAnteriores» sai inteiro: são as folhas, as faturas e os pagamentos dos
-- trabalhos que já estavam fechados quando o pedido reabriu.
create or replace function public.val_campos()
returns text[] language sql immutable set search_path = public as $$
  select array['valor', 'valorFatura', 'faturaIva', 'faturaTotal', 'fatura', 'dataFatura', 'dataPagamento', 'adiantamento', 'probabilidade', 'cobrancaEscalada',
    'prioridadeAntesCobranca', 'garantiaSemCobranca', 'custo', 'custos', 'custoUnit', 'venda', 'vendas', 'preco', 'precos', 'margem', 'margens',
    'lucro', 'totalCustos', 'totalDebito', 'vun', 'vtot', 'fechosAnteriores'];
$$;

-- O documento tem algum desses campos, a qualquer profundidade, com alguma coisa lá dentro (nem nulo nem em branco)? Procura-se no
-- texto do documento, que é muito mais rápido do que percorrê-lo; as aspas de dentro de um texto vêm com uma barra atrás, por isso
-- um texto que fale em «valor» não conta. As assinaturas dos relatórios são imagens grandes: ficam de fora da procura.
create or replace function public.val_procura()
returns text language sql immutable set search_path = public as $$
  select '"(' || array_to_string(public.val_campos(), '|') || ')": (?!null|"")';
$$;
create or replace function public.val_tem(j jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(j) = 'object' then
    return (j - array['assTec', 'assCli', 'ris'])::text ~ public.val_procura() or (j ? 'ris' and public.val_tem(j -> 'ris'));
  elsif jsonb_typeof(j) = 'array' then
    return exists (select 1 from jsonb_array_elements(j) e(v) where (case when jsonb_typeof(e.v) = 'object' then e.v - array['assTec', 'assCli'] else e.v end)::text ~ public.val_procura());
  end if;
  return false;
end $$;

-- O mesmo documento sem esses campos, em todos os níveis.
create or replace function public.val_tira(j jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb;
begin
  if jsonb_typeof(j) = 'object' then
    select coalesce(jsonb_object_agg(x.key, case when x.key in ('vun', 'vtot') then '""'::jsonb
                                                 when jsonb_typeof(x.value) in ('object', 'array') then public.val_tira(x.value) else x.value end), '{}'::jsonb)
      into r from jsonb_each(j) x where x.key in ('vun', 'vtot') or x.key <> all(public.val_campos());
    return r;
  elsif jsonb_typeof(j) = 'array' then
    select coalesce(jsonb_agg(case when jsonb_typeof(x.v) in ('object', 'array') then public.val_tira(x.v) else x.v end order by x.n), '[]'::jsonb)
      into r from jsonb_array_elements(j) with ordinality x(v, n);
    return r;
  end if;
  return j;
end $$;

-- ---------- Os textos: as mesmas regras da página (index.html: semValores, COBRANCA_TXT, histTexto, histVisivel, acaoTxt) ----------
-- Quem muda um lado muda o outro: a suite registo-valores compara os dois com os mesmos textos. Os espaços vão escritos um a
-- um porque o «\s» do JavaScript apanha o espaço que não parte (o que vem antes de «€») e o do Postgres não.

create or replace function public.val_texto(t text)
returns text language plpgsql immutable set search_path = public as $$
declare e constant text := '\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
begin
  if t is null then return null; end if;
  if strpos(t, '€') > 0 then
    t := regexp_replace(t, '[' || e || ']*\([^()]*€[^()]*\)', '', 'g');
    t := regexp_replace(t, ',?[' || e || ']*(?:no valor de[' || e || ']+)?-?[0-9][0-9.' || e || ']*(?:,[0-9]+)?[' || e || ']*k?€'
      || '(?:[' || e || ']*(?:\+[' || e || ']*IVA|[sc]/[' || e || ']*IVA|com IVA|sem IVA))?', '', 'g');
  end if;
  if strpos(t, '·') > 0 then t := regexp_replace(t, '[' || e || ']+·[' || e || ']*$', ''); end if;
  return t;
end $$;

-- As notas e as ações da cobrança, que o motor de seguimentos escreve no próprio pedido. A última parte é a nota que a página
-- do técnico escreve quando ele muda só a data de uma ação da cobrança (guardar_pedido troca-a pela ação verdadeira).
create or replace function public.val_cobranca(t text)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  return coalesce(t ~ 'Cobrança em atraso|Aguardar o pagamento|(^|[^A-Za-z0-9_])Pagamento( [0-9]+/[0-9]+|: fatura emitida)|^Próxima ação: Com o escritório \(', false);
end $$;

-- A próxima ação: a cobrança e «Emitir a fatura e registar o número» são só do escritório, e ao técnico dizem «Com o escritório».
create or replace function public.val_acao(t text)
returns text language plpgsql immutable set search_path = public as $$
begin
  return case when public.val_cobranca(t) or t ~ '^Emitir a fatura' then 'Com o escritório' else public.val_texto(t) end;
end $$;

-- O texto de uma linha do histórico, sem «(Pago)» nem valores.
create or replace function public.val_nota(t text)
returns text language plpgsql immutable set search_path = public as $$
begin
  if strpos(t, '(Pago)') > 0 then t := regexp_replace(t, '[\t\n\u000b\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*\(Pago\)', '', 'g'); end if;
  return public.val_texto(t);
end $$;

-- O histórico: sem as linhas da cobrança e com os textos limpos. Só se mexe nas linhas que têm alguma coisa para limpar; sem
-- nenhuma (o normal), devolve-se como está.
create or replace function public.val_hist(h jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; v_txt text := h::text;
begin
  if jsonb_typeof(h) is distinct from 'array' then return h; end if;
  if v_txt ~ public.val_procura() then h := public.val_tira(h);
  elsif v_txt !~ '€|\(Pago\)|·|Cobrança em|Aguardar o|Pagamento|Com o escritório \(' then return h; end if;
  select coalesce(jsonb_agg(case when x.t ~ '€|\(Pago\)|·' then case when jsonb_typeof(x.v) = 'object' then x.v || jsonb_build_object('texto', public.val_nota(x.t)) else to_jsonb(public.val_nota(x.t)) end
                                 else x.v end order by x.n), '[]'::jsonb)
    into r from (select e.v, e.n, case jsonb_typeof(e.v) when 'object' then e.v ->> 'texto' when 'string' then e.v #>> '{}' end as t from jsonb_array_elements(h) with ordinality e(v, n)) x
    where x.t is null or not (x.t ~ 'Cobrança em|Aguardar o|Pagamento|Com o escritório' and public.val_cobranca(x.t));
  return r;
end $$;

-- ---------- O documento do técnico ----------

-- A folha de obra só para ler: o cabeçalho, os textos e as linhas com referência, designação e quantidade. «Faturada» lê-se
-- «Concluída», como na página.
create or replace function public.val_folha(f jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(f) = 'object' then
    coalesce((select jsonb_object_agg(x.key, case when x.key in ('trabalhos', 'observacoes') and jsonb_typeof(x.value) = 'string' then to_jsonb(public.val_texto(x.value #>> '{}'))
                                                  when x.key = 'estado' and x.value = '"faturada"'::jsonb then '"concluida"'::jsonb else x.value end)
       from jsonb_each(f) x where jsonb_typeof(x.value) not in ('object', 'array') and x.key in ('num', 'numProv', 'provPor', 'emissao', 'cliente', 'morada', 'refInterna', 'pedidoPor', 'local',
         'instalacao', 'pat', 'orcamento', 'estado', 'dataExecucao', 'trabalhos', 'observacoes', 'executante', 'tipo', 'tipoOutro', 'taxaDeslocacao', 'marcacao', 'guardadaEm', 'doRI')), '{}'::jsonb)
    || jsonb_build_object('linhas', coalesce((select jsonb_agg(jsonb_build_object('g', l.v -> 'g', 'ref', l.v -> 'ref', 'desc', to_jsonb(public.val_texto(l.v ->> 'desc')), 'qtd', l.v -> 'qtd') order by l.n)
       from jsonb_array_elements(case when jsonb_typeof(f -> 'linhas') = 'array' then f -> 'linhas' else '[]'::jsonb end) with ordinality l(v, n) where jsonb_typeof(l.v) = 'object'), '[]'::jsonb))
  end;
end $$;

-- As opções de um orçamento (ou do PDF de uma revisão): a letra, o título e a marca, sem linhas nem valores.
create or replace function public.val_opcoes(c jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return jsonb_build_object('recomendada', c -> 'recomendada', 'comuns', '[]'::jsonb, 'cliente', '{}'::jsonb, 'opcoes', coalesce((
    select jsonb_agg(jsonb_build_object('k', o.v -> 'k', 'titulo', to_jsonb(public.val_texto(o.v ->> 'titulo')), 'marca', o.v -> 'marca', 'linhas', '[]'::jsonb) order by o.n)
    from jsonb_array_elements(case when jsonb_typeof(c -> 'opcoes') = 'array' then c -> 'opcoes' else '[]'::jsonb end) with ordinality o(v, n) where jsonb_typeof(o.v) = 'object'), '[]'::jsonb));
end $$;

create or replace function public.val_orcamento(o jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(o) = 'object' then
    coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(o) x
      where x.key in ('v', 'num', 'rev', 'revBase', 'data', 'emitidoEm', 'enviadoRev', 'enviadoEm', 'tipoPedido') and jsonb_typeof(x.value) not in ('object', 'array')), '{}'::jsonb)
    || public.val_opcoes(o)
    || jsonb_build_object(
      'aceite', case when jsonb_typeof(o -> 'aceite') = 'object' then (select jsonb_object_agg(x.key, case when x.key = 'titulo' then to_jsonb(public.val_texto(x.value #>> '{}')) else x.value end)
        from jsonb_each(o -> 'aceite') x where x.key in ('rev', 'k', 'titulo', 'marca', 'unico')) end,
      'ultimoPdf', case when jsonb_typeof(o -> 'ultimoPdf') = 'object' then jsonb_build_object('rev', o #> '{ultimoPdf,rev}', 'data', o #> '{ultimoPdf,data}',
        'emitidoEm', o #> '{ultimoPdf,emitidoEm}', 'conteudo', public.val_opcoes(o #> '{ultimoPdf,conteudo}')) end,
      'anteriores', coalesce((select jsonb_agg(jsonb_build_object('rev', a.v -> 'rev', 'data', a.v -> 'data', 'emitidoEm', a.v -> 'emitidoEm', 'conteudo', public.val_opcoes(a.v -> 'conteudo')) order by a.n)
        from jsonb_array_elements(case when jsonb_typeof(o -> 'anteriores') = 'array' then o -> 'anteriores' else '[]'::jsonb end) with ordinality a(v, n) where jsonb_typeof(a.v) = 'object'), '[]'::jsonb))
  end;
end $$;

-- O que sobra do pedido depois de tirar os campos de dinheiro e as partes com regra própria. Um pedido resolvido fechou-se com o
-- pagamento: o motivo («Pago») e a data do fecho também saem, como na página, e continuam escondidos se o escritório o reabrir. A
-- data de uma ação da cobrança também: menos os 30 dias do lembrete, dava a data da fatura.
create or replace function public.val_resto(d jsonb, fora text[])
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := d - (public.val_campos() || fora || array['folha', 'orcamento', 'historico', 'proximaAcao']
  || case when d ->> 'estado' = 'resolvido' or coalesce(d ->> 'dataPagamento', '') <> '' then array['motivo', 'dataFecho'] else '{}'::text[] end);
begin
  if d ? 'dataProximaAcao' and public.val_cobranca(d ->> 'proximaAcao') then r := r || '{"dataProximaAcao": null}'::jsonb; end if;
  return case when public.val_tem(r) then public.val_tira(r) else r end;
end $$;

-- O pedido como o técnico o recebe (vista v_pedidos).
create or replace function public.sem_valores(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := '{}';
begin
  if d is null then return null; end if;
  if jsonb_typeof(d) <> 'object' then return r; end if;
  d := d || '{}'::jsonb; -- descomprime-o uma vez, e não em cada linha daqui para baixo
  if d ? 'historico' then r := r || jsonb_build_object('historico', public.val_hist(d -> 'historico')); end if;
  if d ? 'proximaAcao' then r := r || jsonb_build_object('proximaAcao', to_jsonb(public.val_acao(d ->> 'proximaAcao'))); end if;
  if jsonb_typeof(d -> 'folha') = 'object' then r := r || jsonb_build_object('folha', public.val_folha(d -> 'folha')); end if;
  if jsonb_typeof(d -> 'orcamento') = 'object' then r := r || jsonb_build_object('orcamento', public.val_orcamento(d -> 'orcamento')); end if;
  return public.val_resto(d, '{}') || r; -- o grande (os relatórios, com as assinaturas) copia-se uma só vez
end $$;

-- A ficha do cliente como o técnico a recebe (vista v_clientes).
create or replace function public.sem_valores_cliente(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb;
begin
  if d is null then return null; end if;
  if jsonb_typeof(d) <> 'object' then return '{}'::jsonb; end if;
  r := public.val_tira(d - 'historico');
  if d ? 'historico' then r := r || jsonb_build_object('historico', public.val_hist(d -> 'historico')); end if;
  return r;
end $$;

-- Só o que a agenda e os seguimentos precisam do pedido (vista v_pedidos_leve): sem relatórios, folha, orçamento nem histórico. Do
-- relatório e da folha fica a marca de que existem, porque seg_aceite conta com ela.
create or replace function public.val_leve(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  return case when jsonb_typeof(d) = 'object' then public.val_resto(d, array['ris', 'ri'])
    || jsonb_build_object('proximaAcao', to_jsonb(public.val_acao(d ->> 'proximaAcao')))
    || case when jsonb_typeof(d -> 'ris') = 'array' and jsonb_array_length(d -> 'ris') > 0 or jsonb_typeof(d -> 'ri') = 'object' then '{"ris": [{}]}'::jsonb else '{}'::jsonb end
    || case when jsonb_typeof(d -> 'folha') = 'object' or case when jsonb_typeof(d -> 'fechosAnteriores') = 'array' then jsonb_array_length(d -> 'fechosAnteriores') > 0 else false end
         then '{"folha": {}}'::jsonb else '{}'::jsonb end end;
end $$;

-- ---------- Repor o que foi escondido, antes de gravar ----------
-- g: o documento guardado; p: o que o técnico enviou, que partiu do documento limpo (ou do completo, numa fila antiga do
-- aparelho). Um campo de dinheiro vem sempre de g; o que p traz nesse campo não conta, tenha ou não lá alguma coisa.

create or replace function public.val_repoe(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; c constant text[] := public.val_campos();
begin
  if jsonb_typeof(p) = 'object' then
    g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
    select coalesce(jsonb_object_agg(x.key, case when x.key = any(c) then coalesce(g -> x.key, x.value)
                                                 when jsonb_typeof(x.value) in ('object', 'array') then public.val_repoe(g -> x.key, x.value) else x.value end), '{}'::jsonb)
      into r from jsonb_each(p) x where x.key <> all(c) or g ? x.key or x.value in ('null'::jsonb, '""'::jsonb);
    -- O que p não traz: os campos de dinheiro, e o que tinha algum lá dentro.
    select r || coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb) into r
      from jsonb_each(g) x where not (p ? x.key) and (x.key = any(c) or (jsonb_typeof(x.value) in ('object', 'array') and public.val_tem(x.value)));
    return r;
  elsif jsonb_typeof(p) = 'array' then
    g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
    -- Os elementos com id emparelham-se pelo id; os outros, pela posição.
    select coalesce(jsonb_agg(public.val_repoe(case when x.v ? 'id' then (select y.v from jsonb_array_elements(g) y(v) where y.v -> 'id' = x.v -> 'id' limit 1)
                                                    else g -> (x.n - 1)::int end, x.v) order by x.n), '[]'::jsonb)
      into r from jsonb_array_elements(p) with ordinality x(v, n);
    select r || coalesce(jsonb_agg(y.v order by y.n), '[]'::jsonb) into r from jsonb_array_elements(g) with ordinality y(v, n)
      where public.val_tem(y.v) and case when y.v ? 'id' then not exists (select 1 from jsonb_array_elements(p) x(v) where x.v -> 'id' = y.v -> 'id') else y.n > jsonb_array_length(p) end;
    return r;
  end if;
  return p;
end $$;

-- As linhas de materiais de um relatório. O preço é do material: fica na linha dele e, se o técnico o passou para outra linha, vai
-- atrás da designação. Só uma linha que mudou de nome sem se mexer, e cujo material não aparece em mais lado nenhum, fica com o preço
-- que tinha, como a página sempre fez. Se a linha já não existe ou ficou em branco, volta a linha guardada inteira (para uma linha em
-- branco, ou para o fim): um preço nunca passa para outro material nem fica sozinho numa linha vazia.
create or replace function public.val_repoe_materiais(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  r jsonb; m jsonb; i int; j int; alvo int; ocupadas int[] := '{}'; postas int[] := '{}'; n int := jsonb_array_length(p);
  nomes text[]; vazias boolean[]; d1 text; tem boolean;
begin
  -- Sem os preços que vieram do técnico.
  select coalesce(jsonb_agg(public.val_repoe(null, x.v) order by x.n), '[]'::jsonb), array_agg(lower(btrim(coalesce(x.v ->> 'desc', ''))) order by x.n),
      array_agg(btrim(concat(x.v ->> 'desc', x.v ->> 'qtd')) = '' order by x.n)
    into r, nomes, vazias from jsonb_array_elements(p) with ordinality x(v, n);
  if jsonb_typeof(g) is distinct from 'array' then return r; end if;
  -- 1: as linhas que ficaram no sítio. 2: as que mudaram de linha. 3: os preços que sobram.
  for passo in 1..3 loop
    for i in 0 .. jsonb_array_length(g) - 1 loop
      m := g -> i; alvo := null;
      continue when jsonb_typeof(m) <> 'object' or i = any(postas);
      tem := public.val_tem(m); d1 := lower(btrim(coalesce(m ->> 'desc', '')));
      if passo = 1 then
        if i < n and nomes[i + 1] = d1 then alvo := i; end if;
      elsif passo = 2 then
        select k.k - 1 into alvo from generate_series(1, n) k(k) where d1 <> '' and nomes[k.k] = d1 and not (k.k - 1 = any(ocupadas)) order by k.k limit 1;
      elsif tem then
        if i < n and not (i = any(ocupadas)) and not vazias[i + 1] then alvo := i;
        else
          select k.k - 1 into j from generate_series(1, n) k(k) where vazias[k.k] and not (k.k - 1 = any(ocupadas)) order by k.k limit 1;
          if j is null then r := r || jsonb_build_array(m); else r := jsonb_set(r, array[j::text], m); ocupadas := ocupadas || j; end if;
        end if;
      end if;
      continue when alvo is null;
      if tem or alvo = i then
        r := jsonb_set(r, array[alvo::text], (r -> alvo) || coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(m) x where x.key = any(public.val_campos())), '{}'::jsonb));
      end if;
      ocupadas := ocupadas || alvo; postas := postas || i;
    end loop;
  end loop;
  return r;
end $$;

-- Um relatório: os materiais pela regra de cima; as versões assinadas que ficaram guardadas («Desbloquear») levam os preços que
-- tinham, e uma versão guardada agora pelo técnico leva os do relatório de onde saiu.
create or replace function public.val_repoe_ri(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb; ga jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then return p; end if;
  g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
  r := public.val_repoe(g - array['materiais', 'assinados'], p - array['materiais', 'assinados']);
  if jsonb_typeof(p -> 'materiais') = 'array' then r := r || jsonb_build_object('materiais', public.val_repoe_materiais(g -> 'materiais', p -> 'materiais'));
  elsif public.val_tem(g -> 'materiais') then r := r || jsonb_build_object('materiais', g -> 'materiais'); elsif p ? 'materiais' then r := r || jsonb_build_object('materiais', p -> 'materiais'); end if;
  ga := case when jsonb_typeof(g -> 'assinados') = 'array' then g -> 'assinados' else '[]'::jsonb end;
  if jsonb_typeof(p -> 'assinados') = 'array' or public.val_tem(ga) then
    r := r || jsonb_build_object('assinados', (
      select coalesce(jsonb_agg(case when jsonb_typeof(x.v) = 'object' then public.val_repoe((ga -> (x.n - 1)::int) - 'ri', x.v - 'ri')
                 || case when x.v ? 'ri' then jsonb_build_object('ri', public.val_repoe_ri(case when x.n <= jsonb_array_length(ga) then ga -> (x.n - 1)::int -> 'ri' else g end, x.v -> 'ri')) else '{}'::jsonb end
               else x.v end order by x.n), '[]'::jsonb)
        from jsonb_array_elements(case when jsonb_typeof(p -> 'assinados') = 'array' then p -> 'assinados' else '[]'::jsonb end) with ordinality x(v, n))
      || coalesce((select jsonb_agg(y.v order by y.n) from jsonb_array_elements(ga) with ordinality y(v, n)
           where public.val_tem(y.v) and y.n > case when jsonb_typeof(p -> 'assinados') = 'array' then jsonb_array_length(p -> 'assinados') else 0 end), '[]'::jsonb));
  end if;
  return r;
end $$;

-- Os relatórios do pedido, pelo id (os de antes, sem id, têm o da posição, como na página: riL0, riL1...).
create or replace function public.val_repoe_ris(g jsonb, p jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with gl as (select y.v, coalesce(y.v ->> 'id', 'riL' || (y.n - 1)) as id, y.n from jsonb_array_elements(case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end) with ordinality y(v, n)),
       pl as (select x.v, coalesce(x.v ->> 'id', 'riL' || (x.n - 1)) as id, x.n from jsonb_array_elements(p) with ordinality x(v, n))
  select coalesce((select jsonb_agg(public.val_repoe_ri((select gl.v from gl where gl.id = pl.id order by gl.n limit 1), pl.v) order by pl.n) from pl), '[]'::jsonb)
      || coalesce((select jsonb_agg(gl.v order by gl.n) from gl where public.val_tem(gl.v) and not exists (select 1 from pl where pl.id = gl.id)), '[]'::jsonb);
$$;

-- O histórico: fica o guardado, pela ordem em que está, com o que o técnico não vê; as linhas novas dele entram no fim. Uma linha é
-- a mesma quando tem a mesma hora e o mesmo texto limpo: assim o que ele envia nunca serve para adivinhar o texto escondido.
-- acao: a próxima ação guardada, para a nota de quem mudou só a data levar a ação verdadeira.
create or replace function public.val_repoe_hist(g jsonb, p jsonb, acao text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_novas jsonb := '[]'; x jsonb; t text; v_ver text := public.val_acao(acao); n int;
begin
  g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
  if jsonb_typeof(p) is distinct from 'array' then return g; end if;
  for x in select e.v from jsonb_array_elements(p) with ordinality e(v, n) where jsonb_typeof(e.v) = 'object' order by e.n loop
    t := x ->> 'texto';
    if acao is not null and v_ver is distinct from acao and starts_with(t, 'Próxima ação: ' || btrim(v_ver) || ' (') then
      t := 'Próxima ação: ' || acao || substr(t, length('Próxima ação: ' || btrim(v_ver)) + 1);
      x := x || jsonb_build_object('texto', t);
    end if;
    continue when exists (select 1 from jsonb_array_elements(g || v_novas) y(v) where jsonb_typeof(y.v) = 'object' and y.v ->> 'em' is not distinct from x ->> 'em'
      and case when public.val_cobranca(t) then public.val_cobranca(y.v ->> 'texto') else not public.val_cobranca(y.v ->> 'texto') and public.val_nota(y.v ->> 'texto') is not distinct from public.val_nota(t) end);
    -- A nota da página para uma ação da cobrança que já não é a de agora: a verdadeira entrou na gravação de então.
    continue when starts_with(t, 'Próxima ação: Com o escritório (');
    v_novas := v_novas || jsonb_build_array(x);
  end loop;
  if jsonb_array_length(v_novas) = 0 then return g; end if;
  n := jsonb_array_length(g);
  return coalesce((select jsonb_agg(y.v order by y.n) from jsonb_array_elements(g) with ordinality y(v, n) where y.n > jsonb_array_length(g) - 60), '[]'::jsonb) || v_novas;
end $$;

-- Quem escreveu as linhas novas do histórico (as que não estavam no guardado): a pessoa da sessão, diga o que disser quem as enviou.
create or replace function public.val_autor(g jsonb, h jsonb, quem text)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(h) is distinct from 'array' or quem is null then return h; end if;
  g := case when jsonb_typeof(g) = 'array' then g else '[]'::jsonb end;
  return coalesce((select jsonb_agg(case when jsonb_typeof(x.v) = 'object' and x.v ->> 'por' is distinct from quem and not exists (select 1 from jsonb_array_elements(g) y(v) where y.v = x.v)
                                         then x.v || jsonb_build_object('por', quem) else x.v end order by x.n) from jsonb_array_elements(h) with ordinality x(v, n)), '[]'::jsonb);
end $$;

-- O valor de uma opção do orçamento, em cêntimos e sem IVA: as contas da página (orcLinha e orcTotais).
create or replace function public.val_opcao_base(c jsonb, op jsonb)
returns numeric language sql immutable set search_path = public as $$
  select coalesce(sum(sign(z.q * z.c) * floor((abs(z.q * z.c) + 500) / 1000)), 0) from (
    select round(public.numero_de(l.v ->> 'preco') * 100) as c, round(public.numero_de(l.v ->> 'qtd') * 1000) as q
    from jsonb_array_elements(coalesce(case when jsonb_typeof(op -> 'linhas') = 'array' then op -> 'linhas' end, '[]'::jsonb)
      || coalesce(case when jsonb_typeof(c -> 'comuns') = 'array' then c -> 'comuns' end, '[]'::jsonb)) l(v)) z
  where z.c is not null and z.q is not null;
$$;

-- «Aceitou» com a opção escolhida pelo técnico, que não lhe vê o valor: o aceite e o valor do pedido saem daqui, do PDF guardado,
-- com o mesmo resultado que a página dá ao escritório (orcAceiteDe). Só conta a revisão e a letra que ele enviou. Devolve o que
-- muda no pedido, ou {} se não há aceite novo ou se essa opção não existe.
create or replace function public.val_aceite(o jsonb, po jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare c jsonb; op jsonb; v_rev text := po #>> '{aceite,rev}'; v_k text := po #>> '{aceite,k}'; b numeric; ti text; ma text;
begin
  if jsonb_typeof(o) is distinct from 'object' or jsonb_typeof(po -> 'aceite') is distinct from 'object' or v_rev is null or v_k is null
     or (v_rev is not distinct from o #>> '{aceite,rev}' and v_k is not distinct from o #>> '{aceite,k}') then return '{}'::jsonb; end if;
  if o #>> '{ultimoPdf,rev}' = v_rev then c := o #> '{ultimoPdf,conteudo}';
  else select a.v -> 'conteudo' into c from jsonb_array_elements(case when jsonb_typeof(o -> 'anteriores') = 'array' then o -> 'anteriores' else '[]'::jsonb end) a(v) where a.v ->> 'rev' = v_rev limit 1; end if;
  select x.v into op from jsonb_array_elements(case when jsonb_typeof(c -> 'opcoes') = 'array' then c -> 'opcoes' else '[]'::jsonb end) x(v) where x.v ->> 'k' = v_k limit 1;
  if op is null then return '{}'::jsonb; end if;
  b := public.val_opcao_base(c, op); ti := coalesce(op ->> 'titulo', ''); ma := coalesce(op ->> 'marca', '');
  return jsonb_build_object('valor', trim_scale(b / 100), 'orcamento', o
    || jsonb_build_object('v', coalesce(public.numero_de(o ->> 'v'), 0) + 1, 'aceite', jsonb_build_object('rev', po #> '{aceite,rev}', 'k', v_k, 'titulo', ti, 'marca', ma, 'base', trim_scale(b),
         'unico', (ti <> '' or ma <> '') and (select count(*) = 1 from jsonb_array_elements(c -> 'opcoes') x(v) where coalesce(x.v ->> 'titulo', '') = ti and coalesce(x.v ->> 'marca', '') = ma)))
    || case when po ->> 'enviadoRev' = v_rev and o ->> 'enviadoRev' is distinct from v_rev then jsonb_build_object('enviadoRev', po -> 'enviadoRev', 'enviadoEm', po -> 'enviadoEm') else '{}'::jsonb end);
end $$;

-- O pedido a gravar: o que o técnico enviou, com tudo o que ele não vê reposto a partir do guardado.
create or replace function public.repoe_valores(g jsonb, p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  r jsonb; gl jsonb; k text; do_escritorio text[] := array['folha', 'orcamento'];
  fora text[] := array['ris', 'ri', 'historico', 'proximaAcao', 'primeiroContacto'];
begin
  g := case when jsonb_typeof(g) = 'object' then g else '{}'::jsonb end;
  -- O motivo e a data do fecho de um pedido resolvido ou já pago ele não os lê, por isso ficam. Um pedido pago que o escritório reabriu
  -- e que o técnico dá por perdido leva o motivo dele.
  if (g ->> 'estado' = 'resolvido' and p ->> 'estado' = 'resolvido') or (coalesce(g ->> 'dataPagamento', '') <> '' and (p ->> 'estado' is distinct from 'perdido' or coalesce(p ->> 'motivo', '') = ''))
    then do_escritorio := do_escritorio || array['motivo', 'dataFecho']; end if;
  fora := fora || do_escritorio;
  -- Os textos dos seguimentos trocam {fatura}, {valor_fatura} e os outros pelos dados do pedido (seg_texto). Um nome escrito com
  -- essas chavetas fazia o motor escrever os valores num rascunho que o técnico lê: num pedido gravado por ele não ficam.
  foreach k in array array['cliente', 'contactoNome', 'num'] loop
    if jsonb_typeof(p -> k) = 'string' and p ->> k ~ '[{}]' then p := p || jsonb_build_object(k, translate(p ->> k, '{}', '()')); end if;
  end loop;
  if jsonb_typeof(p -> 'falta') = 'array' then
    p := p || jsonb_build_object('falta', coalesce((select jsonb_agg(to_jsonb(translate(x.t, '{}', '()')) order by x.n) from jsonb_array_elements_text(p -> 'falta') with ordinality x(t, n)), '[]'::jsonb));
  elsif jsonb_typeof(p -> 'falta') = 'string' then p := p || jsonb_build_object('falta', translate(p ->> 'falta', '{}', '()')); end if;

  r := public.val_repoe(g - fora, p - fora);
  foreach k in array do_escritorio loop
    if g ? k then r := r || jsonb_build_object(k, g -> k); end if;
  end loop;
  r := r || public.val_aceite(g -> 'orcamento', p -> 'orcamento');

  gl := case when jsonb_typeof(g -> 'ris') = 'array' then g -> 'ris' when jsonb_typeof(g -> 'ri') = 'object' then jsonb_build_array(g -> 'ri') end;
  if jsonb_typeof(p -> 'ris') = 'array' then r := r || jsonb_build_object('ris', public.val_repoe_ris(gl, p -> 'ris'));
  elsif jsonb_typeof(p -> 'ri') = 'object' then r := r || jsonb_build_object('ri', public.val_repoe_ri(g -> 'ri', p -> 'ri'));
  elsif public.val_tem(gl) then r := r || jsonb_build_object('ris', gl);
  else r := r || case when p ? 'ris' then jsonb_build_object('ris', p -> 'ris') else '{}'::jsonb end || case when p ? 'ri' then jsonb_build_object('ri', p -> 'ri') else '{}'::jsonb end; end if;

  if g ? 'historico' or p ? 'historico' then r := r || jsonb_build_object('historico', public.val_repoe_hist(g -> 'historico', p -> 'historico', g ->> 'proximaAcao')); end if;
  -- A ação que ele deixou como a leu é a guardada (a da cobrança, ou a que tinha um valor).
  if p ? 'proximaAcao' then r := r || jsonb_build_object('proximaAcao',
    case when g ->> 'proximaAcao' is not null and btrim(public.val_acao(p ->> 'proximaAcao')) = btrim(public.val_acao(g ->> 'proximaAcao')) then g -> 'proximaAcao' else p -> 'proximaAcao' end); end if;
  -- A data de uma ação da cobrança também não lhe chega: se ele não escreveu outra, é a guardada.
  if public.val_cobranca(g ->> 'proximaAcao') and r ->> 'proximaAcao' is not distinct from g ->> 'proximaAcao' and coalesce(p ->> 'dataProximaAcao', '') = '' and g ? 'dataProximaAcao' then
    r := r || jsonb_build_object('dataProximaAcao', g -> 'dataProximaAcao');
  end if;
  -- O primeiro contacto grava-se uma vez e nunca muda (seg_primeiro_contacto).
  if coalesce(btrim(g ->> 'primeiroContacto'), '') <> '' then r := r || jsonb_build_object('primeiroContacto', g -> 'primeiroContacto');
  elsif p ? 'primeiroContacto' then r := r || jsonb_build_object('primeiroContacto', p -> 'primeiroContacto'); end if;
  return r;
end $$;

-- ---------- Gravar ----------

-- O número de um pedido apagado não volta a servir: num aparelho sem rede pode haver uma alteração à espera com esse número, e os
-- PDF e os eventos dele continuam guardados. Um número que já tem eventos já foi de um pedido. A dica do erro leva o número seguinte.
create or replace function public.pedido_por_usar(p_id text)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_ano text := substring(p_id from '^PED\d{4}_(\d{4})$'); v_max int;
begin
  if not exists (select 1 from public.eventos e where e.pedido_id = p_id) then return; end if;
  select max(substring(n.id from 4 for 4)::int) into v_max
    from (select x.id from public.pedidos x union all select e.pedido_id from public.eventos e) n where n.id ~ ('^PED\d{4}_' || v_ano || '$');
  raise exception 'duplicate key: o número % já foi de um pedido apagado', p_id using errcode = '23505',
    hint = coalesce('PED' || lpad((v_max + 1)::text, 4, '0') || '_' || v_ano, '');
end $$;

-- A gravação do técnico. Corre com os direitos do dono, porque ele não lê nem escreve na tabela; confirma a conta e a versão.
-- Uma resposta que se perdeu pelo caminho: se o que ele volta a enviar já está gravado tal e qual, devolve a versão que lá está
-- em vez de dar conflito.
create or replace function public.guardar_pedido_tecnico(p_id text, p_dados jsonb, p_versao integer, p_evento text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  a record; d jsonb; v_email text := auth.jwt() ->> 'email'; v_ver text; v_nova integer;
  v_nome text := (select coalesce(nullif(btrim(c.nome), ''), split_part(c.email, '@', 1)) from public.colaboradores c where lower(c.email) = lower(v_email) limit 1);
begin
  if not public.autorizado() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_id is null or jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'pedido inválido' using errcode = '22023'; end if;
  select x.dados, x.versao, x.atualizado_por into a from public.pedidos x where x.id = p_id for update;
  if p_versao > 0 and a.versao is not null and a.dados ->> 'criado' is distinct from p_dados ->> 'criado' then
    raise exception 'Este pedido foi apagado entretanto e o número % é agora de outro pedido. Não se gravou nada.', p_id using errcode = 'P0001';
  end if;
  if p_versao = 0 then
    if a.versao is null then perform public.pedido_por_usar(p_id); end if;
    d := public.repoe_valores('{}'::jsonb, p_dados);
    if d ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(null, d -> 'historico', v_nome)); end if;
    if a.versao is not null then
      if a.versao = 1 and a.atualizado_por is not distinct from v_email and a.dados = d then return a.versao; end if;
      raise exception 'duplicate key value violates unique constraint "pedidos_pkey"' using errcode = '23505';
    end if;
    insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values (p_id, d, 1, now(), v_email);
    v_nova := 1;
  else
    if a.versao is not null then d := public.repoe_valores(a.dados, p_dados); end if;
    if d ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(a.dados -> 'historico', d -> 'historico', v_nome)); end if;
    if a.versao is distinct from p_versao then
      if a.versao > p_versao and d = a.dados then return a.versao; end if;
      raise exception 'conflito: o pedido % foi alterado entretanto', p_id using errcode = 'P0001';
    end if;
    update public.pedidos set dados = d, versao = versao + 1, atualizado = now(), atualizado_por = v_email where id = p_id returning versao into v_nova;
  end if;
  if p_evento is not null then
    v_ver := public.val_acao(a.dados ->> 'proximaAcao');
    if v_ver is distinct from a.dados ->> 'proximaAcao' then
      p_evento := replace(p_evento, 'Próxima ação: ' || btrim(v_ver) || ' (', 'Próxima ação: ' || (a.dados ->> 'proximaAcao') || ' (');
    end if;
    insert into public.eventos (pedido_id, por, texto, estado, prioridade) values (p_id, v_email, p_evento, d ->> 'estado', d ->> 'prioridade');
  end if;
  return v_nova;
end $$;

-- Para o Admin e o escritório, a mesma de migracao.sql e mais duas recusas: um número que já foi de um pedido apagado, e uma alteração
-- cujo «criado» não é o do pedido que lá está. O técnico segue pela função de cima. (migracao.sql fica como estava: voltar a corrê-lo
-- abria config e faturacao ao técnico até papeis.sql correr.)
create or replace function public.guardar_pedido(p_id text, p_dados jsonb, p_versao integer, p_evento text default null)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_nova integer;
  v_email text := auth.jwt() ->> 'email';
begin
  if not public.autorizado() then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if not public.do_escritorio() then
    return public.guardar_pedido_tecnico(p_id, p_dados, p_versao, p_evento);
  end if;
  if p_versao = 0 then
    if not exists (select 1 from public.pedidos x where x.id = p_id) then perform public.pedido_por_usar(p_id); end if;
    insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
      values (p_id, p_dados, 1, now(), v_email);
    v_nova := 1;
  else
    update public.pedidos
      set dados = p_dados, versao = versao + 1, atualizado = now(), atualizado_por = v_email
      where id = p_id and versao = p_versao and dados ->> 'criado' is not distinct from p_dados ->> 'criado'
      returning versao into v_nova;
    if v_nova is null then
      -- O mesmo número com outro «criado» é outro pedido: o que esta alteração conhecia foi apagado.
      if exists (select 1 from public.pedidos x where x.id = p_id and x.dados ->> 'criado' is distinct from p_dados ->> 'criado') then
        raise exception 'Este pedido foi apagado entretanto e o número % é agora de outro pedido. Não se gravou nada.', p_id using errcode = 'P0001';
      end if;
      raise exception 'conflito: o pedido % foi alterado entretanto', p_id using errcode = 'P0001';
    end if;
  end if;
  if p_evento is not null then
    insert into public.eventos (pedido_id, por, texto, estado, prioridade)
      values (p_id, v_email, p_evento, p_dados ->> 'estado', p_dados ->> 'prioridade');
  end if;
  return v_nova;
end;
$$;

-- A ficha de um cliente gravada pelo técnico: o mesmo, com a versão que ele leu (0: ficha nova). Devolve a versão gravada, ou nulo
-- se a ficha mudou entretanto (a página volta a ler e tenta outra vez).
create or replace function public.guardar_cliente(p_id text, p_dados jsonb, p_versao integer)
returns integer language plpgsql security definer set search_path = public as $$
declare a record; d jsonb := p_dados; v_email text := auth.jwt() ->> 'email'; v_nova integer;
begin
  if not public.autorizado() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if coalesce(p_id, '') = '' or jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'ficha inválida' using errcode = '22023'; end if;
  select x.dados, x.versao into a from public.clientes x where x.id = p_id for update;
  if coalesce(a.versao, 0) <> p_versao then return null; end if;
  if not public.do_escritorio() then
    d := public.val_repoe(a.dados - 'historico', p_dados - 'historico');
    if p_dados ? 'historico' or a.dados ? 'historico' then d := d || jsonb_build_object('historico', public.val_autor(a.dados -> 'historico', public.val_repoe_hist(a.dados -> 'historico', p_dados -> 'historico', null), v_email)); end if;
  end if;
  if p_versao = 0 then
    insert into public.clientes (id, dados, versao, atualizado, atualizado_por) values (p_id, d, 1, now(), v_email) on conflict (id) do nothing returning versao into v_nova;
  else
    update public.clientes set dados = d, versao = versao + 1, atualizado = now(), atualizado_por = v_email where id = p_id returning versao into v_nova;
  end if;
  return v_nova;
end $$;

-- ---------- Ler ----------

-- Quem lê os documentos inteiros: o Admin e o escritório. As funções do servidor que correm com os direitos do dono (a tarefa diária,
-- a ligação do cliente) e a chave de serviço também, como até aqui.
create or replace function public.ve_valores()
returns boolean language sql stable security invoker set search_path = public as $$
  select case when current_user in ('anon', 'authenticated') then public.do_escritorio() else true end;
$$;
create or replace function public.pode_ler()
returns boolean language sql stable security invoker set search_path = public as $$
  select case when current_user in ('anon', 'authenticated') then public.autorizado() else true end;
$$;

create or replace view public.v_pedidos with (security_barrier = true) as
  select p.id, case when (select public.ve_valores()) then p.dados else public.sem_valores(p.dados) end as dados, p.versao
  from public.pedidos p where (select public.pode_ler());

create or replace view public.v_clientes with (security_barrier = true) as
  select c.id, case when (select public.ve_valores()) then c.dados else public.sem_valores_cliente(c.dados) end as dados, c.versao
  from public.clientes c where (select public.pode_ler());

create or replace view public.v_pedidos_leve with (security_barrier = true) as
  select p.id, case when (select public.ve_valores()) then p.dados else public.val_leve(p.dados) end as dados
  from public.pedidos p where (select public.pode_ler());

-- Os técnicos da agenda, sem o código do calendário dos outros (quem o tem lê as moradas e os telefones das visitas): o Admin e o
-- escritório leem todos, o técnico só o dele.
create or replace view public.v_tecnicos with (security_barrier = true) as
  select t.id, t.empresa, t.nome, t.cor, t.telefone, t.email, t.competencias, t.zonas, t.horario, t.ativo,
    case when (select public.ve_valores()) or lower(t.email) = lower((select auth.jwt()) ->> 'email') then t.ical_token end as ical_token, t.criado
  from public.tecnicos t where (select public.pode_ler());

-- As vistas da agenda e dos seguimentos, a sugestão de horas e o próximo passo liam as tabelas pedidos e tecnicos com a sessão de quem
-- as usa: sem elas, o técnico ficava sem agenda. Aqui troca-se só o nome da tabela na definição que já lá está, por isso agenda.sql e
-- seguimentos.sql continuam a ser o sítio onde se mudam. Correr outra vez não muda nada.
do $$
declare v text; d text; n text; f regprocedure; v_sp text := current_setting('search_path');
begin
  perform set_config('search_path', 'pg_catalog', true); -- com isto os nomes saem com o esquema à frente
  foreach v in array array['v_agenda', 'v_agenda_conflitos'] loop
    d := pg_get_viewdef(to_regclass('public.' || v)::oid);
    n := regexp_replace(d, '\mpublic\.tecnicos (?=[a-z])', 'public.v_tecnicos ', 'g');
    if n <> d then execute format('create or replace view public.%I with (security_invoker = true) as %s', v, n); end if;
    if strpos(pg_get_viewdef(to_regclass('public.' || v)::oid), 'public.v_tecnicos') = 0 then raise exception 'A vista % não passou a ler por v_tecnicos.', v; end if;
  end loop;
  foreach f in array array['public.agenda_sugerir(text, int, text, bigint, date)'::regprocedure, 'public.ag_ausencia_marc(uuid, text, timestamptz, timestamptz)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := regexp_replace(d, '\mpublic\.tecnicos\M', 'public.v_tecnicos', 'g');
    if n <> d then execute n; end if;
    if strpos(pg_get_functiondef(f), 'public.v_tecnicos') = 0 then raise exception 'A função % não passou a ler por v_tecnicos.', f; end if;
  end loop;
  foreach v in array array['v_agenda', 'v_agenda_conflitos', 'v_por_marcar', 'v_seguimentos_hoje', 'v_seg_proximo', 'v_violacoes', 'v_perdidos_silencio_lista'] loop
    if to_regclass('public.' || v) is null then continue; end if;
    d := pg_get_viewdef(to_regclass('public.' || v)::oid);
    n := regexp_replace(d, '\mpublic\.pedidos (?=[a-z])', 'public.v_pedidos_leve ', 'g');
    n := regexp_replace(n, '\mpublic\.pedidos\M', 'public.v_pedidos_leve pedidos', 'g');
    if n <> d then execute format('create or replace view public.%I with (security_invoker = true) as %s', v, n); end if;
    if strpos(pg_get_viewdef(to_regclass('public.' || v)::oid), 'public.v_pedidos_leve') = 0 then raise exception 'A vista % não passou a ler por v_pedidos_leve.', v; end if;
  end loop;
  foreach f in array array['public.agenda_sugerir(text, int, text, bigint, date)'::regprocedure, 'public.seg_proximo(text)'::regprocedure] loop
    d := pg_get_functiondef(f);
    n := regexp_replace(d, '\mpublic\.pedidos\M', 'public.v_pedidos_leve', 'g');
    if n <> d then execute n; end if;
    if strpos(pg_get_functiondef(f), 'public.v_pedidos_leve') = 0 then raise exception 'A função % não passou a ler por v_pedidos_leve.', f; end if;
  end loop;
  perform set_config('search_path', v_sp, true);
end $$;

-- ---------- Tempo real ----------
-- O sinal que o técnico ouve: que linha mudou e em que versão, sem mais nada.

create table if not exists public.pedidos_sinal (
  id text primary key,
  versao integer not null default 0,
  atualizado timestamptz not null default now()
);
create table if not exists public.clientes_sinal (
  id text primary key,
  versao integer not null default 0,
  atualizado timestamptz not null default now()
);
alter table public.pedidos_sinal enable row level security;
alter table public.clientes_sinal enable row level security;
drop policy if exists "pedidos_sinal: ler" on public.pedidos_sinal;
create policy "pedidos_sinal: ler" on public.pedidos_sinal for select to authenticated using ((select public.autorizado()));
drop policy if exists "clientes_sinal: ler" on public.clientes_sinal;
create policy "clientes_sinal: ler" on public.clientes_sinal for select to authenticated using ((select public.autorizado()));
revoke all on public.pedidos_sinal, public.clientes_sinal from public, anon, authenticated;
grant select on public.pedidos_sinal, public.clientes_sinal to authenticated;
grant select, insert, update, delete on public.pedidos_sinal, public.clientes_sinal to service_role;

create or replace function public.val_sinal()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then execute format('delete from public.%I where id = $1', tg_table_name || '_sinal') using old.id; return null; end if;
  execute format('insert into public.%I as s (id, versao, atualizado) values ($1, $2, now()) on conflict (id) do update set versao = excluded.versao, atualizado = excluded.atualizado', tg_table_name || '_sinal')
    using new.id, new.versao;
  return null;
end $$;
drop trigger if exists pedidos_sinal on public.pedidos;
create trigger pedidos_sinal after insert or update or delete on public.pedidos for each row execute function public.val_sinal();
drop trigger if exists clientes_sinal on public.clientes;
create trigger clientes_sinal after insert or update or delete on public.clientes for each row execute function public.val_sinal();

insert into public.pedidos_sinal (id, versao) select id, versao from public.pedidos on conflict (id) do nothing;
insert into public.clientes_sinal (id, versao) select id, versao from public.clientes on conflict (id) do nothing;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['pedidos_sinal', 'clientes_sinal'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------- Seguimentos: o orçamento enviado (C) e a cobrança (D) só o escritório os envia, edita e desfaz ----------
-- As funções seg_enviar, seg_editar e seg_desfazer correm com os direitos do dono e recebem o número de um seguimento qualquer: esta
-- regra recusa-as ao técnico nessas sequências (seg_enviar devolvia-lhe a data do lembrete seguinte da fatura). Fechar e
-- cancelar, que é o que acontece quando ele muda o pedido de passo, continuam a passar. E também o que o gatilho do pedido
-- faz sozinho (pg_trigger_depth maior do que 1): refazer o rascunho com um nome corrigido, ou repor o que estava ao desfazer.
create or replace function public.val_guarda_seguimento()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.sequencia in ('C', 'D') and pg_trigger_depth() = 1 and public.papel() = 'tecnico'
     and (new.rascunho is distinct from old.rascunho or new.assunto is distinct from old.assunto or new.canal is distinct from old.canal
          or (new.estado is distinct from old.estado and (new.estado in ('enviado', 'pendente')))) then
    raise exception 'sem permissão: este seguimento é do escritório' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists seguimentos_guarda on public.seguimentos;
create trigger seguimentos_guarda before update on public.seguimentos for each row execute function public.val_guarda_seguimento();

-- ---------- A equipa da agenda (tecnicos): só o Admin e o escritório lhe mexem, por qualquer caminho ----------
create or replace function public.val_guarda_tecnicos()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.papel() = 'tecnico' then raise exception 'sem permissão: os técnicos da agenda só os mudam o Admin e o escritório' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists tecnicos_guarda on public.tecnicos;
create trigger tecnicos_guarda before insert or update or delete on public.tecnicos for each row execute function public.val_guarda_tecnicos();

-- ---------- Quem executa o quê ----------
do $$
declare f text;
begin
  -- Limpar e confirmar quem lê: as vistas e as regras chamam-nas com a sessão de quem lê. Só olham para o que recebem.
  foreach f in array array['val_campos()', 'val_procura()', 'val_tem(jsonb)', 'val_tira(jsonb)', 'val_texto(text)', 'val_cobranca(text)', 'val_acao(text)', 'val_nota(text)', 'val_hist(jsonb)',
      'val_folha(jsonb)', 'val_opcoes(jsonb)', 'val_orcamento(jsonb)', 'val_resto(jsonb, text[])', 'sem_valores(jsonb)', 'sem_valores_cliente(jsonb)', 'val_leve(jsonb)', 've_valores()', 'pode_ler()',
      -- Gravar: cada uma confirma a conta (pedido_por_usar só diz se um número já serviu).
      'pedido_por_usar(text)', 'guardar_pedido(text, jsonb, integer, text)', 'guardar_pedido_tecnico(text, jsonb, integer, text)', 'guardar_cliente(text, jsonb, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  -- Internas: só as funções de gravar e os gatilhos.
  foreach f in array array['val_repoe(jsonb, jsonb)', 'val_repoe_materiais(jsonb, jsonb)', 'val_repoe_ri(jsonb, jsonb)', 'val_repoe_ris(jsonb, jsonb)', 'val_repoe_hist(jsonb, jsonb, text)', 'val_autor(jsonb, jsonb, text)',
      'val_opcao_base(jsonb, jsonb)', 'val_aceite(jsonb, jsonb)', 'repoe_valores(jsonb, jsonb)', 'val_sinal()', 'val_guarda_seguimento()', 'val_guarda_tecnicos()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
revoke all on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos from public, anon, authenticated;
grant select on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos to authenticated;
grant select on public.v_pedidos, public.v_clientes, public.v_pedidos_leve, public.v_tecnicos to service_role;

-- ---------- As regras: fechar as tabelas ao técnico (no fim, com o caminho dele já pronto) ----------

drop policy if exists "pedidos: colaboradores" on public.pedidos;
drop policy if exists "pedidos: ler" on public.pedidos;
drop policy if exists "pedidos: criar" on public.pedidos;
drop policy if exists "pedidos: mudar" on public.pedidos;
create policy "pedidos: ler" on public.pedidos for select to authenticated using ((select public.do_escritorio()));
create policy "pedidos: criar" on public.pedidos for insert to authenticated with check ((select public.do_escritorio()));
create policy "pedidos: mudar" on public.pedidos for update to authenticated using ((select public.do_escritorio())) with check ((select public.do_escritorio()));

drop policy if exists "clientes: colaboradores" on public.clientes;
create policy "clientes: colaboradores" on public.clientes for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));

drop policy if exists "eventos: ler" on public.eventos;
drop policy if exists "eventos: acrescentar" on public.eventos;
create policy "eventos: ler" on public.eventos for select to authenticated using ((select public.do_escritorio()));
create policy "eventos: acrescentar" on public.eventos for insert to authenticated with check ((select public.do_escritorio()));

drop policy if exists "seguimentos: colaboradores" on public.seguimentos;
drop policy if exists "seguimentos: ler" on public.seguimentos;
create policy "seguimentos: colaboradores" on public.seguimentos for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
create policy "seguimentos: ler" on public.seguimentos for select to authenticated
  using ((select public.autorizado()) and sequencia in ('A', 'B') and strpos(concat(assunto, ' ', rascunho, ' ', resultado), '€') = 0);

-- Da tabela, o técnico só lê a linha dele; a equipa chega-lhe por v_tecnicos.
drop policy if exists "tecnicos: colaboradores" on public.tecnicos;
drop policy if exists "tecnicos: ler a sua" on public.tecnicos;
create policy "tecnicos: colaboradores" on public.tecnicos for all to authenticated
  using ((select public.do_escritorio())) with check ((select public.do_escritorio()));
create policy "tecnicos: ler a sua" on public.tecnicos for select to authenticated
  using ((select public.autorizado()) and lower(email) = lower((select auth.jwt()) ->> 'email'));

drop policy if exists "config: ler" on public.config;
create policy "config: ler" on public.config for select to authenticated
  using ((select public.do_escritorio()) or ((select public.autorizado())
    and chave not in ('objetivos', 'orcamento_motor', 'orcamento', 'orcamento_numero', 'tarifas') and not public.val_tem(valor)));

do $$
begin
  if to_regclass('public.mensagens_whatsapp') is not null then
    drop policy if exists "mensagens_whatsapp: ler" on public.mensagens_whatsapp;
    create policy "mensagens_whatsapp: ler" on public.mensagens_whatsapp for select to authenticated using ((select public.do_escritorio()));
  end if;
end $$;

/* ---------- VOLTAR ATRÁS ----------
   Este bloco devolve ao técnico a leitura e a escrita diretas, como antes deste ficheiro. Copia-se só o que está entre as duas
   linhas «VOLTAR» para o SQL Editor e corre-se. Não perde dados: os documentos nunca saíram da tabela. A página não precisa de
   mudar: sem v_pedidos volta a ler as tabelas (recarregar a página em cada aparelho). A gravação do técnico continua a repor o
   que ele não via, o que não faz mal a ninguém.

-- VOLTAR (início)
drop policy if exists "pedidos: ler" on public.pedidos;
drop policy if exists "pedidos: criar" on public.pedidos;
drop policy if exists "pedidos: mudar" on public.pedidos;
create policy "pedidos: ler" on public.pedidos for select to authenticated using (public.autorizado());
create policy "pedidos: criar" on public.pedidos for insert to authenticated with check (public.autorizado());
create policy "pedidos: mudar" on public.pedidos for update to authenticated using (public.autorizado()) with check (public.autorizado());
drop policy if exists "clientes: colaboradores" on public.clientes;
create policy "clientes: colaboradores" on public.clientes for all to authenticated using (public.autorizado()) with check (public.autorizado());
drop policy if exists "eventos: ler" on public.eventos;
drop policy if exists "eventos: acrescentar" on public.eventos;
create policy "eventos: ler" on public.eventos for select to authenticated using (public.autorizado());
create policy "eventos: acrescentar" on public.eventos for insert to authenticated with check (public.autorizado());
drop policy if exists "seguimentos: ler" on public.seguimentos;
drop policy if exists "seguimentos: colaboradores" on public.seguimentos;
create policy "seguimentos: colaboradores" on public.seguimentos for all to authenticated using (public.autorizado()) with check (public.autorizado());
drop trigger if exists seguimentos_guarda on public.seguimentos;
drop trigger if exists tecnicos_guarda on public.tecnicos;
drop policy if exists "tecnicos: ler a sua" on public.tecnicos;
drop policy if exists "tecnicos: colaboradores" on public.tecnicos;
create policy "tecnicos: colaboradores" on public.tecnicos for all to authenticated using (public.autorizado()) with check (public.autorizado());
drop policy if exists "config: ler" on public.config;
create policy "config: ler" on public.config for select to authenticated using (public.autorizado() and (public.do_escritorio()
  or chave not in ('objetivos', 'orcamento_motor', 'orcamento', 'orcamento_numero', 'tarifas')));
do $$ begin
  if to_regclass('public.mensagens_whatsapp') is not null then
    drop policy if exists "mensagens_whatsapp: ler" on public.mensagens_whatsapp;
    create policy "mensagens_whatsapp: ler" on public.mensagens_whatsapp for select to authenticated using (public.autorizado());
  end if;
end $$;
drop view if exists public.v_pedidos, public.v_clientes;
-- VOLTAR (fim)

   Para tirar também o resto (não é preciso): correr outra vez seguimentos.sql, agenda.sql, agenda-provisoria.sql e o bloco
   «guardar_pedido» de migracao.sql, e depois apagar os gatilhos pedidos_sinal e clientes_sinal, as tabelas com o mesmo nome, a
   vistas v_pedidos_leve e v_tecnicos e as funções deste ficheiro. */
