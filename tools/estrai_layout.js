() => {
  const rgbHex = (c) => {
    const m = c && c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return '#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('');
  };
  const url = (s) => { const m = s && s.match(/url\("?(.*?)"?\)/); return m ? decodeURIComponent(new URL(m[1], location.href).pathname.replace(/^\//, '')) : null; };
  const fam = (f) => (f || '').split(',')[0].replace(/['"]/g, '').trim();

  function runs(el) {
    const out = [];
    const walk = (node, href) => {
      if (node.nodeType === 3) {
        const t = node.textContent;
        if (!t) return;
        const p = node.parentElement, c = getComputedStyle(p);
        const inl = (prop) => { let e = p; while (e && e !== el.parentElement) { if ((e.getAttribute('style') || '').includes(prop)) return true; e = e.parentElement; } return false; };
        out.push({ t, color: rgbHex(c.color), size: Math.round(parseFloat(c.fontSize)), weight: +c.fontWeight, italic: c.fontStyle === 'italic', family: fam(c.fontFamily), underline: c.textDecorationLine.includes('underline'), href, inlColor: inl('color'), inlFont: inl('font-family'), inlSize: inl('font-size') });
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.tagName === 'BR') { out.push({ t: '\n' }); return; }
      let h = href;
      if (node.tagName === 'A') h = node.getAttribute('href');
      node.childNodes.forEach((n) => walk(n, h));
    };
    walk(el, null);
    return out;
  }

  function tile(t) {
    const r = t.getBoundingClientRect();
    const item = { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y + scrollY) };
    const iframe = t.querySelector('iframe');
    const embed = t.querySelector('[data-url], [data-embed-doc-id], [data-embed-open-url]');
    const img = [...t.querySelectorAll('img')].find((i) => !/gstatic|googleusercontent\.com\/.*=s\d+/.test(i.src) || i.closest('.t3iYD'));
    const texts = [...t.querySelectorAll('p, h1, h2, h3, h4, li')].filter((e) => !e.closest('li') || e.tagName === 'LI');
    const btn = t.querySelector('a.FKF6mc, a[role="button"], .U26fgb');
    if (iframe || (embed && !img)) {
      let src = iframe ? (iframe.getAttribute('src') || iframe.getAttribute('data-src')) : null;
      if (!src && embed) src = embed.getAttribute('data-url') || (embed.getAttribute('data-embed-doc-id') ? `https://drive.google.com/file/d/${embed.getAttribute('data-embed-doc-id')}/preview` : embed.getAttribute('data-embed-open-url'));
      return { ...item, k: 'embed', src: src || '' };
    }
    if (img && !texts.some((e) => e.innerText.trim())) {
      const ir = img.getBoundingClientRect();
      const a = img.closest('a');
      return { ...item, k: 'img', src: decodeURIComponent(new URL(img.getAttribute('src'), location.href).pathname.replace(/^\//, '')), imgW: Math.round(ir.width), imgH: Math.round(ir.height), imgX: Math.round(ir.x - r.x), imgY: Math.round(ir.y - r.y), href: a ? a.getAttribute('href') : null };
    }
    if (btn && !texts.length) {
      const a = t.querySelector('a');
      const c = getComputedStyle(btn);
      return { ...item, k: 'btn', text: btn.innerText.trim(), href: a ? a.getAttribute('href') : null, bg: rgbHex(c.backgroundColor), color: rgbHex(c.color) };
    }
    const paras = texts.map((e) => {
      const c = getComputedStyle(e);
      const list = e.tagName === 'LI' ? (e.parentElement.tagName === 'OL' ? 'ol' : 'ul') : null;
      return { tag: e.tagName, cls: [...e.classList].join(' '), align: c.textAlign, list, runs: runs(e), lh: parseFloat(c.lineHeight) / parseFloat(c.fontSize) || null };
    });
    while (paras.length && !paras[paras.length - 1].runs.some((r) => r.t && r.t.trim())) paras.pop();
    while (paras.length && !paras[0].runs.some((r) => r.t && r.t.trim())) paras.shift();
    if (paras.length) {
      const c = getComputedStyle(t);
      return { ...item, k: 'text', paras, bg: rgbHex(c.backgroundColor) };
    }
    return { ...item, k: 'empty' };
  }

  const sections = [];
  document.querySelectorAll('section').forEach((s) => {
    if (s.closest('header, footer, nav')) return;
    const sr = s.getBoundingClientRect();
    if (sr.width < 400) return;
    // sfondo: immagine e colore dei livelli di sfondo della sezione
    let bgImg = null, bgColor = rgbHex(getComputedStyle(s).backgroundColor), overlay = null;
    [s, ...s.querySelectorAll('*')].forEach((d) => {
      if (d.closest('.jXK9ad') || d.closest('.LS81yb')) return;
      const c = getComputedStyle(d);
      if (c.backgroundImage !== 'none' && !bgImg) {
        bgImg = url(c.backgroundImage);
        const b = getComputedStyle(d, '::before');
        if (b.content !== 'none' && rgbHex(b.backgroundColor) && parseFloat(b.opacity) > 0.02) overlay = { color: rgbHex(b.backgroundColor), opacity: parseFloat(b.opacity) };
      }
      if (d !== s && !bgImg) { const bc = rgbHex(c.backgroundColor); if (bc) bgColor = bc; }
    });
    const rows = [];
    s.querySelectorAll('.LS81yb').forEach((row) => {
      if (row.parentElement.closest('.LS81yb')) return; // solo righe di primo livello
      const rr = row.getBoundingClientRect();
      const rc = getComputedStyle(row);
      const x0 = rr.x + parseFloat(rc.paddingLeft);
      const cw = rr.width - parseFloat(rc.paddingLeft) - parseFloat(rc.paddingRight);
      const unit = cw / 12;
      const cols = [];
      [...row.children].forEach((c) => {
        const r = c.getBoundingClientRect();
        if (r.width < 5) return;
        const start = Math.round((r.x - x0) / unit);
        const span = Math.max(1, Math.round(r.width / unit));
        const tiles = [...c.querySelectorAll('.oKdM2c')].filter((x) => !x.parentElement.closest('.oKdM2c')).map((x) => tile(x.querySelector('.jXK9ad') || x)).filter((x) => x.k !== 'empty');
        cols.push({ start, span, tiles });
      });
      rows.push({ cols });
    });
    sections.push({ cls: [...s.classList].join(' '), h: Math.round(sr.height), bgImg, bgColor, overlay, rows });
  });
  return { title: document.title, bodyColor: rgbHex(getComputedStyle(document.body).color), sections };
}
