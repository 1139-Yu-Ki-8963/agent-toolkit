#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)が、シナリオの決まり(すべてのシナリオが実在する出典を持つ、仮に決めた点がシナリオから指される、網羅の × の行が足りない箇所と指摘を持つ、出典が確定した置き場の中にある)に合うかを確かめる。工程が総合で「業務の結果を変える条件」の置き場に条件の表があるときは、表の形と、表の全部の行がどれかのシナリオの出典か、数えなかった流れの出典にあることも確かめる。
// 引数: "<シナリオの JSON のパス>" [--root "<業務の資料の相対パスを解くフォルダ>"](既定は今のフォルダ)
// 読むもの: 引数の JSON、JSON の `シナリオ[].出典` と `確定した置き場` が指すファイル
// 書くもの: なし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validateScenarios(obj, root) は、外れの文字列の配列を返す(外れがなければ空の配列)
'use strict';
const fs = require('fs');
const path = require('path');
const { expectedFields } = require('./take-business.js');

const boundsOf = (r) => { const [a, b] = String(r).split('-').map(Number); return [a, b ?? a]; };

// 総合の条件の表。列は、この 4 つをこの順に持つ
const CONDITION_INFO = '業務の結果を変える条件';
const CONDITION_COLUMNS = ['条件', '取る値', 'その値で変わる業務の結果', '根拠'];
// 行頭と行末の | は空のセルになるので先に外し、\| はセルの中の文字なので区切りに使わない
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
const separator = (line) => line !== undefined && line.includes('-') && /^[\s|:-]+$/.test(line);

// 値の中の区切りの記号のうち、数値の桁区切りと日付の区切りは、値を分ける記号に数えない
const manyValues = (value) => /[、,，\/／]|または|もしくは/.test(value
  .replace(/(?<=[0-9０-９])[,，](?=[0-9０-９]{3}(?![0-9０-９]))/g, '')
  .replace(/(?<![0-9０-９])(?:[0-9０-９]{4}[\/／][0-9０-９]{1,2}(?:[\/／][0-9０-９]{1,2})?|[0-9０-９]{1,2}[\/／][0-9０-９]{1,2})(?![0-9０-９])/g, ''));

// 置き場の行の範囲にある条件の表の行を、1 行ずつ返す。決まった列の名前を 2 つ以上持つ表か、「条件」で始まる列と「値」を持つ列がある表を、条件の表とする
function conditionRows(obj, root, err) {
  const out = new Map();
  for (const place of (obj['確定した置き場'] || []).filter((p) => p['情報'] === CONDITION_INFO)) {
    let lines;
    // 改行が CRLF の資料でも、行末の文字がセルの値に残らないようにする
    try { lines = fs.readFileSync(path.resolve(root, place['ファイル']), 'utf8').split(/\r?\n/); } catch { err('確定した置き場', `ファイルを読めない: ${place['ファイル']}`); continue; }
    const [a, b] = boundsOf(place['行の範囲']);
    for (let i = a - 1; i < Math.min(b, lines.length); i++) {
      if (!lines[i].includes('|') || !separator(lines[i + 1])) continue;
      const head = cellsOf(lines[i]);
      const named = head.filter((c) => CONDITION_COLUMNS.includes(c)).length;
      if (named < 2 && !(head.some((c) => c.startsWith('条件')) && head.some((c) => c.includes('値')))) continue;
      const at = `${place['ファイル']} の ${i + 1} 行の条件の表`;
      if (head.join('|') !== CONDITION_COLUMNS.join('|')) { err(at, `列が「${CONDITION_COLUMNS.join('」「')}」の 4 つでない: ${head.join('、')}`); continue; }
      const count = new Map();
      for (let j = i + 2; j < lines.length && lines[j].includes('|'); j++) {
        const cells = cellsOf(lines[j]);
        const row = `${place['ファイル']} の ${j + 1} 行`;
        if (cells.length !== 4) { err(row, `条件の表の行の列の数が ${cells.length} である(4 にする)`); continue; }
        const [name, value] = cells;
        if (!name || !value) err(row, '条件の表の行の「条件」か「取る値」が空である');
        else if (manyValues(value)) err(row, `条件の表の 1 行に、値が 2 つ以上ある: ${value}(値 1 つにつき 1 行にする)`);
        count.set(name, (count.get(name) || 0) + 1);
        out.set(`${path.resolve(root, place['ファイル'])}\u0000${j + 1}`, { file: path.resolve(root, place['ファイル']), line: j + 1, name, value, at: row });
      }
      for (const [name, n] of count) if (n < 2) err(at, `条件「${name}」の行が 1 行しかない(1 つの条件に 2 行以上を書く)`);
    }
  }
  return [...out.values()];
}

// 出典の並びのどれにも持たれていない条件の表の行を返す。同じ条件の 2 行以上にまたがる出典は、どの値を確かめるかが決まらないので数えない
function unheldRows(rows, sources, root) {
  const list = sources.map((s) => ({ file: path.resolve(root, s['ファイル']), range: boundsOf(s['行の範囲']) }));
  return rows.filter((row) => !list.some((s) => s.file === row.file && s.range[0] <= row.line && row.line <= s.range[1]
    && rows.filter((x) => x.file === row.file && x.name === row.name && s.range[0] <= x.line && x.line <= s.range[1]).length === 1));
}

// 条件の表のすべての行が、どれかのシナリオの出典にあるかを確かめる。数えなかった流れの出典にあるだけの行は、シナリオの出典にある行に入れない
function checkConditionTable(obj, root, err) {
  if (obj['工程'] !== '総合') return;
  const rows = conditionRows(obj, root, err);
  const sources = (obj['シナリオ'] || []).flatMap((s) => s['出典'] || []);
  for (const row of unheldRows(rows, sources, root)) err(row.at, `条件の表の行(条件「${row.name}」の値「${row.value}」)を出典に持つシナリオが無い`);
}

const headingNames = (text) => {
  const names = new Set();
  // 改行が CRLF の資料でも、見出しの名前が LF の資料と同じになるようにする
  for (const line of text.split(/\r?\n/)) {
    // 見出しは、行頭の 1〜6 個の「#」と空白に続く名前とする(出典の見出しの名前が、業務の資料にあるかを見るため)
    const m = line.match(/^#{1,6}\s+(.*?)\s*$/);
    if (m) names.add(m[1]);
  }
  return names;
};

function validateScenarios(obj, root) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  const scenarios = Array.isArray(obj && obj['シナリオ']) ? obj['シナリオ'] : [];
  if (scenarios.length === 0) err('シナリオ', '1 件もない');
  const cache = new Map();
  const load = (file) => {
    const full = path.resolve(root, file);
    if (!cache.has(full)) {
      let text = null;
      try { text = fs.readFileSync(full, 'utf8'); } catch { text = null; }
      // 行の数は、末尾の改行の分を 1 行に数えないため、末尾が改行のときは 1 を引く。
      cache.set(full, text === null ? null : { lines: text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0), headings: headingNames(text) });
    }
    return cache.get(full);
  };
  const names = new Set();
  const noBusiness = new Set();
  const allFiles = Array.isArray(obj && obj['業務の資料']) ? obj['業務の資料'] : [];
  const usedProvisional = new Set();
  scenarios.forEach((sc, i) => {
    const p = `シナリオ[${i}](${sc && sc.ID})`;
    if (names.has(sc['名前'])) err(`${p}.名前`, `名前が重複している: ${sc['名前']}`);
    names.add(sc['名前']);
    if (!Array.isArray(sc['出典']) || sc['出典'].length === 0) { err(`${p}.出典`, '出典がない'); return; }
    const stepSources = (Array.isArray(sc['流れ']) ? sc['流れ'] : []).map((st, j) => [st && st['出典'], `${p}.流れ[${j}].出典`]).filter(([s]) => s);
    sc['出典'].map((src, j) => [src, `${p}.出典[${j}]`]).concat(stepSources).forEach(([src, sp]) => {
      const info = load(src['ファイル']);
      if (!info) { err(`${sp}.ファイル`, `業務の資料を読めない: ${src['ファイル']}`); return; }
      if (src['見出し'] !== '(見出しの前)' && !info.headings.has(src['見出し'])) err(`${sp}.見出し`, `${src['ファイル']} に、この名前の見出しがない: ${src['見出し']}`);
      // 行の範囲は、「<開始行>-<終了行>」か「<行>」の形に限る(ファイルの行の数に入るかを、このあとの数で見るため)
      const m = String(src['行の範囲']).match(/^(\d+)(?:-(\d+))?$/);
      if (!m) { err(`${sp}.行の範囲`, `形が <開始行>-<終了行> か <行> でない: ${src['行の範囲']}`); return; }
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (a < 1 || b < a || b > info.lines) err(`${sp}.行の範囲`, `ファイルの行(1〜${info.lines})の外か、終了行が開始行より小さい: ${src['行の範囲']}`);
    });
    // 業務とドメインは、出典の業務の資料から決まった取り方で取った値と同じ(AI が名前を作らない)
    const want = expectedFields(root, sc, allFiles, Array.isArray(obj && obj['業務の指定']) ? obj['業務の指定'] : []);
    if (sc['業務'] !== want['業務']) err(`${p}.業務`, `出典から取った業務の名前(${want['業務']})と違う: ${JSON.stringify(sc['業務'])}`);
    if (sc['ドメイン'] !== want['ドメイン']) err(`${p}.ドメイン`, `出典から取ったドメインの名前(${JSON.stringify(want['ドメイン'])})と違う: ${JSON.stringify(sc['ドメイン'])}`);
    if (!want['取れた']) noBusiness.add(((sc['流れ'] && sc['流れ'][0] && sc['流れ'][0]['出典']) || sc['出典'][0])['ファイル']);
    for (const n of sc['仮の番号'] || []) usedProvisional.add(n);
  });
  const sections = (obj && obj['節']) || {};
  const places = Array.isArray(obj && obj['確定した置き場']) ? obj['確定した置き場'] : [];
  if (places.length > 0) {
    scenarios.forEach((sc) => (sc['出典'] || []).map((src, j) => [src, `出典[${j}]`])
      .concat((sc['流れ'] || []).map((st, j) => [st && st['出典'], `流れ[${j}].出典`]).filter(([src]) => src))
      .forEach(([src, where]) => {
        const [a, b] = boundsOf(src['行の範囲']);
        const inside = places.some((p) => path.resolve(root, p['ファイル']) === path.resolve(root, src['ファイル']) && boundsOf(p['行の範囲'])[0] <= a && b <= boundsOf(p['行の範囲'])[1]);
        if (!inside) err(`シナリオ(${sc.ID}).${where}`, `確定した置き場の外の行を指す: ${src['ファイル']} ${src['行の範囲']}`);
      }));
    checkConditionTable(obj, root, err);
  }
  for (const row of sections['仮に決めた点'] || []) {
    if (!usedProvisional.has(row['番号'])) err(`節.仮に決めた点(仮-${row['番号']})`, 'どのシナリオからも指されていない');
  }
  const missing = new Map();
  for (const row of sections['足りない箇所'] || []) missing.set(row['名前'], row);
  for (const file of noBusiness) if (!missing.has(`業務の名前: ${file}`)) err(`節.足りない箇所(業務の名前: ${file})`, '見出しがなく業務の名前を取れないファイルなのに、足りない箇所の行がない');
  for (const row of sections['網羅'] || []) {
    if (row['網羅'] !== '×') continue;
    const hit = missing.get(`${row['種類']}: ${row['確かめるべきもの']}`);
    if (!hit) { err(`節.網羅(${row['確かめるべきもの']})`, '× の行に当たる足りない箇所の行がない(名前は「<種類>: <確かめるべきもの>」)'); continue; }
    if (!String(row['確かめていない理由']).includes(hit['指摘'])) err(`節.網羅(${row['確かめるべきもの']})`, `確かめていない理由が、足りない箇所の指摘(${hit['指摘']})を持たない`);
  }
  return errors;
}

// 外れから、次にすることを決める。条件の表の形と値の外れは、直す資料を指す。ほかの外れは other の案内にする
function nextAction(errors, other) {
  // シナリオの側で直す外れ(出典に無い行)を除き、資料の側で直す外れだけから、直す資料の名前を取る
  const inDocument = (m) => m.match(/^(.+?) の \d+ 行(?:の条件の表)?: (?!条件の表の行\(条件)/)?.[1];
  const docs = [...new Set(errors.map(inDocument).filter(Boolean))];
  if (!docs.length) return other;
  const fix = `資料 ${docs.join('、')} の条件の表を直してから、もう一度頼む`;
  return errors.every(inDocument) ? fix : `${fix}。ほかの行は、${other}`;
}

module.exports = { validateScenarios, conditionRows, unheldRows, nextAction };

if (require.main === module) {
  const args = process.argv.slice(2);
  let root = process.cwd();
  const i = args.indexOf('--root');
  if (i >= 0) { root = args[i + 1] || ''; args.splice(i, 2); }
  if (args.length !== 1 || !root) {
    process.stderr.write('理由: 引数が、node check-scenarios.js <シナリオの JSON のパス> [--root <フォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    process.stderr.write(`理由: ${args[0]} を JSON として読めない(${e.code || e.message})\nユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する\n`);
    process.exit(1);
  }
  const errors = validateScenarios(obj, root);
  if (errors.length > 0) {
    const next = nextAction(errors, '上の行の箇所を直してから、もう一度実行する');
    process.stderr.write(`理由: シナリオの決まりから外れた箇所が ${errors.length} 件ある\n${errors.join('\n')}\nユーザーが次にすること: ${next}\n`);
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
