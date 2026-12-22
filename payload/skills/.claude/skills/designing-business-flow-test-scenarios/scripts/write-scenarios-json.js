#!/usr/bin/env node
// 目的: AI が書いた部分の JSON を束ねて、シナリオに ID(SC-<番号>)、仮に決めた点に番号、指摘に番号を振り、網羅の表を作り、形とシナリオの決まりを通ったときだけ、シナリオの JSON(シナリオ-<工程>.json)を書く。前の回の JSON があるときは、前のシナリオの ID と番号を変えず、新しいシナリオを足す。
// 引数: "<出力の JSON のパス>" "<工程(結合か総合)>" "<部分の JSON のパス>"... か --parts-dir "<部分の JSON があるフォルダ>"(フォルダの シナリオの部分-<番号>.json を番号の順に読む) [--prev "<前の回の JSON のパス>"] [--root "<業務の資料の相対パスを解くフォルダ>"] [--detail "<詳細設計の資料のパス(ファイルかフォルダ)>"]...(依頼の詳細設計の資料のパス。トップの欄 詳細設計の資料 に書き、そのファイルは 業務の資料 に入れない) [--yes](既にある出力の JSON を、中身が違っても上書きする)
// 読むもの: 部分の JSON(形は references/シナリオの割り出しの決まり.md の章「部分の JSON の形」。部分の番号 1 の部分は、欄 情報の項目の対応 と 情報の項目の指摘 を持てる)、前の回の JSON、`出典` が指す業務の資料
// 書くもの: 出力の JSON(形は references/シナリオの JSON の形.md。形と決まりを通ったときだけ。既にある同じ中身の JSON は書かない。既にある違う中身の JSON は --yes があるときだけ上書きする)。形を確かめるために OS の一時フォルダの下に write-scenarios-json-<乱数> を作り、終わる前に消す。標準出力に、振った番号を持つ JSON を 1 つ出す(書かなかったときは、欄 変更なし が true、上書きの確認が要るときは、上書きするパスの一覧を出す)
// 終了コード: 0 は書けたか、既にある出力と同じ中身で書かなかった。1 は部分か前の回の JSON を読めないか、形か決まりに外れがあり、何も書かなかった。2 は引数の誤り。3 は既にある違う中身の出力があり、--yes がないので書かなかった(標準出力に上書きするパスを出す)
'use strict';
const fs = require('fs');
const { validateFile, assignIdentities, isUnder } = require('./check-scenarios-json.js');
const os = require('os');
const nodePath = require('path');
const { validateScenarios } = require('./check-scenarios.js');
const { expectedFields } = require('./take-business.js');

const SCENARIO_ORDER = ['ID', '名前', '種類', '業務', 'ドメイン', '担い手', '流れ', '始まりの状態', '期待する業務の結果', '出典', '仮の番号', 'シナリオ文', '要素', '区分', '受け渡すデータ', '条件', '条件の文', '業務の結果', '前のシナリオ', '次のシナリオ', '出典の区分', '覆うもの'];
// AI が書く、工程ごとの欄(結合は 区分 と 受け渡すデータ、総合は 条件 と 業務の結果 と 前のシナリオ と 次のシナリオ)と、全工程の欄 シナリオ文 と 出典の区分(結合は必須。総合は、書かないときは「業務の資料」)
const EXTRA_FIELDS = ['シナリオ文', '要素', '区分', '受け渡すデータ', '条件', '条件の文', '業務の結果', '前のシナリオ', '次のシナリオ', '出典の区分', '覆うもの'];

const fail = (code, reason, next) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`);
  process.exit(code);
};
// ID と仮の番号は、「SC-003」のように、数字でない接頭辞とハイフンに数字が続く形なので、数字だけを取り出す
const num = (id) => Number(String(id).replace(/^\D+-/, ''));
const readJson = (p, what) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return fail(1, `${what} ${p} を JSON として読めない(${e.code || e.message})`, 'パスと中身の書き方を確かめてから、もう一度実行する');
  }
};

// 順の先頭に置く欄を決めて、欄の並びをそろえる
const withFirst = (o, first) => { const r = {}; for (const k of first) if (k in o) r[k] = o[k]; for (const k of Object.keys(o)) if (!(k in r)) r[k] = o[k]; return r; };
// 業務の資料の行の文(空白の連続を 1 つの空白にして、前後を除いたもの)。読めないときは null
const lineText = (root, file, line) => {
  try {
    const lines = fs.readFileSync(nodePath.resolve(root, file), 'utf8').split(/\r?\n/);
    return line >= 1 && line <= lines.length ? lines[line - 1].replace(/\s+/g, ' ').trim() : null;
  } catch (e) { return null; }
};

async function main() {
  const args = process.argv.slice(2);
  const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v === undefined ? '' : v; };
  const prevPath = take('--prev');
  const partsDir = take('--parts-dir');
  const yes = (() => { const i = args.indexOf('--yes'); if (i < 0) return false; args.splice(i, 1); return true; })();
  const root = take('--root') || process.cwd();
  // 詳細設計の資料のパス。1 件ごとに --detail を付けて渡す
  const detailArgs = [];
  for (let v = take('--detail'); v !== null; v = take('--detail')) detailArgs.push(v);
  // 業務の指定(依頼の文の「業務の指定」の語を、読点でつないだ文字列)。あるときは、欄「業務」を、指定の語を先に使って決める
  const businessArg = take('--business');
  const designated = (businessArg || '').split(/[、,，]/).map((x) => x.trim()).filter(Boolean);
  if (partsDir !== null && args.length === 2) {
    // 部分の JSON は、フォルダの中の シナリオの部分-<番号>.json を、番号の小さい順に読む
    // 番号の大きさ順に並べるのは、「2 の次が 10」になるように、ファイル名の数字を数として比べるため
    const names = fs.readdirSync(partsDir).filter((f) => /^シナリオの部分-\d+\.json$/.test(f)).sort((a, b) => parseInt(a.replace(/\D+/, ''), 10) - parseInt(b.replace(/\D+/, ''), 10));
    args.push(...names.map((f) => require('path').join(partsDir, f)));
  }
  if (args.length < 3 || !['結合', '総合'].includes(args[1]) || prevPath === '' || root === '' || partsDir === '' || businessArg === '' || detailArgs.includes('')) {
    fail(2, '引数が、node write-scenarios-json.js <出力の JSON のパス> <結合か総合> <部分の JSON のパス>... [--prev <前の回の JSON のパス>] の形でない', '引数をこの形にそろえて、もう一度実行する');
  }
  const [outPath, stage, ...partPaths] = args;
  const prev = prevPath ? readJson(prevPath, '前の回の JSON') : null;
  const parts = partPaths.map((p) => readJson(p, '部分の JSON'));
  const problems = [];
  const prevSec = (prev && prev['節']) || {};
  const prevMax = (prevSec['今回の状態'] && prevSec['今回の状態']['これまでに振った最大の番号']) || {};
  const prevRead0 = prevSec['読んだ範囲'] || {};

  // ---- 部分を束ねる ----
  const pick = (k) => parts.flatMap((p) => (Array.isArray(p[k]) ? p[k] : []));
  const scope = parts.map((p) => p['確かめる範囲']).find((s) => typeof s === 'string' && s.trim() !== '') || (prev && prev['確かめる範囲']) || '';
  const read = { ファイル: [], 候補: [] };
  const prevRead = prevSec['読んだ範囲'] || { ファイル: [], 候補: [] };
  const fileMap = new Map(prevRead['ファイル'].map((r) => [r['テストベースのファイル'], r]));
  for (const p of parts) for (const r of (p['読んだ範囲'] && p['読んだ範囲']['ファイル']) || []) fileMap.set(r['テストベースのファイル'], r);
  read['ファイル'] = [...fileMap.values()];
  const candMap = new Map(prevRead['候補'].map((r) => [r['名前'], r]));
  let nextCand = Math.max(0, ...prevRead['候補'].map((r) => r['番号'])) + 1;
  for (const p of parts) for (const r of (p['読んだ範囲'] && p['読んだ範囲']['候補']) || []) {
    const old = candMap.get(r['名前']);
    candMap.set(r['名前'], { ...r, 番号: old ? old['番号'] : nextCand++ });
  }
  read['候補'] = [...candMap.values()];
  // 見出しの分け方は、見出し 1 つにつき 1 行。今回読んだファイルは今回の行に置き換え、読んでいないファイルは前の回の行を残す
  const prevSplit = prevRead0['見出しの分け方'] || [];
  const runSplit = pick('見出しの分け方').map((r) => ({ 指摘: '', ...r }));
  const runFiles = new Set(runSplit.map((r) => r['ファイル']));
  const keptSplit = prevSplit.filter((r) => !runFiles.has(r['ファイル']));
  if (keptSplit.some((r) => !r['行の範囲'])) fail(1, '前の回の JSON の見出しの分け方が、行の範囲を持たない古い形である', '前の回の JSON を別のフォルダへ移すか名前を変えてから、シナリオを作り直す');
  const fileOrder = [...new Set([...prevSplit, ...runSplit].map((r) => r['ファイル']))];
  const startLine = (r) => Number(String(r['行の範囲']).split('-')[0]);
  const splitRows = [...keptSplit, ...runSplit].sort((a, b) => fileOrder.indexOf(a['ファイル']) - fileOrder.indexOf(b['ファイル']) || startLine(a) - startLine(b));

  // 行の表は、ファイルと行番号ごとに、前の回の行に今回の行を重ねる(2 回目は、前の回に読んだ見出しを束に入れないため)
  const rowMap = new Map();
  for (const r of [...(prevRead0['行の表'] || []), ...parts.flatMap((p) => (p['読んだ範囲'] && p['読んだ範囲']['行の表']) || [])]) rowMap.set(`${r['ファイル']}\u0000${r['行番号']}`, r);
  if (rowMap.size > 0) read['行の表'] = [...rowMap.values()];

  // ---- 仮に決めた点: ラベルに番号を振る ----
  const prevProv = prevSec['仮に決めた点'] || [];
  let nextProv = Math.max(prevMax['仮'] || 0, ...prevProv.map((r) => r['番号'])) + 1;
  const labelNum = new Map();
  const provMap = new Map(prevProv.map((r) => [r['番号'], r]));
  for (const r of pick('仮に決めた点')) {
    if (labelNum.has(r['key'])) { problems.push(`仮に決めた点: key が重複している: ${r['key']}`); continue; }
    const same = prevProv.find((q) => q['テストベースのどこが読めなかったか'].trim() === String(r['テストベースのどこが読めなかったか']).trim());
    const n = same ? same['番号'] : nextProv++;
    labelNum.set(r['key'], n);
    provMap.set(n, { 番号: n, テストベースのどこが読めなかったか: r['テストベースのどこが読めなかったか'], 仮に決めた中身: r['仮に決めた中身'], 確かめる相手: r['確かめる相手'], 指摘: same ? same['指摘'] : '' });
  }
  // key の置き換えは、長い key から行う(下の relabel が使う)
  const labels = [...labelNum.keys()].sort((a, b) => b.length - a.length);
  const relabel = (value) => {
    let s = JSON.stringify(value);
    // 長い key から順に置き換える(短い key が長い key の一部になっていても、長い key を先に置き換えるため)
    for (const k of labels) s = s.split(JSON.stringify(k).slice(1, -1)).join(`仮-${labelNum.get(k)}`);
    return JSON.parse(s);
  };

  // ---- シナリオ: ID を振る ----
  // 業務とドメインは、AI が決めず、take-business.js が出典の業務の資料から取る
  const detailPaths = [...new Set([...((prev && prev['詳細設計の資料']) || []), ...detailArgs])];
  // 業務の資料は、読んだファイルから、詳細設計の資料のファイルを除いたもの
  const allFilesForBusiness = [...new Set([...((prev && prev['業務の資料']) || []), ...read['ファイル'].map((r) => r['テストベースのファイル'])])].filter((f) => !isUnder(root, detailPaths, f));
  const noBusinessFiles = new Set();
  const prevScenarios = (prev && prev['シナリオ']) || [];
  const byName = new Map(prevScenarios.map((s) => [s['名前'], s]));
  let nextSC = Math.max(prevMax['SC'] || 0, ...prevScenarios.map((s) => num(s['ID']))) + 1;
  const finalScenarios = new Map(prevScenarios.map((s) => [s['名前'], s]));
  const links = new Map();
  const added = [];
  const seenNames = new Set();
  for (const raw of pick('シナリオ')) {
    if (seenNames.has(raw['名前'])) { problems.push(`シナリオ: 名前が重複している: ${raw['名前']}`); continue; }
    seenNames.add(raw['名前']);
    const old = byName.get(raw['名前']);
    const id = old ? old['ID'] : `SC-${String(nextSC++).padStart(3, '0')}`;
    if (!old) added.push(id);
    const used = new Set();
    for (const k of raw['仮'] || []) { if (!labelNum.has(k)) problems.push(`シナリオ ${raw['名前']}: 仮に決めた点に無い key: ${k}`); else used.add(labelNum.get(k)); }
    const text = JSON.stringify([raw['名前'], raw['流れ'], raw['始まりの状態'], raw['期待する業務の結果'], raw['担い手'], raw['シナリオ文'], raw['受け渡すデータ'], raw['条件'], raw['業務の結果'], raw['要素'], raw['条件の文']]);
    for (const [k, n] of labelNum) if (text.includes(JSON.stringify(k).slice(1, -1))) used.add(n);
    const body = relabel({ ID: id, 名前: raw['名前'], 種類: raw['種類'], 担い手: raw['担い手'], 流れ: raw['流れ'], 始まりの状態: raw['始まりの状態'], 期待する業務の結果: raw['期待する業務の結果'], 出典: raw['出典'], ...Object.fromEntries(EXTRA_FIELDS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]])) });
    // 結合は、出典の区分を埋めない(書かれていないときは、check-scenarios-json.js が外れにする)
    if (stage === '総合' && body['出典の区分'] === undefined) body['出典の区分'] = '業務の資料';
    body['仮の番号'] = [...used].sort((a, b) => a - b);
    const bd = expectedFields(root, body, allFilesForBusiness, designated);
    body['業務'] = bd['業務'];
    body['ドメイン'] = bd['ドメイン'];
    if (!bd['取れた']) noBusinessFiles.add(body['流れ'][0]['出典']['ファイル']);
    finalScenarios.set(raw['名前'], Object.fromEntries(SCENARIO_ORDER.map((k) => [k, body[k]])));
    links.set(id, raw['覆う'] || []);
  }
  // 前の回のシナリオで今回書き直さないものも、check-scenarios.js と同じ指定で業務とドメインを取り直す
  for (const s of prevScenarios) {
    if (finalScenarios.get(s['名前']) !== s) continue;
    if (designated.length === 1 && s['業務'] !== designated[0]) fail(1, `前の回の JSON に、業務の指定「${designated[0]}」と違う業務のシナリオがある(${s['ID']}: ${s['業務']})`, '出力先のフォルダを業務ごとに分けるか、前の回の JSON を移してから、もう一度頼む');
    const bd = expectedFields(root, s, allFilesForBusiness, designated);
    finalScenarios.set(s['名前'], { ...s, 業務: bd['業務'], ドメイン: bd['ドメイン'] });
  }
  const scenarios = [...finalScenarios.values()].sort((a, b) => num(a['ID']) - num(b['ID']));
  const finalIds = new Set(scenarios.map((s) => s['ID']));
  // 欄 前のシナリオ と 次のシナリオ に書かれたシナリオの名前は、同じ JSON にあるシナリオの ID に置き換える。同じ JSON に無いときは、つながる先の名前のまま残す
  const idByName = new Map(scenarios.map((s) => [s['名前'], s['ID']]));
  for (const s of scenarios) for (const k of ['前のシナリオ', '次のシナリオ']) if (Array.isArray(s[k])) s[k] = s[k].map((n) => idByName.get(n) || n);

  // ---- 仮に決めた点: シナリオから指されるものだけを残す ----
  const referenced = new Set(scenarios.flatMap((s) => s['仮の番号']));
  const provisional = [...provMap.values()].filter((r) => referenced.has(r['番号'])).sort((a, b) => a['番号'] - b['番号']).map(relabel);

  // ---- 網羅 ----
  const itemKey = (kind, name) => `${kind}\u0000${name}`;
  const cover = new Map();
  for (const r of prevSec['網羅'] || []) cover.set(itemKey(r['種類'], r['確かめるべきもの']), { 確かめるべきもの: r['確かめるべきもの'], 種類: r['種類'], シナリオ: (r['シナリオ'] || []).filter((id) => finalIds.has(id)) });
  const keyItem = new Map();
  for (const it of pick('覆うべきもの')) {
    const k = itemKey(it['種類'], it['確かめるべきもの']);
    keyItem.set(it['key'], k);
    if (!cover.has(k)) cover.set(k, { 確かめるべきもの: it['確かめるべきもの'], 種類: it['種類'], シナリオ: [] });
  }
  for (const [id, keys] of links) {
    for (const row of cover.values()) row['シナリオ'] = row['シナリオ'].filter((x) => x !== id);
    for (const key of keys) {
      const k = keyItem.get(key);
      if (!k) { problems.push(`シナリオ ${id}: 覆うべきものに無い key: ${key}`); continue; }
      const row = cover.get(k);
      if (!row['シナリオ'].includes(id)) row['シナリオ'].push(id);
    }
  }

  // ---- 足りない箇所と指摘 ----
  const prevMissing = new Map((prevSec['足りない箇所'] || []).map((r) => [r['名前'], r]));
  const prevFindings = new Map((prevSec['業務の資料への指摘'] || []).map((r) => [r['番号'], r]));
  let nextFinding = Math.max(0, ...prevFindings.keys()) + 1;
  const partMissing = new Map();
  for (const r of pick('足りない箇所')) {
    const k = keyItem.get(r['対象']);
    if (!k) { problems.push(`足りない箇所: 対象が覆うべきものに無い key: ${r['対象']}`); continue; }
    const row = cover.get(k);
    partMissing.set(`${row['種類']}: ${row['確かめるべきもの']}`, r);
  }
  const coverage = [];
  const missing = [];
  const findings = new Map();
  for (const row of cover.values()) {
    row['シナリオ'].sort();
    const covered = row['シナリオ'].length > 0;
    const name = `${row['種類']}: ${row['確かめるべきもの']}`;
    if (covered) { coverage.push({ ...row, 網羅: '○', 確かめていない理由: '' }); continue; }
    const old = prevMissing.get(name);
    const given = partMissing.get(name);
    if (!old && !given) { problems.push(`網羅: 覆えないのに足りない箇所の行がない: ${name}`); continue; }
    // 前の回の指摘の番号は、「指摘-<番号>」の先頭 3 字(指摘-)を除いて数字にする
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    const oldFinding = prevFindings.get(number);
    const f = given || oldFinding;
    findings.set(number, { 番号: number, 種類: (given && given['種類']) || (oldFinding && oldFinding['種類']) || '欠落', 場所: f['場所'], ファイル: f['ファイル'], 行: f['行'], 問題: f['問題'], 直し方の案: f['直し方の案'], 確かめる相手: (given && given['確かめる相手']) || f['確かめる相手'], 影響: f['影響'] });
    missing.push({ 種類: '移るところ', 名前: name, テストベースのどこに書かれていなかったか: given ? given['テストベースのどこに書かれていなかったか'] : old['テストベースのどこに書かれていなかったか'], 確かめる相手: (given && given['確かめる相手']) || f['確かめる相手'], 指摘: `指摘-${number}` });
    coverage.push({ ...row, 網羅: '×', 確かめていない理由: `足りない箇所: ${name}(指摘-${number})` });
  }
  // 情報の項目の対応(前の回の行は、同じ項目の今回の行で置き換える)と、満たさない項目の指摘 1 件ごとの、足りない箇所の行(種類「情報の項目」)と、業務の資料への指摘 1 件
  const infoRows = new Map(((prevSec['読んだ範囲'] || {})['情報の項目の対応'] || []).map((r) => [r['項目'], r]));
  for (const r of pick('情報の項目の対応')) infoRows.set(r['項目'], r);
  for (const r of pick('情報の項目の指摘')) {
    const name = `情報の項目: ${r['項目']}`;
    const old = prevMissing.get(name);
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    findings.set(number, { 番号: number, 種類: '欠落', 場所: r['場所'], ファイル: r['ファイル'], 行: r['行'], 問題: r['問題'], 直し方の案: r['直し方の案'], 確かめる相手: r['確かめる相手'], 影響: r['影響'] });
    missing.push({ 種類: '情報の項目', 名前: name, テストベースのどこに書かれていなかったか: r['場所'], 確かめる相手: r['確かめる相手'], 指摘: `指摘-${number}` });
  }
  // 足りない箇所の行を持たない指摘(承認のノードの表の「無い」「食い違い」、資料に処理の名前がない後続の業務など)。覆っている所の指摘も残す
  const tiedPrev = new Set([...prevMissing.values()].map((r) => Number(r['指摘'].slice(3))));
  const loosePrev = [...prevFindings.values()].filter((r) => !tiedPrev.has(r['番号']));
  const pickFields = (n, r) => ({ 番号: n, 種類: r['種類'], 場所: r['場所'], ファイル: r['ファイル'], 行: r['行'], 問題: r['問題'], 直し方の案: r['直し方の案'], 確かめる相手: r['確かめる相手'], 影響: r['影響'] });
  for (const r of pick('指摘')) {
    const old = loosePrev.find((q) => q['ファイル'] === r['ファイル'] && q['問題'] === r['問題'] && !findings.has(q['番号']));
    const number = old ? old['番号'] : nextFinding++;
    findings.set(number, pickFields(number, r));
  }
  // 前の回の、行を持たない指摘は残す(読み直していない見出しの指摘を消さないため)
  for (const r of loosePrev) if (!findings.has(r['番号'])) findings.set(r['番号'], pickFields(r['番号'], r));
  // 業務の名前を見出しから取れなかったファイルは、足りない箇所と指摘に置く
  for (const file of [...noBusinessFiles].sort()) {
    const name = `業務の名前: ${file}`;
    const old = prevMissing.get(name);
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    const oldF = prevFindings.get(number);
    // 業務の名前を、ファイルのパスの最後の名前から拡張子を除いて取るため、ディレクトリの部分と拡張子を置き換える。
    const base = String(file).replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    const f = oldF || { 場所: file, ファイル: file, 行: 1, 問題: `${file} に見出しがなく、業務の名前を取れない。`, 直し方の案: `${file} の最初の行に、「# <業務の名前>の業務フロー」の見出しを足す。`, 確かめる相手: '業務の資料を書いた人', 影響: `業務の名前に、ファイル名の「${base}」を使っているので、シナリオの HTML の業務の塊の名前が実際の業務の名前と違う。` };
    findings.set(number, { 番号: number, 種類: '欠落', 場所: f['場所'], ファイル: f['ファイル'], 行: f['行'], 問題: f['問題'], 直し方の案: f['直し方の案'], 確かめる相手: f['確かめる相手'], 影響: f['影響'] });
    missing.push({ 種類: '業務の名前', 名前: name, テストベースのどこに書かれていなかったか: old ? old['テストベースのどこに書かれていなかったか'] : `${file} に見出しがない`, 確かめる相手: f['確かめる相手'], 指摘: `指摘-${number}` });
  }
  if (problems.length > 0) fail(1, `部分の JSON に ${problems.length} 件の外れがある(${problems.join(' / ')})`, '部分の JSON を直してから、もう一度実行する。何も書いていない');

  // ---- 出力の組み立て ----
  const findingList = [...findings.values()].sort((a, b) => a['番号'] - b['番号']);
  const prevNums = new Set(prevFindings.keys());
  const nowNums = new Set(findings.keys());
  const tag = (n) => `指摘-${n}`;
  const kept = [...nowNums].filter((n) => prevNums.has(n)).sort((a, b) => a - b).map(tag);
  const gained = [...nowNums].filter((n) => !prevNums.has(n)).sort((a, b) => a - b).map(tag);
  const lost = [...prevNums].filter((n) => !nowNums.has(n)).sort((a, b) => a - b).map(tag);
  const out = {
    工程: stage,
    業務の資料: allFilesForBusiness,
    ...(detailPaths.length > 0 ? { 詳細設計の資料: detailPaths } : {}),
    確かめる範囲: scope,
    ...(designated.length > 0 ? { 業務の指定: designated } : {}),
    シナリオ: scenarios,
    節: {
      今回の状態: {
        回: prev ? '2 回目以降' : '1 回目',
        前の回: prevPath || 'なし',
        調べた候補: read['候補'].length > 0 ? 'すべての候補' : '候補がない',
        消えた指摘: lost,
        増えた指摘: gained,
        残った指摘: kept,
        仮に決めた点の件数: { 前の回: prev ? prevProv.length : null, 今回: provisional.length },
        この工程に影響のある指摘: [...gained, ...kept],
        追加したシナリオ: added,
        消したシナリオ: [],
        これまでに振った最大の番号: { SC: Math.max(prevMax['SC'] || 0, ...scenarios.map((s) => num(s['ID']))), 仮: Math.max(prevMax['仮'] || 0, ...provisional.map((r) => r['番号']), ...prevProv.map((r) => r['番号'])) },
      },
      網羅: coverage,
      仮に決めた点: provisional,
      足りない箇所: missing,
      業務の資料への指摘: findingList,
      読んだ範囲: { ...read, 見出しの分け方: splitRows, ...(infoRows.size > 0 ? { 情報の項目の対応: [...infoRows.values()] } : {}) },
    },
  };
  // ---- 識別、引用、指紋、指摘の状態を足す ----
  const { fileQuote } = await import('./fingerprint.mjs');
  const scIds = assignIdentities(out['シナリオ'], 'シナリオ');
  out['シナリオ'] = out['シナリオ'].map((s, i) => withFirst({ ...s, 識別: scIds[i] }, ['ID', '識別']));
  const pIds = assignIdentities(out['節']['仮に決めた点'], '仮');
  out['節']['仮に決めた点'] = out['節']['仮に決めた点'].map((r, i) => withFirst({ ...r, 識別: pIds[i] }, ['番号', '識別']));
  const cIds = assignIdentities(out['節']['読んだ範囲']['候補'], '候補');
  out['節']['読んだ範囲']['候補'] = out['節']['読んだ範囲']['候補'].map((r, i) => withFirst({ ...r, 識別: cIds[i] }, ['番号', '識別']));
  const quoted = out['節']['業務の資料への指摘'].map((r) => {
    const q = lineText(root, r['ファイル'], r['行']);
    if (q === null) problems.push(`指摘 ${r['番号']}: ${r['ファイル']} の ${r['行']} 行を読めない(引用を作れない。--root で業務の資料の基準のフォルダを渡す)`);
    return { ...r, 引用: q || '' };
  });
  if (problems.length > 0) fail(1, `できた JSON に ${problems.length} 件の外れがある(${problems.join(' / ')})`, '業務の資料のパスと行を直すか、--root を渡してから、もう一度実行する。何も書いていない');
  const fIds = assignIdentities(quoted, '指摘');
  out['節']['業務の資料への指摘'] = quoted.map((r, i) => withFirst({ ...r, 識別: fIds[i], 指紋: { 'fileQuote/v1': fileQuote(r['ファイル'], r['引用']) } }, ['番号', '識別', '種類', '場所', 'ファイル', '行', '引用', '指紋']));
  const prevByFp = new Map(((prevSec['業務の資料への指摘']) || []).map((r) => [(r['指紋'] || {})['fileQuote/v1'], r]));
  const nowFps = new Set();
  const states = out['節']['業務の資料への指摘'].map((r) => {
    const fp = r['指紋']['fileQuote/v1'];
    nowFps.add(fp);
    const p = prevByFp.get(fp);
    return { 指紋: fp, 状態: !p ? '新しく出た' : (p['種類'] === r['種類'] && p['問題'] === r['問題'] ? '変わらない' : '変わった'), 番号: tag(r['番号']) };
  });
  for (const [fp, p] of prevByFp) if (typeof fp === 'string' && !nowFps.has(fp)) states.push({ 指紋: fp, 状態: 'なくなった', 番号: tag(p['番号']) });
  out['節']['今回の状態']['指摘の状態'] = states;
  // 形は、書く前に、一時フォルダのファイルで形のファイルに照らす
  const tmpDir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'write-scenarios-json-'));
  let shape;
  try {
    const tmpJson = nodePath.join(tmpDir, 'シナリオ.json');
    fs.writeFileSync(tmpJson, JSON.stringify(out));
    shape = validateFile(tmpJson, { root });
  } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
  const rules = shape.length > 0 ? [] : validateScenarios(out, root);
  const all = [...shape, ...rules];
  if (all.length > 0) fail(1, `できた JSON に ${all.length} 件の外れがある\n${all.join('\n')}`, '外れの行の箇所を、部分の JSON で直してから、もう一度実行する。何も書いていない');
  const text = JSON.stringify(out, null, 2) + '\n';
  const exists = fs.existsSync(outPath);
  const unchanged = exists && fs.readFileSync(outPath, 'utf8') === text;
  if (exists && !unchanged && !yes) {
    process.stdout.write(JSON.stringify({ 上書きするパス: [outPath] }) + '\n');
    process.exit(3);
  }
  // 出力先のフォルダが無ければ、書く前に作る(render-scenarios-html.js と同じ)
  if (!unchanged) { fs.mkdirSync(nodePath.dirname(nodePath.resolve(outPath)), { recursive: true }); fs.writeFileSync(outPath, text); }
  const provisionalNumbers = Object.fromEntries([...labelNum.entries()]);
  process.stdout.write(JSON.stringify({ 書いた: outPath, 変更なし: unchanged, シナリオ: scenarios.length, 追加したシナリオ: added, 仮: provisionalNumbers, 指摘: findingList.map((f) => f['番号']), 網羅: { '○': coverage.filter((r) => r['網羅'] === '○').length, '×': coverage.filter((r) => r['網羅'] === '×').length } }) + '\n');
}

main().catch((e) => fail(1, '失敗した(' + (e && e.message) + ')', 'スクリプトの手順の誤りとして、チャットで AI に伝える'));
