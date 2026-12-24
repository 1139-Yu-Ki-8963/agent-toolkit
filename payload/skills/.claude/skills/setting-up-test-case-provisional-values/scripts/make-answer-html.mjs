#!/usr/bin/env node
// 目的: 聞く仮が 11 件以上のときに、仮ごとの材料と、その仮の値が入る文を見るだけの 1 ファイルの HTML を書く。入力欄と保存のボタンは持たず、答えはチャットで受ける
// 引数: <一時フォルダのパス>
// 読むもの: <一時フォルダ>/仮ごとの材料の一覧.json(読む直前に ../references/仮ごとの材料の一覧.schema.json で確かめる)、<一時フォルダ>/決めた値の一覧.json(あるとき。決め直す仮の今回の新しい値を出す)、../assets/skill-output.css(共通の CSS の写し)と ../assets/skill-output-theme.js(切り替えの JS の写し)
// 書くもの: <一時フォルダ>/答えを見る.html(共通の CSS を style の先頭に入れた、外のファイルを読まない 1 ファイル)
// 終了コード: 0 正常、1 材料が読めないか 0 件・共通の CSS が読めない、2 引数の誤り

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fail, readJson, checkFileShape } from './hash-provisional.mjs';

const [tmp] = process.argv.slice(2);
if (!tmp) fail('引数が足りない', '<一時フォルダ> を渡す', 2);

checkFileShape('仮ごとの材料の一覧', `${tmp}/仮ごとの材料の一覧.json`);
const materials = readJson(`${tmp}/仮ごとの材料の一覧.json`)['材料'];
if (!Array.isArray(materials) || materials.length === 0) fail('仮ごとの材料が 0 件である', '聞く仮がないときは、この HTML を作らず次へ進む');

let commonCss;
try {
  commonCss = readFileSync(fileURLToPath(new URL('../assets/skill-output.css', import.meta.url)), 'utf8').trimEnd();
} catch (e) {
  fail('共通の CSS(assets/skill-output.css)を読めない', 'スキルのフォルダに assets/skill-output.css があるかを確かめる');
}
// 明るい表示と暗い表示の切り替えのボタンを作る JS。共通の CSS と同じく、写しを読んで <head> の中に入れる
let themeJs;
try {
  themeJs = readFileSync(fileURLToPath(new URL('../assets/skill-output-theme.js', import.meta.url)), 'utf8').trimEnd();
} catch (e) {
  fail('切り替えの JS(assets/skill-output-theme.js)を読めない', 'スキルのフォルダに assets/skill-output-theme.js があるかを確かめる');
}

// 材料の文を HTML の本文に入れるとき、タグとして読まれず、そのまま表示されるよう、「&」「<」「>」「"」を実体参照に置き換える。
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 決め直す仮は、前の値と、今回の新しい値(聞き直しのときの、直前の答えの値)の両方を出す
const decidedPath = `${tmp}/決めた値の一覧.json`;
const fresh = new Map();
if (existsSync(decidedPath)) {
  checkFileShape('決めた値の一覧', decidedPath);
  for (const v of readJson(decidedPath)['決めた値']) if (v['由来'] === '今回の答え') fresh.set(v['仮の番号'], v['決めた値']);
}

// テストケースの ID は、1 つずつ折り返さない span に入れ、ID の間でだけ折り返す
const cards = materials.map((m) => {
  const n = m['仮の番号'];
  const ids = (m['使うテストケースの ID'] || []).map((id) => `<span class="tcid">${esc(id)}</span>`).join('、') || 'なし';
  return `<section class="card so-card" data-n="${n}">
<h2>仮-${n}</h2>
<dl>
<dt>テストベースのどこが読めなかったか</dt><dd>${esc(m['テストベースのどこが読めなかったか'])}</dd>
<dt>今の仮に決めた中身</dt><dd>${esc(m['仮に決めた中身'])}</dd>
<dt>確かめる相手</dt><dd>${esc(m['確かめる相手'])}</dd>
<dt>使うテストケースの ID</dt><dd>${ids}</dd>
<dt>値が入る文</dt><dd>${esc(m['値が入る文'])}</dd>${m['前の決定'] ? `
<dt>前の回に決めた値</dt><dd>${esc(m['前の決定']['決めた値'])}</dd>
<dt>今回の新しい値</dt><dd>${esc(fresh.get(n) ?? 'まだない')}</dd>` : ''}
</dl>
</section>`;
}).join('\n');

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>仮の材料</title>
<style>
${commonCss}
* { box-sizing: border-box; }
body { padding:var(--so-space-lg); }
main { max-width:960px; margin:0 auto; width:100%; }
h1 { margin:0 0 var(--so-space-sm); }
p.note { margin:0 0 var(--so-space-lg); overflow-wrap:anywhere; }
.card { margin:0 0 var(--so-space-lg); }
h2 { margin:0 0 var(--so-space-sm); }
dl { margin:0; }
dt { color:var(--so-sub); font-size:var(--so-text-caption); }
dd { margin:0 0 var(--so-space-xs); overflow-wrap:anywhere; }
.tcid { white-space:nowrap; }
</style>
<script>
${themeJs}
</script>
</head>
<body>
<main>
<h1>仮の材料(仮 ${materials.length} 件)</h1>
<p class="note so-sub">この画面は、見るだけです。答えは、チャットで書いてください。</p>
${cards}
</main>
</body>
</html>
`;

const out = `${tmp}/答えを見る.html`;
writeFileSync(out, html);
process.stdout.write(JSON.stringify({ 'HTML のパス': out }) + '\n');
