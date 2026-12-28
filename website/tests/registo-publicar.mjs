/* Registo: a publicação ensaiada (supabase/PUBLICAR.md). Só Postgres local, sem browser.
   A base começa como a que está no ar (os SQL do commit NO_AR, lidos do git, com os dados inventados da semente) e a suite
   corre as listas que PUBLICAR.md tem:
   1. A lista: leva todos os SQL que mudaram desde NO_AR, copias.sql em primeiro, valores.sql em último, e nenhum ficheiro
      que outro da lista desfaz fica sem voltar a correr (foi o que ia acontecer às datas por confirmar da agenda).
   2. A ida: corre sem erros, duas vezes, e nenhuma linha de nenhuma tabela muda.
   3. No fim, a base é igual à de uma instalação nova: funções, regras, gatilhos, vistas, colunas, índices e direitos.
   4. A volta: os blocos «VOLTAR» e os ficheiros antigos deixam as regras, os gatilhos e as vistas como estavam no ar, e
      os dados iguais.
   Quando esta versão estiver publicada, NO_AR passa a ser o commit dela.
   Uso: node website/tests/registo-publicar.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ok, fim, rebentou, bd, W } from './registo/comum.mjs';

const NO_AR = '881ba1d', RAIZ = path.resolve(W, '..'), SQL = path.join(W, 'registo/supabase'), T = path.join(W, 'tests/registo');
const git = (...a) => execFileSync('git', ['-C', RAIZ, ...a], { encoding: 'utf8', maxBuffer: 64e6 });
const VELHO = path.join(bd.PG_DIR, 'no-ar');
const texto = (f) => fs.readFileSync(path.join(SQL, f), 'utf8');
const lista = (nome) => { const m = new RegExp('```' + nome + '\\n([\\s\\S]*?)```').exec(texto('PUBLICAR.md')); return m ? m[1].trim().split('\n').map((l) => l.trim()) : []; };

const nova = async (nome) => { await bd.sql(`drop database if exists ${nome} with (force)`, { bd: 'postgres' }); await bd.sql(`create database ${nome}`, { bd: 'postgres' }); bd.sqlFicheiro(path.join(T, 'supabase-shim.sql'), nome); };
const linhas = async (q, b) => (await bd.sql(q, { bd: b })).split('\n').filter(Boolean);
const TABELAS = `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`;
const foto = async (tabelas, b) => { const f = {}; for (const t of tabelas) f[t] = (await bd.sql(`select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from (select to_jsonb(t) x from public.${t} t) y`, { bd: b })).trim(); return f; };
const difDados = (a, b) => Object.keys(a).filter((t) => a[t] !== b[t]);
// O catálogo, uma linha por coisa (os textos longos vão em md5, com o nome à vista para se perceber o que falta).
const CATALOGO = {
  funcoes: `select n.nspname || '.' || p.oid::regprocedure::text || ' ' || md5(p.prosrc || coalesce(p.proconfig::text, '') || p.prosecdef::text || p.provolatile::text) || ' ' ||
    coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'copias') order by 1`,
  regras: `select tablename || ' | ' || policyname || ' | ' || cmd || ' | ' || permissive || ' | ' || roles::text || ' | ' || coalesce(qual, '') || ' | ' || coalesce(with_check, '') from pg_policies where schemaname in ('public', 'copias') order by 1`,
  gatilhos: `select replace(pg_get_triggerdef(t.oid), E'\\n', ' ') || ' ' || t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal and c.relnamespace = 'public'::regnamespace order by 1`,
  vistas: `select c.relname || ' ' || md5(pg_get_viewdef(c.oid)) || ' ' || coalesce(c.reloptions::text, '') from pg_class c where c.relkind = 'v' and c.relnamespace = 'public'::regnamespace order by 1`,
  colunas: `select table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') from information_schema.columns where table_schema in ('public', 'copias') order by 1`,
  indices: `select indexdef from pg_indexes where schemaname in ('public', 'copias') order by 1`,
  direitos: `select c.relnamespace::regnamespace || '.' || c.relname || ' ' || c.relrowsecurity::text || ' ' || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(c.relacl) a), '') from pg_class c where c.relkind in ('r', 'v') and c.relnamespace::regnamespace::text in ('public', 'copias') order by 1`,
};
const catalogo = async (b) => { const c = {}; for (const k of Object.keys(CATALOGO)) c[k] = await linhas(CATALOGO[k], b); return c; };
const menos = (a, b) => a.filter((x) => !b.includes(x)).map((x) => x.slice(0, 160));
const corre = (ficheiros, pasta, b) => { for (const f of ficheiros) { try { bd.sqlFicheiro(path.join(pasta, f), b); } catch (e) { return `${f}: ${String(e.stderr || e.message).slice(0, 300)}`; } } return null; };

try {
  bd.arranca();
  const ordem = bd.SQL_PRODUCAO.map((f) => path.basename(f));
  const antigos = git('ls-tree', '--name-only', NO_AR, 'website/registo/supabase/').trim().split('\n').map((f) => path.basename(f)).filter((f) => f.endsWith('.sql'));
  fs.rmSync(VELHO, { recursive: true, force: true }); fs.mkdirSync(VELHO, { recursive: true });
  for (const f of antigos) fs.writeFileSync(path.join(VELHO, f), git('show', `${NO_AR}:website/registo/supabase/${f}`));
  const noAr = ordem.filter((f) => antigos.includes(f)), ida = lista('ordem'), regresso = lista('voltar');

  // ---------- 1. A lista ----------
  const mudaram = ordem.filter((f) => !antigos.includes(f) || texto(f) !== fs.readFileSync(path.join(VELHO, f), 'utf8'));
  ok(mudaram.length > 0 && mudaram.every((f) => ida.includes(f)), '1: PUBLICAR.md leva todos os SQL que mudaram desde o que está no ar', mudaram.filter((f) => !ida.includes(f)));
  ok(ida[0] === 'copias.sql' && ida.at(-1) === 'valores.sql' && new Set(ida).size === ida.length && ida.every((f) => ordem.includes(f)), '1: as cópias em primeiro, os valores em último, sem repetidos', ida);
  const resto = ida.filter((f) => f !== 'copias.sql');
  ok(JSON.stringify(resto) === JSON.stringify(ordem.filter((f) => resto.includes(f))), '1: e os outros pela ordem de sempre', resto);

  // ---------- 2. A ida ----------
  await nova('publicar');
  ok(!corre(noAr, VELHO, 'publicar'), '2: a base como está no ar');
  bd.sqlFicheiro(path.join(T, 'semente.sql'), 'publicar');
  const antesCat = await catalogo('publicar'), tabelas = await linhas(TABELAS, 'publicar'), antes = await foto(tabelas, 'publicar');
  for (const volta of [1, 2]) {
    let erro = corre(ida.slice(0, 1), SQL, 'publicar');
    if (volta === 1) ok(/guardada e conferida/.test(await bd.sql(`select copias.guardar('antes de publicar')`, { bd: 'publicar' })), '2: a cópia antes de publicar fica guardada e conferida');
    erro = erro || corre(ida.slice(1), SQL, 'publicar');
    ok(!erro, `2: a lista corre sem erros (volta ${volta})`, erro);
    ok(!difDados(antes, await foto(tabelas, 'publicar')).length, `2: e nenhuma linha muda (volta ${volta})`, difDados(antes, await foto(tabelas, 'publicar')));
  }
  ok((await linhas('select * from copias.mudancas((select max(id) from copias.copias))', 'publicar')).length === 0, '2: a cópia também diz que nada mudou');

  // ---------- 3. Igual a uma instalação nova ----------
  await nova('nova'); corre(ordem, SQL, 'nova');
  const depois = await catalogo('publicar'), limpa = await catalogo('nova');
  for (const k of Object.keys(CATALOGO)) ok(limpa[k].length > 0 && !menos(limpa[k], depois[k]).length && !menos(depois[k], limpa[k]).length, `3: ${k}: iguais aos de uma instalação nova`, { falta: menos(limpa[k], depois[k]), aMais: menos(depois[k], limpa[k]) });

  // ---------- 4. A volta ----------
  for (const f of ['valores.sql', 'fluxo.sql']) {
    const b = /-- VOLTAR \(início\)\n([\s\S]*?)-- VOLTAR \(fim\)/.exec(texto(f)); let erro = b ? null : 'sem bloco VOLTAR';
    if (b) { try { await bd.sql(b[1], { bd: 'publicar' }); } catch (e) { erro = e.message; } }
    ok(!erro, `4: o bloco «VOLTAR» de ${f} corre`, erro);
  }
  ok(mudaram.filter((f) => antigos.includes(f)).every((f) => regresso.includes(f)) && regresso.every((f) => antigos.includes(f)), '4: PUBLICAR.md leva os ficheiros antigos todos', regresso);
  const erroVolta = corre(regresso, VELHO, 'publicar'); ok(!erroVolta, '4: os ficheiros antigos correm', erroVolta);
  const voltou = await catalogo('publicar');
  for (const k of ['regras', 'gatilhos', 'vistas', 'colunas']) ok(!menos(antesCat[k], voltou[k]).length, `4: ${k}: as de antes estão todas de volta`, menos(antesCat[k], voltou[k]));
  // Do que é novo só pode ficar o que PUBLICAR.md diz: as cópias e o sinal do tempo real, que não mudam o que ninguém lê ou grava.
  const sobra = [...menos(voltou.regras, antesCat.regras), ...menos(voltou.gatilhos, antesCat.gatilhos)].filter((x) => !/(pedidos|clientes)_sinal/.test(x));
  ok(!sobra.length, '4: e nenhuma regra nem gatilho novo fica a mandar', sobra);
  const funcoes = menos(antesCat.funcoes, voltou.funcoes).filter((x) => !/guardar_pedido\(/.test(x));
  ok(!funcoes.length, '4: as funções de antes também (guardar_pedido fica a nova, como valores.sql avisa)', funcoes);
  ok(!difDados(antes, await foto(tabelas, 'publicar')).length, '4: e os dados iguais');
} catch (e) { rebentou(e); } finally { await fim(); }
