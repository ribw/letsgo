/* 레츠고! · 최소 DOM 스텁 (브라우저 없이 index.html 인라인 스크립트를 실행) */
var __ls = {};
var __els = {};
var __timers = [];
var __intervals = [];
var __docEv = {};
var __winEv = {};
var __now = Date.now();

function __El(id, tag) {
  this._id = id || null;
  this.tagName = tag || 'DIV';
  this.nodeType = 1;
  this.textContent = '';
  this.value = '';
  this.checked = false;
  this.hidden = false;
  this.disabled = false;
  this.src = '';
  this.className = '';
  this.children = [];
  this.dataset = {};
  this.style = {};
  this.attributes = {};
  this.parentNode = null;
  this._ev = {};
  var self = this;
  this.classList = {
    _s: {},
    add: function (c) { this._s[c] = 1; },
    remove: function (c) { delete this._s[c]; },
    toggle: function (c, v) {
      var on = v === undefined ? !this._s[c] : !!v;
      if (on) this._s[c] = 1; else delete this._s[c];
      return on;
    },
    contains: function (c) { return !!this._s[c]; }
  };
  Object.defineProperty(this, 'id', {
    get: function () { return self._id; },
    set: function (v) { self._id = v; if (v) __els[v] = self; }
  });
  if (id) __els[id] = this;
  Object.defineProperty(this, 'firstChild', { get: function () { return self.children[0] || null; } });
  Object.defineProperty(this, 'lastChild', { get: function () { return self.children[self.children.length - 1] || null; } });
}
__El.prototype.appendChild = function (c) {
  if (!c) return c;
  c.parentNode = this;
  this.children.push(c);
  return c;
};
__El.prototype.removeChild = function (c) {
  var i = this.children.indexOf(c);
  if (i >= 0) this.children.splice(i, 1);
  if (c) c.parentNode = null;
  return c;
};
__El.prototype.remove = function () { if (this.parentNode) this.parentNode.removeChild(this); };
__El.prototype.setAttribute = function (k, v) {
  this.attributes[k] = String(v);
  if (k === 'class') this.className = String(v);
};
__El.prototype.getAttribute = function (k) { return this.attributes[k] === undefined ? null : this.attributes[k]; };
__El.prototype.removeAttribute = function (k) { delete this.attributes[k]; };
__El.prototype.addEventListener = function (t, f) { (this._ev[t] = this._ev[t] || []).push(f); };
__El.prototype.click = function () { __fire(this, 'click', {}); };
__El.prototype.focus = function () {};
__El.prototype.querySelector = function () { return null; };
__El.prototype.getBoundingClientRect = function () { return { top: 0, left: 0, width: 0, height: 0 }; };

function __fire(el, type, evt) {
  var ev = evt || {};
  if (!ev.target) ev.target = el;
  if (!ev.stopPropagation) ev.stopPropagation = function () {};
  if (!ev.preventDefault) ev.preventDefault = function () {};
  var hs = (el && el._ev && el._ev[type]) || [];
  hs.forEach(function (f) { f(ev); });
}

var document = {
  hidden: false,
  readyState: 'complete',
  documentElement: new __El('html', 'HTML'),
  body: new __El('body', 'BODY'),
  head: new __El('head', 'HEAD'),
  getElementById: function (id) {
    if (!__els[id]) __els[id] = new __El(id);
    return __els[id];
  },
  createElement: function (tag) { return new __El(null, String(tag).toUpperCase()); },
  createElementNS: function (ns, tag) { var n = new __El(null, String(tag).toUpperCase()); n.namespaceURI = String(ns); return n; },
  createTextNode: function (t) { var n = new __El(null, '#text'); n.nodeType = 3; n.textContent = String(t); return n; },
  addEventListener: function (t, f) { (__docEv[t] = __docEv[t] || []).push(f); }
};

var window = globalThis;
window.addEventListener = function (t, f) { (__winEv[t] = __winEv[t] || []).push(f); };

var localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(__ls, k) ? __ls[k] : null; },
  setItem: function (k, v) { __ls[k] = String(v); },
  removeItem: function (k) { delete __ls[k]; }
};
var navigator = { onLine: true };
var location = { protocol: 'https:', href: 'https://example.com/letsgo/' };
var fetch = function () { return Promise.reject(new Error('테스트에서는 네트워크를 쓰지 않습니다')); };

var URL = {
  createObjectURL: function () { return 'blob:test'; },
  revokeObjectURL: function () {}
};
function Blob(parts, opts) { this.parts = parts || []; this.type = (opts && opts.type) || ''; }
function FileReader() { this.result = ''; }
FileReader.prototype.readAsText = function (f) {
  /* v1.9.1: 테스트에서 가짜 파일 객체({__text})로 JSON 가져오기를 시험할 수 있게 한다 */
  this.result = f && f.__text !== undefined ? f.__text : '';
  if (this.onload) this.onload();
};

function setTimeout(fn, ms) { __timers.push({ fn: fn, ms: ms || 0 }); return __timers.length; }
function clearTimeout() {}
function setInterval(fn) { __intervals.push(fn); return __intervals.length; }
function clearInterval() {}

/* Date.now 는 타이머 테스트에서 앞으로 돌린다 */
Date.now = function () { return __now; };

function __runTimers() {
  var list = __timers;
  __timers = [];
  list.forEach(function (o) { try { o.fn(); } catch (e) {} });
}
function __runIntervals() {
  __intervals.forEach(function (f) { try { f(); } catch (e) {} });
}
