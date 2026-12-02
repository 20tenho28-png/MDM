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
- as ligações internas (href e src começados por /, e cada endereço dos srcset) apontam para ficheiros que existem;
- cada pacote de CSS e de JS em /assets/b/ tem no nome o resumo (sha1) do próprio conteúdo;
- o registo publicado tem a versão carimbada (a meta «versao-registo» do registo/index.html igual ao registo/versao.txt).

A versão do registo é um resumo (sha256, 12 algarismos) dos ficheiros do registo publicados: a app aberta num aparelho
compara a sua com o versao.txt e avisa quando há uma nova (registo/index.html, «Versão nova do registo»).

CSS e JS do site/ (a página fica igual; os ficheiros em site/ não mudam):
- as folhas de estilo seguidas de cada página (<link rel="stylesheet" href="/assets/....css">) passam a um só ficheiro,
  /assets/b/<resumo>.css, com as folhas pela mesma ordem e sem comentários nem espaços a mais (páginas com as mesmas
  folhas partilham o ficheiro). Assim o browser espera por um pedido em vez de três a cinco antes de mostrar a página;
- os scripts clássicos (/assets/site.js, ...) passam a /assets/b/<nome>.<resumo>.js (cópia igual) e o módulo da
  calculadora leva ?v=<resumo> (importa os .mjs pelo caminho relativo, por isso fica em /assets/).
Um conteúdo novo dá um nome novo, por isso /assets/b/* fica um ano em cache (netlify.toml). /assets/*.css e *.js
continuam publicados com o nome de sempre, sem cache longa.

Uso, a partir de website/:  python3 publica.py   (MDM_OUT=pasta para publicar noutro sítio: só apaga uma pasta que ele ou o
build.py geraram, com o ficheiro .gerado-por-build, uma pasta vazia ou nova, ou o public/ de sempre)
O site antigo (build.py, src/) continua no repositório: a página da equipa e a skill «ORÇAMENTO MDM» usam os dados
(data/), as contas (netlify/lib/) e as letras (assets/fonts/) dele. README.md, «Visual novo».
"""
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
OUT = Path(os.environ.get("MDM_OUT") or ROOT / "public").resolve()
NAO_PUBLICAR = {"LEIA-ME.md", "PLANO-MELHORIAS.md", "PLANO-IMPLEMENTACAO.md", "AGENTES.md"}
CAMPOS = ["form-name", "subject", "pagina", "triagem", "potencia", "estimativa", "nome", "email", "telefone", "servico",
          "mensagem", "bot-field"]
FORMULARIOS = ["orcamento", "orcamento-comercial"]
FORA = ("/api/", "/gestao", "/en/gestao")   # do servidor antigo; o site trata o 404
# ficheiro que cada pasta gerada leva, o mesmo do build.py: ao gerar de novo, só se apaga uma pasta com ele (limpa_saida),
# e o build.py --check a seguir ao publica.py, na mesma pasta, também a reconhece
MARCA_SAIDA = ".gerado-por-build"
FONTES = (SITE, ROOT / "equipa", ROOT / "registo", ROOT / "marcar", ROOT / "assets", ROOT / "data")
# o lugar da versão no registo/index.html do repositório (vazio), e o mesmo com a versão
VERSAO_VAZIA = '<meta name="versao-registo" content="">'
VERSAO_RE = re.compile(r'<meta name="versao-registo" content="([^"]*)">')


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


def carimba_registo():
    """Escreve a versão do registo publicado (o resumo dos seus ficheiros, antes do carimbo) na meta «versao-registo» do
    registo/index.html e em registo/versao.txt. Sem o lugar da versão na página, não carimba (o confere() avisa)."""
    reg = OUT / "registo"
    resumo = hashlib.sha256()
    for f in sorted(x for x in reg.rglob("*") if x.is_file()):
        resumo.update(f.relative_to(reg).as_posix().encode("utf-8") + b"\0" + f.read_bytes() + b"\0")
    versao = resumo.hexdigest()[:12]
    pagina = reg / "index.html"
    texto = pagina.read_text(encoding="utf-8")
    if texto.count(VERSAO_VAZIA) != 1:
        return
    pagina.write_text(texto.replace(VERSAO_VAZIA, VERSAO_VAZIA.replace('""', f'"{versao}"')), encoding="utf-8")
    (reg / "versao.txt").write_text(versao + "\n", encoding="utf-8")


PACOTES = "assets/b"   # CSS e JS com o resumo do conteúdo no nome (cache de um ano, netlify.toml)
FOLHAS = re.compile(r'<link rel="stylesheet" href="/assets/[\w-]+\.css">(?:\s*<link rel="stylesheet" href="/assets/[\w-]+\.css">)*')
FOLHA = re.compile(r'<link rel="stylesheet" href="/assets/([\w-]+\.css)">')
SCRIPT = re.compile(r'<script( type="module")? src="/assets/([\w-]+\.js)"')
# letras do título principal (h1: Archivo 600; o <em> do h1, quando o há, em Newsreader itálico): pedidas logo com o
# HTML, em vez de só depois de chegar o CSS. Só se a folha da página as declara (senão o browser avisa que não as usou).
LETRA_H1 = "/assets/fonts/archivo-latin-600-normal.woff2"
LETRA_H1_EM = "/assets/fonts/newsreader-latin-400-italic.woff2"


def resumo(dados):
    return hashlib.sha1(dados.encode("utf-8") if isinstance(dados, str) else dados).hexdigest()[:10]


def minifica_css(css):
    """Tira os comentários e os espaços a mais, sem mexer no resto: o texto entre aspas, o que está dentro de url(...)
    e os escapes (\\) ficam como estão. Só se apagam espaços junto de { } ; , > ) e a seguir a (, e o ; antes de }."""
    saida = []          # pedaços já escritos
    ultimo = ""         # último carácter de código escrito ("" no início ou depois de texto literal)
    espaco = False      # há espaço (ou comentário) por escrever antes do próximo pedaço
    i, n = 0, len(css)

    def escreve(pedaco, codigo):
        nonlocal ultimo, espaco
        if espaco and saida and not (ultimo and ultimo in "{};,>(") and not (codigo and pedaco[0] in "{};,>)"):
            saida.append(" ")
        espaco = False
        if codigo and pedaco == "}" and ultimo == ";":
            saida.pop()
        saida.append(pedaco)
        ultimo = pedaco[-1] if codigo else ""

    while i < n:
        c = css[i]
        if css.startswith("/*", i):
            fim = css.find("*/", i + 2)
            if fim < 0:
                raise ValueError("comentário de CSS por fechar")
            i, espaco = fim + 2, True
        elif c in " \t\r\n\f":
            i, espaco = i + 1, True
        elif c in "\"'":
            j = i + 1
            while j < n and css[j] != c:
                if css[j] == "\\":
                    j += 1
                elif css[j] in "\r\n":
                    raise ValueError("texto de CSS por fechar")
                j += 1
            if j >= n:
                raise ValueError("texto de CSS por fechar")
            escreve(css[i:j + 1], False)
            i = j + 1
        elif c == "\\":
            escreve(css[i:i + 2], False)
            i += 2
        elif css[i:i + 4].lower() == "url(" and not (i and (css[i - 1].isalnum() or css[i - 1] in "-_")):
            j = i + 4
            while j < n and css[j] in " \t\r\n\f":
                j += 1
            if j < n and css[j] in "\"'":
                escreve(css[i:i + 4], True)   # url("...") : o texto segue pelo caminho das aspas
                i = j
            else:
                fim = css.find(")", j)
                if fim < 0:
                    raise ValueError("url( por fechar")
                escreve(css[i:fim + 1], False)
                i = fim + 1
        else:
            escreve(c, True)
            i += 1
    return "".join(saida).strip()


def empacota():
    """Junta as folhas de estilo seguidas de cada página num só ficheiro e dá aos scripts um endereço com o resumo do
    conteúdo (o docstring do módulo explica porquê)."""
    pacotes = OUT / PACOTES
    pacotes.mkdir(parents=True, exist_ok=True)
    assets = OUT / "assets"
    feitos = {}   # folhas da página (tuplo) → nome do pacote
    textos = {}   # nome do pacote → CSS

    def pacote_css(nomes):
        chave = tuple(nomes)
        if chave not in feitos:
            css = "\n".join(minifica_css((assets / nome).read_text(encoding="utf-8")) for nome in nomes) + "\n"
            for alvo in re.findall(r'url\(\s*["\']?([^"\')\s]*)', css):
                if not alvo.startswith(("/", "data:", "#")):
                    raise ValueError(f"url relativo em {nomes}: {alvo} (o pacote fica noutra pasta)")
            nome = f"{resumo(css)}.css"
            (pacotes / nome).write_bytes(css.encode("utf-8"))
            feitos[chave] = nome
            textos[nome] = css
        return feitos[chave]

    def letras(nome, html):
        h1 = re.search(r"<h1[\s>].*?</h1>", html, re.S)
        if not h1:
            return ""
        pedir = [LETRA_H1] + ([LETRA_H1_EM] if "<em" in h1.group(0) else [])
        return "".join(f'<link rel="preload" href="{u}" as="font" type="font/woff2" crossorigin>'
                       for u in pedir if f"url('{u}')" in textos[nome] or f'url("{u}")' in textos[nome] or f"url({u})" in textos[nome])

    scripts = {}

    def endereco_js(modulo, nome):
        if nome not in scripts:
            if modulo:
                # o módulo importa ./*.mjs pelo caminho relativo: fica em /assets/ com ?v= (o resumo conta os .mjs)
                dados = (assets / nome).read_bytes() + b"".join(f.read_bytes() for f in sorted(assets.glob("*.mjs")))
                scripts[nome] = f"/assets/{nome}?v={resumo(dados)}"
            else:
                dados = (assets / nome).read_bytes()
                novo = f"{nome[:-3]}.{resumo(dados)}.js"
                (pacotes / novo).write_bytes(dados)
                scripts[nome] = f"/{PACOTES}/{novo}"
        return scripts[nome]

    for f in sorted(OUT.rglob("*.html")):
        rel = f.relative_to(OUT).parts[0]
        if rel in ("equipa", "registo", "marcar"):
            continue
        with open(f, encoding="utf-8", newline="") as h:
            texto = h.read()
        grupos = FOLHAS.findall(texto)
        if len(grupos) > 1:
            raise ValueError(f"{f.relative_to(OUT)}: folhas de estilo em mais de um sítio")
        if grupos:
            nome = pacote_css(FOLHA.findall(grupos[0]))
            texto = texto.replace(grupos[0], f'{letras(nome, texto)}<link rel="stylesheet" href="/{PACOTES}/{nome}">', 1)
        texto = SCRIPT.sub(lambda m: f'<script{m.group(1) or ""} src="{endereco_js(bool(m.group(1)), m.group(2))}"', texto)
        with open(f, "w", encoding="utf-8", newline="") as h:
            h.write(texto)


def publica():
    limpa_saida()
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(SITE, OUT, ignore=lambda pasta, nomes: [n for n in nomes if n in NAO_PUBLICAR])
    (OUT / MARCA_SAIDA).write_text("Pasta gerada pelo publica.py do site da MDM. Ao gerar de novo, o publica.py e o build.py só "
                                   "apagam uma pasta com este ficheiro.\n", encoding="utf-8")
    shutil.copytree(ROOT / "equipa", OUT / "equipa")
    # registo de pedidos da equipa (registo/, uso interno): só a app; o LEIA-ME e o SQL do Supabase ficam no repositório
    shutil.copytree(ROOT / "registo", OUT / "registo", ignore=lambda pasta, nomes: [n for n in nomes if n in NAO_PUBLICAR or n == "supabase"])
    carimba_registo()
    # página pública para o cliente escolher o dia da visita (marcar/?t=<código>, registo/supabase/agenda.sql)
    shutil.copytree(ROOT / "marcar", OUT / "marcar")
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
    empacota()
    return site


def confere():
    problemas = []
    # o SQL e as funções do servidor (registo/supabase, com functions/faturacao) nunca se publicam
    for f in OUT.rglob("*"):
        if f.suffix in {".sql", ".ts"} or f.name == "supabase":
            problemas.append(f"{f.relative_to(OUT).as_posix()}: ficheiro do servidor no site publicado")
    pagina, ficheiro = OUT / "registo/index.html", OUT / "registo/versao.txt"
    m = VERSAO_RE.findall(pagina.read_text(encoding="utf-8")) if pagina.exists() else []
    versao = ficheiro.read_text(encoding="utf-8").strip() if ficheiro.exists() else ""
    if len(m) != 1 or not re.fullmatch(r"[0-9a-f]{12}", m[0]) or m[0] != versao:
        problemas.append("registo/index.html: sem a versão carimbada (uma só meta «versao-registo», igual ao registo/versao.txt);"
                         " o aviso de versão nova não funcionaria")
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
    # pacotes: o nome leva o resumo do conteúdo (senão a cache de um ano servia um ficheiro velho)
    for f in sorted((OUT / PACOTES).glob("*")):
        if f.name.split(".")[-2] != resumo(f.read_bytes()):
            problemas.append(f"{PACOTES}/{f.name}: o nome não corresponde ao conteúdo")
    original = (OUT / "assets/assistant.js").read_bytes()

    def carrega_assistant(src):
        caminho = OUT / src.split("?")[0].lstrip("/")
        return src.split("?")[0] in ("/assets/assistant.js", f"/{PACOTES}/assistant.{resumo(original)}.js") \
            and caminho.is_file() and caminho.read_bytes() == original

    for f in sorted(OUT.rglob("*")):
        if f.suffix not in {".html", ".js", ".css", ".xml", ".txt"} or not f.is_file():
            continue
        texto = f.read_text(encoding="utf-8")
        rel = f.relative_to(OUT).as_posix()
        if "chatgpt.site" in texto:
            problemas.append(f"{rel}: endereço do alojamento antigo (chatgpt.site)")
        if f.suffix != ".html":
            continue
        if 'id="quote-form"' in texto and not any(carrega_assistant(s) for s in re.findall(r'<script[^>]* src="([^"]+)"', texto)):
            problemas.append(f"{rel}: tem o formulário mas não carrega /assets/assistant.js")
        if not rel.startswith(("equipa/", "registo/", "marcar/")):
            for alvo in re.findall(r'<link rel="stylesheet" href="(/assets/[^"]+)"', texto):
                if not alvo.startswith(f"/{PACOTES}/"):
                    problemas.append(f"{rel}: folha de estilo fora do pacote {alvo}")
            for alvo in re.findall(r'<script[^>]* src="(/assets/[^"]+)"', texto):
                if not alvo.startswith(f"/{PACOTES}/") and "?v=" not in alvo:
                    problemas.append(f"{rel}: script sem o resumo no endereço {alvo}")
        for alvo in re.findall(r'(?:href|src)="(/[^"#?]*)', texto):
            if alvo.startswith(FORA) or alvo.startswith("//"):
                continue
            caminho = OUT / alvo.lstrip("/")
            if caminho.is_dir():
                caminho = caminho / "index.html"
            if not caminho.exists():
                problemas.append(f"{rel}: ligação partida {alvo}")
        for conjunto in re.findall(r'srcset="([^"]*)"', texto):
            for parte in conjunto.split(","):
                alvo = parte.strip().split()[0] if parte.strip() else ""
                if not alvo.startswith("/") or alvo.startswith("//"):
                    problemas.append(f"{rel}: srcset com endereço que não começa por / ({alvo!r})")
                elif not (OUT / alvo.lstrip("/").split("?")[0]).exists():
                    problemas.append(f"{rel}: ligação partida no srcset {alvo}")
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
