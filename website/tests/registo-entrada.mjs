/* Registo (website/registo/index.html), entrada e saída, no Chromium, com o Supabase simulado por um Postgres local
   (website/tests/registo/: base de dados com os SQL de produção e dados inventados, stub do supabase-js):
   - palavra-passe errada: a página diz «Email ou palavra-passe errados.» e não entra;
   - uma conta que existe mas não está em colaboradores não entra («ainda não tem acesso») e a sessão sai do aparelho;
   - o chefe entra: o nome aparece em cima, o tempo real liga, a lista de pedidos mostra os pedidos abertos da semente e
     «Todos os pedidos» mostra também o resolvido; cada leitura vai à base de dados com a sessão dele (papel
     authenticated e o email dele nas claims), nenhuma como anon;
   - recarregar a página entra sozinho com a sessão guardada no aparelho;
   - «Sair» (em «Mais», no modo simples) pede confirmação, avisa o servidor, tira a sessão do aparelho e volta à entrada; recarregar já não entra;
   - o endereço de um pedido (#p/...) que chega enquanto a primeira leitura dos pedidos ainda vem a caminho fica à espera
     dela e abre o pedido quando ela chega; o de um pedido que não existe sai do endereço depois da leitura, sem abrir nada;
   - nenhum erro de JavaScript nem erro na consola.
   Uso, a partir da raiz do repositório: node website/tests/registo-entrada.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, CONTAS, PED } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

try {
  await prepara('registo-entrada');
  const ctx = await aparelho();
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept());

  // 1. A entrada aparece; a app não.
  await page.waitForSelector('#login', { state: 'visible' });
  ok(await page.isHidden('#app'), '1: antes de entrar, a app está escondida');

  // 2. Palavra-passe errada.
  await entra(page, { email: CONTAS.chefe.email, senha: 'errada' });
  await page.waitForSelector('#l-err:not([hidden])');
  ok((await page.textContent('#l-err')).includes('Email ou palavra-passe errados.'), '2: palavra-passe errada dá a mensagem certa', await page.textContent('#l-err'));
  ok(await page.isHidden('#app'), '2: com a palavra-passe errada não entra');
  // O browser escreve na consola a resposta 400 do «entrar» recusado: é a única que se aceita, e só aqui.
  ok(ctx.consola.every((m) => /status of 400/.test(m)), '2: na consola só a recusa da entrada', ctx.consola);
  ctx.consola.length = 0;

  // 3. Conta sem acesso (não está em colaboradores): não entra e a sessão sai do aparelho.
  stub.limpa();
  await entra(page, CONTAS.intruso);
  await page.waitForFunction(() => /ainda não tem acesso/.test(document.getElementById('l-err').textContent));
  ok(await page.isHidden('#app'), '3: a conta sem acesso não entra');
  ok(stub.registo.some((r) => r.caminho.startsWith('/rest/v1/colaboradores') && r.email === CONTAS.intruso.email && r.status === 200),
    '3: a verificação da conta foi à base de dados com a sessão dessa conta', stub.registo);
  ok(!stub.registo.some((r) => r.caminho.startsWith('/rest/v1/pedidos')), '3: sem acesso, a página nem pede os pedidos');
  const sessaoIntruso = await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)).length);
  ok(sessaoIntruso === 0, '3: a sessão da conta sem acesso sai do aparelho', sessaoIntruso);

  // 4. O chefe entra e vê a lista.
  stub.limpa();
  await entra(page, CONTAS.chefe);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  ok(await page.isHidden('#login'), '4: depois de entrar, a entrada fica escondida');
  await page.waitForFunction(() => /\bok\b/.test(document.getElementById('liveDot').className), null, { timeout: 5000 }).catch(() => {});
  ok(/\bok\b/.test(await page.getAttribute('#liveDot', 'class')), '4: o tempo real liga (canal subscrito no stub)');
  await page.click('#rail-gerir');
  await page.waitForSelector('tr.tb-r[data-id]');
  const abertos = await page.$$eval('tr.tb-r[data-id]', (xs) => xs.map((x) => x.dataset.id).sort());
  ok(JSON.stringify(abertos) === JSON.stringify([1, 2, 3, 4, 5].map(PED)), '4: a lista mostra os 5 pedidos abertos da semente', abertos);
  const nomes = await page.$$eval('tr.tb-r[data-id] .tb-cli button', (xs) => xs.map((x) => x.textContent));
  ok(nomes.includes('Cliente Fictício Alfa') && nomes.includes('Empresa Fictícia Épsilon'), '4: os nomes dos clientes aparecem na lista', nomes);
  await page.selectOption('#fEstado', 'todos');
  await page.waitForSelector(`tr.tb-r[data-id="${PED(6)}"]`);
  ok((await page.$$('tr.tb-r[data-id]')).length === 6, '4: «Todos os pedidos» mostra também o resolvido');
  const rest = stub.registo.filter((r) => r.caminho.startsWith('/rest/v1/'));
  ok(rest.length > 10 && rest.every((r) => r.papel === 'authenticated' && r.email === CONTAS.chefe.email), '4: todas as leituras foram com a sessão do chefe',
    rest.filter((r) => r.papel !== 'authenticated').slice(0, 3));
  ok(rest.every((r) => r.status < 400), '4: nenhuma leitura falhou', rest.filter((r) => r.status >= 400));

  // 5. Recarregar entra sozinho com a sessão guardada.
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  ok(await page.isHidden('#login'), '5: recarregar entra com a sessão guardada no aparelho');

  // 6. Sair.
  stub.limpa();
  // No modo simples (o de omissão), «Sair» está em «Mais».
  await page.click('#rail-mais');
  await page.click('[role="menuitem"]:has-text("Sair")');
  await page.waitForSelector('#login', { state: 'visible' });
  await espera(300);
  ok(await page.isHidden('#app'), '6: depois de sair, a app fica escondida');
  ok(stub.registo.some((r) => r.caminho.startsWith('/auth/v1/logout')), '6: «Sair» avisa o servidor', stub.registo.map((r) => r.caminho));
  const resto = await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token|registo-cache|registo-eu/.test(k)));
  ok(resto.length === 0, '6: a sessão e a cópia dos dados saem do aparelho', resto);
  await page.reload();
  await page.waitForSelector('#login', { state: 'visible' });
  ok(await page.isHidden('#app'), '6: depois de sair, recarregar mostra a entrada');

  // 7. O endereço de um pedido que chega com a primeira leitura ainda a caminho (uma ligação aberta na mesma aba, ou um
  // teste mais rápido do que a rede): a página não o deita fora por ainda não ter pedidos. Fica à espera da leitura e
  // abre o pedido quando ela chega. A leitura dos pedidos fica aqui presa até o teste a soltar.
  const L = await aparelho();
  const lp = await abre(L);
  let presa = null, solta = null, aCaminho = null;
  const prende = () => { presa = new Promise((r) => { solta = r; }); return new Promise((r) => { aCaminho = r; }); };
  await lp.route((u) => u.hostname === SUPABASE_HOST && u.pathname === '/rest/v1/pedidos', async (route) => { aCaminho(); await presa; await route.fallback(); });
  const hash = () => lp.evaluate(() => location.hash);
  const endereco = (h) => lp.goto(lp.url().replace(/#.*$/, '') + h);
  let pedida = prende();
  await entra(lp, CONTAS.escritorio);
  await lp.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await pedida;
  await endereco('#p/' + PED(2));
  await espera(300);
  ok(await hash() === '#p/' + PED(2), '7: com a leitura a caminho, o endereço do pedido fica à espera dela', await hash());
  ok(await lp.isHidden('#sheetWrap'), '7: e ainda não há pedido aberto (os pedidos não chegaram)');
  solta();
  await lp.waitForSelector('#sheetWrap:not([hidden]) .acao', { timeout: 10000 }).catch(() => {});
  ok(await lp.isVisible('#sheetWrap') && (await lp.textContent('#sheetTitle')) === 'Cliente Fictício Beta', '7: quando a leitura chega, abre o pedido do endereço', [await hash(), await lp.textContent('#sheetTitle')]);
  ok(await hash() === '#p/' + PED(2), '7: e o endereço continua a ser o do pedido', await hash());
  // Um pedido que não existe: enquanto a leitura vem a caminho não se sabe; depois dela, o endereço volta ao da vista.
  await lp.click('#btnClose');
  await lp.waitForSelector('#sheetWrap', { state: 'hidden' });
  const daVista = await hash();
  pedida = prende();
  await lp.reload();
  await pedida;
  await endereco('#p/PED9999_2000');
  await espera(300);
  ok(await hash() === '#p/PED9999_2000', '7: o endereço de um pedido que não existe também espera pela leitura', await hash());
  solta();
  const h7 = await ateQue(async () => { const h = await hash(); return h !== '#p/PED9999_2000' ? h : null; }, 10000);
  ok(h7 === daVista && /^#[a-z]+$/.test(daVista) && await lp.isHidden('#sheetWrap'), '7: depois da leitura, sai do endereço e não abre nada', [h7, daVista]);
  await endereco('#p/PED9998_2000');
  await espera(300);
  ok(await hash() === daVista && await lp.isHidden('#sheetWrap'), '7: com os pedidos lidos, o endereço de um pedido que não existe sai logo', await hash());
  ok(L.erros.length === 0 && L.consola.length === 0, '7: sem erros de JavaScript nem na consola', [L.erros, L.consola]);

  ok(ctx.erros.length === 0, 'sem erros de JavaScript', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola', ctx.consola);
  await fim();
} catch (e) { await rebentou(e); }
