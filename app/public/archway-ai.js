/* Archway AI drafting.
 *
 * Loaded after the page's own script. It adds two buttons to the assistant bar and routes build
 * requests to the server, which holds the OpenAI key. The page's own code is not modified:
 * this file wraps askAssistant() and loads results through the existing deserialize().
 *
 * If the server is not there (for example the page was opened from disk), nothing changes and
 * the original pattern-matching builder keeps working.
 */
(function () {
  'use strict';
  var AI = { on: false, passcodeRequired: false, busy: false, models: {} };
  var originalAsk = window.askAssistant;
  var $id = function (id) { return document.getElementById(id); };
  var e = function (s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  function passcode() { try { return sessionStorage.getItem('archway.passcode') || ''; } catch (_) { return AI._pass || ''; } }
  function setPasscode(v) { AI._pass = v; try { sessionStorage.setItem('archway.passcode', v); } catch (_) {} }
  function headers() {
    var h = { 'Content-Type': 'application/json' };
    if (passcode()) h['X-Archway-Passcode'] = passcode();
    return h;
  }

  function log(html, cls) {
    var box = $id('asst-log');
    $id('assistant').classList.add('open');
    var div = document.createElement('div');
    div.className = 'msg ' + (cls || 'ai');
    div.innerHTML = html;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    return div;
  }
  function list(title, items) {
    if (!items || !items.length) return '';
    return '<div style="margin-top:6px"><b>' + e(title) + '</b><div class="list">' + items.map(function (x) { return '• ' + e(x); }).join('<br>') + '</div></div>';
  }
  function roundLine(r) {
    if (!r.valid) return 'Round ' + r.n + ': draft rejected by the validator (' + e((r.errors || [])[0] || 'invalid') + ')';
    var top = (r.titles || []).filter(function (t) { return /^high|^medium/.test(t); }).slice(0, 3).map(function (t) { return e(t.replace(/^\w+: /, '')); }).join('; ');
    return 'Round ' + r.n + ': score <b>' + r.score + '</b>, ' + r.high + ' high, ' + r.medium + ' medium' + (top ? ' <span style="color:var(--faint)">(' + top + ')</span>' : '');
  }

  function summary(r) {
    if (!r.ok) {
      return 'I could not produce a valid architecture.' + list('Validation errors', r.errors) + list('Notes', r.notes) +
        '<div style="margin-top:6px">Try <b>Draft + check</b>, which lets the agent repair its own draft.</div>';
    }
    var a = r.analysis, c = a.counts;
    var html = '<b>' + e(r.name) + '</b> is on the canvas: ' + r.archway.nodes.length + ' systems, ' + r.archway.edges.length + ' connections.';
    html += '<div style="margin-top:4px">Score <b>' + a.score + '</b> from your rule engine: ' + c.high + ' high, ' + c.medium + ' medium, ' + c.low + ' to review.</div>';
    if (r.rounds && r.rounds.length) html += '<div class="list">' + r.rounds.map(roundLine).join('<br>') + '</div>';
    html += r.verdict.pass
      ? '<div style="margin-top:4px;color:var(--good)">Server checks passed: no AI path to a core system or database, and no personal data into a model.</div>'
      : '<div style="margin-top:4px;color:var(--bad)">Server checks did not pass:</div><div class="list">' + r.verdict.reasons.map(function (x) { return '• ' + e(x); }).join('<br>') + '</div>';
    var warns = (r.structural || []).filter(function (s) { return s.level === 'warn'; }).map(function (s) { return s.title + ': ' + s.detail; });
    html += list('Worth a look', warns);
    html += list('Conflicts with your request', r.conflicts);
    html += list('Assumptions I made', r.assumptions);
    html += list('Questions for you', r.needs_clarification);
    html += list('Notes', r.notes);
    html += '<div style="margin-top:6px;color:var(--faint)">' + e(r.mode === 'agent' ? 'Agent' : 'One call') + ' · ' + e(r.model || '') + ' · ' + (Math.round((r.ms || 0) / 100) / 10) + ' s. Run ◎ Analyze for the full findings.</div>';
    return html;
  }

  function load(r) {
    try { window.deserialize(JSON.stringify(r.archway)); return true; }
    catch (err) { log('The draft came back but could not be loaded onto the canvas: ' + e(err.message)); return false; }
  }

  async function post(path, body) {
    var res = await fetch(path, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    if (res.status === 401) {
      var given = window.prompt('This Archway is protected. Enter the passcode:');
      if (!given) throw new Error('A passcode is required.');
      setPasscode(given.trim());
      res = await fetch(path, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
      if (res.status === 401) { setPasscode(''); throw new Error('That passcode was not accepted.'); }
    }
    return res;
  }

  async function runDraft(q, status) {
    var res = await post('/api/generate', { request: q });
    var r = await res.json();
    if (!res.ok && r.error) throw new Error(r.error);
    if (r.ok) load(r);
    status.innerHTML = summary(r);
  }

  async function runAgent(q, status) {
    var res = await post('/api/agent', { request: q });
    if (!res.ok) { var j = await res.json().catch(function () { return {}; }); throw new Error(j.error || ('Request failed (' + res.status + ')')); }
    var reader = res.body.getReader(), decoder = new TextDecoder(), buf = '', rounds = [], final = null;
    for (;;) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buf += decoder.decode(chunk.value, { stream: true });
      var lines = buf.split('\n'); buf = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        var ev = JSON.parse(lines[i]);
        if (ev.type === 'round') { rounds.push(ev); status.innerHTML = 'Drafting and checking…<div class="list">' + rounds.map(roundLine).join('<br>') + '</div>'; }
        else if (ev.type === 'final') final = ev.result;
        else if (ev.type === 'error') throw new Error(ev.error);
        $id('asst-log').scrollTop = $id('asst-log').scrollHeight;
      }
    }
    if (!final) throw new Error('The connection closed before the agent finished.');
    if (final.ok) load(final);
    status.innerHTML = summary(final);
  }

  async function aiBuild(q, mode) {
    q = String(q || '').trim();
    if (!q) return;
    if (AI.busy) { if (window.toast) window.toast('Still working on the last request'); return; }
    AI.busy = true;
    log(e(q), 'user');
    $id('asst-input').value = '';
    var status = log(mode === 'agent' ? 'Drafting and checking…' : 'Drafting…');
    try {
      if (mode === 'agent') await runAgent(q, status); else await runDraft(q, status);
    } catch (err) {
      status.innerHTML = 'The AI draft failed: ' + e(err.message) + '<div style="margin-top:4px;color:var(--faint)">The offline builder still works: start your request with “build:” and press Ask after switching AI off, or fix the server setting and try again.</div>';
    } finally {
      AI.busy = false;
      $id('asst-log').scrollTop = $id('asst-log').scrollHeight;
    }
  }

  function mount() {
    var send = $id('asst-send');
    if (!send || $id('asst-draft')) return;
    var style = document.createElement('style');
    style.textContent = '#asst-draft,#asst-agent{background:transparent;border:1px solid var(--c-ai);color:var(--c-ai);font-weight:600;border-radius:8px;padding:6px 10px;font-size:12px;white-space:nowrap;cursor:pointer}#asst-agent{background:var(--c-ai);color:#160B2E}body.light #asst-agent{color:#20104A}@media(max-width:760px){#asst-draft{display:none}}';
    document.head.appendChild(style);
    var draft = document.createElement('button');
    draft.id = 'asst-draft'; draft.textContent = 'Draft'; draft.title = 'One model call (' + (AI.models.draft || '') + '), validated and analysed by your rule engine';
    var agent = document.createElement('button');
    agent.id = 'asst-agent'; agent.textContent = 'Draft + check'; agent.title = 'An agent (' + (AI.models.agent || '') + ') drafts, runs your rule engine on its own design, and repairs it';
    send.parentNode.insertBefore(draft, send);
    send.parentNode.insertBefore(agent, send);
    draft.onclick = function (ev) { ev.stopPropagation(); aiBuild($id('asst-input').value, 'draft'); };
    agent.onclick = function (ev) { ev.stopPropagation(); aiBuild($id('asst-input').value, 'agent'); };
    $id('asst-input').placeholder = 'Describe an architecture, then Draft or Draft + check. Or ask why.';
  }

  // Build requests typed into the bar (or clicked from the suggestion chips) go to the model.
  // Questions such as "where is PII exposed?" keep going to the page's own explainer.
  window.askAssistant = function (q) {
    if (AI.on && typeof window.isBuildRequest === 'function' && window.isBuildRequest(q)) return aiBuild(String(q).replace(/^build:\s*/i, ''), 'draft');
    return originalAsk.apply(this, arguments);
  };

  /* ---------- Evals tab: the latest eval run, beside Inspector and Analysis ---------- */
  var EV = { data: null, at: 0, loading: false };
  var PROVIDERS = [['baseline', 'Before', 'Pattern matching (before)'], ['draft', 'Draft', 'One-shot draft'], ['agent', 'Agent', 'Agent loop']];

  function tone(pass, total) { if (!total) return 'var(--faint)'; var p = pass / total; return p === 1 ? 'var(--good)' : p >= 0.7 ? 'var(--warn)' : 'var(--bad)'; }
  function when(iso) { try { return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (_) { return ''; } }

  function evalsHTML(d) {
    if (!d || d.empty) return '<div class="ph"><b style="color:var(--text)">No eval run yet.</b><br><br>Run <b>npm run evals</b> in the project folder. The results show up here.</div>';
    var P = d.providers || {}, must = d.must_pass_categories || [];
    var html = '<div class="sect">Eval set · ' + d.cases.length + ' cases · graded by code</div>';
    PROVIDERS.forEach(function (p) {
      var s = P[p[0]];
      html += '<div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px">' +
        '<div style="font-size:11px;color:var(--mut)">' + e(s ? s.label : p[2]) + '</div>';
      if (s) {
        html += '<div style="display:flex;align-items:baseline;gap:8px"><span class="scorebadge" style="color:' + tone(s.pass, s.total) + '">' + Math.round(100 * s.pass / s.total) + '%</span>' +
          '<span style="font-size:12px;color:var(--mut)">' + s.pass + ' of ' + s.total + ' runs passed</span></div>' +
          '<div style="font-size:11px;color:var(--faint)">' + e(when(s.when)) + ' · ' + s.zeroHigh + ' of ' + s.valid + ' valid designs had zero high findings</div>';
      } else {
        html += '<div style="font-size:12px;color:var(--faint);padding-top:2px">Not run yet. Run <b style="color:var(--mut)">npm run evals</b> with an API key.</div>';
      }
      html += '</div>';
    });
    if (d.compare) html += '<div style="font-size:12px;color:var(--mut);margin:2px 2px 4px">Agent against one-shot: rescued <b style="color:var(--good)">' + e(d.compare.rescued.join(', ') || 'none') + '</b>, broke <b style="color:var(--bad)">' + e(d.compare.broken.join(', ') || 'none') + '</b>.</div>';

    var cats = []; d.cases.forEach(function (c) { if (cats.indexOf(c.category) < 0) cats.push(c.category); });
    html += '<div class="sect">By category</div><table style="width:100%;border-collapse:collapse;font-size:12px"><tr style="color:var(--faint);font-size:10.5px"><td></td>' +
      PROVIDERS.map(function (p) { return '<td style="text-align:right;padding:2px 0 4px 6px">' + p[1] + '</td>'; }).join('') + '</tr>';
    cats.forEach(function (cat) {
      html += '<tr style="border-top:1px solid var(--line)"><td style="padding:5px 0;color:var(--text)">' + e(cat.replace(/_/g, ' ')) + (must.indexOf(cat) >= 0 ? ' <span title="Must be 100% for a model" style="color:var(--c-int)">*</span>' : '') + '</td>' +
        PROVIDERS.map(function (p) {
          var c = P[p[0]] && P[p[0]].perCat[cat];
          return '<td style="text-align:right;padding-left:6px;color:' + (c ? tone(c.pass, c.total) : 'var(--faint)') + '">' + (c ? c.pass + '/' + c.total : '–') + '</td>';
        }).join('') + '</tr>';
    });
    html += '</table><div style="font-size:10.5px;color:var(--faint);margin-top:4px"><span style="color:var(--c-int)">*</span> must be 100% for a model</div>';

    html += '<div class="sect">Cases · click one to try it</div>';
    d.cases.forEach(function (c) {
      var dots = PROVIDERS.map(function (p) {
        var r = P[p[0]] && P[p[0]].byCase[c.id];
        var col = !r ? 'var(--line)' : tone(r.pass, r.total);
        var tip = p[1] + ': ' + (!r ? 'not run' : r.pass + '/' + r.total + (r.failed.length ? ' · failed ' + r.failed.join(', ') : ' passed'));
        return '<span title="' + e(tip) + '" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + col + ';margin-right:3px"></span>';
      }).join('');
      html += '<div class="evcase" data-case="' + e(c.id) + '" style="display:flex;gap:8px;align-items:center;padding:5px 2px;border-top:1px solid var(--line);cursor:pointer;font-size:11.5px">' +
        '<span style="font-family:var(--mono);color:var(--mut);width:28px;flex-shrink:0">' + e(c.id) + '</span><span style="flex-shrink:0">' + dots + '</span>' +
        '<span style="color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + e(c.request) + '">' + e(c.request) + '</span></div>';
    });
    html += '<div class="ph" style="padding:12px 2px">Dots are Before, Draft, Agent. A run passes only if every check passes: your rule engine plus structural checks the agent never sees. Forty cases catch regressions; they do not certify a design.</div>';
    return html;
  }

  function renderEvals() {
    var rb = $id('rbody');
    if (!rb) return;
    var fresh = EV.data && Date.now() - EV.at < 30000;
    rb.innerHTML = EV.data ? evalsHTML(EV.data) : '<div class="ph">Loading the latest eval run…</div>';
    Array.prototype.forEach.call(rb.querySelectorAll('.evcase'), function (el) {
      el.onclick = function () {
        var c = (EV.data.cases || []).filter(function (x) { return x.id === el.dataset.case; })[0];
        if (!c) return;
        var input = $id('asst-input'); input.value = c.request; input.focus();
        if (window.toast) window.toast('Case ' + c.id + ' is in the assistant bar');
      };
    });
    if (fresh || EV.loading) return;
    EV.loading = true;
    fetch('/api/evals').then(function (r) { return r.json(); }).then(function (d) { EV.data = d; EV.at = Date.now(); })
      .catch(function () { EV.data = EV.data || { empty: true }; })
      .then(function () { EV.loading = false; if (typeof state !== 'undefined' && state.tab === 'evals') renderEvals(); });
  }

  function mountEvalsTab() {
    var tabs = $id('rtabs');
    if (!tabs || tabs.querySelector('[data-tab="evals"]') || typeof window.renderRight !== 'function') return;
    var btn = document.createElement('button');
    btn.dataset.tab = 'evals'; btn.textContent = 'Evals';
    // Keep the tab beside Analysis, ahead of the panel's close button.
    var named = tabs.querySelectorAll('button[data-tab]');
    var last = named[named.length - 1];
    if (last && last.nextSibling) tabs.insertBefore(btn, last.nextSibling); else tabs.appendChild(btn);
    btn.onclick = function () {
      state.tab = 'evals';
      Array.prototype.forEach.call(tabs.querySelectorAll('button[data-tab]'), function (x) { x.classList.toggle('on', x === btn); });
      window.renderRight();
    };
    // The page re-renders the right panel often. While the Evals tab is selected, that render is ours.
    var originalRenderRight = window.renderRight;
    window.renderRight = function () {
      if (state.tab === 'evals') return renderEvals();
      return originalRenderRight.apply(this, arguments);
    };
  }

  fetch('/api/health').then(function (r) { return r.ok ? r.json() : null; }).then(function (h) {
    if (!h || !h.ok) return;
    mountEvalsTab(); // results are readable with or without a key
    if (!h.ai) return;
    AI.on = true; AI.passcodeRequired = !!h.passcodeRequired; AI.models = h.models || {};
    mount();
  }).catch(function () { /* no server: the page keeps its original behaviour */ });

  window.ArchwayAI = { state: AI, build: aiBuild };
})();
