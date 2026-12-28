#!/usr/bin/env node
// 目的: 結果.json と写真から、通信なしで 1 つのファイルだけで開けるレポートの HTML を作る。
// 引数: なし(record-screens.mjs が import して使う)
// 読むもの: assets/skill-output.css、assets/skill-output-theme.js、assets/report.css、assets/report.js、<証跡のフォルダ> の下の、結果が指す写真
// 書くもの: なし(HTML の文字列を返す)
// 終了コード: なし(import して使うので、単独では実行しない)
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_DIR } from './screen-lib.mjs';

// HTML の特別な文字 4 つを、文字として出る書き方に置き換える。
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 撮った画面に出せない修正の欄。画面を選び直しても消えないように、画面ごとの欄の外に置く。
function unplacedSection(groups) {
  if (!groups?.length) return '';
  const line = (f) => (typeof f === 'string' ? escape(f) : `<b>番号 ${f.番号}</b> ${escape(f.文)}${f.ファイル.length ? `<small>${escape(f.ファイル.join('、'))}</small>` : ''}`);
  const count = groups.reduce((n, g) => n + g.修正.length, 0);
  return `<details class="unplaced" open><summary>撮った画面にない修正 ${count} 件</summary>${groups.map((g) => `<h3>${g.パス === null ? '画面が決まらない修正' : `${escape(g.パス)}(撮っていない画面)`}</h3><ul>${g.修正.map((f) => `<li>${line(f)}</li>`).join('')}</ul>`).join('')}</details>\n`;
}

export function renderReport(result, evidenceDir) {
  const images = {};
  for (const s of result.画面) for (const w of s.幅ごと) for (const f of [w.前の写真, w.後の写真, w.違う所]) {
    if (f && !images[f]) images[f] = `data:image/png;base64,${fs.readFileSync(path.join(evidenceDir, f)).toString('base64')}`;
  }
  const count = (g) => result.画面.filter((s) => s.結果 === g).length;
  const asset = (n) => fs.readFileSync(path.join(SKILL_DIR, 'assets', n), 'utf8');
  // 埋め込む JSON の中の < は、script の要素が途中で閉じないように置き換える。
  const json = JSON.stringify({ result, images }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>作業の前後のレポート</title>
<style>
${asset('skill-output.css')}
${asset('report.css')}</style>
<script>
${asset('skill-output-theme.js')}</script>
</head>
<body>
<header>
<div>
<h1>作業の前後のレポート</h1>
<div class="times"><span>作業の前 ${escape(result.前の日時)}</span><span>作業の後 ${escape(result.後の日時)}</span></div>
</div>
<div class="counts"><span>変わった画面 ${count('変わった')}</span><span>比べられない画面 ${count('比べられない')}</span><span>変わらない画面 ${count('変わらない')}</span></div>
</header>
${result.反映されていない疑い ? '<p class="warn">直しが画面に反映されていない疑いがあります。変わった画面が 1 つもありません。</p>\n' : ''}${unplacedSection(result.撮った画面にない修正)}<div class="layout"><nav></nav><main></main></div>
<dialog id="zoom"></dialog>
<dialog id="detail"></dialog>
<script type="application/json" id="data">${json}</script>
<script>
${asset('report.js')}</script>
</body>
</html>
`;
}
