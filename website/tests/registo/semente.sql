-- Semente dos testes de browser do registo: dados INVENTADOS, nenhum vem de clientes, da faturação nem do projeto
-- Supabase verdadeiro. Nomes de fantasia, telefones 900 000 00x, emails no domínio reservado .invalid (nunca entregável),
-- NIF 123456789, valores redondos. As palavras-passe são de teste e só existem nesta base local.
-- Corre depois de supabase-shim.sql e de todos os SQL de produção (os gatilhos de seguimentos e agenda correm sobre
-- estes pedidos, como na produção). As datas são relativas a hoje, para os prazos darem o mesmo em qualquer dia.

-- Contas (o stub do Supabase entra com estas) e colaboradores, um por papel, mais uma conta sem acesso.
insert into auth.users (id, email, senha) values
  ('00000000-0000-4000-8000-000000000001', 'chefe@registo-teste.invalid', 'teste-chefe'),
  ('00000000-0000-4000-8000-000000000002', 'escritorio@registo-teste.invalid', 'teste-escritorio'),
  ('00000000-0000-4000-8000-000000000003', 'tecnico@registo-teste.invalid', 'teste-tecnico'),
  ('00000000-0000-4000-8000-000000000004', 'intruso@registo-teste.invalid', 'teste-intruso');

insert into public.colaboradores (email, nome, papel) values
  ('chefe@registo-teste.invalid', 'Chefe Teste', 'chefe'),
  ('escritorio@registo-teste.invalid', 'Escritório Teste', 'escritorio'),
  ('tecnico@registo-teste.invalid', 'Técnico Teste', 'tecnico');

insert into public.tecnicos (nome, cor, telefone, email, zonas) values
  ('Técnico Teste', '#0D6788', '900 000 009', 'tecnico@registo-teste.invalid', '{}');

-- Pedidos: um por estado principal. O id usa o ano corrente, como a página (nextPedido).
create temporary table _sem (n int, estado text, prio text, tipo text, cliente text, dias int, extra jsonb);
insert into _sem values
  (1, 'novo',              'P2', 'instalacao', 'Cliente Fictício Alfa',  1, '{}'),
  (2, 'visita_por_marcar', 'P1', 'reparacao',  'Cliente Fictício Beta',  2, '{}'),
  (3, 'espera_cliente',    'P3', 'instalacao', 'Cliente Fictício Gama',  6, '{"num":"ORC0001_ANO","seq":1,"valor":1000,"esperaDe":"cliente","esperaMotivo":"decisao"}'),
  (4, 'em_execucao',       'P3', 'obra',       'Condomínio Fictício Delta', 9, '{"num":"ORC0002_ANO","seq":2,"valor":2500}'),
  (5, 'faturado',          'P3', 'manutencao', 'Empresa Fictícia Épsilon', 20, '{"fatura":"FT 1/ANO","valorFatura":200,"adiantamento":false}'),
  (6, 'resolvido',         'P3', 'manutencao', 'Cliente Fictício Zeta', 40, '{"fatura":"FT 2/ANO","valorFatura":150,"motivo":null}');

insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
select
  'PED' || lpad(s.n::text, 4, '0') || '_' || extract(year from now())::int,
  jsonb_build_object(
    'cliente', s.cliente,
    'contacto', '900 000 00' || s.n,
    'contactoNome', 'Contacto ' || s.n,
    'localidade', 'Rua Inventada ' || s.n || ', 1000-00' || s.n || ' Lisboa',
    'tipo', s.tipo, 'origem', 'telefone', 'canal', 'whatsapp', 'unidades', 1, 'dataImposta', false,
    'prioridade', s.prio, 'prioridadeEntrada', s.prio,
    'descricao', 'Pedido de teste n.º ' || s.n || ' (dados inventados)',
    'dataPedido', to_char(now() - make_interval(days => s.dias), 'YYYY-MM-DD'),
    'pasta', null, 'notas', null,
    'num', null, 'seq', null, 'ano', null, 'valor', null, 'dataEnvio', null, 'porConfirmar', false,
    'estado', s.estado,
    'entrouNoEstado', to_char((now() - make_interval(days => s.dias)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'criado', to_char((now() - make_interval(days => s.dias)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'dono', case when s.n % 2 = 0 then 'Escritório Teste' else 'Chefe Teste' end,
    'proximaAcao', 'Ligar ao cliente de teste',
    'dataProximaAcao', to_char(now() + interval '1 day', 'YYYY-MM-DD'),
    'acumuladoH', 0, 'seguimentos', 0, 'escalado', false,
    'ultimoContacto', to_char((now() - make_interval(days => s.dias)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'historico', jsonb_build_array(jsonb_build_object(
      'em', to_char((now() - make_interval(days => s.dias)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'texto', 'Pedido de teste registado'))
  ) || (replace(s.extra::text, 'ANO', extract(year from now())::int::text))::jsonb
    || case when s.estado in ('faturado', 'resolvido') then jsonb_build_object(
         'dataFatura', to_char(now() - make_interval(days => s.dias - 2), 'YYYY-MM-DD'),
         'dataPagamento', case when s.estado = 'resolvido' then to_char(now() - make_interval(days => s.dias - 5), 'YYYY-MM-DD') end,
         'dataFecho', case when s.estado = 'resolvido' then to_char(now() - make_interval(days => s.dias - 5), 'YYYY-MM-DD') end)
       else '{}'::jsonb end
    || case when s.num_orc then jsonb_build_object('ano', extract(year from now())::int,
         'dataEnvio', to_char(now() - make_interval(days => s.dias), 'YYYY-MM-DD')) else '{}'::jsonb end,
  1, now() - make_interval(days => s.dias), 'chefe@registo-teste.invalid'
from (select *, extra ? 'num' as num_orc from _sem) s
order by s.n;

insert into public.eventos (pedido_id, em, por, texto, estado, prioridade)
select id, now() - interval '1 day', 'chefe@registo-teste.invalid', 'Pedido de teste registado', dados ->> 'estado', dados ->> 'prioridade'
from public.pedidos;

-- Configuração partilhada: só chaves com valores inventados. «objetivos» é das que a base de dados esconde ao técnico.
insert into public.config (chave, valor) values
  ('objetivos', '{"anual": 120000, "mensal": {}}'),
  ('probabilidades', '{}');

-- Faturação: um mês inventado (o técnico não o pode ler, papeis.sql).
insert into public.faturacao (mes, dados, atualizado_por)
select to_char(now() - interval '1 month', 'YYYY-MM'),
  jsonb_build_object('mes', to_char(now() - interval '1 month', 'YYYY-MM'),
    'periodo', jsonb_build_object('de', to_char(date_trunc('month', now() - interval '1 month'), 'YYYY-MM-DD'),
      'ate', to_char(date_trunc('month', now()) - interval '1 day', 'YYYY-MM-DD')),
    'ficheiro', 'teste.xml', 'gerado', to_char(now(), 'YYYY-MM-DD'), 'empresa', 'Empresa de Teste',
    'docs', jsonb_build_array(jsonb_build_object('n', 'FT 9/' || extract(year from now())::int, 'tipo', 'FT', 'estado', 'N',
      'data', to_char(now() - interval '1 month', 'YYYY-MM-DD'), 'cliente', 'Empresa Fictícia Épsilon', 'liquido', 100, 'iva', 23,
      'bruto', 123, 'desc', 'Manutenção de teste', 'ivaBase', jsonb_build_object('23', 100), 'refs', '[]'::jsonb, 'orc', null, 'por', 'teste')),
    'recibos', '[]'::jsonb),
  'chefe@registo-teste.invalid';

-- Uma ficha de cliente inventada.
insert into public.clientes (id, dados) values
  ('cliente ficticio alfa', '{"nome": "Cliente Fictício Alfa", "telefone": "900 000 001", "nif": "123456789", "tipo": "particular"}');
