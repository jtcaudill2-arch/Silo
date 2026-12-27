/**
 * fakepage.mjs — a page and a canvas just big enough to hold text, classes,
 * clicks and a camera, so the interface can be tested in plain node. Import it
 * before anything from src/ui or src/render.
 */

// ---- a stand-in page -------------------------------------------------------
class Classes {
  constructor(n) { this.n = n; }
  get list() { return this.n.className.split(' ').filter(Boolean); }
  contains(c) { return this.list.includes(c); }
  add(...c) { this.n.className = [...new Set([...this.list, ...c])].join(' '); }
  remove(...c) { this.n.className = this.list.filter((x) => !c.includes(x)).join(' '); }
  toggle(c, on = !this.contains(c)) { on ? this.add(c) : this.remove(c); return on; }
}
export class FakeNode {
  constructor(tag = '') {
    this.tag = tag; this.className = ''; this.childNodes = []; this.hidden = false;
    this.dataset = {}; this.style = {}; this.attrs = {}; this.on = {}; this.own = '';
    this.classList = new Classes(this);
  }
  get firstChild() { return this.childNodes[0] || null; }
  get textContent() { return this.own + this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.childNodes = []; this.own = String(t); }
  appendChild(c) { this.childNodes.push(c); c.parent = this; return c; }
  append(...cs) { for (const c of cs) this.appendChild(c instanceof FakeNode ? c : document.createTextNode(c)); }
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  click() { for (const f of this.on.click || []) f({ target: this }); }
  all() { return this.childNodes.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    const want = sel.match(/^\[data-(\w+)\]$/)?.[1];
    return this.all().filter((n) => (want ? n.dataset[want] != null : n.classList.contains(sel.slice(1))));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
export const byId = {};
globalThis.Node = FakeNode;
globalThis.document = {
  body: new FakeNode('body'),
  createElement: (t) => new FakeNode(t),
  createTextNode: (t) => { const n = new FakeNode(); n.own = String(t); return n; },
  getElementById: (id) => (byId[id] ||= new FakeNode('div')),
};
globalThis.window = { devicePixelRatio: 2, addEventListener() {} };
globalThis.ResizeObserver = class { constructor(f) { this.f = f; } observe() { sized = this.f; } };
let sized = null;
/** The layout moved. */
export const resized = () => sized();

/** Glass at `rect`. Its listeners can be called with `fire`. */
export const canvas = (rect) => ({
  width: 0, height: 0, rect, on: {},
  getContext: () => new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : k === 'measureText' ? (t) => ({ width: String(t).length * 8 }) : () => ({ addColorStop() {} })),
    set: (o, k, v) => ((o[k] = v), true),
  }),
  getBoundingClientRect() { return this.rect; },
  addEventListener(k, f) { (this.on[k] ||= []).push(f); },
  fire(k, x, y, more = {}) { for (const f of this.on[k] || []) f({ clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0, preventDefault() {}, ...more }); },
});
