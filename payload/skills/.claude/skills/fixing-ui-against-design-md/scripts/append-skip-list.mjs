#!/usr/bin/env node
// 目的: 直しの案の JSON の skip_rows のうち、直さないと決めた箇所の一覧にまだない件を、一覧の JSON の配列の末尾に追加する。一覧のファイルがないときは、配列を新しく作る(step 3-5)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json の project と skip_rows、<project>/ui-check-results/直さないと決めた箇所の一覧.json(あるとき)
// 書くもの: 追加する件が 1 件以上のときだけ、<project>/ui-check-results/直さないと決めた箇所の一覧.json(フォルダがなければ作る。前の件を残し、追加する件を末尾に置く)。標準出力に「書いた: <パス>」か「書かなかった: 追加する件が 0 件」の 1 行。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いたか、追加する件が 0 件。1 は既にある一覧が JSON の配列でないか、一覧を書けない。2 は呼び出しの誤りか、直しの案の JSON を読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'append-skip-list.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skip-list.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(argv[0], '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (typeof plan?.project !== 'string' || plan.project === '' || !Array.isArray(plan.skip_rows)) stop(2, `${planPath} が project と skip_rows を持たない。`, 'step 3-2 から、もう一度返事をする。');

const target = path.join(plan.project, 'ui-check-results', '直さないと決めた箇所の一覧.json');
let list = [];
if (fs.existsSync(target)) {
  try { list = JSON.parse(fs.readFileSync(target, 'utf8')); } catch { stop(1, `${target} を読めないか、JSON として読めない。`, `${target} を確かめてから、もう一度返事をする。`); }
  if (!Array.isArray(list)) stop(1, `${target} が JSON の配列でない。`, `${target} を確かめてから、もう一度返事をする。`);
}
// 同じ件は、ファイルと引用(空白の並びを 1 つにそろえて比べる)と規則が同じ件とする
const key = (r) => JSON.stringify([r.ファイル, String(r.引用).replace(/\s+/g, ' ').trim(), r.規則]);
const seen = new Set(list.map(key));
const added = [];
for (const r of plan.skip_rows) {
  const item = { 指摘の番号: r.number, ファイル: r.file, 行: r.line, 引用: r.quote, 規則: r.rule, 理由: r.reason };
  if (seen.has(key(item))) continue;
  seen.add(key(item));
  added.push(item);
}
if (added.length === 0) { console.log('書かなかった: 追加する件が 0 件'); process.exit(0); }
try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify([...list, ...added], null, 2) + '\n'); } catch { stop(1, `${target} を書けない。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
console.log(`書いた: ${target}`);
