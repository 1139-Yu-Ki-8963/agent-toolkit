#!/usr/bin/env node
// 目的: 未決で、使える決定にもない仮と、使う人が決め直すと挙げた仮ごとに、使う人へ聞く材料を一時フォルダに書く。決め直す番号は、このスクリプトが依頼の文面と回答の文から読む
// 引数: <テストケースの JSON のパス> <一時フォルダのパス> [--依頼の文 <パス>](「決め直」を含む文の仮の番号を読む) [--直す点の文 <パス>](決めた値の確認の質問への「その他」の回答。文の仮の番号を読む。仮の語がなく番号だけの並びのときは、その番号を読む)
// 読むもの: テストケースの JSON、<一時フォルダ>/使える決定の一覧.json(読む直前に ../references/使える決定の一覧.schema.json で確かめる)、--依頼の文 と --直す点の文 のファイル、<一時フォルダ>/仮ごとの材料の一覧.json(あるとき。前に挙げた決め直す仮を残す)
// 書くもの: <一時フォルダ>/仮ごとの材料の一覧.json(形は ../references/仮ごとの材料の一覧.schema.json。書いた直後に確かめる。仮ごとに、節の指摘の欄と、仮の値が入る文を持つ。決め直す仮は、前の決定も持つ)。標準出力に件数と聞き直す番号(--直す点の文 から読んだ番号)の JSON
// 終了コード: 0 材料が 1 件以上、1 読めない・形に外れる(Ajv で確かめる)、2 引数の誤り、3 挙げた番号が節にないか、節で決めた仮になっている、5 材料が 0 件(聞く仮なし。正常で、次の工程へ進む合図)、6 依頼の文面が決め直しを頼んでいて、番号を読み取れない

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fail, readJson, provisionalRows, isDecided, usingTestCases, valueSentence, checkFileShape } from './hash-provisional.mjs';

const USAGE = '<テストケースの JSON> <一時フォルダ> [--依頼の文 <パス>] [--直す点の文 <パス>] を渡す';
const textPaths = {};
const pos = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--依頼の文' || args[i] === '--直す点の文') {
    if (!args[i + 1]) fail(`${args[i]} のパスがない`, USAGE, 2);
    textPaths[args[i]] = args[++i];
  } else pos.push(args[i]);
}
const [jsonPath, tmp, ...extra] = pos;
if (!jsonPath || !tmp || extra.length > 0) fail('引数が足りないか、多い', USAGE, 2);

// 「仮-4」「仮の番号 4」「仮の4」と、それに続けて並べた番号(「仮-4、7」「仮-4 と 仮-7」)と範囲(「仮-4〜6」)に当てる。ファイル名の中の数字は拾わない。
// 「仮」の付かない続きの数は、後ろに単位などがないときだけ番号にする(「仮-4、30分にして」の 30 は拾わない)
const HEAD = '仮(?:の番号|番号|の)?\\s*[-−‐‑–]?\\s*';
const BARE = '\\d+(?=\\s*(?:番|[、,・。)」~〜]|と|を|も|は|の|および|及び|決|$))';
const NEXT = `(?:\\s*(?:[、,・]|と|および|及び|[~〜])\\s*(?:${HEAD}\\d+|${BARE}))`;
const LISTED = new RegExp(`${HEAD}\\d+${NEXT}*`, 'gm');
function numbersIn(text) {
  return [...text.matchAll(LISTED)].flatMap((m) => {
    // 一覧の後ろの字は m[0] の外にあるので、m[0] の中の数はすべて番号である。「4~6」は間の番号も入れる
    const out = [];
    for (const [, from, to] of m[0].matchAll(/(\d+)(?:\s*[~〜]\s*(?:仮(?:の番号|番号|の)?\s*[-−‐‑–]?\s*)?(\d+))?/g)) {
      for (let n = Number(from); n <= Number(to ?? from) && out.length < 1000; n++) out.push(n);
    }
    return out;
  });
}
// 全角の数字と記号でも読めるように、NFKC でそろえる
function readText(option) {
  if (!textPaths[option]) return '';
  try {
    return readFileSync(textPaths[option], 'utf8').normalize('NFKC');
  } catch {
    return fail(`ファイルを読めない: ${textPaths[option]}`, 'パスを確かめて、もう一度実行する');
  }
}
// 「決め直して:」の次の行からの箇条書きは、同じ文として読む
const requestText = readText('--依頼の文').replace(/:((?:\s*\n\s*[-・*]?\s*仮[^\n]*)+)/g, (m, list) => `:${list.replace(/\s*\n\s*[-・*]?\s*/g, '、')}`);
// 「決め直さないで」「決め直しは不要」のような打ち消しの文の番号は読まない。「4番」は「決め直」の文の中でだけ番号にする
const asking = requestText.split(/[。\r\n]+/).filter((t) => /決め直|決めなお/.test(t) && !/決め(?:直|なお)(?:さな|さず|し(?:は|も)?(?:不要|しな|せず|いらな|なし))/.test(t));
const fromRequest = asking.flatMap((t) => [...numbersIn(t), ...[...t.matchAll(/(\d+)\s*番/g)].map((x) => Number(x[1]))]);
// 決め直しを頼んでいるのに番号が決まらない依頼は、黙って進めずに止める
if (asking.length > 0 && (fromRequest.length === 0 || asking.some((t) => t.includes('以外')))) {
  fail('決め直す仮の番号を読み取れない', '「仮-<番号> を決め直して」の形で、決め直す番号を挙げて、もう一度依頼する', 6);
}
const fixText = readText('--直す点の文').trim();
let fromFix = numbersIn(fixText);
if (fromFix.length === 0) {
  // 「仮」のない回答は、番号だけの並びか、「4番」か、行の先頭の「4:」「4 を」の番号を読む
  fromFix = /^[\d\s、,・と番]+$/.test(fixText) ? (fixText.match(/\d+/g) ?? []).map(Number)
    : [...fixText.matchAll(/(\d+)\s*番|^\s*(\d+)\s*(?::|を)/gm)].map((m) => Number(m[1] ?? m[2]));
}
fromFix = [...new Set(fromFix)].sort((a, b) => a - b);

const json = readJson(jsonPath);
checkFileShape('使える決定の一覧', `${tmp}/使える決定の一覧.json`);
const carried = readJson(`${tmp}/使える決定の一覧.json`);
const carriedNums = new Set((carried['使える決定'] || []).map((d) => d['仮の番号']));

const materialsPath = `${tmp}/仮ごとの材料の一覧.json`;
const before = existsSync(materialsPath) ? (checkFileShape('仮ごとの材料の一覧', materialsPath), readJson(materialsPath)['材料']) : [];
const redo = new Set([...before.filter((m) => m['前の決定']).map((m) => m['仮の番号']), ...fromRequest, ...fromFix]);
const rows = provisionalRows(json);
const missing = [...redo].filter((n) => !rows.some((r) => r['番号'] === n));
if (missing.length > 0) {
  fail(`挙げた仮の番号が、テストケースの JSON の仮にない: ${missing.map((n) => `仮-${n}`).join('、')}`, '節「仮に決めた点」の番号を確かめて、挙げ直す', 3);
}
const fixed = [...redo].filter((n) => isDecided(rows.find((r) => r['番号'] === n)));
if (fixed.length > 0) {
  fail(`挙げた仮は、このテストケースの JSON では決めた値が文に書き込まれていて、決め直せない: ${fixed.map((n) => `仮-${n}`).join('、')}`, '仮を決める前のテストケースの JSON(名前に「仮を決めた版」がないもの)を渡して、もう一度依頼する', 3);
}
const previousOf = new Map((carried['使える決定'] || []).filter((d) => redo.has(d['仮の番号']))
  .map((d) => [d['仮の番号'], { '決めた値': d['決めた値'], '決めた人': d['決めた人'], '決めた日': d['決めた日'] }]));

const materials = rows
  .filter((r) => !isDecided(r) && (!carriedNums.has(r['番号']) || redo.has(r['番号'])))
  // 仮の番号の小さい順に並べるため、数の差で並べ替える。
  .sort((a, b) => a['番号'] - b['番号'])
  .map((r) => ({
    '仮の番号': r['番号'],
    'テストベースのどこが読めなかったか': r['テストベースのどこが読めなかったか'],
    '仮に決めた中身': r['仮に決めた中身'],
    '確かめる相手': r['確かめる相手'],
    '指摘': r['指摘'],
    '使うテストケースの ID': usingTestCases(json, r['番号']).map((tc) => tc['ID']),
    '値が入る文': valueSentence(json, r['番号']),
    ...(previousOf.has(r['番号']) ? { '前の決定': previousOf.get(r['番号']) } : {}),
  }));

writeFileSync(`${tmp}/仮ごとの材料の一覧.json`, JSON.stringify({ '版': '1', '材料': materials }, null, 2) + '\n');
checkFileShape('仮ごとの材料の一覧', `${tmp}/仮ごとの材料の一覧.json`);
process.stdout.write(JSON.stringify({ '件数': materials.length, '聞き直す番号': fromFix }) + '\n');
if (materials.length === 0) process.exit(5);
