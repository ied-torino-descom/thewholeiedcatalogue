#!/usr/bin/env python3
"""
Seconda fase della migrazione: ricostruisce l'impaginazione originale di Google Sites.

Legge i file JSON prodotti da `estrai_layout.js` (la pagina originale "disegnata" dal browser:
righe, colonne a 12, ritagli delle immagini, sfondi, font, colori e dimensioni del testo)
e riscrive il campo `blocchi` delle pagine già migrate con blocchi "riga" (Righe e colonne).

Uso:
  python3 converti_layout.py <cartella layout json> <src/content> <file elenco immagini in uscita> [--salta progetto-esempio]
"""
import sys, os, re, json, glob, argparse, urllib.parse, collections
import yaml

TIER = [(13, 'piccolo'), (17, 'normale'), (21, 'medio'), (29, 'grande'), (44, 'titolo'), (999, 'titolo-xl')]
FONT_NOTI = {'DM Sans', 'Montserrat', 'Inter', 'Unbounded', 'Helvetica Neue', 'Arial', 'EB Garamond'}
TITOLI = {'grande', 'titolo', 'titolo-xl'}

def tier(px):
    for lim, n in TIER:
        if px <= lim:
            return n

def media_name(src):
    return os.path.splitext(src.split('/')[-1])[0] + '.webp'

def unwrap(u):
    if u and 'google.com/url' in u:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(u).query).get('q')
        if q:
            return q[0]
    return u

def lum(h):
    h = h.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def saturo(h):
    h = h.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return max(r, g, b) - min(r, g, b) > 60

def pulisci_testo(t):
    return t.replace('‎', '').replace('​', '').replace('\xa0', ' ')

def esc_md(t):
    return re.sub(r'([*_`\[\]<>])', r'\\\1', t)

# ------------------------------------------------------------------ testo

def stile_paragrafo(p):
    runs = [r for r in p['runs'] if r.get('t', '').strip()]
    if not runs:
        return None
    peso = collections.Counter()
    for r in runs:
        peso[(r['size'], r['family'] if r.get('inlFont') else None, r['color'] if r.get('inlColor') else None)] += len(r['t'])
    (size, fam, col), _ = peso.most_common(1)[0]
    size = max(r['size'] for r in runs if len(r['t'].strip()) > 1) if any(len(r['t'].strip()) > 1 for r in runs) else size
    align = {'center': 'centro', 'right': 'destra', 'justify': 'giustificato'}.get(p['align'])
    return {'tier': tier(size), 'font': fam if fam in FONT_NOTI else None, 'colore': col, 'align': align}

def runs_md(p, st):
    out = []
    for r in p['runs']:
        t = r.get('t', '')
        if t == '\n':
            out.append('  \n')
            continue
        t = pulisci_testo(t)
        if not t:
            continue
        lead = t[:len(t) - len(t.lstrip())]
        trail = t[len(t.rstrip()):]
        core = esc_md(t.strip())
        if core:
            if r.get('weight', 400) >= 600 and st['tier'] not in TITOLI:
                core = f'**{core}**'
            if r.get('italic'):
                core = f'*{core}*'
            if r.get('href'):
                core = f'[{core}]({unwrap(r["href"])})'
            c = r.get('color') if r.get('inlColor') else None
            if c and ((st['colore'] and c != st['colore']) or (not st['colore'] and saturo(c))):
                core = f'<span style="color:{c}">{core}</span>'
        out.append(lead + core + trail)
    s = ''.join(out)
    s = re.sub(r'\*\*\s*\*\*', '', s)
    return re.sub(r'[ \t]+', ' ', s).strip()

def elementi_testo(tile):
    elementi, cur, key = [], [], None
    def flush():
        if not cur:
            return
        st = next(x[1] for x in cur if x[1])
        corpo, n, prec = '', 0, None   # prec: 'riga' | 'lista' | 'vuoto'
        for p, s_ in cur:
            if s_ is None:
                prec = 'vuoto' if prec else prec
                continue
            t = runs_md(p, st)
            if not t:
                continue
            if p.get('list'):
                n += 1
                voce = (f'{n}. ' if p['list'] == 'ol' else '- ') + t
                corpo += ('' if prec is None else '\n' if prec == 'lista' else '\n\n') + voce
                prec = 'lista'
            else:
                n = 0
                sep = '' if prec is None else '  \n' if prec == 'riga' else '\n\n'
                corpo += sep + t
                prec = 'riga'
        if corpo.strip():
            e = {'tipo': 'testo', 'stile': st['tier'], 'corpo': corpo}
            if st['font']:
                e['font'] = st['font']
            if st['colore']:
                e['colore'] = st['colore']
            if st['align']:
                e['allineamento'] = st['align']
            elementi.append(e)
    for p in tile['paras']:
        st = stile_paragrafo(p)
        if not st:
            if cur:
                cur.append((p, None))   # riga vuota: separa i paragrafi
            continue
        k = (st['tier'], st['font'], st['colore'], st['align'])
        if k != key:
            flush()
            cur, key = [], k
        cur.append((p, st))
    flush()
    return elementi

# ------------------------------------------------------------------ immagini

def elemento_immagine(t, prog, immagini, dim):
    src = t['src']
    dest = f'/media/{prog}/{media_name(src)}'
    immagini.append({'src': src, 'dest': dest})
    e = {'tipo': 'immagine', 'immagine': dest}
    nat = dim.get(src)
    w, h = t['w'], t['h']
    if w and h:
        rapporto_tile = w / h
        rapporto_nat = nat[0] / nat[1] if nat else None
        ingrandita = (t.get('imgW') or w) > w * 1.02 and (t.get('imgH') or h) > h * 1.02
        if not rapporto_nat or abs(rapporto_tile - rapporto_nat) / rapporto_nat > 0.02 or ingrandita:
            e['proporzione'] = f'{w}/{h}'
            iw, ih = t.get('imgW') or w, t.get('imgH') or h
            if rapporto_nat:
                cover = max(1.0, (h / w) * rapporto_nat)   # larghezza minima (in multipli di w) per coprire il riquadro
                z = round(iw / w / cover * 100)
                if z > 104:
                    e['zoom'] = z
            px = round(-t.get('imgX', 0) / (iw - w) * 100) if iw - w > 2 else 50
            py = round(-t.get('imgY', 0) / (ih - h) * 100) if ih - h > 2 else 50
            px, py = max(0, min(100, px)), max(0, min(100, py))
            if (px, py) != (50, 50):
                e['posizione'] = f'{px}% {py}%'
    if t.get('href'):
        e['link'] = unwrap(t['href'])
    return e

# ------------------------------------------------------------------ sezioni

def blocchi_pagina(d, prog, immagini, dim):
    blocchi = []
    copertina = None
    for i, s in enumerate(d['sections']):
        cls = s['cls'].split()
        base = {'tipo': 'riga'}
        if s.get('bgImg'):
            dest = f'/media/{prog}/{media_name(s["bgImg"])}'
            immagini.append({'src': s['bgImg'], 'dest': dest})
            base['immagine_sfondo'] = dest
            ov = s.get('overlay')
            if ov and ov.get('opacity', 0) >= 0.05:
                base['velo'] = round(ov['opacity'] * 100)
                if ov.get('color') and lum(ov['color']) > 0.5:
                    base['colore_velo'] = ov['color']
            if i == 0:
                copertina = dest
        elif 'lQAHbd' in cls:
            base['sfondo'] = 'accento'
        elif 'qeLZfd' in cls:
            base['sfondo'] = 'tenue'
        # colore del testo "di tema" nelle sezioni con immagine (es. bianco su foto scura)
        if s.get('bgImg'):
            cc = collections.Counter()
            for r in s['rows']:
                for c in r['cols']:
                    for t in c['tiles']:
                        for p in t.get('paras', []):
                            for ru in p['runs']:
                                if ru.get('t', '').strip() and not ru.get('inlColor') and ru.get('color'):
                                    cc[ru['color']] += len(ru['t'])
            if cc:
                col = cc.most_common(1)[0][0]
                if lum(col) > 0.6:
                    base['colore_testo'] = col
        if i == 0 and 'LB7kq' in cls or (i == 0 and s.get('bgImg')):
            base['allineamento_verticale'] = 'centro'
            base['altezza'] = 'alta' if s['h'] >= 440 else 'media' if s['h'] >= 280 else 'auto'
        for r in s['rows']:
            colonne, fine = [], 0
            for c in sorted(r['cols'], key=lambda c: c['start']):
                el = []
                for t in c['tiles']:
                    if t['k'] == 'text':
                        el += elementi_testo(t)
                    elif t['k'] == 'img':
                        el.append(elemento_immagine(t, prog, immagini, dim))
                        if copertina is None and t['w'] >= 200:
                            copertina = el[-1]['immagine']
                    elif t['k'] == 'embed' and t.get('src'):
                        el.append({'tipo': 'embed', 'url': t['src'], 'altezza': t['h']})
                    elif t['k'] == 'btn' and t.get('text'):
                        el.append({'tipo': 'pulsante', 'testo': t['text'], 'link': unwrap(t.get('href') or '')})
                if not el:
                    continue
                spazio = max(0, c['start'] - fine)
                col = {'larghezza': c['span'], 'elementi': el}
                if spazio:
                    col['spazio_prima'] = spazio
                colonne.append(col)
                fine = c['start'] + c['span']
            if colonne:
                blocchi.append({**base, 'colonne': colonne})
    return blocchi, copertina

# ------------------------------------------------------------------ identità di progetto

def identita_progetto(pagine):
    corpo, titoli, colori = collections.Counter(), collections.Counter(), collections.Counter()
    tot_corpo = tot_titoli = 0
    for d in pagine:
        for s in d['sections']:
            for r in s['rows']:
                for c in r['cols']:
                    for t in c['tiles']:
                        for p in t.get('paras', []):
                            for ru in p['runs']:
                                n = len(ru.get('t', '').strip())
                                if not n:
                                    continue
                                if ru['size'] >= 22:
                                    tot_titoli += n
                                    if ru.get('inlFont') and ru['family'] in FONT_NOTI:
                                        titoli[ru['family']] += n
                                else:
                                    tot_corpo += n
                                    if ru.get('inlFont') and ru['family'] in FONT_NOTI:
                                        corpo[ru['family']] += n
                                if ru.get('inlColor') and ru.get('color') and saturo(ru['color']):
                                    colori[ru['color']] += n
    ident = {}
    if corpo and corpo.most_common(1)[0][1] > 0.4 * tot_corpo:
        ident['font_testo'] = corpo.most_common(1)[0][0]
    if titoli and titoli.most_common(1)[0][1] > 0.4 * tot_titoli:
        ident['font_titoli'] = titoli.most_common(1)[0][0]
    elif 'font_testo' in ident:
        ident['font_titoli'] = ident['font_testo']
    if colori:
        acc = colori.most_common(1)[0][0]
        ident['accento'] = acc
        ident['testo_su_accento'] = '#000000' if lum(acc) > 0.55 else '#ffffff'
    return ident

# ------------------------------------------------------------------ main

def leggi_md(p):
    s = open(p, encoding='utf-8').read()
    m = re.match(r'^---\n(.*?)\n---\n?(.*)$', s, re.S)
    return yaml.safe_load(m.group(1)), m.group(2)

def scrivi_md(p, fm, body):
    y = yaml.safe_dump(fm, allow_unicode=True, sort_keys=False, width=100000)
    open(p, 'w', encoding='utf-8').write('---\n' + y + '---\n' + body)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('layout'); ap.add_argument('content'); ap.add_argument('elenco_immagini')
    ap.add_argument('--dimensioni', required=True)
    ap.add_argument('--salta', action='append', default=[])
    a = ap.parse_args()
    dim = {k: v for k, v in json.load(open(a.dimensioni)).items() if v}

    voci = []
    for coll in ('progetti', 'fasi'):
        for f in sorted(glob.glob(os.path.join(a.content, coll, '*.md'))):
            fm, body = leggi_md(f)
            slug = os.path.basename(f)[:-3]
            prog = slug if coll == 'progetti' else fm.get('progetto')
            if prog in a.salta or not fm.get('migrato_da'):
                continue
            lj = os.path.join(a.layout, fm['migrato_da'][:-5] + '.json')
            if not os.path.exists(lj):
                print('manca layout:', fm['migrato_da']); continue
            voci.append((coll, f, fm, body, prog, json.load(open(lj))))

    # identità per progetto, dalle scelte esplicite degli studenti
    per_prog = collections.defaultdict(list)
    for v in voci:
        per_prog[v[4]].append(v[5])
    idents = {p: identita_progetto(ds) for p, ds in per_prog.items()}

    immagini = []
    for coll, f, fm, body, prog, d in voci:
        blocchi, cop = blocchi_pagina(d, prog, immagini, dim)
        fm['blocchi'] = blocchi
        fm['intestazione'] = 'nessuna'
        if cop:
            fm['copertina'] = cop
        if coll == 'progetti':
            ident = fm.get('identita') or {'preset': 'catalogo'}
            ident.update(idents.get(prog, {}))
            fm['identita'] = ident
        # ordine dei campi: blocchi in fondo
        b = fm.pop('blocchi'); fm['blocchi'] = b
        scrivi_md(f, fm, body)
    uniche = {i['dest']: i for i in immagini}
    json.dump(list(uniche.values()), open(a.elenco_immagini, 'w'), ensure_ascii=False, indent=0)
    print(len(voci), 'pagine riscritte;', len(uniche), 'immagini referenziate')
    for p, i in sorted(idents.items()):
        print('  identità', p, i)

if __name__ == '__main__':
    main()
