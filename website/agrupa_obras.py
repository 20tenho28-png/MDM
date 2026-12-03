import re,pathlib,shutil,html
SITE=pathlib.Path('site'); IMG=SITE/'assets/img'; SRC=pathlib.Path('assets/img/obras')
G={ # serviço -> obras (as três primeiras aparecem na página inicial)
 'ar-condicionado':['escritorio-com-vista-para-a-ponte','unidade-midea-sobre-moscavide','par-de-unidades-em-cobertura','vrf-ao-lado-do-solar-termico','central-de-sete-unidades','cozinha-em-acabamento-escuro','sala-com-mobiliario-protegido','quarto-com-cortinados-claros','mural-em-parede-lisa','unidade-de-condutas-em-teto','montagem-em-consola','substituicao-em-rua-comercial','tubagem-a-prumo-no-terraco','tres-unidades-em-pavilhao','parque-de-unidades-em-pavilhao'],
 'manutencao':['diagnostico-com-a-maquina-aberta','reparacao-no-telhado','revisao-de-conduta-em-teto-falso'],
 'bombas-de-calor':['bomba-de-calor-para-moradia','chiller-e-deposito-na-varanda','termoacumulador-em-armario'],
 'ventilacao':['condutas-espiraladas-em-fachada','grupo-de-aspiracao-em-cave','revisao-de-conduta-em-teto-falso','parque-de-unidades-em-pavilhao'],
 'eletricidade':['unidade-suspensa-quadro-aberto'],
}
assert len({o for v in G.values() for o in v})==24
L={'pt':dict(pre='',nome={'ar-condicionado':'ar condicionado','manutencao':'manutenção','bombas-de-calor':'bombas de calor e águas quentes','ventilacao':'ventilação','eletricidade':'eletricidade'},
   tit=lambda n,s:f'Obras de {s}', todas=lambda n,s:f'Ver as {n} obras de {s}',
   h2={'ar-condicionado':'15 obras<br>de ar condicionado.','manutencao':'3 obras<br>de manutenção.','bombas-de-calor':'3 obras de bombas de calor<br>e águas quentes.','ventilacao':'4 obras<br>de ventilação.','eletricidade':'1 obra<br>de eletricidade.'}),
 'en':dict(pre='/en',nome={'ar-condicionado':'air conditioning','manutencao':'maintenance','bombas-de-calor':'heat pump and hot water','ventilacao':'ventilation','eletricidade':'electrical'},
   tit=lambda n,s:f'{s[0].upper()+s[1:]} projects', todas=lambda n,s:f'See all {n} {s} projects',
   h2={'ar-condicionado':'15 air conditioning<br>projects.','manutencao':'3 maintenance<br>projects.','bombas-de-calor':'3 heat pump and<br>hot water projects.','ventilacao':'4 ventilation<br>projects.','eletricidade':'1 electrical<br>project.'})}
for lang,t in L.items():
    base=SITE/('en' if lang=='en' else '.')
    lista=(base/'obras.html').read_text()
    card={}
    for m in re.finditer(r'<a class="project-card"[^>]*href="'+t['pre']+r'/obras/([\w-]+)\.html">.*?</a>',lista,re.S): card[m.group(1)]=m.group(0)
    assert len(card)==24,(lang,len(card))
    def mini(o):
        c=card[o]; foto=re.search(r'/assets/img/(foto-\d+)-800\.webp',c).group(1)
        alt=re.search(r'alt="([^"]*)"',c).group(1); h3=re.search(r'<h3>([^<]*)</h3>',c).group(1)
        for ext in ('avif','webp'):
            d=IMG/f'{foto}-400.{ext}'
            if not d.exists(): shutil.copy2(SRC/f'{foto}-400.{ext}',d)
        return (f'<a class="work-mini" href="{t["pre"]}/obras/{o}.html"><picture><source type="image/avif" srcset="/assets/img/{foto}-400.avif"><img src="/assets/img/{foto}-400.webp" alt="{alt}" width="400" height="300" loading="lazy" decoding="async"></picture><span>{h3}</span></a>')
    # página inicial
    p=base/'index.html'; s=p.read_text()
    assert 'class="service-works"' not in s
    for sv,obras in G.items():
        n=len(obras); nome=t['nome'][sv]
        bloco='<div class="service-works"><h4>'+t['tit'](n,nome)+'</h4><div class="work-minis">'+''.join(mini(o) for o in obras[:3])+'</div>'+(f'<a class="text-link" href="{t["pre"]}/servicos/{sv}.html#obras-servico">'+t['todas'](n,nome)+'</a>' if n>3 else '')+'</div>'
        i=s.index(f'id="panel-{sv}"'); j=s.index('</div></div></div>',s.index('class="service-actions"',i))
        s=s[:j+len('</div>')]+bloco+s[j+len('</div>'):]
    # a secção de obras à parte sai: as obras passam a estar dentro de cada solução
    i=s.index('<section class="project-section" id="obras">'); j=s.index('</section>',i)+len('</section>')
    s=s[:i]+s[j:]
    p.write_text(s)
    # páginas de serviço: todas as obras desse serviço
    for sv,obras in G.items():
        p=base/'servicos'/f'{sv}.html'; s=p.read_text()
        i=s.index('<section class="section wrap related">'); j=s.index('</section>',i)+len('</section>')
        ant=s[i:j]; link=re.search(r'<a class="text-link" href="[^"]*">[^<]*</a>',ant).group(0)
        s=s[:i]+'<section class="section wrap related" id="obras-servico"><div class="section-heading"><h2>'+t['h2'][sv]+'</h2>'+link+'</div><div class="project-grid">'+''.join(card[o] for o in obras)+'</div></section>'+s[j:]
        p.write_text(s)
print('ok')
