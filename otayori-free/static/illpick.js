/* おたより自由帳 — イラストの一覧（おたより工房のしくみを引きついで、ふやした）

   - 季節のセット（工房の SEASON_SETS に、その季節の分類の絵を足したもの）
   - さいきん使った絵、カタカナでもひらがなでも見つかる検索
   - じぶんの絵：手持ちの絵を、縮めて・白い背景を消して・余白を切ってサーバに保存（工房と同じ）
   - AIに描いてもらった絵も、使うとじぶんの絵に残る（ほかの端末でも使える）
   - 季節の絵を帯にして置く、えらんだ絵をおまかせで入れかえる */

var MY_GROUP = "じぶんの絵", MY_MAX = 600, ILL_RECENT_KEY = "otayori-free-ill-recent";
var SEASON_CHIPS = [["haru", "🌸はる", "はる"], ["tsuyu", "☔つゆ", "つゆ"], ["natsu", "🌻なつ", "なつ"], ["aki", "🍁あき", "あき"], ["fuyu", "⛄ふゆ", "ふゆ"], ["mix", "いつでも", ""]];
/* 季節の絵を、名前からも拾う（Fluent の絵は季節の分類に入っていないため）。ひらがなで書く。「=」はその名前ちょうどのときだけ */
var SEASON_WORDS = {
  haru:  ["さくら", "ちゅーりっぷ", "こいのぼり", "ひな", "そつえん", "そつぎょう", "にゅうえん", "ちょうちょ", "いちご", "たんぽぽ", "つくし", "てんとうむし", "つばめ", "らんどせる", "はなたば"],
  tsuyu: ["=あめ", "かさ", "かえる", "かたつむり", "あじさい", "てるてる", "ながぐつ", "れいんこーと", "にじ", "しずく"],
  natsu: ["すいか", "はなび", "うみ", "ぷーる", "ひまわり", "かきごおり", "あいす", "たなばた", "あまのがわ", "ふうりん", "せんす", "ちょうちん", "なつまつり", "かぶとむし", "せみ", "うきわ", "むぎわら", "あさがお", "きんぎょ", "たいよう", "すなはま", "やし"],
  aki:   ["もみじ", "どんぐり", "=くり", "きのこ", "いも", "=かき", "おつきみ", "おだんご", "すすき", "とんぼ", "はろうぃん", "かぼちゃ", "おばけ", "うんどうかい", "めだる", "りんご", "ぶどう", "おちば", "つき"],
  fuyu:  ["ゆき", "くりすます", "さんた", "ぷれぜんと", "かどまつ", "おしょうがつ", "たこあげ", "=こま", "=おに", "せつぶん", "まめまき", "みかん", "てぶくろ", "まふらー", "せーたー", "こたつ", "なべ", "はつもうで", "じんじゃ", "きもの", "ぺんぎん", "しろくま", "すけーと", "となかい"]
};
var illCat = null;
var lastDraw = null;   // いちばん新しく描いてもらった絵 {what, svgs}

/** カタカナをひらがなにそろえる。「パンダ」でも「ぱんだ」でも見つかるように（工房と同じ） */
function kana(s){
  return String(s || "").toLowerCase().replace(/[ァ-ヶ]/g, function (c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); });
}
function recentIlls(){
  try { var v = JSON.parse(localStorage.getItem(ILL_RECENT_KEY) || "[]"); return Array.isArray(v) ? v.filter(function (k){ return ILL[k]; }) : []; }
  catch (e){ return []; }
}
function noteRecentIll(k){
  if (!k || !ILL[k]) return;
  var r = recentIlls().filter(function (x){ return x !== k; });
  r.unshift(k);
  try { localStorage.setItem(ILL_RECENT_KEY, JSON.stringify(r.slice(0, 24))); } catch (e){}
}
function seasonKeys(s){
  var chip = SEASON_CHIPS.filter(function (c){ return c[0] === s; })[0];
  var out = ((window.SEASON_SETS && SEASON_SETS[s]) || []).filter(function (k){ return ILL[k]; });
  if (chip && chip[2]) ILL_KEYS.forEach(function (k){ if (ILL[k][0] === chip[2] && out.indexOf(k) < 0) out.push(k); });
  var words = SEASON_WORDS[s] || [];
  if (words.length) ILL_KEYS.forEach(function (k){
    if (out.indexOf(k) >= 0 || k.indexOf("u_") === 0) return;
    var name = kana(ILL[k][1]), base = name.replace(/（.*$/, "");
    if (words.some(function (w){ return w.charAt(0) === "=" ? base === w.slice(1) : name.indexOf(w) >= 0; })) out.push(k);
  });
  return out;
}
function illCats(){
  var cats = [];
  // 季節の分類（はる・なつ…）は、上の季節のボタンに入っているので出さない
  var seasonal = SEASON_CHIPS.map(function (c){ return c[2]; });
  ILL_KEYS.forEach(function (k){ var c = ILL[k][0]; if (c !== MY_GROUP && seasonal.indexOf(c) < 0 && cats.indexOf(c) < 0) cats.push(c); });
  return cats;
}
function keysFor(cat){
  if (cat === "@recent") return recentIlls();
  if (cat === "@mine") return ILL_KEYS.filter(function (k){ return k.indexOf("u_") === 0; });
  if (cat && cat.indexOf("@s:") === 0) return seasonKeys(cat.slice(3));
  return ILL_KEYS.filter(function (k){ return ILL[k][0] === cat; });
}
function buildIllCats(){
  if (!illCat) illCat = "@s:" + (window.formSeason ? formSeason() : "mix");
  function chip(v, label, cls){ return '<button type="button" data-cat="' + esc(v) + '" aria-pressed="' + (v === illCat) + '"' + (cls ? ' class="' + cls + '"' : "") + ">" + label + "</button>"; }
  var h = chip("@recent", "さいきん", "sp") + chip("@mine", "じぶんの絵", "sp");
  SEASON_CHIPS.forEach(function (c){ h += chip("@s:" + c[0], c[1], "season"); });
  h += '<span class="chipsep"></span>';
  illCats().forEach(function (c){ h += chip(c, esc(c)); });
  $("ill-cats").innerHTML = h;
}
function illTile(k){
  var mine = k.indexOf("u_") === 0;
  return (mine ? '<span class="myill">' : "") +
    '<button type="button" class="tile ill" data-ill="' + k + '" draggable="true" title="' + esc(ILL[k][1]) + '">' + illSvg(k) + "</button>" +
    (mine ? '<i class="mydel" data-mydel="' + k + '" title="じぶんの絵から消す">×</i></span>' : "");
}
function renderIllGrid(){
  var q = kana($("ill-q").value.trim()), keys;
  if (q) keys = ILL_KEYS.filter(function (k){ return kana(ILL[k][1] + " " + ILL[k][0] + " " + k).indexOf(q) >= 0; }).slice(0, 200);
  else keys = keysFor(illCat);
  var empty = q ? "見つかりませんでした。ほかの言葉でさがすか、下の「AIに描いてもらう」を使ってください。" :
    illCat === "@recent" ? "使った絵が、ここに出ます。" :
    illCat === "@mine" ? "手持ちの絵（PNG・JPEG）を「絵を足す」で入れると、ここに並びます。AIに描いてもらった絵も、使うとここに残ります。" : "絵がありません。";
  $("ill-grid").innerHTML = keys.length ? keys.map(illTile).join("") : '<p class="hint">' + empty + "</p>";
  renderIllTools(q);
}
/** 一覧の上の、えらんだ分類ごとの道具 */
function renderIllTools(q){
  var h = "";
  if (!q && illCat && illCat.indexOf("@s:") === 0){
    h = '<div class="row"><button class="btn sm" type="button" id="ill-band" title="この季節の絵を7つ、よこ一列に並べて置きます（押すたびに絵が変わります）">この季節の絵を帯にして置く</button></div>';
  } else if (!q && illCat === "@mine"){
    h = '<div class="row"><button class="btn sm primary" type="button" id="mine-add">絵を足す</button>' +
        '<label class="chk"><input type="checkbox" id="mine-white" checked> 白い背景を消す</label></div>' +
        '<p class="hint">サーバに保存するので、ほかのパソコンやタブレットでも使えます。</p>';
  }
  $("ill-tools").innerHTML = h;
}
function illSetCat(cat){ illCat = cat; $("ill-q").value = ""; buildIllCats(); renderIllGrid(); }

/* ---------------- じぶんの絵 ---------------- */
function registerMine(items){
  for (var i = ILL_KEYS.length - 1; i >= 0; i--){
    if (ILL_KEYS[i].indexOf("u_") === 0){ delete ILL[ILL_KEYS[i]]; ILL_KEYS.splice(i, 1); }
  }
  (items || []).slice().reverse().forEach(function (it){
    var k = "u_" + it.id;
    ILL[k] = [MY_GROUP, it.name, '<image href="' + it.src + '" x="0" y="0" width="48" height="48" preserveAspectRatio="xMidYMid meet"/>'];
    ILL_KEYS.unshift(k);
  });
  // 紙に貼ってある、じぶんの絵を描きなおす（読みこみより後に一覧が届くため）
  if (window.doc) doc.pages.forEach(function (p){ p.els.forEach(function (e){
    if (e.type === "illust" && /^u_/.test(e.key)){ var d = domOf(e.id); if (d) paintEl(d, e, true); }
  }); });
  if ($("ill-grid")){ buildIllCats(); renderIllGrid(); }
}
function loadMine(){ return api("/api/illust/list", {}).then(function (r){ registerMine(r.items); }).catch(function (){}); }

/** 画面で縮めて（長い辺 600px）、白い背景を透明にし、余白を切って PNG にする（工房と同じ） */
function makeIllust(file, dropWhite){
  return new Promise(function (resolve, reject){
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function (){
      URL.revokeObjectURL(url);
      var w0 = img.naturalWidth || 300, h0 = img.naturalHeight || 300, s = Math.min(1, MY_MAX / Math.max(w0, h0));
      var c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s));
      var g = c.getContext("2d");
      g.drawImage(img, 0, 0, c.width, c.height);
      var im = g.getImageData(0, 0, c.width, c.height), px = im.data, i;
      if (dropWhite){
        // 白に近いほど透明に。紙の白やスキャンのうすい影を消し、線のふちはなめらかに残す
        for (i = 0; i < px.length; i += 4){
          var m = Math.min(px[i], px[i + 1], px[i + 2]);
          if (m >= 236) px[i + 3] = 0;
          else if (m > 206) px[i + 3] = Math.round(px[i + 3] * (236 - m) / 30);
        }
        g.putImageData(im, 0, 0);
      }
      // まわりの透明な余白を切る。絵が枠いっぱいに出るように
      var x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++){
        if (px[(y * c.width + x) * 4 + 3] > 16){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0){ reject(new Error("empty")); return; }
      var pad = 4, o = document.createElement("canvas");
      o.width = x1 - x0 + 1 + pad * 2; o.height = y1 - y0 + 1 + pad * 2;
      o.getContext("2d").drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1);
      resolve(o.toDataURL("image/png"));
    };
    img.onerror = function (){ URL.revokeObjectURL(url); reject(new Error(file.name)); };
    img.src = url;
  });
}
async function addMine(files){
  var dropWhite = !$("mine-white") || $("mine-white").checked, added = 0, bad = 0, last = null;
  for (var i = 0; i < files.length; i++){
    if (!/^image\//.test(files[i].type)){ bad++; continue; }
    try {
      var src = await makeIllust(files[i], dropWhite);
      last = await api("/api/illust/add", {name: files[i].name.replace(/\.[^.]+$/, "").slice(0, 20), src: src});
      added++;
    } catch (e){ bad++; }
  }
  if (last) registerMine(last.items);
  if (added) toast(added + "まい「" + MY_GROUP + "」に足しました。" + (bad ? "（読めなかった絵が " + bad + "まい）" : ""));
  else if (bad) toast("絵を読みとれませんでした。JPEG か PNG にしてください。白い背景を消すと何も残らない絵は、チェックを外してください。", 5000);
}
async function delMine(k){
  var name = ILL[k] ? ILL[k][1] : "";
  if (!window.confirm("「" + name + "」をじぶんの絵から消しますか？\n紙に貼ってあるものは さくら に変わります。")) return;
  try {
    var r = await api("/api/illust/del", {id: k.slice(2)});
    var changed = false;
    doc.pages.forEach(function (p){ p.els.forEach(function (e){ if (e.type === "illust" && e.key === k){ e.key = "sakura"; changed = true; } }); });
    registerMine(r.items);
    if (changed){ renderAll(); commit(); }
    toast("消しました。");
  } catch (e){ toast(e.message); }
}
function svgToPng(svg, size){
  return new Promise(function (resolve, reject){
    var url = URL.createObjectURL(new Blob([svg], {type: "image/svg+xml"})), img = new Image();
    img.onload = function (){
      var c = document.createElement("canvas"); c.width = c.height = size;
      c.getContext("2d").drawImage(img, 0, 0, size, size);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/png"));
    };
    img.onerror = function (){ URL.revokeObjectURL(url); reject(new Error("svg")); };
    img.src = url;
  });
}
/** AIの絵を使ったら、じぶんの絵にも残す（同じ絵は1回だけ） */
var savedDrawn = {};
function keepDrawn(svg){
  if (!lastDraw || savedDrawn[svg]) return;
  savedDrawn[svg] = 1;
  svgToPng(svg, MY_MAX).then(function (src){ return api("/api/illust/add", {name: lastDraw.what.slice(0, 20), src: src}); })
    .then(function (r){ registerMine(r.items); toast("この絵を「" + MY_GROUP + "」にも残しました。"); })
    .catch(function (){ savedDrawn[svg] = 0; });
}

/* ---------------- AIに描いてもらう ---------------- */
function drawIllust(){
  var what = $("draw-what").value.trim();
  if (!what){ toast("どんな絵がほしいか書いてください。"); return; }
  var b = $("draw-go"); b.disabled = true; b.textContent = "描いています…";
  $("draw-grid").innerHTML = '<p class="hint">AIが描いています。30秒ほどかかります…</p>';
  api("/api/illust/draw", {what: what}).then(function (r){
    var svgs = (r.svgs || []).map(cleanSvg).filter(Boolean);
    lastDraw = {what: what, svgs: svgs};
    $("draw-grid").innerHTML = svgs.map(function (s){ return '<button type="button" class="tile ill" data-svg="1" draggable="true" title="押すと紙に入り、じぶんの絵にも残ります">' + s.replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ') + "</button>"; }).join("") +
      '<p class="hint" style="grid-column:1/-1">押すと紙に入り、「' + MY_GROUP + "」にも残ります。" + (r.cost ? "この絵の料金：" + fmtCost(r.cost.usd) : "") + "</p>";
    if (r.usage) showUsage(r.usage);
  }).catch(function (e){
    $("draw-grid").innerHTML = '<p class="hint err">' + esc(e.message) + "</p>";
  }).finally(function (){ b.disabled = false; b.textContent = "描く"; refreshUsage(); });
}

/* ---------------- 帯にして置く・おまかせで入れかえる ---------------- */
function pickSome(pool, n, avoid){
  var bag = pool.filter(function (k){ return (avoid || []).indexOf(k) < 0; }), out = [];
  if (!bag.length) bag = pool.slice();
  var src = bag.slice();
  for (var i = 0; i < n; i++){
    if (!src.length) src = bag.slice();
    out.push(src.splice(Math.floor(Math.random() * src.length), 1)[0]);
  }
  return out;
}
function placeBand(season){
  var pool = seasonKeys(season);
  if (!pool.length){ toast("この季節の絵が見つかりませんでした。"); return; }
  if (editingId) endEdit();
  var page = currentPage(), c = visibleCenter(page), n = 7, size = 20;
  var left = 14, right = doc.paper.w - 14, step = (right - left - size) / (n - 1);
  var y = clamp(c.y - size / 2, 8, doc.paper.h - size - 8), g = uid("g"), ids = [];
  pickSome(pool, n).forEach(function (k, i){
    var e = makeEl("illust", {key: k, x: r1(left + step * i), y: r1(y + (i % 2 ? 3 : -3)), w: size, h: size, r: (i % 2 ? 6 : -6), g: g});
    page.els.push(e); mountEl(page, e); ids.push(e.id);
  });
  curPageId = page.id;
  commit(); setSel(ids);
  toast("季節の絵を帯にして置きました。まとめて動かせます（グループ）。");
}
/** えらんだイラストを、同じ分類（季節のセットにあれば、その季節）のほかの絵に入れかえる */
function shuffleIll(){
  var els = selEls().filter(function (x){ return x.type === "illust" && x.key; });
  if (!els.length){ toast("入れかえるイラストをえらんでください。"); return; }
  var used = els.map(function (x){ return x.key; });
  els.forEach(function (x){
    var season = SEASON_CHIPS.map(function (c){ return c[0]; }).filter(function (s){ return seasonKeys(s).indexOf(x.key) >= 0; })[0];
    var pool = season ? seasonKeys(season) : keysFor(ILL[x.key] ? ILL[x.key][0] : "");
    if (pool.length < 2) return;
    var k = pickSome(pool, 1, used.concat([x.key]))[0];
    used.push(k); x.key = k; x.svg = "";
    paintEl(domOf(x.id), x, true);
  });
  commit(); renderPanel();
}

function initIllPick(){
  $("ill-cats").addEventListener("click", function (e){
    var b = e.target.closest("button[data-cat]"); if (b) illSetCat(b.getAttribute("data-cat"));
  });
  $("ill-q").addEventListener("input", function (){ renderIllGrid(); });
  $("ill-tools").addEventListener("click", function (e){
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "ill-band") placeBand(illCat.slice(3));
    else if (b.id === "mine-add") $("file-mine").click();
  });
  $("file-mine").addEventListener("change", function (){
    var fs = Array.prototype.slice.call(this.files || []);
    this.value = "";
    if (fs.length) addMine(fs);
  });
  $("ill-grid").addEventListener("click", function (e){
    var x = e.target.closest("[data-mydel]");
    if (x){ e.stopPropagation(); delMine(x.getAttribute("data-mydel")); }
  }, true);
  $("draw-go").addEventListener("click", drawIllust);
  $("draw-what").addEventListener("keydown", function (e){ if (e.key === "Enter" && !e.isComposing){ e.preventDefault(); drawIllust(); } });
  loadMine();
}
