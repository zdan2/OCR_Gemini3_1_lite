/* おたより自由帳 — AIの手伝い

   AI には紙面をまるごと返させない。サーバが構造化出力で受けとった「操作」の一覧を、
   ここでひとつずつ検査してから当てる（知らない id・紙の外・ない絵・おかしな数値は当てずに知らせる）。
   当てた操作はまとめて1回の「もどす」でとりけせる。 */

var AI_ROLE = {
  title:   {font: "pop",    size: 40, color: "#e8615f", align: "center", lh: 1.25},
  heading: {font: "mochiy", size: 18, color: "#44689e", align: "left",   lh: 1.35},
  body:    {font: "maru",   size: 11, color: "#3d4652", align: "left",   lh: 1.7},
  note:    {font: "tegaki", size: 14, color: "#f0974a", align: "center", lh: 1.5},
  caption: {font: "maru",   size: 9,  color: "#7a7f87", align: "left",   lh: 1.5}
};
/* ---------------- 料金のめやす ---------------- */
var aiUsage = null;
function yenRate(){ try { var v = parseFloat(localStorage.getItem("otayori-free-yen")); return v > 0 ? v : 150; } catch (e){ return 150; } }
function fmtUsd(v){ v = v || 0; return "$" + (v < 1 ? v.toFixed(v < 0.1 ? 4 : 3) : v.toFixed(2)); }
function fmtYen(v){ var y = (v || 0) * yenRate(); return "約" + (y < 10 ? y.toFixed(1) : Math.round(y).toLocaleString()) + "円"; }
function fmtCost(v){ return fmtUsd(v) + "（" + fmtYen(v) + "）"; }
function showUsage(u){
  if (u) aiUsage = u;
  u = aiUsage;
  var chip = $("usage-chip");
  if (!u){ chip.textContent = "AI料金 —"; return; }
  chip.textContent = "今月 " + fmtYen(u.month_usd);
  chip.title = "AIに使った料金のめやす。今月 " + fmtCost(u.month_usd) + "・" + u.month_calls + "回／これまで " + fmtCost(u.total_usd) + "・" + u.calls + "回（押すとくわしく）";
  var box = $("ai-usage");
  if (box) box.innerHTML =
    '<div><b>今月</b> ' + fmtCost(u.month_usd) + "・" + u.month_calls + "回　<b>これまで</b> " + fmtCost(u.total_usd) + "・" + u.calls + "回</div>" +
    '<details><summary>料金のめやすについて</summary>' +
    '<p class="hint">AIの返事についてくる使ったトークン数に、公開されている値段（Opus 5.5 は入力 100万トークン $4、出力 $20、キャッシュ読み $0.20、キャッシュ書き $5）をかけた<b>めやす</b>です。' +
    "本当の請求は Anthropic の Console で確かめてください。" + (u.since ? "記録は " + esc(u.since) + " から。" : "") + "</p>" +
    '<div class="row"><label>1ドル＝<input type="number" id="yen-rate" value="' + yenRate() + '" min="50" max="400" step="1">円で計算</label>' +
    '<button class="btn ghost sm" type="button" id="usage-reset">記録をゼロにする</button></div></details>';
}
function costLine(cost){
  if (!cost) return "";
  return '<p class="cost">このたのみの料金：' + fmtCost(cost.usd) + "<br><small>入力 " + cost.input.toLocaleString() + "・出力 " + cost.output.toLocaleString() +
    (cost.cache_read ? "・キャッシュ読み " + cost.cache_read.toLocaleString() : "") + (cost.cache_write ? "・キャッシュ書き " + cost.cache_write.toLocaleString() : "") +
    " トークン" + (cost.models && cost.models.length > 1 ? "（" + cost.models.join(" → ") + "）" : "") + "</small></p>";
}
function refreshUsage(){ api("/api/usage", {}).then(showUsage).catch(function (){}); }

var aiBusy = false, aiAbort = null, aiTimer = null, aiProposal = null, aiLastUndo = -1;

/* ---------------- 紙面の情報をAIに渡す形にする ---------------- */
function aiChars(s){ return String(s || "").replace(/\s/g, "").length; }
/** 文字の枠に入る字数のめやす。高さが文字に合わせてのびる枠は null */
function aiCapacity(e){
  if (e.type !== "text" || (e.autoH && !e.vert)) return null;
  var ins = e.frame ? frameInset(e.frame.kind, e.w, e.h) : {t: 0, r: 0, b: 0, l: 0};
  var iw = e.w - 2 * e.pad - ins.l - ins.r, ih = e.h - 2 * e.pad - ins.t - ins.b;
  if (e.vert){ var t = iw; iw = ih; ih = t; }
  var cm = e.size * 0.3528 * (1 + (e.ls || 0)), lm = e.size * 0.3528 * e.lh;
  return Math.max(0, Math.floor(iw / cm) * Math.floor(ih / lm));
}
function aiDescribe(e, full){
  var o = {id: e.id, type: e.type, x: r1(e.x), y: r1(e.y), w: r1(e.w), h: r1(e.h)};
  if (e.r) o.rotate = r1(e.r);
  if (e.g) o.group = e.g;
  if (e.lock) o.locked = true;
  if (e.type === "text"){
    o.text = full ? e.text : (e.text.length > 600 ? e.text.slice(0, 600) + "…（略）" : e.text);
    o.chars = aiChars(e.text); o.size = e.size; o.font = e.font;
    var cap = aiCapacity(e);
    if (cap != null) o.capacity = cap; else o.grows = true;
    var d = domOf(e.id);
    if (d && d.classList.contains("over")) o.overflow = true;
    if (e.vert) o.vertical = true;
    if (e.frame) o.frame = e.frame.kind;
    if (e.src) o.form = e.src;
  } else if (e.type === "illust"){
    o.illust = e.key ? (ILL[e.key] ? ILL[e.key][1] : e.key) : "AIの絵";
  } else if (e.type === "deco" || e.type === "shape"){
    o.kind = e.kind;
  }
  return o;
}
/** 空いている場所。4mm のます目で、部品と余白（8mm）がない長方形を大きい順にさがす */
function aiFreeAreas(page, max){
  var W = doc.paper.w, H = doc.paper.h, cs = 4, cols = Math.floor(W / cs), rows = Math.floor(H / cs);
  var occ = [], r, c;
  for (r = 0; r < rows; r++){ occ.push(new Array(cols).fill(false)); }
  function mark(x0, y0, x1, y1){
    var c0 = Math.max(0, Math.floor(x0 / cs)), c1 = Math.min(cols - 1, Math.ceil(x1 / cs) - 1);
    var r0 = Math.max(0, Math.floor(y0 / cs)), r1_ = Math.min(rows - 1, Math.ceil(y1 / cs) - 1);
    for (var i = r0; i <= r1_; i++) for (var j = c0; j <= c1; j++) occ[i][j] = true;
  }
  mark(0, 0, W, 8); mark(0, H - 8, W, H); mark(0, 0, 8, H); mark(W - 8, 0, W, H);
  page.els.forEach(function (e){
    // 回っている部品は、回したあとの外わくで数える
    var a = (e.r || 0) * Math.PI / 180, cw = Math.abs(e.w * Math.cos(a)) + Math.abs(e.h * Math.sin(a)), ch = Math.abs(e.w * Math.sin(a)) + Math.abs(e.h * Math.cos(a));
    var cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    mark(cx - cw / 2 - 2, cy - ch / 2 - 2, cx + cw / 2 + 2, cy + ch / 2 + 2);
  });
  var out = [];
  for (var n = 0; n < (max || 12); n++){
    var best = null, hist = new Array(cols).fill(0);
    for (r = 0; r < rows; r++){
      for (c = 0; c < cols; c++) hist[c] = occ[r][c] ? 0 : hist[c] + 1;
      var st = [];
      for (c = 0; c <= cols; c++){
        var hgt = c < cols ? hist[c] : 0, start = c;
        while (st.length && st[st.length - 1][1] >= hgt){
          var top = st.pop(), wdt = c - top[0];
          if (top[1] && (!best || top[1] * wdt > best.a)) best = {a: top[1] * wdt, c: top[0], r: r - top[1] + 1, w: wdt, h: top[1]};
          start = top[0];
        }
        st.push([start, hgt]);
      }
    }
    if (!best || best.w * cs < 16 || best.h * cs < 16) break;
    out.push({id: "A" + (n + 1), x: best.c * cs, y: best.r * cs, w: best.w * cs, h: best.h * cs});
    for (r = best.r; r < best.r + best.h; r++) for (c = best.c; c < best.c + best.w; c++) occ[r][c] = true;
  }
  return out;
}
function aiContext(page, opt){
  opt = opt || {};
  var idx = doc.pages.indexOf(page);
  var ctx = {
    paper: {w: doc.paper.w, h: doc.paper.h, name: doc.paper.name},
    date: new Date().toISOString().slice(0, 10),
    page: {id: page.id, number: idx < 0 ? doc.pages.length + 1 : idx + 1, background: page.bg, new: idx < 0},
    pages: doc.pages.map(function (p, i){ return {id: p.id, number: i + 1, parts: p.els.length}; }),
    elements: page.els.map(function (e){ return aiDescribe(e, opt.full && opt.full.indexOf(e.id) >= 0); }),
    selected: sel.slice()
  };
  if (opt.free) ctx.free_areas = aiFreeAreas(page);
  return ctx;
}

/* ---------------- 返ってきた操作を検査して当てる ---------------- */
function aiNum(v){ return typeof v === "number" && isFinite(v) ? v : null; }
function aiBox(op){
  var W = doc.paper.w, H = doc.paper.h, x = aiNum(op.x), y = aiNum(op.y), w = aiNum(op.w), h = aiNum(op.h);
  if (x == null || y == null || w == null || h == null || w < 2 || h < 2) return null;
  w = Math.min(w, W - 4); h = Math.min(h, H - 4);
  return {x: r1(clamp(x, 2, W - w - 2)), y: r1(clamp(y, 2, H - h - 2)), w: r1(w), h: r1(h)};
}
var AI_OP_NAMES = {add_text: "文字の枠を足す", add_illust: "イラストを置く", add_deco: "かざりを置く", add_shape: "図形を置く",
  set_text: "文を書きかえる", set_size: "字の大きさを変える", move: "動かす", resize: "大きさを変える", remove: "消す", group: "グループにする", set_bg: "背景を変える"};
function aiShort(s){ s = String(s || "").replace(/\s+/g, " "); return s.length > 18 ? s.slice(0, 18) + "…" : s; }
function aiOpLabel(op){
  var n = AI_OP_NAMES[op.op] || op.op;
  if (op.op === "add_text" || op.op === "set_text") return n + "「" + aiShort(op.text) + "」";
  if (op.op === "add_illust") return n + "（" + (op.key === "scan" ? "スキャンから切り抜き" : ILL[op.key] ? ILL[op.key][1] : op.key) + "）";
  if (op.op === "add_deco") return n + "（" + (DECOS[op.kind] ? DECOS[op.kind].name : op.kind) + "）";
  if (op.op === "set_size") return n + "（" + op.size + "pt）";
  return n;
}
/** サーバの平らな形（どの操作も同じ欄）を、操作ごとの名前に読みかえる */
function aiNorm(op){
  if (!op || typeof op !== "object" || "ref" in op) return op;
  var o = Object.assign({}, op);
  if (/^add_/.test(o.op)) o.ref = o.id;
  if (o.op === "add_text"){ o.frame_fill = o.fill; o.frame_stroke = o.stroke; }
  if (o.op === "add_deco"){ o.c1 = o.fill; o.c2 = o.stroke; }
  if (o.op === "set_bg"){ o.color = o.fill; }
  return o;
}
/** 操作を当てる。{done:[], skipped:[], added:[], pageId} を返す */
function aiApply(ops, opt){
  opt = opt || {};
  var res = {done: [], skipped: [], added: [], pageId: null}, refs = {}, touched = {}, fixed = [];
  function pageFor(pid){
    var p = pid && pageById(pid);
    if (!p && opt.newPageId && pid === opt.newPageId){
      p = newPage(); p.id = opt.newPageId;
      var at = doc.pages.indexOf(opt.basePage);
      doc.pages.splice(at < 0 ? doc.pages.length : at + 1, 0, p);
      res.newPage = true;
    }
    return p || opt.basePage;
  }
  function target(id){ var real = refs[id] || id; return elOf(real); }
  function skip(op, why){ res.skipped.push(aiOpLabel(op) + "：" + why); }
  (ops || []).map(aiNorm).forEach(function (op){
    if (!op || typeof op !== "object" || !AI_OP_NAMES[op.op]){ res.skipped.push("知らない操作：" + (op && op.op)); return; }
    var e, box, page;
    switch (op.op){
      case "add_text": case "add_illust": case "add_deco": case "add_shape":
        box = aiBox(op);
        if (!box){ skip(op, "位置か大きさがおかしい"); return; }
        page = pageFor(op.page);
        if (op.op === "add_text"){
          var text = String(op.text || "").slice(0, 5000);
          if (!text.trim()){ skip(op, "文がからっぽ"); return; }
          var st = AI_ROLE[op.role] || AI_ROLE.body;
          var props = Object.assign({}, box, {text: text, font: FONT_CSS[op.font] ? op.font : st.font,
            size: aiNum(op.size) ? clamp(op.size, 6, 120) : st.size, color: okColor(op.color, st.color),
            align: /^(left|center|right)$/.test(op.align) ? op.align : st.align, lh: st.lh});
          if (op.frame && SHAPES[op.frame] && op.frame !== "line"){
            props.frame = {kind: op.frame, fill: okColor(op.frame_fill, "#ffffff"), stroke: okColor(op.frame_stroke, "#f0974a"), sw: 0.8, dash: "solid", radius: 5};
            props.pad = 3;
          }
          // 本文は、AIが決めた高さのままにする（のびると下の見出しにかぶる）。入らなければあとで字を小さくする
          // わくつきの枠も同じ（ふきだし・くもは、わくの分だけ内側がせまく、のばすと大きくふくらむ）
          if (op.role === "body" || op.role === "caption" || props.frame) props.autoH = false;
          e = makeEl("text", props);
        } else if (op.op === "add_illust" && op.key === "scan" && opt.scan){
          // スキャンの読み取り：その範囲をスキャンから切り抜き、白を透明にして置く
          var aid = window.scanCrop ? scanCrop(opt.scan, box) : null;
          if (!aid){ skip(op, "切り抜いた所に絵がなかった"); return; }
          e = makeEl("photo", Object.assign({}, box, {asset: aid, fit: "contain"}));
        } else if (op.op === "add_illust"){
          if (!ILL[op.key]){ skip(op, "その絵（" + op.key + "）は一覧にない"); return; }
          var s = Math.min(box.w, box.h);
          e = makeEl("illust", {key: op.key, x: r1(box.x + (box.w - s) / 2), y: r1(box.y + (box.h - s) / 2), w: s, h: s, r: aiNum(op.rotate) ? clamp(op.rotate, -45, 45) : 0});
        } else if (op.op === "add_deco"){
          if (!DECOS[op.kind]){ skip(op, "そのかざりはない"); return; }
          e = makeEl("deco", Object.assign({}, box, {kind: op.kind, c1: okColor(op.c1, ""), c2: okColor(op.c2, ""), r: aiNum(op.rotate) ? clamp(op.rotate, -45, 45) : 0}));
        } else {
          if (!SHAPES[op.kind]){ skip(op, "その図形はない"); return; }
          e = makeEl("shape", Object.assign({}, box, {kind: op.kind, fill: okColor(op.fill, "#fdeef2"), stroke: okColor(op.stroke, "#f3a0b4")}));
        }
        e = cleanEl(e);
        if (e.type === "text" && !e.autoH) fixed.push(e.id);
        page.els.push(e);
        if (op.ref) refs[op.ref] = e.id;
        res.added.push(e.id); res.pageId = page.id;
        res.done.push(aiOpLabel(op));
        return;
      case "set_text": case "set_size": case "move": case "resize": case "remove":
        e = target(op.id);
        if (!e){ skip(op, "その部品（" + op.id + "）が見つからない"); return; }
        if (e.lock && op.op !== "set_text" && op.op !== "set_size"){ skip(op, "鍵がかかっている"); return; }
        if (op.op === "set_text"){
          if (e.type !== "text"){ skip(op, "文字の枠ではない"); return; }
          var t2 = String(op.text || "").slice(0, 5000);
          if (!t2.trim()){ skip(op, "文がからっぽ"); return; }
          e.text = t2; e.runs = [];
        } else if (op.op === "set_size"){
          if (e.type !== "text" || !aiNum(op.size)){ skip(op, "文字の枠ではないか、大きさがおかしい"); return; }
          e.size = clamp(op.size, 4, 200);
        } else if (op.op === "move"){
          box = aiBox({x: op.x, y: op.y, w: e.w, h: e.h});
          if (!box){ skip(op, "位置がおかしい"); return; }
          e.x = box.x; e.y = box.y;
        } else if (op.op === "resize"){
          box = aiBox({x: e.x, y: e.y, w: op.w, h: op.h});
          if (!box){ skip(op, "大きさがおかしい"); return; }
          e.w = box.w; e.h = box.h; e.x = box.x; e.y = box.y;
          if (e.type === "text") e.autoH = false;
        } else {
          var pg = pageOf(e.id); pg.els = pg.els.filter(function (x){ return x.id !== e.id; });
        }
        touched[e.id] = 1; res.pageId = res.pageId || (pageOf(e.id) || {}).id;
        res.done.push(aiOpLabel(op));
        return;
      case "group":
        var els = (op.ids || []).map(target).filter(Boolean);
        if (els.length < 2 || els.some(function (x){ return pageOf(x.id) !== pageOf(els[0].id); })){ skip(op, "まとめる部品がそろわない"); return; }
        var g = uid("g"); els.forEach(function (x){ x.g = g; });
        res.done.push(aiOpLabel(op) + "（" + els.length + "こ）");
        return;
      case "set_bg":
        page = pageFor(op.page);
        if (op.color && okColor(op.color)) page.bg.color = op.color;
        if (op.pattern && PATTERNS[op.pattern]) page.bg.pattern = op.pattern;
        res.done.push(aiOpLabel(op));
        return;
    }
  });
  if (res.done.length){
    if (editingId) endEdit();
    setSel([]);
    renderAll();
    fixed.forEach(function (id){
      var e = elOf(id), d = e && domOf(id);
      if (!d) return;
      while (d.classList.contains("over") && e.size > 8){ e.size = Math.round((e.size - 0.5) * 10) / 10; styleText(d, e); }
      if (d.classList.contains("over")) res.skipped.push("「" + aiShort(e.text) + "」の枠に文が入りきりません（8pt でもあふれ）。枠を広げるか、「縮める」を使ってください");
    });
    commit();
    aiLastUndo = undoStack.length;
    var show = res.added.filter(function (id){ return elOf(id); });
    if (show.length) setSel(show);
    renderPanel();
    if (res.pageId){
      var w = document.querySelector('.pagewrap[data-page="' + res.pageId + '"]');
      if (w && (res.newPage || opt.scroll)) w.scrollIntoView({behavior: "smooth", block: "start"});
    }
  }
  return res;
}

/* ---------------- 紙面の画像（講評用） ---------------- */
async function aiCapture(page){
  if (!window.html2canvas) throw new Error("画像にする部品が読みこめていません。");
  var prevZoom = zoom, prevSel = sel.slice(), vp = $("viewport"), sl = vp.scrollLeft, st = vp.scrollTop;
  setSel([]);
  document.body.classList.add("capturing");
  try {
    zoom = 1; applyZoom();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await raf2();
    var W = doc.paper.w * MM, H = doc.paper.h * MM;
    var canvas = await html2canvas(pageEl(page.id), {
      scale: Math.min(1, 1500 / W), backgroundColor: "#ffffff", useCORS: true, logging: false,
      width: W, height: H, windowWidth: W + 100, windowHeight: H + 100, scrollX: 0, scrollY: -window.scrollY,
      ignoreElements: function (n){ return n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-ui"); }
    });
    var url = canvas.toDataURL("image/jpeg", 0.85);
    canvas.width = canvas.height = 0;
    return url;
  } finally {
    document.body.classList.remove("capturing");
    zoom = prevZoom; applyZoom();
    vp.scrollLeft = sl; vp.scrollTop = st;
    setSel(prevSel);
  }
}

/* ---------------- たのむ ---------------- */
function aiSetBusy(on, label){
  aiBusy = on;
  document.querySelectorAll("#aipanel button[data-ai]").forEach(function (b){ b.disabled = on; });
  $("ai-cancel").hidden = !on;
  clearInterval(aiTimer);
  if (on){
    var t0 = Date.now();
    $("ai-status").hidden = false;
    var tick = function (){ $("ai-status").textContent = label + "… " + Math.round((Date.now() - t0) / 1000) + "秒"; };
    tick(); aiTimer = setInterval(tick, 1000);
  } else $("ai-status").hidden = true;
}
async function aiRun(task, opt){
  if (aiBusy) return;
  if (!aiConfig || !aiConfig.hasKey){ toast("AIを使うには、左上の「AI」からキーを設定してください。", 4000); $("dlg-key").hidden = false; return; }
  if (editingId) endEdit();
  opt = opt || {};
  var page = opt.page || currentPage();
  var body = {task: task, instruction: opt.instruction || "", context: opt.context || aiContext(page, opt)};
  aiShowResult(null);
  aiSetBusy(true, opt.label || "考えています");
  aiAbort = new AbortController();
  try {
    if (opt.image) body.image = await aiCapture(page);
    var r = await fetch("/api/ai", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body), signal: aiAbort.signal});
    var j = await r.json();
    if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
    if (opt.propose){
      aiProposal = {ops: j.ops, basePage: page};
      aiShowResult({message: j.message, proposal: j.ops.map(aiOpLabel), cost: j.cost});
    } else {
      var res = aiApply(j.ops, {basePage: opt.basePage || page, newPageId: opt.newPageId, scroll: opt.scroll});
      aiShowResult({message: j.message, done: res.done, skipped: res.skipped, cost: j.cost});
      if (opt.after) opt.after(res);
    }
  } catch (e){
    if (e.name === "AbortError") aiShowResult({message: "とりやめました。"});
    else aiShowResult({error: e.message});
  } finally {
    aiSetBusy(false); aiAbort = null;
    refreshUsage();   // 失敗しても料金がかかっていることがあるので、合計は毎回聞きなおす
  }
}
function aiShowResult(o){
  var box = $("ai-out");
  if (!o){ box.hidden = true; box.innerHTML = ""; return; }
  var h = "";
  if (o.error) h += '<p class="err">' + esc(o.error) + "</p>";
  if (o.message) h += '<p class="msg">' + esc(o.message).replace(/\n/g, "<br>") + "</p>";
  if (o.done && o.done.length) h += '<details open><summary>当てたこと（' + o.done.length + "）</summary><ul>" + o.done.map(function (s){ return "<li>" + esc(s) + "</li>"; }).join("") + "</ul></details>";
  if (o.skipped && o.skipped.length) h += '<details open><summary class="warn">当てなかったこと（' + o.skipped.length + "）</summary><ul>" + o.skipped.map(function (s){ return "<li>" + esc(s) + "</li>"; }).join("") + "</ul></details>";
  if (o.proposal && o.proposal.length) h += '<details open><summary>提案（' + o.proposal.length + "）</summary><ul>" + o.proposal.map(function (s){ return "<li>" + esc(s) + "</li>"; }).join("") + '</ul></details><div class="row"><button class="btn primary sm" type="button" data-aiact="apply">提案を当てる</button></div>';
  if (o.done && o.done.length) h += '<div class="row"><button class="btn sm" type="button" data-aiact="undo">AIの変更をとりけす</button></div>';
  h += costLine(o.cost);
  box.innerHTML = h; box.hidden = false;
}

/* ---------------- 画面 ---------------- */
function aiRenderSel(){
  if ($("aipanel").hidden) return;
  var els = selEls(), t = els.length === 1 && els[0].type === "text" ? els[0] : null;
  $("ai-text").hidden = !t;
  $("ai-notext").hidden = !!t;
  if (t){
    var cap = aiCapacity(t), n = aiChars(t.text);
    $("ai-textinfo").textContent = "いま " + n + " 字" + (cap != null ? "／この枠に入るのは約 " + cap + " 字" : "（高さは文字に合わせてのびます）") +
      (domOf(t.id) && domOf(t.id).classList.contains("over") ? "（あふれています）" : "");
    var lim = t.src && window.formLimit ? formLimit(t.src) : null;
    var goal = cap != null ? Math.max(20, Math.floor(cap * 0.92)) : Math.max(20, Math.floor(n * 0.7));
    if (lim) goal = Math.min(goal, lim);
    if (!$("ai-fitn").dataset.for || $("ai-fitn").dataset.for !== t.id){ $("ai-fitn").value = goal; $("ai-fitn").dataset.for = t.id; }
  }
}
function initAi2(){
  $("btn-ai").addEventListener("click", function (){
    $("aipanel").hidden = !$("aipanel").hidden;
    document.body.classList.toggle("ai-open", !$("aipanel").hidden);
    aiRenderSel();
  });
  $("usage-chip").addEventListener("click", function (){
    $("aipanel").hidden = false; document.body.classList.add("ai-open"); aiRenderSel();
    var d = $("ai-usage").querySelector("details"); if (d) d.open = true;
  });
  $("aipanel").addEventListener("change", function (e){
    if (e.target.id === "yen-rate"){
      var v = parseFloat(e.target.value);
      if (v > 0){ try { localStorage.setItem("otayori-free-yen", String(v)); } catch (err){} showUsage(); var d = $("ai-usage").querySelector("details"); if (d) d.open = true; }
    }
  });
  $("ai-close").addEventListener("click", function (){ $("aipanel").hidden = true; document.body.classList.remove("ai-open"); });
  $("ai-cancel").addEventListener("click", function (){ if (aiAbort) aiAbort.abort(); });
  $("aipanel").addEventListener("click", function (e){
    var b = e.target.closest("button"); if (!b) return;
    var act = b.getAttribute("data-ai"), sub = b.getAttribute("data-aiact");
    if (b.id === "usage-reset"){
      if (b.dataset.armed !== "1"){ b.dataset.armed = "1"; b.textContent = "本当にゼロにする？"; return; }
      api("/api/usage", {reset: true}).then(showUsage); toast("料金の記録をゼロにしました。");
      return;
    }
    if (sub === "undo"){
      // AIのあとに手で直していたら、そこまではもどさない
      if (undoStack.length === aiLastUndo){ undo(); toast("AIの変更をとりけしました。"); aiShowResult(null); }
      else toast("AIのあとに手で直したので、上の「もどす」で順にもどしてください。", 4000);
      return;
    }
    if (sub === "apply" && aiProposal){
      var res = aiApply(aiProposal.ops, {basePage: aiProposal.basePage});
      aiProposal = null;
      aiShowResult({message: "提案を当てました。", done: res.done, skipped: res.skipped});
      return;
    }
    if (!act) return;
    var t = selEls().filter(function (x){ return x.type === "text"; })[0];
    if (act === "fit"){
      if (!t) return;
      var n = parseInt($("ai-fitn").value, 10);
      if (!(n >= 10)){ toast("何字にするかを数字で入れてください。"); return; }
      aiRun("fit", {instruction: "id「" + t.id + "」の文字の枠の文を、" + n + " 字以内（いま " + aiChars(t.text) + " 字、空白と改行は数えない）に縮めてください。",
        full: [t.id], label: "縮めています"});
    } else if (act === "soften"){
      if (!t) return;
      aiRun("ask", {instruction: "id「" + t.id + "」の文字の枠の文を、内容と長さはそのままに、保護者がやさしく読める言い方に書きかえてください（set_text）。ほかの部品は変えないでください。",
        full: [t.id], label: "言いかえています"});
    } else if (act === "write"){
      if (!t) return;
      var theme = $("ai-theme").value.trim();
      if (!theme){ toast("何についての文か、テーマを書いてください。"); $("ai-theme").focus(); return; }
      aiRun("write", {instruction: "えらばれた枠の id は「" + t.id + "」です。テーマ：" + theme, full: [t.id], label: "書いています"});
    } else if (act === "illust"){
      var page = currentPage();
      if (!aiFreeAreas(page).length){ toast("紙の上に、イラストを置ける空きが見つかりませんでした。"); return; }
      aiRun("illust", {instruction: $("ai-illust-hint").value.trim(), free: true, label: "絵を選んでいます"});
    } else if (act === "review"){
      aiRun("review", {image: true, propose: true, label: "紙面を見ています"});
    } else if (act === "draft"){
      var brief = $("ai-brief").value.trim();
      if (!brief){ toast("どんなおたよりにしたいか、一言でも書いてください。"); $("ai-brief").focus(); return; }
      var base = currentPage(), np = newPage();
      var ctx = aiContext(np);
      ctx.page.number = doc.pages.indexOf(base) + 2;
      ctx.free_areas = [{id: "A1", x: 8, y: 8, w: doc.paper.w - 16, h: doc.paper.h - 16}];
      aiRun("draft", {instruction: brief, context: ctx, basePage: base, newPageId: np.id, label: "下書きを作っています"});
    } else if (act === "ask"){
      var ins = $("ai-ask").value.trim();
      if (!ins){ toast("何をしてほしいか書いてください。"); $("ai-ask").focus(); return; }
      aiRun("ask", {instruction: ins, free: true, full: sel.slice(), label: "考えています"});
    }
  });
  $("ai-fitn").addEventListener("keydown", function (e){ if (e.key === "Enter") e.preventDefault(); });
}
