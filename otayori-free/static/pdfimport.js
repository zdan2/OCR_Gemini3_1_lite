/* おたより自由帳 — PDF を取り込んで紙面にする

   PDF の1ページを、自由帳の1ページにする。2通り。
   - そのまま：ページをカラーの絵にして、紙いっぱいに置く（鍵をかけた背景）。文字も絵の一部になる
   - 文字を動かせるように：文字をのぞいた絵を背景にし、PDF の中の文字は「文字の枠」にして上に置く。
     字の色は、もとの絵のその場所の色から拾う。字の形は自由帳のものに置きかわる。
     スキャンした PDF（文字が絵になっているもの）は、文字を取り出せないので「そのまま」と同じになる。
   pdf.js は使うときだけ CDN から読む。 */

var PDFJS_VER = "3.11.174";
var PDF_DPI = 170, PDF_MAX_PAGES = 30;
var pdfjsReady = null;

function loadPdfJs(){
  if (pdfjsReady) return pdfjsReady;
  pdfjsReady = new Promise(function (ok, ng){
    var s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/" + PDFJS_VER + "/pdf.min.js";
    s.onload = function (){
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/" + PDFJS_VER + "/pdf.worker.min.js";
      ok(window.pdfjsLib);
    };
    s.onerror = function (){ pdfjsReady = null; ng(new Error("PDF を読む部品が読みこめませんでした。インターネットにつながっているか確かめてください。")); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}

/** PDF のページを、紙（mm）の中にはみ出さないよう、まんなかに置く位置 */
function pdfFit(pw, ph){
  var W = doc.paper.w, H = doc.paper.h, k = Math.min(W / pw, H / ph);
  return {x: (W - pw * k) / 2, y: (H - ph * k) / 2, w: pw * k, h: ph * k, k: k};
}
/** 文字を描かないようにして描く（横書きの文字だけ。たて書きや回った文字は絵のまま残す） */
function renderPage(page, viewport, withText){
  var c = document.createElement("canvas");
  c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
  var ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
  if (!withText){
    var fill = ctx.fillText, stroke = ctx.strokeText;
    function upright(){ var m = ctx.getTransform(); return Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6; }
    ctx.fillText = function (){ if (!upright()) return fill.apply(ctx, arguments); };
    ctx.strokeText = function (){ if (!upright()) return stroke.apply(ctx, arguments); };
  }
  return page.render({canvasContext: ctx, viewport: viewport}).promise.then(function (){ return c; });
}
/** 文字のかたまりを作る。行（同じ高さ・となり合う）→ 段落（同じ大きさ・左がそろう・行のあいだがせまい） */
function pdfBlocks(items, viewport){
  var U = window.pdfjsLib.Util, list = [];
  items.forEach(function (it){
    if (!it.str || !it.str.trim()) return;
    var t = U.transform(viewport.transform, it.transform);
    if (Math.abs(t[1]) > 1e-3 || Math.abs(t[2]) > 1e-3) return;   // 回った文字・たて書きは絵に残してある
    var h = Math.hypot(t[2], t[3]);
    if (h < 2) return;
    list.push({s: it.str, x: t[4], y: t[5] - h, h: h, w: it.width * viewport.scale});
  });
  list.sort(function (a, b){ return a.y - b.y || a.x - b.x; });
  var lines = [];
  list.forEach(function (it){
    var ln = null;
    for (var i = lines.length - 1; i >= 0 && i >= lines.length - 6; i--){
      var L = lines[i];
      if (Math.abs(L.y - it.y) < L.h * 0.45 && Math.abs(L.h - it.h) < L.h * 0.25 && it.x - (L.x + L.w) < L.h * 2.2 && it.x > L.x - L.h){ ln = L; break; }
    }
    if (!ln){ lines.push({x: it.x, y: it.y, h: it.h, w: it.w, s: it.s}); return; }
    var gap = it.x - (ln.x + ln.w);
    ln.s += (gap > ln.h * 0.6 && /[A-Za-z0-9]$/.test(ln.s) ? " " : "") + it.s;
    ln.w = Math.max(ln.x + ln.w, it.x + it.w) - ln.x;
  });
  lines.sort(function (a, b){ return a.y - b.y || a.x - b.x; });
  var blocks = [];
  lines.forEach(function (L){
    var b = null;
    for (var i = blocks.length - 1; i >= 0; i--){
      var B = blocks[i], last = B.lines[B.lines.length - 1];
      var pitch = L.y - last.y;
      if (Math.abs(B.h - L.h) < B.h * 0.18 && Math.abs(B.x - L.x) < B.h * 1.6 && pitch > 0 && pitch < B.h * 2.1){ b = B; break; }
    }
    if (!b){ blocks.push({x: L.x, y: L.y, h: L.h, w: L.w, lines: [L]}); return; }
    b.lines.push(L);
    b.x = Math.min(b.x, L.x);
    b.w = Math.max(b.x + b.w, L.x + L.w) - b.x;
  });
  blocks.forEach(function (B){
    var first = B.lines[0], last = B.lines[B.lines.length - 1];
    B.bottom = last.y + last.h;
    B.pitch = B.lines.length > 1 ? (last.y - first.y) / (B.lines.length - 1) : B.h * 1.4;
    B.text = pdfFixChars(B.lines.map(function (l){ return l.s; }).join("\n"));
  });
  return blocks;
}
/** PDF によっては「月」「子」「見」などが、見た目が同じ部首の記号（U+2E80〜2FDF）で入っている。ふつうの漢字にもどす */
function pdfFixChars(t){
  return t.replace(/[⺀-⿟豈-﫿]/g, function (c){ return c.normalize("NFKC"); });
}
/** もとの絵の、その文字の場所から字の色を拾う（いちばん多い色を背景とみなし、それから遠い色で多いもの） */
function pdfColor(canvas, B){
  var x = Math.max(0, Math.floor(B.x)), y = Math.max(0, Math.floor(B.y)), w = Math.min(canvas.width - x, Math.ceil(B.w)), h = Math.min(canvas.height - y, Math.ceil(B.bottom - B.y));
  if (w < 2 || h < 2) return "#3d4652";
  var d = canvas.getContext("2d").getImageData(x, y, w, h).data, count = {}, i, k, best = null, bn = 0;
  var step = Math.max(1, Math.floor(w * h / 20000)) * 4;
  for (i = 0; i < d.length; i += step){
    k = (d[i] >> 4) + "," + (d[i + 1] >> 4) + "," + (d[i + 2] >> 4);
    count[k] = (count[k] || 0) + 1;
  }
  for (k in count) if (count[k] > bn){ bn = count[k]; best = k; }
  var bg = best.split(",").map(function (v){ return v * 16 + 8; }), ink = null, inkN = 0;
  for (k in count){
    var c = k.split(",").map(function (v){ return v * 16 + 8; });
    var dist = Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
    // 細い字はふちのぼやけた色が多くなるので、背景から遠い（＝芯の）色ほど重くみる
    var score = count[k] * dist * dist;
    if (dist > 120 && score > inkN){ inkN = score; ink = c; }
  }
  if (!ink) return "#3d4652";
  return "#" + ink.map(function (v){ return ("0" + Math.min(255, v).toString(16)).slice(-2); }).join("");
}

async function importPdf(file, opt){
  opt = opt || {};
  var lib = await loadPdfJs();
  var data = new Uint8Array(await file.arrayBuffer());
  var pdf = await lib.getDocument({data: data,
    // 日本語の PDF（CID フォント）を読むための対応表と、標準の字の形
    cMapUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VER + "/cmaps/", cMapPacked: true,
    standardFontDataUrl: "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VER + "/standard_fonts/"}).promise;
  var n = Math.min(pdf.numPages, PDF_MAX_PAGES), base = currentPage(), at = doc.pages.indexOf(base), made = [], texts = 0;
  var first = await pdf.getPage(1), v1 = first.getViewport({scale: 1});
  if (opt.fitPaper){
    var pw = v1.width / 72 * 25.4, ph = v1.height / 72 * 25.4;
    var near = PAPERS.filter(function (p){ return Math.abs(p[1] - pw) < 3 && Math.abs(p[2] - ph) < 3; })[0];
    doc.paper = near ? {name: near[0], w: near[1], h: near[2]} : {name: "じぶんで決める", w: Math.round(pw), h: Math.round(ph)};
  }
  var ov = $("overlay"), bar = $("ov-bar");
  ov.hidden = false;
  try {
    for (var i = 1; i <= n; i++){
      $("ov-text").textContent = "PDF の " + i + " / " + n + " ページ目を取り込んでいます…";
      bar.style.width = (5 + 90 * (i - 1) / n) + "%";
      await raf2();
      var page = i === 1 ? first : await pdf.getPage(i);
      var v0 = page.getViewport({scale: 1}), pw2 = v0.width / 72 * 25.4, ph2 = v0.height / 72 * 25.4;
      var fit = pdfFit(pw2, ph2);
      var scale = Math.min(4, (fit.w / 25.4 * PDF_DPI) / v0.width);
      var vp = page.getViewport({scale: scale});
      var full = await renderPage(page, vp, true);
      var p = newPage(); p.bg = {color: "#ffffff", pattern: "none", pc: "#f6dfe5"};
      var bgCanvas = full, blocks = [];
      if (opt.mode === "text"){
        var tc = await page.getTextContent();
        blocks = pdfBlocks(tc.items, vp);
        if (blocks.length) bgCanvas = await renderPage(page, vp, false);
      }
      var aid = uid("a");
      doc.assets[aid] = bgCanvas.toDataURL("image/jpeg", 0.9);
      p.els.push(makeEl("photo", {asset: aid, x: r1(fit.x), y: r1(fit.y), w: r1(fit.w), h: r1(fit.h), fit: "cover", lock: true}));
      var mmPerPx = fit.w / vp.width;
      blocks.forEach(function (B){
        var hmm = B.h * mmPerPx, size = Math.max(5, Math.round(hmm / 0.3528 * 10) / 10);
        p.els.push(makeEl("text", {
          text: B.text, font: opt.font || "maru", size: size, color: pdfColor(full, B),
          lh: Math.max(1, Math.min(2.6, B.pitch / B.h)), pad: 0.5, autoH: false,
          x: r1(fit.x + B.x * mmPerPx - 0.5), y: r1(fit.y + B.y * mmPerPx - hmm * 0.12 - 0.5),
          w: r1(B.w * mmPerPx * 1.06 + 2), h: r1((B.bottom - B.y) * mmPerPx + hmm * 0.35 + 1)
        }));
        texts++;
      });
      full.width = full.height = 0; if (bgCanvas !== full){ bgCanvas.width = bgCanvas.height = 0; }
      doc.pages.splice(at + made.length + 1, 0, p);
      made.push(p);
    }
    bar.style.width = "98%";
    setSel([]);
    renderAll();
    // 字の形が変わってあふれた枠は、字を少しずつ小さくする（もとの大きさの 7 割まで）
    made.forEach(function (p){ p.els.forEach(function (e){
      if (e.type !== "text") return;
      var d = domOf(e.id), min = e.size * 0.7;
      while (d && d.classList.contains("over") && e.size > min){ e.size = Math.round((e.size - 0.5) * 10) / 10; styleText(d, e); }
    }); });
    commit(); curPageId = made[0].id; renderPanel();
    var w = document.querySelector('.pagewrap[data-page="' + made[0].id + '"]');
    if (w) w.scrollIntoView({behavior: "smooth", block: "start"});
    var msg = "PDF を " + made.length + " ページ取り込みました。" + (pdf.numPages > n ? "（" + PDF_MAX_PAGES + " ページまで）" : "");
    if (opt.mode === "text") msg += texts ? "文字の枠 " + texts + " こ。背景の絵は鍵をかけてあります（ダブルクリックでえらべます）。" : "文字を取り出せなかったので（スキャンした PDF など）、絵として入れました。";
    toast(msg, 6000);
  } finally {
    ov.hidden = true; bar.style.width = "0%";
  }
}

function importPdfFile(f){
  var mode = (document.querySelector('input[name="pdfmode"]:checked') || {}).value || "text";
  if (editingId) endEdit();
  importPdf(f, {mode: mode, fitPaper: $("pdf-fit").checked}).then(function (){ if ($("pdf-fit").checked) fitZoom(); })
    .catch(function (e){ toast("PDF を取り込めませんでした。" + (e && e.message ? "（" + e.message + "）" : ""), 6000); console.error(e); });
}
function initPdfImport(){
  $("pdf-pick").addEventListener("click", function (){ $("file-pdf").click(); });
  $("file-pdf").addEventListener("change", function (){ var f = this.files && this.files[0]; this.value = ""; if (f) importPdfFile(f); });
}
