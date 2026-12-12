#!/usr/bin/env python3
"""
Converte un export Google Takeout di un Google Site (nuove Sites) in contenuti
per il catalogo (Astro).

Uso:
  python3 migra_google_sites.py <cartella DRAFT o PUBLISHED> <cartella output> [--solo "Titolo pagina radice"] [--immagini]

Produce:
  <output>/catalogo/*.md   pagine del catalogo (corsi, anni, guide, design week, recensioni)
  <output>/progetti/*.md   pagine radice dei progetti (con identità)
  <output>/fasi/*.md       sottopagine dei progetti
  <output>/media/<slug>/   immagini (solo con --immagini: ridimensionate a 1920px, WebP)
  <output>/report.json     inventario: embed da recuperare, immagini problematiche, pagine fuori menu
"""
import sys, os, re, json, html, shutil, argparse, unicodedata, urllib.parse
from bs4 import BeautifulSoup, NavigableString, Tag

# ---------------------------------------------------------------- utilità

def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s or "pagina"

def clean_ws(s):
    return re.sub(r"\s+", " ", s).strip()

def unwrap_google(url):
    if "google.com/url" in url:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query).get("q")
        if q:
            return q[0]
    return url

def media_name(src):
    return os.path.splitext(src.split("/")[-1])[0] + ".webp"

def yaml_str(s):
    return json.dumps(s, ensure_ascii=False)

def to_yaml(obj, ind=0):
    """YAML minimale e leggibile (stringhe sempre tra virgolette JSON)."""
    sp = "  " * ind
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if v is None or v == [] or v == {} or v == "":
                continue
            if isinstance(v, (dict, list)):
                out.append(f"{sp}{k}:")
                out.append(to_yaml(v, ind + 1))
            else:
                out.append(f"{sp}{k}: {scalar(v)}")
    elif isinstance(obj, list):
        for it in obj:
            if isinstance(it, dict):
                first = True
                for k, v in it.items():
                    if v is None or v == [] or v == "":
                        continue
                    pre = f"{sp}- " if first else f"{sp}  "
                    first = False
                    if isinstance(v, (dict, list)):
                        out.append(f"{pre}{k}:")
                        out.append(to_yaml(v, ind + 2))
                    else:
                        out.append(f"{pre}{k}: {scalar(v)}")
            else:
                out.append(f"{sp}- {scalar(it)}")
    return "\n".join(x for x in out if x != "")

def scalar(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    return yaml_str(str(v))

# ---------------------------------------------------------------- testo → markdown

def inline_md(el, top=True):
    """Converte il contenuto inline di un <p>/<h*>/<li> in Markdown."""
    parts = []
    for node in el.children:
        if isinstance(node, NavigableString):
            parts.append(html.unescape(str(node)))
            continue
        if not isinstance(node, Tag):
            continue
        if node.name == "br":
            parts.append("  \n")
            continue
        inner = inline_md(node, top=False)
        style = node.get("style", "")
        if node.name == "a":
            href = unwrap_google(node.get("href", ""))
            if href and not href.startswith("#"):
                parts.append(f"[{inner.strip()}]({href})" if inner.strip() else "")
            else:
                parts.append(inner)
        elif node.name in ("b", "strong") or re.search(r"font-weight:\s*(700|bold)", style):
            parts.append(f"**{inner.strip()}** " if inner.strip() else inner)
        elif node.name in ("i", "em") or "font-style: italic" in style:
            parts.append(f"*{inner.strip()}* " if inner.strip() else inner)
        else:
            parts.append(inner)
    s = "".join(parts)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\*\* ([.,;:!?])", r"**\1", s)
    return s.strip() if top else s

# ---------------------------------------------------------------- menu → gerarchia

def read_nav(path):
    soup = BeautifulSoup(open(path, encoding="utf-8").read(), "html.parser")
    nav = soup.find("nav")
    nodes = []

    def walk(ul, parent, depth):
        order = 0
        for li in ul.find_all("li", recursive=False):
            a = li.find("a")
            if not a:
                continue
            order += 1
            title = clean_ws(a.get_text(" ", strip=True))
            href = urllib.parse.unquote(a.get("href", ""))
            node = {"title": title, "file": href, "parent": parent, "order": order, "depth": depth}
            nodes.append(node)
            for sub in li.find_all("ul"):
                if sub.find_parent("li") is li:
                    walk(sub, node, depth + 1)

    walk(nav.find("ul"), None, 0)
    return nodes

# ---------------------------------------------------------------- pagina → blocchi

PREVNEXT = re.compile(r"^\s*(<-|←)?\s*(prev|next|precedente|successiv)", re.I)

def section_style(cls):
    # classi del tema Google Sites: lQAHbd = "enfasi 2" (accento), qeLZfd = "enfasi 1" (tenue)
    if "lQAHbd" in cls:
        return "accento"
    if "qeLZfd" in cls:
        return "tenue"
    return None

def parse_page(path, media_prefix):
    soup = BeautifulSoup(open(path, encoding="utf-8").read(), "html.parser")
    sections = soup.body.find_all("section")
    hero = None
    blocks = []
    report = {"embed": [], "immagini": []}

    for i, sec in enumerate(sections):
        cls = sec.get("class", [])
        style = section_style(cls)
        bg = re.findall(r'background-image:\s*url\(([^)]+)\)', str(sec))
        items = []
        for el in sec.find_all(["h1", "h2", "h3", "h4", "p", "img", "iframe", "ul", "ol"]):
            if el.find_parent("nav"):
                continue
            if el.name in ("h1", "h2", "h3", "h4"):
                t = inline_md(el)
                if t:
                    al = re.search(r"text-align:\s*(\w+)", el.get("style", ""))
                    items.append({"k": "h", "lv": int(el.name[1]), "text": t, "center": bool(al and al.group(1) == "center")})
            elif el.name == "p":
                if el.find_parent("li"):
                    continue
                t = inline_md(el)
                if t and not PREVNEXT.match(t):
                    al = re.search(r"text-align:\s*(\w+)", el.get("style", ""))
                    items.append({"k": "p", "text": t, "center": bool(al and al.group(1) == "center")})
            elif el.name in ("ul", "ol"):
                lis = [inline_md(li) for li in el.find_all("li", recursive=False)]
                lis = [x for x in lis if x]
                if lis:
                    items.append({"k": "list", "items": lis, "ordered": el.name == "ol"})
            elif el.name == "img":
                src = urllib.parse.unquote(el.get("src", ""))
                if src.startswith("http"):
                    continue  # icone di Google
                items.append({"k": "img", "src": src})
            elif el.name == "iframe":
                src = el.get("src") or el.get("data-src") or ""
                items.append({"k": "embed", "src": src})
                report["embed"].append(src or "(embed senza URL: HTML/Figma incorporato, da verificare a mano)")

        # prima sezione con titolo = intestazione della pagina
        if i == 0 and (bg or any(x["k"] == "h" for x in items)):
            heads = [x["text"] for x in items if x["k"] == "h"]
            hero = {
                "titolo": heads[0] if heads else None,
                "sottotitolo": " ".join(heads[1:]) or None,
                "immagine": (media_prefix + media_name(urllib.parse.unquote(bg[0]))) if bg else None,
                "_src": urllib.parse.unquote(bg[0]) if bg else None,
            }
            continue
        if not items:
            continue
        # sezione finale "Esplora il progetto" / navigazione manuale: la rigeneriamo in automatico
        joined = " ".join(x.get("text", "") for x in items)
        if re.search(r"esplora il progetto", joined, re.I) or re.fullmatch(r"(\s*\S+\s*//)+.*", joined or "x"):
            continue

        blocks.extend(items_to_blocks(items, style, media_prefix))
    return hero, blocks, report

def md_from_items(items):
    out = []
    for x in items:
        if x["k"] == "h":
            out.append("#" * min(x["lv"] + 1, 4) + " " + x["text"])
        elif x["k"] == "p":
            out.append(x["text"])
        elif x["k"] == "list":
            for n, li in enumerate(x["items"], 1):
                out.append((f"{n}. " if x["ordered"] else "- ") + li)
    return "\n\n".join(out)

def items_to_blocks(items, style, media_prefix):
    imgs = [x for x in items if x["k"] == "img"]
    embeds = [x for x in items if x["k"] == "embed"]
    text = [x for x in items if x["k"] in ("h", "p", "list")]
    center = bool(text) and all(x.get("center") for x in text if x["k"] != "list")
    common = {"sfondo": style, "allineamento": "centro" if center else None}
    blocks = []

    def img_path(src):
        return media_prefix + media_name(src)

    # griglia: più immagini, ognuna seguita da una didascalia breve
    if len(imgs) >= 2:
        grid = []
        rest = []
        k = 0
        while k < len(items):
            x = items[k]
            if x["k"] == "img":
                cap = None
                if k + 1 < len(items) and items[k + 1]["k"] in ("p", "h") and len(items[k + 1]["text"]) < 90:
                    cap = items[k + 1]["text"]
                    k += 1
                grid.append({"immagine": img_path(x["src"]), "didascalia": cap, "_src": x["src"]})
            else:
                rest.append(x)
            k += 1
        # i testi lunghi tra le immagini (es. personas) restano come testo dopo la griglia
        intro = [x for x in rest if x["k"] != "embed"]
        if intro and len(intro) > len(grid):
            # contenuto più narrativo: alterna media+testo
            return alternate_blocks(items, common, img_path)
        b = {"tipo": "griglia", **common, "colonne": min(len(grid), 4), "elementi": grid}
        if intro:
            blocks.append({"tipo": "testo", **common, "corpo": md_from_items(intro)})
        blocks.append(b)
        for e in embeds:
            blocks.append({"tipo": "embed", **common, "url": e["src"]})
        return blocks

    if len(imgs) == 1 and text:
        first_is_img = items[0]["k"] == "img"
        blocks.append({"tipo": "media_testo", **common, "immagine": img_path(imgs[0]["src"]), "_src": imgs[0]["src"],
                       "lato_immagine": "sinistra" if first_is_img else "destra", "corpo": md_from_items(text)})
    else:
        if text:
            blocks.append({"tipo": "testo", **common, "corpo": md_from_items(text)})
        for im in imgs:
            blocks.append({"tipo": "immagine", **common, "immagine": img_path(im["src"]), "_src": im["src"], "larghezza": "piena"})
    for e in embeds:
        blocks.append({"tipo": "embed", **common, "url": e["src"]})
    return blocks

def alternate_blocks(items, common, img_path):
    """Sequenze immagine + testo (es. pagina Personas): un blocco media_testo per ogni immagine."""
    blocks, cur_img, cur_txt, lato = [], None, [], "sinistra"
    def flush():
        nonlocal cur_img, cur_txt, lato
        if cur_img and cur_txt:
            blocks.append({"tipo": "media_testo", **common, "immagine": img_path(cur_img), "_src": cur_img,
                           "lato_immagine": lato, "corpo": md_from_items(cur_txt)})
            lato = "destra" if lato == "sinistra" else "sinistra"
        elif cur_img:
            blocks.append({"tipo": "immagine", **common, "immagine": img_path(cur_img), "_src": cur_img, "larghezza": "piena"})
        elif cur_txt:
            blocks.append({"tipo": "testo", **common, "corpo": md_from_items(cur_txt)})
        cur_img, cur_txt = None, []
    for x in items:
        if x["k"] == "img":
            flush()
            cur_img = x["src"]
        elif x["k"] == "embed":
            flush()
            blocks.append({"tipo": "embed", **common, "url": x["src"]})
        else:
            cur_txt.append(x)
    flush()
    return blocks

# ---------------------------------------------------------------- classificazione

def classify(node, nodes_by_id):
    """Decide la collezione: 'progetti', 'fasi' o 'catalogo'."""
    chain = []
    n = node
    while n:
        chain.append(n)
        n = n["parent"]
    chain = chain[::-1]  # dalla radice
    # Corso > Anno (es. 2025/26) > Progetto > Fase > Sotto-fase
    if len(chain) >= 3 and re.match(r"\d{4}/\d{2}", chain[1]["title"]):
        return ("progetti" if len(chain) == 3 else "fasi"), chain[2]
    return "catalogo", None

# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--solo", help="converti solo questo progetto (titolo nel menu) e i suoi antenati")
    ap.add_argument("--immagini", action="store_true", help="copia e ottimizza le immagini (WebP, max 1920px)")
    ap.add_argument("--escludi", action="append", default=[], help="titolo di menu da escludere con tutte le sottopagine (ripetibile)")
    a = ap.parse_args()

    home = os.path.join(a.src, "Home page.html")
    nodes = read_nav(home)
    for n in nodes:
        n["slug"] = slugify(n["title"])
        if re.match(r"\d{4}/\d{2}", n["title"]) and n["parent"]:
            n["slug"] = slugify(n["parent"]["title"]) + "-" + n["slug"]
    # slug univoci
    seen = {}
    for n in nodes:
        base = n["slug"]
        if base in seen:
            p = n["parent"]
            n["slug"] = f"{slugify(p['title'])}-{base}" if p else f"{base}-{seen[base]}"
        seen[base] = seen.get(base, 0) + 1

    if a.escludi:
        def escluso(n):
            m = n
            while m:
                if m["title"] in a.escludi:
                    return True
                m = m["parent"]
            return False
        nodes = [n for n in nodes if not escluso(n)]

    if a.solo:
        root = next(n for n in nodes if n["title"] == a.solo)
        keep = set()
        for n in nodes:
            m = n
            while m:
                if m is root:
                    keep.add(id(n))
                    break
                m = m["parent"]
        m = root["parent"]
        while m:
            keep.add(id(m))
            m = m["parent"]
        keep.add(id(next(n for n in nodes if n["title"] == "Home page")))
        nodes = [n for n in nodes if id(n) in keep]

    report = {"pagine": 0, "per_collezione": {}, "embed_da_recuperare": [], "immagini_non_standard": [], "pagine_fuori_menu": []}
    in_menu = {os.path.basename(find_file(a.src, n["file"]) or "") for n in nodes}
    if not a.solo:
        report["pagine_fuori_menu"] = sorted(f for f in os.listdir(a.src) if f.endswith(".html") and f not in in_menu)

    for d in ("catalogo", "progetti", "fasi", "media"):
        os.makedirs(os.path.join(a.out, d), exist_ok=True)

    for n in nodes:
        path = find_file(a.src, n["file"])
        if not path:
            # voce di menu senza pagina (es. "Brera", "2025/26"): la teniamo come nodo di raggruppamento
            fm = {"titolo": n["title"], "ordine": n["order"], "solo_menu": True,
                  "tipo_pagina": "anno" if re.match(r"\d{4}/\d{2}", n["title"]) else "sezione",
                  "genitore": n["parent"]["slug"] if n["parent"] else None}
            with open(os.path.join(a.out, "catalogo", n["slug"] + ".md"), "w", encoding="utf-8") as f:
                f.write("---\n" + to_yaml(fm) + "\n---\n")
            report.setdefault("voci_menu_senza_pagina", []).append(n["title"])
            continue
        coll, proj = classify(n, None)
        media_slug = (proj or n)["slug"] if coll != "catalogo" else n["slug"]
        media_prefix = f"/media/{media_slug}/"
        hero, blocks, rep = parse_page(path, media_prefix)

        fm = {"titolo": n["title"]}
        if hero and hero.get("titolo") and slugify(hero["titolo"]) not in slugify(n["title"]):
            fm["titolo_esteso"] = hero["titolo"]
        if hero and hero.get("sottotitolo"):
            fm["sottotitolo"] = hero["sottotitolo"]
        if hero and hero.get("immagine"):
            fm["copertina"] = hero["immagine"]
        fm["ordine"] = n["order"]
        if coll == "catalogo":
            fm["genitore"] = n["parent"]["slug"] if n["parent"] else None
            ha_anni = any(m["parent"] is n and re.match(r"\d{4}/\d{2}", m["title"]) for m in nodes)
            fm["tipo_pagina"] = "corso" if ha_anni else ("sezione" if any(m["parent"] is n for m in nodes) else "pagina")
        elif coll == "progetti":
            fm["anno"] = n["parent"]["slug"]
            fm["corso"] = n["parent"]["parent"]["slug"]
            fm["identita"] = {"preset": "catalogo"}
        else:
            fm["progetto"] = proj["slug"]
            if n["parent"] is not proj:
                fm["sotto"] = n["parent"]["slug"]
        fm["migrato_da"] = n["file"]

        # immagini
        srcs = []
        if hero and hero.get("_src"):
            srcs.append(hero["_src"])
        for b in blocks:
            if b.get("_src"):
                srcs.append(b.pop("_src"))
            for e in b.get("elementi", []) or []:
                if e.get("_src"):
                    srcs.append(e.pop("_src"))
        fm["blocchi"] = blocks
        for e in rep["embed"]:
            report["embed_da_recuperare"].append({"pagina": n["title"], "url": e})

        if a.immagini:
            dest = os.path.join(a.out, "media", media_slug)
            os.makedirs(dest, exist_ok=True)
            for s in srcs:
                fp = os.path.join(a.src, s)
                if os.path.exists(fp) and not os.path.exists(os.path.join(dest, media_name(s))):
                    ok = optimize(fp, os.path.join(dest, media_name(s)))
                    if not ok:
                        report["immagini_non_standard"].append(s)

        body = "---\n" + to_yaml(fm) + "\n---\n"
        with open(os.path.join(a.out, coll, n["slug"] + ".md"), "w", encoding="utf-8") as f:
            f.write(body)
        report["pagine"] += 1
        report["per_collezione"][coll] = report["per_collezione"].get(coll, 0) + 1

    # riscrive i link interni (Pagina.html -> nuovo indirizzo)
    urlmap = {}
    for n in nodes:
        fp = find_file(a.src, n["file"])
        if not fp:
            continue
        coll, proj = classify(n, None)
        if n["title"] == "Home page":
            url = "/"
        elif coll == "catalogo":
            url = f"/{n['slug']}/"
        elif coll == "progetti":
            url = f"/progetti/{n['slug']}/"
        else:
            url = f"/progetti/{proj['slug']}/{n['slug']}/"
        urlmap[os.path.basename(fp)] = url
        urlmap[n["file"]] = url
    for d in ("catalogo", "progetti", "fasi"):
        for f in os.listdir(os.path.join(a.out, d)):
            p = os.path.join(a.out, d, f)
            t = open(p, encoding="utf-8").read()
            def rep(m):
                target = urllib.parse.unquote(m.group(1))
                return "](" + urlmap.get(target, urlmap.get(target.replace("_.html", " .html"), m.group(1))) + ")"
            t2 = re.sub(r"\]\(([^)]+?\.html)\)", rep, t)
            if t2 != t:
                open(p, "w", encoding="utf-8").write(t2)

    json.dump(report, open(os.path.join(a.out, "report.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps({k: (v if not isinstance(v, list) else len(v)) for k, v in report.items()}, ensure_ascii=False))

def find_file(src, name):
    """Takeout sostituisce gli spazi finali dei titoli con '_': proviamo le varianti."""
    if not name:
        return None
    stem = name[:-5] if name.endswith(".html") else name
    for cand in (stem, stem.rstrip() + "_", stem.rstrip(), re.sub(r"\s+$", "_", stem)):
        p = os.path.join(src, cand + ".html")
        if os.path.isfile(p):
            return p
    return None

def optimize(src, dest):
    """Ridimensiona a max 1920px e salva come WebP."""
    try:
        from PIL import Image
        try:
            import pillow_heif  # foto HEIC degli iPhone
            pillow_heif.register_heif_opener()
        except ImportError:
            pass
        im = Image.open(src)
        im = im.convert("RGBA") if im.mode in ("P", "LA", "RGBA") else im.convert("RGB")
        im.thumbnail((1920, 1920))
        im.save(dest, "WEBP", quality=80)
        return True
    except Exception:
        shutil.copy(src, dest)
        return False

if __name__ == "__main__":
    main()
