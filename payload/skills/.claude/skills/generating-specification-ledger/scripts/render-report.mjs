#!/usr/bin/env node
// 目的: 仕様のトレーサビリティの報告 HTML の文字列を作る部品(記載の件数、つながりの件数と出どころ、今回承認したもの、承認を待っているもの、読めなかった資料)。外のファイルを読まない 1 つの HTML にする
// 引数: なし(import して renderReport() を呼ぶ)
// 読むもの: ../assets/skill-output.css、../assets/skill-output-theme.js
// 書くもの: なし
// 終了コード: 該当なし(import して使う部品。直接実行したときは 2)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HERE, LAYERS, waitingUpstream } from './ledger-lib.mjs';

// HTML に文字として出すため、& < > を置き換える。記載の文の山かっこが、タグとして読まれないようにする
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}">なし</td></tr>`}</tbody></table>`;

// 引数: { ledger, links(つながり.json の中身), approvals(承認の記録.json の中身), newApprovals(今回追記した承認の行), waiting(承認されなかった候補) }
export function renderReport({ ledger, links, approvals, newApprovals, waiting }) {
  const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
  const js = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
  const byKey = new Map(ledger.記載.map((e) => [e.キー, e]));
  const count = (f) => ledger.記載.filter(f).length;
  const layerRows = LAYERS.map((l) => [l, count((e) => e.工程 === l), ...['新しく出た', '変わらない', '変わった'].map((s) => count((e) => e.工程 === l && e.前の回と比べた状態 === s)), ledger.なくなった記載.filter((e) => e.工程 === l).length]);
  const origin = (o) => links.つながり.filter((l) => l.出どころ === o).length;
  // 番号でつないだつながりの承認の行は、人に聞かずに追記するので、人が承認したものと分けて数える
  const human = newApprovals.filter((a) => a.出どころ !== '番号');
  const autoCount = newApprovals.length - human.length;
  const dash = (k) => (k ? short(k) : 'なし');
  const unlinked = waitingUpstream(ledger.記載, links.つながり, links.下流に無いと承認したもの);
  // 文書に番号がある記載は、中身の先頭が番号なので、キーを重ねて出さない。番号のない記載は、キーと中身を出す
  const short = (k) => { const e = byKey.get(k); return !e ? k : e.文書の番号 ? e.中身 : `${k} ${e.中身}`; };
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>仕様のトレーサビリティの報告</title>
<style>
${css}
body { margin: 0; background: var(--so-bg); color: var(--so-fg); font-family: var(--so-font); font-size: var(--so-text-body); line-height: var(--so-leading-body); }
main { max-width: 64rem; margin: 0 auto; padding: var(--so-space-xl); }
h1 { font-size: var(--so-text-h1); } h2 { font-size: var(--so-text-h2); margin-top: var(--so-space-2xl); }
table { border-collapse: collapse; width: 100%; background: var(--so-surface); } th, td { border: 1px solid var(--so-line); padding: var(--so-space-xs) var(--so-space-sm); text-align: left; vertical-align: top; } th { background: var(--so-th); }
.sum { display: flex; gap: var(--so-space-md); flex-wrap: wrap; } .sum div { background: var(--so-accent-soft); border-radius: var(--so-radius-md); padding: var(--so-space-sm) var(--so-space-lg); } .sum b { font-size: var(--so-text-h2); display: block; }
</style>
<script>
${js}</script></head><body><main>
<h1>仕様のトレーサビリティの報告</h1>
<p>作った日時: ${esc(ledger.作った日時)}。基準のフォルダ: ${esc(ledger.基準のフォルダ)}</p>
<div class="sum"><div><b>${ledger.記載.length}</b>記載</div><div><b>${links.つながり.length}</b>つながり</div><div><b>${human.length}</b>今回承認したもの</div><div><b>${unlinked.length + waiting.length}</b>承認を待っているもの</div></div>
<h2>記載の件数</h2>
${table(['工程', '記載', '新しく出た', '変わらない', '変わった', 'なくなった'], layerRows)}
<h2>つながりの件数と出どころ</h2>
${table(['出どころ', '件数'], [['番号', origin('番号')], ['人が承認した案', origin('人が承認した案')], ['下流に無いと承認したもの', links.下流に無いと承認したもの.length], ['上流に無いと承認したもの', links.上流に無いと承認したもの.length]])}
<h2>今回承認したもの</h2>
${table(['番号', '種類', '上流', '下流', '決めた人', '決めた日'], human.map((a) => [a.番号, a.種類, dash(a.上流のキー), dash(a.下流のキー), a.決めた人, a.決めた日]))}
<p>承認の記録の全件: ${approvals.承認.length} 件。今回、番号でつないだつながりとして、人に聞かずに記録した承認の行: ${autoCount} 件</p>
<h2>承認を待っているもの</h2>
${table(['理由', '記載'], [...unlinked.map((e) => ['下流へのつながりも、承認済みの「下流に無い」もない', short(e.キー)]), ...waiting.map((w) => [w.理由, w.記載])])}
<h2>読めなかった資料</h2>
${table(['パス', '理由'], ledger.読めなかった資料.map((r) => [r.パス, r.理由]))}
</main></body></html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.error('理由: render-report.mjs は、write-ledger.mjs が読む部品で、直接実行できない');
  console.error('ユーザーが次にすること: step が指すスクリプトを実行する');
  process.exit(2);
}
