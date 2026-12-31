/* Datas e horas portuguesas, escolha de cliente e marcação. Só dados fictícios. */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, CONTAS, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';
async function sessao(movel=false) {
  const ctx=await aparelho(movel?{largura:390,altura:844,tatil:true}:{largura:1366,altura:768});
  const p=await abre(ctx,'');
  p.setDefaultTimeout(9000);
  p.on('dialog',d=>d.accept());
  await entra(p,CONTAS.escritorio);await esperaPronto(p);
  await p.click('#rail-agenda');await p.waitForSelector('#v-agenda',{state:'visible'});await espera(200); // a app abre em «Hoje» (31/12/2026)
  return p;
}
try {
  await prepara('registo-campos');
  stub.validade=90*86400;
  const p=await sessao();
  const valor=id=>p.inputValue('#'+id);
  const escreve=async (id,v,k='Enter')=>{
    const loc=p.locator('#'+id+'-texto');
    await loc.fill(v);
    if(k)await loc.press(k);
  };
  await escreve('agData','14022027');await espera(250);
  ok(await valor('agData-texto')==='14/02/2027'&&await valor('agData')==='2027-02-14','Agenda preserva o dia selecionado ao mudar de semana');
  await p.click('#btnNovoTab');
  const nome=p.locator('#d-cliente');
  await nome.fill('cliente ficticio beta');
  const op=p.locator('#d-cliente-sug .pr-l').first();
  await op.waitFor();
  const sug=await op.innerText();
  ok(sug.includes('900 000 002')&&sug.includes('Rua Inventada 2'),'A opção inclui telefone e morada',sug);
  ok(!await valor('d-contacto')&&!await valor('d-localidade'),'Um nome completo não basta para copiar contactos');
  await nome.press('Escape');
  ok(!await op.isVisible()&&!await valor('d-contacto'),'Esc fecha a lista sem escolher');
  await nome.fill('   João    d\'Ávila & Filhos, Lda.  ');
  await p.fill('#d-contacto','900 000 097');await p.fill('#d-localidade','Rua de Teste 95, Lisboa');
  await p.fill('#d-desc','Máquina parada');await p.selectOption('#d-tipo','reparacao');
  await p.click('#t-ok');
  await p.waitForSelector('.bloco-agenda .ag-s');
  const [rec]=await bd.json("select id,dados from pedidos where dados->>'localidade'='Rua de Teste 95, Lisboa'");
  ok(rec?.dados.cliente==="João d'Ávila & Filhos, Lda.",'Guarda o nome com acentos, sigla e pontuação, sem espaços duplicados',rec?.dados.cliente);
  const marcacoes=()=>bd.json("select to_char(inicio at time zone 'Europe/Lisbon','YYYY-MM-DD HH24:MI') as hora from marcacoes where pedido_id='"+rec.id+"'");
  await p.getByRole('button',{name:'Escolher à mão',exact:true}).click();
  await p.selectOption('#ag-f-tec',{index:1});
  await escreve('ag-f-dia','14022027');
  ok(await valor('ag-f-dia-texto')==='14/02/2027'&&await p.evaluate(()=>document.activeElement.id)==='ag-f-hora-texto','Enter formata o dia e avança para a hora');
  await escreve('ag-f-hora','930','Tab');
  ok(await valor('ag-f-hora-texto')==='09:30'&&await valor('ag-f-hora')==='09:30','Tab completa as horas e mantém 24 horas');
  await p.fill('#ag-f-dur','60');
  const resumo=await p.locator('.md-resumo').innerText();
  ok(/domingo.*09:30 a 10:30/i.test(resumo),'Confirma dia da semana, início e fim',resumo);
  for(const [id,v] of [['dia','31022027'],['dia','29022027'],['dia','00012027'],['hora','2360'],['hora','2400'],['hora','92'],['hora','']]){
    const campo='ag-f-'+id;
    await escreve(campo,v);
    ok(!await valor(campo)&&await p.getAttribute('#'+campo+'-texto','aria-invalid')==='true'&&await p.isVisible('#'+campo+'-aviso'),'Recusa '+(v||'hora em branco')+' sem usar o valor anterior');
    await p.locator('.ag-acao').filter({has:p.locator('#ag-f-dia')}).getByRole('button',{name:'Marcar',exact:true}).click();
    ok(await p.evaluate(()=>document.activeElement.id)===campo+'-texto'&&(await marcacoes()).length===0,'Ao marcar, assinala o campo inválido e não grava');
    await p.keyboard.press('Escape');
    ok(await valor(campo)===(id==='dia'?'2027-02-14':'09:30'),'Esc recupera o valor de '+id);
  }
  await escreve('ag-f-dia','29022028');
  ok(await valor('ag-f-dia')==='2028-02-29','29 de fevereiro válido em ano bissexto');
  await p.locator('#ag-f-dia').evaluate(el=>{
    const abre=el.showPicker.bind(el);
    el.showPicker=()=>{abre();el.dataset.abriu='sim';};
  });
  await p.locator('.md-entrada:has(#ag-f-dia) .md-botao').click();
  ok(await p.getAttribute('#ag-f-dia','data-abriu')==='sim','O botão abre o calendário nativo');
  await p.keyboard.press('Escape');
  await p.fill('#ag-f-dia','2028-04-04');
  ok(await valor('ag-f-dia-texto')==='04/04/2028','A seleção nativa também atualiza a caixa visível');
  await escreve('ag-f-hora','23:59');
  ok(await valor('ag-f-hora')==='23:59'&&(await p.locator('.md-resumo').innerText()).includes('dia seguinte'),'Explicita a passagem da meia-noite');
  const dia=new Date();
  dia.setDate(dia.getDate()+22-dia.getDay());dia.setHours(12);
  const iso=dia.toISOString().slice(0,10);
  await escreve('ag-f-dia',iso.split('-').reverse().join(''));
  await escreve('ag-f-hora','930','');
  await p.locator('.ag-acao').filter({has:p.locator('#ag-f-dia')}).getByRole('button',{name:'Marcar',exact:true}).click();
  ok(await ateQue(async()=> (await marcacoes())[0]?.hora===iso+' 09:30'),'O clique direto guarda o dia e hora de Lisboa na base',await marcacoes());
  const m=await sessao(true);
  await m.fill('#agDiaData-texto','14022027');await m.press('#agDiaData-texto','Enter');await espera(220);
  ok(await m.inputValue('#agDiaData-texto')==='14/02/2027','O dia abreviado também funciona no telefone');
  await m.getByRole('button',{name:'Novo pedido',exact:true}).tap();await m.fill('#d-cliente','cliente ficticio beta');
  await m.locator('#d-cliente-sug .pr-l').first().tap();
  ok(await m.inputValue('#d-contacto')==='900 000 002'&&(await m.inputValue('#d-localidade')).includes('Rua Inventada 2'),'Escolha do cliente por toque');
  for(const pg of [p,m])ok(!pg.context().erros.length,'Sem erros no navegador',pg.context().erros);
  await fim();
} catch(e){await rebentou(e);}
