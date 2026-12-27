'use strict';
/* Protótipo da linguagem nova (/novo/). O pedido usa a folha e o envio de assistant.js, sem alterações. */
(()=>{
 const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
 document.addEventListener('click',e=>{const b=e.target.closest('[data-quote]');if(b){q('.menu')?.close();window.mdmShort?.open(b.dataset.quote||'',b.dataset.service||'','');}});
 const aviso=q('.consent');if(aviso)document.body.prepend(aviso);
 const menu=q('.menu');qa('[data-menu]').forEach(b=>b.addEventListener('click',()=>menu.showModal()));
 q('.menu-fecha')?.addEventListener('click',()=>menu.close());qa('.menu a').forEach(a=>a.addEventListener('click',()=>menu.close()));
 const muda=el=>{el.classList.remove('muda');void el.offsetWidth;el.classList.add('muda');};
 // topo: as fotografias passam sozinhas; param com o botão, ao escolher uma, com o separador escondido, fora do ecrã,
 // e nem começam se o aparelho pedir menos movimento ou poupança de dados. Só a primeira pesa no arranque.
 const carr=q('.carr');
 if(carr){const PASSO=6500,fotos=qa('.slides picture',carr),marcas=qa('.carr-b [data-u]',carr),para=q('.carr-p',carr),leg=q('.carr-l',carr);let k=0,quer=!matchMedia('(prefers-reduced-motion:reduce)').matches&&!navigator.connection?.saveData,ve=true,parada=false,pedido=0,t=0;
  carr.style.setProperty('--passo',PASSO+'ms');
  const traz=i=>{const p=fotos[i];qa('[data-srcset]',p).forEach(x=>{x.srcset=x.dataset.srcset;delete x.dataset.srcset;});const m=q('img',p);if(m.dataset.src){m.src=m.dataset.src;delete m.dataset.src;}return m.decode().then(()=>true,()=>false);};
  const vai=async(i,falhas=0)=>{const eu=++pedido;marcas.forEach((b,n)=>b.setAttribute('aria-current',String(n===i)));const veio=await traz(i);if(eu!==pedido)return;if(!veio&&falhas<fotos.length)return vai((i+1)%fotos.length,falhas+1);k=i;fotos.forEach((p,n)=>{p.classList.toggle('ativa',n===i);if(n===i)p.removeAttribute('aria-hidden');else p.setAttribute('aria-hidden','true');});leg.href=marcas[i].dataset.u;leg.textContent=marcas[i].dataset.t;traz((i+1)%fotos.length);};
  const anda=()=>{clearTimeout(t);const sim=quer&&ve&&!parada&&!document.hidden;carr.classList.toggle('anda',sim);para.setAttribute('aria-label',quer?'Parar as fotografias':'Passar as fotografias');if(sim)t=setTimeout(async()=>{await vai((k+1)%fotos.length);anda();},PASSO);};
  const escolhe=i=>{quer=false;anda();vai((i+fotos.length)%fotos.length);};
  marcas.forEach((b,i)=>b.addEventListener('click',()=>escolhe(i)));para.hidden=q('.carr-b',carr).hidden=false;[['focus',1],['mouseenter',1],['blur',0],['mouseleave',0]].forEach(([e,v])=>leg.addEventListener(e,()=>{parada=!!v;anda();}));para.addEventListener('click',()=>{quer=!quer;anda();});
  document.addEventListener('visibilitychange',anda);new IntersectionObserver(e=>{ve=e[0].isIntersecting;anda();},{threshold:.25}).observe(carr);
  let x0=null,y0=0;carr.addEventListener('touchstart',e=>{x0=e.touches[0].clientX;y0=e.touches[0].clientY;},{passive:true});
  carr.addEventListener('touchend',e=>{if(x0===null)return;const d=e.changedTouches[0].clientX-x0,v=e.changedTouches[0].clientY-y0;x0=null;if(Math.abs(d)>48&&Math.abs(d)>Math.abs(v)*1.5)escolhe(k+(d<0?1:-1));},{passive:true});
  const arranca=()=>setTimeout(()=>traz(1),800);if(document.readyState==='complete')arranca();else addEventListener('load',arranca);}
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
