/* Tarefa 2.1, «nenhuma credencial no código»: procura nos ficheiros da ligação ao programa de faturação (a função,
   o SQL e os próprios testes) coisas com cara de segredo, e confirma que os endereços e as chaves vêm só do ambiente.
   Uso, da raiz do repositório: node --experimental-strip-types --test 'website/tests/faturacao/*.test.mjs' */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FUNCAO = path.join(W, 'registo/supabase/functions/faturacao');
const fontes = () => fs.readdirSync(FUNCAO).filter((f) => /\.(ts|js|mjs|json)$/.test(f)).map((f) => path.join(FUNCAO, f));
const todos = () => [...fontes(), path.join(W, 'registo/supabase/faturacao.sql'),
  ...fs.readdirSync(path.join(W, 'tests/faturacao')).map((f) => path.join(W, 'tests/faturacao', f))];

const SUSPEITOS = [
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'um JWT'],
  [/\b[A-Fa-f0-9]{32,}\b/, 'uma chave em hexadecimal'],
  [/(?<![A-Za-z0-9+_-])(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[A-Za-z])[A-Za-z0-9+_-]{40,}/, 'uma cadeia comprida de letras e algarismos'],
  [/\bsb_(secret|publishable)_[A-Za-z0-9_-]+/, 'uma chave do Supabase'],
  [/\bsk-[A-Za-z0-9-]{16,}/, 'uma chave de API'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'uma chave privada'],
];

test('nenhum ficheiro da ligação tem cara de segredo', () => {
  for (const f of todos()) {
    const texto = fs.readFileSync(f, 'utf8');
    for (const [re, o] of SUSPEITOS) assert.doesNotMatch(texto, re, `${path.relative(W, f)} parece ter ${o}`);
  }
});

test('a função não traz endereços nem segredos escritos: lê-os do ambiente', () => {
  const ts = fontes().map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(ts, /https?:\/\//, 'nenhum endereço escrito na função (vêm de TOCONLINE_API_URL e afins)');
  assert.doesNotMatch(ts, /(client_?secret|refresh_?token|service_?role|password|senha)\s*[:=]\s*['"`][^'"`\s$]{6,}['"`]/i,
    'nenhum segredo atribuído a uma constante');
  for (const v of ['TOCONLINE_API_URL', 'TOCONLINE_TOKEN_URL', 'TOCONLINE_CLIENT_ID', 'TOCONLINE_CLIENT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']) {
    assert.match(ts, new RegExp(v), `a função lê ${v} do ambiente`);
  }
});

test('os testes só usam endereços inventados (.teste) e valores de teste', () => {
  for (const f of fs.readdirSync(path.join(W, 'tests/faturacao')).map((x) => path.join(W, 'tests/faturacao', x))) {
    const texto = fs.readFileSync(f, 'utf8');
    for (const m of texto.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) assert.match(m[1], /\.teste$/, `${path.basename(f)}: endereço verdadeiro ${m[0]}`);
  }
});
