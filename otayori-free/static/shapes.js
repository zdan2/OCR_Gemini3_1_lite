/* おたより自由帳 — 字の形・色・図形・かざり
   図形とかざりは、部品の大きさ（mm）をそのまま viewBox にして描く。
   のばしてもゆがまず、しまやガーランドは幅に合わせて数が増える。 */

/* ---------------- 字の形 ---------------- */
var FONT_LIST = [
  ["maru",   "まるゴシック", '"Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif'],
  ["tegaki", "てがき",       '"Yomogi","Zen Maru Gothic",cursive'],
  ["pop",    "ポップ",       '"Hachi Maru Pop","Zen Maru Gothic",cursive'],
  ["kyo",    "きょうかしょ", '"Klee One","Zen Maru Gothic",serif'],
  ["kaku",   "ゴシック",     '"Zen Kaku Gothic New","Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif'],
  ["mplus",  "まるゴ ふとめ", '"M PLUS Rounded 1c","Zen Maru Gothic",sans-serif'],
  ["kiwi",   "キウイまる",   '"Kiwi Maru","Zen Maru Gothic",serif'],
  ["mochiy", "もちっと",     '"Mochiy Pop One","Zen Maru Gothic",sans-serif'],
  ["potta",  "ぽってり",     '"Potta One","Zen Maru Gothic",sans-serif'],
  ["dela",   "ごんぶと",     '"Dela Gothic One","Zen Kaku Gothic New",sans-serif'],
  ["rock",   "ロックンロール", '"RocknRoll One","Zen Maru Gothic",sans-serif'],
  ["yusei",  "マジック",     '"Yusei Magic","Zen Maru Gothic",sans-serif'],
  ["fude",   "ふで",         '"Zen Kurenaido","Zen Maru Gothic",sans-serif'],
  ["mincho", "みんちょう",   '"Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif'],
  ["dot",    "ドット",       '"DotGothic16","Zen Kaku Gothic New",sans-serif'],
  ["reggae", "レゲエ",       '"Reggae One","Zen Maru Gothic",sans-serif']
];
var FONT_CSS = {};
FONT_LIST.forEach(function (f){ FONT_CSS[f[0]] = f[2]; });
function fontCss(key){ return FONT_CSS[key] || FONT_CSS.maru; }

/* ---------------- 色 ---------------- */
var BASE_COLORS = [
  ["#3d4652","こん"],["#5a4330","こげちゃ"],["#7a7f87","はいいろ"],["#ffffff","しろ"],
  ["#e8615f","あか"],["#f3a0b4","ピンク"],["#f0974a","オレンジ"],["#f5c646","きいろ"],
  ["#78b65a","きみどり"],["#4f8f49","みどり"],["#5b9bd5","みずいろ"],["#44689e","あお"],
  ["#9b85c4","むらさき"],["#a9774a","ちゃいろ"]
];
var TINT_COLORS = [
  ["#fdeef2","うすピンク"],["#fdf3e3","うすオレンジ"],["#fff8d6","うすきいろ"],["#eef6e8","うすみどり"],
  ["#eaf3f9","うすみずいろ"],["#f0eef9","うすむらさき"],["#fdf3df","クリーム"],["#f6efe6","ベージュ"]
];
var MARKERS = [["#fff176","きいろ"],["#f8bbd0","ピンク"],["#b3e5fc","みずいろ"],["#c8e6c9","みどり"],["#ffe0b2","オレンジ"]];
var MULTI = ["#e8615f","#f5c646","#78b65a","#5b9bd5","#f3a0b4","#9b85c4","#f0974a"];

/* ---------------- 小さな道具 ---------------- */
function n2(v){ return Math.round(v * 100) / 100; }
function pt(x, y){ return n2(x) + "," + n2(y); }
function escAttr(s){ return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
function dashOf(kind, sw){
  if (kind === "dash") return ' stroke-dasharray="' + n2(sw * 3) + " " + n2(sw * 2) + '"';
  if (kind === "dot") return ' stroke-dasharray="0 ' + n2(sw * 2.2) + '" stroke-linecap="round"';
  return "";
}
/* 点の並びを、外へふくらむ弧でつなぐ（くも・ふりふり・花） */
function bumpPath(pts, bulge){
  var d = "M" + pt(pts[0][0], pts[0][1]);
  for (var i = 0; i < pts.length; i++){
    var a = pts[i], b = pts[(i + 1) % pts.length];
    var ch = Math.hypot(b[0] - a[0], b[1] - a[1]);
    var r = ch * (bulge || 0.62);
    d += "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(b[0], b[1]);
  }
  return d + "Z";
}
function ellipsePts(cx, cy, rx, ry, n, start){
  var out = [];
  for (var i = 0; i < n; i++){
    var t = (start || 0) + i * Math.PI * 2 / n;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}
function rectPts(x, y, w, h, step){
  var nx = Math.max(2, Math.round(w / step)), ny = Math.max(2, Math.round(h / step)), out = [], i;
  for (i = 0; i < nx; i++) out.push([x + w * i / nx, y]);
  for (i = 0; i < ny; i++) out.push([x + w, y + h * i / ny]);
  for (i = 0; i < nx; i++) out.push([x + w - w * i / nx, y + h]);
  for (i = 0; i < ny; i++) out.push([x, y + h - h * i / ny]);
  return out;
}
function starPts(cx, cy, rx, ry, n, inner, rot){
  var out = [];
  for (var i = 0; i < n * 2; i++){
    var t = (rot == null ? -Math.PI / 2 : rot) + i * Math.PI / n, k = i % 2 ? inner : 1;
    out.push([cx + rx * k * Math.cos(t), cy + ry * k * Math.sin(t)]);
  }
  return out;
}
function poly(pts){ return "M" + pts.map(function (p){ return pt(p[0], p[1]); }).join("L") + "Z"; }
function heartD(x, y, w, h){
  function P(u, v){ return pt(x + u * w, y + v * h); }
  return "M" + P(.5, 1) + "C" + P(.18, .78) + " " + P(0, .55) + " " + P(0, .3) +
         "C" + P(0, .12) + " " + P(.13, 0) + " " + P(.28, 0) + "C" + P(.39, 0) + " " + P(.47, .07) + " " + P(.5, .17) +
         "C" + P(.53, .07) + " " + P(.61, 0) + " " + P(.72, 0) + "C" + P(.87, 0) + " " + P(1, .12) + " " + P(1, .3) +
         "C" + P(1, .55) + " " + P(.82, .78) + " " + P(.5, 1) + "Z";
}
function star4D(cx, cy, r){
  var k = r * 0.28;
  return "M" + pt(cx, cy - r) + "Q" + pt(cx + k, cy - k) + " " + pt(cx + r, cy) + "Q" + pt(cx + k, cy + k) + " " + pt(cx, cy + r) +
         "Q" + pt(cx - k, cy + k) + " " + pt(cx - r, cy) + "Q" + pt(cx - k, cy - k) + " " + pt(cx, cy - r) + "Z";
}
function rnd(seed){ var s = seed || 1; return function (){ s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function seedOf(str){ var h = 7; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 2147483647; return h || 1; }

/* ---------------- 図形 ----------------
   どれも (w, h) の箱いっぱいに描く。線が切れないよう、線の太さの半分だけ内側に寄せる。 */
var SHAPES = {
  rect:     {name: "しかく"},
  round:    {name: "かどまる"},
  ellipse:  {name: "まる"},
  triangle: {name: "さんかく"},
  diamond:  {name: "ひしがた"},
  hexagon:  {name: "ろっかく"},
  star:     {name: "ほし"},
  heart:    {name: "ハート"},
  flower:   {name: "はな"},
  cloud:    {name: "くも"},
  scallop:  {name: "ふりふり"},
  burst:    {name: "ぎざぎざ"},
  balloon:  {name: "ふきだし"},
  balloon2: {name: "まるふきだし"},
  think:    {name: "おもいふきだし"},
  arrow:    {name: "やじるし"},
  line:     {name: "せん"}
};
var SHAPE_KEYS = Object.keys(SHAPES);

function shapeD(kind, w, h, o){
  var s = (o && o.sw) || 0, i = s / 2, x = i, y = i, W = Math.max(1, w - s), H = Math.max(1, h - s);
  var cx = w / 2, cy = h / 2, r;
  switch (kind){
    case "rect": return "M" + pt(x, y) + "H" + n2(x + W) + "V" + n2(y + H) + "H" + n2(x) + "Z";
    case "round":
      r = Math.min((o && o.radius != null ? o.radius : 6), W / 2, H / 2);
      return "M" + pt(x + r, y) + "H" + n2(x + W - r) + "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(x + W, y + r) +
             "V" + n2(y + H - r) + "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(x + W - r, y + H) +
             "H" + n2(x + r) + "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(x, y + H - r) +
             "V" + n2(y + r) + "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(x + r, y) + "Z";
    case "ellipse":
      return "M" + pt(x, cy) + "A" + n2(W / 2) + " " + n2(H / 2) + " 0 1 1 " + pt(x + W, cy) +
             "A" + n2(W / 2) + " " + n2(H / 2) + " 0 1 1 " + pt(x, cy) + "Z";
    case "triangle": return poly([[cx, y], [x + W, y + H], [x, y + H]]);
    case "diamond": return poly([[cx, y], [x + W, cy], [cx, y + H], [x, cy]]);
    case "hexagon": return poly([[x + W * .25, y], [x + W * .75, y], [x + W, cy], [x + W * .75, y + H], [x + W * .25, y + H], [x, cy]]);
    case "star": return poly(starPts(cx, y + H * 0.53, W / 2, H * 0.53, 5, 0.45));
    case "heart": return heartD(x, y, W, H);
    case "flower": {
      var n = 8, b = Math.min(W, H) * 0.16;
      return bumpPath(ellipsePts(cx, cy, W / 2 - b, H / 2 - b, n, -Math.PI / 2), 0.75);
    }
    case "cloud": {
      var per = Math.PI * (W + H) / 2, nn = Math.max(7, Math.round(per / 22)), bb = Math.min(W, H) * 0.1;
      return bumpPath(ellipsePts(cx, cy, W / 2 - bb, H / 2 - bb, nn, -Math.PI / 2), 0.66);
    }
    case "scallop": {
      var st = Math.max(6, Math.min(W, H) / 8), q = st * 0.42;
      return bumpPath(rectPts(x + q, y + q, W - 2 * q, H - 2 * q, st), 0.55);
    }
    case "burst": {
      var nb = Math.max(12, Math.round((W + H) / 9));
      return poly(starPts(cx, cy, W / 2, H / 2, nb, 0.84, -Math.PI / 2));
    }
    case "balloon": {
      var bh = y + H * 0.8; r = Math.min(8, W / 4, (bh - y) / 2);
      var t0 = x + W * 0.2, t1 = x + W * 0.34, tip = [x + W * 0.12, y + H];
      return "M" + pt(x + r, y) + "H" + n2(x + W - r) + "Q" + pt(x + W, y) + " " + pt(x + W, y + r) +
             "V" + n2(bh - r) + "Q" + pt(x + W, bh) + " " + pt(x + W - r, bh) + "H" + n2(t1) +
             "L" + pt(tip[0], tip[1]) + "L" + pt(t0, bh) + "H" + n2(x + r) + "Q" + pt(x, bh) + " " + pt(x, bh - r) +
             "V" + n2(y + r) + "Q" + pt(x, y) + " " + pt(x + r, y) + "Z";
    }
    case "balloon2": {
      var ex = cx, ey = y + H * 0.41, erx = W / 2, ery = H * 0.41;
      function E(deg){ var t = deg * Math.PI / 180; return [ex + erx * Math.cos(t), ey + ery * Math.sin(t)]; }
      var a = E(118), z = E(138);
      return "M" + pt(z[0], z[1]) + "A" + n2(erx) + " " + n2(ery) + " 0 1 1 " + pt(a[0], a[1]) +
             "L" + pt(x + W * 0.1, y + H) + "Z";
    }
    case "think": {
      var by = H * 0.78, b2 = Math.min(W, by) * 0.1;
      var per2 = Math.PI * (W + by) / 2, n3 = Math.max(7, Math.round(per2 / 22));
      var body = bumpPath(ellipsePts(cx, y + by / 2, W / 2 - b2, by / 2 - b2, n3, -Math.PI / 2), 0.66);
      var c1 = Math.min(W, H) * 0.07, c2 = c1 * 0.6;
      function circ(px, py, rr){ return "M" + pt(px - rr, py) + "A" + n2(rr) + " " + n2(rr) + " 0 1 1 " + pt(px + rr, py) + "A" + n2(rr) + " " + n2(rr) + " 0 1 1 " + pt(px - rr, py) + "Z"; }
      return body + circ(x + W * 0.24, y + H * 0.86, c1) + circ(x + W * 0.13, y + H - c2, c2);
    }
    case "arrow": {
      var hw = Math.min(W * 0.45, H * 0.9);
      return poly([[x, y + H * .3], [x + W - hw, y + H * .3], [x + W - hw, y], [x + W, cy], [x + W - hw, y + H], [x + W - hw, y + H * .7], [x, y + H * .7]]);
    }
    case "line": return "M" + pt(0, cy) + "H" + n2(w);
  }
  return shapeD("rect", w, h, o);
}

/** 図形のSVGを返す。st = {fill, stroke, sw(mm), dash, radius} */
function shapeSvg(kind, w, h, st){
  st = st || {};
  var sw = st.stroke && st.stroke !== "none" ? (st.sw || 0) : 0;
  var line = kind === "line";
  var d = shapeD(kind, w, h, {sw: sw, radius: st.radius});
  var fill = line ? "none" : (st.fill || "none");
  var stroke = line ? (st.stroke && st.stroke !== "none" ? st.stroke : "#3d4652") : (sw ? st.stroke : "none");
  var lsw = line ? (st.sw || 0.8) : sw;
  return '<svg class="shp" viewBox="0 0 ' + n2(w) + " " + n2(h) + '" preserveAspectRatio="none">' +
    '<path d="' + d + '" fill="' + escAttr(fill) + '" stroke="' + escAttr(stroke) + '" stroke-width="' + n2(lsw) + '"' +
    ' stroke-linejoin="round"' + (line ? ' stroke-linecap="round"' : "") + dashOf(st.dash, lsw) + "/></svg>";
}
/** 文字の枠として使うとき、文字をどれだけ内側に寄せるか（mm） */
function frameInset(kind, w, h){
  switch (kind){
    case "balloon":  return {t: 0, r: 0, b: h * 0.2, l: 0};
    case "balloon2": return {t: h * 0.1, r: w * 0.1, b: h * 0.26, l: w * 0.1};
    case "think":    return {t: h * 0.1, r: w * 0.1, b: h * 0.3, l: w * 0.1};
    case "ellipse": case "flower": case "cloud": return {t: h * 0.13, r: w * 0.12, b: h * 0.13, l: w * 0.12};
    case "star": case "burst": return {t: h * 0.24, r: w * 0.22, b: h * 0.2, l: w * 0.22};
    case "heart": return {t: h * 0.16, r: w * 0.16, b: h * 0.28, l: w * 0.16};
    case "scallop": return {t: 3, r: 3, b: 3, l: 3};
    case "diamond": case "hexagon": return {t: h * 0.18, r: w * 0.2, b: h * 0.18, l: w * 0.2};
    case "triangle": return {t: h * 0.42, r: w * 0.22, b: h * 0.04, l: w * 0.22};
  }
  return {t: 0, r: 0, b: 0, l: 0};
}

/* ---------------- かざり ----------------
   svg(w, h, c1, c2, uid) は <svg> の中身を返す。c1 / c2 は先生が選べる色。 */
var DECOS = {
  tape_stripe: {name: "テープ しま",   size: [60, 14], c1: "#f3a0b4", c2: "#ffffff", svg: function (w, h, c1, c2, u){ return tape(w, h, c1, c2, u, "stripe"); }},
  tape_dot:    {name: "テープ 水玉",   size: [60, 14], c1: "#9fcbe8", c2: "#ffffff", svg: function (w, h, c1, c2, u){ return tape(w, h, c1, c2, u, "dot"); }},
  tape_check:  {name: "テープ チェック", size: [60, 14], c1: "#f5c646", c2: "#ffffff", svg: function (w, h, c1, c2, u){ return tape(w, h, c1, c2, u, "check"); }},
  tape_plain:  {name: "テープ むじ",   size: [60, 14], c1: "#b9dca4", c2: "#ffffff", svg: function (w, h, c1, c2, u){ return tape(w, h, c1, c2, u, "plain"); }},
  pin:         {name: "がびょう",      size: [12, 14], ratio: true, c1: "#e8615f", c2: "#ffffff", svg: pinSvg},
  ribbon:      {name: "リボン",        size: [36, 26], ratio: true, c1: "#e8615f", c2: "#f3a0b4", svg: ribbonSvg},
  banner:      {name: "見出しのおび",   size: [140, 26], c1: "#e8615f", c2: "#b5443f", svg: bannerSvg},
  label:       {name: "ラベル",        size: [60, 22], c1: "#f5c646", c2: "#ffffff", svg: labelSvg},
  garland:     {name: "ガーランド 旗", size: [200, 30], c1: "#e8615f", c2: "#f5c646", svg: garlandSvg},
  garland_ball:{name: "ガーランド まる", size: [200, 24], c1: "#f3a0b4", c2: "#9fcbe8", svg: garlandBallSvg},
  line_dot:    {name: "てんてん",      size: [160, 5], c1: "#f0974a", c2: "#f5c646", svg: lineDotSvg},
  line_wave:   {name: "なみなみ",      size: [160, 7], c1: "#5b9bd5", c2: "#5b9bd5", svg: lineWaveSvg},
  line_heart:  {name: "ハートの列",    size: [160, 9], c1: "#f3a0b4", c2: "#e8615f", svg: function (w, h, c1, c2){ return rowSvg(w, h, c1, c2, "heart"); }},
  line_star:   {name: "ほしの列",      size: [160, 9], c1: "#f5c646", c2: "#f0974a", svg: function (w, h, c1, c2){ return rowSvg(w, h, c1, c2, "star"); }},
  line_flower: {name: "はなの列",      size: [160, 10], c1: "#f3a0b4", c2: "#f5c646", svg: function (w, h, c1, c2){ return rowSvg(w, h, c1, c2, "flower"); }},
  line_foot:   {name: "あしあと",      size: [160, 14], c1: "#a9774a", c2: "#a9774a", svg: footSvg},
  line_lace:   {name: "レースの線",    size: [160, 8], c1: "#f3a0b4", c2: "#ffffff", svg: laceSvg},
  vine:        {name: "つるくさ",      size: [160, 16], c1: "#78b65a", c2: "#f3a0b4", svg: vineSvg},
  frill:       {name: "フリルのおび",  size: [200, 16], c1: "#f3a0b4", c2: "#ffffff", svg: frillSvg},
  sparkle:     {name: "きらきら",      size: [30, 30], c1: "#f5c646", c2: "#f0974a", svg: sparkleSvg},
  confetti:    {name: "かみふぶき",    size: [80, 50], c1: "#e8615f", c2: "#5b9bd5", svg: confettiSvg},
  rainbow:     {name: "にじ",          size: [70, 40], ratio: true, c1: "#e8615f", c2: "#ffffff", svg: rainbowSvg},
  frame_lace:  {name: "レースのわく",  size: [120, 80], c1: "#f3a0b4", c2: "#ffffff", svg: frameLaceSvg},
  frame_dots:  {name: "てんてんのわく", size: [120, 80], c1: "#f0974a", c2: "#f5c646", svg: frameDotsSvg},
  frame_stitch:{name: "ステッチのわく", size: [120, 80], c1: "#78b65a", c2: "#eef6e8", svg: frameStitchSvg},
  frame_flower:{name: "はなのわく",    size: [120, 80], c1: "#f3a0b4", c2: "#f5c646", svg: frameFlowerSvg},
  corner:      {name: "かどのはな",    size: [40, 40], ratio: true, c1: "#f3a0b4", c2: "#78b65a", svg: cornerSvg}
};
var DECO_KEYS = Object.keys(DECOS);

function decoSvg(kind, w, h, c1, c2, uid){
  var d = DECOS[kind] || DECOS.tape_stripe;
  return '<svg class="shp" viewBox="0 0 ' + n2(w) + " " + n2(h) + '" preserveAspectRatio="none">' +
    d.svg(w, h, c1 || d.c1, c2 || d.c2, "u" + String(uid || "x").replace(/[^A-Za-z0-9]/g, "")) + "</svg>";
}

function tape(w, h, c1, c2, u, pat){
  var z = Math.min(2.2, h / 5), n = Math.max(3, Math.round(h / 2.4)), d = "M0,0", i;
  d = "M" + pt(z, 0) + "H" + n2(w - z);
  for (i = 1; i <= n; i++) d += "L" + pt(w - (i % 2 ? 0 : z), h * i / n);
  d += "H" + n2(z);
  for (i = n - 1; i >= 0; i--) d += "L" + pt(i % 2 ? 0 : z, h * i / n);
  d += "Z";
  var out = '<defs><clipPath id="' + u + 'c"><path d="' + d + '"/></clipPath></defs>' +
    '<path d="' + d + '" fill="' + c1 + '" opacity=".92"/><g clip-path="url(#' + u + 'c)" opacity=".75">';
  if (pat === "stripe"){
    var s = h * 0.55;
    for (var x = -h; x < w + h; x += s * 2) out += '<path d="M' + pt(x, h) + "L" + pt(x + h, 0) + "L" + pt(x + h + s, 0) + "L" + pt(x + s, h) + 'Z" fill="' + c2 + '"/>';
  } else if (pat === "dot"){
    var g = h / 2.4;
    for (var yy = g / 2, row = 0; yy < h + g; yy += g, row++)
      for (var xx = (row % 2 ? g : g / 2); xx < w; xx += g * 1.6) out += '<circle cx="' + n2(xx) + '" cy="' + n2(yy) + '" r="' + n2(g * 0.26) + '" fill="' + c2 + '"/>';
  } else if (pat === "check"){
    var c = h / 3;
    for (var cx = 0; cx < w; cx += c * 2) out += '<rect x="' + n2(cx) + '" y="0" width="' + n2(c) + '" height="' + n2(h) + '" fill="' + c2 + '" opacity=".55"/>';
    for (var cy = 0; cy < h; cy += c * 2) out += '<rect x="0" y="' + n2(cy) + '" width="' + n2(w) + '" height="' + n2(c) + '" fill="' + c2 + '" opacity=".55"/>';
  } else {
    out += '<rect x="0" y="' + n2(h * 0.12) + '" width="' + n2(w) + '" height="' + n2(h * 0.1) + '" fill="' + c2 + '" opacity=".4"/>';
  }
  return out + "</g>";
}
function pinSvg(w, h, c1, c2){
  var r = Math.min(w, h * 0.8) / 2;
  return '<path d="M' + pt(w / 2, r * 1.6) + "L" + pt(w / 2 + r * 0.12, h) + "L" + pt(w / 2 - r * 0.12, r * 1.6) + 'Z" fill="#9aa1aa"/>' +
    '<ellipse cx="' + n2(w / 2 + r * 0.15) + '" cy="' + n2(r * 1.15) + '" rx="' + n2(r * 0.9) + '" ry="' + n2(r * 0.45) + '" fill="#000" opacity=".12"/>' +
    '<circle cx="' + n2(w / 2) + '" cy="' + n2(r) + '" r="' + n2(r) + '" fill="' + c1 + '"/>' +
    '<circle cx="' + n2(w / 2 - r * 0.32) + '" cy="' + n2(r * 0.66) + '" r="' + n2(r * 0.28) + '" fill="' + c2 + '" opacity=".75"/>';
}
function ribbonSvg(w, h, c1, c2){
  function P(u, v){ return pt(u * w, v * h); }
  return '<path d="M' + P(.47, .48) + "L" + P(.3, 1) + "L" + P(.38, .9) + "L" + P(.45, .98) + "L" + P(.52, .52) + 'Z" fill="' + c1 + '"/>' +
    '<path d="M' + P(.53, .48) + "L" + P(.7, 1) + "L" + P(.62, .9) + "L" + P(.55, .98) + "L" + P(.48, .52) + 'Z" fill="' + c1 + '"/>' +
    '<path d="M' + P(.5, .45) + "C" + P(.3, .05) + " " + P(0, .05) + " " + P(.04, .4) + "C" + P(.07, .7) + " " + P(.3, .7) + " " + P(.5, .45) + 'Z" fill="' + c1 + '"/>' +
    '<path d="M' + P(.5, .45) + "C" + P(.7, .05) + " " + P(1, .05) + " " + P(.96, .4) + "C" + P(.93, .7) + " " + P(.7, .7) + " " + P(.5, .45) + 'Z" fill="' + c1 + '"/>' +
    '<path d="M' + P(.45, .4) + "C" + P(.3, .2) + " " + P(.14, .2) + " " + P(.14, .38) + 'C' + P(.15, .5) + " " + P(.3, .52) + " " + P(.45, .44) + 'Z" fill="' + c2 + '" opacity=".6"/>' +
    '<path d="M' + P(.55, .4) + "C" + P(.7, .2) + " " + P(.86, .2) + " " + P(.86, .38) + 'C' + P(.85, .5) + " " + P(.7, .52) + " " + P(.55, .44) + 'Z" fill="' + c2 + '" opacity=".6"/>' +
    '<ellipse cx="' + n2(w / 2) + '" cy="' + n2(h * .45) + '" rx="' + n2(w * .08) + '" ry="' + n2(h * .12) + '" fill="' + c1 + '" stroke="' + c2 + '" stroke-width="' + n2(Math.min(w, h) * .02) + '"/>';
}
function bannerSvg(w, h, c1, c2){
  var e = Math.min(w * 0.12, h * 0.9), f = h * 0.22, bh = h - f;
  return '<path d="M' + pt(0, f) + "H" + n2(e * 1.1) + "V" + n2(h) + "H0L" + pt(e * 0.4, f + bh / 2) + 'Z" fill="' + c2 + '"/>' +
    '<path d="M' + pt(w, f) + "H" + n2(w - e * 1.1) + "V" + n2(h) + "H" + n2(w) + "L" + pt(w - e * 0.4, f + bh / 2) + 'Z" fill="' + c2 + '"/>' +
    '<path d="M' + pt(e * 0.7, bh) + "L" + pt(e * 1.1, h) + "V" + n2(bh) + 'Z" fill="#000" opacity=".25"/>' +
    '<path d="M' + pt(w - e * 0.7, bh) + "L" + pt(w - e * 1.1, h) + "V" + n2(bh) + 'Z" fill="#000" opacity=".25"/>' +
    '<rect x="' + n2(e * 0.7) + '" y="0" width="' + n2(w - e * 1.4) + '" height="' + n2(bh) + '" rx="' + n2(bh * 0.08) + '" fill="' + c1 + '"/>' +
    '<rect x="' + n2(e * 0.7 + 2) + '" y="' + n2(bh * 0.12) + '" width="' + n2(w - e * 1.4 - 4) + '" height="' + n2(bh * 0.76) + '" fill="none" stroke="#fff" stroke-width="' + n2(Math.max(0.4, bh * 0.03)) + '" stroke-dasharray="' + n2(bh * 0.1) + " " + n2(bh * 0.07) + '" opacity=".8"/>';
}
function labelSvg(w, h, c1, c2){
  var k = h * 0.5;
  return '<path d="M' + pt(k, 0) + "H" + n2(w) + "V" + n2(h) + "H" + n2(k) + "L0," + n2(h / 2) + 'Z" fill="' + c1 + '"/>' +
    '<circle cx="' + n2(k * 0.85) + '" cy="' + n2(h / 2) + '" r="' + n2(h * 0.1) + '" fill="' + c2 + '"/>';
}
function sagCurve(w, top, sag){ return function (t){ return [w * t, top + sag * 4 * t * (1 - t)]; }; }
function garlandSvg(w, h, c1, c2){
  var fh = h * 0.72, fw = fh * 0.9, n = Math.max(3, Math.floor(w / (fw * 1.15))), sag = h * 0.22, top = h * 0.06;
  var cur = sagCurve(w, top, sag), cols = [c1, c2].concat(MULTI.filter(function (c){ return c !== c1 && c !== c2; }));
  var out = '<path d="M' + pt(0, top) + "Q" + pt(w / 2, top + sag * 2) + " " + pt(w, top) + '" fill="none" stroke="#a9774a" stroke-width="' + n2(Math.max(0.35, h * 0.025)) + '"/>';
  for (var i = 0; i < n; i++){
    var t = (i + 0.5) / n, p = cur(t), a = cur(t - 0.5 / n * 0.8), b = cur(t + 0.5 / n * 0.8);
    var lx = p[0] - fw / 2, rx = p[0] + fw / 2;
    var ly = cur(lx / w)[1], ry = cur(rx / w)[1];
    out += '<path d="M' + pt(lx, ly) + "L" + pt(rx, ry) + "L" + pt(p[0], p[1] + fh) + 'Z" fill="' + cols[i % cols.length] + '"/>';
    out += '<circle cx="' + n2(p[0]) + '" cy="' + n2(p[1] + fh * 0.32) + '" r="' + n2(fh * 0.08) + '" fill="#fff" opacity=".7"/>';
  }
  return out;
}
function garlandBallSvg(w, h, c1, c2){
  var r = h * 0.3, n = Math.max(3, Math.floor(w / (r * 3))), sag = h * 0.18, top = h * 0.1;
  var cur = sagCurve(w, top, sag), cols = [c1, c2, "#fff3b0", "#c8e6c9"];
  var out = '<path d="M' + pt(0, top) + "Q" + pt(w / 2, top + sag * 2) + " " + pt(w, top) + '" fill="none" stroke="#a9774a" stroke-width="' + n2(Math.max(0.35, h * 0.03)) + '"/>';
  for (var i = 0; i < n; i++){
    var p = cur((i + 0.5) / n);
    out += '<line x1="' + n2(p[0]) + '" y1="' + n2(p[1]) + '" x2="' + n2(p[0]) + '" y2="' + n2(p[1] + h * 0.25) + '" stroke="#a9774a" stroke-width="' + n2(Math.max(0.25, h * 0.02)) + '"/>';
    out += '<circle cx="' + n2(p[0]) + '" cy="' + n2(p[1] + h * 0.25 + r) + '" r="' + n2(r) + '" fill="' + cols[i % cols.length] + '"/>';
  }
  return out;
}
function lineDotSvg(w, h, c1, c2){
  var r = h * 0.38, n = Math.max(2, Math.floor(w / (r * 3.2))), out = "";
  for (var i = 0; i < n; i++) out += '<circle cx="' + n2(w * (i + 0.5) / n) + '" cy="' + n2(h / 2) + '" r="' + n2(r) + '" fill="' + (i % 2 ? c2 : c1) + '"/>';
  return out;
}
function lineWaveSvg(w, h, c1){
  var sw = h * 0.22, a = (h - sw) / 2, lw = h * 2.4, n = Math.max(1, Math.round(w / lw)), L = w / n, d = "M" + pt(0, h / 2);
  for (var i = 0; i < n; i++) d += "Q" + pt(L * i + L / 4, h / 2 - a * 2) + " " + pt(L * i + L / 2, h / 2) + "T" + pt(L * (i + 1), h / 2);
  return '<path d="' + d + '" fill="none" stroke="' + c1 + '" stroke-width="' + n2(sw) + '" stroke-linecap="round"/>';
}
function rowSvg(w, h, c1, c2, kind){
  var s = h, n = Math.max(2, Math.floor(w / (s * 1.5))), out = "";
  for (var i = 0; i < n; i++){
    var cx = w * (i + 0.5) / n, col = i % 2 ? c2 : c1;
    if (kind === "heart") out += '<path d="' + heartD(cx - s * 0.45, h * 0.08, s * 0.9, h * 0.84) + '" fill="' + col + '"/>';
    else if (kind === "star") out += '<path d="' + poly(starPts(cx, h * 0.54, s * 0.5, h * 0.5, 5, 0.45)) + '" fill="' + col + '"/>';
    else {
      out += '<path d="' + bumpPath(ellipsePts(cx, h / 2, s * 0.28, h * 0.28, 5, -Math.PI / 2), 0.8) + '" fill="' + c1 + '"/>' +
             '<circle cx="' + n2(cx) + '" cy="' + n2(h / 2) + '" r="' + n2(h * 0.15) + '" fill="' + c2 + '"/>';
    }
  }
  return out;
}
function footSvg(w, h, c1){
  var s = h * 0.5, n = Math.max(2, Math.floor(w / (s * 1.6))), out = "";
  for (var i = 0; i < n; i++){
    var cx = w * (i + 0.5) / n, cy = i % 2 ? h * 0.32 : h * 0.68, k = s * 0.5;
    out += '<g transform="rotate(90 ' + pt(cx, cy) + ')" fill="' + c1 + '"><ellipse cx="' + n2(cx) + '" cy="' + n2(cy + k * 0.25) + '" rx="' + n2(k * 0.55) + '" ry="' + n2(k * 0.75) + '"/>' +
      '<circle cx="' + n2(cx - k * 0.5) + '" cy="' + n2(cy - k * 0.75) + '" r="' + n2(k * 0.22) + '"/><circle cx="' + n2(cx) + '" cy="' + n2(cy - k * 0.95) + '" r="' + n2(k * 0.22) + '"/>' +
      '<circle cx="' + n2(cx + k * 0.5) + '" cy="' + n2(cy - k * 0.75) + '" r="' + n2(k * 0.22) + '"/></g>';
  }
  return out;
}
function laceSvg(w, h, c1, c2){
  var r = h * 0.45, n = Math.max(2, Math.floor(w / (r * 2))), L = w / n, d = "M" + pt(0, h * 0.1), out;
  for (var i = 0; i < n; i++) d += "A" + n2(L / 2) + " " + n2(h * 0.8) + " 0 0 0 " + pt(L * (i + 1), h * 0.1);
  d += "V0H0Z";
  out = '<path d="' + d + '" fill="' + c1 + '"/>';
  for (i = 0; i < n; i++) out += '<circle cx="' + n2(L * (i + 0.5)) + '" cy="' + n2(h * 0.38) + '" r="' + n2(h * 0.13) + '" fill="' + c2 + '"/>';
  return out;
}
function vineSvg(w, h, c1, c2){
  var lw = h * 3, n = Math.max(1, Math.round(w / lw)), L = w / n, d = "M" + pt(0, h / 2), out = "";
  for (var i = 0; i < n; i++) d += "Q" + pt(L * i + L / 4, h * 0.15) + " " + pt(L * i + L / 2, h / 2) + "T" + pt(L * (i + 1), h / 2);
  out += '<path d="' + d + '" fill="none" stroke="' + c1 + '" stroke-width="' + n2(h * 0.08) + '" stroke-linecap="round"/>';
  for (i = 0; i < n; i++){
    var x1 = L * i + L * 0.25, x2 = L * i + L * 0.75;
    out += '<ellipse cx="' + n2(x1) + '" cy="' + n2(h * 0.18) + '" rx="' + n2(h * 0.28) + '" ry="' + n2(h * 0.13) + '" fill="' + c1 + '" transform="rotate(-25 ' + pt(x1, h * 0.18) + ')"/>';
    out += '<ellipse cx="' + n2(x2) + '" cy="' + n2(h * 0.82) + '" rx="' + n2(h * 0.28) + '" ry="' + n2(h * 0.13) + '" fill="' + c1 + '" transform="rotate(-25 ' + pt(x2, h * 0.82) + ')"/>';
    out += '<path d="' + bumpPath(ellipsePts(L * (i + 0.5), h / 2, h * 0.16, h * 0.16, 5, -Math.PI / 2), 0.8) + '" fill="' + c2 + '"/>' +
           '<circle cx="' + n2(L * (i + 0.5)) + '" cy="' + n2(h / 2) + '" r="' + n2(h * 0.08) + '" fill="#f5c646"/>';
  }
  return out;
}
function frillSvg(w, h, c1, c2){
  var r = h * 0.22, n = Math.max(2, Math.round(w / (r * 2))), L = w / n, d = "M" + pt(0, r), out;
  for (var i = 0; i < n; i++) d += "A" + n2(L / 2) + " " + n2(r) + " 0 0 1 " + pt(L * (i + 1), r);
  d += "V" + n2(h - r);
  for (i = n; i > 0; i--) d += "A" + n2(L / 2) + " " + n2(r) + " 0 0 1 " + pt(L * (i - 1), h - r);
  d += "Z";
  out = '<path d="' + d + '" fill="' + c1 + '"/>';
  for (i = 0; i < n; i++) out += '<circle cx="' + n2(L * (i + 0.5)) + '" cy="' + n2(h / 2) + '" r="' + n2(h * 0.1) + '" fill="' + c2 + '" opacity=".85"/>';
  return out;
}
function sparkleSvg(w, h, c1, c2){
  var m = Math.min(w, h);
  return '<path d="' + star4D(w * 0.42, h * 0.45, m * 0.38) + '" fill="' + c1 + '"/>' +
    '<path d="' + star4D(w * 0.82, h * 0.2, m * 0.15) + '" fill="' + c2 + '"/>' +
    '<path d="' + star4D(w * 0.8, h * 0.82, m * 0.12) + '" fill="' + c1 + '"/>' +
    '<circle cx="' + n2(w * 0.12) + '" cy="' + n2(h * 0.88) + '" r="' + n2(m * 0.05) + '" fill="' + c2 + '"/>';
}
function confettiSvg(w, h, c1, c2, u){
  var R = rnd(seedOf(u)), cols = [c1, c2].concat(MULTI), n = Math.round(w * h / 90), out = "";
  for (var i = 0; i < n; i++){
    var x = R() * w, y = R() * h, s = 1.2 + R() * 2.2, col = cols[Math.floor(R() * cols.length)], a = Math.round(R() * 180);
    var k = R();
    if (k < 0.4) out += '<circle cx="' + n2(x) + '" cy="' + n2(y) + '" r="' + n2(s * 0.55) + '" fill="' + col + '"/>';
    else if (k < 0.8) out += '<rect x="' + n2(x) + '" y="' + n2(y) + '" width="' + n2(s * 1.6) + '" height="' + n2(s * 0.7) + '" fill="' + col + '" transform="rotate(' + a + " " + pt(x, y) + ')"/>';
    else out += '<path d="' + poly(starPts(x, y, s, s, 5, 0.45)) + '" fill="' + col + '"/>';
  }
  return out;
}
function rainbowSvg(w, h, c1){
  var cols = [c1, "#f0974a", "#f5c646", "#78b65a", "#5b9bd5", "#9b85c4"], cx = w / 2, R = Math.min(w / 2, h * 0.95), band = R * 0.09, out = "";
  for (var i = 0; i < cols.length; i++){
    var r = R - band * (i + 0.5);
    out += '<path d="M' + pt(cx - r, h * 0.92) + "A" + n2(r) + " " + n2(r) + " 0 0 1 " + pt(cx + r, h * 0.92) + '" fill="none" stroke="' + cols[i] + '" stroke-width="' + n2(band) + '"/>';
  }
  var cr = R * 0.17;
  [[cx - R + band * 3, h * 0.92 - cr * 0.3], [cx + R - band * 3, h * 0.92 - cr * 0.3]].forEach(function (c){
    out += '<path d="' + bumpPath(ellipsePts(c[0], c[1], cr * 1.3, cr * 0.75, 7, -Math.PI / 2), 0.7) + '" fill="#fff" stroke="#d8e2ec" stroke-width="' + n2(cr * 0.06) + '"/>';
  });
  return out;
}
function frameLaceSvg(w, h, c1, c2){
  var st = Math.max(7, Math.min(w, h) / 9), q = st * 0.5;
  var outer = bumpPath(rectPts(q, q, w - 2 * q, h - 2 * q, st), 0.55);
  var ins = st * 0.9;
  var inner = "M" + pt(ins, ins) + "H" + n2(w - ins) + "V" + n2(h - ins) + "H" + n2(ins) + "Z";
  var out = '<path d="' + outer + " " + inner + '" fill="' + c1 + '" fill-rule="evenodd"/>';
  rectPts(q, q, w - 2 * q, h - 2 * q, st).forEach(function (p, i, a){
    var b = a[(i + 1) % a.length], mx = (p[0] + b[0]) / 2, my = (p[1] + b[1]) / 2;
    var vx = mx - w / 2, vy = my - h / 2;
    var k = st * 0.12;
    out += '<circle cx="' + n2(mx - Math.sign(vx) * (Math.abs(vx) > w / 2 - st ? k : 0)) + '" cy="' + n2(my - Math.sign(vy) * (Math.abs(vy) > h / 2 - st ? k : 0)) + '" r="' + n2(st * 0.12) + '" fill="' + c2 + '"/>';
  });
  return out;
}
function frameDotsSvg(w, h, c1, c2){
  var r = Math.max(1.2, Math.min(w, h) / 40), g = r * 3.4, out = "", pts = rectPts(r * 1.5, r * 1.5, w - r * 3, h - r * 3, g);
  pts.forEach(function (p, i){ out += '<circle cx="' + n2(p[0]) + '" cy="' + n2(p[1]) + '" r="' + n2(r) + '" fill="' + (i % 2 ? c2 : c1) + '"/>'; });
  return out;
}
function frameStitchSvg(w, h, c1, c2){
  var s = Math.max(0.6, Math.min(w, h) / 120), r = Math.min(8, w / 6, h / 6), p = s * 4;
  return '<rect x="' + n2(s) + '" y="' + n2(s) + '" width="' + n2(w - 2 * s) + '" height="' + n2(h - 2 * s) + '" rx="' + n2(r) + '" fill="' + c2 + '" stroke="' + c1 + '" stroke-width="' + n2(s * 2) + '"/>' +
    '<rect x="' + n2(p) + '" y="' + n2(p) + '" width="' + n2(w - 2 * p) + '" height="' + n2(h - 2 * p) + '" rx="' + n2(Math.max(1, r - p)) + '" fill="none" stroke="' + c1 + '" stroke-width="' + n2(s * 1.2) + '" stroke-dasharray="' + n2(s * 4) + " " + n2(s * 3) + '" stroke-linecap="round"/>';
}
function frameFlowerSvg(w, h, c1, c2){
  var m = Math.min(w, h), f = m * 0.13, i2 = f * 0.9, out = '<rect x="' + n2(i2) + '" y="' + n2(i2) + '" width="' + n2(w - 2 * i2) + '" height="' + n2(h - 2 * i2) + '" rx="' + n2(f * 0.6) + '" fill="none" stroke="' + c1 + '" stroke-width="' + n2(Math.max(0.5, m * 0.012)) + '"/>';
  [[f, f], [w - f, f], [w - f, h - f], [f, h - f]].forEach(function (c){
    out += '<path d="' + bumpPath(ellipsePts(c[0], c[1], f * 0.55, f * 0.55, 5, -Math.PI / 2), 0.8) + '" fill="' + c1 + '"/>' +
      '<circle cx="' + n2(c[0]) + '" cy="' + n2(c[1]) + '" r="' + n2(f * 0.3) + '" fill="' + c2 + '"/>';
  });
  [[w / 2, i2], [w / 2, h - i2], [i2, h / 2], [w - i2, h / 2]].forEach(function (c){
    out += '<path d="' + heartD(c[0] - f * 0.3, c[1] - f * 0.27, f * 0.6, f * 0.54) + '" fill="' + c2 + '"/>';
  });
  return out;
}
function cornerSvg(w, h, c1, c2){
  function P(u, v){ return pt(u * w, v * h); }
  return '<path d="M' + P(.05, .95) + "Q" + P(.1, .25) + " " + P(.95, .05) + '" fill="none" stroke="' + c2 + '" stroke-width="' + n2(Math.min(w, h) * 0.035) + '" stroke-linecap="round"/>' +
    '<ellipse cx="' + n2(w * .2) + '" cy="' + n2(h * .55) + '" rx="' + n2(w * .1) + '" ry="' + n2(h * .05) + '" fill="' + c2 + '" transform="rotate(-60 ' + P(.2, .55) + ')"/>' +
    '<ellipse cx="' + n2(w * .55) + '" cy="' + n2(h * .2) + '" rx="' + n2(w * .1) + '" ry="' + n2(h * .05) + '" fill="' + c2 + '" transform="rotate(-20 ' + P(.55, .2) + ')"/>' +
    '<path d="' + bumpPath(ellipsePts(w * .3, h * .3, w * .14, h * .14, 5, -Math.PI / 2), 0.8) + '" fill="' + c1 + '"/>' +
    '<circle cx="' + n2(w * .3) + '" cy="' + n2(h * .3) + '" r="' + n2(Math.min(w, h) * .07) + '" fill="#f5c646"/>' +
    '<path d="' + bumpPath(ellipsePts(w * .12, h * .82, w * .07, h * .07, 5, -Math.PI / 2), 0.8) + '" fill="' + c1 + '" opacity=".8"/>' +
    '<path d="' + bumpPath(ellipsePts(w * .82, h * .12, w * .07, h * .07, 5, -Math.PI / 2), 0.8) + '" fill="' + c1 + '" opacity=".8"/>';
}

/* ---------------- 紙の大きさ ---------------- */
var PAPERS = [
  ["A3横", 420, 297], ["A3縦", 297, 420], ["A4横", 297, 210], ["A4縦", 210, 297],
  ["B4横", 364, 257], ["B4縦", 257, 364], ["B5横", 257, 182], ["B5縦", 182, 257],
  ["A5横", 210, 148], ["A5縦", 148, 210], ["はがき横", 148, 100], ["はがき縦", 100, 148]
];
var PATTERNS = {
  none:   "なし",
  dots:   "みずたま",
  grid:   "方眼",
  stripe: "しま",
  check:  "チェック",
  lines:  "ノート"
};
/** 背景のもよう。PDF（html2canvas）でも出るよう、グラデーションではなく SVG のタイルにする。
    返すのは {image, size(mm)} */
function patternTile(p, color){
  var c = color || "#f3d9e0", svg = "", t = 9;
  switch (p){
    case "dots":   t = 9;  svg = '<circle cx="2.25" cy="2.25" r=".95" fill="' + c + '"/><circle cx="6.75" cy="6.75" r=".95" fill="' + c + '"/>'; break;
    case "grid":   t = 6;  svg = '<path d="M0 0H6V.3H0ZM0 0H.3V6H0Z" fill="' + c + '"/>'; break;
    case "stripe": t = 9;  svg = '<path d="M0 0H4L0 4ZM9 0V4L4 9H0Z" fill="' + c + '"/>'; break;
    case "check":  t = 14; svg = '<rect width="7" height="14" fill="' + c + '" opacity=".5"/><rect width="14" height="7" fill="' + c + '" opacity=".5"/>'; break;
    case "lines":  t = 8;  svg = '<rect y="7.4" width="8" height=".3" fill="' + c + '"/>'; break;
    default: return null;
  }
  var src = '<svg xmlns="http://www.w3.org/2000/svg" width="' + t + 'mm" height="' + t + 'mm" viewBox="0 0 ' + t + " " + t + '">' + svg + "</svg>";
  return {image: 'url("data:image/svg+xml,' + encodeURIComponent(src) + '")', size: t};
}
