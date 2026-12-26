'use strict';
/* Protótipo da linguagem nova (/novo/). O pedido usa a folha e o envio de assistant.js, sem alterações. */
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 document.addEventListener('click',e=>{const b=e.target.closest('[data-quote]');if(b){q('.menu')?.close();window.mdmShort?.open(b.dataset.quote||'',b.dataset.service||'','');}});
 const aviso=q('.consent');if(aviso)document.body.prepend(aviso);
 const menu=q('.menu');qa('[data-menu]').forEach(b=>b.addEventListener('click',()=>menu.showModal()));
 q('.menu-fecha')?.addEventListener('click',()=>menu.close());qa('.menu a').forEach(a=>a.addEventListener('click',()=>menu.close()));
 const muda=el=>{el.classList.remove('muda');void el.offsetWidth;el.classList.add('muda');};
 // escolha (sintomas, divisões): a resposta muda no mesmo sítio; o endereço pode trazer a escolha (#pinga-agua)
 const dados=q('#escolha-dados');
 if(dados){const S=JSON.parse(dados.textContent),caixa=q('.resp'),bots=qa('.sint button');
  const escolhe=(i,anima)=>{const d=S[i],im=q('img',caixa);bots.forEach((x,k)=>x.setAttribute('aria-pressed',String(k===i)));im.srcset=`/assets/img/${d.foto}-800.webp 800w, /assets/img/${d.foto}-1600.webp 1600w`;im.src=`/assets/img/${d.foto}-1600.webp`;im.alt=d.alt;q('h2',caixa).textContent=d.t;q('.resp-txt p',caixa).innerHTML=d.p;const p=q('[data-escolha]',caixa);p.dataset.service=d.s||d.n;if(anima)muda(caixa);q('.resp-txt>div',caixa).scrollIntoView({block:'nearest'});};
  bots.forEach((b,i)=>b.addEventListener('click',()=>{escolhe(i,true);history.replaceState(null,'','#'+b.dataset.id);}));
  const doEndereco=()=>{const i=bots.findIndex(b=>'#'+b.dataset.id===location.hash);if(i>=0)escolhe(i,false);};
  doEndereco();addEventListener('hashchange',doEndereco);}
 // carrossel de obras
 const fila=q('.fila');
 if(fila){const sb=qa('.obras .setas button'),so=q('.obras .setas output'),it=qa('.obra');
 const onde=()=>{const x=fila.scrollLeft,m=fila.scrollWidth-fila.clientWidth;let k=it.reduce((a,o,i)=>Math.abs(o.offsetLeft-it[0].offsetLeft-x)<Math.abs(it[a].offsetLeft-it[0].offsetLeft-x)?i:a,0);if(x>=m-4)k=it.length-1;return k;};
 const pinta=()=>{const k=onde(),t=`${k+1} de ${it.length}`;if(so.textContent!==t)so.textContent=t;sb[0].setAttribute('aria-disabled',k===0);sb[1].setAttribute('aria-disabled',k===it.length-1);};
 sb.forEach((b,i)=>b.addEventListener('click',()=>{const k=Math.max(0,Math.min(it.length-1,onde()+(i?1:-1)));fila.scrollTo({left:it[k].offsetLeft-it[0].offsetLeft,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});}));
 fila.addEventListener('scroll',()=>requestAnimationFrame(pinta),{passive:true});pinta();}
 qa('.fila,.faz-g').forEach(f=>f.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))e.target.closest('a')?.scrollIntoView({block:'nearest',inline:'start'});}));
 // avaliações
 const ad=q('#avaliacoes-dados');
 if(ad){const A=JSON.parse(ad.textContent),diz=q('.diz'),db=qa('.diz .setas button'),dout=q('.diz .setas output');let a=0;
 const mostra=()=>{q('blockquote',diz).textContent=`«${A[a].t}»`;q('.quem',diz).textContent=`${A[a].q}, avaliação no Google`;dout.textContent=`${a+1} de ${A.length}`;};
 db.forEach((b,i)=>b.addEventListener('click',()=>{a=(a+(i?1:-1)+A.length)%A.length;mostra();muda(diz);}));}
})();
