#!/usr/bin/env node
// 目的: 委任先に渡すテストケースの表を、途中の結果の JSON から書く(AI は表を書き写さない)
// 引数: "<途中の結果の JSON のパス(step 5-2 か 5-5 の結果)>" "<表を書くパス>"
// 読むもの: 引数の途中の結果の JSON(欄「決まりと突き合わせたテストケース」か「期待結果の漏れを見たテストケース」)
// 書くもの: 表を書くパスの 1 ファイル(列は ID、対象、テスト観点、確かめること、前提条件、準備、手順、期待結果。テストケースが 0 件なら「なし」の 1 行)
// 終了コード: 0 は書けた。1 は読めないか、欄がないか、書けない。2 は引数の誤り(1 と 2 は、標準エラーに「理由:」と「ユーザーが次にすること:」の行)
import fs from 'node:fs';
import path from 'node:path';

const die = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(code); };
const args = process.argv.slice(2);
if (args.length !== 2) die(2, '引数が、node make-case-table.mjs <途中の結果の JSON のパス> <表を書くパス> の形でない', '引数をこの形にそろえて、もう一度実行する');
const [src, out] = args;
let result;
try { result = JSON.parse(fs.readFileSync(src, 'utf8')); } catch (e) { die(1, `${src} を JSON として読めない(${e.code || e.message})`, '途中の結果の JSON のパスを確かめてから、もう一度実行する'); }
const cases = result?.['決まりと突き合わせたテストケース'] ?? result?.['期待結果の漏れを見たテストケース'];
if (!Array.isArray(cases)) die(1, `${src} に、テストケースの欄がない(step 5-2 か 5-5 の結果でない)`, '途中の結果の JSON のパスを確かめてから、もう一度実行する');

const cell = (v) => String(v ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const numbered = (steps, key) => (steps || []).map((s, i) => (s[key] ? `${i + 1}. ${s[key]}` : '')).filter(Boolean).join(' ');
const head = ['ID', '対象', 'テスト観点', '確かめること', '前提条件', '準備', '手順', '期待結果'];
const rows = cases.map((c) => [c['ID'], c['対象'], c['テスト観点'], c['確かめること'], c['前提条件'], c['準備'], numbered(c['手順'], '手順'), numbered(c['手順'], '期待結果')]);
const line = (cols) => `| ${cols.map(cell).join(' | ')} |`;
const text = rows.length ? [line(head), `|${head.map(() => '---').join('|')}|`, ...rows.map(line)].join('\n') + '\n' : 'なし\n';
try { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, text); } catch (e) { die(1, `${out} に書けない(${e.code || e.message})`, 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する'); }
process.stdout.write(`書いた: ${out}(テストケース ${rows.length} 件)\n`);
