/*
 * Kleine SVG-Diagramme ohne fremde Bibliothek: Balken (nebeneinander oder gestapelt), Linien,
 * zweite Achse rechts, Torte. Werte unter dem Mauszeiger/Finger zeigt ein Hinweisfeld.
 */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const fmt = (v, nk) => v === null || v === undefined || !isFinite(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: nk || 0, maximumFractionDigits: nk || 0 });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** „Schöne“ Achsenschritte */
  function skala(min, max, ziel) {
    if (min === max) { max = min + 1; }
    const roh = (max - min) / (ziel || 5);
    const p = Math.pow(10, Math.floor(Math.log10(roh)));
    const schritt = [1, 2, 2.5, 5, 10].map(f => f * p).find(s => s >= roh) || 10 * p;
    const a = Math.floor(min / schritt) * schritt, b = Math.ceil(max / schritt) * schritt;
    const t = [];
    for (let v = a; v <= b + schritt / 2; v += schritt) t.push(Math.round(v / schritt) * schritt);
    return { min: a, max: b, ticks: t, nk: schritt < 1 ? Math.min(3, Math.ceil(-Math.log10(schritt))) : 0 };
  }

  /**
   * opt = {
   *   kategorien: ['Jan', ...],
   *   reihen: [{ name, werte: [..], farbe, typ: 'balken'|'linie', stapel: 'a' (gleicher Name = gestapelt), achse: 'rechts', strich: true, nk, einheit }],
   *   einheit, einheitRechts, prozentRechts, hoehe
   * }
   */
  function balken(ziel, opt) {
    // breite: echte Pixelbreite für schmale Diagramme, damit die Schrift nicht mitschrumpft
    // Ohne eigene rechte Achse wird die linke Skala rechts wiederholt (bei breiten Diagrammen), damit man die Werte auf beiden Seiten ablesen kann
    const B = Math.max(220, Math.round(opt.breite || 760)), H = opt.hoehe || 340, L = B < 420 ? 44 : 56;
    const rechtsEigen = opt.reihen.some(r => r.achse === 'rechts'), spiegeln = !rechtsEigen && B >= 500 && opt.spiegeln !== false;
    const R = rechtsEigen || spiegeln ? 56 : 16;
    const kat = opt.kategorien, n = kat.length;
    const breit = (B - L - R) / Math.max(n, 1);
    const reihen = opt.reihen.filter(r => r.werte && r.werte.some(v => v !== null && v !== undefined));

    // Gruppen von Balken: Stapel mit gleichem Namen teilen sich eine Säule
    const gruppen = [];
    reihen.filter(r => r.typ !== 'linie').forEach(r => {
      const g = r.stapel ? gruppen.find(x => x.stapel === r.stapel) : null;
      if (g) g.reihen.push(r); else gruppen.push({ stapel: r.stapel, reihen: [r] });
    });
    // Mehrere Säulen je Monat: jede Säule unter der Achse kurz beschriften (z. B. „Bezug“ / „Verw.“), wenn Platz ist
    const saeulenText = opt.stapelText && gruppen.length > 1 && breit * 0.78 / gruppen.length >= 26;
    const O = opt.einheit || opt.einheitRechts ? 24 : 14;   // oben Platz für die Einheit
    const U = 44 + (saeulenText ? 14 : 0) + 13 * Math.max(0, ...kat.map(k => String(k).split('\n').length - 1));

    // Wertebereiche links/rechts
    let lmin = 0, lmax = 0, rmin = 0, rmax = 0;
    const links = r => r.achse !== 'rechts';
    gruppen.forEach(g => {
      for (let i = 0; i < n; i++) {
        let pos = 0, neg = 0;
        g.reihen.forEach(r => { const v = r.werte[i] || 0; if (v >= 0) pos += v; else neg += v; });
        if (g.reihen.length === 1) { pos = Math.max(0, g.reihen[0].werte[i] || 0); neg = Math.min(0, g.reihen[0].werte[i] || 0); }
        lmax = Math.max(lmax, pos); lmin = Math.min(lmin, neg);
      }
    });
    reihen.filter(r => r.typ === 'linie').forEach(r => r.werte.forEach(v => {
      if (v === null || v === undefined) return;
      if (links(r)) { lmax = Math.max(lmax, v); lmin = Math.min(lmin, v); } else { rmax = Math.max(rmax, v); rmin = Math.min(rmin, v); }
    }));
    const sl = skala(lmin, lmax), sr = skala(rmin, rmax);
    const y = (v, s) => O + (H - O - U) * (1 - (v - s.min) / (s.max - s.min));

    const teile = [];
    teile.push(`<svg viewBox="0 0 ${B} ${H}" class="dia" role="img" xmlns="${NS}">`);
    // Glanz wie die abgeschrägten Balken in Excel: hell am Rand links/oben, zur Mitte klar, rechts leicht abgedunkelt
    const glanz = opt.glanz ? 'gl' + Math.random().toString(36).slice(2, 8) : '';
    if (glanz) teile.push(`<defs>
      <linearGradient id="${glanz}" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".07" stop-color="#fff" stop-opacity=".06"/>
        <stop offset=".2" stop-color="#fff" stop-opacity=".30"/><stop offset=".3" stop-color="#fff" stop-opacity=".24"/>
        <stop offset=".46" stop-color="#fff" stop-opacity=".04"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".9" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
      <linearGradient id="${glanz}o" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`);
    // Raster + Achsen
    sl.ticks.forEach(t => {
      teile.push(`<line x1="${L}" x2="${B - R}" y1="${y(t, sl)}" y2="${y(t, sl)}" class="${t === 0 ? 'nulllinie' : 'raster'}"/>`);
      teile.push(`<text x="${L - 6}" y="${y(t, sl) + 4}" class="achse" text-anchor="end">${fmt(t, sl.nk)}</text>`);
    });
    if (spiegeln) {
      sl.ticks.forEach(t => teile.push(`<text x="${B - R + 6}" y="${y(t, sl) + 4}" class="achse">${fmt(t, sl.nk)}</text>`));
      if (opt.einheit) teile.push(`<text x="${B - R + 6}" y="${O - 12}" class="achse einheit">${esc(opt.einheit)}</text>`);
    }
    if (rechtsEigen) sr.ticks.forEach(t => teile.push(`<text x="${B - R + 6}" y="${y(t, sr) + 4}" class="achse">${opt.prozentRechts ? fmt(t * 100) + ' %' : fmt(t, sr.nk)}</text>`));
    if (opt.einheit) teile.push(`<text x="${L - 6}" y="${O - 12}" class="achse einheit" text-anchor="end">${esc(opt.einheit)}</text>`);
    if (opt.einheitRechts && rechtsEigen) teile.push(`<text x="${B - R + 6}" y="${O - 12}" class="achse einheit">${esc(opt.einheitRechts)}</text>`);
    const jede = opt.alleKategorien ? 1 : Math.ceil(n / 14);
    const knapp = breit < 26 && n <= 12;   // schmal: nur Anfangsbuchstaben (J F M …)
    // Beschriftung unter der Achse; "\n" ergibt eine zweite Zeile
    kat.forEach((k, i) => {
      if (i % jede) return;
      const zeilen = String(knapp ? String(k).charAt(0) : k).split('\n');
      teile.push(`<text x="${L + breit * (i + 0.5)}" y="${H - U + 16 + (saeulenText ? 14 : 0)}" class="achse" text-anchor="middle">${zeilen.map((z, zi) => `<tspan x="${L + breit * (i + 0.5)}" dy="${zi ? 13 : 0}">${esc(z)}</tspan>`).join('')}</text>`);
    });
    const katText = k => String(k).replace(/\n/g, ' ');

    // Balken
    const gb = breit * 0.78 / Math.max(gruppen.length, 1);
    if (saeulenText) gruppen.forEach((g, gi) => {
      const t = opt.stapelText[g.stapel] || '';
      for (let i = 0; i < n; i++) teile.push(`<text x="${(L + breit * i + breit * 0.11 + gb * gi + gb / 2).toFixed(1)}" y="${H - U + 14}" class="achse saeule" text-anchor="middle">${esc(t)}</text>`);
    });
    gruppen.forEach((g, gi) => {
      for (let i = 0; i < n; i++) {
        let pos = 0, neg = 0;
        g.reihen.forEach(r => {
          const v = r.werte[i];
          if (v === null || v === undefined || v === 0) return;
          const x = L + breit * i + breit * 0.11 + gb * gi;
          let a, b;
          if (v >= 0) { a = y(pos + v, sl); b = y(pos, sl); pos += v; } else { a = y(neg, sl); b = y(neg + v, sl); neg += v; }
          const bw = Math.max(gb - 1, 1), bh = Math.max(b - a, 0.5), rund = glanz ? Math.min(3, bw / 6, bh / 2) : 0;
          teile.push(`<rect x="${x.toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rund.toFixed(1)}" fill="${r.farbe}" data-i="${i}"><title>${esc(opt.balkenText ? opt.balkenText[i] + ' ' : '')}${esc(katText(kat[i]))} – ${esc(r.name)}: ${fmt(v, r.nk)} ${esc(r.einheit || opt.einheit || '')}</title></rect>`);
          if (glanz) {   // Glanzschicht über jedem Teilstück, oben eine helle Kante
            teile.push(`<rect x="${x.toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rund.toFixed(1)}" fill="url(#${glanz})" pointer-events="none"/>`);
            if (bh > 4) teile.push(`<rect x="${(x + 1).toFixed(1)}" y="${(a + 0.5).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.min(4, bh / 3).toFixed(1)}" rx="${rund.toFixed(1)}" fill="url(#${glanz}o)" pointer-events="none"/>`);
          }
          // Text senkrecht in den Balken (z. B. Name des Versorgers); passt er nicht hinein, steht er über dem Balken
          if (opt.balkenText && opt.balkenText[i] && g.reihen.length === 1 && v > 0) {
            const t = opt.balkenErstesWort ? String(opt.balkenText[i]).trim().split(/\s+/)[0] : opt.balkenText[i], lang = t.length * 5.9 + 6, mx = x + gb / 2 + 4;
            const innen = b - a >= lang;
            const ys = innen ? b - 6 : a - 5;
            teile.push(`<text class="balkentext${innen ? '' : ' aussen'}" transform="translate(${mx.toFixed(1)} ${ys.toFixed(1)}) rotate(-90)">${esc(t)}</text>`);
          }
        });
        // Gesamtwert über der Säule (wie in Excel)
        if (opt.summen && gb >= 22 && (pos || neg)) {
          const xm = L + breit * i + breit * 0.11 + gb * gi + (gb - 1) / 2, sum = pos + neg;
          const ys = pos ? y(pos, sl) - 5 : y(neg, sl) + 12;
          teile.push(`<text x="${xm.toFixed(1)}" y="${ys.toFixed(1)}" class="summe" text-anchor="middle">${fmt(sum, Math.abs(sum) < 10 && sum % 1 ? 1 : 0)}</text>`);
        }
      }
    });
    // Beschriftung auch dort, wo es (noch) keinen Balken gibt, z. B. laufender Vertrag ohne Abrechnung
    if (opt.balkenText && gruppen.length) kat.forEach((_, i) => {
      if (!opt.balkenText[i] || gruppen.some(g => g.reihen.some(r => r.werte[i] > 0))) return;
      teile.push(`<text class="balkentext aussen" transform="translate(${(L + breit * (i + 0.5) + 4).toFixed(1)} ${(y(0, sl) - 5).toFixed(1)}) rotate(-90)">${esc(opt.balkenErstesWort ? String(opt.balkenText[i]).trim().split(/\s+/)[0] : opt.balkenText[i])}</text>`);
    });

    // Linien
    reihen.filter(r => r.typ === 'linie').forEach(r => {
      const s = links(r) ? sl : sr;
      let d = '', offen = false;
      r.werte.forEach((v, i) => {
        if (v === null || v === undefined) { offen = false; return; }
        const px = L + breit * (i + 0.5), py = y(v, s);
        d += (offen ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1);
        offen = true;
      });
      teile.push(`<path d="${d}" fill="none" stroke="${r.farbe}" stroke-width="${glanz ? 3.5 : 2.5}" stroke-linejoin="round" ${r.strich ? 'stroke-dasharray="6 4"' : ''}/>`);
      if (!r.ohnePunkte) r.werte.forEach((v, i) => {
        if (v === null || v === undefined) return;
        const wert = r.prozent ? fmt(v * 100, 1) + ' %' : fmt(v, r.nk) + ' ' + (r.einheit || '');
        teile.push(`<circle cx="${(L + breit * (i + 0.5)).toFixed(1)}" cy="${y(v, s).toFixed(1)}" r="3.5" fill="${r.farbe}"><title>${esc(kat[i])} – ${esc(r.name)}: ${esc(wert)}</title></circle>`);
        // Wert über dem Punkt (wie die Datenbeschriftung in Excel)
        if (r.beschriften) teile.push(`<text x="${(L + breit * (i + 0.5)).toFixed(1)}" y="${(y(v, s) - 8).toFixed(1)}" class="wertetext" text-anchor="middle" fill="${r.farbe}">${fmt(v, r.nk)}</text>`);
      });
    });
    teile.push('</svg>');

    // Legende
    const leg = reihen.map(r => `<span class="leg"><i style="background:${r.farbe}" class="${r.typ === 'linie' ? 'lin' + (r.strich ? ' strich' : '') : ''}"></i>${esc(r.name)}</span>`).join('');
    ziel.innerHTML = `${opt.titel ? `<div class="dia-titel">${esc(opt.titel)}</div>` : ''}${quelle(opt)}${teile.join('')}${opt.ohneLegende ? '' : `<div class="legende">${leg}</div>`}`;
    hinweis(ziel);
  }

  /** Torte: teile = [{ name, wert, farbe }] */
  /** Kleine Zeile unter dem Titel: woher die Daten stammen */
  const quelle = opt => opt.quelle ? `<div class="dia-quelle">Quelle: ${esc(opt.quelle)}</div>` : '';

  function torte(ziel, opt) {
    const t = opt.teile.filter(x => x.wert > 0);
    const s = t.reduce((a, x) => a + x.wert, 0) || 1;
    const R = 120, C = 150;
    let w = -Math.PI / 2;
    const out = [`<svg viewBox="0 0 300 300" class="dia torte" xmlns="${NS}">`];
    t.forEach(x => {
      const a = x.wert / s * Math.PI * 2;
      const x1 = C + R * Math.cos(w), y1 = C + R * Math.sin(w), x2 = C + R * Math.cos(w + a), y2 = C + R * Math.sin(w + a);
      const p = t.length === 1 ? `M${C - R} ${C}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0` : `M${C} ${C}L${x1} ${y1}A${R} ${R} 0 ${a > Math.PI ? 1 : 0} 1 ${x2} ${y2}Z`;
      out.push(`<path d="${p}" fill="${x.farbe}" stroke="#fff" stroke-width="2"><title>${esc(x.name)}: ${fmt(x.wert)} ${esc(opt.einheit || '')} (${fmt(x.wert / s * 100, 1)} %)</title></path>`);
      const m = w + a / 2;
      if (a > 0.25) out.push(`<text x="${C + R * 0.62 * Math.cos(m)}" y="${C + R * 0.62 * Math.sin(m) + 5}" class="tortenzahl" text-anchor="middle">${fmt(x.wert / s * 100)} %</text>`);
      w += a;
    });
    out.push('</svg>');
    const leg = t.map(x => `<span class="leg"><i style="background:${x.farbe}"></i>${esc(x.name)}: ${fmt(x.wert)} ${esc(opt.einheit || '')}</span>`).join('');
    ziel.innerHTML = `${opt.titel ? `<div class="dia-titel">${esc(opt.titel)}</div>` : ''}${quelle(opt)}${out.join('')}<div class="legende">${leg}</div>`;
    hinweis(ziel);
  }

  /** Hinweisfeld statt Browser-Tooltip (funktioniert auch beim Antippen am Handy) */
  function hinweis(ziel) {
    let box = ziel.querySelector('.dia-hinweis');
    if (!box) { box = document.createElement('div'); box.className = 'dia-hinweis'; ziel.appendChild(box); }
    ziel.style.position = 'relative';
    const zeigen = ev => {
      const el = ev.target.closest('rect,circle,path');
      const t = el && el.querySelector('title');
      if (!t) { box.style.display = 'none'; return; }
      box.textContent = t.textContent;
      const r = ziel.getBoundingClientRect();
      const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left, yy = (ev.touches ? ev.touches[0].clientY : ev.clientY) - r.top;
      box.style.display = 'block';
      box.style.left = Math.min(Math.max(x - box.offsetWidth / 2, 0), r.width - box.offsetWidth) + 'px';
      box.style.top = Math.max(yy - box.offsetHeight - 12, 0) + 'px';
    };
    ziel.onmousemove = zeigen;
    ziel.onclick = zeigen;
    ziel.onmouseleave = () => { box.style.display = 'none'; };
    // Browser-Tooltips zusätzlich unterdrücken: title bleibt für Screenreader
  }

  global.Diagramm = { balken, torte, fmt };
})(window);
