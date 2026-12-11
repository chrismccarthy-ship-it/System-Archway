/* Archway themes.
 *
 * Eight looks, chosen from the Theme button in the top bar. A theme is a small set of tokens:
 * CSS variables, the eight category colors, the node surface, an optional single edge color,
 * an optional drawing-sheet background, and a few CSS rules. Nothing in the page's own script
 * is edited: this file sets the tokens, then asks the page to redraw itself.
 *
 * A customer theme would be one more entry in THEMES.
 */
(function () {
  'use strict';
  if (typeof CATS === 'undefined' || typeof window.applyTheme !== 'function') return;

  var FONT_URL = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@400;500;600;700&family=Source+Serif+4:wght@400;600;700&display=swap';
  var CONDENSED = "'IBM Plex Sans Condensed','Arial Narrow',sans-serif";
  var SERIF = "'Source Serif 4',Georgia,serif";
  var MONO = "'IBM Plex Mono',monospace";

  function grid(rgb, major, minor) {
    return [
      { img: 'linear-gradient(rgba(' + rgb + ',' + major + ') 1px,transparent 1px)', w: 150, h: 150 },
      { img: 'linear-gradient(90deg,rgba(' + rgb + ',' + major + ') 1px,transparent 1px)', w: 150, h: 150 },
      { img: 'linear-gradient(rgba(' + rgb + ',' + minor + ') 1px,transparent 1px)', w: 30, h: 30 },
      { img: 'linear-gradient(90deg,rgba(' + rgb + ',' + minor + ') 1px,transparent 1px)', w: 30, h: 30 },
    ];
  }

  var THEMES = [
    { id: 'midnight', name: 'Midnight', note: 'The original dark theme', base: 'dark', swatch: ['#0A1017', '#121B29', '#A78BFA', '#34D3B7'] },
    { id: 'daylight', name: 'Daylight', note: 'The original light theme', base: 'light', swatch: ['#F2F5FA', '#FFFFFF', '#A78BFA', '#34D3B7'] },
    {
      id: 'drafting', name: 'Drafting', note: 'An engineering sheet: grid, ink, square boxes', base: 'light', swatch: ['#E9EEF2', '#FBFCFD', '#12283D', '#BF3F28'],
      fonts: true, surface: '#FBFCFD', ink: '#12283D',
      vars: { '--bg': '#E9EEF2', '--panel': '#F5F7F9', '--panel2': '#DDE5EB', '--panel3': '#CFD9E173', '--line': 'rgba(18,40,61,.16)', '--line2': 'rgba(18,40,61,.32)',
        '--text': '#12283D', '--mut': '#3F5870', '--faint': '#6F879C', '--glass': 'rgba(245,247,249,.95)',
        '--c-exp': '#1F78B4', '--c-ai': '#5E44B8', '--c-app': '#2F5DA8', '--c-int': '#0B7F71', '--c-data': '#A9700F', '--c-core': '#BF3F28', '--c-sec': '#B0336F', '--c-dev': '#3A8040',
        '--good': '#2B7F52', '--warn': '#A9700F', '--bad': '#BF3F28', '--disp': CONDENSED, '--body': CONDENSED },
      cats: { experience: '#1F78B4', ai: '#5E44B8', app: '#2F5DA8', integration: '#0B7F71', data: '#A9700F', core: '#BF3F28', dev: '#3A8040', security: '#B0336F' },
      sheet: { color: '#E9EEF2', layers: grid('18,40,61', '.13', '.05') },
      css: 'body{font-size:14px}#gLanes g>rect:first-of-type{opacity:0!important}#gLanes line{stroke:rgba(18,40,61,.45)!important;stroke-dasharray:6 5}' +
        '.node .nbox{rx:0;stroke:rgba(18,40,61,.8)!important;stroke-width:1.2}.lane-label{fill:#12283D!important;letter-spacing:.2em}' +
        '#asst-send,#asst-agent,.btn.primary{color:#fff!important}',
    },
    {
      id: 'ledger', name: 'Ledger', note: 'Banking paper: ruled lines, serif, green and oxblood ink', base: 'light', swatch: ['#EEF3E8', '#FBFDF8', '#1F6F54', '#8E2A2A'],
      fonts: true, surface: '#FBFDF8', ink: '#16302A',
      vars: { '--bg': '#EAF0E4', '--panel': '#F6F9F1', '--panel2': '#DFE8D6', '--panel3': '#D2DEC873', '--line': 'rgba(22,48,42,.15)', '--line2': 'rgba(22,48,42,.30)',
        '--text': '#16302A', '--mut': '#3F5B50', '--faint': '#6E8578', '--glass': 'rgba(246,249,241,.95)',
        '--c-exp': '#2C6E91', '--c-ai': '#57479A', '--c-app': '#3C5A8A', '--c-int': '#1F6F54', '--c-data': '#96690F', '--c-core': '#8E2A2A', '--c-sec': '#8A3D67', '--c-dev': '#4E7D3A',
        '--good': '#1F6F54', '--warn': '#96690F', '--bad': '#8E2A2A', '--disp': SERIF },
      cats: { experience: '#2C6E91', ai: '#57479A', app: '#3C5A8A', integration: '#1F6F54', data: '#96690F', core: '#8E2A2A', dev: '#4E7D3A', security: '#8A3D67' },
      sheet: { color: '#EEF3E8', layers: [{ img: 'linear-gradient(rgba(31,111,84,.16) 1px,transparent 1px)', w: null, h: 30 }] },
      css: '#gLanes g>rect:first-of-type{opacity:0!important}#gLanes line{stroke:rgba(31,111,84,.6)!important;stroke-width:1.5}' +
        '.node .nbox{rx:3;stroke:rgba(22,48,42,.55)!important}.node text{font-family:' + SERIF + '}.lane-label{fill:#1F6F54!important}' +
        '.scorebadge,#archname{font-family:' + SERIF + '}#asst-send,#asst-agent,.btn.primary{color:#fff!important}',
    },
    {
      id: 'redline', name: 'Redline', note: 'Black and white, with red kept for risk', base: 'light', swatch: ['#FFFFFF', '#F3F3F1', '#1C1C1C', '#D0021B'],
      surface: '#FFFFFF', ink: '#1C1C1C', inkShare: 0.6, edge: '#4A4A4A',
      vars: { '--bg': '#FFFFFF', '--panel': '#FFFFFF', '--panel2': '#F0F0EE', '--panel3': '#E4E4E173', '--line': 'rgba(0,0,0,.14)', '--line2': 'rgba(0,0,0,.36)',
        '--text': '#141414', '--mut': '#4A4A4A', '--faint': '#7A7A7A', '--glass': 'rgba(255,255,255,.96)',
        '--c-exp': '#2E2E2E', '--c-ai': '#1C1C1C', '--c-app': '#2E2E2E', '--c-int': '#1C1C1C', '--c-data': '#2E2E2E', '--c-core': '#2E2E2E', '--c-sec': '#2E2E2E', '--c-dev': '#2E2E2E',
        '--good': '#1C1C1C', '--warn': '#9A5B00', '--bad': '#D0021B', '--virt': '#4A4A4A' },
      cats: { experience: '#6B6B6B', ai: '#1C1C1C', app: '#555555', integration: '#3A3A3A', data: '#777777', core: '#1C1C1C', dev: '#8A8A8A', security: '#4A4A4A' },
      css: '#gLanes g>rect:first-of-type{opacity:0!important}#gLanes line{stroke:rgba(0,0,0,.5)!important}' +
        '.node .nbox{rx:1;stroke:#1C1C1C!important;stroke-width:1.3}.node.risked .nbox{stroke:#D0021B!important;stroke-width:2.4;filter:none!important}' +
        '.lane-label{fill:#141414!important}.tchip.on{color:#141414!important;border-color:#141414!important;background:#F0F0EE!important}' +
        '#asst-send,#asst-agent,.btn.primary{color:#fff!important}',
    },
    {
      id: 'terminal', name: 'Terminal', note: 'A trading-floor screen: amber on black, monospace', base: 'dark', swatch: ['#0C0A06', '#1B160C', '#FFB020', '#FF6259'],
      surface: '#17130B',
      vars: { '--bg': '#0C0A06', '--panel': '#131009', '--panel2': '#1B160C', '--panel3': '#241D1073', '--line': 'rgba(255,176,32,.16)', '--line2': 'rgba(255,176,32,.32)',
        '--text': '#F3DDB3', '--mut': '#B9975F', '--faint': '#7C6742', '--glass': 'rgba(19,16,9,.95)',
        '--c-exp': '#5CC8FF', '--c-ai': '#FFB020', '--c-app': '#8DB8FF', '--c-int': '#FFD86B', '--c-data': '#EDE7DA', '--c-core': '#FF6259', '--c-sec': '#FF8ACB', '--c-dev': '#8CE99A',
        '--good': '#8CE99A', '--warn': '#FFD86B', '--bad': '#FF6259', '--disp': MONO, '--body': MONO },
      cats: { experience: '#5CC8FF', ai: '#FFB020', app: '#8DB8FF', integration: '#FFD86B', data: '#EDE7DA', core: '#FF6259', dev: '#8CE99A', security: '#FF8ACB' },
      css: 'body{font-size:12.5px}#gLanes g>rect:first-of-type{opacity:.035!important}#gLanes line{stroke:rgba(255,176,32,.28)!important}' +
        '.node .nbox{rx:0}#asst-send,#asst-agent,.btn.primary{color:#1A1203!important}',
    },
    {
      id: 'blueprint', name: 'Blueprint', note: 'A pale blue sheet with blue ink, framed by navy panels', base: 'dark', swatch: ['#0E3559', '#EEF7FE', '#1F5FB0', '#85AEDB'],
      fonts: true, surface: '#FFFFFF', ink: '#0E2A4D', edge: '#1F5FB0',
      // The panels and top bar.
      vars: { '--bg': '#12406F', '--panel': '#0E3559', '--panel2': '#164A80', '--panel3': '#1C568F73', '--line': 'rgba(234,242,255,.18)', '--line2': 'rgba(234,242,255,.40)',
        '--text': '#EAF2FF', '--mut': '#B4CCEB', '--faint': '#86A6D0', '--glass': 'rgba(14,53,89,.95)',
        '--c-exp': '#BFE3FF', '--c-ai': '#FFE9A8', '--c-app': '#D6E6FF', '--c-int': '#9FF0E0', '--c-data': '#FFE9A8', '--c-core': '#FFC2B8', '--c-sec': '#FFC4E3', '--c-dev': '#C9F5C9',
        '--good': '#9FF0C0', '--warn': '#FFE08A', '--bad': '#FF8F85', '--virt': '#DCEBFF', '--disp': CONDENSED, '--body': CONDENSED },
      panel: { surface: '#164A80', cats: { experience: '#BFE3FF', ai: '#FFFFFF', app: '#D6E6FF', integration: '#9FF0E0', data: '#FFE9A8', core: '#FFC2B8', dev: '#C9F5C9', security: '#FFC4E3' } },
      // The diagram, and the controls that float over it.
      canvasVars: { '--bg': '#EEF7FE', '--panel': '#F8FBFF', '--panel2': '#E1EEFB', '--panel3': '#D0E2F673', '--line': 'rgba(31,95,176,.18)', '--line2': 'rgba(31,95,176,.38)',
        '--text': '#0E2A4D', '--mut': '#3D5C82', '--faint': '#557195', '--glass': 'rgba(248,251,255,.95)',
        '--c-exp': '#1F78B4', '--c-ai': '#5B45B5', '--c-app': '#1F5FB0', '--c-int': '#0B7F71', '--c-data': '#A56A00', '--c-core': '#C2412D', '--c-sec': '#B0336F', '--c-dev': '#2F7D3B',
        '--good': '#237A4E', '--warn': '#A56A00', '--bad': '#C8321F', '--virt': '#1F5FB0' },
      cats: { experience: '#1F78B4', ai: '#5B45B5', app: '#1F5FB0', integration: '#0B7F71', data: '#A56A00', core: '#C2412D', dev: '#2F7D3B', security: '#B0336F' },
      sheet: { color: '#EEF7FE', layers: grid('31,95,176', '.16', '.06') },
      css: 'body{font-size:14px}#canvaswrap{color:#0E2A4D}#gLanes g>rect:first-of-type{opacity:0!important}#gLanes line{stroke:#85AEDB!important;stroke-width:1.5}' +
        '.node .nbox{rx:0;stroke:#1F5FB0!important;stroke-width:1.2}.node .handle{fill:#FFFFFF!important;stroke:#1F5FB0!important}.lane-label{fill:#1F5FB0!important;letter-spacing:.2em}' +
        '#canvaswrap .tchip.on{color:#1F5FB0!important;border-color:rgba(31,95,176,.45)!important;background:rgba(31,95,176,.08)!important}' +
        '#toolbar,#asst-bar{box-shadow:0 8px 24px rgba(14,42,77,.16)!important}' +
        '.btn.primary{color:#0E3559!important}#asst-send,#asst-agent,#canvaswrap .btn.primary{color:#fff!important}',
    },
    {
      id: 'vault', name: 'Vault', note: 'Private bank: deep green, brass, serif', base: 'dark', swatch: ['#0C1F1A', '#163228', '#C9A86A', '#7FCFAE'],
      fonts: true, surface: '#13302A',
      vars: { '--bg': '#0C1F1A', '--panel': '#10271F', '--panel2': '#163228', '--panel3': '#1D3D3273', '--line': 'rgba(201,168,106,.18)', '--line2': 'rgba(201,168,106,.36)',
        '--text': '#EFE6D2', '--mut': '#B7AD93', '--faint': '#7F7B66', '--glass': 'rgba(16,39,31,.95)',
        '--c-exp': '#8FC7D9', '--c-ai': '#C9A86A', '--c-app': '#9DB7D6', '--c-int': '#7FCFAE', '--c-data': '#E0C27A', '--c-core': '#D98A7A', '--c-sec': '#D69AB8', '--c-dev': '#A8CF8E',
        '--good': '#7FCFAE', '--warn': '#E0C27A', '--bad': '#E07A6E', '--disp': SERIF },
      cats: { experience: '#8FC7D9', ai: '#C9A86A', app: '#9DB7D6', integration: '#7FCFAE', data: '#E0C27A', core: '#D98A7A', dev: '#A8CF8E', security: '#D69AB8' },
      css: '#gLanes g>rect:first-of-type{opacity:.04!important}#gLanes line{stroke:rgba(201,168,106,.35)!important}' +
        '.node .nbox{rx:6;stroke:rgba(201,168,106,.55)!important}.node text{font-family:' + SERIF + '}.scorebadge,#archname{font-family:' + SERIF + '}' +
        '#asst-send,#asst-agent,.btn.primary{color:#10271F!important}',
    },
  ];

  var ORIG = { cats: {}, surface: window.surface, shade: window.shade, protoColor: window.protoColor, applyView: window.applyView };
  Object.keys(CATS).forEach(function (k) { ORIG.cats[k] = CATS[k].color; });
  var current = null, setVars = [], setCanvasVars = [], styleEl = null, fontsLoaded = false, menu = null;
  var btn = document.getElementById('btn-theme');

  function byId(id) { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i]; return null; }

  /* Keep the sheet's grid or ruling locked to the drawing as it pans and zooms. */
  function syncSheet() {
    var vp = document.getElementById('viewport');
    if (!vp) return;
    var sheet = current && current.sheet;
    if (!sheet) { vp.style.backgroundColor = ''; vp.style.backgroundImage = ''; vp.style.backgroundSize = ''; vp.style.backgroundPosition = ''; return; }
    var v = (typeof state !== 'undefined' && state.view) || { tx: 0, ty: 0, s: 1 };
    vp.style.backgroundColor = sheet.color;
    vp.style.backgroundImage = sheet.layers.map(function (l) { return l.img; }).join(',');
    vp.style.backgroundSize = sheet.layers.map(function (l) { return (l.w === null ? '100%' : (l.w * v.s) + 'px') + ' ' + (l.h * v.s) + 'px'; }).join(',');
    vp.style.backgroundPosition = sheet.layers.map(function () { return v.tx + 'px ' + v.ty + 'px'; }).join(',');
  }
  window.applyView = function () { var r = ORIG.applyView.apply(this, arguments); syncSheet(); return r; };

  /* A theme can give the panels a different palette from the diagram. The library and the right
     panel are drawn with the panel palette; everything else is drawn with the diagram palette. */
  function canvasTokens(t) {
    Object.keys(ORIG.cats).forEach(function (k) { CATS[k].color = (t.cats && t.cats[k]) || ORIG.cats[k]; });
    window.surface = t.surface ? function () { return t.surface; } : ORIG.surface;
    window.shade = t.ink ? function (c) { return window.mix(t.ink, c, t.inkShare == null ? 0.18 : t.inkShare); } : ORIG.shade;
    window.protoColor = t.edge ? function () { return t.edge; } : ORIG.protoColor;
  }
  function panelTokens(t) {
    var p = t.panel;
    Object.keys(ORIG.cats).forEach(function (k) { CATS[k].color = (p.cats && p.cats[k]) || ORIG.cats[k]; });
    window.surface = p.surface ? function () { return p.surface; } : ORIG.surface;
    window.shade = function (c) { return c; };
    window.protoColor = ORIG.protoColor;
  }
  function inPanel(fn) {
    return function () {
      if (!current || !current.panel) return fn.apply(this, arguments);
      panelTokens(current);
      try { return fn.apply(this, arguments); } finally { canvasTokens(current); }
    };
  }
  window.buildLibrary = inPanel(window.buildLibrary);
  window.renderRight = inPanel(window.renderRight);

  function apply(id, opts) {
    var t = byId(id) || THEMES[0];
    // 1. Back to the page's own values.
    setVars.forEach(function (k) { document.body.style.removeProperty(k); }); setVars = [];
    var wrap = document.getElementById('canvaswrap');
    if (wrap) setCanvasVars.forEach(function (k) { wrap.style.removeProperty(k); });
    setCanvasVars = [];
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'archway-theme-css'; document.head.appendChild(styleEl); }
    styleEl.textContent = '';
    current = t;
    // 2. The theme's tokens.
    if (t.fonts && !fontsLoaded) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_URL; document.head.appendChild(l); fontsLoaded = true; }
    Object.keys(t.vars || {}).forEach(function (k) { document.body.style.setProperty(k, t.vars[k]); setVars.push(k); });
    if (wrap) Object.keys(t.canvasVars || {}).forEach(function (k) { wrap.style.setProperty(k, t.canvasVars[k]); setCanvasVars.push(k); });
    canvasTokens(t);
    // A theme that restyles node outlines must not hide the page's at-risk outline.
    styleEl.textContent = t.css ? '.node.risked .nbox{stroke:var(--bad)!important;stroke-width:2.2}' + t.css : '';
    // 3. Ask the page to redraw with them.
    window.applyTheme(t.base);
    var search = document.getElementById('libsearch');
    window.buildLibrary(search ? search.value : '');
    window.render(); window.renderLegend(); window.renderRight();
    syncSheet();
    if (btn) { btn.textContent = '◐ ' + t.name; btn.title = 'Choose a theme'; }
    if (!(opts && opts.silent)) { try { localStorage.setItem('archway.theme', t.id); } catch (_) {} }
    return t.id;
  }

  function closeMenu() { if (menu) { menu.remove(); menu = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc, true); } }
  function outside(ev) { if (menu && !menu.contains(ev.target) && ev.target !== btn) closeMenu(); }
  function esc(ev) { if (ev.key === 'Escape') { closeMenu(); if (btn) btn.focus(); } }

  function openMenu() {
    if (menu) { closeMenu(); return; }
    var r = btn.getBoundingClientRect();
    menu = document.createElement('div');
    menu.id = 'theme-menu';
    menu.setAttribute('role', 'menu');
    menu.style.cssText = 'position:fixed;z-index:200;top:' + (r.bottom + 6) + 'px;left:' + Math.max(8, Math.min(r.left, window.innerWidth - 308)) + 'px;width:300px;max-height:calc(100vh - ' + (r.bottom + 20) + 'px);overflow:auto;' +
      'background:var(--panel);border:1px solid var(--line2);border-radius:10px;padding:6px;box-shadow:0 14px 40px rgba(0,0,0,.35)';
    THEMES.forEach(function (t) {
      var row = document.createElement('button');
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', String(current && current.id === t.id));
      row.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:' + (current && current.id === t.id ? 'var(--panel2)' : 'transparent') +
        ';border:none;border-radius:7px;padding:8px;color:var(--text);cursor:pointer;font-family:inherit';
      var sw = '<span style="display:flex;flex-shrink:0;border:1px solid var(--line2);border-radius:5px;overflow:hidden">' +
        t.swatch.map(function (c) { return '<i style="display:block;width:11px;height:26px;background:' + c + '"></i>'; }).join('') + '</span>';
      row.innerHTML = sw + '<span style="min-width:0"><span style="display:block;font-size:12.5px;font-weight:600">' + t.name + (current && current.id === t.id ? ' ✓' : '') +
        '</span><span style="display:block;font-size:11px;color:var(--mut);line-height:1.35">' + t.note + '</span></span>';
      row.onmouseenter = function () { row.style.background = 'var(--panel2)'; };
      row.onmouseleave = function () { row.style.background = current && current.id === t.id ? 'var(--panel2)' : 'transparent'; };
      row.onclick = function () { apply(t.id); closeMenu(); btn.focus(); };
      menu.appendChild(row);
    });
    document.body.appendChild(menu);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc, true);
    var first = menu.querySelector('[aria-checked="true"]') || menu.firstChild;
    if (first) first.focus();
  }

  if (btn) btn.onclick = function (ev) { ev.stopPropagation(); openMenu(); };

  var saved = null;
  try { saved = localStorage.getItem('archway.theme'); } catch (_) {}
  apply(byId(saved) ? saved : 'midnight', { silent: true });

  window.ArchwayThemes = { list: THEMES.map(function (t) { return { id: t.id, name: t.name, base: t.base }; }), apply: apply, current: function () { return current && current.id; } };
})();
