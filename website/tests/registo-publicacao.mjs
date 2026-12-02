/* Publicação do site e testes do site: o que o build.py e o publica.py apagam e escrevem, e o Chromium dos testes.
   Sem browser nem base de dados: corre os dois programas em Python numa pasta temporária (MDM_OUT) e lê os ficheiros.
   1. O publica.py só apaga uma pasta de saída nova, vazia ou já gerada (com o ficheiro .gerado-por-build), como o
      build.py: uma pasta com um ficheiro de outra pessoa fica como está, e o programa diz porquê; uma pasta com data/ ou
      build.py (código) nunca se apaga, mesmo com a marca. Escreve a marca na pasta que gera.
   2. A sequência do CI repete-se: o build.py --check a seguir ao publica.py, na mesma pasta, passa (e o contrário também),
      e o publica.py a seguir a si próprio.
   3. Nenhum teste do site fixa o caminho de um Chromium (chromium-NNNN): cada um deixa o Playwright achar o seu, ou usa
      o caminho de CHROMIUM se estiver definido.
   Uso: node website/tests/registo-publicacao.mjs (ou website/tests/registo/correr.sh). */
import { ok, fim, rebentou, W } from './registo/comum.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARCA = '.gerado-por-build';
const ESTE = fileURLToPath(import.meta.url);
const temp = [];
const pasta = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-publicacao-')); temp.push(d); return d; };
const arruma = () => { for (const d of temp) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* já apagada */ } } };
const corre = (script, out, ...args) => {
  const r = spawnSync('python3', [path.join(W, script), ...args], { cwd: W, env: { ...process.env, MDM_OUT: out }, encoding: 'utf8' });
  return { rc: r.status, texto: (r.stdout || '') + (r.stderr || '') };
};

try {
  // 1. O publica.py e as pastas que não são dele.
  const alheia = pasta();
  fs.writeFileSync(path.join(alheia, 'meu-ficheiro.txt'), 'não apagar');
  let r = corre('publica.py', alheia);
  ok(r.rc !== 0 && /não apago/.test(r.texto), '1: o publica.py recusa uma pasta com ficheiros que não gerou, e diz porquê', [r.rc, r.texto.slice(-300)]);
  ok(fs.existsSync(path.join(alheia, 'meu-ficheiro.txt')), '1: o ficheiro da pasta alheia continua lá');
  ok(!fs.existsSync(path.join(alheia, 'index.html')), '1: nada foi publicado na pasta alheia');

  const codigo = pasta();
  fs.mkdirSync(path.join(codigo, 'data'));
  fs.writeFileSync(path.join(codigo, 'data', 'x.json'), '{}');
  fs.writeFileSync(path.join(codigo, MARCA), 'marca posta à mão');
  r = corre('publica.py', codigo);
  ok(r.rc !== 0 && /não apago/.test(r.texto) && fs.existsSync(path.join(codigo, 'data', 'x.json')),
    '1: uma pasta que parece código (data/) nunca se apaga, mesmo com a marca', [r.rc, r.texto.slice(-300)]);

  const nova = path.join(pasta(), 'ainda-nao-existe');
  r = corre('publica.py', nova);
  ok(r.rc === 0 && fs.existsSync(path.join(nova, 'index.html')), '1: uma pasta nova publica-se', [r.rc, r.texto.slice(-300)]);
  ok(fs.existsSync(path.join(nova, MARCA)), '1: o publica.py deixa o ficheiro ' + MARCA + ' na pasta que gera');

  fs.writeFileSync(path.join(nova, 'resto.txt'), 'sobra de uma publicação anterior');
  r = corre('publica.py', nova);
  ok(r.rc === 0 && !fs.existsSync(path.join(nova, 'resto.txt')) && fs.existsSync(path.join(nova, MARCA)),
    '1: publicar outra vez na pasta que ele gerou apaga o que lá estava e mantém a marca', [r.rc, r.texto.slice(-300)]);

  const vazia = pasta();
  r = corre('publica.py', vazia);
  ok(r.rc === 0 && fs.existsSync(path.join(vazia, 'index.html')), '1: uma pasta vazia publica-se', [r.rc, r.texto.slice(-300)]);

  // 2. A sequência do CI repete-se, na mesma pasta.
  const seq = pasta();
  r = corre('publica.py', seq);
  ok(r.rc === 0, '2: publica.py numa pasta nova', r.texto.slice(-300));
  r = corre('build.py', seq, '--check');
  ok(r.rc === 0, '2: o build.py --check a seguir ao publica.py, na mesma pasta, passa', [r.rc, r.texto.slice(-400)]);
  r = corre('publica.py', seq);
  ok(r.rc === 0, '2: o publica.py a seguir ao build.py, na mesma pasta, passa', [r.rc, r.texto.slice(-400)]);
  r = corre('publica.py', seq);
  ok(r.rc === 0, '2: e a seguir a si próprio', [r.rc, r.texto.slice(-400)]);

  // 3. Os testes do site não fixam o caminho de um Chromium.
  const fixos = [];
  const ve = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { ve(f); continue; }
      if (f === ESTE || !/\.(mjs|js|sh)$/.test(e.name)) continue;
      fs.readFileSync(f, 'utf8').split('\n').forEach((linha, i) => {
        if (/chromium-\d+|chrome-linux/.test(linha)) fixos.push(path.relative(W, f) + ':' + (i + 1));
      });
    }
  };
  ve(path.join(W, 'tests'));
  ok(fixos.length === 0, '3: nenhum teste do site fixa o caminho de um Chromium (chromium-NNNN, chrome-linux)', fixos);
  arruma();
  await fim();
} catch (e) { arruma(); await rebentou(e); }
