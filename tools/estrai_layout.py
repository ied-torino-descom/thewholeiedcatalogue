#!/usr/bin/env python3
# Apre ogni pagina originale in un browser (Playwright + Chromium) e salva in JSON l'impaginazione misurata.
# Uso: python3 estrai_layout.py <cartella con gli HTML> <cartella json> "Pagina 1.html" "Pagina 2.html" ...
import sys, subprocess, time, json, os, urllib.parse
from playwright.sync_api import sync_playwright
root, out = sys.argv[1], sys.argv[2]; pages = sys.argv[3:]
JS = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "estrai_layout.js")).read()
srv = subprocess.Popen(["python3","-m","http.server","4333","-d",root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
os.makedirs(out, exist_ok=True)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=["--no-sandbox"])
    pg=b.new_page(viewport={"width":1280,"height":900})
    pg.route("**/*", lambda r: r.abort() if not r.request.url.startswith("http://localhost") else r.continue_())
    for f in pages:
        pg.goto("http://localhost:4333/"+urllib.parse.quote(f)); pg.wait_for_timeout(150)
        d=pg.evaluate(JS)
        json.dump(d, open(os.path.join(out, f[:-5]+".json"),"w"), ensure_ascii=False)
    b.close()
finally: srv.kill()
print("ok", len(pages))
