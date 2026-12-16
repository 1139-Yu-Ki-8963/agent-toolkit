#!/usr/bin/env node
// 目的: 直す前の写しと対象のスキルのフォルダの差分を取り、差分の行を、承認した直しの記録の対ごとに分けて「判定する差分の一覧」にし、どの対にも当たらない行をファイルごとに「直しの記録にない差分」にする
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"
// 読むもの: <一時フォルダのパス>/直す前の写し/ の下と、対象のスキルのフォルダの下のすべてのファイル、<一時フォルダのパス>/承認した直しの記録.json
// 書くもの: <一時フォルダのパス>/直す前の写しとの差分.txt(違うファイルごとの「=== <フォルダからの相対パス>」の行と、直す前の写しのほうが回数の多い行(先頭「- 」、回数の差の分)と、対象のスキルのフォルダのほうが回数の多い行(先頭「+ 」、回数の差の分)。違うファイルが 0 件なら空)と、<一時フォルダのパス>/差分の分け方.json。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は判定する差分が 1 件以上。3 は判定する差分が 0 件。1 は中止(差分を取れない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath } from './read-markdown.mjs';
import { shown } from './apply-fixes.mjs';

// 2 つのフォルダの、空でない行の回数の差。ファイルの並びは相対パスの文字の順、行の並びは、ファイルの中で最初に出た順
export function diffFolders(a, b) {
  const walk = (d, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), path.join(r, e.name)) : [path.join(r, e.name)]));
  const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n') : []);
  const count = (ls) => { const m = new Map(); for (const l of ls) if (l) m.set(l, (m.get(l) || 0) + 1); return m; };
  const out = [];
  for (const f of [...new Set([...walk(a), ...walk(b)])].sort()) {
    const x = lines(path.join(a, f));
    const y = lines(path.join(b, f));
    if (x.join('\n') === y.join('\n')) continue;
    const cx = count(x);
    const cy = count(y);
    const minus = [];
    const plus = [];
    for (const [l, n] of cx) for (let i = cy.get(l) || 0; i < n; i++) minus.push(l);
    for (const [l, n] of cy) for (let i = cx.get(l) || 0; i < n; i++) plus.push(l);
    out.push({ ファイル: f.split(path.sep).join('/'), 消えた行: minus, 追加した行: plus });
  }
  return out;
}

export const diffText = (sections) => sections.map((s) => [`=== ${s.ファイル}`, ...s.消えた行.map((l) => `- ${l}`), ...s.追加した行.map((l) => `+ ${l}`)].join('\n')).join('\n') + (sections.length > 0 ? '\n' : '');

// 差分の行が、対の文の行の 1 つと、一方がもう一方を含む関係にあるか(文の一部だけを直した対でも、行は当たる)
const touches = (line, text) => String(text).split('\n').some((t) => t.trim() !== '' && (line.includes(t) || t.includes(line)));

export function splitByPairs(sections, pairs) {
  const groups = pairs.map(() => ({ 消えた行: [], 追加した行: [] }));
  const rest = [];
  for (const s of sections) {
    const own = pairs.map((p, i) => ({ p, i })).filter((x) => x.p.ファイル === s.ファイル);
    const left = { ファイル: s.ファイル, 消えた行: [], 追加した行: [] };
    for (const l of s.消えた行) { const hit = own.find((x) => touches(l, x.p.前の文)); if (hit) groups[hit.i].消えた行.push(l); else left.消えた行.push(l); }
    for (const l of s.追加した行) { const hit = own.find((x) => touches(l, x.p.後の文)); if (hit) groups[hit.i].追加した行.push(l); else left.追加した行.push(l); }
    if (left.消えた行.length + left.追加した行.length > 0) rest.push(left);
  }
  const judged = [];
  groups.forEach((g, i) => {
    if (g.消えた行.length + g.追加した行.length === 0) return;
    judged.push({ 番号: judged.length + 1, ファイル: pairs[i].ファイル, 消えた行: g.消えた行, 追加した行: g.追加した行, 直しの番号: i, 指摘の番号: pairs[i].指摘の番号 });
  });
  return { 判定する差分の一覧: judged, 直しの記録にない差分: rest };
}

function main(argv) {
  const [tmp, target] = argv;
  if (!tmp || !target) {
    process.stderr.write('呼び出しの誤り: node scripts/split-diff.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  let pairs = [];
  try { pairs = JSON.parse(fs.readFileSync(path.join(tmp, '承認した直しの記録.json'), 'utf8')).直し ?? []; } catch { stop(1, `${path.join(tmp, '承認した直しの記録.json')} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); }
  const all = [...new Set(pairs.map((p) => shown(target, p.ファイル)))].join('、') || 'なし';
  let sections;
  try { sections = diffFolders(path.join(tmp, '直す前の写し'), resolvePath(target)); } catch { stop(1, '直す前の写しと対象のスキルのフォルダの差分を取れない。', `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`); }
  fs.writeFileSync(path.join(tmp, '直す前の写しとの差分.txt'), diffText(sections));
  const result = splitByPairs(sections, pairs);
  fs.writeFileSync(path.join(tmp, '差分の分け方.json'), JSON.stringify(result, null, 2) + '\n');
  process.stdout.write(`判定する差分: ${result.判定する差分の一覧.length} 件、直しの記録にない差分: ${result.直しの記録にない差分.length} 件\n`);
  return result.判定する差分の一覧.length > 0 ? 0 : 3;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
