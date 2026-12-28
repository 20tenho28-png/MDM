/* Publicação do site e testes do site: o que o build.py e o publica.py apagam e escrevem, e o Chromium dos testes.
   Sem browser nem base de dados: corre os dois programas em Python numa pasta temporária (MDM_OUT) e lê os ficheiros.
   1. O publica.py só apaga uma pasta de saída nova, vazia ou já gerada (com o ficheiro .gerado-por-build), como o
      build.py: uma pasta com um ficheiro de outra pessoa fica como está, e o programa diz porquê; uma pasta com data/ ou
      build.py (código) nunca se apaga, mesmo com a marca. Escreve a marca na pasta que gera.
   2. A sequência do CI repete-se: o build.py --check a seguir ao publica.py, na mesma pasta, passa (e o contrário também),
      e o publica.py a seguir a si próprio.
   2b. Um website/public deixado por um publica.py antigo (sem a marca) também passa o build.py --check, como já passa o
      publica.py: um clone velho não fica preso até apagar a pasta à mão. Prova-se no próprio saida_antiga do build.py,
      numa pasta que faz de website/ (sem tocar no website/public verdadeiro).
   2c. E o contrário: um website/public deixado por um build.py antigo (sem a marca) não prende o publica.py.
   3. Nenhum teste do site fixa o caminho de um Chromium (chromium-NNNN): cada um deixa o Playwright achar o seu, ou usa
      o caminho de CHROMIUM se estiver definido.
   4. O publica.py carimba a versão do registo (o aviso de versão nova, registo-atualizacao.mjs): a meta «versao-registo»
      do registo/index.html publicado e o registo/versao.txt têm a mesma versão (12 algarismos hexadecimais), que só
      depende do conteúdo (publicar outra vez dá a mesma); o registo/index.html do repositório fica sem versão.
   Uso: node website/tests/registo-publicacao.mjs (ou website/tests/registo/correr.sh). */
import { ok, fim, rebentou, nomeia, W } from './registo/comum.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARCA = '.gerado-por-build';
const ESTE = fileURLToPath(import.meta.url);
const temp = [];
const t0 = Date.now();
const pasta = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-publicacao-')); temp.push(d); return d; };
const arruma = () => { for (const d of temp) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* já apagada */ } } };
const corre = (script, out, ...args) => {
  const r = spawnSync('python3', [path.join(W, script), ...args], { cwd: W, env: { ...process.env, MDM_OUT: out }, encoding: 'utf8' });
  return { rc: r.status, texto: (r.stdout || '') + (r.stderr || '') };
};

try {
  nomeia('registo-publicacao');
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
  // Os planos e as notas da equipa vivem ao lado da app. Dois chegaram a ir para o site, porque só se tiravam alguns nomes.
  const documentos = fs.readdirSync(path.join(nova, 'registo'), { recursive: true }).filter((f) => /\.(md|sql|py)$/i.test(String(f)));
  ok(documentos.length === 0, '1: nenhum documento interno, SQL ou script do registo vai para o site', documentos);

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

  // 2b. O public/ de um publica.py antigo, sem a marca.
  const falso = pasta();
  fs.mkdirSync(path.join(falso, 'site'));
  for (const f of ['index.html', 'contacto.html']) fs.writeFileSync(path.join(falso, 'site', f), '<html></html>');
  const velho = path.join(falso, 'public');
  fs.mkdirSync(path.join(velho, 'assets'), { recursive: true });
  for (const f of ['index.html', 'contacto.html', '_headers']) fs.writeFileSync(path.join(velho, f), 'x');
  const ve2b = (extra) => {
    if (extra) fs.writeFileSync(path.join(velho, extra), 'x');
    const py = 'import sys, json; sys.path.insert(0, sys.argv[1]); import build; from pathlib import Path; build.ROOT = Path(sys.argv[2]); print(json.dumps(build.saida_antiga(Path(sys.argv[2]) / "public")))';
    const r = spawnSync('python3', ['-B', '-c', py, path.join(W), falso], { encoding: 'utf8' });
    return { rc: r.status, saida: (r.stdout || '').trim(), erro: (r.stderr || '').slice(-300) };
  };
  let q = ve2b();
  ok(q.rc === 0 && q.saida === 'true', '2b: o build.py reconhece o public/ de um publica.py antigo (só nomes que o publica.py escreve)', q);
  q = ve2b('meu-ficheiro.txt');
  ok(q.rc === 0 && q.saida === 'false', '2b: com um ficheiro que não é do publica.py, já não', q);

  // 2c. O public/ de um build.py antigo, sem a marca, visto pelo publica.py.
  const falso2 = pasta();
  fs.mkdirSync(path.join(falso2, 'site'));
  fs.mkdirSync(path.join(falso2, 'src', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(falso2, 'site', 'index.html'), '<html></html>');
  for (const f of ['index.html', 'servicos.html']) fs.writeFileSync(path.join(falso2, 'src', 'pages', f), '<html></html>');
  const velho2 = path.join(falso2, 'public');
  fs.mkdirSync(path.join(velho2, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(velho2, 'obras'));
  for (const f of ['index.html', 'servicos.html', 'sitemap.xml', 'formularios.html']) fs.writeFileSync(path.join(velho2, f), 'x');
  const ve2c = (extra) => {
    if (extra) fs.writeFileSync(path.join(velho2, extra), 'x');
    const py = 'import sys, json; sys.path.insert(0, sys.argv[1]); import publica; from pathlib import Path; publica.ROOT = Path(sys.argv[2]); publica.SITE = publica.ROOT / "site"; print(json.dumps(publica.saida_antiga(Path(sys.argv[2]) / "public")))';
    const r = spawnSync('python3', ['-B', '-c', py, path.join(W), falso2], { encoding: 'utf8' });
    return { rc: r.status, saida: (r.stdout || '').trim(), erro: (r.stderr || '').slice(-300) };
  };
  q = ve2c();
  ok(q.rc === 0 && q.saida === 'true', '2c: o publica.py reconhece o public/ de um build.py antigo (só nomes que o build.py escreve)', q);
  q = ve2c('meu-ficheiro.txt');
  ok(q.rc === 0 && q.saida === 'false', '2c: com um ficheiro que não é do build.py, já não', q);
  const cache = path.join(W, '__pycache__');
  ok(!fs.existsSync(cache) || fs.readdirSync(cache).every((f) => fs.statSync(path.join(cache, f)).mtimeMs < t0),
    '2b e 2c: não deixam __pycache__ no website/ verdadeiro');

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

  // 4. A versão do registo carimbada.
  const meta = (f) => ((fs.readFileSync(f, 'utf8').match(/<meta name="versao-registo" content="([^"]*)">/) || [])[1]);
  const pub = path.join(pasta(), 'site');
  r = corre('publica.py', pub);
  ok(r.rc === 0, '4: publica.py numa pasta nova', [r.rc, r.texto.slice(-300)]);
  const v1 = meta(path.join(pub, 'registo', 'index.html'));
  const t1 = fs.existsSync(path.join(pub, 'registo', 'versao.txt')) ? fs.readFileSync(path.join(pub, 'registo', 'versao.txt'), 'utf8').trim() : null;
  ok(/^[0-9a-f]{12}$/.test(v1 || '') && v1 === t1, '4: a página publicada e o registo/versao.txt têm a mesma versão', { v1, t1 });
  ok(meta(path.join(W, 'registo', 'index.html')) === '', '4: o registo/index.html do repositório fica sem versão (a meta vazia)');
  r = corre('publica.py', pub);
  ok(r.rc === 0 && meta(path.join(pub, 'registo', 'index.html')) === v1, '4: publicar outra vez, sem mudar nada, dá a mesma versão', [r.rc, v1]);
  arruma();
  await fim();
} catch (e) { arruma(); await rebentou(e); }
