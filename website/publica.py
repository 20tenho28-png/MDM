#!/usr/bin/env python3
"""Publica o site: o visual novo (site/, HTML estático em PT e EN, sem build) vai para public/, com a página interna
da equipa (equipa/), o registo de pedidos da equipa (registo/), a página onde o cliente escolhe o dia da visita
(marcar/) e as letras de que ela precisa. O Netlify corre isto em cada publicação (netlify.toml).

Enquanto data/site.json tiver "preview": true, o site fica fora dos motores de busca: public/_headers com
X-Robots-Tag: noindex em todos os endereços e robots.txt com Disallow: /. Sem "preview", ficam o robots.txt e o
sitemap.xml do site/.

No fim confere o que publicou e sai com 1 se alguma coisa estiver mal:
- /formularios.html declara os dois formulários do Netlify (orcamento e orcamento-comercial), com os campos que
  assets/assistant.js envia;
- nenhuma página com o formulário (#quote-form) fica sem assets/assistant.js, e nada envia para /api/requests (o
  servidor do alojamento antigo, que no Netlify não existe);
- nenhum endereço do alojamento antigo (chatgpt.site);
- as ligações internas (href e src começados por /) apontam para ficheiros que existem;
- o registo publicado está bem (registo/publica_registo.py, confere).

O registo (o ERP da equipa) e a página de marcação publicam-se por registo/publica_registo.py: este ficheiro só o chama,
e mudar o site não mexe no registo.

Uso, a partir de website/:  python3 publica.py   (MDM_OUT=pasta para publicar noutro sítio: só apaga uma pasta que ele ou o
build.py geraram, com o ficheiro .gerado-por-build, uma pasta vazia ou nova, ou o public/ de sempre)
O site antigo (build.py, src/) continua no repositório: a página da equipa e a skill «ORÇAMENTO MDM» usam os dados
(data/), as contas (netlify/lib/) e as letras (assets/fonts/) dele. README.md, «Visual novo».
"""
import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
OUT = Path(os.environ.get("MDM_OUT") or ROOT / "public").resolve()
NAO_PUBLICAR = {"LEIA-ME.md", "PLANO-MELHORIAS.md", "PLANO-IMPLEMENTACAO.md", "AGENTES.md", "REPOR.md"}
CAMPOS = ["form-name", "subject", "pagina", "triagem", "potencia", "estimativa", "nome", "email", "telefone", "servico",
          "mensagem", "bot-field"]
FORMULARIOS = ["orcamento", "orcamento-comercial"]
FORA = ("/api/", "/gestao", "/en/gestao")   # do servidor antigo; o site trata o 404
# ficheiro que cada pasta gerada leva, o mesmo do build.py: ao gerar de novo, só se apaga uma pasta com ele (limpa_saida),
# e o build.py --check a seguir ao publica.py, na mesma pasta, também a reconhece
MARCA_SAIDA = ".gerado-por-build"
FONTES = (SITE, ROOT / "equipa", ROOT / "registo", ROOT / "marcar", ROOT / "assets", ROOT / "data")
sys.dont_write_bytecode = True   # sem __pycache__ dentro de registo/
sys.path.insert(0, str(ROOT / "registo"))
import publica_registo  # noqa: E402  (registo/publica_registo.py: o registo à parte do site)


def saida_antiga(p):
    """public/ gerado antes de haver MARCA_SAIDA (num clone antigo), pelo publica.py ou pelo build.py: só com nomes que o
    programa escreve, e com a página inicial. O mesmo que o saida_antiga do build.py."""
    if p != ROOT / "public":
        return False
    tem = {x.name for x in p.iterdir()}
    nomes = {x.name for x in SITE.iterdir()} | {"equipa", "registo", "marcar", "assets", "_headers", "robots.txt"}
    if tem <= nomes and {"index.html", "assets"} <= tem:
        return True
    # o do build.py (site antigo, em src/pages)
    paginas = ROOT / "src" / "pages"
    if not paginas.is_dir():
        return False
    nomes = {x.name for x in paginas.iterdir()} | {"assets", "equipa", "registo", "obras", "formularios.html", "sitemap.xml",
                                                   "robots.txt", "_headers"}
    return tem <= nomes and {"index.html", "sitemap.xml", "assets"} <= tem


def limpa_saida():
    """Apaga a saída anterior, só se for uma pasta que o publica.py ou o build.py geraram (com MARCA_SAIDA), vazia ou o public/ antigo.
    MDM_OUT aceita qualquer caminho, e um engano (MDM_OUT=., MDM_OUT=~) apagaria o site ou a pasta pessoal: pára antes.
    As mesmas recusas do build.py (limpa_saida)."""
    p, casa = OUT, Path.home().resolve()
    porque = ""
    if p == Path(p.anchor) or p == casa or p in casa.parents:
        porque = "é a raiz do disco ou a pasta pessoal"
    elif p == ROOT or p in ROOT.parents:
        porque = "é a pasta do site ou uma pasta acima dela"
    elif ".git" in p.parts:
        porque = "fica dentro de uma pasta .git"
    elif any(p == d or d in p.parents for d in FONTES):
        porque = "fica dentro das fontes do site (site/, equipa/, registo/, marcar/, assets/ ou data/)"
    elif p.exists() and not p.is_dir():
        porque = "não é uma pasta"
    elif p.exists() and any((p / x).exists() for x in ("build.py", "publica.py", "data", ".git")):
        porque = "tem build.py, publica.py, data/ ou .git: parece código, não um site gerado"
    elif p.exists() and any(p.iterdir()) and not (p / MARCA_SAIDA).is_file() and not saida_antiga(p):
        porque = f"não está vazia e não tem o ficheiro {MARCA_SAIDA}, que o publica.py e o build.py deixam nas pastas que geram"
    if porque:
        raise SystemExit(f"publica.py: não apago {p}: {porque}. MDM_OUT tem de ser uma pasta nova, vazia ou já gerada pelo "
                         "publica.py ou pelo build.py. Escolha outra pasta, ou apague esta à mão se tiver a certeza.")


def publica():
    limpa_saida()
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SITE, OUT, ignore=lambda pasta, nomes: [n for n in nomes if n in NAO_PUBLICAR])
    (OUT / MARCA_SAIDA).write_text("Pasta gerada pelo publica.py do site da MDM. Ao gerar de novo, o publica.py e o build.py só "
                                   "apagam uma pasta com este ficheiro.\n", encoding="utf-8")
    shutil.copytree(ROOT / "equipa", OUT / "equipa")
    # o registo (ERP) e a página de marcação: registo/publica_registo.py
    publica_registo.copia(ROOT, OUT, NAO_PUBLICAR)
    # a página da equipa usa ../assets/fonts e ../assets/img/logo-mdm.svg: junta as letras que o visual novo não tem
    for f in (ROOT / "assets/fonts").glob("*.woff2"):
        destino = OUT / "assets/fonts" / f.name
        if not destino.exists():
            shutil.copy2(f, destino)
    logo = OUT / "assets/img/logo-mdm.svg"
    if not logo.exists():
        shutil.copy2(ROOT / "assets/img/logo-mdm.svg", logo)
    site = json.loads((ROOT / "data/site.json").read_text(encoding="utf-8"))
    if site.get("preview"):
        (OUT / "_headers").write_text("/*\n  X-Robots-Tag: noindex\n", encoding="utf-8")
        (OUT / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
    return site


def confere():
    problemas = []
    # o SQL e as funções do servidor (registo/supabase, com functions/faturacao) nunca se publicam
    for f in OUT.rglob("*"):
        if f.suffix in {".sql", ".ts"} or f.name == "supabase":
            problemas.append(f"{f.relative_to(OUT).as_posix()}: ficheiro do servidor no site publicado")
    problemas += publica_registo.confere(OUT)
    form = (OUT / "formularios.html").read_text(encoding="utf-8") if (OUT / "formularios.html").exists() else ""
    for nome in FORMULARIOS:
        m = re.search(rf'<form name="{nome}"[^>]*data-netlify="true"[^>]*>(.*?)</form>', form, re.S)
        if not m:
            problemas.append(f"formularios.html: falta o formulário Netlify «{nome}»")
            continue
        nomes = set(re.findall(r'name="([^"]+)"', m.group(1)))
        falta = [c for c in CAMPOS if c not in nomes]
        if falta:
            problemas.append(f"formularios.html, «{nome}»: faltam os campos {', '.join(falta)}")
    js = (OUT / "assets/assistant.js").read_text(encoding="utf-8")
    if "/api/requests" in js:
        problemas.append("assets/assistant.js ainda envia para /api/requests (no Netlify não existe)")
    for c in CAMPOS[1:]:
        if f"'{c}'" not in js and not re.search(rf"[{{,]\s*{re.escape(c)}\s*[:,}}]", js):
            problemas.append(f"assets/assistant.js não envia o campo «{c}»")
    for f in sorted(OUT.rglob("*")):
        if f.suffix not in {".html", ".js", ".css", ".xml", ".txt"} or not f.is_file():
            continue
        texto = f.read_text(encoding="utf-8")
        rel = f.relative_to(OUT).as_posix()
        if "chatgpt.site" in texto:
            problemas.append(f"{rel}: endereço do alojamento antigo (chatgpt.site)")
        if f.suffix != ".html":
            continue
        if 'id="quote-form"' in texto and "/assets/assistant.js" not in texto:
            problemas.append(f"{rel}: tem o formulário mas não carrega /assets/assistant.js")
        for alvo in re.findall(r'(?:href|src)="(/[^"#?]*)', texto):
            if alvo.startswith(FORA) or alvo.startswith("//"):
                continue
            caminho = OUT / alvo.lstrip("/")
            if caminho.is_dir():
                caminho = caminho / "index.html"
            if not caminho.exists():
                problemas.append(f"{rel}: ligação partida {alvo}")
    return problemas


def main():
    site = publica()
    problemas = confere()
    paginas = len(list(OUT.rglob("*.html")))
    print(f"Publicado em {OUT}: {paginas} páginas HTML" + (" (pré-visualização: fora dos motores de busca)" if site.get("preview") else ""))
    for p in problemas:
        print("PROBLEMA:", p)
    return 1 if problemas else 0


if __name__ == "__main__":
    sys.exit(main())
