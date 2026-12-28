/* Registo: cópias de segurança (supabase/copias.sql e REPOR.md; Definições › Cópia de segurança; aviso em Hoje).
   Página (Chromium) e base de dados (Postgres local com os SQL de produção e dados inventados):
   1. A página nova com a base ainda SEM copias.sql: nem cartão, nem aviso, nem erros, para o Admin.
   2. A cópia dentro da base: tem todas as tabelas do catálogo e todas as linhas, com o mesmo conteúdo; uma tabela nova
      entra sozinha; segredos, faturacao_ligacao e cópias antigas ficam de fora e ficam escritas em «fora».
   3. A da semana: só ao domingo às 23:00 de Lisboa, de verão e de inverno, uma só vez; ficam as últimas 8 e as pedidas à mão
      não contam (têm o seu limite, 10). Nada se apaga antes de a nova estar conferida: uma cópia que se estraga ao gravar é
      recusada, com as antigas todas lá. O que já não está em nenhuma cópia sai; o resto continua inteiro.
   4. Correr copias.sql outra vez não estraga nada.
   5. Acessos: anon, técnico e escritório não leem nem criam cópias, nem pelas tabelas nem pelas funções; o Admin só tem
      as quatro funções da página; repor não é possível por ninguém da API.
   6. O Admin descarrega o ficheiro (em várias partes, com assinaturas) e ele repõe uma base vazia igual, linha a linha e
      tabela a tabela, com as sequências acertadas, sem seguimentos nem eventos a mais e com os gatilhos ligados no fim.
      Um ficheiro cortado ou mudado é recusado, e repor tudo recusa uma base com dados. O ficheiro não leva os códigos dos
      calendários nem as ligações dos clientes. Depois de comparar, os seguimentos recomeçam a contar de hoje: a primeira
      tarefa diária não perde pedidos nem faz rascunhos em atraso.
   7. Repor um pedido apagado (com os seguimentos, as marcações, a ligação do cliente, a visita do contrato e as mensagens),
      um mudado, um número que já é de outro pedido e uma mudança em massa; ver o que mudou. Um pedido perdido por silêncio que
      se repõe espera outra vez a contar de hoje, e a resposta diz até quando. As cópias de antes de repor ficam 30 dias.
   8. O aviso em Hoje: só ao fim de 7 dias, só ao Admin, e sai depois de guardar. Sem rede (ou com ela a falhar a meio) a
      página di-lo e nada fica dado como guardado. Uma cópia que demora não é cortada aos 12 s das outras leituras. Depois de
      descarregar pergunta-se se o ficheiro ficou guardado, e só o «Sim» conta. A cópia da semana que nunca correu, ou com mais
      de 8 dias, também se avisa. Um erro que não seja a falta da função não esconde nada: diz que não conseguiu ler.
   9. REPOR.md: um comando por bloco, com palavras no lugar dos números; correm tal como estão escritos, e o ficheiro não vai
      para o site publicado.
   Uso: node website/tests/registo-copias.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { prepara, aparelho, contextoSemRotas, tentativas, abre, entra, esperaPronto, ok, fim, rebentou, espera, ateQue, stub, bd, W, CONTAS, PED } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

const COPIAS_SQL = path.join(W, 'registo/supabase/copias.sql');
const REPOR = fs.readFileSync(path.join(W, 'registo/supabase/REPOR.md'), 'utf8');
const FORA = ['clientes_sinal', 'faturacao_ligacao', 'pedidos_sinal', 'segredos'];
const VAZIA = 'registo_copias_vazia';
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-copias-'));
const q = async (s, b) => (await bd.sql(s, { bd: b || 'registo' })).trim();
const erroDe = async (s, b) => { try { await bd.sql(s, { bd: b || 'registo' }); return null; } catch (e) { return { code: e.code, message: e.message }; } };
const como = (papel, email, s) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(email ? { role: papel, email } : { role: papel })}'; ${s}; commit;`);
const recusa = async (papel, email, s) => { try { await como(papel, email, s); return null; } catch (e) { return e.code; } };
// As tabelas do esquema public lidas do catálogo, à parte da lista do próprio copias.sql.
const tabelas = async (b) => (await bd.json(`select tablename as nome from pg_tables where schemaname = 'public' order by 1`, b)).map((x) => x.nome).filter((t) => !FORA.includes(t));
const linhas = async (t, b, sem = []) => (await bd.json(`select (to_jsonb(x.*) - '{${sem.join(',')}}'::text[])::text as l from public.${t} x`, b)).map((x) => x.l).sort();
const ultima = async (tipo) => Number(await q(`select max(id) from copias.copias where tipo = '${tipo}'`));
const conta = async (de) => Number(await q(`select count(*) from ${de}`));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function entrar(conta, opts) {
  const ctx = await aparelho(opts);
  const page = await abre(ctx);
  // A página pergunta pela cópia logo a seguir a pedir os seguimentos: espera-se pela resposta certa, não por um tempo.
  const lido = page.waitForResponse(conta === CONTAS.chefe ? /rpc\/copia_computador_estado/ : /rest\/v1\/seguimentos/, { timeout: 20000 });
  await entra(page, conta);
  await esperaPronto(page);
  await lido;
  await espera(300);
  return { ctx, page };
}
const aviso = (page) => page.$eval('#hjCopia', (e) => (e.hidden ? null : e.textContent)).catch(() => 'sem o elemento');
const semana = (page) => page.$eval('#hjCopiaSem', (e) => (e.hidden ? null : e.textContent)).catch(() => 'sem o elemento');
const responde = async (page, caixa, resposta) => { await page.waitForSelector(`${caixa} .cop-perg`, { state: 'visible', timeout: 10000 }).catch(() => {}); await page.locator(`${caixa} .cop-perg button`, { hasText: resposta }).click({ timeout: 3000 }).catch(() => {}); };
const cartao = (page) => page.$eval('#copSec', (e) => !e.hidden).catch(() => 'sem o elemento');
const chamadas = (nome) => stub.registo.filter((r) => r.caminho.includes('/rpc/' + nome));

// Um orçamento enviado há «dias» dias, sem resposta, com «feitos» seguimentos já enviados (o último há «ultimo» dias).
const calado = (id, { dias = 30, feitos = 0, ultimo = 20, acao = 'Ligar ao cliente de teste' } = {}) => `insert into public.pedidos (id, dados) values ('${id}', jsonb_build_object('cliente', 'Cliente Fictício Calado ${id}', 'contacto', '900 000 050',
    'estado', 'espera_cliente', 'esperaMotivo', 'decisao', 'esperaDe', 'cliente', 'prioridade', 'P3', 'dono', 'Escritório Teste', 'num', 'ORC${id.slice(3)}', 'valor', 1000, 'criado', to_char(now() - interval '${dias} days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'entrouNoEstado', to_char(now() - interval '${dias} days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'dataEnvio', (public.seg_hoje() - ${dias})::text, 'proximaAcao', '${acao}', 'dataProximaAcao', (public.seg_hoje() - 3)::text, 'historico', '[]'::jsonb));
  insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, rascunho, estado, enviado_em, enviado_por, resultado)
    select pedido_id, 'C', 1, n, entrada, public.seg_hoje() - ${ultimo} - 2 * (${feitos} - n), 'whatsapp', 'Rascunho de teste ' || n, 'enviado', now() - make_interval(days => ${ultimo} + 2 * (${feitos} - n)), 'Escritório Teste', 'enviado'
    from public.seguimentos, generate_series(1, ${feitos}) n where pedido_id = '${id}' and numero = 0;`;
const PEDC = (n) => `PED${String(n).padStart(4, '0')}_2026`;
const CALADOS = [601, 602, 603].map(PEDC), ATRASADOS = [611, 612, 613, 614, 615, 616].map(PEDC), FATURA = PEDC(621), RASCUNHO = PEDC(622), LIGACAO = PEDC(623);
const TOKEN = 'ab12'.repeat(16);
const ACAO_MOTOR = 'Aguardar resposta; sem resposta fica perdido a 01/12';

// Mais dados inventados: uma linha pelo menos em cada tabela, e relatórios com assinaturas que pesam (várias partes).
const img = () => 'data:image/jpeg;base64,' + crypto.randomBytes(16000).toString('base64');
async function enche() {
  const ris = Array.from({ length: 60 }, (_, i) => `('PED${String(500 + i).padStart(4, '0')}_2026', '${JSON.stringify({ cliente: 'Cliente Fictício ' + i, estado: 'resolvido', criado: `2026-01-02T09:00:${String(i).padStart(2, '0')}.000Z`,
    valor: 1000.5, historico: [{ texto: 'Linha com «aspas» "duplas", \\barra\\ e\nmudança de linha' }], ris: [{ id: 'ri' + i, assTec: img(), assCli: img() }] }).replace(/'/g, "''")}')`);
  await bd.sql(`insert into public.pedidos (id, dados) values ${ris.join(',')};
    insert into public.segredos (nome, hash) values ('site_entrada', 'resumo-de-teste');
    insert into public.faturacao_ligacao (access_token, refresh_token) values ('acesso-de-teste', 'renovacao-de-teste');
    insert into public.faturacao_pedidos (chave, acao, estado, resultado) values ('chave-1', 'fatura', 'feito', '{"num":"FT 1/2026","total":10.50}');
    insert into public.orcamento_calculo (pedido_id, dados) values ('${PED(2)}', '{"motores":{"a":{"margem":0.30}}}');
    insert into public.ausencias (tecnico, tipo, inicio, fim, criado_por) select id, 'ferias', '2026-08-01 00:00+01', '2026-08-15 00:00+01', 'teste' from public.tecnicos limit 1;
    insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim) select '${PED(2)}', 'visita', array[id], now() + interval '60 days', now() + interval '60 days 1 hour' from public.tecnicos limit 1;
    insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim) select '${PED(3)}', 'visita', array[id], now() + interval '61 days', now() + interval '61 days 1 hour' from public.tecnicos limit 1;
    insert into public.agenda_links (pedido_id, opcoes, expira_em, usado_em, marcacao_id) select '${PED(2)}', '[{"ini":"2027-03-01T09:00:00Z"}]', now() + interval '7 days', now(), min(id) from public.marcacoes;
    insert into public.contratos (cliente_id, dados) select id, '{"inicio":"2026-01-01","visitasAno":2}' from public.clientes limit 1;
    insert into public.contrato_visitas (contrato_id, ano, n, data_alvo, janela_fim, pedido_id) select id, 2026, 1, '2026-06-01', '2026-06-30', '${PED(2)}' from public.contratos;
    insert into public.mensagens_whatsapp (id_mensagem, pedido_id, tipo, texto, quando) values ('wamid.1', '${PED(2)}', 'text', 'Olá', '2026-05-05 10:00+00');`);
  // Para a primeira tarefa diária depois de repor: três orçamentos que ela daria como perdidos, seis com o seguimento em atraso,
  // uma fatura que passou os 30 dias depois da cópia, um rascunho por enviar há dias e uma mensagem já enviada com a ligação.
  await bd.sql(CALADOS.map((id, i) => calado(id, { feitos: 3, acao: i ? undefined : ACAO_MOTOR })).join('\n') + ATRASADOS.map((id) => calado(id, { dias: 15 })).join('\n')
    + `insert into public.pedidos (id, dados) values ('${FATURA}', jsonb_build_object('cliente', 'Empresa Fictícia Fatura', 'estado', 'faturado', 'prioridade', 'P3', 'dono', 'Escritório Teste', 'fatura', 'FT 50/2026', 'dataFatura', (public.seg_hoje() - 33)::text, 'valorFatura', 100, 'historico', '[]'::jsonb)),
        ('${RASCUNHO}', jsonb_build_object('cliente', 'Cliente Fictício Rascunho', 'estado', 'novo', 'prioridade', 'P3', 'dono', 'Escritório Teste', 'criado', '2026-01-03T10:00:00.000Z', 'historico', '[]'::jsonb)),
        ('${LIGACAO}', jsonb_build_object('cliente', 'Cliente Fictício Ligação', 'estado', 'visita_por_marcar', 'prioridade', 'P3', 'dono', 'Escritório Teste', 'criado', '2026-01-04T10:00:00.000Z', 'historico', '[]'::jsonb));
      update public.seguimentos set devido_em = public.seg_hoje() - 9 where pedido_id = '${RASCUNHO}';
      insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('${TOKEN}', '${LIGACAO}', '[]', now() + interval '5 days');
      update public.seguimentos set estado = 'enviado', enviado_em = now(), ancora = public.seg_hoje(), rascunho = 'Olá. Pode escolher já o dia e a hora aqui: https://www.mdmassist.pt/marcar/?t=${TOKEN}' where pedido_id = '${LIGACAO}';`);
}

try {
  await prepara('registo-copias');
  // A tarefa de hoje dos seguimentos já correu: a partir das 07:00 a página do Admin mandava-a correr, e ela mudava os pedidos
  // antes de a cópia se tirar (a suite passava de noite e falhava de dia).
  const motorDeHoje = () => bd.sql(`insert into public.config (chave, valor) values ('seguimentos_motor', jsonb_build_object('dia', public.seg_hoje()::text)) on conflict (chave) do update set valor = excluded.valor`);
  await motorDeHoje();

  // ---------- 0. Nenhum teste chega ao Supabase verdadeiro, nem sem o stub ----------
  {
    const ctx = await contextoSemRotas(), page = await ctx.newPage();
    const erro = await page.goto(`https://${SUPABASE_HOST}/rest/v1/pedidos`).then(() => 'abriu', (x) => x.message.split('\n')[0]);
    ok(/ERR_NAME_NOT_RESOLVED/.test(erro) && tentativas.length === 0, '0: sem o stub, o browser nem o nome resolve, e o proxy do ambiente não é usado', [erro, tentativas]);
    tentativas.length = 0;
    await ctx.close();
  }

  // ---------- 1. A página nova com a base sem copias.sql ----------
  await bd.sql(`drop schema copias cascade;
    do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'copia_computador%' loop execute 'drop function ' || f; end loop; end $$;`);
  {
    const { ctx, page } = await entrar(CONTAS.chefe);
    ok(chamadas('copia_computador_estado').length > 0 && chamadas('copia_computador_estado').every((r) => r.status === 404), '1: a página pergunta à base e a base responde que não tem a função', chamadas('copia_computador_estado'));
    ok(await aviso(page) === null && await semana(page) === null, '1: sem copias.sql, o Admin não vê avisos das cópias em Hoje', [await aviso(page), await semana(page)]);
    await page.evaluate(() => document.getElementById('tab-prazos').click());
    ok(await cartao(page) === false && await page.isVisible('#export .btn'), '1: em Definições não há cartão nem botão, e o resto está lá');
    ok(ctx.erros.length === 0, '1: sem erros na página', ctx.erros);
    ok(await page.$eval('#toast', (t) => t.hidden), '1: sem mensagens de erro no ecrã');
    await ctx.close();
  }
  stub.limpa();
  bd.repoe(); await motorDeHoje();
  await enche();

  // ---------- 2. Todas as tabelas e linhas, pela lista do catálogo ----------
  let msg = await q(`select copias.guardar('antes de publicar')`);
  const c1 = await ultima('manual');
  ok(/guardada e conferida/.test(msg) && msg.includes(`Ficou de fora: ${FORA.join(', ')}.`), '2: guardar à mão diz que conferiu e o que ficou de fora', msg);
  const todas = await tabelas();
  ok(todas.length >= 16 && ['pedidos', 'clientes', 'eventos', 'config', 'marcacoes', 'orcamento_calculo'].every((t) => todas.includes(t)), '2: o catálogo dá as tabelas do registo', todas);
  ok(igual((await bd.json(`select tabela from copias.tabelas where copia = ${c1} order by 1`)).map((x) => x.tabela), todas), '2: a cópia tem todas as tabelas do catálogo, menos os segredos');
  const vazias = [];
  for (const t of todas) {
    // O conteúdo guardado, passado outra vez a linha da tabela, tem de ser igual ao que a tabela tem.
    const calc = (await bd.json(`select attname as a from pg_attribute where attrelid = 'public.${t}'::regclass and attgenerated <> ''`)).map((x) => x.a);
    const daBase = (await bd.json(`select (to_jsonb(x.*) - '{${calc.join(',')}}'::text[])::text as l from public.${t} x`)).map((x) => x.l).sort();
    const daCopia = (await bd.json(`select c.linha::text as l from copias.tabelas t cross join unnest(t.resumos) u(r) join copias.conteudo c on c.resumo = u.r where t.copia = ${c1} and t.tabela = '${t}'`)).map((x) => x.l).sort();
    if (!daBase.length) vazias.push(t);
    ok(igual(daBase, daCopia), `2: ${t}: as mesmas linhas na cópia e na base`, [daBase.length, daCopia.length]);
  }
  ok(vazias.length === 0, '2: a prova tem linhas em todas as tabelas', vazias);
  ok(await conta(`copias.mudancas(${c1})`) === 0, '2: nada mudou desde a cópia');
  ok((await q(`select coalesce(string_agg(linha::text, ''), '') ~ 'resumo-de-teste|acesso-de-teste|renovacao-de-teste' from copias.conteudo`)) === 'f', '2: nenhum segredo entra no conteúdo');

  await bd.sql(`create table public.tabela_nova_teste (id int primary key, nome text); insert into public.tabela_nova_teste values (1, 'um'), (2, 'dois');
    create table public.pedidos_copia_20261201 as select * from public.pedidos limit 1; create table public.backup_clientes as select * from public.clientes;`);
  ok((await q(`select string_agg(tabela || ':' || mudanca, ', ') from copias.mudancas(${c1})`)) === 'tabela_nova_teste:tabela nova', '2: a tabela nova aparece no que mudou');
  await q(`select copias.guardar('com uma tabela nova')`);
  const c2 = await ultima('manual');
  ok((await q(`select linhas from copias.tabelas where copia = ${c2} and tabela = 'tabela_nova_teste'`)) === '2', '2: uma tabela nova entra sozinha na cópia seguinte');
  ok(igual((await bd.json(`select fora from copias.copias where id = ${c2}`))[0].fora, ['backup_clientes', 'clientes_sinal', 'faturacao_ligacao', 'pedidos_copia_20261201', 'pedidos_sinal', 'segredos']), '2: as cópias antigas ficam de fora, e isso fica escrito');
  await bd.sql('drop table public.tabela_nova_teste, public.pedidos_copia_20261201, public.backup_clientes');
  ok(/pedido/i.test((await erroDe(`select copias.guardar('')`) || {}).message || '') || (await erroDe(`select copias.guardar(' ')`)) !== null, '2: guardar à mão pede um motivo');

  // ---------- 3. A da semana e a retenção ----------
  const cron = (iso) => bd.sql(`begin; set local mdm.agora = '${iso}'; select copias.semanal(); commit;`);
  const semanais = async () => (await bd.json(`select id from copias.copias where tipo = 'semanal' order by id`)).map((x) => x.id);
  // As duas marcações do pg_cron (22:00 e 23:00 UTC de domingo): só uma é às 23:00 de Lisboa.
  await cron('2026-07-05T23:00:00Z'); ok((await semanais()).length === 0, '3: verão, 23:00 UTC (meia-noite em Lisboa): não corre');
  await cron('2026-07-05T22:00:00Z'); ok((await semanais()).length === 1, '3: verão, domingo às 23:00 de Lisboa: corre');
  await cron('2026-12-06T22:00:00Z'); ok((await semanais()).length === 1, '3: inverno, 22:00 em Lisboa: não corre');
  await cron('2026-12-06T23:00:00Z'); ok((await semanais()).length === 2, '3: inverno, domingo às 23:00 de Lisboa: corre');
  await cron('2026-12-07T23:00:00Z'); ok((await semanais()).length === 2, '3: à segunda-feira não corre');
  // Um pedido que só existe na primeira cópia da semana, e que muda em cada uma das seguintes.
  for (let i = 3; i <= 8; i++) { await bd.sql(`update public.config set versao = versao + 1, valor = valor || '{"semana": ${i}}' where chave = 'objetivos'`); await cron('2026-12-13T23:00:00Z'); }
  const oito = await semanais();
  ok(oito.length === 8, '3: com 8 semanais ainda não se apaga nenhuma', oito);

  // Uma cópia que se estraga ao gravar: recusada, e as 8 antigas continuam lá.
  await bd.sql(`create function copias.estraga_teste() returns trigger language plpgsql as $$ begin new.linha := new.linha || '{"estragada": true}'; return new; end $$;
    create trigger estraga_teste before insert on copias.conteudo for each row execute function copias.estraga_teste();
    update public.config set versao = versao + 1 where chave = 'objetivos';`);
  let e = await erroDe(`begin; set local mdm.agora = '2026-12-20T23:00:00Z'; select copias.semanal(); commit;`);
  ok(e && /não ficou igual aos dados \(config\)/.test(e.message), '3: uma cópia que não fica igual aos dados dá erro e diz em que tabela', e);
  ok(igual(await semanais(), oito), '3: e nenhuma das antigas se apaga antes de a nova estar conferida', await semanais());
  await bd.sql('drop trigger estraga_teste on copias.conteudo; drop function copias.estraga_teste();');
  // O mesmo com uma linha a menos (a contagem).
  await bd.sql(`create function copias.perde_teste() returns trigger language plpgsql as $$ begin return null; end $$;
    create trigger perde_teste before insert on copias.conteudo for each row execute function copias.perde_teste();`);
  e = await erroDe(`begin; set local mdm.agora = '2026-12-20T23:00:00Z'; select copias.semanal(); commit;`);
  ok(e && /não ficou igual/.test(e.message) && igual(await semanais(), oito), '3: uma cópia a que falta uma linha também é recusada, com as antigas lá', e);
  await bd.sql('drop trigger perde_teste on copias.conteudo; drop function copias.perde_teste();');

  await cron('2026-12-20T23:00:00Z'); await cron('2026-12-27T23:00:00Z');
  const depois = await semanais();
  ok(depois.length === 8 && igual(depois.slice(0, 6), oito.slice(2)), '3: à nona e à décima saem as duas mais antigas, e só essas', [oito, depois]);
  ok(igual((await bd.json(`select id from copias.copias where tipo = 'manual' order by id`)).map((x) => x.id), [c1, c2]), '3: as pedidas à mão não contam para as 8 nem saem com elas');
  for (let i = 0; i < 10; i++) await q(`select copias.guardar('à mão ${i}')`);
  ok(await conta(`copias.copias where tipo = 'manual'`) === 10 && !(await q(`select id from copias.copias where id = ${c1}`)) && igual(await semanais(), depois), '3: as pedidas à mão têm o seu limite (10), sem mexer nas da semana');
  ok((await q(`select count(*) from copias.copias k where copias.conferir(k.id) is not null`)) === '0', '3: depois das limpezas, todas as cópias que ficam continuam inteiras');
  ok((await q(`select count(*) from copias.conteudo c where not exists (select 1 from copias.tabelas t where c.resumo = any (t.resumos))`)) === '0', '3: o que já não está em nenhuma cópia não fica a ocupar espaço');
  const peso = (await bd.json(`select (select sum(pg_column_size(linha)) from copias.conteudo) as guardado, (select sum(pg_column_size(c.linha)) from copias.tabelas t cross join unnest(t.resumos) u(r) join copias.conteudo c on c.resumo = u.r) as sem_partilha`))[0];
  ok(peso.guardado * 10 < peso.sem_partilha, '3: as linhas iguais em várias cópias guardam-se uma só vez', peso);

  // ---------- 4. Correr copias.sql outra vez ----------
  const antes4 = await q(`select string_agg(id || tipo || linhas, ',' order by id) from copias.copias`);
  bd.sqlFicheiro(COPIAS_SQL, 'registo'); bd.sqlFicheiro(COPIAS_SQL, 'registo');
  ok(await q(`select string_agg(id || tipo || linhas, ',' order by id) from copias.copias`) === antes4, '4: correr copias.sql duas vezes não apaga nem muda cópias');
  ok(/guardada e conferida/.test(await q(`select copias.guardar('depois de correr outra vez')`)), '4: e continua a guardar');
  // O pg_cron não existe no Postgres de teste: confirma-se que o SQL marca as duas horas de domingo quando ele existe.
  const texto = fs.readFileSync(COPIAS_SQL, 'utf8');
  ok(/pg_available_extensions where name = 'pg_cron'/.test(texto) && /'0 22 \* \* 0', 'select copias\.semanal\(\)'/.test(texto) && /'0 23 \* \* 0', 'select copias\.semanal\(\)'/.test(texto), '4: as duas marcações do pg_cron, ao domingo');

  // ---------- 5. Quem não entra ----------
  const objetos = (await bd.json(`select c.relname as o from pg_class c where c.relnamespace = 'copias'::regnamespace and c.relkind = 'r' order by 1`)).map((x) => x.o);
  const papeis = [['anon', null], ['authenticated', CONTAS.tecnico.email], ['authenticated', CONTAS.escritorio.email], ['authenticated', CONTAS.chefe.email], ['service_role', null]];
  for (const [papel, email] of papeis) {
    const quem = email || papel;
    for (const o of objetos) {
      ok(await recusa(papel, email, `select * from copias.${o}`) === '42501', `5: ${quem} não lê copias.${o}`);
      ok(await recusa(papel, email, `delete from copias.${o}`) === '42501', `5: ${quem} não apaga em copias.${o}`);
    }
    for (const f of [`copias.guardar('x')`, `copias.fotografar('manual', 'x')`, 'copias.semanal()', 'copias.limpar()', 'copias.lista()', 'copias.mudancas(1)', `copias.repor(1, 'pedidos', '${PED(1)}')`, 'copias.repor_tudo(1)', 'copias.ler_ficheiro()', `copias.escrever('pedidos', '{}')`, 'copias.partes(1)'])
      ok(await recusa(papel, email, `select ${f}`) === '42501', `5: ${quem} não corre ${f}`);
  }
  ok((await bd.json(`select p.proname from pg_proc p cross join unnest(array['anon', 'authenticated', 'service_role']) r where p.pronamespace = 'copias'::regnamespace and (has_function_privilege(r, p.oid, 'execute') or has_schema_privilege(r, 'copias', 'usage'))`)).length === 0, '5: nenhuma função do esquema copias está aberta à API');
  const DOADMIN = ['copia_computador_estado()', 'copia_computador_comecar()', 'copia_computador_parte(1, 1)', 'copia_computador_feita(1)'];
  ok(igual((await bd.json(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'copia%' order by 1`)).map((x) => x.proname), DOADMIN.map((f) => f.replace(/\(.*/, '')).sort()), '5: em public só há as quatro funções da página');
  const nCopias = await conta('copias.copias');
  for (const [papel, email] of papeis.filter((x) => x[1] !== CONTAS.chefe.email)) for (const f of DOADMIN) ok(await recusa(papel, email, `select public.${f}`) === '42501', `5: ${email || papel} não corre ${f}`);
  ok(await recusa('authenticated', CONTAS.intruso.email, 'select public.copia_computador_comecar()') === '42501', '5: uma conta fora de colaboradores também não');
  ok(await conta('copias.copias') === nCopias && await conta('copias.descargas') === 0, '5: e nenhuma tentativa deixou cópias nem marcas');
  ok(await recusa('authenticated', CONTAS.chefe.email, `select public.copia_computador_parte(${await ultima('semanal')}, 1)`) === 'P0001', '5: nem o Admin lê pela API uma cópia da semana, só a que tirou para o computador');

  // ---------- 6. O ficheiro do computador ----------
  const A = await entrar(CONTAS.chefe);
  ok(/Ainda não há nenhuma cópia/.test(await aviso(A.page) || ''), '6: sem nenhuma cópia no computador, o Admin vê o aviso em Hoje', await aviso(A.page));
  ok(/dados de clientes/.test(await aviso(A.page) || '') && /pasta privada/.test(await aviso(A.page) || ''), '6: o aviso lembra os dados de clientes e a pasta privada');
  await A.page.evaluate(() => document.getElementById('tab-prazos').click());
  ok(await cartao(A.page) === true && /Ainda não há nenhuma cópia num computador/.test(await A.page.textContent('#copUltima')), '6: Definições tem o cartão, a dizer que ainda não há cópia');
  ok((await A.page.textContent('#copia .btn')) === 'Guardar uma cópia neste computador' && /dados de clientes.*pasta privada/.test(await A.page.textContent('#copia .hint')), '6: o botão e o lembrete da pasta privada');
  stub.limpa();
  const [desc] = await Promise.all([A.page.waitForEvent('download', { timeout: 30000 }), A.page.click('#copia .btn')]);
  const nome = desc.suggestedFilename(), ficheiro = path.join(pasta, 'copia.json');
  await desc.saveAs(ficheiro);
  // O browser não diz à página se a pessoa cancelou o descarregamento: pergunta-se, e só o «Sim» conta.
  await A.page.waitForSelector('#copia .cop-perg', { state: 'visible', timeout: 5000 }).catch(() => {});
  ok(/^O ficheiro ficou guardado\?/.test(await A.page.textContent('#copia .cop-perg').catch(() => '')) && await A.page.evaluate(() => !!document.activeElement.closest('#copia .cop-perg')), '6: depois de descarregar, o cartão pergunta «O ficheiro ficou guardado?», com o foco lá', await A.page.textContent('#copia'));
  await espera(300);
  ok(await conta('copias.descargas') === 0 && chamadas('copia_computador_feita').length === 0 && /Ainda não há nenhuma cópia num computador/.test(await A.page.textContent('#copUltima')), '6: antes da resposta, nada fica dado como guardado');
  await responde(A.page, '#copia', 'Sim');
  const dia = await A.page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  ok(nome === `registo-mdm-copia-${dia}.json`, '6: um só ficheiro JSON, com a data no nome', nome);
  await ateQue(async () => (await conta('copias.descargas')) > 0);
  ok(chamadas('copia_computador_parte').length > 1, '6: a cópia desce em várias partes', chamadas('copia_computador_parte').length);
  ok(/^Cópia guardada: .*pasta privada\.$/.test(await A.page.textContent('#toast')), '6: a mensagem diz o nome do ficheiro e o que fazer com ele', await A.page.textContent('#toast'));
  ok(/^Última cópia num computador: \d\d\/\d\d \d\d:\d\d\.$/.test(await A.page.textContent('#copUltima')), '6: o cartão diz quando foi a última', await A.page.textContent('#copUltima'));
  ok(await aviso(A.page) === null, '6: o aviso em Hoje sai depois de guardar');
  ok(A.ctx.erros.length === 0, '6: sem erros na página', A.ctx.erros);
  await A.ctx.close();
  const cComp = await ultima('computador'), noFicheiro = todas.filter((t) => t !== 'agenda_links');
  const bruto = fs.readFileSync(ficheiro, 'utf8'), json = JSON.parse(bruto);
  ok(json.formato === 'registo-copia-1' && json.dados.length === json.linhas && igual(json.tabelas.map((t) => t.tabela).sort(), noFicheiro), '6: o ficheiro é um JSON válido, com todas as tabelas (menos as ligações dos clientes) e todas as linhas', json.tabelas.map((t) => t.tabela));
  ok(!/resumo-de-teste|acesso-de-teste|renovacao-de-teste/.test(bruto) && igual(json.fora, [...FORA, 'agenda_links'].sort()), '6: sem segredos dentro, e o cabeçalho diz o que ficou de fora', json.fora);
  const codigos = (await bd.json('select ical_token as c from public.tecnicos union select token from public.agenda_links')).map((x) => x.c);
  ok(codigos.length >= 3 && codigos.every((c) => !bruto.includes(c)) && !/ical_token|marcar\/\?t=[0-9a-f]/.test(bruto), '6: nem os códigos dos calendários nem as ligações dos clientes, nem dentro dos textos enviados', codigos.filter((c) => bruto.includes(c)));
  ok(bruto.includes('marcar/?t=(ligação retirada da cópia)'), '6: o texto enviado fica, com a ligação tirada');
  ok((await q(`select bool_and(c.linha ? 'ical_token') from copias.tabelas t cross join unnest(t.resumos) u(r) join copias.conteudo c on c.resumo = u.r where t.tabela = 'tecnicos' and t.copia = ${await ultima('semanal')}`)) === 't', '6: as cópias de dentro da base continuam a tê-los');
  ok(await conta(`copias.mudancas(${cComp})`) === 0, '6: nada mudou na base desde a cópia (a comparação que se segue é justa)');

  // Uma base nova: os SQL de produção, sem dados.
  await q(`drop database if exists ${VAZIA} with (force)`, 'postgres'); await q(`create database ${VAZIA}`, 'postgres');
  for (const f of [path.join(W, 'tests/registo/supabase-shim.sql'), ...bd.SQL_PRODUCAO]) bd.sqlFicheiro(f, VAZIA);
  // O \copy é o que está escrito em REPOR.md, só com o caminho do ficheiro trocado.
  const COPY = /^\\copy .*$/m.exec(REPOR)[0];
  const poe = (f) => q(`truncate copias.ficheiro;\n\\encoding UTF8\n${COPY.replace(/'C:[^']*'/, `'${f}'`)}`, VAZIA);
  e = await erroDe('select copias.ler_ficheiro()', VAZIA);
  ok(e && /Falta pôr o ficheiro/.test(e.message), '6: sem o \\copy, diz o que falta', e);
  const mau = path.join(pasta, 'mau.json');
  fs.writeFileSync(mau, bruto.replace('"cliente": "Cliente Fictício 5"', '"cliente": "Cliente Trocado"')); await poe(mau);
  e = await erroDe('select copias.ler_ficheiro()', VAZIA);
  ok(e && /não está inteiro ou foi mudado \(pedidos\)/.test(e.message), '6: um ficheiro mudado à mão é recusado, e diz em que tabela', e);
  fs.writeFileSync(mau, bruto.slice(0, Math.floor(bruto.length * 0.7))); await poe(mau);
  e = await erroDe('select copias.ler_ficheiro()', VAZIA);
  ok(e && /devia ter \d+ linhas/.test(e.message), '6: um ficheiro cortado é recusado', e);
  fs.writeFileSync(mau, 'Pedido;Cliente\n1;2\n'); await poe(mau);
  e = await erroDe('select copias.ler_ficheiro()', VAZIA);
  ok(e && /não é uma cópia do registo/.test(e.message), '6: outro ficheiro qualquer é recusado', e);
  ok(await q('select count(*) from copias.copias', VAZIA) === '0', '6: e nenhum deles deixou uma cópia a meio');
  await poe(ficheiro);
  msg = await q('select copias.ler_ficheiro()', VAZIA);
  ok(/é a cópia (\d+), com \d+ linhas/.test(msg), '6: o ficheiro certo lê-se e confere-se', msg);
  const cFich = Number(/cópia (\d+)/.exec(msg)[1]);
  // O projeto perdeu-se dez dias depois da cópia.
  await q(`update copias.copias set em = now() - interval '10 days' where id = ${cFich}`, VAZIA);
  const res = await bd.json(`select * from copias.repor_tudo(${cFich})`, VAZIA);
  ok(res.length === noFicheiro.length && res.every((r) => r.igual && r.na_copia === r.na_base), '6: repor tudo diz que ficou igual em todas as tabelas', res.filter((r) => !r.igual));
  // As únicas diferenças: o código do calendário (novo), a ligação tirada do texto e as datas dos seguimentos, que recomeçam a
  // contar de hoje (com a próxima ação que o motor escreveu). Cada uma confere-se à parte, a seguir.
  const MUDA = { tecnicos: ['ical_token'], seguimentos: ['ancora', 'devido_em', 'rascunho'] };
  for (const t of noFicheiro) {
    let a = await linhas(t, 'registo', MUDA[t]), b = await linhas(t, VAZIA, MUDA[t]);
    if (t === 'pedidos') { const fora = (l) => l.filter((x) => JSON.parse(x).id !== CALADOS[0]); a = fora(a); b = fora(b); }
    ok(a.length > 0 && igual(a, b), `6: ${t}: a base reposta é igual, linha a linha`, [a.length, b.length]);
  }
  const semTok = `select id, regexp_replace(rascunho, '[0-9a-f]{64}', '(ligação retirada da cópia)') as r from public.seguimentos order by id`;
  ok(igual(await bd.json(semTok), await bd.json(semTok, VAZIA)), '6: os textos dos seguimentos voltam iguais, só sem a ligação');
  ok(await conta('public.agenda_links') > 0 && await q('select count(*) from public.agenda_links', VAZIA) === '0', '6: as ligações dos clientes não voltam: a página faz outras');
  const novoTok = await q('select ical_token from public.tecnicos limit 1', VAZIA);
  ok(/^[0-9a-f]{64}$/.test(novoTok) && !codigos.includes(novoTok), '6: cada técnico fica com um endereço de calendário novo');
  ok(await q('select (select count(*) from public.segredos) + (select count(*) from public.faturacao_ligacao)', VAZIA) === '0', '6: os segredos não vão: põem-se outra vez à mão');
  ok(await q(`select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'O' and tgrelid::regclass::text not like 'cron%'`, VAZIA) === '0', '6: os gatilhos ficam ligados outra vez');
  for (const t of ['eventos', 'seguimentos', 'marcacoes', 'ausencias', 'contrato_visitas']) {
    const max = Number(await q(`select max(id) from public.${t}`, VAZIA)), seg = Number(await q(`select nextval(pg_get_serial_sequence('public.${t}', 'id'))`, VAZIA));
    ok(seg === max + 1, `6: a sequência de ${t} continua a seguir à última linha`, [max, seg]);
  }
  // Os seguimentos recomeçam a contar de hoje (só mudam as datas de onde se conta; as de envio são as da cópia, já comparadas).
  const diaUtil = async (n, b = VAZIA) => q(`select public.seg_dia_envio(public.seg_hoje() + ${n}, true)`, b);
  const prox = async (id, b = VAZIA) => (await bd.json(`select tipo, devido::text as devido from public.seg_proximo('${id}')`, b))[0] || {};
  for (const id of CALADOS) { const p = await prox(id); ok(p.tipo === 'perdido' && p.devido === await diaUtil(7), '6: um orçamento à beira de se perder espera outra vez 7 dias, a contar de hoje', [id, p, await diaUtil(7)]); }
  for (const id of ATRASADOS.slice(0, 2)) { const p = await prox(id); ok(p.tipo === 'passo' && p.devido === await diaUtil(3), '6: um seguimento que já ia em atraso fica à distância de sempre, a contar de hoje', [id, p]); }
  const pf = await prox(FATURA), diasF = await diaUtil(-33 + 10 + 30);
  ok(pf.tipo === 'passo' && pf.devido === diasF, '6: o lembrete da fatura anda para a frente os dias que passaram desde a cópia', [pf, diasF]);
  ok(await q(`select devido_em from public.seguimentos where pedido_id = '${RASCUNHO}'`, VAZIA) === await diaUtil(0), '6: um rascunho por enviar há dias fica para hoje');
  const acao = (await bd.json(`select dados ->> 'proximaAcao' as a, dados ->> 'dataProximaAcao' as d from public.pedidos where id = '${CALADOS[0]}'`, VAZIA))[0];
  ok(acao.d === await diaUtil(7) && acao.a === `Aguardar resposta; sem resposta fica perdido a ${acao.d.slice(8)}/${acao.d.slice(5, 7)}`, '6: e a próxima ação que o motor tinha escrito diz a data nova', acao);
  // A primeira tarefa diária no projeto reposto, hoje e no dia útil seguinte. Corre numa transação que volta atrás.
  const motor = async (d) => JSON.parse((await q(`begin; select public.seg_diario('${d}'); rollback;`, VAZIA)).split('\n').pop());
  let mo = await motor(await q('select public.seg_hoje()', VAZIA));
  ok(mo.perdidos === 0 && mo.rascunhos === 0, '6: a tarefa de hoje, no projeto reposto, não perde pedidos nem faz rascunhos', mo);
  mo = await motor(await diaUtil(1));
  ok(mo.perdidos === 0, '6: a do dia útil seguinte também não perde nenhum', mo);
  ok(await q(`begin; select public.seg_diario('${await diaUtil(1)}'); select count(*) from public.seguimentos where estado = 'pendente' and fechado_em is null and criado_em = now() and devido_em < '${await diaUtil(1)}'; rollback;`, VAZIA).then((x) => x.split('\n').pop()) === '0', '6: nem faz rascunhos já atrasados');
  mo = await motor(await diaUtil(7));
  ok(mo.perdidos === 3, '6: e o motor continua a trabalhar: sem resposta, perdem-se ao fim da espera', mo);
  await como('authenticated', CONTAS.escritorio.email, `select 1`); // a base de origem continua a responder
  ok(/^\d+$/.test((await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.escritorio.email}"}'; select public.guardar_pedido('PED9000_2026', '{"estado":"novo","cliente":"Depois"}', 0, 'criado'); commit;`, { bd: VAZIA })).trim()), '6: na base reposta o escritório entra e grava como sempre');
  ok(await q(`select count(*) from public.seguimentos where pedido_id = 'PED9000_2026'`, VAZIA) === '1', '6: e o motor de seguimentos volta a trabalhar');
  e = await erroDe(`select * from copias.repor_tudo(${cFich})`, VAZIA);
  ok(e && /já tem dados \(.*pedidos/.test(e.message), '6: repor tudo recusa uma base com dados', e);
  e = await erroDe(`select * from copias.repor_tudo(${cComp})`);
  ok(e && /já tem dados/.test(e.message), '6: e a base de trabalho também está protegida', e);

  // ---------- 7. Repor um pedido ----------
  await q(`select copias.guardar('antes do engano')`);
  const c7 = await ultima('manual'), id = PED(2);
  const DEPENDE = { seguimentos: 'pedido_id', marcacoes: 'pedido_id', agenda_links: 'pedido_id', contrato_visitas: 'pedido_id', mensagens_whatsapp: 'pedido_id', orcamento_calculo: 'pedido_id' };
  const retrato = async (n = id) => { const o = {}; for (const [t, c] of Object.entries(DEPENDE)) o[t] = (await bd.json(`select to_jsonb(x.*)::text as l from public.${t} x where ${c} = '${n}'`)).map((x) => x.l).sort(); return o; };
  const pedido = async (n = id) => (await bd.json(`select dados::text as dados, versao from public.pedidos where id = '${n}'`))[0];
  const antes7 = await retrato(), ped7 = await pedido(), totais = async () => q(`select (select count(*) from public.seguimentos) || '/' || (select count(*) from public.marcacoes) || '/' || (select count(*) from public.agenda_links)`);
  const tot7 = await totais();
  ok(Object.values(antes7).every((x) => x.length > 0), '7: o pedido da prova tem seguimentos, marcação, ligação, visita de contrato, mensagem e cálculo', antes7);
  await como('authenticated', CONTAS.escritorio.email, `select public.apagar_pedido('${id}')`);
  ok(!(await pedido()) && (await retrato()).marcacoes.length === 0, '7: o escritório apaga o pedido e vão com ele as marcações');
  let mud = await bd.json(`select * from copias.mudancas(${c7})`);
  ok(mud.some((m) => m.tabela === 'pedidos' && m.chave === id && m.mudanca === 'apagada') && mud.some((m) => m.tabela === 'marcacoes' && m.mudanca === 'apagada')
    && mud.some((m) => m.tabela === 'contrato_visitas' && m.mudanca === 'mudada' && /pedido_id: .* passou a \(vazio\)/.test(m.detalhe)) && !mud.some((m) => m.chave === PED(1) && m.tabela === 'pedidos'), '7: ver o que mudou mostra o pedido apagado e o que foi com ele, e só isso', mud);
  const evAntes = await conta(`public.eventos where pedido_id = '${id}'`);
  msg = await q(`select copias.repor(${c7}, 'pedidos', '${id}')`);
  ok(msg.startsWith(`${id} reposto como estava na cópia ${c7}`), '7: repor diz o que fez', msg);
  ok((await pedido()).dados === ped7.dados, '7: o pedido volta igual');
  ok((await pedido()).versao > ped7.versao, '7: com a versão mais alta: um aparelho com uma cópia velha não grava por cima', [(await pedido()).versao, ped7.versao]);
  ok(igual(await retrato(), antes7), '7: e tudo o que estava ligado a ele volta igual', [antes7, await retrato()]);
  ok(await totais() === tot7, '7: sem seguimentos, marcações nem ligações a mais', [await totais(), tot7]);
  ok(await conta(`public.eventos where pedido_id = '${id}'`) === evAntes + 1 && await conta(`public.eventos where pedido_id = '${id}' and texto like 'Pedido reposto%'`) === 1, '7: fica um só evento, a dizer que foi reposto');
  ok(await conta(`copias.copias where tipo = 'reposicao'`) === 1, '7: antes de mexer guardou-se uma cópia do estado que havia');
  ok(/nada mudou/.test(await q(`select copias.repor(${c7}, 'clientes', (select min(id) from public.clientes))`)), '7: repor o que está igual não faz nada');
  ok(await q(`select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'O'`) === '0', '7: os gatilhos dos pedidos ficam ligados');

  const evDepois = await conta('public.eventos');
  ok(/nada mudou/.test(await q(`select copias.repor(${c7}, 'pedidos', '${id}')`)) && await conta('public.eventos') === evDepois, '7: repor outra vez o mesmo pedido não faz nada, nem deixa outro evento');
  ok(await conta(`copias.mudancas(${c7}) where tabela <> 'eventos'`) === 0, '7: e ver o que mudou já não mostra nada além dos eventos');

  // Um pedido mudado por engano, e uma alteração velha de um aparelho sem rede. Ao passar a perdido, os gatilhos fecham
  // os seguimentos e cancelam a marcação futura: tudo isso tem de voltar, senão o pedido ficava aberto e esquecido.
  const id3 = PED(3), ped3 = await pedido(id3), lig3 = await retrato(id3);
  ok(lig3.marcacoes.length === 1 && /"estado": "marcada"/.test(lig3.marcacoes[0]) && lig3.seguimentos.some((x) => /"fechado_em": null/.test(x)), '7: a prova tem um seguimento a correr e uma marcação futura', lig3);
  await bd.sql(`update public.pedidos set dados = dados || '{"valor": 1, "estado": "perdido"}', versao = versao + 1 where id = '${id3}'`);
  const est3 = await retrato(id3);
  ok(/"estado": "cancelada"/.test(est3.marcacoes[0]) && !est3.seguimentos.some((x) => /"fechado_em": null/.test(x)), '7: o engano fechou os seguimentos e cancelou a marcação', est3);
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, inicio, fim, notas) values ('${id3}', 'visita', now() + interval '90 days', now() + interval '90 days 1 hour', 'marcada depois da cópia')`);
  const vMau = (await pedido(id3)).versao;
  mud = await bd.json(`select * from copias.mudancas(${c7}, 'pedidos') where chave = '${id3}'`);
  ok(mud.length === 1 && mud[0].mudanca === 'mudada' && /dados\.estado: espera_cliente passou a perdido/.test(mud[0].detalhe) && /dados\.valor: 1000 passou a 1/.test(mud[0].detalhe), '7: ver o que mudou diz o campo, o valor antigo e o novo', mud);
  await q(`select copias.repor(${c7}, 'pedidos', '${id3}')`);
  ok((await pedido(id3)).dados === ped3.dados && (await pedido(id3)).versao > vMau, '7: um pedido mudado volta ao que era, com a versão a subir');
  const volta3 = await retrato(id3);
  // Os seguimentos voltam como estavam, menos o dia de onde se conta, que passa a ser hoje.
  const semAnc = (xs) => xs.map((x) => { const o = JSON.parse(x); delete o.ancora; return o; });
  ok(igual(semAnc(volta3.seguimentos), semAnc(lig3.seguimentos)) && volta3.marcacoes.includes(lig3.marcacoes[0]), '7: com os seguimentos outra vez a correr e a marcação de pé', volta3);
  ok(JSON.parse(volta3.seguimentos[0]).ancora === await q('select public.seg_hoje()'), '7: e a contar de hoje', volta3.seguimentos);
  ok(volta3.marcacoes.length === 2, '7: o que nasceu depois da cópia não se apaga', volta3.marcacoes);
  // A tarefa da manhã pode preparar o rascunho seguinte do mesmo ciclo (é o que se quer), mas não abre outro.
  const ciclos = () => q(`select string_agg(distinct sequencia || ciclo || (fechado_em is null), ',') from public.seguimentos where pedido_id = '${id3}'`);
  const cic3 = await ciclos(); await bd.sql('select public.seg_diario()');
  ok(cic3 === 'C1true' && await ciclos() === cic3, '7: e a tarefa da manhã continua no mesmo ciclo', [cic3, await ciclos()]);
  ok(/conflito/.test(await como('authenticated', CONTAS.tecnico.email, `select public.guardar_pedido('${id3}', '${JSON.stringify({ estado: 'perdido', criado: JSON.parse(ped3.dados).criado })}', ${vMau}, 'atrasada')`).then(() => '', (x) => x.message)), '7: a alteração atrasada de um aparelho dá conflito, não grava por cima');

  // Outra linha, de outra tabela.
  const cfg = await q(`select valor::text from public.config where chave = 'agenda'`);
  await bd.sql(`delete from public.config where chave = 'agenda'`);
  await q(`select copias.repor(${c7}, 'config', 'agenda')`);
  ok(await q(`select valor::text from public.config where chave = 'agenda'`) === cfg, '7: também se repõe uma linha de outra tabela');

  // O número apagado já é de outro pedido (de quando um número ainda voltava a servir: a base agora recusa-o a quem o pede).
  await como('authenticated', CONTAS.escritorio.email, `select public.apagar_pedido('${id}')`);
  ok(/já foi de um pedido apagado/.test(await como('authenticated', CONTAS.escritorio.email, `select public.guardar_pedido('${id}', '{"estado":"novo","cliente":"x","criado":"2026-12-28T10:00:00.000Z"}', 0, 'criado')`).then(() => '', (x) => x.message)), '7: o número de um pedido apagado já não se dá a outro');
  await bd.sql(`insert into public.pedidos (id, dados) values ('${id}', '{"estado":"novo","cliente":"Cliente Fictício Novo","criado":"2026-12-28T10:00:00.000Z"}')`);
  e = await erroDe(`select copias.repor(${c7}, 'pedidos', '${id}')`);
  ok(e && /outro pedido \(Cliente Fictício Novo\)/.test(e.message), '7: um número que já é de outro pedido não se troca', e);
  ok(JSON.parse((await pedido()).dados).cliente === 'Cliente Fictício Novo', '7: e o pedido novo fica como estava');
  await q(`select copias.repor(${c7}, 'pedidos', '${id}', 'PED0800_2026')`);
  const novo = await retrato('PED0800_2026');
  ok((await pedido('PED0800_2026')).dados === ped7.dados && Object.keys(DEPENDE).every((t) => novo[t].length === antes7[t].length), '7: repõe-se com um número livre, com o que estava ligado a ele', Object.entries(novo).map(([t, l]) => [t, l.length, antes7[t].length]));
  e = await erroDe(`select copias.repor(${c7}, 'pedidos', '${id}', '${id3}')`);
  ok(e && /já existe/.test(e.message), '7: e nunca por cima de um número que existe', e);
  e = await erroDe(`select copias.repor(${c7}, 'pedidos', 'PED7777_2026')`);
  ok(e && /não tem «PED7777_2026»/.test(e.message), '7: um pedido que a cópia não tem dá uma mensagem clara', e);
  e = await erroDe(`select copias.repor(99999, 'pedidos', '${id}')`);
  ok(e && /Não há a cópia 99999/.test(e.message), '7: uma cópia que não existe também', e);

  // Uma mudança em massa: tudo de volta num só comando, com uma só cópia de antes.
  // Com os seguimentos já a contar de hoje, repor não tem datas a acertar: a comparação é exata, letra a letra.
  await q('select copias.recomecar()'); await q(`select copias.guardar('antes da massa')`);
  const cM = await ultima('manual'), rep0 = await conta(`copias.copias where tipo = 'reposicao'`), todos = await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`);
  await bd.sql(`update public.pedidos set dados = dados || '{"dono": "Engano"}'`);
  const n = Number(await q(`select count(copias.repor(${cM}, 'pedidos', chave)) from copias.mudancas(${cM}, 'pedidos') where mudanca = 'mudada'`));
  ok(n > 60 && await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`) === todos, '7: uma mudança em massa volta atrás num só comando', n);
  ok(await conta(`copias.copias where tipo = 'reposicao'`) === rep0 + 1, '7: com uma só cópia do estado de antes');

  // Um pedido «perdido por silêncio» que se repõe não se pode perder outra vez na manhã seguinte.
  const util = async (n) => q(`select public.seg_dia_envio(public.seg_hoje() + ${n}, true)`), pt = (d) => d.split('-').reverse().join('/');
  const PERDIDO = PEDC(701), MEIO = PEDC(702), POR_ENVIAR = PEDC(703), estado = (id) => q(`select dados ->> 'estado' from public.pedidos where id = '${id}'`);
  await bd.sql(calado(PERDIDO, { feitos: 3, acao: ACAO_MOTOR }) + calado(MEIO, { dias: 12, feitos: 1, ultimo: 8 })
    + `insert into public.pedidos (id, dados) values ('${POR_ENVIAR}', '{"cliente":"Cliente Fictício Por Enviar","estado":"novo","prioridade":"P3","criado":"2026-01-05T10:00:00.000Z","historico":[]}');
       update public.seguimentos set devido_em = public.seg_hoje() - 5 where pedido_id = '${POR_ENVIAR}';`);
  await q(`select copias.guardar('antes do motor')`);
  const cP = await ultima('manual'), envios = () => q(`select string_agg(numero || ' ' || enviado_em, ',' order by numero) from public.seguimentos where pedido_id = '${PERDIDO}'`), env0 = await envios();
  await bd.sql(`update public.pedidos set dados = dados || '{"notas":"engano"}' where id in ('${MEIO}', '${POR_ENVIAR}')`);
  msg = await q(`select copias.repor(${cP}, 'pedidos', '${MEIO}')`);
  ok(msg.endsWith(`recomeçam a contar de hoje: o próximo é a ${pt(await util(2))}.`), '7: com seguimentos por fazer, diz o dia do próximo', msg);
  msg = await q(`select copias.repor(${cP}, 'pedidos', '${POR_ENVIAR}')`);
  ok(msg.endsWith('recomeçam a contar de hoje: há um por enviar.') && await q(`select devido_em from public.seguimentos where pedido_id = '${POR_ENVIAR}'`) === await util(0), '7: e um rascunho em atraso fica para hoje', msg);
  await bd.sql(`select public.seg_diario('${await util(1)}')`);
  ok(await estado(PERDIDO) === 'perdido', '7: (preparação) a tarefa da manhã dá o pedido por perdido');
  msg = await q(`select copias.repor(${cP}, 'pedidos', '${PERDIDO}')`);
  ok(await estado(PERDIDO) === 'espera_cliente' && msg.endsWith(`Os seguimentos recomeçam a contar de hoje: sem resposta, fica perdido a ${pt(await util(7))}.`), '7: repor um pedido perdido por silêncio reabre-o, e a resposta diz até quando espera', [msg, pt(await util(7))]);
  ok(await envios() === env0, '7: os dias em que cada mensagem foi enviada não mudam', [env0, await envios()]);
  ok((await pedido(PERDIDO)).dados.includes(`Aguardar resposta; sem resposta fica perdido a ${pt(await util(7)).slice(0, 5)}`), '7: a próxima ação do motor diz a mesma data', (await pedido(PERDIDO)).dados);
  ok(await conta(`public.eventos where pedido_id = '${PERDIDO}' and texto like 'Pedido reposto%recomeçam a contar de hoje'`) === 1, '7: e fica escrito nos eventos');
  ok(/nada mudou/.test(await q(`select copias.repor(${cP}, 'pedidos', '${PERDIDO}')`)), '7: repor outra vez não faz nada');
  await bd.sql(`select public.seg_diario('${await util(1)}')`);
  ok(await estado(PERDIDO) === 'espera_cliente', '7: na manhã seguinte continua aberto', await estado(PERDIDO));
  await bd.sql(`select public.seg_diario('${await util(7)}')`);
  ok(await estado(PERDIDO) === 'perdido', '7: e só se perde quando a espera nova acaba');
  e = await erroDe(`select copias.repor(${cP}, 'pedidos', '${MEIO}', 'NUMERO_LIVRE')`);
  ok(e && /não é um número de pedido/.test(e.message), '7: a palavra por trocar no lugar do número livre não cria um pedido com esse nome', e);

  // Repor muitos pedidos um a um: a cópia de antes do primeiro continua cá, para o desfazer.
  const DOZE = Array.from({ length: 12 }, (_, i) => PEDC(520 + i)), rAntes = await ultima('reposicao');
  await bd.sql(`update public.pedidos set dados = dados || '{"notas":"nota do dia"}' where id = any ('{${DOZE.join(',')}}')`);
  for (const x of DOZE) await q(`select copias.repor(${cP}, 'pedidos', '${x}')`);
  const r1 = Number(await q(`select min(id) from copias.copias where tipo = 'reposicao' and id > ${rAntes || 0}`));
  ok(await conta(`copias.copias where tipo = 'reposicao' and id > ${rAntes || 0}`) === 12, '7: repor 12 pedidos um a um deixa as 12 cópias de antes', r1);
  await q(`select copias.repor(${r1}, 'pedidos', '${DOZE[0]}')`);
  ok(/nota do dia/.test((await pedido(DOZE[0])).dados), '7: e a primeira reposição ainda se desfaz');
  await bd.sql(`update copias.copias set em = now() - interval '31 days' where id = ${r1}; update copias.copias set em = now() - interval '29 days' where id = ${r1 + 1}`);
  await q(`select copias.guardar('para limpar')`);
  ok(await conta(`copias.copias where id = ${r1}`) === 0 && await conta(`copias.copias where id = ${r1 + 1}`) === 1, '7: ao fim de 30 dias saem, antes não');

  // ---------- 8. O aviso em Hoje ----------
  const marca = (dias) => bd.sql(`delete from copias.descargas; insert into copias.descargas (em) values (now() - interval '${dias}')`);
  await marca('6 days 22 hours');
  let X = await entrar(CONTAS.chefe);
  ok(await aviso(X.page) === null, '8: com menos de 7 dias, o Admin não vê aviso nenhum', await aviso(X.page));
  await X.ctx.close();
  await marca('9 days 1 hour');
  for (const c of ['escritorio', 'tecnico']) {
    stub.limpa();
    const { ctx, page } = await entrar(CONTAS[c]);
    ok(await aviso(page) === null && await cartao(page) === false, `8: ${c}: nem aviso nem cartão, mesmo com a cópia atrasada`);
    ok(chamadas('copia_computador').length === 0, `8: ${c}: a página nem pergunta à base`);
    await ctx.close();
  }
  X = await entrar(CONTAS.chefe);
  ok(/tem 9 dias/.test(await aviso(X.page) || ''), '8: ao fim de 7 dias o Admin vê o aviso, com os dias', await aviso(X.page));
  await X.page.click('#rail-hoje');
  ok(await X.page.isVisible('#hjCopia .btn') && await X.page.isVisible('#hjEnv') && await X.page.evaluate(() => !document.querySelector('dialog[open]')), '8: o aviso está em Hoje e não bloqueia nada');
  // Sem rede: diz que precisa dela, e nada fica dado como guardado.
  let desceu = 0; X.page.on('download', () => { desceu++; });
  stub.limpa(); await X.ctx.setOffline(true); await espera(200);
  await X.page.click('#hjCopia .btn');
  ok(/é preciso rede/.test(await X.page.textContent('#toast')), '8: sem rede, diz que precisa de rede', await X.page.textContent('#toast'));
  ok(chamadas('copia_computador').length === 0 && /tem 9 dias/.test(await aviso(X.page) || ''), '8: e o aviso continua lá');
  await X.ctx.setOffline(false); await espera(500);
  // A rede cai a meio: nenhum ficheiro, e a mensagem diz o que fazer.
  await X.ctx.route(/rpc\/copia_computador_parte/, (r) => r.abort('internetdisconnected'));
  await ateQue(() => X.page.isEnabled('#hjCopia .btn'));
  await X.page.click('#hjCopia .btn');
  await ateQue(async () => /falhou a meio/.test(await X.page.textContent('#toast')));
  ok(/falhou a meio e a cópia não ficou guardada/.test(await X.page.textContent('#toast')) && desceu === 0 && /tem 9 dias/.test(await aviso(X.page) || ''), '8: se a rede cair a meio não fica ficheiro nenhum, e o aviso continua', [await X.page.textContent('#toast'), desceu]);
  await X.ctx.unroute(/rpc\/copia_computador_parte/);
  // Um toque resolve.
  await X.page.evaluate(() => window.dispatchEvent(new Event('online'))); await espera(500);
  const [d8] = await Promise.all([X.page.waitForEvent('download', { timeout: 30000 }), X.page.click('#hjCopia .btn')]);
  ok(/^registo-mdm-copia-/.test(d8.suggestedFilename()), '8: um toque no aviso descarrega a cópia');
  // «Não» (o descarregamento foi cancelado): não conta, o aviso fica e dá para repetir.
  await responde(X.page, '#hjCopia', 'Não');
  await espera(300);
  ok(/Esta cópia não conta/.test(await X.page.textContent('#toast')) && /tem 9 dias/.test(await aviso(X.page) || '') && await q(`select max(em) > now() - interval '1 minute' from copias.descargas`) === 'f', '8: com «Não», nada fica dado como guardado e o aviso continua', [await X.page.textContent('#toast'), await aviso(X.page)]);
  await Promise.all([X.page.waitForEvent('download', { timeout: 30000 }), X.page.click('#hjCopia .btn')]);
  await responde(X.page, '#hjCopia', 'Sim');
  await ateQue(async () => (await aviso(X.page)) === null);
  ok(await aviso(X.page) === null && await q(`select max(em) > now() - interval '1 minute' from copias.descargas`) === 't', '8: e o aviso sai, com a data na base');
  // No mesmo aparelho, sem recarregar: sai o Admin e entra o técnico.
  await marca('9 days 1 hour');
  X.page.on('dialog', (d) => d.accept());
  await X.page.evaluate(() => document.getElementById('btnSair').click());
  await entra(X.page, CONTAS.tecnico); await esperaPronto(X.page); await espera(300);
  ok(await aviso(X.page) === null && await cartao(X.page) === false, '8: quem entra a seguir no mesmo aparelho não fica com nada do Admin no ecrã');
  ok(await X.page.evaluate(() => !Object.keys(localStorage).some((k) => /^registo-copia:/.test(k))), '8: e «Sair» apaga a data guardada no aparelho');
  ok(X.ctx.erros.length === 0, '8: sem erros na página', X.ctx.erros);
  await X.ctx.close();

  // Uma cópia grande demora mais do que uma leitura: aos 20 s de espera ainda não desistiu (o relógio da página salta).
  X = await aparelho(); await X.clock.install();
  const lento = await abre(X), lido = lento.waitForResponse(/rpc\/copia_computador_estado/); await entra(lento, CONTAS.chefe); await esperaPronto(lento); await lido; await espera(300);
  let solta; const preso = new Promise((r) => { solta = r; }); let pediu = false;
  await X.route(/rpc\/copia_computador_comecar/, async (r) => { pediu = true; await preso; await r.fallback(); });
  await lento.click('#rail-hoje');
  const descarga = lento.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await lento.click('#hjCopia .btn'); await ateQue(() => pediu);
  ok((await lento.textContent('#hjCopia .btn')) === 'A preparar…' && await lento.isDisabled('#hjCopia .btn'), '8: enquanto prepara, o botão di-lo e não deixa pedir duas vezes');
  await lento.clock.fastForward(20000); await espera(200); solta();
  ok(await descarga !== null, '8: uma cópia que demora 20 s a preparar chega na mesma');
  await X.close();

  // A cópia da semana: nunca correu, ou tem mais de 8 dias. Só para o Admin, em Hoje e no cartão, com o que fazer.
  await marca('1 hour');
  const semanaHa = (d) => bd.sql(d === null ? `delete from copias.copias where tipo = 'semanal'` : `update copias.copias set em = now() - interval '${d}' where tipo = 'semanal'`);
  const comErro = async (corpo) => {
    const ctx = await aparelho();
    if (corpo) await ctx.route(/rpc\/copia_computador_estado/, (r) => r.fulfill({ status: corpo.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: r.request().method() === 'OPTIONS' ? '' : JSON.stringify(corpo.erro) }));
    const page = await abre(ctx), lido = page.waitForResponse((r) => /rpc\/copia_computador_estado/.test(r.url()) && r.request().method() === 'POST', { timeout: 20000 });
    await entra(page, CONTAS.chefe); await esperaPronto(page); await lido; await espera(300);
    return { ctx, page };
  };
  await semanaHa('7 days 20 hours');
  X = await entrar(CONTAS.chefe);
  ok(await semana(X.page) === null && await aviso(X.page) === null, '8: com a cópia da semana em dia, nenhum aviso', await semana(X.page));
  await X.ctx.close();
  await semanaHa('29 days 1 hour');
  X = await entrar(CONTAS.chefe);
  await X.page.click('#rail-hoje');
  ok(/cópia automática dos dados tem 29 dias/.test(await semana(X.page) || '') && /avisa quem trata do registo/.test(await semana(X.page) || '') && await X.page.isVisible('#hjCopiaSem .btn'), '8: a cópia da semana parada há 29 dias avisa-se em Hoje, com o que fazer', await semana(X.page));
  await X.page.evaluate(() => document.getElementById('tab-prazos').click());
  ok(/tem 29 dias/.test(await X.page.textContent('#copia')) && !/Dentro dela fica também/.test(await X.page.textContent('#copia')), '8: e no cartão das Definições', await X.page.textContent('#copia'));
  await X.ctx.close();
  X = await entrar(CONTAS.escritorio);
  ok(await semana(X.page) === null, '8: o escritório não vê o aviso da cópia da semana', await semana(X.page));
  await X.ctx.close();
  await semanaHa(null);
  X = await entrar(CONTAS.chefe);
  ok(/ainda não correu nenhuma vez/.test(await semana(X.page) || '') && /segunda-feira/.test(await semana(X.page) || ''), '8: a cópia da semana que nunca correu também se avisa', await semana(X.page));
  ok(X.ctx.erros.length === 0, '8: sem erros na página', X.ctx.erros);
  await X.ctx.close();
  // Um erro que não é a falta da função: nada se esconde.
  for (const [nome, corpo] of [['403', { status: 403, erro: { code: '42501', message: 'permission denied for schema copias' } }], ['500', { status: 500, erro: { code: 'XX000', message: 'erro interno' } }]]) {
    X = await comErro(corpo);
    ok(/Não consegui ler o estado das cópias/.test(await semana(X.page) || ''), `8: com um erro ${nome}, Hoje diz que não conseguiu ler o estado`, await semana(X.page));
    ok(await cartao(X.page) === true && /Não consegui ler o estado/.test(await X.page.textContent('#copia')) && (await X.page.textContent('#copia .btn')) === 'Guardar uma cópia neste computador', `8: e o cartão continua lá, com o botão (${nome})`, await X.page.textContent('#copia'));
    await X.ctx.close();
  }
  // Com o que se sabia da última leitura: o aviso dos 40 dias não desaparece por causa do erro.
  await marca('40 days 1 hour'); await semanaHa(null);
  X = await entrar(CONTAS.chefe);
  await X.ctx.route(/rpc\/copia_computador_estado/, (r) => r.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"code":"42501","message":"permission denied"}' }));
  const outra = X.page.waitForResponse(/rpc\/copia_computador_estado/, { timeout: 20000 });
  await X.page.reload(); await outra; await espera(400);
  ok(/tem 40 dias/.test(await aviso(X.page) || '') && /Não consegui ler/.test(await semana(X.page) || ''), '8: com um erro, o aviso dos 40 dias sem cópia continua', [await aviso(X.page), await semana(X.page)]);
  await X.ctx.close();

  // ---------- 9. REPOR.md ----------
  await q(`select copias.guardar('para os comandos de REPOR.md')`);
  const c9 = await ultima('manual'), blocos = [...REPOR.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  ok(blocos.length >= 10, '9: REPOR.md tem os comandos', blocos.length);
  ok(blocos.every((b) => b.split(';').filter((x) => x.trim()).length === 1 && !/^\s*--/m.test(b)), '9: um só comando por bloco', blocos.filter((b) => b.split(';').filter((x) => x.trim()).length !== 1));
  ok(blocos.every((b) => !/copias\.(repor|repor_tudo|mudancas)\(\s*\d/.test(b) && !/PED\d{4}/.test(b)), '9: palavras em maiúsculas no lugar dos números: colar sem ler não repõe nada', blocos.filter((b) => /\(\s*\d/.test(b)));
  ok(blocos.filter((b) => /copias\.repor/.test(b)).every((b) => !/limit/i.test(b)) && blocos.filter((b) => /copias\.repor\(/.test(b) && /mudancas/.test(b)).every((b) => /^select count\(copias\.repor\(/.test(b)), '9: a reposição em massa responde com um só número (o corte das 100 linhas do SQL Editor não deixa nenhum por repor)');
  const secao = (t) => (REPOR.split(new RegExp(`^#+ ${t}.*$`, 'm'))[1] || '').split(/^#+ /m)[0];
  ok(/\*\*Atenção:\*\*/.test(secao('Outra linha')) && /'config'/.test(secao('Outra linha')) && !/'config'/.test(secao('2\\. Repor um pedido')), '9: o exemplo da config está à parte, com um aviso');
  // Por trocar, dão erro ou não encontram nada, e nada muda.
  const antes9 = await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`);
  for (const b of blocos.filter((x) => /NUMERO_DA_COPIA/.test(x))) ok(await erroDe(b) !== null, '9: um comando com a palavra por trocar dá erro', b.slice(0, 90));
  ok(await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`) === antes9, '9: e não muda nenhum pedido');
  await bd.sql(`update public.pedidos set dados = dados || '{"dono": "Engano"}'`);
  const total9 = await conta(`copias.mudancas(${c9}, 'pedidos') where mudanca = 'mudada' and detalhe like '%dados.dono:%'`);
  for (const b of blocos.filter((x) => !/repor_tudo/.test(x) && !/cron\./.test(x))) {
    // A consulta ao pg_cron fica de fora (não existe no Postgres de teste), e repor tudo já se provou no ponto 6.
    const c = b.replace(/NUMERO_DA_COPIA/g, String(c9)).replace(/NUMERO_DO_PEDIDO/g, PED(4)).replace(/NUMERO_LIVRE/g, 'PED0990_2026').replace(/CAMPO/g, 'dono').replace(/;$/, '');
    let r = null; e = null;
    try { r = await bd.json(c); } catch (x) { e = { code: x.code, message: x.message }; }
    ok(e === null, '9: o comando de REPOR.md corre', [c.slice(0, 120), e]);
    if (/as repostos/.test(c)) ok(r && r.length === 1 && Number(r[0].repostos) > 60 && Number(r[0].repostos) === total9 - 1, '9: a reposição em massa repõe todos e diz quantos (menos o que já se repôs sozinho)', [r, total9]);
    if (/detalhe like/.test(c) && /as total/.test(c)) ok(r && r.length > 60 && Number(r[0].total) === r.length, '9: a lista diz o total ao lado', r && r[0]);
  }
  ok(await conta(`public.pedidos where dados ->> 'dono' = 'Engano'`) === 0, '9: no fim, nenhum pedido ficou por repor', await conta(`public.pedidos where dados ->> 'dono' = 'Engano'`));
  const fora = path.join(pasta, 'site'), pub = spawnSync('python3', [path.join(W, 'publica.py')], { cwd: W, env: { ...process.env, MDM_OUT: fora }, encoding: 'utf8' });
  const publicados = fs.readdirSync(path.join(fora, 'registo'), { recursive: true }).map(String);
  ok(pub.status === 0 && publicados.includes('index.html') && !publicados.some((f) => /REPOR\.md$|\.sql$/i.test(f)), '9: nem REPOR.md nem o SQL vão para o site', publicados);

  await q(`drop database if exists ${VAZIA} with (force)`, 'postgres');
  fs.rmSync(pasta, { recursive: true, force: true });
  await fim();
} catch (e) { await rebentou(e); }
