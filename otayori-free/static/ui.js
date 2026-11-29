/* おたより自由帳 — 左の「足す」、右の「設定」、上の操作、保存・印刷・PDF、AIのキー */

/* ---------------- 左：足す ---------------- */
var TEXT_PRESETS = [
  {label: "大きな題字", sample: "えんだより", props: {text: "えんだより", font: "pop", size: 54, color: "#e8615f", w: 200, align: "center", lh: 1.3}},
  {label: "見出し", sample: "今月の行事", props: {text: "今月の行事", font: "mochiy", size: 24, color: "#44689e", w: 120, lh: 1.4}},
  {label: "本文", sample: "ここに文章を書きます", props: {text: "ここに文章を書きます。", font: "maru", size: 12, w: 110, lh: 1.7}},
  {label: "小さな文字", sample: "おしらせ・注意書き", props: {text: "小さな文字", font: "maru", size: 9, w: 80, lh: 1.6}},
  {label: "てがきのひとこと", sample: "たのしかったね！", props: {text: "たのしかったね！", font: "tegaki", size: 18, color: "#f0974a", w: 80, lh: 1.5}},
  {label: "ふきだしの文字", sample: "おはよう！", props: {text: "おはよう！", font: "maru", size: 16, w: 70, h: 40, autoH: false, align: "center", valign: "middle",
    frame: {kind: "balloon2", fill: "#ffffff", stroke: "#f0974a", sw: 0.8, dash: "solid", radius: 6}}},
  {label: "枠つきの文字", sample: "おねがい", props: {text: "おねがい\nもちものに名前を書いてください。", font: "maru", size: 12, w: 100, pad: 5,
    frame: {kind: "round", fill: "#fdf3df", stroke: "#f5c646", sw: 0.8, dash: "dash", radius: 5}}},
  {label: "くもの枠の文字", sample: "まめちしき", props: {text: "まめちしき", font: "kiwi", size: 14, w: 90, h: 55, autoH: false, align: "center", valign: "middle",
    frame: {kind: "cloud", fill: "#eaf3f9", stroke: "#5b9bd5", sw: 0.7, dash: "solid", radius: 6}}},
  {label: "たて書き", sample: "たて書き", vert: true, props: {text: "たて書きの文章", font: "kyo", size: 14, w: 30, h: 90, vert: true, autoH: false}}
];
function buildAddPanel(){
  $("tab-text").innerHTML = '<p class="hint">押すと紙のまんなかに入ります。ダブルクリックで文字を打てます。</p>' +
    TEXT_PRESETS.map(function (p, i){
      var pr = p.props;
      return '<button type="button" class="preset" data-preset="' + i + '" draggable="true">' +
        '<span class="pv" style="font-family:' + esc(fontCss(pr.font)) + ";color:" + (pr.color || "#3d4652") + ";font-size:" + Math.min(26, Math.max(12, pr.size * 0.55)) + "px" + (p.vert ? ";writing-mode:vertical-rl;height:5em" : "") + '">' + esc(p.sample) + "</span>" +
        '<small>' + p.label + "</small></button>";
    }).join("");
  // 図形
  $("shape-grid").innerHTML = SHAPE_KEYS.map(function (k){
    var w = k === "line" ? 40 : 36, h = k === "line" ? 10 : 28;
    return '<button type="button" class="tile" data-shape="' + k + '" draggable="true" title="' + SHAPES[k].name + '">' +
      shapeSvg(k, w, h, {fill: "#fdeef2", stroke: "#e8615f", sw: 1.2, radius: 5}) + "<small>" + SHAPES[k].name + "</small></button>";
  }).join("");
  // かざり
  $("deco-grid").innerHTML = DECO_KEYS.map(function (k){
    var d = DECOS[k], s = d.size, k2 = Math.min(70 / s[0], 34 / s[1]);
    return '<button type="button" class="tile" data-deco="' + k + '" draggable="true" title="' + d.name + '">' +
      '<span class="dv" style="width:' + (s[0] * k2) + "px;height:" + (s[1] * k2) + 'px">' + decoSvg(k, s[0], s[1], "", "", "pv" + k) + "</span><small>" + d.name + "</small></button>";
  }).join("");
  buildIllCats();
  renderIllGrid();
}
function presetEl(i){
  var p = TEXT_PRESETS[i];
  return makeEl("text", clone(p.props));
}
function shapeEl(k){
  var w = 60, h = 40;
  if (k === "line"){ w = 80; h = 4; }
  if (/^(star|heart|flower|burst|ellipse)$/.test(k)){ w = 40; h = 40; }
  return makeEl("shape", {kind: k, w: w, h: h, stroke: k === "line" ? "#f0974a" : "#f3a0b4", sw: k === "line" ? 1 : 0.8,
    fill: k === "line" ? "none" : "#fdeef2", dash: k === "line" ? "dash" : "solid"});
}
function decoEl(k){ var d = DECOS[k]; return makeEl("deco", {kind: k, w: d.size[0], h: d.size[1]}); }
function illEl(key, svg){ return makeEl("illust", {key: key || "", svg: svg || "", w: 30, h: 30}); }

/* イラストの一覧 */
var illCat = null;
var drawn = [];   // AIが描いた絵（ブラウザに保存）
function illCats(){
  var cats = [];
  ILL_KEYS.forEach(function (k){ var c = ILL[k][0]; if (cats.indexOf(c) < 0) cats.push(c); });
  return cats;
}
function buildIllCats(){
  var cats = illCats();
  if (!illCat) illCat = cats[0];
  $("ill-cats").innerHTML = cats.map(function (c){ return '<button type="button" data-cat="' + esc(c) + '" aria-pressed="' + (c === illCat) + '">' + esc(c) + "</button>"; }).join("") +
    '<button type="button" data-cat="__drawn" aria-pressed="' + (illCat === "__drawn") + '">AIの絵</button>';
}
function renderIllGrid(){
  var q = $("ill-q").value.trim(), keys;
  if (illCat === "__drawn" && !q){
    $("ill-grid").innerHTML = drawn.length ? drawn.map(function (s, i){
      return '<button type="button" class="tile ill" data-drawn="' + i + '" draggable="true">' + s.replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ') + "</button>";
    }).join("") : '<p class="hint">「AIに描いてもらう」で描いた絵が、ここにたまります。</p>';
    return;
  }
  if (q) keys = ILL_KEYS.filter(function (k){ return ILL[k][1].indexOf(q) >= 0 || ILL[k][0].indexOf(q) >= 0 || k.indexOf(q) >= 0; }).slice(0, 150);
  else keys = ILL_KEYS.filter(function (k){ return ILL[k][0] === illCat; });
  $("ill-grid").innerHTML = keys.length ? keys.map(function (k){
    return '<button type="button" class="tile ill" data-ill="' + k + '" draggable="true" title="' + esc(ILL[k][1]) + '"><svg viewBox="0 0 48 48">' + ILL[k][2] + "</svg></button>";
  }).join("") : '<p class="hint">見つかりませんでした。ほかの言葉でさがすか、AIに描いてもらってください。</p>';
}
function initAddPanel(){
  buildAddPanel();
  $("addtabs").addEventListener("click", function (e){
    var b = e.target.closest("button[data-tab]"); if (!b) return;
    showTab(b.getAttribute("data-tab"));
  });
  $("ill-cats").addEventListener("click", function (e){
    var b = e.target.closest("button[data-cat]"); if (!b) return;
    illCat = b.getAttribute("data-cat"); $("ill-q").value = "";
    buildIllCats(); renderIllGrid();
  });
  $("ill-q").addEventListener("input", renderIllGrid);
  var side = $("addpanel");
  function elFromTile(b){
    if (b.hasAttribute("data-preset")) return presetEl(+b.getAttribute("data-preset"));
    if (b.hasAttribute("data-shape")) return shapeEl(b.getAttribute("data-shape"));
    if (b.hasAttribute("data-deco")) return decoEl(b.getAttribute("data-deco"));
    if (b.hasAttribute("data-ill")) return illEl(b.getAttribute("data-ill"));
    if (b.hasAttribute("data-drawn")) return illEl("", drawn[+b.getAttribute("data-drawn")]);
    if (b.hasAttribute("data-svg")) return illEl("", b.querySelector("svg").outerHTML);
    return null;
  }
  side.addEventListener("click", function (e){
    var b = e.target.closest("button"); if (!b) return;
    // 入れかえ：えらんでいるイラストがあれば、新しく足さずに絵だけかえる
    if (replaceMode && (b.hasAttribute("data-ill") || b.hasAttribute("data-drawn") || b.hasAttribute("data-svg"))){
      var n = elFromTile(b);
      selEls().filter(function (x){ return x.type === "illust"; }).forEach(function (x){ x.key = n.key; x.svg = n.svg; paintEl(domOf(x.id), x, true); });
      commit(); setReplaceMode(false); return;
    }
    var el = elFromTile(b); if (!el) return;
    if (editingId) endEdit();
    addEl(el);
    if (el.type === "text") startEdit(el.id, true);
  });
  side.addEventListener("dragstart", function (e){
    var b = e.target.closest && e.target.closest("button[draggable]"); if (!b) return;
    var el = elFromTile(b); if (!el) return;
    var o = {type: el.type, props: el}; delete o.props.id;
    e.dataTransfer.setData("text/x-otayori", JSON.stringify(o));
    e.dataTransfer.effectAllowed = "copy";
  });
  $("photo-pick").addEventListener("click", function (){ $("file-photo").click(); });
  $("file-photo").addEventListener("change", function (){
    var fs = Array.prototype.slice.call(this.files || []);
    var page = currentPage(), c = visibleCenter(page);
    fs.forEach(function (f, i){ addPhotoFile(f, {page: page, at: {x: c.x + i * 10, y: c.y + i * 10}}); });
    this.value = "";
  });
  $("draw-go").addEventListener("click", drawIllust);
  $("draw-what").addEventListener("keydown", function (e){ if (e.key === "Enter" && !e.isComposing){ e.preventDefault(); drawIllust(); } });
  idbGet("drawn").then(function (v){ if (Array.isArray(v)) drawn = v.map(cleanSvg).filter(Boolean); }).catch(function (){});
}
function showTab(t){
  document.querySelectorAll("#addtabs button").forEach(function (x){ x.setAttribute("aria-pressed", x.getAttribute("data-tab") === t); });
  document.querySelectorAll(".tabbody").forEach(function (x){ x.hidden = x.id !== "tab-" + t; });
}
var replaceMode = false;
function setReplaceMode(on){
  replaceMode = on;
  document.body.classList.toggle("replacing", on);
  if (on){ showTab("illust"); toast("左の一覧から、入れかえる絵を押してください。", 4000); }
}

/* ---------------- 右：設定 ---------------- */
function swatches(k, t, value, list, opt){
  opt = opt || {};
  var h = '<div class="sws">';
  if (opt.none) h += '<button type="button" class="sw none" data-k="' + k + '" data-t="' + t + '" data-v="none" title="なし" aria-pressed="' + (value === "none" || !value) + '"></button>';
  list.forEach(function (c){
    h += '<button type="button" class="sw" data-k="' + k + '" data-t="' + t + '" data-v="' + c[0] + '" title="' + c[1] + '" style="background:' + c[0] + '" aria-pressed="' + (String(value).toLowerCase() === c[0]) + '"></button>';
  });
  var cv = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  h += '<label class="sw pick" title="ほかの色"><input type="color" data-k="' + k + '" data-t="' + t + '" value="' + cv + '"></label></div>';
  return h;
}
var ALL_COLORS = BASE_COLORS.concat(TINT_COLORS);
function seg(k, t, value, opts){
  return '<div class="seg">' + opts.map(function (o){
    return '<button type="button" data-k="' + k + '" data-t="' + t + '" data-v="' + o[0] + '" aria-pressed="' + (String(value) === String(o[0])) + '"' + (o[2] ? ' title="' + o[2] + '"' : "") + ">" + o[1] + "</button>";
  }).join("") + "</div>";
}
function numIn(k, t, value, o){
  o = o || {};
  return '<label class="num"><span>' + o.label + '</span><input type="number" data-k="' + k + '" data-t="' + t + '" value="' + (value == null ? "" : r1(value)) + '" step="' + (o.step || 1) + '"' +
    (o.min != null ? ' min="' + o.min + '"' : "") + (o.max != null ? ' max="' + o.max + '"' : "") + ">" + (o.unit ? "<i>" + o.unit + "</i>" : "") + "</label>";
}
function sec(title, body, cls){ return '<section class="psec ' + (cls || "") + '"><h3>' + title + "</h3>" + body + "</section>"; }

function renderPanel(){
  if (window.aiRenderSel) aiRenderSel();
  var p = $("props"), els = selEls();
  if (!els.length){ p.innerHTML = pagePanel(); return; }
  var e = els[0], types = {};
  els.forEach(function (x){ types[x.type] = 1; });
  var NAMES = {text: "文字の枠", illust: "イラスト", photo: "写真", shape: "図形", deco: "かざり"};
  var h = '<div class="ptitle">' + (els.length > 1 ? els.length + " こ えらんでいます" : NAMES[e.type]) +
    (e.g ? '<span class="tag">グループ</span>' : "") + (e.lock ? '<span class="tag">鍵</span>' : "") + "</div>";
  if (types.text) h += textPanel(els.filter(function (x){ return x.type === "text"; })[0]);
  if (types.shape) h += shapePanel(els.filter(function (x){ return x.type === "shape"; })[0]);
  if (types.illust) h += sec("イラスト", '<div class="row"><button class="btn sm" type="button" data-act="replace-ill">絵を入れかえる</button>' +
    '<button class="btn sm" type="button" data-k="flip" data-t="illust" data-v="' + !els.filter(function (x){ return x.type === "illust"; })[0].flip + '">左右はんてん</button></div>');
  if (types.photo) h += photoPanel(els.filter(function (x){ return x.type === "photo"; })[0]);
  if (types.deco) h += decoPanel(els.filter(function (x){ return x.type === "deco"; })[0]);
  h += sec("位置と大きさ（mm）",
    '<div class="nums">' + numIn("x", "all", e.x, {label: "よこ"}) + numIn("y", "all", e.y, {label: "たて"}) +
    numIn("w", "all", e.w, {label: "はば", min: 1}) + numIn("h", "all", e.h, {label: "高さ", min: 1}) +
    numIn("r", "all", e.r, {label: "回転", unit: "°"}) + "</div>" +
    '<label class="range"><span>こさ</span><input type="range" min="0.1" max="1" step="0.05" data-k="op" data-t="all" value="' + e.op + '"></label>');
  h += sec("ならべる",
    '<div class="row icons">' +
    '<button type="button" data-act="front" title="いちばん前へ（Ctrl+Shift+]）">最前面</button><button type="button" data-act="up" title="ひとつ前へ（Ctrl+]）">前へ</button>' +
    '<button type="button" data-act="down" title="ひとつ後ろへ（Ctrl+[）">後ろへ</button><button type="button" data-act="back" title="いちばん後ろへ（Ctrl+Shift+[）">最背面</button></div>' +
    '<div class="row icons">' +
    '<button type="button" data-act="al-left" title="左にそろえる">⇤</button><button type="button" data-act="al-center" title="よこのまんなか">⇹</button><button type="button" data-act="al-right" title="右にそろえる">⇥</button>' +
    '<button type="button" data-act="al-top" title="上にそろえる">⤒</button><button type="button" data-act="al-middle" title="たてのまんなか">≑</button><button type="button" data-act="al-bottom" title="下にそろえる">⤓</button></div>' +
    '<div class="row icons"><button type="button" data-act="dist-h" title="よこに等間隔（3つ以上）">よこ等間隔</button><button type="button" data-act="dist-v" title="たてに等間隔（3つ以上）">たて等間隔</button></div>' +
    '<p class="hint">' + (els.length === 1 ? "1つだけのときは、紙に対してそろえます。" : "えらんだものどうしでそろえます。") + "</p>");
  h += sec("そのほか",
    '<div class="row icons">' +
    (els.length > 1 ? '<button type="button" data-act="group" title="Ctrl+G">グループにする</button>' : "") +
    (els.some(function (x){ return x.g; }) ? '<button type="button" data-act="ungroup" title="Ctrl+Shift+G">グループをとく</button>' : "") +
    '<button type="button" data-act="lock">' + (els.every(function (x){ return x.lock; }) ? "鍵をはずす" : "鍵をかける") + "</button>" +
    '<button type="button" data-act="dup" title="Ctrl+D">複製</button>' +
    '<button type="button" data-act="del" class="danger" title="Delete">消す</button></div>' +
    '<p class="hint">鍵をかけると動かなくなり、クリックでもえらばれません（背景に便利）。ダブルクリックでえらべます。</p>');
  p.innerHTML = h;
}
function textPanel(e){
  var fr = e.frame;
  var fontOpts = FONT_LIST.map(function (f){ return '<option value="' + f[0] + '"' + (f[0] === e.font ? " selected" : "") + ' style="font-family:' + esc(f[2]) + '">' + f[1] + "</option>"; }).join("");
  var h = sec("文字",
    (editingId ? '<p class="hint">文の一部をえらぶと、その所だけ書式を変えるバーが出ます。</p>' : '<p class="hint">ダブルクリック（または Enter）で文字を打てます。ここでの設定は枠ぜんぶに効きます。</p>') +
    '<label class="fld"><span>字の形</span><select data-k="font" data-t="text" class="fontsel" style="font-family:' + esc(fontCss(e.font)) + '">' + fontOpts + "</select></label>" +
    '<div class="row sizes"><span class="lbl">大きさ</span><button type="button" class="btn sm" data-act="size-down">A−</button>' +
    '<input type="number" data-k="size" data-t="text" value="' + e.size + '" min="4" max="400" step="1" class="sizein"><i>pt</i>' +
    '<button type="button" class="btn sm" data-act="size-up">A＋</button></div>' +
    '<div class="row quick">' + [9, 11, 14, 18, 24, 32, 44, 60, 80].map(function (s){ return '<button type="button" data-k="size" data-t="text" data-v="' + s + '" aria-pressed="' + (e.size === s) + '">' + s + "</button>"; }).join("") + "</div>" +
    '<div class="lbl">色</div>' + swatches("color", "text", e.color, BASE_COLORS) +
    '<div class="row">' + seg("bold", "text", e.bold, [[true, "<b>太字</b>"], [false, "ふつう"]]) + seg("vert", "text", e.vert, [[false, "よこ書き"], [true, "たて書き"]]) + "</div>" +
    '<div class="row">' + seg("align", "text", e.align, [["left", "左"], ["center", "中"], ["right", "右"], ["justify", "両端"]]) +
    seg("valign", "text", e.valign, [["top", "上", "上につめる"], ["middle", "中", "たてのまんなか"], ["bottom", "下", "下につめる"]]) + "</div>" +
    '<div class="nums">' + numIn("lh", "text", e.lh, {label: "行間", step: 0.1, min: 0.8, max: 4, unit: "倍"}) +
    numIn("ls", "text", e.ls, {label: "字間", step: 0.02, min: -0.3, max: 2, unit: "字"}) +
    numIn("pad", "text", e.pad, {label: "内の余白", step: 0.5, min: 0, unit: "mm"}) + "</div>" +
    '<label class="chk"><input type="checkbox" data-k="autoH" data-t="text"' + (e.autoH ? " checked" : "") + (e.vert ? " disabled" : "") + '> 高さを文字に合わせる</label>');
  var kinds = [["", "なし"]].concat(SHAPE_KEYS.filter(function (k){ return k !== "line"; }).map(function (k){ return [k, SHAPES[k].name]; }));
  var fh = '<div class="grid frames">' + kinds.map(function (k){
    return '<button type="button" class="tile sm" data-k="frame.kind" data-t="text" data-v="' + k[0] + '" title="' + k[1] + '" aria-pressed="' + ((fr ? fr.kind : "") === k[0]) + '">' +
      (k[0] ? shapeSvg(k[0], 30, 22, {fill: "#fdf3df", stroke: "#f0974a", sw: 1.1, radius: 4}) : '<span class="nf">なし</span>') + "</button>";
  }).join("") + "</div>";
  if (fr){
    fh += '<div class="lbl">ぬり</div>' + swatches("frame.fill", "text", fr.fill, TINT_COLORS.concat(BASE_COLORS.slice(3, 12)), {none: true}) +
      '<div class="lbl">線</div>' + swatches("frame.stroke", "text", fr.stroke, BASE_COLORS, {none: true}) +
      '<div class="row">' + seg("frame.dash", "text", fr.dash, [["solid", "実線"], ["dash", "破線"], ["dot", "点線"]]) + "</div>" +
      '<div class="nums">' + numIn("frame.sw", "text", fr.sw, {label: "線の太さ", step: 0.1, min: 0, unit: "mm"}) +
      (fr.kind === "round" ? numIn("frame.radius", "text", fr.radius, {label: "かどの丸み", step: 0.5, min: 0, unit: "mm"}) : "") + "</div>";
  }
  return h + sec("文字のわく", fh) + sec("フォームとつなぐ", formPanelHtml(e));
}
function shapePanel(e){
  var g = '<div class="grid frames">' + SHAPE_KEYS.map(function (k){
    return '<button type="button" class="tile sm" data-k="kind" data-t="shape" data-v="' + k + '" title="' + SHAPES[k].name + '" aria-pressed="' + (e.kind === k) + '">' +
      shapeSvg(k, 30, k === "line" ? 10 : 22, {fill: "#fdeef2", stroke: "#e8615f", sw: 1.1, radius: 4}) + "</button>";
  }).join("") + "</div>";
  return sec("図形", g +
    (e.kind !== "line" ? '<div class="lbl">ぬり</div>' + swatches("fill", "shape", e.fill, ALL_COLORS, {none: true}) : "") +
    '<div class="lbl">線</div>' + swatches("stroke", "shape", e.stroke, BASE_COLORS, {none: e.kind !== "line"}) +
    '<div class="row">' + seg("dash", "shape", e.dash, [["solid", "実線"], ["dash", "破線"], ["dot", "点線"]]) + "</div>" +
    '<div class="nums">' + numIn("sw", "shape", e.sw, {label: "線の太さ", step: 0.1, min: 0, unit: "mm"}) +
    (e.kind === "round" ? numIn("radius", "shape", e.radius, {label: "かどの丸み", step: 0.5, min: 0, unit: "mm"}) : "") + "</div>");
}
function photoPanel(e){
  return sec("写真",
    '<div class="row">' + seg("fit", "photo", e.fit, [["cover", "枠いっぱい"], ["contain", "ぜんぶ見せる"]]) + "</div>" +
    '<label class="range"><span>よこの位置</span><input type="range" min="0" max="100" step="1" data-k="px" data-t="photo" value="' + e.px + '"></label>' +
    '<label class="range"><span>たての位置</span><input type="range" min="0" max="100" step="1" data-k="py" data-t="photo" value="' + e.py + '"></label>' +
    '<div class="nums">' + numIn("radius", "photo", e.radius, {label: "かどの丸み", step: 1, min: 0, unit: "mm"}) +
    numIn("bw", "photo", e.bw, {label: "ふちの太さ", step: 0.5, min: 0, unit: "mm"}) + "</div>" +
    '<div class="lbl">ふちの色</div>' + swatches("bc", "photo", e.bc, ALL_COLORS) +
    '<div class="row"><button class="btn sm" type="button" data-act="replace-photo">写真を入れかえる</button></div>');
}
function decoPanel(e){
  var d = DECOS[e.kind];
  var opts = DECO_KEYS.map(function (k){ return '<option value="' + k + '"' + (k === e.kind ? " selected" : "") + ">" + DECOS[k].name + "</option>"; }).join("");
  return sec("かざり",
    '<label class="fld"><span>しゅるい</span><select data-k="kind" data-t="deco">' + opts + "</select></label>" +
    '<div class="lbl">色 1</div>' + swatches("c1", "deco", e.c1 || d.c1, ALL_COLORS) +
    '<div class="lbl">色 2</div>' + swatches("c2", "deco", e.c2 || d.c2, ALL_COLORS));
}
function pagePanel(){
  var p = currentPage(), idx = doc.pages.indexOf(p) + 1;
  var paperOpts = PAPERS.map(function (s){ return '<option value="' + s[0] + '"' + (doc.paper.name === s[0] ? " selected" : "") + ">" + s[0] + "（" + s[1] + "×" + s[2] + "）</option>"; }).join("") +
    '<option value="custom"' + (PAPERS.some(function (s){ return s[0] === doc.paper.name; }) ? "" : " selected") + ">じぶんで決める</option>";
  var pats = Object.keys(PATTERNS).map(function (k){ return '<button type="button" data-bg="pattern" data-v="' + k + '" aria-pressed="' + (p.bg.pattern === k) + '">' + PATTERNS[k] + "</button>"; }).join("");
  var locked = [];
  doc.pages.forEach(function (pg){ pg.els.forEach(function (e){ if (e.lock) locked.push(e); }); });
  return '<div class="ptitle">紙とページ</div>' +
    sec("紙の大きさ（ぜんぶのページ）",
      '<select id="paper-sel">' + paperOpts + "</select>" +
      '<div class="nums"><label class="num"><span>はば</span><input type="number" id="paper-w" value="' + doc.paper.w + '" min="50" max="1500"><i>mm</i></label>' +
      '<label class="num"><span>高さ</span><input type="number" id="paper-h" value="' + doc.paper.h + '" min="50" max="1500"><i>mm</i></label></div>' +
      '<div class="row"><button class="btn sm" type="button" id="paper-rot">たて・よこを入れかえ</button></div>') +
    sec(idx + " ページ目の背景",
      '<div class="lbl">紙の色</div>' + bgSwatches("color", p.bg.color, [["#ffffff", "しろ"], ["#fffdf8", "きなり"]].concat(TINT_COLORS)) +
      '<div class="lbl">もよう</div><div class="seg wrap">' + pats + "</div>" +
      (p.bg.pattern !== "none" ? '<div class="lbl">もようの色</div>' + bgSwatches("pc", p.bg.pc, TINT_COLORS.concat([["#f6dfe5", "ピンク"], ["#f9e6c8", "たまご"], ["#d9ecd0", "わかば"], ["#d6e6f5", "そら"]])) : "") +
      '<div class="row"><button class="btn sm" type="button" id="bg-all">この背景をぜんぶのページに</button></div>') +
    sec("表示",
      '<label class="chk"><input type="checkbox" id="show-margin"' + (document.body.classList.contains("show-margin") ? " checked" : "") + "> 余白の目安（10mm）を見せる</label>") +
    (locked.length ? sec("鍵をかけた部品", '<div class="row icons"><button type="button" id="unlock-all">ぜんぶ鍵をはずす（' + locked.length + "こ）</button></div>") : "") +
    sec("つかいかた",
      '<ul class="tips"><li>左から押すか、紙へドラッグして足します</li><li>何もない所からドラッグすると、まとめてえらべます（Shift+クリックで足す）</li>' +
      '<li>文字はダブルクリックで打てます。一部をえらぶと書式のバーが出ます</li><li>矢印キーで1mm、Shift+矢印で10mm 動きます</li>' +
      '<li>Ctrl+C / V でコピー、Ctrl+D で複製、Ctrl+G でグループ</li><li>Ctrl+ホイールで拡大・縮小</li><li>写真は紙へ落とすか、Ctrl+V ではりつけ</li></ul>');
}
function bgSwatches(k, value, list){
  var h = '<div class="sws">';
  list.forEach(function (c){ h += '<button type="button" class="sw" data-bg="' + k + '" data-v="' + c[0] + '" title="' + c[1] + '" style="background:' + c[0] + '" aria-pressed="' + (String(value).toLowerCase() === c[0]) + '"></button>'; });
  return h + '<label class="sw pick" title="ほかの色"><input type="color" data-bg="' + k + '" value="' + (/^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff") + '"></label></div>';
}

/* 設定の値を部品へ当てる */
function parseVal(v, k){
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^(x|y|w|h|r|op|size|lh|ls|pad|sw|radius|bw|px|py|frame\.sw|frame\.radius)$/.test(k)){ var n = parseFloat(v); return isFinite(n) ? n : null; }
  return v;
}
function setProp(t, k, v){
  var els = selEls().filter(function (e){ return t === "all" || e.type === t; });
  if (v === null) return;
  els.forEach(function (e){
    if (k.indexOf("frame.") === 0){
      var sub = k.slice(6);
      if (sub === "kind"){
        if (!v) e.frame = null;
        else if (!e.frame) e.frame = {kind: v, fill: "#ffffff", stroke: "#f0974a", sw: 0.8, dash: "solid", radius: 6};
        else e.frame.kind = v;
      } else if (e.frame) e.frame[sub] = v;
    } else if (k === "w" || k === "h"){
      e[k] = Math.max(1, v);
      if (k === "h" && e.type === "text") e.autoH = false;
    } else if (k === "kind" && e.type === "deco"){
      e.kind = v; e.c1 = ""; e.c2 = "";
    } else e[k] = v;
    var d = domOf(e.id);
    if (e.type === "text"){ styleText(d, e); fitHeight(d, e); }
    else paintEl(d, e, true);
    if (d.classList.contains("selected") === false && sel.indexOf(e.id) >= 0) d.classList.add("selected");
  });
  if (mv) mv.updateRect();
}
function initPanel(){
  var p = $("props");
  p.addEventListener("input", function (e){
    var t = e.target;
    if (t.hasAttribute("data-k")){
      var v = t.type === "checkbox" ? t.checked : parseVal(t.value, t.getAttribute("data-k"));
      setProp(t.getAttribute("data-t"), t.getAttribute("data-k"), v);
      if (t.type === "checkbox") { commit(); renderPanel(); }
    } else if (t.hasAttribute("data-bg")){
      setBg(t.getAttribute("data-bg"), t.value, true);
    }
  });
  p.addEventListener("change", function (e){
    var t = e.target;
    if (t.hasAttribute("data-k")){
      commit();
      if (t.nodeName === "SELECT" || t.type === "color") renderPanel();
    } else if (t.hasAttribute("data-bg")){ commit(); renderPanel(); }
    else if (t.id === "paper-sel"){
      var s = PAPERS.filter(function (x){ return x[0] === t.value; })[0];
      if (s) setPaper(s[0], s[1], s[2]);
    } else if (t.id === "paper-w" || t.id === "paper-h"){
      setPaper("じぶんで決める", num($("paper-w").value, doc.paper.w, 50, 1500), num($("paper-h").value, doc.paper.h, 50, 1500));
    } else if (t.id === "f-bind"){
      var te = selEls().filter(function (x){ return x.type === "text"; })[0];
      if (te){ formBind(te, t.value); commit(); updateMoveable(); renderPanel(); formRender(); }
    } else if (t.id === "show-margin"){
      document.body.classList.toggle("show-margin", t.checked);
    }
  });
  p.addEventListener("keydown", function (e){
    if (e.key === "Enter" && e.target.nodeName === "INPUT"){ e.target.blur(); }
  });
  p.addEventListener("mousedown", function (e){
    // 文字を打っている最中に設定を押しても、打っている所を外さない
    if (editingId && e.target.closest("button")) e.preventDefault();
  });
  p.addEventListener("click", function (e){
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-k") && b.hasAttribute("data-v")){
      var k = b.getAttribute("data-k");
      setProp(b.getAttribute("data-t"), k, parseVal(b.getAttribute("data-v"), k));
      commit(); renderPanel(); return;
    }
    if (b.hasAttribute("data-bg")){ setBg(b.getAttribute("data-bg"), b.getAttribute("data-v")); commit(); renderPanel(); return; }
    var a = b.getAttribute("data-act");
    if (a) doAct(a);
    else if (b.id === "f-refill"){
      var fe = selEls().filter(function (x){ return x.type === "text" && x.src; })[0];
      var fs = fe && formLatest && formLatest.sections[fe.src];
      if (fs){ fillFromForm(fe, fs); commit(); updateMoveable(); renderPanel(); formRender(); }
    }
    else if (b.id === "paper-rot") setPaper(rotName(doc.paper.name), doc.paper.h, doc.paper.w);
    else if (b.id === "bg-all"){
      var bg = currentPage().bg;
      doc.pages.forEach(function (pg){ pg.bg = clone(bg); paintPageBg(pageEl(pg.id), pg); });
      commit(); toast("ぜんぶのページを同じ背景にしました。");
    } else if (b.id === "unlock-all"){
      doc.pages.forEach(function (pg){ pg.els.forEach(function (x){ if (x.lock){ x.lock = false; placeEl(domOf(x.id), x); } }); });
      commit(); renderPanel();
    }
  });
}
function rotName(n){ return n.indexOf("横") >= 0 ? n.replace("横", "縦") : n.indexOf("縦") >= 0 ? n.replace("縦", "横") : n; }
function doAct(a){
  var els = selEls();
  switch (a){
    case "front": case "up": case "down": case "back": reorder(a); break;
    case "al-left": align("left"); break; case "al-center": align("center"); break; case "al-right": align("right"); break;
    case "al-top": align("top"); break; case "al-middle": align("middle"); break; case "al-bottom": align("bottom"); break;
    case "dist-h": distribute("h"); break; case "dist-v": distribute("v"); break;
    case "group": groupSel(); break; case "ungroup": ungroupSel(); break;
    case "lock": toggleLock(); break; case "dup": duplicateSel(); break; case "del": deleteSel(); break;
    case "size-up": case "size-down":
      els.filter(function (x){ return x.type === "text"; }).forEach(function (x){
        var s = x.size, steps = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 50, 60, 72, 80, 96, 120, 150, 200];
        var n = a === "size-up" ? steps.filter(function (v){ return v > s; })[0] || s + 20 : steps.filter(function (v){ return v < s; }).pop() || Math.max(4, s - 1);
        x.size = n; var d = domOf(x.id); styleText(d, x); fitHeight(d, x);
      });
      mv.updateRect(); commit(); renderPanel(); break;
    case "replace-ill": setReplaceMode(true); break;
    case "replace-photo": replacePhoto(); break;
  }
}
function replacePhoto(){
  var inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*";
  inp.onchange = function (){
    var f = inp.files && inp.files[0]; if (!f) return;
    var target = selEls().filter(function (x){ return x.type === "photo"; })[0]; if (!target) return;
    var rd = new FileReader();
    rd.onload = function (){
      var img = new Image();
      img.onload = function (){
        var k = Math.min(1, 2000 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
        var id = uid("a"); doc.assets[id] = cv.toDataURL("image/jpeg", 0.88);
        target.asset = id; paintEl(domOf(target.id), target, true); commit();
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  };
  inp.click();
}
function setBg(k, v, live){
  var p = currentPage();
  p.bg[k] = v;
  paintPageBg(pageEl(p.id), p);
  if (!live) scheduleSave();
}
function setPaper(name, w, h){
  doc.paper = {name: name, w: w, h: h};
  applyPaperCss(); fitZoom(); commit(); renderPanel(); updateMoveable();
}

/* ---------------- ページの操作 ---------------- */
function initPageBar(){
  $("pages").addEventListener("click", function (e){
    var b = e.target.closest("button[data-pg]"); if (!b) return;
    var wrap = b.closest(".pagewrap"), pid = wrap.getAttribute("data-page"), i = doc.pages.findIndex(function (p){ return p.id === pid; });
    var a = b.getAttribute("data-pg");
    if (editingId) endEdit();
    setSel([]);
    if (a === "up" && i > 0){ var t = doc.pages[i - 1]; doc.pages[i - 1] = doc.pages[i]; doc.pages[i] = t; }
    else if (a === "down" && i < doc.pages.length - 1){ var u = doc.pages[i + 1]; doc.pages[i + 1] = doc.pages[i]; doc.pages[i] = u; }
    else if (a === "dup"){
      var c = clone(doc.pages[i]), gm = {}; c.id = uid("p");
      c.els.forEach(function (x){ x.id = uid(); if (x.g){ gm[x.g] = gm[x.g] || uid("g"); x.g = gm[x.g]; } });
      doc.pages.splice(i + 1, 0, c); curPageId = c.id;
    } else if (a === "add"){
      var np = newPage(); np.bg = clone(doc.pages[i].bg);
      doc.pages.splice(i + 1, 0, np); curPageId = np.id;
    } else if (a === "del"){
      if (doc.pages.length < 2) return;
      if (b.dataset.armed !== "1"){
        b.dataset.armed = "1"; b.textContent = "本当に消す？"; b.classList.add("danger");
        setTimeout(function (){ b.dataset.armed = ""; b.textContent = "消す"; b.classList.remove("danger"); }, 3000);
        return;
      }
      doc.pages.splice(i, 1); curPageId = null;
    }
    renderAll(); commit(); renderPanel();
    var w2 = curPageId && document.querySelector('.pagewrap[data-page="' + curPageId + '"]');
    if (w2) w2.scrollIntoView({behavior: "smooth", block: "nearest"});
  });
}

/* ---------------- 保存・ひらく・印刷・PDF ---------------- */
function fileBase(){ return (doc.title || "おたより").replace(/[\\/:*?"<>|]/g, "").trim() || "おたより"; }
function saveFile(){
  if (editingId) endEdit();
  var blob = new Blob([JSON.stringify(packedDoc())], {type: "application/json"});
  var a = document.createElement("a");
  var d = new Date(), stamp = d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2);
  a.href = URL.createObjectURL(blob); a.download = fileBase() + "_" + stamp + ".otayori.json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function (){ URL.revokeObjectURL(a.href); }, 2000);
  toast("ファイルに保存しました：" + a.download);
}
function openFile(f){
  var rd = new FileReader();
  rd.onload = function (){
    try {
      var raw = JSON.parse(rd.result);
      setSel([]);
      doc = cleanDoc(raw);
      if (raw && raw.title) doc.title = String(raw.title).slice(0, 60);
      else doc.title = f.name.replace(/(\.otayori)?\.json$/i, "").replace(/_\d{8}$/, "");
      curPageId = null;
      renderAll(); fitZoom(); resetHistory(); scheduleSave(); renderPanel();
      toast("ひらきました：" + f.name);
    } catch (e){ toast("このファイルはひらけませんでした。"); console.error(e); }
  };
  rd.readAsText(f);
}
function initTopbar(){
  $("btn-undo").addEventListener("click", function (){ if (editingId) endEdit(); undo(); });
  $("btn-redo").addEventListener("click", function (){ if (editingId) endEdit(); redo(); });
  $("zoom-in").addEventListener("click", function (){ setZoom(zoom * 1.2); });
  $("zoom-out").addEventListener("click", function (){ setZoom(zoom / 1.2); });
  $("zoom-fit").addEventListener("click", fitZoom);
  $("btn-file").addEventListener("click", function (e){ e.stopPropagation(); $("menu-file").hidden = !$("menu-file").hidden; });
  document.addEventListener("click", function (){ $("menu-file").hidden = true; });
  $("menu-file").addEventListener("click", function (e){
    var b = e.target.closest("button[data-file]"); if (!b) return;
    var a = b.getAttribute("data-file");
    if (a === "save") saveFile();
    else if (a === "open") $("file-open").click();
    else if (a === "sample"){ setSel([]); var p = samplePage(); doc.pages.push(p); curPageId = p.id; renderAll(); commit(); renderPanel();
      var w = document.querySelector('.pagewrap[data-page="' + p.id + '"]'); if (w) w.scrollIntoView({behavior: "smooth"}); }
    else if (a === "new"){
      if (!confirm("いまの紙面を消して、まっさらから作りますか？（消す前に「ファイルに保存」しておくと安心です）")) return;
      setSel([]); doc = newDoc(); curPageId = null; renderAll(); fitZoom(); commit(); renderPanel();
    }
  });
  $("file-open").addEventListener("change", function (){ if (this.files && this.files[0]) openFile(this.files[0]); this.value = ""; });
  $("btn-print").addEventListener("click", function (){
    if (editingId) endEdit();
    setSel([]);
    var go = function (){ window.print(); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
  });
  $("btn-pdf").addEventListener("click", exportPdf);
}
function raf2(){ return new Promise(function (r){ requestAnimationFrame(function (){ requestAnimationFrame(function (){ setTimeout(r, 40); }); }); }); }
async function exportPdf(){
  if (!window.html2canvas || !window.jspdf){ toast("PDFの部品が読みこめていません。ネットにつながっているか確かめてください。"); return; }
  if (editingId) endEdit();
  setSel([]);
  var hasVert = doc.pages.some(function (p){ return p.els.some(function (e){ return e.type === "text" && e.vert; }); });
  var ov = $("overlay"), bar = $("ov-bar"), prevZoom = zoom;
  ov.hidden = false; bar.style.width = "4%";
  document.body.classList.add("capturing");
  try {
    zoom = 1; applyZoom();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await raf2();
    var W = doc.paper.w, H = doc.paper.h, ori = W > H ? "landscape" : "portrait";
    var pdf = new window.jspdf.jsPDF({orientation: ori, unit: "mm", format: [Math.min(W, H), Math.max(W, H)], compress: true});
    var pages = document.querySelectorAll(".page");
    for (var i = 0; i < pages.length; i++){
      $("ov-text").textContent = (i + 1) + " / " + pages.length + " ページ目を描いています…";
      bar.style.width = (8 + i * 88 / pages.length) + "%";
      await raf2();
      var canvas = await html2canvas(pages[i], {
        scale: 2.4, backgroundColor: "#ffffff", useCORS: true, logging: false,
        width: W * MM, height: H * MM, windowWidth: W * MM + 100, windowHeight: H * MM + 100, scrollX: 0, scrollY: -window.scrollY,
        ignoreElements: function (n){ return n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-ui"); },
        onclone: function (cd){ cd.body.classList.add("capturing"); }
      });
      if (i > 0) pdf.addPage([Math.min(W, H), Math.max(W, H)], ori);
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, W, H, undefined, "FAST");
      canvas.width = canvas.height = 0;
    }
    pdf.save(fileBase() + ".pdf");
    toast(hasVert ? "PDFにしました。たて書きは画像PDFでくずれることがあります。そのときは「印刷・PDF」から「PDFに保存」を使ってください。" : "PDFにしました：" + fileBase() + ".pdf", hasVert ? 7000 : 2600);
  } catch (e){
    toast("PDFを作れませんでした。" + (e && e.message ? "（" + e.message + "）" : ""));
    console.error(e);
  } finally {
    document.body.classList.remove("capturing");
    zoom = prevZoom; applyZoom();
    ov.hidden = true; bar.style.width = "0%";
  }
}

/* ---------------- AIのキーと、絵を描いてもらう ---------------- */
var aiConfig = null;
function api(path, body){
  return fetch(path, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body || {})})
    .then(function (r){ return r.json().then(function (j){ if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); });
}
function showConn(c){
  aiConfig = c;
  if (c && c.usage && window.showUsage) showUsage(c.usage);
  if (c && c.form && !showConn.formDone){ showConn.formDone = true; formShowConfig(c.form); if (formConfigured) formFetch(true); }
  var b = $("conn");
  b.classList.toggle("ok", !!(c && c.hasKey));
  b.textContent = c && c.hasKey ? "AI ●" : "AI ○ キー未設定";
  b.title = c && c.hasKey ? "AIにつながっています（押すとキーの設定）" : "AIにつながっていません。押してキーを設定してください";
  $("key-status").textContent = c ? (c.hasKey ? "いまのキー：" + (c.keyHint || (c.keySource === "env" ? "環境変数" : "そのほか")) : (c.message || "キーがまだありません。")) : "";
}
function initAi(){
  // 読みこみ直後に失敗することがあるので、一度だけ間をおいて聞きなおす
  function ask(retry){
    fetch("/api/config").then(function (r){ return r.json(); }).then(showConn).catch(function (){
      if (retry) setTimeout(function (){ ask(false); }, 2000); else $("conn").textContent = "AI ×";
    });
  }
  ask(true);
  $("conn").addEventListener("click", function (){ $("dlg-key").hidden = false; $("key-input").value = ""; $("key-input").focus(); });
  $("key-close").addEventListener("click", function (){ $("dlg-key").hidden = true; });
  $("key-save").addEventListener("click", function (){
    var b = this; b.disabled = true; b.textContent = "確かめています…";
    api("/api/key", {key: $("key-input").value}).then(function (c){ showConn(c); $("dlg-key").hidden = true; toast("AIにつながりました。"); })
      .catch(function (e){ $("key-status").textContent = e.message; })
      .finally(function (){ b.disabled = false; b.textContent = "つなぐ"; });
  });
  $("key-clear").addEventListener("click", function (){ api("/api/key/clear").then(function (c){ showConn(c); toast("キーを消しました。"); }); });
}
function drawIllust(){
  var what = $("draw-what").value.trim();
  if (!what){ toast("どんな絵がほしいか書いてください。"); return; }
  var b = $("draw-go"); b.disabled = true; b.textContent = "描いています…";
  $("draw-grid").innerHTML = '<p class="hint">AIが描いています。30秒ほどかかります…</p>';
  api("/api/illust/draw", {what: what}).then(function (r){
    var svgs = (r.svgs || []).map(cleanSvg).filter(Boolean);
    $("draw-grid").innerHTML = svgs.map(function (s){ return '<button type="button" class="tile ill" data-svg="1" draggable="true" title="押すと紙に入ります">' + s.replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ') + "</button>"; }).join("") +
      (r.cost ? '<p class="hint" style="grid-column:1/-1">この絵の料金：' + fmtCost(r.cost.usd) + "</p>" : "");
    if (r.usage) showUsage(r.usage);
    drawn = svgs.concat(drawn).slice(0, 60);
    idbPut("drawn", drawn).catch(function (){});
  }).catch(function (e){
    $("draw-grid").innerHTML = '<p class="hint err">' + esc(e.message) + "</p>";
  }).finally(function (){ b.disabled = false; b.textContent = "描く"; refreshUsage(); });
}

/* ---------------- 見本のページ ---------------- */
function runsFor(text, re, st){
  var out = [], m;
  while ((m = re.exec(text))) out.push(Object.assign({s: m.index, e: m.index + m[0].length}, st));
  return out;
}
function samplePage(){
  var p = newPage();
  p.bg = {color: "#fffdf8", pattern: "dots", pc: "#fbe3ea"};
  var W = doc.paper.w, H = doc.paper.h, E = function (t, o){ var e = makeEl(t, o); p.els.push(e); return e; };
  E("deco", {kind: "garland", x: 10, y: 6, w: W - 20, h: 30});
  E("deco", {kind: "banner", x: W / 2 - 95, y: 22, w: 190, h: 34});
  E("text", {text: "えんだより　12月号", font: "pop", size: 34, color: "#ffffff", x: W / 2 - 85, y: 24, w: 170, h: 22, autoH: false, align: "center", valign: "middle", lh: 1.2});
  E("illust", {key: "yukidaruma", x: 22, y: 34, w: 34, h: 34, r: -8});
  E("illust", {key: "tree", x: W - 58, y: 32, w: 36, h: 36, r: 6});
  E("deco", {kind: "sparkle", x: 60, y: 30, w: 16, h: 16});
  E("deco", {kind: "sparkle", x: W - 76, y: 62, w: 14, h: 14});
  var intro = "朝晩の冷えこみがきびしくなってきました。\n子どもたちは、はく息の白さにおどろいたり、落ち葉をあつめたりして、冬の訪れを楽しんでいます。";
  E("text", {text: intro, runs: runsFor(intro, /冬の訪れ/g, {m: "#fff176"}), font: "maru", size: 12, x: 26, y: 78, w: 160, lh: 1.8, pad: 7,
    frame: {kind: "scallop", fill: "#ffffff", stroke: "#f3a0b4", sw: 0.8, dash: "solid", radius: 6}});
  E("deco", {kind: "tape_stripe", x: 86, y: 72, w: 40, h: 11, r: -4});
  E("text", {text: "今月の行事", font: "mochiy", size: 22, color: "#44689e", x: W / 2 + 18, y: 76, w: 100, lh: 1.3});
  E("deco", {kind: "line_star", x: W / 2 + 18, y: 92, w: 120, h: 7});
  var ev = "5日（金）　おゆうぎ会\n12日（金）　ひなんくんれん\n19日（金）　おたのしみ会\n24日（水）　クリスマス会";
  E("text", {text: ev, runs: runsFor(ev, /\d+日（.）/g, {b: 1, c: "#e8615f"}),
    font: "maru", size: 13, x: W / 2 + 18, y: 102, w: 130, lh: 1.9});
  E("illust", {key: "f_christmas_tree", x: W - 60, y: 130, w: 40, h: 40});
  E("text", {text: "かぜに\n気をつけてね！", font: "tegaki", size: 15, color: "#5a4330", x: 40, y: H - 90, w: 60, h: 42, autoH: false, align: "center", valign: "middle",
    frame: {kind: "balloon2", fill: "#fff8d6", stroke: "#f5c646", sw: 0.8, dash: "solid", radius: 6}});
  E("illust", {key: "usagi", x: 100, y: H - 70, w: 34, h: 34});
  E("shape", {kind: "round", x: W / 2 + 10, y: H - 100, w: 170, h: 70, fill: "#eef6e8", stroke: "#78b65a", sw: 0.8, dash: "dash"});
  E("deco", {kind: "pin", x: W / 2 + 90, y: H - 106, w: 10, h: 12});
  E("text", {text: "おねがい\nお子さんの上着に、名前が書いてあるか、もう一度見てください。", runs: [{s: 0, e: 4, b: 1, z: 15, c: "#4f8f49"}],
    font: "maru", size: 12, x: W / 2 + 18, y: H - 92, w: 154, lh: 1.7});
  E("deco", {kind: "line_foot", x: 20, y: H - 22, w: W - 40, h: 12});
  if (!ILL.f_christmas_tree) p.els = p.els.filter(function (e){ return !(e.type === "illust" && !ILL[e.key]); });
  return p;
}

/* ---------------- はじめる ---------------- */
function start(){
  if (!window.Moveable || !window.Selecto){
    document.body.insertAdjacentHTML("afterbegin", '<div class="fatal">動かすための部品（Moveable）が読みこめませんでした。インターネットにつながっているか確かめて、ページを読みこみなおしてください。</div>');
  }
  initAddPanel(); initForm(); initAi2(); initPanel(); initTopbar(); initPageBar(); initRtBar(); initTextEditing(); initKeys(); initClipboard(); initAi();
  idbGet("current").then(function (s){
    var raw = null;
    try { raw = s ? JSON.parse(s) : null; } catch (e){}
    if (raw){ doc = cleanDoc(raw); if (raw.title) doc.title = String(raw.title).slice(0, 60); }
    else { doc = newDoc(); doc.pages = [samplePage()]; }
  }).catch(function (){ doc = newDoc(); doc.pages = [samplePage()]; }).then(function (){
    renderAll();
    if (window.Moveable) initMoveable();
    if (window.Selecto) initSelecto();
    fitZoom(); resetHistory(); renderPanel();
    $("savestate").textContent = "ブラウザに保存ずみ";
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function (){
      // 字の形が読みこまれると高さが変わるので、合わせなおす
      relayoutTexts();
      if (mv) mv.updateRect();
      lastSnap = snapOf();
    });
  });
  window.addEventListener("resize", function (){ if (mv) mv.updateRect(); });
  window.addEventListener("beforeunload", function (){ if (editingId) endEdit(); saveNow(); });
}
start();
