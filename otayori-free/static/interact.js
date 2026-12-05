/* おたより自由帳 — 選ぶ・動かす・文字を打つ・キーボード・コピー */

var sel = [];          // 選んでいる部品の id
var editingId = null;  // 文字を打っている枠
var curPageId = null;  // いま作業しているページ
var clip = null;       // 中のクリップボード
var mv = null, selecto = null;
var gesture = null;    // つまみで動かしている間の、はじめの値

/* ---------------- 選ぶ ---------------- */
function selEls(){ return sel.map(elOf).filter(Boolean); }
function expandGroups(ids){
  var out = {};
  ids.forEach(function (id){
    var el = elOf(id); if (!el) return;
    out[id] = 1;
    if (el.g){ pageOf(id).els.forEach(function (o){ if (o.g === el.g) out[o.id] = 1; }); }
  });
  return Object.keys(out);
}
function setSel(ids, opt){
  ids = ids.filter(function (id){ return !!elOf(id); });
  if (ids.length){
    var pid = pageOf(ids[0]).id;
    ids = ids.filter(function (id){ return pageOf(id).id === pid; });
    curPageId = pid;
  }
  if (editingId && ids.indexOf(editingId) < 0) endEdit();
  sel = ids;
  document.querySelectorAll(".el.selected").forEach(function (d){ d.classList.remove("selected"); });
  var doms = sel.map(domOf).filter(Boolean);
  doms.forEach(function (d){ d.classList.add("selected"); });
  if (selecto) selecto.setSelectedTargets(doms);
  updateMoveable();
  markCurrentPage();
  if (!(opt && opt.keepPanel)) renderPanel();
}
function updateMoveable(){
  if (!mv) return;
  var doms = sel.map(domOf).filter(Boolean), els = selEls();
  var locked = els.some(function (e){ return e.lock; });
  var ratio = els.length > 0 && els.every(function (e){ return e.type === "illust" || e.type === "photo" || (e.type === "deco" && DECOS[e.kind] && DECOS[e.kind].ratio); });
  mv.keepRatio = ratio !== shiftDown;
  mv.draggable = !locked && !editingId;
  mv.resizable = !locked;
  mv.rotatable = !locked && !editingId;
  mv.target = doms;
  if (doms.length){
    var pg = doms[0].closest(".page");
    var guides = Array.prototype.slice.call(pg.querySelectorAll(".el")).filter(function (d){ return doms.indexOf(d) < 0; });
    guides.push(pg);
    var mg = pg.querySelector(".margin-guide");
    if (mg && document.body.classList.contains("show-margin")) guides.push(mg);
    mv.elementGuidelines = guides;
  }
  mv.updateRect();
}
function markCurrentPage(){
  document.querySelectorAll(".pagewrap").forEach(function (w){ w.classList.toggle("current", w.getAttribute("data-page") === curPageId); });
}
function currentPage(){
  var p = curPageId && pageById(curPageId);
  if (p) return p;
  // 画面のまんなかに見えているページ
  var vp = $("viewport").getBoundingClientRect(), mid = vp.top + vp.height / 2, best = null, bd = 1e9;
  document.querySelectorAll(".page").forEach(function (pg){
    var r = pg.getBoundingClientRect(), dd = Math.abs((r.top + r.bottom) / 2 - mid);
    if (dd < bd){ bd = dd; best = pg.getAttribute("data-page"); }
  });
  return pageById(best) || doc.pages[0];
}
/** 見えている所のまんなか（mm）。部品を足すときの置き場所 */
function visibleCenter(page){
  var pg = pageEl(page.id), r = pg.getBoundingClientRect(), vp = $("viewport").getBoundingClientRect();
  var cx = (Math.max(r.left, vp.left) + Math.min(r.right, vp.right)) / 2;
  var cy = (Math.max(r.top, vp.top) + Math.min(r.bottom, vp.bottom)) / 2;
  return {x: clamp((cx - r.left) / (MM * zoom), 0, doc.paper.w), y: clamp((cy - r.top) / (MM * zoom), 0, doc.paper.h)};
}
function clientToMm(page, cx, cy){
  var r = pageEl(page.id).getBoundingClientRect();
  return {x: (cx - r.left) / (MM * zoom), y: (cy - r.top) / (MM * zoom)};
}

/* ---------------- 足す・消す ---------------- */
function addEl(el, opt){
  var page = (opt && opt.page) || currentPage();
  if (!opt || !opt.at){
    var c = visibleCenter(page);
    el.x = r1(c.x - el.w / 2); el.y = r1(c.y - el.h / 2);
  } else { el.x = r1(opt.at.x - el.w / 2); el.y = r1(opt.at.y - el.h / 2); }
  page.els.push(el);
  mountEl(page, el);
  curPageId = page.id;
  commit();
  setSel([el.id]);
  return el;
}
function deleteSel(){
  if (!sel.length) return;
  var ids = sel.slice();
  setSel([]);
  ids.forEach(function (id){
    var p = pageOf(id); if (!p) return;
    p.els = p.els.filter(function (e){ return e.id !== id; });
    var d = domOf(id); if (d) d.remove();
  });
  commit();
}
function duplicateSel(dx, dy){
  if (!sel.length) return;
  var p = pageOf(sel[0]), gmap = {}, ids = [];
  selEls().forEach(function (e){
    var n = clone(e); n.id = uid(); n.x = r1(n.x + (dx == null ? 5 : dx)); n.y = r1(n.y + (dy == null ? 5 : dy));
    if (n.g){ gmap[n.g] = gmap[n.g] || uid("g"); n.g = gmap[n.g]; }
    p.els.push(n); mountEl(p, n); ids.push(n.id);
  });
  commit(); setSel(ids);
}

/* ---------------- 重なり・そろえ・グループ・ロック ---------------- */
function reorder(how){
  if (!sel.length) return;
  var p = pageOf(sel[0]), set = {}, list = p.els;
  sel.forEach(function (id){ set[id] = 1; });
  var picked = list.filter(function (e){ return set[e.id]; }), rest = list.filter(function (e){ return !set[e.id]; });
  if (how === "front") p.els = rest.concat(picked);
  else if (how === "back") p.els = picked.concat(rest);
  else {
    var arr = list.slice();
    if (how === "up"){
      for (var i = arr.length - 2; i >= 0; i--) if (set[arr[i].id] && !set[arr[i + 1].id]){ var t = arr[i]; arr[i] = arr[i + 1]; arr[i + 1] = t; }
    } else {
      for (var j = 1; j < arr.length; j++) if (set[arr[j].id] && !set[arr[j - 1].id]){ var u = arr[j]; arr[j] = arr[j - 1]; arr[j - 1] = u; }
    }
    p.els = arr;
  }
  var pg = pageEl(p.id);
  p.els.forEach(function (e){ pg.appendChild(domOf(e.id)); });
  commit(); updateMoveable();
}
function boxOf(e){ return {l: e.x, t: e.y, r: e.x + e.w, b: e.y + e.h}; }
function align(how){
  var els = selEls().filter(function (e){ return !e.lock; });
  if (!els.length) return;
  var B;
  if (els.length === 1) B = {l: 0, t: 0, r: doc.paper.w, b: doc.paper.h};
  else {
    B = {l: 1e9, t: 1e9, r: -1e9, b: -1e9};
    els.forEach(function (e){ var b = boxOf(e); B.l = Math.min(B.l, b.l); B.t = Math.min(B.t, b.t); B.r = Math.max(B.r, b.r); B.b = Math.max(B.b, b.b); });
  }
  // グループはひとかたまりで動かす
  var units = unitsOf(els);
  units.forEach(function (u){
    var dx = 0, dy = 0;
    if (how === "left") dx = B.l - u.l;
    if (how === "center") dx = (B.l + B.r) / 2 - (u.l + u.r) / 2;
    if (how === "right") dx = B.r - u.r;
    if (how === "top") dy = B.t - u.t;
    if (how === "middle") dy = (B.t + B.b) / 2 - (u.t + u.b) / 2;
    if (how === "bottom") dy = B.b - u.b;
    u.els.forEach(function (e){ e.x = r1(e.x + dx); e.y = r1(e.y + dy); placeEl(domOf(e.id), e); });
  });
  commit(); updateMoveable(); renderPanel();
}
function unitsOf(els){
  var map = {}, out = [];
  els.forEach(function (e){
    var k = e.g || e.id;
    if (!map[k]){ map[k] = {els: [], l: 1e9, t: 1e9, r: -1e9, b: -1e9}; out.push(map[k]); }
    var u = map[k], b = boxOf(e);
    u.els.push(e); u.l = Math.min(u.l, b.l); u.t = Math.min(u.t, b.t); u.r = Math.max(u.r, b.r); u.b = Math.max(u.b, b.b);
  });
  return out;
}
function distribute(axis){
  var units = unitsOf(selEls().filter(function (e){ return !e.lock; }));
  if (units.length < 3) { toast("3つ以上えらぶと、等間隔にならべられます。"); return; }
  var A = axis === "h" ? ["l", "r"] : ["t", "b"];
  units.sort(function (a, b){ return a[A[0]] - b[A[0]]; });
  var total = 0; units.forEach(function (u){ total += u[A[1]] - u[A[0]]; });
  var start = units[0][A[0]], end = units[units.length - 1][A[1]];
  var gap = (end - start - total) / (units.length - 1), pos = start;
  units.forEach(function (u){
    var d = pos - u[A[0]];
    u.els.forEach(function (e){ if (axis === "h") e.x = r1(e.x + d); else e.y = r1(e.y + d); placeEl(domOf(e.id), e); });
    pos += u[A[1]] - u[A[0]] + gap;
  });
  commit(); updateMoveable();
}
function groupSel(){
  if (sel.length < 2) return;
  var g = uid("g");
  selEls().forEach(function (e){ e.g = g; });
  commit(); renderPanel(); toast("グループにしました。");
}
function ungroupSel(){
  var any = false;
  selEls().forEach(function (e){ if (e.g){ e.g = null; any = true; } });
  if (any){ commit(); renderPanel(); toast("グループをときました。"); }
}
function toggleLock(){
  var els = selEls(); if (!els.length) return;
  var to = !els.every(function (e){ return e.lock; });
  els.forEach(function (e){ e.lock = to; placeEl(domOf(e.id), e); });
  commit(); updateMoveable(); renderPanel();
}
function nudge(dx, dy){
  var els = selEls().filter(function (e){ return !e.lock; });
  if (!els.length) return;
  els.forEach(function (e){ e.x = r1(e.x + dx); e.y = r1(e.y + dy); placeEl(domOf(e.id), e); });
  updateMoveable();
  clearTimeout(nudge._t); nudge._t = setTimeout(function (){ commit(); renderPanel(); }, 400);
}

/* ---------------- 移動・拡大・回転のつまみ（Moveable） ---------------- */
var shiftDown = false;
function initMoveable(){
  var dirs = {top: true, left: true, bottom: true, right: true, center: true, middle: true};
  mv = new Moveable($("pages"), {
    target: [], draggable: true, resizable: true, rotatable: true, snappable: true,
    origin: false, keepRatio: false, throttleDrag: 0, throttleResize: 0, throttleRotate: 0,
    renderDirections: ["nw", "n", "ne", "w", "e", "sw", "s", "se"],
    rotationPosition: "top", snapThreshold: 6, snapRotationThreshold: 4, snapRotationDegrees: [0, 90, 180, 270],
    isDisplaySnapDigit: true, isDisplayInnerSnapDigit: false, snapGap: true,
    snapDirections: dirs, elementSnapDirections: dirs, elementGuidelines: []
  });
  function startOf(d){ var el = elOf(d.getAttribute("data-id")); return {el: el, x: el.x, y: el.y, w: el.w, h: el.h, r: el.r}; }
  function applyMove(s, t){ s.el.x = r1(s.x + t[0] / MM); s.el.y = r1(s.y + t[1] / MM); placeEl(domOf(s.el.id), s.el); }
  function applySize(s, ev, dir){
    s.el.w = Math.max(1, r1(ev.width / MM)); s.el.h = Math.max(1, r1(ev.height / MM));
    var t = ev.drag.beforeTranslate;
    s.el.x = r1(s.x + t[0] / MM); s.el.y = r1(s.y + t[1] / MM);
    if (s.el.type === "text" && dir && dir[1] !== 0) s.el.autoH = false;
    var d = domOf(s.el.id);
    resizePaint(d, s.el);
    if (s.el.type === "text" && s.el.autoH) fitHeight(d, s.el);
  }
  /* まとめて大きさを変えるとき。
     紙面の幅・高さの大半をしめる部品（本文の枠など）があれば、その向きにはその部品だけをのばし、
     見出しやイラストのような小さな部品は大きさを変えずに、近いほうのはしについて動く。
     そういう部品がない向き（イラストを集めただけのグループなど）は、全体を同じ割合で拡大縮小する。
     文字の高さを合わせる枠は、どちらでも高さを文字に合わせなおす（つぶれない）。 */
  function pointOf(ev){
    if (!ev) return null;
    var t = ev.touches && ev.touches[0] || ev.changedTouches && ev.changedTouches[0] || ev;
    return t.clientX == null ? null : [t.clientX, t.clientY];
  }
  function resizeGroupLayout(starts, delta, dir){
    var b = {l: 1e9, t: 1e9, r: -1e9, b: -1e9};
    starts.forEach(function (o){ b.l = Math.min(b.l, o.x); b.t = Math.min(b.t, o.y); b.r = Math.max(b.r, o.x + o.w); b.b = Math.max(b.b, o.y + o.h); });
    var O = {x: b.l, y: b.t, w: Math.max(1, b.r - b.l), h: Math.max(1, b.b - b.t)};
    dir = dir || [0, 0];
    // つまみと反対側のはしは動かさない
    var N = {w: Math.max(2, O.w + dir[0] * delta[0]), h: Math.max(2, O.h + dir[1] * delta[1])};
    if (mv.keepRatio && dir[0] && dir[1]){ var k0 = Math.max(N.w / O.w, N.h / O.h); N.w = O.w * k0; N.h = O.h * k0; }
    N.x = dir[0] < 0 ? O.x + O.w - N.w : O.x;
    N.y = dir[1] < 0 ? O.y + O.h - N.h : O.y;
    function axis(st, P, S){   // P = "x"/"y", S = "w"/"h"
      var k = N[S] / O[S];
      var spans = starts.some(function (o){ return o[S] >= O[S] * 0.6; });
      if (!spans || k === 1) return [N[P] + (st[P] - O[P]) * k, st[S] * k];
      // 大きな部品は、まわりの余白を保ったままのびちぢみする
      if (st[S] >= O[S] * 0.6) return [N[P] + (st[P] - O[P]), Math.max(5, st[S] + N[S] - O[S])];
      var mid = (st[P] + st[S] / 2 - O[P]) / O[S];
      if (mid < 1 / 3) return [N[P] + (st[P] - O[P]), st[S]];
      if (mid > 2 / 3) return [N[P] + N[S] - (O[P] + O[S] - st[P]), st[S]];
      return [N[P] + mid * N[S] - st[S] / 2, st[S]];
    }
    starts.forEach(function (st){
      var ax = axis(st, "x", "w"), ay = axis(st, "y", "h"), el = st.el;
      el.x = r1(ax[0]); el.w = Math.max(1, r1(ax[1])); el.y = r1(ay[0]); el.h = Math.max(1, r1(ay[1]));
      var d = domOf(el.id);
      resizePaint(d, el);
      if (el.type === "text" && el.autoH) fitHeight(d, el);
    });
  }
  mv.on("dragStart", function (e){ gesture = [startOf(e.target)]; e.set([0, 0]); })
    .on("drag", function (e){ applyMove(gesture[0], e.beforeTranslate); })
    .on("dragEnd", function (e){ if (e.isDrag) { commit(); renderPanel(); } })
    .on("dragGroupStart", function (e){ gesture = e.events.map(function (ev){ ev.set([0, 0]); return startOf(ev.target); }); })
    .on("dragGroup", function (e){ e.events.forEach(function (ev, i){ applyMove(gesture[i], ev.beforeTranslate); }); })
    .on("dragGroupEnd", function (e){ if (e.isDrag) { commit(); renderPanel(); } })
    .on("resizeStart", function (e){ gesture = [startOf(e.target)]; e.setOrigin(["%", "%"]); if (e.dragStart) e.dragStart.set([0, 0]); })
    .on("resize", function (e){ applySize(gesture[0], e, e.direction); })
    .on("resizeEnd", function (){ commit(); renderPanel(); mv.updateRect(); })
    .on("resizeGroupStart", function (e){
      gesture = e.events.map(function (ev){ ev.setOrigin(["%", "%"]); if (ev.dragStart) ev.dragStart.set([0, 0]); return startOf(ev.target); });
      var p = pointOf(e.inputEvent); gesture.from = p;
    })
    .on("resizeGroup", function (e){
      // Moveable がひとつずつ出す大きさは、こちらで部品を並べかえると食いちがってくるので使わない。
      // マウスがはじめから何mm動いたかだけで決める
      var p = pointOf(e.inputEvent), f = gesture.from;
      if (!p || !f) return;
      resizeGroupLayout(gesture, [(p[0] - f[0]) / (MM * zoom), (p[1] - f[1]) / (MM * zoom)], e.direction);
    })
    .on("resizeGroupEnd", function (){ commit(); renderPanel(); mv.updateRect(); })
    .on("rotateStart", function (e){ gesture = [startOf(e.target)]; e.set(gesture[0].r); })
    .on("rotate", function (e){ var s = gesture[0]; s.el.r = r1(e.beforeRotate); placeEl(domOf(s.el.id), s.el); })
    .on("rotateEnd", function (){ commit(); renderPanel(); })
    .on("rotateGroupStart", function (e){ gesture = e.events.map(function (ev){ var s = startOf(ev.target); ev.set(s.r); if (ev.dragStart) ev.dragStart.set([0, 0]); return s; }); })
    .on("rotateGroup", function (e){ e.events.forEach(function (ev, i){ var s = gesture[i]; s.el.r = r1(ev.beforeRotate); applyMove(s, ev.drag.beforeTranslate); }); })
    .on("rotateGroupEnd", function (){ commit(); renderPanel(); });
}
window.onZoomChanged = function (){ if (mv) mv.updateRect(); };
window.afterRestore = function (){ editingId = null; setSel(sel.filter(function (id){ return !!elOf(id); })); };

/* ---------------- 範囲でえらぶ（Selecto） ---------------- */
function initSelecto(){
  selecto = new Selecto({
    container: $("viewport"), dragContainer: $("viewport"),
    selectableTargets: [".page .el:not(.locked)"], hitRate: 0, selectByClick: true, selectFromInside: false,
    toggleContinueSelect: ["shift"], ratio: 0
  });
  selecto.on("dragStart", function (e){
    var t = e.inputEvent.target;
    if (t.closest && (t.closest(".pagebar") || t.closest(".rtbar"))){ e.stop(); return; }
    if (editingId){
      var ed = domOf(editingId);
      if (ed && ed.contains(t)){ e.stop(); return; }
    }
    if (mv.isMoveableElement(t)){ e.stop(); return; }
    var hit = sel.some(function (id){ var d = domOf(id); return d && (d === t || d.contains(t)); });
    if (hit && !e.inputEvent.shiftKey){ e.stop(); return; }
    var pg = t.closest && t.closest(".page");
    if (pg){ curPageId = pg.getAttribute("data-page"); markCurrentPage(); }
  }).on("selectEnd", function (e){
    var ids = e.selected.map(function (d){ return d.getAttribute("data-id"); });
    ids = expandGroups(ids);
    if (editingId && ids.indexOf(editingId) < 0) endEdit();
    setSel(ids);
    if (e.isDragStart && ids.length && !selEls().some(function (x){ return x.lock; })){
      e.inputEvent.preventDefault();
      mv.waitToChangeTarget().then(function (){ mv.dragStart(e.inputEvent); });
    }
  });
}

/* ---------------- 文字を打つ ---------------- */
function startEdit(id, selectAll){
  var el = elOf(id);
  if (!el || el.type !== "text" || el.lock) return;
  if (editingId && editingId !== id) endEdit();
  if (sel.length !== 1 || sel[0] !== id) setSel([id]);
  editingId = id;
  var d = domOf(id), tx = d.querySelector(".tx");
  d.classList.add("editing");
  tx.contentEditable = "true";
  tx.spellcheck = false;
  tx.focus();
  var rg = document.createRange();
  rg.selectNodeContents(tx);
  if (!selectAll) rg.collapse(false);
  var s = window.getSelection(); s.removeAllRanges(); s.addRange(rg);
  updateMoveable();
  renderPanel();
}
function endEdit(){
  if (!editingId) return;
  var id = editingId, el = elOf(id), d = domOf(id);
  editingId = null;
  $("rtbar").hidden = true;
  if (d){
    var tx = d.querySelector(".tx");
    if (el){ var r = readEd(tx); el.text = r.text; el.runs = r.runs; }
    tx.contentEditable = "false";
    d.classList.remove("editing");
    if (el){ tx.innerHTML = textHtml(el.text, el.runs); fitHeight(d, el); checkOverflow(d, el); }
  }
  window.getSelection().removeAllRanges();
  if (el && !el.text.replace(/\s/g, "")){
    // 何も書かなかった枠は消す
    var p = pageOf(id); p.els = p.els.filter(function (e){ return e.id !== id; });
    if (d) d.remove();
    sel = sel.filter(function (x){ return x !== id; });
  }
  commit();
  updateMoveable();
}
function syncEditing(){
  if (!editingId) return;
  var el = elOf(editingId), d = domOf(editingId), tx = d.querySelector(".tx");
  var r = readEd(tx);
  el.text = r.text; el.runs = r.runs;
  if (fitHeight(d, el)) mv.updateRect();
  checkOverflow(d, el);
  scheduleSave();
  if (window.onTextEdited) onTextEdited(el);
}
function initTextEditing(){
  var pages = $("pages");
  pages.addEventListener("input", function (e){ if (e.target.classList && e.target.classList.contains("tx")) syncEditing(); });
  pages.addEventListener("keydown", function (e){
    if (!editingId || !e.target.classList || !e.target.classList.contains("tx")) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter"){ e.preventDefault(); document.execCommand("insertLineBreak"); syncEditing(); }
    else if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); var id = editingId; endEdit(); if (elOf(id)) setSel([id]); }
  });
  pages.addEventListener("paste", function (e){
    if (!editingId || !e.target.closest || !e.target.closest(".tx")) return;
    e.preventDefault();
    var t = (e.clipboardData || window.clipboardData).getData("text/plain").replace(/\r/g, "");
    if (t.indexOf("otayori-free:") === 0) return;
    document.execCommand("insertText", false, t);
  });
  pages.addEventListener("dblclick", function (e){
    var d = e.target.closest && e.target.closest(".page .el");
    // グループをえらんでいると、Moveable の透明な面（moveable-area）やつまみが上にかぶさるので、
    // ダブルクリックした場所の下にある部品を探す（いちばん上のもの）
    if (!d){
      var under = document.elementsFromPoint(e.clientX, e.clientY);
      for (var i = 0; i < under.length && !d; i++) d = under[i].closest && under[i].closest(".page .el");
    }
    if (!d) return;
    // 鍵をかけた部品は、ダブルクリックでだけえらべる
    if (d.classList.contains("locked")){ setSel([d.getAttribute("data-id")]); return; }
    if (d.classList.contains("text")) startEdit(d.getAttribute("data-id"));
  });
  // 文字の枠の外を押したら、打つのをやめる
  document.addEventListener("pointerdown", function (e){
    if (!editingId) return;
    var d = domOf(editingId), t = e.target;
    if (d && d.contains(t)) return;
    if (t.closest && (t.closest("#rtbar") || t.closest(".side") || t.closest(".topbar") || t.closest(".moveable-control-box"))) return;
    endEdit();
  }, true);
  document.addEventListener("selectionchange", onSelChange);
}

/* ---------------- 文の一部の書式（えらんだ所だけ） ---------------- */
var rtSel = null;   // {s, e}
function rangeInEditing(){
  if (!editingId) return null;
  var s = window.getSelection();
  if (!s || !s.rangeCount || s.isCollapsed) return null;
  var tx = domOf(editingId).querySelector(".tx"), rg = s.getRangeAt(0);
  if (!tx.contains(rg.startContainer) || !tx.contains(rg.endContainer)) return null;
  var r = readEd(tx, [{node: rg.startContainer, offset: rg.startOffset}, {node: rg.endContainer, offset: rg.endOffset}]);
  if (r.pos[0] == null || r.pos[1] == null || r.pos[0] >= r.pos[1]) return null;
  return {s: r.pos[0], e: r.pos[1], text: r.text, chars: r.chars};
}
var rtBusy = false;
function onSelChange(){
  if (rtBusy) return;
  var bar = $("rtbar");
  if (document.activeElement && bar.contains(document.activeElement)) return;  // 大きさの欄を打っているとき
  var r = rangeInEditing();
  if (!r){ bar.hidden = true; rtSel = null; return; }
  rtSel = {s: r.s, e: r.e};
  fillRtBar(r);
  placeRtBar();
}
function fillRtBar(r){
  var el = elOf(editingId), st = r.chars.slice(r.s, r.e);
  function all(k){ var v = st[0] && st[0][k]; return st.every(function (c){ return (c && c[k]) === v; }) ? v : null; }
  $("rt-b").setAttribute("aria-pressed", all("b") ? "true" : "false");
  $("rt-font").value = all("f") || "";
  $("rt-size").value = all("z") || el.size;
}
function placeRtBar(){
  var bar = $("rtbar"), s = window.getSelection();
  if (!s.rangeCount) return;
  var r = s.getRangeAt(0).getBoundingClientRect();
  bar.hidden = false;
  var w = bar.offsetWidth, h = bar.offsetHeight;
  var x = clamp(r.left + r.width / 2 - w / 2, 8, window.innerWidth - w - 8);
  var y = r.top - h - 10;
  if (y < 60) y = r.bottom + 10;
  bar.style.left = x + "px"; bar.style.top = y + "px";
}
/** えらんだ所に書式を当てる。k=null なら全部はずす */
function applyMark(k, v){
  if (!editingId || !rtSel) return;
  var el = elOf(editingId), d = domOf(editingId), tx = d.querySelector(".tx");
  var r = readEd(tx), chars = r.chars.slice(), s = rtSel.s, e = rtSel.e;
  var turnOff = false;
  if (k === "b"){ turnOff = chars.slice(s, e).every(function (c){ return c && c.b; }); }
  for (var i = s; i < e && i < chars.length; i++){
    var st = Object.assign({}, chars[i] || {});
    if (k === null) st = {};
    else if (v === "" || v == null || turnOff) delete st[k];
    else st[k] = k === "z" ? parseFloat(v) : (k === "b" ? 1 : v);
    chars[i] = Object.keys(st).length ? st : null;
  }
  el.text = r.text; el.runs = packRuns(r.text, chars);
  rtBusy = true;
  tx.innerHTML = textHtml(el.text, el.runs);
  tx.focus();
  var a = locate(tx, s), z = locate(tx, e), rg = document.createRange();
  rg.setStart(a.node, a.offset); rg.setEnd(z.node, z.offset);
  var ws = window.getSelection(); ws.removeAllRanges(); ws.addRange(rg);
  rtBusy = false;
  if (fitHeight(d, el)) mv.updateRect();
  checkOverflow(d, el);
  commit();
  onSelChange();
}
function initRtBar(){
  var bar = $("rtbar");
  bar.addEventListener("mousedown", function (e){
    if (!/^(INPUT|SELECT)$/.test(e.target.nodeName)) e.preventDefault();   // えらんだ所を外さない
  });
  bar.addEventListener("click", function (e){
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "rt-b") applyMark("b", "1");
    else if (b.id === "rt-clear") applyMark(null);
    else if (b.id === "rt-up" || b.id === "rt-down"){
      var v = parseFloat($("rt-size").value) || elOf(editingId).size;
      v = Math.max(4, Math.round(v + (b.id === "rt-up" ? 2 : -2)));
      $("rt-size").value = v; applyMark("z", v);
    }
    else if (b.hasAttribute("data-c")) applyMark("c", b.getAttribute("data-c"));
    else if (b.hasAttribute("data-m")) applyMark("m", b.getAttribute("data-m"));
  });
  $("rt-font").addEventListener("change", function (){ applyMark("f", this.value); });
  $("rt-size").addEventListener("change", function (){ var v = parseFloat(this.value); if (v >= 4) applyMark("z", v); });
  $("rt-size").addEventListener("keydown", function (e){ if (e.key === "Enter"){ e.preventDefault(); this.blur(); } });
  $("rt-color").addEventListener("input", function (){ applyMark("c", this.value); });
  var h = "";
  BASE_COLORS.slice(0, 2).concat(BASE_COLORS.slice(4, 13)).forEach(function (c){ h += '<button type="button" class="sw" data-c="' + c[0] + '" title="' + c[1] + '" style="background:' + c[0] + '"></button>'; });
  h += '<button type="button" class="sw auto" data-c="" title="もとの色"></button>';
  $("rt-colors").innerHTML = h;
  h = '<span class="lbl">マーカー</span>';
  MARKERS.forEach(function (c){ h += '<button type="button" class="sw" data-m="' + c[0] + '" title="' + c[1] + '" style="background:' + c[0] + '"></button>'; });
  h += '<button type="button" class="sw none" data-m="" title="マーカーなし"></button>';
  $("rt-markers").innerHTML = h;
  $("rt-font").innerHTML = '<option value="">枠と同じ</option>' + FONT_LIST.map(function (f){ return '<option value="' + f[0] + '" style="font-family:' + esc(f[2]) + '">' + f[1] + "</option>"; }).join("");
  window.addEventListener("scroll", function (){ if (!bar.hidden) placeRtBar(); }, true);
}

/* ---------------- キーボード ---------------- */
function typingInForm(t){ return t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.nodeName) || t.isContentEditable); }
function initKeys(){
  document.addEventListener("keydown", function (e){
    if (e.key === "Shift"){ shiftDown = true; if (mv && sel.length) updateMoveable(); }
    if (e.isComposing || e.keyCode === 229) return;
    var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === "s"){ e.preventDefault(); saveFile(); return; }
    if (typingInForm(e.target) || editingId) return;
    if (!$("dlg-key").hidden) return;
    if (mod && k === "z"){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === "y"){ e.preventDefault(); redo(); return; }
    if (mod && k === "a"){ e.preventDefault(); var p = currentPage(); setSel(p.els.map(function (x){ return x.id; })); return; }
    if (mod && k === "d"){ e.preventDefault(); duplicateSel(); return; }
    if (mod && k === "g"){ e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
    if (mod && e.key === "]"){ e.preventDefault(); reorder(e.shiftKey ? "front" : "up"); return; }
    if (mod && e.key === "["){ e.preventDefault(); reorder(e.shiftKey ? "back" : "down"); return; }
    if (mod && (k === "=" || k === "+" || k === ";")){ e.preventDefault(); setZoom(zoom * 1.2); return; }
    if (mod && k === "-"){ e.preventDefault(); setZoom(zoom / 1.2); return; }
    if (mod && k === "0"){ e.preventDefault(); fitZoom(); return; }
    if (e.key === "Delete" || e.key === "Backspace"){ if (sel.length){ e.preventDefault(); deleteSel(); } return; }
    if (e.key === "Escape"){ setSel([]); return; }
    if (e.key === "Enter" && sel.length === 1 && elOf(sel[0]).type === "text"){ e.preventDefault(); startEdit(sel[0]); return; }
    var step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowLeft"){ e.preventDefault(); nudge(-step, 0); }
    if (e.key === "ArrowRight"){ e.preventDefault(); nudge(step, 0); }
    if (e.key === "ArrowUp"){ e.preventDefault(); nudge(0, -step); }
    if (e.key === "ArrowDown"){ e.preventDefault(); nudge(0, step); }
  });
  document.addEventListener("keyup", function (e){ if (e.key === "Shift"){ shiftDown = false; if (mv && sel.length) updateMoveable(); } });
  window.addEventListener("blur", function (){ shiftDown = false; });
  $("viewport").addEventListener("wheel", function (e){
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, {passive: false});
}
function setZoom(z){
  var vp = $("viewport"), cx = vp.scrollLeft + vp.clientWidth / 2, cy = vp.scrollTop + vp.clientHeight / 2, old = zoom;
  zoom = clamp(z, 0.1, 4);
  applyZoom();
  vp.scrollLeft = cx * zoom / old - vp.clientWidth / 2;
  vp.scrollTop = cy * zoom / old - vp.clientHeight / 2;
}

/* ---------------- コピー・はりつけ・ファイルを落とす ---------------- */
function initClipboard(){
  document.addEventListener("copy", function (e){
    if (typingInForm(e.target) || editingId || !sel.length) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", "otayori-free:" + JSON.stringify(clipOf()));
  });
  document.addEventListener("cut", function (e){
    if (typingInForm(e.target) || editingId || !sel.length) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", "otayori-free:" + JSON.stringify(clipOf()));
    deleteSel();
  });
  document.addEventListener("paste", function (e){
    if (typingInForm(e.target) || editingId) return;
    var cd = e.clipboardData; if (!cd) return;
    var files = Array.prototype.slice.call(cd.files || []).filter(function (f){ return /^image\//.test(f.type); });
    if (files.length){ e.preventDefault(); files.forEach(function (f){ addPhotoFile(f); }); return; }
    var t = cd.getData("text/plain");
    if (!t) return;
    e.preventDefault();
    if (t.indexOf("otayori-free:") === 0){
      try { pasteClip(JSON.parse(t.slice(13))); } catch (err){ toast("はりつけられませんでした。"); }
      return;
    }
    var el = makeEl("text", {text: t.replace(/\r/g, "").slice(0, 5000), w: 90});
    addEl(el);
  });
  var vp = $("viewport");
  vp.addEventListener("dragover", function (e){ e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
  vp.addEventListener("drop", function (e){
    e.preventDefault();
    var pg = e.target.closest && e.target.closest(".page");
    var page = pg ? pageById(pg.getAttribute("data-page")) : currentPage();
    var at = pg ? clientToMm(page, e.clientX, e.clientY) : null;
    var files = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f){ return /^image\//.test(f.type); });
    var pdfs = Array.prototype.slice.call(e.dataTransfer.files || []).filter(function (f){ return f.type === "application/pdf" || /\.pdf$/i.test(f.name); });
    if (pdfs.length && window.importPdfFile){ importPdfFile(pdfs[0]); return; }
    if (files.length){ files.forEach(function (f, i){ addPhotoFile(f, {page: page, at: at && {x: at.x + i * 8, y: at.y + i * 8}}); }); return; }
    var data = e.dataTransfer.getData("text/x-otayori");
    if (data){
      try { var o = JSON.parse(data); var el = makeEl(o.type, o.props); addEl(el, {page: page, at: at}); } catch (err){}
    }
  });
}
function clipOf(){
  var els = selEls().map(clone), assets = {};
  els.forEach(function (e){ if (e.type === "photo" && doc.assets[e.asset]) assets[e.asset] = doc.assets[e.asset]; });
  return {els: els, assets: assets};
}
function pasteClip(c){
  var page = currentPage(), gmap = {}, ids = [];
  Object.keys(c.assets || {}).forEach(function (k){ var v = c.assets[k]; if (/^data:image\//.test(v)) doc.assets[k] = v; });
  (c.els || []).forEach(function (raw){
    var e = cleanEl(raw); if (!e) return;
    e.id = uid(); e.x = r1(e.x + 5); e.y = r1(e.y + 5);
    if (e.g){ gmap[e.g] = gmap[e.g] || uid("g"); e.g = gmap[e.g]; }
    page.els.push(e); mountEl(page, e); ids.push(e.id);
  });
  commit(); setSel(ids);
}

/* ---------------- 写真 ---------------- */
function addPhotoFile(file, opt){
  var rd = new FileReader();
  rd.onload = function (){
    var img = new Image();
    img.onload = function (){
      var max = 2000, k = Math.min(1, max / Math.max(img.width, img.height));
      var cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      var cx = cv.getContext("2d");
      var png = /png|gif|webp/.test(file.type);
      if (!png){ cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); }
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      var data = png ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.88);
      if (png && data.length > 3e6) data = cv.toDataURL("image/jpeg", 0.88);
      var id = uid("a");
      doc.assets[id] = data;
      var w = 90, h = r1(w * cv.height / cv.width);
      if (h > 120){ h = 120; w = r1(h * cv.width / cv.height); }
      addEl(makeEl("photo", {asset: id, w: w, h: h}), opt);
    };
    img.onerror = function (){ toast("この画像は読みこめませんでした。"); };
    img.src = rd.result;
  };
  rd.readAsDataURL(file);
}
