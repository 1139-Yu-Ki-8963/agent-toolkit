#!/usr/bin/env node
// 目的: 聞く仮が多いときに、仮ごとの材料を見て決めた値を入力し、保存ボタンで決めた値の一覧.json をダウンロードできる 1 ファイルの HTML を書く
// 引数: <一時フォルダのパス>
// 読むもの: <一時フォルダ>/仮ごとの材料の一覧.json、../assets/skill-output.css(共通の CSS の写し)
// 書くもの: <一時フォルダ>/答えを選ぶ.html(共通の CSS を style の先頭に入れた、外のファイルを読まない 1 ファイル)
// 終了コード: 0 正常、1 材料が読めないか 0 件・共通の CSS が読めない、2 引数の誤り

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fail, readJson } from './hash-provisional.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) fail('引数が足りない', '<一時フォルダ> を渡す', 2);

const materials = readJson(`${tmp}/仮ごとの材料の一覧.json`)['材料'];
if (!Array.isArray(materials) || materials.length === 0) fail('仮ごとの材料が 0 件である', '聞く仮がないときは、この HTML を作らず次へ進む');

let commonCss;
try {
  commonCss = readFileSync(fileURLToPath(new URL('../assets/skill-output.css', import.meta.url)), 'utf8').trimEnd();
} catch (e) {
  fail('共通の CSS(assets/skill-output.css)を読めない', 'スキルのフォルダに assets/skill-output.css があるかを確かめる');
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cards = materials.map((m) => {
  const n = m['仮の番号'];
  const ids = (m['使うテストケースの ID'] || []).map(esc).join('、') || 'なし';
  return `<section class="card so-card" data-n="${n}">
<h2>仮-${n}</h2>
<dl>
<dt>テストベースのどこが読めなかったか</dt><dd>${esc(m['テストベースのどこが読めなかったか'])}</dd>
<dt>今の仮に決めた中身</dt><dd>${esc(m['仮に決めた中身'])}</dd>
<dt>確かめる相手</dt><dd>${esc(m['確かめる相手'])}</dd>
<dt>使うテストケースの ID</dt><dd>${ids}</dd>
</dl>
<label class="f">決めた値<input type="text" class="val" autocomplete="off"></label>
<label class="skip"><input type="checkbox" class="sk"> 今は決めない</label>
</section>`;
}).join('\n');

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>仮の値の入力</title>
<style>
${commonCss}
* { box-sizing: border-box; }
body { padding:var(--so-space-lg); }
main { max-width:960px; margin:0 auto; width:100%; }
h1 { margin:0 0 var(--so-space-sm); }
p.note { margin:0 0 var(--so-space-lg); overflow-wrap:anywhere; }
.card { margin:0 0 var(--so-space-lg); }
h2 { margin:0 0 var(--so-space-sm); }
dl { margin:0 0 var(--so-space-sm); }
dt { color:var(--so-sub); font-size:var(--so-text-caption); }
dd { margin:0 0 var(--so-space-xs); overflow-wrap:anywhere; }
.f { display:block; font-size:var(--so-text-menu); }
.f input { display:block; width:100%; max-width:100%; margin-top:var(--so-space-xs); padding:var(--so-space-sm); font:inherit; color:var(--so-fg); background:var(--so-surface); border:1px solid var(--so-line); border-radius:var(--so-radius-sm); }
.skip { display:block; margin-top:var(--so-space-sm); }
.who { max-width:480px; }
button { margin-top:var(--so-space-sm); padding:var(--so-space-md) var(--so-space-xl); font:inherit; color:var(--so-on-accent); background:var(--so-accent); border:0; border-radius:var(--so-radius-sm); cursor:pointer; }
#msg { color:var(--so-sub); margin-top:var(--so-space-sm); overflow-wrap:anywhere; }
</style>
</head>
<body>
<main>
<h1>仮の値の入力(仮 ${materials.length} 件)</h1>
<p class="note so-sub">仮ごとに、決めた値を入れるか「今は決めない」を選び、最後の「保存」を押してください。保存したファイル(決めた値の一覧.json)の場所を、チャットで伝えてください。</p>
${cards}
<label class="f who">決めた人の名前(空でもよい)<input type="text" id="who" autocomplete="off"></label>
<button type="button" id="save">保存</button>
<div id="msg" role="status"></div>
</main>
<script>
(function () {
  var save = document.getElementById('save');
  var msg = document.getElementById('msg');
  save.addEventListener('click', function () {
    var values = [], skipped = [], missing = [];
    document.querySelectorAll('.card').forEach(function (c) {
      var n = Number(c.getAttribute('data-n'));
      var v = c.querySelector('.val').value;
      var s = c.querySelector('.sk').checked;
      if (s) skipped.push(n);
      else if (v.trim() !== '') values.push({ '仮の番号': n, '決めた値': v });
      else missing.push(n);
    });
    if (missing.length > 0) { msg.textContent = '値も「今は決めない」もない仮: ' + missing.map(function (x) { return '仮-' + x; }).join('、'); return; }
    var data = { '版': '1', '決めた値': values, '今は決めない': skipped, '決めた人': document.getElementById('who').value };
    var blob = new Blob([JSON.stringify(data, null, 2) + '\\n'], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '決めた値の一覧.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    msg.textContent = '決めた値の一覧.json を保存しました。';
  });
})();
</script>
</body>
</html>
`;

const out = `${tmp}/答えを選ぶ.html`;
writeFileSync(out, html);
process.stdout.write(JSON.stringify({ 'HTML のパス': out }) + '\n');
