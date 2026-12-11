// A minimal "absorbing" DOM: every element lookup succeeds, every method is a no-op,
// string-ish properties (value, innerHTML, textContent ...) are real strings that persist per selector.
// Good enough to let Archway's inline script boot and to run its non-visual engines; it renders nothing.
const STRING_PROPS = new Set(['value','innerHTML','textContent','innerText','outerHTML','id','src','href','title','className','tagName','srcdoc','placeholder','type','name','cssText']);
export function makeAbsorber(label = 'el', log = null) {
  const store = Object.create(null);
  const target = function () {};
  const proxy = new Proxy(target, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 0 : '');
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then' || k === 'toJSON') return undefined;          // not thenable, not serialisable
      if (k in store) return store[k];
      if (typeof k === 'symbol') return undefined;
      if (STRING_PROPS.has(k)) return '';
      if (k === 'length') return 0;
      if (k === 'files' || k === 'children' || k === 'childNodes' || k === 'selectedOptions') return [];
      if (k === 'dataset') return (store[k] = {});
      return (store[k] = makeAbsorber(label + '.' + k, log));
    },
    set(_, k, v) { store[k] = v; if (log && STRING_PROPS.has(k)) log.push([label, k]); return true; },
    has() { return true; },
    deleteProperty(_, k) { delete store[k]; return true; },
    apply() { return makeAbsorber(label + '()', log); },
    construct() { return makeAbsorber('new ' + label, log); },
  });
  return proxy;
}
export function makeStubDocument() {
  const els = new Map();
  const writes = [];           // [selector, prop] pairs, so callers can see which DOM nodes a call touched
  const touched = new Set();   // every selector that was looked up
  const get = (sel) => { touched.add(sel); if (!els.has(sel)) els.set(sel, makeAbsorber(sel, writes)); return els.get(sel); };
  const document = {
    querySelector: (s) => get(s),
    querySelectorAll: (s) => { touched.add(s + ' (all)'); return []; },
    getElementById: (id) => get('#' + id),
    createElement: (t) => makeAbsorber('<' + t + '>', writes),
    createElementNS: (_ns, t) => makeAbsorber('<' + t + '>', writes),
    addEventListener() {}, removeEventListener() {},
    body: get('body'), documentElement: get('html'), activeElement: get('body'),
    execCommand() { return false; },
  };
  return { document, els, writes, touched };
}
