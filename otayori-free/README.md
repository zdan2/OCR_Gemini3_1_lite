# おたより自由帳（ローカル版）

保育園のおたよりを、紙の上へ部品を自由に置いて作るツール。
「おたより工房」（`../otayori`）の段組みとちがい、文字の枠・イラスト・写真・図形・かざりを
どこにでも置けて、大きさ・回転・重なり順・字の大きさも数値で自由に決められる。

## つかう

```
cd C:\test\otayori-free
run.cmd
```

初回だけ `.venv` を作って `anthropic` を入れる。あとはブラウザが開く（http://127.0.0.1:8788）。
工房（8787）と同時に動かせる。止めるのは Ctrl+C。

## できること（第1段階）

- 紙：A3横・A4縦などのほか、幅と高さを mm で自由に。ページは足す・写す・消す・並べかえ。背景の色ともよう
- 部品：文字の枠 / イラスト（工房の76点＋Fluent Emoji 503点）/ 写真 / 図形17種 / かざり27種
- 動かす：ドラッグで移動、四隅で拡大縮小、上のつまみで回転、何もない所からドラッグで範囲選択、
  Shift+クリックで足す。ほかの部品や紙のまんなか・はし・余白への吸着ガイド
- そろえ・等間隔、前面・背面、グループ（Ctrl+G）、鍵（背景を動かないように）、複製（Ctrl+D）、
  コピー・はりつけ（Ctrl+C / V、別のタブへも）、もどす・やりなおす（Ctrl+Z / Ctrl+Y）
- 文字：字の形16種、大きさは pt で自由、色、太字、行間、字間、そろえ、たての位置、たて書き、
  図形の「わく」（ふきだし・くも など）。文の一部をえらぶと、その所だけ字の形・大きさ・色・太字・マーカーを変えられる。
  日本語入力（IME）はブラウザのふつうの入力のまま使える
- 保存：ブラウザに自動保存（IndexedDB。写真が多くても入る）。ファイルへの保存・読みこみ（`.otayori.json`）
- 印刷・PDF：「印刷・PDF」でプリンタの「PDFに保存」を選ぶと、文字がきれいなPDFになる。
  「PDFファイル」は画像にしてPDFを作る（たて書きはくずれることがある）
- AIに絵を描いてもらう（イラストのタブ）。APIキーは左上の「AI」から設定し、`data/.env` に保存する

## フォーム連携（工房から引きついだ）

左の「フォーム」タブで、Googleフォーム「光の原だより 原稿提出」の区分ごとの最新の提出を取り込む。
取り込み先の作り方は工房の README「フォーム連携」と `../otayori/apps_script/Code.gs` のまま。

- 自由帳で取り込み先を設定していないあいだは、工房の設定（`../otayori/data/form_source.json`）を読むだけで使う。
  自由帳で「設定」すると `data/form_source.json` に保存し、そちらが優先される
- 文字の枠を区分に「つなぐ」と、その区分の提出が流しこまれる。つなぎ方は2通り
  - 区分の行の「紙に置く」：見出し・イラスト・本文の枠をまとめて置く（グループ）
  - 好きな文字の枠をえらび、右の「フォームとつなぐ」で区分を選ぶ
- 「この内容で紙面を作る」：工房と同じ割りつけ（園から5区分＋クラス6区分）で2ページを足す。
  あふれる枠は字を 8pt まで小さくして収める
- つないだ枠は、どの提出を入れたか（`srcTime`）を覚えていて、新しい提出が来たときだけ文字を差し替える。
  位置・大きさ・字の形・わく、提出後の手直しは次の提出まで残る。「提出の文にもどす」で入れなおせる
- 提出の状況（未提出・字数オーバー・前の号かも・紙面になし・未反映・反映済み）と、先生たちへのおねがい文も工房と同じ

## つくり

```
server.py          静的ファイルと Claude API の中継（Python 標準ライブラリ + anthropic）
prompts/draw.txt   AIに絵を描かせる指示（工房から写した）
static/
  index.html       画面
  shapes.js        字の形・色・図形・かざり・紙の大きさ・背景のもよう
  core.js          紙面のデータ（mm）・描画・もどす・自動保存・読みこんだものの検査
  interact.js      選ぶ・動かす（Moveable / Selecto）・文字の編集・キーボード・コピー・写真
  ui.js            左の「足す」・右の設定・保存・印刷・PDF・AIのキー・見本
  form.js          Googleフォームの取り込み・区分とのつながり・提出の状況
  illust.js        工房のイラスト（工房からの写し）
  illust_fluent.js Fluent Emoji（MIT、fluent-LICENSE.txt）
```

紙面は次の形の JSON。位置と大きさはすべて mm、字の大きさは pt。

```
{title, paper:{name,w,h}, pages:[{id, bg:{color,pattern,pc}, els:[部品…]}], assets:{写真id: dataURL}}
部品の共通: {id, type, x, y, w, h, r(回転°), op(こさ), lock, g(グループ)}
text:   text（ふつうの文字列）, runs:[{s,e,b,f,z,c,m}]（文の一部の書式）, font, size, color, lh, ls,
        align, valign, bold, vert, autoH, pad, frame:{kind,fill,stroke,sw,dash,radius}|null,
        src（フォームの区分）, srcTime（入れた提出の時刻）, srcColor（欄の見出しの色）
illust: key（ILL のキー）か svg（AIの絵）, flip
photo:  asset, fit, radius, bw, bc, px, py
shape:  kind, fill, stroke, sw, dash, radius
deco:   kind, c1, c2
```

文字は「文字列＋書式の範囲」で持つので、AIに文を書きかえさせるときも HTML を渡さずにすむ。

画面の部品は DOM（HTML と SVG）で描き、移動・拡大・回転のつまみに
[Moveable](https://github.com/daybrush/moveable)、範囲選択に [Selecto](https://github.com/daybrush/selecto) を使う。
どちらも CDN（jsdelivr）から読むので、使うにはインターネットが要る。
