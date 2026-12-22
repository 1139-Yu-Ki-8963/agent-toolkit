#!/usr/bin/env node
// 目的: 書いたテストケースの JSON(と前の回の JSON)から、チャットの報告の文面を、assets/手順の進め方/チャットの報告の表示.md の形で出す
// 引数: "<テストケースの JSON のパス>" "<テスト仕様書の HTML のパス>" "<HTML の確かめの結果の 1 行>" [--prev "<前の回の JSON のパス>"] [--json-unchanged] [--html-unchanged] [--note "<選び方の補足>"]
// 読むもの: テストケースの JSON、--prev の JSON、references/テストの種類.md(結合のときだけ)
// 書くもの: なし(標準出力に報告の文面を出す)
// 終了コード: 0 は出した。2 は引数か JSON の誤り(標準エラーに「理由:」と「ユーザーが次にすること:」の 2 行)
import fs from 'node:fs';

const fail = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); process.exit(2); };
const args = process.argv.slice(2);
const pos = [];
let prevPath = null, jsonUnchanged = false, htmlUnchanged = false, note = '';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--prev' && i + 1 < args.length) prevPath = args[++i];
  else if (args[i] === '--note' && i + 1 < args.length) note = args[++i];
  else if (args[i] === '--json-unchanged') jsonUnchanged = true;
  else if (args[i] === '--html-unchanged') htmlUnchanged = true;
  else pos.push(args[i]);
}
if (pos.length !== 3) fail('引数が、"<テストケースの JSON のパス>" "<テスト仕様書の HTML のパス>" "<HTML の確かめの結果の 1 行>" の形でない', 'スキルの手順の誤りとして、チャットで AI に伝える');
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fail(`${p} を JSON として読めない`, 'パスを確かめてから、もう一度実行する'); } };
const [jsonPath, htmlPath, htmlCheck] = pos;
const cur = read(jsonPath);
const prev = prevPath === null ? null : read(prevPath);
const sec = cur['節'];
const st = sec['今回の状態'];
const list = (a) => (a.length === 0 ? 'なし' : a.join('、'));
const kinds = ['欠落', '矛盾', '曖昧'];
const findings = sec['テストベースへの指摘'];
const kindCount = Object.fromEntries(kinds.map(k => [k, new Set(findings.filter(r => r['種類'] === k).map(r => r['番号'])).size]));
const total = findings.length;
const ok = sec['網羅'].filter(r => r['網羅'] === '○').length;
const ng = sec['網羅'].filter(r => r['網羅'] === '×').length;
const candidatesLeft = sec['読んだ範囲']['候補'].filter(c => c['扱い'] === '読んだが、テストケースにしていない').length;
const chosen = st['調べた候補'] + note;

const lines = ['テストケースを作りました'];
lines.push(`- テストケースの JSON: ${jsonPath}${jsonUnchanged ? '(変更なし)' : ''}`);
lines.push(`- テスト仕様書の HTML: ${htmlPath}${htmlUnchanged ? '(変更なし)' : ''}(${htmlCheck})`);
lines.push(`- 網羅: 確かめている ${ok} 件、確かめていない ${ng} 件、全 ${ok + ng} 件(${jsonPath} の \`節.網羅\`)`);
if (prev === null) lines.push(`- 前の回との差: なし(この工程の 1 回目)。調べた候補: ${chosen}`);
else {
  const before = st['仮に決めた点の件数']['前の回'] === null ? prev['節']['仮に決めた点'].length : st['仮に決めた点の件数']['前の回'];
  lines.push(`- 前の回との差: 消えた指摘 ${st['消えた指摘'].length} 件(${list(st['消えた指摘'])})、増えた指摘 ${st['増えた指摘'].length} 件(${list(st['増えた指摘'])})、残った指摘 ${st['残った指摘'].length} 件。仮に決めた点 ${before} 件 → ${sec['仮に決めた点'].length} 件。調べた候補: ${chosen}`);
}
if (prev === null) lines.push('- テストケースの前の回との差: なし(この工程の 1 回目)');
else {
  const add = st['追加したテストケース'], del = st['消したテストケース'], chg = st['中身が変わったテストケース'];
  const chgIds = chg.map(x => (typeof x === 'string' ? x : x['ID']));
  const redo = [...new Set([...add, ...chgIds])].sort();
  const chgText = chg.map(x => (typeof x === 'string' ? x : `${x['ID']}(${[].concat(x['欄'] || x['作り直した欄'] || []).join('、')})`));
  lines.push(`- テストケースの前の回との差: 追加した ${add.length} 件(${list(add)})、消した ${del.length} 件(${list(del)})、中身が変わった ${chg.length} 件(${list(chgText)})。承認し直すテストケース: ${list(redo)}(${jsonPath} の \`節.今回の状態\`)`);
}
let moved;
if (prev === null) moved = 'なし(この工程の 1 回目)';
else if (prev['節']['見出しの分け方'].length === 0) moved = 'なし(前の回の JSON の `節.見出しの分け方` が空)';
else {
  // 同じ名前の見出しは、ファイルの中の何個目か(行は行の順に並ぶ)で見分ける
  const numbered = (rows) => { const seen = new Map(); return rows.map(r => { const name = r['ファイル'] + '\n' + r['見出し']; const n = (seen.get(name) || 0) + 1; seen.set(name, n); return { r, n, key: name + '\n' + n }; }); };
  const before = new Map(numbered(prev['節']['見出しの分け方']).map(x => [x.key, x.r['分け方']]));
  const now = numbered(sec['見出しの分け方']);
  const many = new Set(now.filter(x => x.n > 1).map(x => x.r['ファイル'] + '\n' + x.r['見出し']));
  const diff = now.filter(x => before.has(x.key) && before.get(x.key) !== x.r['分け方'])
    .map(x => `${x.r['ファイル']} の ${x.r['見出し']}${many.has(x.r['ファイル'] + '\n' + x.r['見出し']) ? `の ${x.n} 個目` : ''}(${before.get(x.key)} → ${x.r['分け方']})`);
  moved = diff.length === 0 ? 'なし' : diff.join('、');
}
lines.push(`- 前の回と分け方が変わった見出し: ${moved}`);
lines.push(`- テストベースへの指摘: ${jsonPath} の \`節.テストベースへの指摘\`(今回の${cur['工程']}で ${total} 件。欠落 ${kindCount['欠落']} 件、矛盾 ${kindCount['矛盾']} 件、曖昧 ${kindCount['曖昧']} 件)`);
lines.push(`- 仮に決めた点: ${sec['仮に決めた点'].length} 件(${jsonPath} の \`節.仮に決めた点\`)`);
lines.push(`- 足りない箇所: ${sec['足りない箇所'].length} 件(${jsonPath} の \`節.足りない箇所\`)`);
lines.push(`- テストしない範囲: ${jsonPath} の \`節.テストしない範囲\``);
lines.push(`- 読んだ範囲: テストベースの ${sec['読んだ範囲']['ファイル'].length} ファイルを最後の行まで読んだ(${jsonPath} の \`節.読んだ範囲\`)`);
lines.push(`- 読んだが、テストケースにしていない候補: ${candidatesLeft} 件(${jsonPath} の \`節.読んだ範囲\`)`);
const out = sec['網羅'].filter(r => r['確かめていない理由'].startsWith('どの候補の流れにも入らなかった'));
if (out.length === 0) lines.push('- どの候補にも入らなかった見出し: なし');
else {
  const parts = out.map(r => `${r['確かめるべきもの'].replace(/^工程の単位: /, '')}${(r['確かめていない理由'].match(/[(（].*[)）]/) || [''])[0]}`);
  lines.push(`- どの候補にも入らなかった見出し: ${parts.join('、')}(${jsonPath} の \`節.網羅\`)`);
}
if (cur['工程'] === '結合') {
  const table = fs.readFileSync(new URL('../references/テストの種類.md', import.meta.url), 'utf8');
  const names = (table.split(/^## 結合$/m)[1] || '').split(/^## /m)[0].split('\n').filter(l => l.startsWith('|')).slice(2).map(l => l.split('|')[1].trim());
  lines.push(`- テストケースが 0 件のテストの種類: ${list(names.filter(n => !cur['テストケース'].some(c => c['テストの種類'] === n)))}`);
}
process.stdout.write(lines.join('\n') + '\n');
