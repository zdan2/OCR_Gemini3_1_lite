/* おたより自由帳 — Googleフォーム「光の原だより 原稿提出」との連携（おたより工房から引きついだ）

   区分ごとの最新の提出を取り込み、その区分と「つないだ」文字の枠に流しこむ。
   つないだ枠は src（区分）と srcTime（どの提出を入れたか）を覚えていて、
   それより新しい提出が来たときだけ文字を差し替える。枠の位置・大きさ・字の形・わくはそのまま残る。 */

var FORM_EN = [
  {k: "園長挨拶",       limit: 540, heading: "園長より",             ill: "kodomo"},
  {k: "来月の予定",     limit: 280, heading: "来月の予定",           ill: "hoshi"},
  {k: "園からのお願い", limit: 220, heading: "園からのおねがい",     ill: "ashiato"},
  {k: "保健から",       limit: 560, heading: "ほけんだより",         ill: "usagi"},
  {k: "給食室から",     limit: 560, heading: "きゅうしょくしつより", ill: "onigiri"}
];
var FORM_CLASSES = [
  {k: "ひよこ", ill: "hiyoko"}, {k: "りす", ill: "risu"},  {k: "ばんび", ill: "banbi"},
  {k: "ほし",   ill: "hoshi"},  {k: "つき", ill: "tsuki"}, {k: "たいよう", ill: "taiyou"}
];
var FORM_AIM_LIMIT = 330;
var FORM_PART_ORDER = ["ねらい", "保育", "食事", "お知らせ", "お願い"];
var FORM_PUBLIC_URL = "https://forms.gle/u2CSq5oGtVpvfCNy5";
var FORM_EMPTY = "（まだ提出されていません）";
var FORM_LS = "otayori-free-form.v1";

var formLatest = null;    // {fetchedAt, form, sections: {区分: {time, fields}}}
var formConfigured = false, formFromKobo = false, formTimer = null, formFetching = false;
var formPrefs = {auto: 0, apply: true};

function fEn(k){ return FORM_EN.filter(function (e){ return e.k === k; })[0] || null; }
function fClass(k){ for (var i = 0; i < FORM_CLASSES.length; i++) if (FORM_CLASSES[i].k === k) return i; return -1; }
function fChars(s){ return String(s || "").replace(/\s/g, "").length; }
function fFirst(f){ for (var k in f) if (Object.prototype.hasOwnProperty.call(f, k)) return f[k]; return ""; }
function fShort(t){
  var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(t || ""));
  return m ? (+m[2]) + "/" + (+m[3]) + " " + m[4] + ":" + m[5] : String(t || "");
}
function formKubuns(){
  var ks = FORM_EN.map(function (e){ return e.k; }).concat(FORM_CLASSES.map(function (c){ return c.k; }));
  Object.keys((formLatest && formLatest.sections) || {}).forEach(function (k){ if (ks.indexOf(k) < 0) ks.push(k); });
  return ks;
}
function formLimit(k){ var en = fEn(k); return en ? en.limit : (fClass(k) >= 0 ? FORM_AIM_LIMIT : null); }
function formCount(k, sec){ return fClass(k) >= 0 ? fChars(sec.fields["ねらい"]) : fChars(sec.fields["本文"] || fFirst(sec.fields)); }

/* ---------------- 提出から、枠の文字と書式を作る ---------------- */
var SCHEDULE_LINE = /^\s*[・●○◎\-－]?\s*(?:(\d{1,2})\s*[\/／月]\s*)?(\d{1,2})\s*日?\s*(?:[（(]\s*([^）)]{1,3})\s*[）)])?\s*[:：]?\s*(.+)$/;

/** クラスの提出を、見出しと本文の組に並べる。
    「保育①の題名」は見出し、「保育①」はその見出しに付く本文（「その他の題名」と「その他」も同じ）。
    題名のない「保育②」などは本文だけ。「ねらい」「お知らせ」「お願い」は欄の名前を見出しにする。
    並びは ねらい → 保育 → 食事 → その他 → お知らせ → お願い（同じ所はフォームの順） */
function formClassParts(f){
  var keys = Object.keys(f), TITLE = "の題名";
  function rank(k){
    if (k === "ねらい") return 0;
    if (/^保育/.test(k)) return 1;
    if (/^食事/.test(k)) return 2;
    if (/^お知らせ/.test(k)) return 4;
    if (/^お願い/.test(k)) return 5;
    return 3;
  }
  var bases = [];
  keys.forEach(function (k){
    var base = k.slice(-TITLE.length) === TITLE ? k.slice(0, -TITLE.length) : k;
    if (bases.indexOf(base) < 0) bases.push(base);
  });
  return bases.map(function (base, i){ return {base: base, i: i}; })
    .sort(function (a, b){ return rank(a.base) - rank(b.base) || a.i - b.i; })
    .map(function (o){
      var title = String(f[o.base + TITLE] || "").trim().replace(/\s*\n\s*/g, " ");
      var body = String(f[o.base] || "").trim().replace(/\n\s*\n+/g, "\n");
      var plain = /^(保育|その他)/.test(o.base);   // 題名で見出しを立てる欄
      return {title: title, label: title || plain ? "" : o.base, body: body};
    })
    .filter(function (p){ return p.title || p.body; });
}

/** {text, runs}。クラスは題名と欄の名前を見出しに、予定は日付を太字にする */
function formContent(kubun, sec, color){
  var f = (sec && sec.fields) || {}, accent = color || "#e8615f";
  if (!sec) return {text: FORM_EMPTY, runs: []};
  if (fClass(kubun) >= 0){
    var parts = formClassParts(f);
    if (!parts.length) return {text: FORM_EMPTY, runs: []};
    var text = "", runs = [];
    parts.forEach(function (p){
      // 見出しは色と太字で分かるので、欄のあいだに空行は入れない（紙が限られる）
      var head = p.title ? "◆ " + p.title : (p.label ? "【" + p.label + "】" : "");
      if (head){
        runs.push({s: text.length, e: text.length + head.length, b: 1, c: accent});
        text += head + "\n";
      }
      // 紙が限られるので、欄の中の空行はつめる
      if (p.body) text += p.body + "\n";
    });
    return {text: text.replace(/\n+$/, ""), runs: runs};
  }
  var body = (f["本文"] || fFirst(f) || "").trim().replace(/\n\s*\n\s*\n+/g, "\n\n");
  if (!body) return {text: FORM_EMPTY, runs: []};
  if (kubun === "来月の予定") return formSchedule(body);
  return {text: body, runs: []};
}

/* 予定の日付（「5日（金）」「12/5（金）」「12月29日（火）～1月3日（日）」など） */
var SCHED_DATE = "(?:(?:\\d{1,2}月)?\\d{1,2}日|\\d{1,2}[/／]\\d{1,2})(?:\\s*[（(][^）)]{1,3}[）)])?";
var SCHED_HEAD = new RegExp("^\\s*[・●○◎\\-－]?\\s*(" + SCHED_DATE + "(?:\\s*[～〜~ー－-]\\s*" + SCHED_DATE + ")?)\\s*[:：]?\\s*");
var SCHED_SPLIT = new RegExp("[\\s　]+(?=" + SCHED_DATE + "\\s*(?:[～〜~ー－-]\\s*" + SCHED_DATE + "\\s*)?[^\\s　0-9０-９、,])", "g");
/** 予定を「日付　行事」の1行ずつにし、日付を赤い太字にする（見本の「今月の行事」と同じ見た目）。
    1行に続けて書かれた予定は、日付の前で分ける。日付のない行（※休園日・体操指導 など）はそのまま */
function formSchedule(body){
  var lines = [];
  body.split("\n").forEach(function (line){
    line.split(SCHED_SPLIT).forEach(function (part){ if (part.trim()) lines.push(part.trim()); });
  });
  var text = "", runs = [];
  lines.forEach(function (line, n){
    if (n) text += "\n";
    var m = SCHED_HEAD.exec(line);
    if (m){
      // かっこは全角にそろえる
      var date = m[1].replace(/\s+/g, "").replace(/\(/g, "（").replace(/\)/g, "）").replace(/[〜~ー－-]/g, "～");
      var label = line.slice(m[0].length).trim();
      runs.push({s: text.length, e: text.length + date.length, b: 1, c: "#e8615f"});
      text += date + (label ? "　" + label : "");
    } else text += line;
  });
  return {text: text, runs: runs};
}

/** 新しい提出のある、つないだ枠だけ差し替える。差し替えた区分の一覧を返す */
function formApply(force){
  if (!formLatest) return [];
  var changed = [];
  doc.pages.forEach(function (p){
    p.els.forEach(function (e){
      if (e.type !== "text" || !e.src) return;
      var sec = formLatest.sections[e.src];
      if (!sec || (!force && e.srcTime && sec.time <= e.srcTime)) return;
      fillFromForm(e, sec);
      if (changed.indexOf(e.src) < 0) changed.push(e.src);
    });
  });
  if (changed.length){ commit(); updateMoveable(); }
  return changed;
}
function fillFromForm(e, sec){
  var c = formContent(e.src, sec, e.srcColor);
  if (editingId === e.id) endEdit();
  e.text = c.text; e.runs = c.runs; e.srcTime = sec ? sec.time : "";
  var d = domOf(e.id);
  if (d){ d.querySelector(".tx").innerHTML = textHtml(e.text, e.runs); layoutText(d, e); }
}
/** 文字の枠を区分につなぐ（空文字で外す）。提出があればすぐ入れる */
function formBind(el, kubun){
  if (!kubun){ delete el.src; delete el.srcTime; return; }
  el.src = kubun; el.srcTime = "";
  var sec = formLatest && formLatest.sections[kubun];
  if (sec) fillFromForm(el, sec);
}
function boundEls(kubun){
  var out = [];
  doc.pages.forEach(function (p){ p.els.forEach(function (e){ if (e.type === "text" && e.src === kubun) out.push(e); }); });
  return out;
}

/* ---------------- 紙に置く・紙面を作る ---------------- */
function formSeason(){
  var d = new Date(), m = d.getMonth() + 1;
  if (d.getDate() >= 15) m = m % 12 + 1;   // 月の後半に作るのは翌月号
  return m >= 3 && m <= 5 ? "haru" : m === 6 ? "tsuyu" : m <= 8 && m >= 7 ? "natsu" : m >= 9 && m <= 11 ? "aki" : "fuyu";
}
function formIssue(){
  var d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1;
  if (d.getDate() >= 15){ m++; if (m > 12){ m = 1; y++; } }
  return {y: y, m: m};
}
function formPalette(){
  return PALETTES[{haru: "sakura", tsuyu: "ajisai", natsu: "himawari", aki: "momiji", fuyu: "yuki"}[formSeason()]] || PALETTES.sakura;
}
/** 区分ひとつ分のかたまり（見出し・イラスト・本文）を作る。x,y,w,h は mm */
function formBlock(kubun, x, y, w, h, i){
  var pal = formPalette(), en = fEn(kubun), ci = fClass(kubun);
  var heading = en ? en.heading : (ci >= 0 ? kubun + "ぐみ" : kubun);
  var ill = en ? en.ill : (ci >= 0 ? FORM_CLASSES[ci].ill : "hoshi");
  var cols = [pal.accent, pal.accent2, pal.accent3], col = cols[i % 3];
  var g = uid("g"), hh = 12;
  var els = [];
  if (kubun === "来月の予定"){
    // 見本の「今月の行事」と同じ形：見出し・★の列・わくのない一覧（日付は赤い太字）
    els.push(makeEl("text", {text: heading, font: "mochiy", size: 22, color: "#44689e", x: x, y: y, w: w, h: 11, lh: 1.3, g: g}));
    els.push(makeEl("deco", {kind: "line_star", x: x, y: y + 12, w: Math.min(w, 120), h: 7, g: g}));
    var list = makeEl("text", {text: FORM_EMPTY, font: "maru", size: 12, lh: 1.9, x: x, y: y + 22, w: w, h: Math.max(20, h - 22),
      autoH: false, pad: 1, g: g});
    list.srcColor = "#e8615f";
    formBind(list, kubun);
    els.push(list);
    return els;
  }
  if (window.ILL && ILL[ill]) els.push(makeEl("illust", {key: ill, x: x, y: y, w: hh, h: hh, g: g}));
  els.push(makeEl("text", {text: heading, font: "mochiy", size: 15, color: col, x: x + hh + 2, y: y + 1.5, w: w - hh - 2, h: 10, lh: 1.3, g: g}));
  var body = makeEl("text", {text: FORM_EMPTY, font: "maru", size: 10.5, lh: ci >= 0 ? 1.5 : 1.65, x: x, y: y + hh + 1, w: w, h: Math.max(20, h - hh - 1),
    autoH: false, pad: 4, g: g,
    frame: {kind: "round", fill: pal.cards[i % pal.cards.length], stroke: pal.rule, sw: 0.6, dash: i % 2 ? "dash" : "solid", radius: 4}});
  body.srcColor = col;
  formBind(body, kubun);
  els.push(body);
  return els;
}
/** えらんだ区分を、いま見ているページのまんなかに置く */
function formPlace(kubun){
  var page = currentPage(), c = visibleCenter(page), w = 110, h = 90;
  var i = formKubuns().indexOf(kubun);
  var els = formBlock(kubun, r1(c.x - w / 2), r1(c.y - h / 2), w, h, Math.max(0, i));
  els.forEach(function (e){ page.els.push(e); mountEl(page, e); });
  // 予定は行数が決まっているので、あふれたら枠を行数に合わせてのばす（紙の下に出るなら上へずらす）
  els.forEach(function (e){
    var d = domOf(e.id);
    if (e.type !== "text" || e.src !== "来月の予定" || !d || !d.classList.contains("over")) return;
    e.autoH = true; layoutText(d, e);
    var over = e.y + e.h - (doc.paper.h - 10);
    if (over > 0) els.forEach(function (x){ x.y = r1(Math.max(10, x.y - over)); placeEl(domOf(x.id), x); });
  });
  commit(); setSel(els.map(function (e){ return e.id; }));
}
/** 光の原だよりの2ページを、いま取り込んである提出から組む（紙の大きさに合わせてのばす） */
function formBuildPages(){
  var pal = formPalette(), iss = formIssue(), W = doc.paper.w, H = doc.paper.h, kx = W / 420, ky = H / 297;
  function sc(els){ els.forEach(function (e){ e.x = r1(e.x * kx); e.y = r1(e.y * ky); e.w = r1(e.w * kx); e.h = r1(e.h * ky); }); return els; }
  var bg = {color: "#fffdf8", pattern: "dots", pc: pal.tint2};
  var p1 = newPage(), p2 = newPage();
  p1.bg = clone(bg); p2.bg = clone(bg);
  var t = [];
  t.push(makeEl("deco", {kind: "garland", x: 8, y: 2, w: 404, h: 22, c1: pal.accent, c2: pal.accent2}));
  t.push(makeEl("deco", {kind: "banner", x: 110, y: 14, w: 200, h: 32, c1: pal.accent, c2: pal.accent3}));
  t.push(makeEl("text", {text: "光の原だより", font: "pop", size: 30, color: "#ffffff", x: 125, y: 15, w: 170, h: 19, autoH: false, align: "center", valign: "middle", lh: 1.1}));
  t.push(makeEl("text", {text: iss.y + "年" + iss.m + "月号　" + iss.m + "月の園のようすをお届けします", font: "maru", size: 10, color: pal.accent, x: 110, y: 46, w: 200, h: 6, align: "center", lh: 1.3}));
  var season = (window.SEASON_SETS && SEASON_SETS[formSeason()]) || [];
  if (season[0] && ILL[season[0]]) t.push(makeEl("illust", {key: season[0], x: 40, y: 20, w: 30, h: 30, r: -8}));
  if (season[1] && ILL[season[1]]) t.push(makeEl("illust", {key: season[1], x: 350, y: 20, w: 30, h: 30, r: 8}));
  t.push(makeEl("deco", {kind: "sparkle", x: 76, y: 22, w: 14, h: 14, c1: pal.accent2}));
  p1.els = sc(t);
  // 上限の字数でつりあうように：540+220 ／ 560+予定 ／ 560
  var top = 56, bottom = 280, gap = 7, colGap = 8, left = 12;
  var cols = [[1.05, [["園長挨拶", 540], ["園からのお願い", 220]]], [1.22, [["保健から", 560], ["来月の予定", 520]]], [0.83, [["給食室から", 560]]]];
  var total = cols.reduce(function (a, c){ return a + c[0]; }, 0), avail = 420 - left * 2 - colGap * (cols.length - 1), x = left, n = 0;
  cols.forEach(function (c){
    var w = avail * c[0] / total, sum = c[1].reduce(function (a, b){ return a + b[1]; }, 0);
    var free = bottom - top - gap * (c[1].length - 1), y = top;
    c[1].forEach(function (b){
      var h = free * b[1] / sum;
      p1.els = p1.els.concat(sc(formBlock(b[0], x, y, w, h, n++)));
      y += h + gap;
    });
    x += w + colGap;
  });
  p1.els = p1.els.concat(sc([makeEl("deco", {kind: "line_foot", x: 20, y: 284, w: 380, h: 9, c1: pal.accent2})]));
  var t2 = [];
  t2.push(makeEl("deco", {kind: "frill", x: 0, y: 6, w: 420, h: 14, c1: pal.tint2, c2: "#ffffff"}));
  t2.push(makeEl("text", {text: "クラスだより", font: "pop", size: 24, color: pal.accent, x: 140, y: 18, w: 140, h: 14, align: "center", lh: 1.2}));
  if (season[2] && ILL[season[2]]) t2.push(makeEl("illust", {key: season[2], x: 112, y: 16, w: 22, h: 22}));
  if (season[3] && ILL[season[3]]) t2.push(makeEl("illust", {key: season[3], x: 286, y: 16, w: 22, h: 22}));
  p2.els = sc(t2);
  var cw = (420 - left * 2 - colGap * 2) / 3, rh = (bottom - 42 - gap) / 2;
  FORM_CLASSES.forEach(function (c, i){
    var col = Math.floor(i / 2), row = i % 2;
    p2.els = p2.els.concat(sc(formBlock(c.k, left + col * (cw + colGap), 42 + row * (rh + gap), cw, rh, i)));
  });
  p2.els = p2.els.concat(sc([makeEl("deco", {kind: "line_flower", x: 20, y: 284, w: 380, h: 8, c1: pal.accent, c2: pal.accent2})]));
  return [p1, p2];
}

/** あふれる枠は、字を 0.5pt ずつ小さくして収める（8pt まで） */
function formShrink(e){
  var d = domOf(e.id); if (!d) return;
  // 先に行間をつめ（1.5 まで）、それでもあふれるときだけ字を小さくする（8pt まで）
  while (d.classList.contains("over") && e.lh > 1.5){ e.lh = Math.round((e.lh - 0.1) * 10) / 10; styleText(d, e); }
  while (d.classList.contains("over") && e.size > 8){ e.size = Math.round((e.size - 0.5) * 10) / 10; styleText(d, e); }
}

/* ---------------- 提出の状況 ---------------- */
function formPills(k, sec){
  var out = [], els = boundEls(k);
  if (!sec) out.push('<span class="pill no">未提出</span>');
  else {
    var lim = formLimit(k), n = formCount(k, sec);
    if (lim && n > lim) out.push('<span class="pill over">' + (n - lim) + "字オーバー</span>");
    var t = new Date(sec.time);
    if (!isNaN(t) && Date.now() - t.getTime() > 35 * 864e5) out.push('<span class="pill old">前の号かも</span>');
  }
  if (!els.length) out.push('<span class="pill no">紙面になし</span>');
  else if (sec && els.some(function (e){ return !e.srcTime || sec.time > e.srcTime; })) out.push('<span class="pill new">未反映</span>');
  else if (sec) out.push('<span class="pill ok">反映済み</span>');
  return out.join(" ");
}
function formRender(){
  var box = $("f-table"); if (!box) return;
  var S = (formLatest && formLatest.sections) || {};
  function row(k){
    var sec = S[k], lim = formLimit(k);
    return '<tr><td><b>' + esc(k) + '</b><div class="sub">' + (sec ? esc(fShort(sec.time)) + "　" + formCount(k, sec) + (lim ? "／" + lim + "字" : "字") : "—") + "</div>" +
      '<div class="pills">' + formPills(k, sec) + "</div></td>" +
      '<td class="acts"><button type="button" class="btn sm" data-fplace="' + esc(k) + '" title="見出し・イラスト・本文の枠をまとめて置きます">紙に置く</button></td></tr>';
  }
  var h = '<tr class="grp"><td colspan="2">園から</td></tr>';
  FORM_EN.forEach(function (e){ h += row(e.k); });
  h += '<tr class="grp"><td colspan="2">クラス</td></tr>';
  FORM_CLASSES.forEach(function (c){ h += row(c.k); });
  var extra = Object.keys(S).filter(function (k){ return !fEn(k) && fClass(k) < 0; });
  if (extra.length){ h += '<tr class="grp"><td colspan="2">そのほか</td></tr>'; extra.forEach(function (k){ h += row(k); }); }
  box.innerHTML = h;
  $("f-fetched").textContent = formLatest
    ? "取り込み " + fShort(formLatest.fetchedAt) + "　提出あり " + formKubuns().slice(0, FORM_EN.length + FORM_CLASSES.length).filter(function (k){ return S[k]; }).length + "／" + (FORM_EN.length + FORM_CLASSES.length) + " 区分"
    : (formConfigured ? "まだ取り込んでいません。" : "");
}
function formShowConfig(f){
  formConfigured = !!(f && f.configured); formFromKobo = !!(f && f.fromKobo);
  $("f-current").textContent = formConfigured ? (formFromKobo ? "おたより工房の設定を使っています：" : "設定済み：") + f.url : "まだ設定されていません。";
  formSetTimer(); formRender();
}
async function formFetch(silent){
  if (formFetching) return;
  if (!formConfigured){ if (!silent) toast("先に取り込み先の URL を設定してください。"); return; }
  formFetching = true;
  var b = $("f-fetch"); b.disabled = true; b.textContent = "取り込んでいます…";
  try {
    formLatest = await api("/api/form/fetch", {});
    var linked = doc.pages.some(function (p){ return p.els.some(function (e){ return e.src; }); });
    var changed = formPrefs.apply ? formApply() : [];
    formRender(); renderPanel();
    var got = Object.keys(formLatest.sections || {}).length;
    if (changed.length) toast("新しい提出を紙面に入れました：" + changed.join("、"), 4000);
    else if (!silent && !linked) toast("取り込みました（提出あり " + got + " 区分）。「紙に置く」か「この内容で紙面を作る」で紙面に入ります。", 5000);
    else if (!silent) toast("最新を取り込みました。紙面に入れる新しい提出はありませんでした。");
  } catch (e){
    if (!silent) toast(e.message, 5000);
    $("f-fetched").textContent = "取り込めませんでした：" + e.message;
  } finally {
    formFetching = false; b.disabled = false; b.textContent = "最新を取り込む";
  }
}
function formSetTimer(){
  clearInterval(formTimer); formTimer = null;
  if (formPrefs.auto > 0 && formConfigured) formTimer = setInterval(function (){ formFetch(true); }, formPrefs.auto * 60000);
}
function formRemindText(){
  var S = (formLatest && formLatest.sections) || {}, iss = formIssue();
  var missing = [], old = [], over = [];
  FORM_EN.map(function (e){ return e.k; }).concat(FORM_CLASSES.map(function (c){ return c.k; })).forEach(function (k){
    var sec = S[k];
    if (!sec){ missing.push(k); return; }
    var t = new Date(sec.time);
    if (!isNaN(t) && Date.now() - t.getTime() > 35 * 864e5) old.push(k);
    var lim = formLimit(k), n = formCount(k, sec);
    if (lim && n > lim) over.push(k + "（" + (n - lim) + "字オーバー）");
  });
  if (!missing.length && !old.length && !over.length) return "";
  var due = $("f-due").value.trim();
  var lines = ["【光の原だより " + iss.y + "年" + iss.m + "月号　原稿のおねがい】", "いつもありがとうございます。", ""];
  if (missing.length) lines.push("まだ提出がない区分：" + missing.join("・"));
  if (old.length) lines.push("前の号の原稿のままの区分：" + old.join("・"));
  if (over.length) lines.push("字数をこえている区分：" + over.join("・") + "　上限までに縮めて、出し直しをお願いします。");
  lines.push("");
  lines.push((due ? due + "までに、" : "") + "下のフォームから提出してください。出し直すときは、もう一度送れば新しい方に入れかわります。");
  lines.push(FORM_PUBLIC_URL);
  return lines.join("\n");
}

/* ---------------- 画面 ---------------- */
function initForm(){
  try { var v = JSON.parse(localStorage.getItem(FORM_LS) || "{}"); formPrefs.auto = +v.auto || 0; formPrefs.apply = v.apply !== false; } catch (e){}
  function savePrefs(){ try { localStorage.setItem(FORM_LS, JSON.stringify(formPrefs)); } catch (e){} }
  $("f-apply").checked = formPrefs.apply;
  $("f-auto").value = String(formPrefs.auto);
  $("f-save").addEventListener("click", async function (){
    try {
      var r = await api("/api/form/config", {url: $("f-url").value.trim()});
      $("f-url").value = ""; formShowConfig(r);
      toast(r.configured ? "取り込み先を設定しました。" : "取り込み先を外しました。");
      if (r.configured) formFetch(false);
    } catch (e){ toast(e.message, 5000); }
  });
  $("f-fetch").addEventListener("click", function (){ formFetch(false); });
  $("f-build").addEventListener("click", function (){
    var b = this;
    if (b.dataset.armed !== "1"){
      b.dataset.armed = "1"; b.textContent = "ページを2枚足します。もう一度押す";
      setTimeout(function (){ b.dataset.armed = ""; b.textContent = "この内容で紙面を作る"; }, 4500);
      return;
    }
    b.dataset.armed = ""; b.textContent = "この内容で紙面を作る";
    if (editingId) endEdit();
    setSel([]);
    var pages = formBuildPages();
    // まっさらな1ページだけなら置きかえ、そうでなければ後ろに足す
    if (doc.pages.length === 1 && !doc.pages[0].els.length) doc.pages = pages; else doc.pages = doc.pages.concat(pages);
    curPageId = pages[0].id;
    renderAll();
    pages.forEach(function (p){ p.els.forEach(function (e){ if (e.src) formShrink(e); }); });
    commit(); renderPanel(); formRender();
    var w = document.querySelector('.pagewrap[data-page="' + pages[0].id + '"]'); if (w) w.scrollIntoView({behavior: "smooth"});
    toast(formLatest ? "光の原だよりを2ページ組みました。「もどす」で取り消せます。" : "まだ取り込んでいないので、空の枠で組みました。取り込むと中身が入ります。", 4500);
  });
  $("f-apply").addEventListener("change", function (){
    formPrefs.apply = this.checked; savePrefs();
    if (formPrefs.apply){ var c = formApply(); formRender(); if (c.length) toast("紙面に入れました：" + c.join("、")); }
  });
  $("f-auto").addEventListener("change", function (){ formPrefs.auto = +this.value || 0; savePrefs(); formSetTimer(); });
  $("f-table").addEventListener("click", function (e){
    var b = e.target.closest("button[data-fplace]"); if (!b) return;
    if (editingId) endEdit();
    formPlace(b.getAttribute("data-fplace")); formRender();
  });
  $("f-remind").addEventListener("click", function (){
    if (!formLatest){ toast("先に「最新を取り込む」を押してください。"); return; }
    var text = formRemindText();
    if (!text){ toast("全部の区分がそろっています。おねがいする区分はありません。"); return; }
    $("f-remind-out").value = text; $("f-remind-out").hidden = false; $("f-remind-copy").hidden = false;
  });
  $("f-remind-copy").addEventListener("click", function (){
    var btn = this, out = $("f-remind-out");
    navigator.clipboard.writeText(out.value).then(
      function (){ btn.textContent = "コピーしました"; setTimeout(function (){ btn.textContent = "コピー"; }, 1600); },
      function (){ out.select(); toast("選択しました。Ctrl+C でコピーしてください。"); });
  });
  document.querySelector('#addtabs [data-tab="form"]').addEventListener("click", formRender);
}
/** 右の設定（文字の枠）に出す、フォームとのつながり */
function formPanelHtml(e){
  var opts = '<option value="">つながない</option>' + formKubuns().map(function (k){
    return '<option value="' + esc(k) + '"' + (e.src === k ? " selected" : "") + ">" + esc(k) + "</option>";
  }).join("");
  var sec = e.src && formLatest && formLatest.sections[e.src];
  var note = !e.src ? "区分を選ぶと、その区分の新しい提出がこの枠に入るようになります。" :
    !formLatest ? "まだ取り込んでいません。左の「フォーム」で取り込むと入ります。" :
    !sec ? "この区分はまだ提出がありません。" :
    (e.srcTime && sec.time <= e.srcTime ? fShort(e.srcTime) + " の提出が入っています。次の提出が来るまで、手直しはそのまま残ります。" : "新しい提出があります。");
  var lim = e.src && formLimit(e.src);
  return sec ? '<label class="fld"><span>区分</span><select id="f-bind">' + opts + "</select></label>" +
      '<p class="hint">' + note + (lim ? "（上限 " + lim + " 字）" : "") + "</p>" +
      '<div class="row"><button class="btn sm" type="button" id="f-refill">提出の文にもどす</button></div>'
    : '<label class="fld"><span>区分</span><select id="f-bind">' + opts + "</select></label>" + '<p class="hint">' + note + "</p>";
}
