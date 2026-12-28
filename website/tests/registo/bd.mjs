/* Base de dados local dos testes de browser do registo (Postgres 16, só para testes, fora do repositório).

   - Cria um cluster novo em MDM_PG_DIR (por omissão /var/tmp/mdm-registo-pg), ouve só em 127.0.0.1, porta MDM_PG_PORT
     (por omissão 54329), com entrada sem palavra-passe («trust»): não há credenciais em lado nenhum.
   - O Postgres recusa correr como root. Como root (este contentor), os programas do servidor correm como o utilizador
     «postgres» (ou «nobody», se não houver), com runuser; como outro utilizador (o GitHub Actions), correm como ele.
   - Carrega a base «registo_modelo»: supabase-shim.sql, os SQL de produção pela ordem do LEIA-ME (migracao, papeis,
     painel, seguimentos, agenda, contratos, orcamento-calculo, relatorios, faturacao, site, whatsapp) e a semente inventada (semente.sql). Cada suite começa com uma
     cópia limpa, «registo», feita a partir do modelo (CREATE DATABASE ... TEMPLATE), por isso as suites não dependem
     umas das outras.
   - sql() corre um comando com o psql (o cliente de linha de comandos, sem módulos do npm) e devolve o texto. O stub
     do Supabase (stub-supabase.mjs) usa-o para cada pedido da página.

   Uso direto (o correr.sh faz isto):
     node website/tests/registo/bd.mjs arranca   cria (se preciso) e liga o servidor, e refaz o modelo
     node website/tests/registo/bd.mjs para      desliga o servidor e apaga a pasta */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const W = path.resolve(AQUI, '../..');
export const PG_DIR = process.env.MDM_PG_DIR || '/var/tmp/mdm-registo-pg';
export const PG_PORT = Number(process.env.MDM_PG_PORT || 54329);
const DADOS = path.join(PG_DIR, 'dados');
const LOG = path.join(PG_DIR, 'servidor.log');

// Os SQL de produção, pela ordem dos cabeçalhos de cada um (agenda.sql precisa de seguimentos.sql; contratos.sql precisa
// de papeis.sql, seguimentos.sql e agenda.sql; orcamento-calculo.sql precisa de papeis.sql; whatsapp.sql precisa de site.sql; valores.sql corre sempre no fim).
export const SQL_PRODUCAO = ['migracao.sql', 'papeis.sql', 'painel.sql', 'seguimentos.sql', 'agenda.sql', 'agenda-provisoria.sql', 'contratos.sql', 'orcamento-calculo.sql', 'relatorios.sql', 'faturacao.sql', 'site.sql', 'whatsapp.sql', 'apagar.sql', 'fluxo.sql', 'copias.sql', 'valores.sql']
  .map((f) => path.join(W, 'registo/supabase', f));

function pgBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  try { const d = execFileSync('pg_config', ['--bindir'], { encoding: 'utf8' }).trim(); if (fs.existsSync(path.join(d, 'initdb'))) return d; } catch (e) { /* sem pg_config */ }
  const raiz = '/usr/lib/postgresql';
  if (fs.existsSync(raiz)) {
    const v = fs.readdirSync(raiz).filter((x) => fs.existsSync(path.join(raiz, x, 'bin/initdb'))).sort((a, b) => Number(b) - Number(a));
    if (v.length) return path.join(raiz, v[0], 'bin');
  }
  throw new Error('Não encontro o Postgres (initdb). Defina PG_BIN com a pasta dos programas do servidor.');
}

const souRoot = typeof process.getuid === 'function' && process.getuid() === 0;
function utilizadorServidor() {
  for (const u of ['postgres', 'nobody']) { try { execFileSync('id', ['-u', u], { stdio: 'ignore' }); return u; } catch (e) { /* não existe */ } }
  throw new Error('Como root, preciso do utilizador «postgres» ou «nobody» para correr o servidor.');
}
// Os programas do servidor (initdb, pg_ctl) correm como utilizador sem privilégios quando quem chama é root.
function servidor(prog, args, opts = {}) {
  const bin = path.join(pgBin(), prog);
  if (!souRoot) return execFileSync(bin, args, { cwd: os.tmpdir(), encoding: 'utf8', ...opts });
  return execFileSync('runuser', ['-u', utilizadorServidor(), '--', bin, ...args], { cwd: '/', encoding: 'utf8', ...opts });
}

function psqlBin() { const p = path.join(pgBin(), 'psql'); return fs.existsSync(p) ? p : 'psql'; }
const PSQL_ARGS = (bd) => ['-X', '-q', '-A', '-t', '-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'postgres', '-d', bd, '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'];

export function ligado() {
  try { servidor('pg_ctl', ['-D', DADOS, 'status'], { stdio: 'ignore' }); return true; } catch (e) { return false; }
}

// Corre SQL (texto) e devolve a saída. Em erro, lança um Error com .code (SQLSTATE) e .message como o Postgres o diz.
export function sql(texto, { bd = 'registo' } = {}) {
  return new Promise((ok, mal) => {
    const p = spawn(psqlBin(), PSQL_ARGS(bd), { env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });
    let out = '', err = '';
    p.stdout.on('data', (c) => { out += c; });
    p.stderr.on('data', (c) => { err += c; });
    p.on('error', mal);
    p.on('close', (rc) => {
      if (rc === 0) return ok(out);
      const m = /ERROR:\s+([0-9A-Z]{5}):\s+(.*)/.exec(err);
      const e = new Error(m ? m[2].trim() : err.trim() || `psql saiu com ${rc}`);
      e.code = m ? m[1] : 'XX000';
      const det = /DETAIL:\s+(.*)/.exec(err), dica = /HINT:\s+(.*)/.exec(err);
      e.details = det ? det[1].trim() : null; e.hint = dica ? dica[1].trim() : null;
      mal(e);
    });
    p.stdin.end(texto);
  });
}
export function sqlFicheiro(f, bd) {
  execFileSync(psqlBin(), [...PSQL_ARGS(bd), '-f', f], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });
}
// Uma consulta como superutilizador, devolvida como JSON (para os testes confirmarem o que ficou gravado).
export async function json(consulta, bd = 'registo') {
  const out = await sql(`select coalesce(json_agg(t), '[]'::json) from (${consulta}) t;`, { bd });
  return JSON.parse(out.trim() || '[]');
}

export function arranca() {
  if (!ligado()) {
    fs.rmSync(PG_DIR, { recursive: true, force: true });
    fs.mkdirSync(PG_DIR, { recursive: true, mode: 0o755 });
    if (souRoot) execFileSync('chown', [utilizadorServidor(), PG_DIR]);
    servidor('initdb', ['-D', DADOS, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C.UTF-8', '--no-sync'], { stdio: 'ignore' });
    servidor('pg_ctl', ['-D', DADOS, '-l', LOG, '-w', '-t', '60', 'start', '-o',
      `-p ${PG_PORT} -k ${PG_DIR} -c listen_addresses=127.0.0.1 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c timezone=UTC -c max_connections=60`], { stdio: 'ignore' });
  }
  fazModelo();
}

export function fazModelo() {
  const p = (q) => execFileSync(psqlBin(), [...PSQL_ARGS('postgres'), '-c', q], { stdio: ['ignore', 'ignore', 'pipe'] });
  p('drop database if exists registo with (force)');
  p('drop database if exists registo_modelo with (force)');
  p('create database registo_modelo');
  // MDM_SQL_EXTRA: um SQL a mais no fim (só para provar que as suites apanham uma regra afrouxada, erro-de-proposito.sh).
  const extra = process.env.MDM_SQL_EXTRA ? [path.resolve(process.env.MDM_SQL_EXTRA)] : [];
  for (const f of [path.join(AQUI, 'supabase-shim.sql'), ...SQL_PRODUCAO, path.join(AQUI, 'semente.sql'), ...extra]) {
    try { sqlFicheiro(f, 'registo_modelo'); } catch (e) { throw new Error(`Falhou ao carregar ${path.relative(W, f)}: ${String(e.stderr || e.message)}`); }
  }
}

// Cópia limpa do modelo para uma suite (o stub e os testes usam «registo»).
export function repoe() {
  const p = (q) => execFileSync(psqlBin(), [...PSQL_ARGS('postgres'), '-c', q], { stdio: ['ignore', 'ignore', 'pipe'] });
  p('drop database if exists registo with (force)');
  p('create database registo template registo_modelo');
}

export function para() {
  if (ligado()) { try { servidor('pg_ctl', ['-D', DADOS, '-w', '-m', 'fast', 'stop'], { stdio: 'ignore' }); } catch (e) { /* já parado */ } }
  fs.rmSync(PG_DIR, { recursive: true, force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  try {
    if (cmd === 'arranca') { arranca(); console.log(`Postgres de teste ligado em 127.0.0.1:${PG_PORT} (${PG_DIR})`); }
    else if (cmd === 'para') { para(); console.log('Postgres de teste desligado'); }
    else { console.log('Uso: node bd.mjs arranca|para'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
