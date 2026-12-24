#!/usr/bin/env node
// 目的: 3 体の検証者の返り値の表の行のうち、同じ箇所と同じ項目か規則を指す行が 2 体以上の返り値にあるものを 1 行にし、雛形の照合の表に写しの指摘とスクリプトの指摘の行を加え、比べたファイルの件数と 2 つの表の行の数を数えて、指摘の一覧の文を出す。--result を付けたときは、日時、スキルの中身のハッシュ値、合否、指摘を持つ結果の JSON も書く。
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>" [--result "<結果の JSON の書き先>"]
// 読むもの: <一時フォルダのパス> の 検証者の返り値-1.md、検証者の返り値-2.md、検証者の返り値-3.md、写しの指摘.md、スクリプトの指摘.md と、--result のときは 手順の進め方の値.json と、<対象のスキルのフォルダ> の下のファイルの一覧(list-target-files.mjs と同じ数え方)
// 書くもの: --result のときだけ、<結果の JSON の書き先>(指摘の一覧の文は標準出力に出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は出せた。2 は引数の誤りか、ファイルを読めないか、返り値が決めた形でないか、結果の JSON を書けない
import fs from 'node:fs';
import path from 'node:path';
import { listTargetFiles } from './list-target-files.mjs';

const [T, D, flag, resultFile] = process.argv.slice(2);
const fail = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
if (!(process.argv.length === 4 || (process.argv.length === 6 && flag === '--result' && resultFile)) || !fs.existsSync(T) || !fs.existsSync(D)) fail('指摘の一覧の文を作れない(引数が、ある一時フォルダのパスと、ある対象のスキルのフォルダの 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/compose-findings-list.mjs" "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の 2 つのパスを確かめてから、もう一度実行する。');
const read = (name) => {
  try { return fs.readFileSync(path.join(T, name), 'utf8').replace(/\r\n/g, '\n'); } catch (e) { fail(`指摘の一覧の文を作れない(${path.join(T, name)} を読めない(${e.code}))。`, 'step 3-8 でこのファイルを書いたかを確かめてから、もう一度実行する。'); }
};
// 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る。
const cellsOf = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const isRow = (l) => l.startsWith('|') && !/^\|\s*-/.test(l);

// 返り値 1 つを、雛形の照合の表の行と規約の照合の表の行に分ける。「違反なし」は 0 行とする。
const parse = (name) => {
  const text = read(name).trim();
  if (text === '違反なし') return { tpl: [], rule: [] };
  const lines = text.split('\n');
  const a = lines.findIndex((l) => l.trim() === '## 雛形の照合');
  const b = lines.findIndex((l) => l.trim() === '## 規約の照合');
  if (a < 0 || b < a) fail(`指摘の一覧の文を作れない(${path.join(T, name)} が、「違反なし」か、見出し「## 雛形の照合」「## 規約の照合」をこの順に持つ形でない)。`, 'step 3-7 の返り値の形を確かめてから、もう一度実行する。');
  // 各表の 1 行目は列の名前の行なので、行として数えない。
  const rows = (from, to) => lines.slice(from + 1, to).filter((l) => l.startsWith('|')).filter(isRow).slice(1);
  return { tpl: rows(a, b), rule: rows(b, lines.length) };
};
const results = [1, 2, 3].map((n) => parse(`検証者の返り値-${n}.md`));

// 箇所: 「<ファイル>:<行>」か「<ファイル>:<行>-<行>」。ファイルは、片方がもう片方の末尾に一致すれば同じとする。
const loc = (s) => {
  const m = s.replace(/`/g, '').replace(/\\/g, '/').match(/^(.*?):(\d+)(?:\s*[-–〜~]\s*(\d+))?/);
  if (!m) return { file: s.replace(/`/g, '').trim(), from: null, to: null };
  return { file: m[1].trim(), from: Number(m[2]), to: Number(m[3] || m[2]) };
};
const sameFile = (x, y) => x === y || x.endsWith(`/${y}`) || y.endsWith(`/${x}`);
// 行の番号か範囲が重なるか、最も近い行どうしの差が 3 以内なら、同じ箇所とする。
const near = (p, q) => {
  if (!sameFile(p.file, q.file)) return false;
  if (p.from === null || q.from === null) return p.from === q.from;
  const gap = Math.max(p.from, q.from) - Math.min(p.to, q.to);
  return gap <= 3;
};
// 項目か規則は、括弧書きと言い添えを除いた雛形の該当行の文か、規則「<観点>」の観点で比べる。
// 言い添えは、一方の文の末尾に追加した語句とし、一方がもう一方の先頭に一致すれば同じとする。
const strip = (s) => s.replace(/`/g, '').replace(/[(（][^()（）]*[)）]/g, '').replace(/\s+/g, '');
const keyTpl = (c) => strip(c[1] || '');
const keyRule = (c) => { const m = (c[0] || '').match(/規則「([^」]+)」/); return strip(m ? m[1] : c[0] || ''); };
const sameKey = (x, y) => x !== '' && y !== '' && (x.startsWith(y) || y.startsWith(x));

// 起動した順に行を見て、ほかの返り値の、まだ使っていない同じ行を探し、2 体以上にあれば最初の 1 体の行で 1 行にする。
const merge = (kind, locCol, key) => {
  const used = results.map((r) => r[kind].map(() => false));
  const out = [];
  results.forEach((r, i) => r[kind].forEach((line, j) => {
    if (used[i][j]) return;
    const c = cellsOf(line);
    const hits = [[i, j]];
    results.forEach((o, k) => {
      if (k <= i) return;
      const at = o[kind].findIndex((l2, j2) => !used[k][j2] && sameKey(key(cellsOf(l2)), key(c)) && near(loc(cellsOf(l2)[locCol] || ''), loc(c[locCol] || '')));
      if (at >= 0) hits.push([k, at]);
    });
    if (hits.length < 2) return;
    for (const [k, at] of hits) used[k][at] = true;
    out.push(line);
  }));
  return out;
};
const rowsOf = (name) => read(name).split('\n').map((l) => l.trim()).filter((l) => l.startsWith('|'));
const tpl = [...merge('tpl', 2, keyTpl), ...rowsOf('写しの指摘.md'), ...rowsOf('スクリプトの指摘.md')];
const rule = merge('rule', 1, keyRule);
let count;
try { count = listTargetFiles(D).length; } catch (e) { fail(`指摘の一覧の文を作れない(${D} の下を読めない(${e.code || e.message}))。`, `${D} の権限を確かめてから、もう一度実行する。`); }

console.log([
  '# 指摘の一覧', '', '## 雛形の照合', '| 項目 | 雛形の該当行 | 対象の箇所 | 違い |', '|---|---|---|---|', ...tpl, '',
  '## 規約の照合', '| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |', '|---|---|---|---|', ...rule, '',
  `比べたファイル: ${count} 件`, `雛形の違反: ${tpl.length} 件`, `規約の違反: ${rule.length} 件`,
].join('\n'));

// 結果の JSON は、照合の履歴を記録する道具が読む。書き先が対象のスキルの中だと照合の対象が変わるので、外だけに書く
if (resultFile) {
  const values = JSON.parse(read('手順の進め方の値.json'));
  if (!values['スキルの中身のハッシュ値'] || !values['照合を始めた日時']) fail('結果の JSON を書けない(手順の進め方の値.json に、スキルの中身のハッシュ値か、照合を始めた日時がない)。', 'step 3-2 から next.mjs を実行し直してから、もう一度実行する。');
  const real = fs.realpathSync(D);
  const target = path.resolve(resultFile);
  const parent = fs.existsSync(path.dirname(target)) ? fs.realpathSync(path.dirname(target)) : '';
  if (!parent || parent === real || parent.startsWith(real + path.sep) || fs.existsSync(target)) fail(`結果の JSON を書けない(${target} が、対象のスキルのフォルダの外の、あるフォルダの下の、まだないファイルでない)。`, '結果の JSON の書き先を決め直してから、もう一度実行する。');
  const found = [...tpl.map((l) => cellsOf(l)).map((c) => `${c[2]}: ${c[1]}: ${c[3]}`), ...rule.map((l) => cellsOf(l)).map((c) => `${c[1]}: ${c[0]}: ${c[2]}`)];
  const result = { 種類: '突き合わせ', スキル: path.basename(real), 日時: values['照合を始めた日時'], スキルの中身のハッシュ値: values['スキルの中身のハッシュ値'], 合否: found.length === 0 ? '合格' : '不合格', 件数: { 合格: 0, 不合格: found.length, 判定できない: 0, 未実施: 0 }, 指摘: found.map((理由) => ({ 結果: '指摘', 理由 })) };
  try { fs.writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`); } catch (e) { fail(`結果の JSON を書けない(${target}(${e.code}))。`, '書き先のフォルダの権限を確かめてから、もう一度実行する。'); }
}
