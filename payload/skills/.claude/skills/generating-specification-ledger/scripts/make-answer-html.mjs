#!/usr/bin/env node
// 目的: 11 件以上の承認の候補を見る HTML を書く。見るだけの HTML で、入力欄、選択の印、保存のボタンを持たない(答えはチャットの文で受ける)
// 引数: "<一時フォルダ>"
// 読むもの: <一時フォルダ>/承認の候補.json、<一時フォルダ>/記載の一覧の下書き.json、../assets/skill-output.css、../assets/skill-output-theme.js
// 書くもの: <一時フォルダ>/答えを見る.html(標準出力に HTML のパスの JSON)
// 終了コード: 0 は書いた。1 は入力の JSON が形に外れる。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { HERE, checkShape, fail, readJson, textByKey } from './ledger-lib.mjs';

if (process.argv.length !== 3) fail('引数が 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/make-answer-html.mjs" "<一時フォルダ>" の形で実行する', 2);
const tmp = process.argv[2];
checkShape('承認の候補', path.join(tmp, '承認の候補.json'));
const cands = readJson(path.join(tmp, '承認の候補.json')).候補;
// 候補は文を持たないので、仕様のトレーサビリティの下書きからキーで文を引く
const text = textByKey(readJson(path.join(tmp, '記載の一覧の下書き.json')));
// HTML に文字として出すため、& < > を置き換える。記載の文の山かっこが、タグとして読まれないようにする
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
const js = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
const rows = cands.map((c) => `<section class="card"><h2>候補-${c.番号} <span class="tag">${esc(c.種類)}</span></h2><dl><dt>上流の記載</dt><dd><code>${esc(c.上流のキー)}</code> ${esc(text.get(c.上流のキー))}</dd><dt>下流の記載</dt><dd>${c.下流のキー ? `<code>${esc(c.下流のキー)}</code> ${esc(text.get(c.下流のキー))}` : '下流に引き継がれていない、という案'}</dd><dt>根拠</dt><dd>${esc(c.根拠)}</dd></dl></section>`).join('\n');
const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>承認の候補を見る</title>
<style>
${css}
body { margin: 0; background: var(--so-bg); color: var(--so-fg); font-family: var(--so-font); font-size: var(--so-text-body); line-height: var(--so-leading-body); }
main { max-width: 56rem; margin: 0 auto; padding: var(--so-space-xl); }
.card { background: var(--so-surface); border: 1px solid var(--so-line); border-radius: var(--so-radius-md); padding: var(--so-space-md) var(--so-space-lg); margin-bottom: var(--so-space-md); }
.tag { background: var(--so-accent-soft); color: var(--so-accent); border-radius: var(--so-radius-full); padding: 0 var(--so-space-sm); font-size: var(--so-text-caption); }
dt { color: var(--so-sub); font-size: var(--so-text-caption); } dd { margin: 0 0 var(--so-space-sm); }
</style>
<script>
${js}</script></head><body><main>
<h1>承認の候補を見る</h1>
<p>候補は ${cands.length} 件です。答えは、チャットに「候補-<番号>: 承認」の形で書いてください。この画面には、答えを書く欄はありません。</p>
${rows}
</main></body></html>
`;
fs.writeFileSync(path.join(tmp, '答えを見る.html'), html);
console.log(JSON.stringify({ 'HTML のパス': path.join(tmp, '答えを見る.html') }));
