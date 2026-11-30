/* おたより自由帳 — 紙面のデータ・描画・もどす・自動保存
   紙面はすべて mm で持つ。画面では 1mm = MM px で描き、ページごとに倍率をかけて見せる。 */

var MM = 96 / 25.4;
var $ = function (id){ return document.getElementById(id); };
function uid(p){ return (p || "e") + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); }
function clone(o){ return JSON.parse(JSON.stringify(o)); }
function esc(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
function r1(v){ return Math.round(v * 10) / 10; }
function toast(msg, ms){
  var t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(function (){ t.hidden = true; }, ms || 2600);
}

/* ---------------- 紙面 ---------------- */
var doc = null;        // {v, title, paper:{w,h,name}, pages:[{id,bg,els}], assets:{id:dataURL}}
var zoom = 0.5;

function newPage(){
  return {id: uid("p"), bg: {color: "#fffdf8", pattern: "none", pc: "#f6dfe5"}, els: []};
}
function newDoc(){
  return {v: 1, title: "おたより", paper: {name: "A3横", w: 420, h: 297}, pages: [newPage()], assets: {}};
}
function pageOf(id){
  for (var i = 0; i < doc.pages.length; i++){
    var p = doc.pages[i];
    for (var j = 0; j < p.els.length; j++) if (p.els[j].id === id) return p;
  }
  return null;
}
function elOf(id){
  var p = pageOf(id);
  if (!p) return null;
  for (var j = 0; j < p.els.length; j++) if (p.els[j].id === id) return p.els[j];
  return null;
}
function pageById(id){ return doc.pages.filter(function (p){ return p.id === id; })[0] || null; }

/* 部品の初期値 */
var DEFAULTS = {
  text:   {text: "", runs: [], font: "maru", size: 14, color: "#3d4652", lh: 1.6, ls: 0, align: "left", valign: "top",
           bold: false, vert: false, autoH: true, pad: 2, frame: null},
  illust: {key: "", svg: "", flip: false},
  photo:  {asset: "", fit: "cover", radius: 0, bw: 0, bc: "#ffffff", px: 50, py: 50},
  shape:  {kind: "round", fill: "#fdeef2", stroke: "#f3a0b4", sw: 0.8, dash: "solid", radius: 6},
  deco:   {kind: "tape_stripe", c1: "", c2: ""}
};
function makeEl(type, props){
  var el = {id: uid(), type: type, x: 20, y: 20, w: 60, h: 30, r: 0, op: 1, lock: false, g: null};
  Object.assign(el, clone(DEFAULTS[type] || {}), props || {});
  return el;
}

/* ---------------- 文字の中身（文字列 + 一部の書式） ----------------
   runs: [{s, e, b, f, z, c, m}]  b=太字 f=字の形 z=大きさ(pt) c=色 m=マーカー */
var MARK_KEYS = ["b", "f", "z", "c", "m"];

function runStyle(r){
  var s = "";
  if (r.b) s += "font-weight:700;";
  if (r.f) s += "font-family:" + fontCss(r.f) + ";";
  if (r.z) s += "font-size:" + r.z + "pt;";
  if (r.c) s += "color:" + r.c + ";";
  if (r.m) s += "background:linear-gradient(transparent 55%," + r.m + " 55%);";
  return s;
}
function runAttrs(r){
  var a = "";
  MARK_KEYS.forEach(function (k){ if (r[k] != null && r[k] !== "") a += " data-m" + k + '="' + esc(r[k]) + '"'; });
  return a;
}
function textHtml(text, runs){
  text = text || "";
  var chars = charsOf(text, runs || []), out = "", i = 0;
  function piece(t){ return esc(t).replace(/\n/g, "<br>"); }
  while (i < text.length){
    var st = chars[i], j = i + 1;
    while (j < text.length && sameStyle(chars[j], st)) j++;
    var t = text.slice(i, j);
    out += st ? '<span class="mk"' + runAttrs(st) + ' style="' + runStyle(st) + '">' + piece(t) + "</span>" : piece(t);
    i = j;
  }
  if (/\n$/.test(text) || !text) out += "<br>";
  return out;
}
function sameStyle(a, b){
  return MARK_KEYS.every(function (k){ return (a && a[k] != null ? a[k] : null) === (b && b[k] != null ? b[k] : null); });
}
function charsOf(text, runs){
  var chars = new Array(text.length);
  (runs || []).forEach(function (r){
    var st = {};
    MARK_KEYS.forEach(function (k){ if (r[k] != null && r[k] !== "") st[k] = r[k]; });
    if (!Object.keys(st).length) return;
    for (var i = Math.max(0, r.s); i < r.e && i < text.length; i++) chars[i] = Object.assign({}, chars[i] || {}, st);
  });
  return chars;
}
function packRuns(text, chars){
  var runs = [], cur = null;
  for (var i = 0; i <= text.length; i++){
    var st = i < text.length ? chars[i] : null;
    if (st && !Object.keys(st).length) st = null;
    if (cur && sameStyle(cur.st, st)){ cur.e = i + 1; continue; }
    if (cur){ runs.push(Object.assign({s: cur.s, e: cur.e}, cur.st)); cur = null; }
    if (st) cur = {s: i, e: i + 1, st: st};
  }
  return runs;
}
/** 画面の欄から、文字と書式を読みもどす。at の位置が何文字目かも返す */
function readEd(el, at){
  var text = "", chars = [], pos = {};
  function styleOf(node){
    var o = {}, n = node.parentElement;
    var stack = [];
    while (n && n !== el){ if (n.classList && n.classList.contains("mk")) stack.unshift(n); n = n.parentElement; }
    stack.forEach(function (sp){
      MARK_KEYS.forEach(function (k){
        var v = sp.getAttribute("data-m" + k);
        if (v != null && v !== "") o[k] = k === "z" ? parseFloat(v) : (k === "b" ? 1 : v);
      });
    });
    return Object.keys(o).length ? o : null;
  }
  function mark(node, i){ (at || []).forEach(function (a, ai){ if (a.node === node && a.offset === i) pos[ai] = text.length; }); }
  var lastBr = null;
  (function findLast(n){ var c = n.lastChild; while (c && c.nodeType === 1 && c.nodeName !== "BR" && c.lastChild) c = c.lastChild; lastBr = c && c.nodeName === "BR" ? c : null; })(el);
  function walk(n){
    var kids = n.childNodes;
    for (var i = 0; i < kids.length; i++){
      mark(n, i);
      var c = kids[i];
      if (c.nodeType === 3){
        var st = styleOf(c), s = text.length;
        (at || []).forEach(function (a, ai){ if (a.node === c) pos[ai] = s + Math.min(a.offset, c.data.length); });
        var d = c.data.replace(/​/g, "");
        text += d;
        for (var k = 0; k < d.length; k++) chars.push(st);
      } else if (c.nodeName === "BR"){
        if (c !== lastBr){ text += "\n"; chars.push(null); }
      } else if (c.nodeType === 1){
        if (/^(DIV|P)$/.test(c.nodeName) && text && !/\n$/.test(text)){ text += "\n"; chars.push(null); }
        walk(c);
      }
    }
    mark(n, kids.length);
  }
  walk(el);
  return {text: text, runs: packRuns(text, chars), chars: chars, pos: pos};
}
/** 何文字目かを、欄の中の位置にする */
function locate(el, n){
  var count = 0, found = null;
  (function walk(node){
    for (var c = node.firstChild; c && !found; c = c.nextSibling){
      if (c.nodeType === 3){
        if (n <= count + c.data.length){ found = {node: c, offset: n - count}; return; }
        count += c.data.length;
      } else if (c.nodeName === "BR"){
        if (n === count){ found = {node: node, offset: Array.prototype.indexOf.call(node.childNodes, c)}; return; }
        count += 1;
      } else if (c.nodeType === 1) walk(c);
    }
  })(el);
  return found || {node: el, offset: el.childNodes.length};
}

/* ---------------- 読みこんだものを安全にする ---------------- */
var SVG_TAGS = {svg:1, g:1, path:1, circle:1, ellipse:1, rect:1, line:1, polyline:1, polygon:1};
var SVG_ATTRS = {d:1, cx:1, cy:1, r:1, rx:1, ry:1, x:1, y:1, x1:1, y1:1, x2:1, y2:1, width:1, height:1, points:1,
  fill:1, stroke:1, "stroke-width":1, "stroke-linecap":1, "stroke-linejoin":1, opacity:1, "fill-opacity":1,
  "stroke-opacity":1, "fill-rule":1, transform:1, viewBox:1};
function cleanSvg(text){
  if (!text || String(text).length > 200000) return "";
  var d = new DOMParser().parseFromString(String(text), "image/svg+xml");
  var root = d.documentElement;
  if (!root || root.nodeName !== "svg") return "";
  function walk(n){
    var tag = n.nodeName;
    if (!SVG_TAGS[tag]) return "";
    var a = "";
    for (var i = 0; i < n.attributes.length; i++){
      var at = n.attributes[i], v = at.value.trim();
      if (SVG_ATTRS[at.name] && /^[#A-Za-z0-9 ,.\-()%]*$/.test(v) && !/url/i.test(v)) a += " " + at.name + '="' + v + '"';
    }
    var inner = "";
    for (var c = n.firstElementChild; c; c = c.nextElementSibling) inner += walk(c);
    if (tag === "svg") return inner;
    return "<" + tag + a + ">" + inner + "</" + tag + ">";
  }
  var body = walk(root);
  if (!body) return "";
  var vb = (root.getAttribute("viewBox") || "0 0 48 48").split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(isNaN) || vb[2] <= 0 || vb[3] <= 0) vb = [0, 0, 48, 48];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb.join(" ") + '">' + body + "</svg>";
}
var COLOR_RE = /^(#[0-9a-fA-F]{3,8}|transparent|none)$/;
function okColor(c, fb){ return typeof c === "string" && COLOR_RE.test(c) ? c : fb; }
function num(v, fb, a, b){ v = Number(v); if (!isFinite(v)) v = fb; return clamp(v, a == null ? -1e5 : a, b == null ? 1e5 : b); }

/** ファイルや自動保存から読んだ紙面を、知っている形だけに組み直す */
function cleanDoc(raw){
  var d = newDoc();
  if (!raw || typeof raw !== "object") return d;
  d.title = String(raw.title || "おたより").slice(0, 60);
  if (raw.paper){ d.paper = {name: String(raw.paper.name || "じぶんで決める").slice(0, 20), w: num(raw.paper.w, 420, 50, 1500), h: num(raw.paper.h, 297, 50, 1500)}; }
  var assets = raw.assets && typeof raw.assets === "object" ? raw.assets : {};
  Object.keys(assets).forEach(function (k){
    var v = assets[k];
    if (typeof v === "string" && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) d.assets[k.replace(/[^\w-]/g, "")] = v;
  });
  var pages = Array.isArray(raw.pages) ? raw.pages : [];
  d.pages = pages.slice(0, 60).map(function (p){
    var np = newPage();
    if (p && typeof p.id === "string") np.id = p.id.replace(/[^\w-]/g, "").slice(0, 30) || np.id;
    var bg = (p && p.bg) || {};
    np.bg = {color: okColor(bg.color, "#fffdf8"), pattern: PATTERNS[bg.pattern] ? bg.pattern : "none", pc: okColor(bg.pc, "#f6dfe5")};
    np.els = (Array.isArray(p && p.els) ? p.els : []).slice(0, 800).map(cleanEl).filter(Boolean);
    return np;
  });
  if (!d.pages.length) d.pages = [newPage()];
  return d;
}
function cleanEl(e){
  if (!e || !DEFAULTS[e.type]) return null;
  var el = makeEl(e.type);
  if (typeof e.id === "string") el.id = e.id.replace(/[^\w-]/g, "").slice(0, 30) || el.id;
  el.x = num(e.x, 20); el.y = num(e.y, 20); el.w = num(e.w, 60, 1, 3000); el.h = num(e.h, 30, 1, 3000);
  el.r = num(e.r, 0, -3600, 3600); el.op = num(e.op, 1, 0.05, 1); el.lock = !!e.lock;
  el.g = typeof e.g === "string" ? e.g.replace(/[^\w-]/g, "").slice(0, 30) : null;
  if (e.type === "text"){
    el.text = String(e.text || "").slice(0, 20000);
    el.runs = (Array.isArray(e.runs) ? e.runs : []).map(function (r){
      var o = {s: num(r.s, 0, 0), e: num(r.e, 0, 0)};
      if (r.b) o.b = 1;
      if (FONT_CSS[r.f]) o.f = r.f;
      if (r.z) o.z = num(r.z, 14, 4, 400);
      if (okColor(r.c)) o.c = r.c;
      if (okColor(r.m)) o.m = r.m;
      return o;
    }).filter(function (r){ return r.e > r.s; });
    el.font = FONT_CSS[e.font] ? e.font : "maru";
    el.size = num(e.size, 14, 4, 400); el.color = okColor(e.color, "#3d4652");
    el.lh = num(e.lh, 1.6, 0.8, 4); el.ls = num(e.ls, 0, -0.3, 2);
    el.align = /^(left|center|right|justify)$/.test(e.align) ? e.align : "left";
    el.valign = /^(top|middle|bottom)$/.test(e.valign) ? e.valign : "top";
    el.bold = !!e.bold; el.vert = !!e.vert; el.autoH = e.autoH !== false; el.pad = num(e.pad, 2, 0, 50);
    // フォームの区分とのつながり
    if (typeof e.src === "string" && e.src.trim()){ el.src = e.src.trim().slice(0, 40); el.srcTime = String(e.srcTime || "").slice(0, 40); }
    if (okColor(e.srcColor)) el.srcColor = e.srcColor;
    if (e.frame && SHAPES[e.frame.kind]){
      el.frame = {kind: e.frame.kind, fill: okColor(e.frame.fill, "none"), stroke: okColor(e.frame.stroke, "none"),
                  sw: num(e.frame.sw, 0.8, 0, 20), dash: /^(solid|dash|dot)$/.test(e.frame.dash) ? e.frame.dash : "solid",
                  radius: num(e.frame.radius, 6, 0, 200)};
    }
  } else if (e.type === "illust"){
    // u_… は先生が足した絵（じぶんの絵）。一覧はあとでサーバから届くので、まだ ILL になくても残す
    el.key = typeof e.key === "string" && window.ILL && (ILL[e.key] || /^u_[0-9a-f]{20}$/.test(e.key)) ? e.key : "";
    el.svg = e.svg ? cleanSvg(e.svg) : "";
    el.flip = !!e.flip;
    if (!el.key && !el.svg) return null;
  } else if (e.type === "photo"){
    el.asset = String(e.asset || "").replace(/[^\w-]/g, "");
    el.fit = e.fit === "contain" ? "contain" : "cover";
    el.radius = num(e.radius, 0, 0, 500); el.bw = num(e.bw, 0, 0, 30); el.bc = okColor(e.bc, "#ffffff");
    el.px = num(e.px, 50, 0, 100); el.py = num(e.py, 50, 0, 100);
  } else if (e.type === "shape"){
    el.kind = SHAPES[e.kind] ? e.kind : "round";
    el.fill = okColor(e.fill, "none"); el.stroke = okColor(e.stroke, "none");
    el.sw = num(e.sw, 0.8, 0, 30); el.dash = /^(solid|dash|dot)$/.test(e.dash) ? e.dash : "solid"; el.radius = num(e.radius, 6, 0, 500);
  } else if (e.type === "deco"){
    el.kind = DECOS[e.kind] ? e.kind : "tape_stripe";
    el.c1 = okColor(e.c1, ""); el.c2 = okColor(e.c2, "");
  }
  return el;
}

/* ---------------- 描く ---------------- */
function px(mm){ return (mm * MM).toFixed(2) + "px"; }

function renderAll(){
  var host = $("pages");
  // Moveable のつまみも #pages の中にいるので、ページだけを入れかえる（innerHTML で消すとつまみが出なくなる）
  host.querySelectorAll(":scope > .pagewrap, :scope > .addpage").forEach(function (w){ w.remove(); });
  var box = host.querySelector(":scope > .moveable-control-box");
  doc.pages.forEach(function (p, i){ host.insertBefore(buildPage(p, i), box); });
  // いちばん下に、ページを足すボタン（何ページでも足せる）
  var add = document.createElement("div");
  add.className = "addpage"; add.setAttribute("data-ui", "");
  add.innerHTML = '<button type="button" data-pg="add-end">＋ ページを足す（いま ' + doc.pages.length + ' ページ）</button>';
  host.insertBefore(add, box);
  relayoutTexts();
  applyPaperCss();
  applyZoom();
}
function buildPage(p, i){
  var wrap = document.createElement("div");
  wrap.className = "pagewrap"; wrap.setAttribute("data-page", p.id);
  wrap.innerHTML =
    '<div class="pagebar" data-ui>' +
      '<b>' + (i + 1) + ' ページ</b>' +
      '<button type="button" data-pg="up" title="前へ"' + (i === 0 ? " disabled" : "") + '>▲</button>' +
      '<button type="button" data-pg="down" title="後ろへ"' + (i === doc.pages.length - 1 ? " disabled" : "") + '>▼</button>' +
      '<button type="button" data-pg="dup">写す</button>' +
      '<button type="button" data-pg="add">＋ 後ろにページ</button>' +
      '<button type="button" data-pg="del"' + (doc.pages.length < 2 ? " disabled" : "") + '>消す</button>' +
    "</div>" +
    '<div class="pagebox"><div class="page"><div class="margin-guide" data-ui></div></div></div>';
  var pg = wrap.querySelector(".page");
  pg.setAttribute("data-page", p.id);
  paintPageBg(pg, p);
  p.els.forEach(function (el){ pg.appendChild(buildEl(el)); });
  return wrap;
}
function paintPageBg(pg, p){
  pg.style.width = px(doc.paper.w); pg.style.height = px(doc.paper.h);
  pg.style.backgroundColor = p.bg.color;
  var t = patternTile(p.bg.pattern, p.bg.pc);
  pg.style.backgroundImage = t ? t.image : "none";
  pg.style.backgroundSize = t ? px(t.size) + " " + px(t.size) : "";
  pg.style.backgroundRepeat = "repeat";
}
/** 紙に置いたあとで、文字の枠の高さ・たての位置・あふれを測りなおす */
function relayoutTexts(){
  doc.pages.forEach(function (p){ p.els.forEach(function (e){ if (e.type === "text"){ var d = domOf(e.id); if (d) layoutText(d, e); } }); });
}
function pageEl(pid){ return document.querySelector('.page[data-page="' + pid + '"]'); }
function domOf(id){ return document.querySelector('.el[data-id="' + id + '"]'); }

/** 部品を紙に置いて、文字なら測りなおす */
function mountEl(page, el){
  var d = buildEl(el);
  pageEl(page.id).appendChild(d);
  if (el.type === "text") layoutText(d, el);
  return d;
}
function buildEl(el){
  var d = document.createElement("div");
  d.className = "el " + el.type;
  d.setAttribute("data-id", el.id);
  paintEl(d, el, true);
  return d;
}
/** 部品の見た目を、データに合わせて書きなおす。full=false なら位置と大きさだけ */
function placeEl(d, el){
  d.style.left = px(el.x); d.style.top = px(el.y);
  d.style.width = px(el.w); d.style.height = px(el.h);
  d.style.transform = el.r ? "rotate(" + r1(el.r) + "deg)" : "";
  d.style.opacity = el.op < 1 ? el.op : "";
  d.classList.toggle("locked", !!el.lock);
}
function paintEl(d, el, full){
  placeEl(d, el);
  if (el.type === "text"){
    var tx = d.querySelector(".tx");
    if (!tx || full){
      d.innerHTML = '<div class="frm"></div><div class="tx"></div>';
      tx = d.querySelector(".tx");
      tx.innerHTML = textHtml(el.text, el.runs);
    }
    styleText(d, el);
  } else if (el.type === "illust"){
    var svg = el.svg ? el.svg.replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ') :
      '<svg viewBox="0 0 48 48" preserveAspectRatio="xMidYMid meet">' + ((window.ILL && ILL[el.key]) ? ILL[el.key][2] : "") + "</svg>";
    d.innerHTML = svg;
    d.firstChild.style.transform = el.flip ? "scaleX(-1)" : "";
  } else if (el.type === "photo"){
    var src = doc.assets[el.asset] || "";
    d.innerHTML = src ? '<img alt="" draggable="false" src="' + src + '">' : '<div class="nophoto">写真</div>';
    var img = d.querySelector("img");
    if (img){ img.style.objectFit = el.fit; img.style.objectPosition = el.px + "% " + el.py + "%"; }
    d.style.borderRadius = el.radius ? px(el.radius) : "";
    if (img){ img.style.borderRadius = el.radius ? px(el.radius) : ""; }
    var ring = el.bw ? '<div class="ring" style="border:' + px(el.bw) + " solid " + el.bc + ";border-radius:" + px(el.radius) + '"></div>' : "";
    if (ring) d.insertAdjacentHTML("beforeend", ring);
  } else if (el.type === "shape"){
    d.innerHTML = shapeSvg(el.kind, el.w, el.h, el);
  } else if (el.type === "deco"){
    d.innerHTML = decoSvg(el.kind, el.w, el.h, el.c1, el.c2, el.id);
  }
}
/** 大きさが変わったときに描きなおす（図形・かざり・枠は大きさから描くため） */
function resizePaint(d, el){
  placeEl(d, el);
  if (el.type === "shape") d.innerHTML = shapeSvg(el.kind, el.w, el.h, el);
  else if (el.type === "deco") d.innerHTML = decoSvg(el.kind, el.w, el.h, el.c1, el.c2, el.id);
  else if (el.type === "text") styleText(d, el);
}
function styleText(d, el){
  var tx = d.querySelector(".tx"), frm = d.querySelector(".frm");
  tx.style.fontFamily = fontCss(el.font);
  tx.style.fontSize = el.size + "pt";
  tx.style.color = el.color;
  tx.style.lineHeight = el.lh;
  tx.style.letterSpacing = el.ls ? el.ls + "em" : "";
  tx.style.textAlign = el.align;
  tx.style.fontWeight = el.bold ? 700 : "";
  tx.style.writingMode = el.vert ? "vertical-rl" : "";
  layoutText(d, el);
}
/** 枠の形に合わせた内側の余白と、わくの絵 */
function padText(d, el){
  var tx = d.querySelector(".tx"), frm = d.querySelector(".frm");
  var ins = el.frame ? frameInset(el.frame.kind, el.w, el.h) : {t: 0, r: 0, b: 0, l: 0}, p = el.pad;
  tx.style.padding = px(p + ins.t) + " " + px(p + ins.r) + " " + px(p + ins.b) + " " + px(p + ins.l);
  frm.innerHTML = el.frame ? shapeSvg(el.frame.kind, el.w, el.h, el.frame) : "";
  return p + ins.t;
}
function measureTx(tx){
  var b = tx.style.bottom, h = tx.style.height;
  tx.style.bottom = "auto"; tx.style.height = "auto";
  var v = tx.offsetHeight;
  tx.style.bottom = b; tx.style.height = h;
  return v;
}
/** 高さを文字に合わせる（autoH）か、たての位置（上・中・下）を当てる。高さが変わったら true */
function layoutText(d, el){
  var tx = d.querySelector(".tx"), changed = false;
  if (!d.isConnected){ padText(d, el); return false; }   // まだ紙に置いていない（測れない）
  for (var i = 0; i < 4; i++){
    var top = padText(d, el);
    if (el.autoH && !el.vert){
      var need = Math.max(6, measureTx(tx) / MM);
      if (Math.abs(need - el.h) > 0.3){ el.h = r1(need); placeEl(d, el); changed = true; continue; }
    } else if (!el.vert && el.valign !== "top"){
      var free = el.h * MM - measureTx(tx);
      if (free > 0) tx.style.paddingTop = (top * MM + (el.valign === "middle" ? free / 2 : free)) + "px";
    }
    break;
  }
  checkOverflow(d, el);
  return changed;
}
function fitHeight(d, el){ return el.type === "text" ? layoutText(d, el) : false; }
function checkOverflow(d, el){
  var tx = d.querySelector(".tx");
  if (!tx) return;
  var over = el.vert ? tx.scrollWidth > tx.clientWidth + 2 : tx.scrollHeight > tx.clientHeight + 2;
  d.classList.toggle("over", over && !(el.autoH && !el.vert));
}

/* ---------------- 紙の大きさと倍率 ---------------- */
function applyPaperCss(){
  var s = $("pagesize-css");
  s.textContent = "@page{size:" + doc.paper.w + "mm " + doc.paper.h + "mm;margin:0}";
  document.querySelectorAll(".page").forEach(function (pg){
    pg.style.width = px(doc.paper.w); pg.style.height = px(doc.paper.h);
  });
}
function applyZoom(){
  document.querySelectorAll(".pagebox").forEach(function (b){
    b.style.width = (doc.paper.w * MM * zoom) + "px";
    b.style.height = (doc.paper.h * MM * zoom) + "px";
    b.firstChild.style.transform = "scale(" + zoom + ")";
  });
  $("zoomval").textContent = Math.round(zoom * 100) + "%";
  if (window.onZoomChanged) onZoomChanged();
}
function fitZoom(){
  var vp = $("viewport");
  var zw = (vp.clientWidth - 60) / (doc.paper.w * MM), zh = (vp.clientHeight - 70) / (doc.paper.h * MM);
  zoom = clamp(Math.min(zw, zh), 0.1, 3);
  applyZoom();
}

/* ---------------- もどす・やりなおす ----------------
   写真の中身（assets）は大きいので履歴に入れない。消した写真も assets に残すので、もどせば出る。 */
var undoStack = [], redoStack = [], lastSnap = null;
function snapOf(){ var a = doc.assets; doc.assets = null; var s = JSON.stringify(doc); doc.assets = a; return s; }
function resetHistory(){ undoStack = []; redoStack = []; lastSnap = snapOf(); updateUndoBtns(); }
/** 変更を確定する。前と同じなら何もしない */
function commit(){
  var s = snapOf();
  if (s === lastSnap) return;
  undoStack.push(lastSnap);
  if (undoStack.length > 150) undoStack.shift();
  redoStack = [];
  lastSnap = s;
  updateUndoBtns();
  scheduleSave();
}
function restore(s){
  var a = doc.assets;
  doc = JSON.parse(s); doc.assets = a;
  lastSnap = s;
  renderAll();
  if (window.afterRestore) afterRestore();
  updateUndoBtns();
  scheduleSave();
}
function undo(){ if (!undoStack.length) return; redoStack.push(lastSnap); restore(undoStack.pop()); }
function redo(){ if (!redoStack.length) return; undoStack.push(lastSnap); restore(redoStack.pop()); }
function updateUndoBtns(){ $("btn-undo").disabled = !undoStack.length; $("btn-redo").disabled = !redoStack.length; }

/* ---------------- 自動保存（ブラウザの IndexedDB） ---------------- */
var DB_NAME = "otayori-free", saveTimer = null;
function idb(){
  return new Promise(function (ok, ng){
    var rq = indexedDB.open(DB_NAME, 1);
    rq.onupgradeneeded = function (){ rq.result.createObjectStore("docs"); };
    rq.onsuccess = function (){ ok(rq.result); };
    rq.onerror = function (){ ng(rq.error); };
  });
}
function idbPut(key, val){
  return idb().then(function (db){
    return new Promise(function (ok, ng){
      var tx = db.transaction("docs", "readwrite");
      tx.objectStore("docs").put(val, key);
      tx.oncomplete = function (){ ok(); }; tx.onerror = function (){ ng(tx.error); };
    });
  });
}
function idbGet(key){
  return idb().then(function (db){
    return new Promise(function (ok, ng){
      var rq = db.transaction("docs").objectStore("docs").get(key);
      rq.onsuccess = function (){ ok(rq.result); }; rq.onerror = function (){ ng(rq.error); };
    });
  });
}
/** 使っていない写真を assets から外した写しを作る（保存用） */
function packedDoc(){
  var used = {};
  doc.pages.forEach(function (p){ p.els.forEach(function (e){ if (e.type === "photo") used[e.asset] = 1; }); });
  var out = clone(Object.assign({}, doc, {assets: {}}));
  Object.keys(doc.assets).forEach(function (k){ if (used[k]) out.assets[k] = doc.assets[k]; });
  return out;
}
function scheduleSave(){
  clearTimeout(saveTimer);
  $("savestate").textContent = "…";
  saveTimer = setTimeout(saveNow, 700);
}
function saveNow(){
  var d = Object.assign({}, doc);   // 自動保存では assets は捨てない（もどすで写真が戻るように）
  return idbPut("current", JSON.stringify(d)).then(function (){
    $("savestate").textContent = "ブラウザに保存ずみ";
  }).catch(function (e){
    $("savestate").textContent = "保存できません";
    console.error(e);
  });
}
