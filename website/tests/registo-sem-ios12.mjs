/* Registo sem o iPad antigo (tarefa 0.3 do plano: o iOS 12 deixou de ser suportado a 30/11/2026), no Chromium:
   - a página servida não tem a classe «sem-gap» no <html>, nem à entrada nem depois de entrar;
   - o CSS da página não tem o bloco SEM-GAP (nem regras «html.sem-gap»);
   - o texto da página já não traz o teste do «gap» que punha a classe.
   Uso: node website/tests/registo-sem-ios12.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, ok, fim, rebentou, CONTAS } from './registo/comum.mjs';

try {
  await prepara('registo-sem-ios12');
  const ctx = await aparelho();
  const page = await abre(ctx);
  await page.waitForSelector('#l-email', { state: 'visible' });
  const classe = () => page.evaluate(() => document.documentElement.className);

  ok(!/\bsem-gap\b/.test(await classe()), '1: à entrada, o <html> não tem a classe sem-gap', await classe());
  const fonte = await page.content();
  const css = await page.evaluate(() => Array.from(document.querySelectorAll('style')).map((s) => s.textContent).join('\n'));
  ok(!/SEM-GAP/i.test(css), '2: o CSS não tem o bloco SEM-GAP');
  ok(!/sem-gap/.test(css), '2: o CSS não tem regras com a classe sem-gap');
  ok(!/sem-gap/.test(fonte), '3: nada na página refere a classe sem-gap');
  // Nenhuma folha de estilo carregada tem regras com o seletor sem-gap.
  const regras = await page.evaluate(() => Array.from(document.styleSheets).reduce((n, f) => {
    try { return n + Array.from(f.cssRules).filter((r) => /sem-gap/.test(r.cssText)).length; } catch (e) { return n; }
  }, 0));
  ok(regras === 0, '4: nenhuma regra do CSS carregado usa sem-gap', regras);

  await entra(page, CONTAS.chefe);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  ok(!/\bsem-gap\b/.test(await classe()), '5: depois de entrar, o <html> continua sem a classe sem-gap', await classe());
  ok(ctx.erros.length === 0, '6: nenhum erro de JavaScript', ctx.erros);
  await fim();
} catch (e) { await rebentou(e); }
