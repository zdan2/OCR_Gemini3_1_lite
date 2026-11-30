/* おたより自由帳 — まとめて貼りつけ

   ひとつずつコピーして貼るかわりに、まとめて貼ってから見出しと本文に分けて並べる。
   - スプレッドシート（フォームの回答のシート）を、見出しの行ごとコピーして貼ると、
     クラス・区分ごとのかたまり（見出し・イラスト・本文）にして並べる（フォームの取り込みと同じ並べ方）
   - ふつうの文章は、見出しらしい行（【ねらい】・■行事・「保育①の題名」などの短い行）で区切って並べる
   - 「AIに並べてもらう」は、文は書きかえずに、見出しと本文に分けて空いた所へ置いてもらう */

/** スプレッドシートからコピーした文字（タブ区切り。改行をふくむセルは "…" でかこまれる）を表にする */
function parseTsv(text){
  var rows = [], row = [], cell = "", q = false, i, c;
  text = text.replace(/\r\n?/g, "\n");
  for (i = 0; i < text.length; i++){
    c = text[i];
    if (q){
      if (c === '"' && text[i + 1] === '"'){ cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === "\t"){ row.push(cell); cell = ""; }
    else if (c === "\n"){ row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length){ row.push(cell); rows.push(row); }
  return rows.filter(function (r){ return r.some(function (x){ return x.trim(); }); });
}
/** 見出しの「（保健から）」のような後ろのかっこを外す（サーバの short_label と同じ） */
function shortLabel(t){ var s = String(t || "").replace(/[（(][^（）()]*[)）]\s*$/, "").trim(); return s || String(t || "").trim(); }

/** 「2026/11/8 9:05:03」→「2026-11-08T09:05:03」（サーバの sheet_time と同じ）。時刻がなければ今 */
function sheetTime(v){
  var m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v || "").trim());
  function z(n){ return ("0" + n).slice(-2); }
  if (m) return m[1] + "-" + z(+m[2]) + "-" + z(+m[3]) + "T" + z(+m[4]) + ":" + m[5] + ":" + z(+(m[6] || 0));
  var d = new Date(Date.now() + 9 * 3600e3);
  return d.toISOString().slice(0, 19);
}
/** 表を {区分: {time, fields}} にする。同じ区分は、新しい行の、空でない欄を上に重ねる */
function sheetSections(rows){
  var head = rows[0].map(function (h){ return h.trim(); });
  var ki = head.indexOf("区分");
  if (ki < 0) return null;
  var ti = head.findIndex(function (h){ return /タイムスタンプ|Timestamp/i.test(h); });
  var out = {};
  rows.slice(1).forEach(function (r, n){
    var kubun = (r[ki] || "").trim();
    if (!kubun) return;
    // 「2026/11/9」と「2026/11/10」を正しく比べられるよう、そろえた形にする。時刻の列がなければ行の順
    var time = ti >= 0 ? sheetTime(r[ti]) : "0000-" + String(n).padStart(6, "0");
    var sec = out[kubun] || (out[kubun] = {time: "", fields: {}});
    head.forEach(function (h, j){
      if (j === ki || j === ti || !h || /メール|email/i.test(h)) return;
      var v = (r[j] || "").replace(/\r/g, "").trim();
      if (v) sec.fields[shortLabel(h)] = v;
    });
    if (time > sec.time) sec.time = time;
  });
  return out;
}

/** ふつうの文章を、見出しと本文の組に分ける */
var KNOWN_HEADS = /^(ねらい|保育[①-⑨0-9]*(の題名)?|行事|行事予定|今月の予定|来月の予定|お願い|おねがい|お知らせ|おしらせ|その他|食事|給食|保健|ほけん|あそび|クラスのようす|子どものようす|連絡)$/;
function splitSections(text){
  var lines = text.replace(/\r\n?/g, "\n").split("\n"), out = [], cur = null;
  function push(head){ cur = {head: head, body: []}; out.push(cur); }
  function isHead(l, i){
    var t = l.trim(), next = (lines[i + 1] || "").trim(), prev = i ? (lines[i - 1] || "").trim() : "";
    if (!t || t.length > 28) return null;
    var m = /^【(.+)】$/.exec(t) || /^[■□●○◆◇☆★♪◎▼▽]\s*(.+)$/.exec(t);
    if (m) return m[1].trim();
    var bare = t.replace(/[：:]\s*$/, "");
    if (KNOWN_HEADS.test(bare)) return bare;
    // 前が空行（か先頭）で、句点で終わらない短い行のあとに、長めの文が続くとき
    if ((!prev || i === 0) && t.length <= 20 && !/[。．！？!?」）)]$/.test(t) && next.length > t.length + 8) return bare;
    return null;
  }
  lines.forEach(function (l, i){
    var t = l.trim();
    // 「ねらい：本文」のように、同じ行に続くとき
    var inline = /^([^：:]{1,12})[：:]\s*(.+)$/.exec(t);
    if (inline && KNOWN_HEADS.test(inline[1].trim())){ push(inline[1].trim()); cur.body.push(inline[2]); return; }
    var h = isHead(l, i);
    if (h){ push(h); return; }
    if (!cur){ if (!t) return; push(""); }
    cur.body.push(l.replace(/\s+$/, ""));
  });
  out.forEach(function (s){ s.body = s.body.join("\n").replace(/^\n+|\n+$/g, "").replace(/\n{3,}/g, "\n\n"); });
  // 「保育①の題名」のあとの短い1行は、その題名として見出しにする
  for (var i = 0; i < out.length; i++){
    var s = out[i];
    if (/の題名$/.test(s.head) && s.body && s.body.indexOf("\n") < 0 && s.body.length <= 30){
      var nx = out[i + 1];
      if (nx && nx.head.replace(/の題名$/, "") === s.head.replace(/の題名$/, "")){ nx.head = s.body; out.splice(i, 1); i--; }
      else { s.head = s.body; s.body = ""; }
    }
  }
  return out.filter(function (s){ return s.head || s.body; });
}

/** 見出しと本文のかたまりを、いちばん短い列に順に置く（3列をならす）。紙が足りなければページを足す */
function placeSections(secs, opt){
  var W = doc.paper.w, H = doc.paper.h, margin = 12, gap = 7, cols = W > H ? 3 : 2;
  var cw = (W - margin * 2 - gap * (cols - 1)) / cols, pal = window.formPalette ? formPalette() : PALETTES.sakura;
  var at = doc.pages.indexOf(currentPage()), page = null, colY = [], startY = margin, ids = [];
  function nextPage(){
    var p = newPage(); p.bg = {color: "#fffdf8", pattern: "dots", pc: pal.tint2};
    doc.pages.splice(at + 1, 0, p); at++;
    renderAll();
    page = p; startY = margin;
    colY = []; for (var i = 0; i < cols; i++) colY.push(startY);
  }
  if (opt.newPage) nextPage();
  else {
    // いまのページは、部品のいちばん下より下からはじめる。もう空きがなければ次のページ
    page = currentPage();
    var bottom = page.els.reduce(function (m, e){ return Math.max(m, e.y + e.h); }, 0);
    if (bottom > H - 60) nextPage();
    else { startY = Math.max(margin, bottom + gap); colY = []; for (var i = 0; i < cols; i++) colY.push(startY); }
  }
  secs.forEach(function (s, i){
    var accent = [pal.accent, pal.accent2, pal.accent3][i % 3];
    function build(col){
      var g = uid("g"), made = [], x = margin + col * (cw + gap), y = colY[col];
      function put(e){ page.els.push(e); mountEl(page, e); made.push(e); }
      if (s.head) put(makeEl("text", {text: s.head, font: "mochiy", size: 14, color: accent, x: x, y: y, w: cw, h: 8, lh: 1.3, g: g}));
      if (s.body) put(makeEl("text", {text: s.body, font: "maru", size: 10.5, lh: 1.6, pad: 3.5, x: x, y: s.head ? y + made[0].h + 1 : y, w: cw, h: 20, g: g,
        frame: {kind: "round", fill: pal.cards[i % pal.cards.length], stroke: pal.rule, sw: 0.6, dash: i % 2 ? "dash" : "solid", radius: 4}}));
      return made;
    }
    function remove(made){
      made.forEach(function (e){ page.els = page.els.filter(function (x){ return x.id !== e.id; }); var d = domOf(e.id); if (d) d.remove(); });
    }
    function bottomOf(made){ return made.reduce(function (m, e){ return Math.max(m, e.y + e.h); }, 0); }
    var col = colY.indexOf(Math.min.apply(null, colY)), made = build(col);
    // はみ出したら、まだ何も置いていない列の上か、次のページへ
    if (bottomOf(made) > H - margin && colY[col] > startY){
      remove(made);
      var free = colY.indexOf(startY);
      if (free < 0) nextPage(), free = 0;
      col = free; made = build(col);
    }
    colY[col] = bottomOf(made) + gap;
    made.forEach(function (e){ ids.push(e.id); });
  });
  renderAll(); commit(); curPageId = page.id; renderPanel();
  return ids;
}

function bulkPaste(useAi){
  var text = $("paste-text").value;
  if (!text.trim()){ toast("貼りつける文を入れてください。"); return; }
  var toNew = $("paste-newpage").checked;   // newPage() と名前がぶつからないように
  if (editingId) endEdit();
  setSel([]);
  var rows = text.indexOf("\t") >= 0 ? parseTsv(text) : null;
  var sheet = rows && rows.length > 1 ? sheetSections(rows) : null;
  if (sheet && Object.keys(sheet).length){
    // フォームの回答のシート：区分ごとのかたまりにする（フォームの取り込みと同じ）
    var keys = Object.keys(sheet), base = currentPage(), at = doc.pages.indexOf(base), pal = formPalette();
    var W = doc.paper.w, H = doc.paper.h, cols = W > H ? 3 : 2, rowsPer = 2, left = 12, gap = 7;
    var cw = (W - left * 2 - gap * (cols - 1)) / cols, rh = (H - 24 - gap * (rowsPer - 1)) / rowsPer, page = null, made = [];
    keys.forEach(function (k, i){
      var slot = i % (cols * rowsPer);
      if (!slot){ page = newPage(); page.bg = {color: "#fffdf8", pattern: "dots", pc: pal.tint2}; doc.pages.splice(at + 1 + made.length, 0, page); made.push(page); }
      var c = Math.floor(slot / rowsPer), r = slot % rowsPer;
      formBlock(k, left + c * (cw + gap), 12 + r * (rh + gap), cw, rh, i).forEach(function (e){
        if (e.src){
          var c = formContent(k, sheet[k], e.srcColor);
          e.text = c.text; e.runs = c.runs;
          // 貼った提出の時刻を覚えておき、それより新しいフォームの提出が来たときだけ入れかわるようにする
          e.srcTime = sheetTime(sheet[k].time);
        }
        page.els.push(e);
      });
    });
    renderAll();
    made.forEach(function (p){ p.els.forEach(function (e){ if (e.src) formShrink(e); }); });
    commit(); curPageId = made[0].id; renderPanel();
    $("dlg-paste").hidden = true;
    var w = document.querySelector('.pagewrap[data-page="' + made[0].id + '"]'); if (w) w.scrollIntoView({behavior: "smooth"});
    toast("スプレッドシートの " + keys.length + " 区分を、" + made.length + " ページに並べました。フォームとつないであるので、新しい提出が来るとその枠が入れかわります。", 6000);
    return;
  }
  if (useAi){
    $("dlg-paste").hidden = true;
    $("aipanel").hidden = false; document.body.classList.add("ai-open");
    var ins = "次の文章を、見出しと本文に分けて、紙面に並べてください。文は書きかえず、そのまま使ってください（誤字も直さない）。" +
      "見出しと本文とイラストはかたまりごとに group でまとめ、かたまりのあいだはそろえて読みやすく並べてください。\n---\n" + text.slice(0, 6000);
    if (toNew){
      var bp = currentPage(), np = newPage(), ctx = aiContext(np);
      ctx.page.number = doc.pages.indexOf(bp) + 2;
      ctx.free_areas = [{id: "A1", x: 8, y: 8, w: doc.paper.w - 16, h: doc.paper.h - 16}];
      aiRun("ask", {instruction: ins, context: ctx, basePage: bp, newPageId: np.id, label: "並べています"});
    } else aiRun("ask", {instruction: ins, free: true, label: "並べています"});
    return;
  }
  var secs = splitSections(text);
  if (!secs.length){ toast("分けられませんでした。"); return; }
  var ids = placeSections(secs, {newPage: toNew});
  $("dlg-paste").hidden = true;
  toast(secs.length + " こに分けて並べました。見出しと本文はグループになっているので、まとめて動かせます。", 5000);
}
function initBulkPaste(){
  $("btn-paste").addEventListener("click", function (){ $("dlg-paste").hidden = false; $("paste-text").focus(); });
  $("paste-close").addEventListener("click", function (){ $("dlg-paste").hidden = true; });
  $("paste-go").addEventListener("click", function (){ bulkPaste(false); });
  $("paste-ai").addEventListener("click", function (){ bulkPaste(true); });
}
