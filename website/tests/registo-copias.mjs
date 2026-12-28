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
      Um ficheiro cortado ou mudado é recusado, e repor tudo recusa uma base com dados.
   7. Repor um pedido apagado (com os seguimentos, as marcações, a ligação do cliente, a visita do contrato e as mensagens),
      um mudado, um número que já é de outro pedido e uma mudança em massa; ver o que mudou.
   8. O aviso em Hoje: só ao fim de 7 dias, só ao Admin, e sai depois de guardar. Sem rede (ou com ela a falhar a meio) a
      página di-lo e nada fica dado como guardado. Uma cópia que demora não é cortada aos 12 s das outras leituras.
   9. REPOR.md: os comandos correm tal como estão escritos, e o ficheiro não vai para o site publicado.
   Uso: node website/tests/registo-copias.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { prepara, aparelho, abre, entra, esperaPronto, ok, fim, rebentou, espera, ateQue, stub, bd, W, CONTAS, PED } from './registo/comum.mjs';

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
const linhas = async (t, b) => (await bd.json(`select to_jsonb(x.*)::text as l from public.${t} x`, b)).map((x) => x.l).sort();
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
const cartao = (page) => page.$eval('#copSec', (e) => !e.hidden).catch(() => 'sem o elemento');
const chamadas = (nome) => stub.registo.filter((r) => r.caminho.includes('/rpc/' + nome));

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
}

try {
  await prepara('registo-copias');

  // ---------- 1. A página nova com a base sem copias.sql ----------
  await bd.sql(`drop schema copias cascade;
    do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'copia_computador%' loop execute 'drop function ' || f; end loop; end $$;`);
  {
    const { ctx, page } = await entrar(CONTAS.chefe);
    ok(chamadas('copia_computador_estado').length > 0 && chamadas('copia_computador_estado').every((r) => r.status === 404), '1: a página pergunta à base e a base responde que não tem a função', chamadas('copia_computador_estado'));
    ok(await aviso(page) === null, '1: sem copias.sql, o Admin não vê o aviso em Hoje', await aviso(page));
    await page.evaluate(() => document.getElementById('tab-prazos').click());
    ok(await cartao(page) === false && await page.isVisible('#export .btn'), '1: em Definições não há cartão nem botão, e o resto está lá');
    ok(ctx.erros.length === 0, '1: sem erros na página', ctx.erros);
    ok(await page.$eval('#toast', (t) => t.hidden), '1: sem mensagens de erro no ecrã');
    await ctx.close();
  }
  stub.limpa();
  bd.repoe();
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
  const dia = await A.page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  ok(nome === `registo-mdm-copia-${dia}.json`, '6: um só ficheiro JSON, com a data no nome', nome);
  await ateQue(async () => (await conta('copias.descargas')) > 0);
  ok(chamadas('copia_computador_parte').length > 1, '6: a cópia desce em várias partes', chamadas('copia_computador_parte').length);
  ok(/^Cópia guardada: .*pasta privada\.$/.test(await A.page.textContent('#toast')), '6: a mensagem diz o nome do ficheiro e o que fazer com ele', await A.page.textContent('#toast'));
  ok(/^Última cópia num computador: \d\d\/\d\d \d\d:\d\d\.$/.test(await A.page.textContent('#copUltima')), '6: o cartão diz quando foi a última', await A.page.textContent('#copUltima'));
  ok(await aviso(A.page) === null, '6: o aviso em Hoje sai depois de guardar');
  ok(A.ctx.erros.length === 0, '6: sem erros na página', A.ctx.erros);
  await A.ctx.close();
  const cComp = await ultima('computador');
  const bruto = fs.readFileSync(ficheiro, 'utf8'), json = JSON.parse(bruto);
  ok(json.formato === 'registo-copia-1' && json.dados.length === json.linhas && igual(json.tabelas.map((t) => t.tabela).sort(), todas), '6: o ficheiro é um JSON válido, com todas as tabelas e linhas', json.tabelas);
  ok(!/resumo-de-teste|acesso-de-teste|renovacao-de-teste/.test(bruto) && igual(json.fora, FORA), '6: sem segredos dentro');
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
  const res = await bd.json(`select * from copias.repor_tudo(${cFich})`, VAZIA);
  ok(res.length === todas.length && res.every((r) => r.igual && r.na_copia === r.na_base), '6: repor tudo diz que ficou igual em todas as tabelas', res.filter((r) => !r.igual));
  for (const t of todas) { const a = await linhas(t), b = await linhas(t, VAZIA); ok(igual(a, b), `6: ${t}: a base reposta é igual, linha a linha`, [a.length, b.length]); }
  ok(await q('select (select count(*) from public.segredos) + (select count(*) from public.faturacao_ligacao)', VAZIA) === '0', '6: os segredos não vão: põem-se outra vez à mão');
  ok(await q(`select count(*) from pg_trigger where not tgisinternal and tgenabled <> 'O' and tgrelid::regclass::text not like 'cron%'`, VAZIA) === '0', '6: os gatilhos ficam ligados outra vez');
  for (const t of ['eventos', 'seguimentos', 'marcacoes', 'ausencias', 'contrato_visitas']) {
    const max = Number(await q(`select max(id) from public.${t}`, VAZIA)), seg = Number(await q(`select nextval(pg_get_serial_sequence('public.${t}', 'id'))`, VAZIA));
    ok(seg === max + 1, `6: a sequência de ${t} continua a seguir à última linha`, [max, seg]);
  }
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
  ok(igual(volta3.seguimentos, lig3.seguimentos) && volta3.marcacoes.includes(lig3.marcacoes[0]), '7: com os seguimentos outra vez a correr e a marcação de pé', volta3);
  ok(volta3.marcacoes.length === 2, '7: o que nasceu depois da cópia não se apaga', volta3.marcacoes);
  // A tarefa da manhã pode preparar o rascunho seguinte do mesmo ciclo (é o que se quer), mas não abre outro.
  const ciclos = () => q(`select string_agg(distinct sequencia || ciclo || (fechado_em is null), ',') from public.seguimentos where pedido_id = '${id3}'`);
  const cic3 = await ciclos(); await bd.sql('select public.seg_diario()');
  ok(cic3 === 'C1true' && await ciclos() === cic3, '7: e a tarefa da manhã continua no mesmo ciclo', [cic3, await ciclos()]);
  ok(/conflito/.test(await como('authenticated', CONTAS.tecnico.email, `select public.guardar_pedido('${id3}', '{"estado":"perdido"}', ${vMau}, 'atrasada')`).then(() => '', (x) => x.message)), '7: a alteração atrasada de um aparelho dá conflito, não grava por cima');

  // Outra linha, de outra tabela.
  const cfg = await q(`select valor::text from public.config where chave = 'agenda'`);
  await bd.sql(`delete from public.config where chave = 'agenda'`);
  await q(`select copias.repor(${c7}, 'config', 'agenda')`);
  ok(await q(`select valor::text from public.config where chave = 'agenda'`) === cfg, '7: também se repõe uma linha de outra tabela');

  // O número apagado já é de outro pedido.
  await como('authenticated', CONTAS.escritorio.email, `select public.apagar_pedido('${id}'); select public.guardar_pedido('${id}', '{"estado":"novo","cliente":"Cliente Fictício Novo","criado":"2026-12-28T10:00:00.000Z"}', 0, 'criado')`);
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
  await q(`select copias.guardar('antes da massa')`);
  const cM = await ultima('manual'), rep0 = await conta(`copias.copias where tipo = 'reposicao'`), todos = await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`);
  await bd.sql(`update public.pedidos set dados = dados || '{"dono": "Engano"}'`);
  const n = Number(await q(`select count(copias.repor(${cM}, 'pedidos', chave)) from copias.mudancas(${cM}, 'pedidos') where mudanca = 'mudada'`));
  ok(n > 60 && await q(`select md5(string_agg(id || dados::text, '' order by id)) from public.pedidos`) === todos, '7: uma mudança em massa volta atrás num só comando', n);
  ok(await conta(`copias.copias where tipo = 'reposicao'`) === rep0 + 1, '7: com uma só cópia do estado de antes');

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
  ok(/^registo-mdm-copia-/.test(d8.suggestedFilename()), '8: um toque no aviso guarda a cópia');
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

  // ---------- 9. REPOR.md ----------
  await q(`select copias.guardar('para os comandos de REPOR.md')`);
  const c9 = await ultima('manual'), blocos = [...REPOR.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => !/repor_tudo/.test(b));
  ok(blocos.length >= 4, '9: REPOR.md tem os comandos', blocos.length);
  for (const b of blocos) {
    // Só o número da cópia e o ano do pedido mudam; a consulta ao pg_cron fica de fora (não existe no Postgres de teste).
    const s = b.split('\n').filter((l) => !/cron\./.test(l)).join('\n').replace(/\(12\b/g, `(${c9}`).replace(/PED0004_2026/g, PED(4));
    e = await erroDe(s);
    ok(e === null, '9: o comando de REPOR.md corre', [s.slice(0, 120), e]);
  }
  const fora = path.join(pasta, 'site'), pub = spawnSync('python3', [path.join(W, 'publica.py')], { cwd: W, env: { ...process.env, MDM_OUT: fora }, encoding: 'utf8' });
  const publicados = fs.readdirSync(path.join(fora, 'registo'), { recursive: true }).map(String);
  ok(pub.status === 0 && publicados.includes('index.html') && !publicados.some((f) => /REPOR\.md$|\.sql$/i.test(f)), '9: nem REPOR.md nem o SQL vão para o site', publicados);

  await q(`drop database if exists ${VAZIA} with (force)`, 'postgres');
  fs.rmSync(pasta, { recursive: true, force: true });
  await fim();
} catch (e) { await rebentou(e); }
