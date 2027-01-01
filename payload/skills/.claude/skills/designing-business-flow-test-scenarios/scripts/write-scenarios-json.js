#!/usr/bin/env node
// 目的: AI が書いた部分の JSON を束ねて、シナリオに ID(SC-<番号>)、仮に決めた点に番号、指摘に番号を振り、網羅の表を作り、形とシナリオの決まりを通ったときだけ、シナリオの JSON(シナリオ-<工程>.json)を書く。前の回の JSON があるときは、同じ名前のシナリオの ID と番号を引き継ぐ。出力のシナリオは、今回の数える流れの分だけにする。
// 引数: "<出力の JSON のパス>" "<工程(結合か総合)>" "<部分の JSON のパス>"... か --parts-dir "<部分の JSON があるフォルダ>"(フォルダの シナリオの部分-<番号>.json を番号の順に読む) [--prev "<前の回の JSON のパス>"] [--root "<業務の資料の相対パスを解くフォルダ>"] [--yes](既にある出力の JSON を、中身が違っても上書きする)
// 読むもの: 部分の JSON(形は references/シナリオの割り出しの決まり.md の章「部分の JSON の形」。部分の番号 1 の部分は、欄 情報の項目の対応 と 情報の項目の指摘 を持てる)、前の回の JSON、`出典` が指す業務の資料
// 書くもの: 出力の JSON(形は ../共通/references/シナリオの JSON の形.md。形と決まりを通ったときだけ。既にある同じ中身の JSON は書かない。既にある違う中身の JSON は --yes があるときだけ上書きする)。形を確かめるために OS の一時フォルダの下に write-scenarios-json-<乱数> を作り、終わる前に消す。標準出力に、振った番号を持つ JSON を 1 つ出す(書かなかったときは、欄 変更なし が true、上書きの確認が要るときは、上書きするパスの一覧を出す)
// 終了コード: 0 は書けたか、既にある出力と同じ中身で書かなかった。1 は部分か前の回の JSON を読めないか、形か決まりに外れがあり、何も書かなかった。2 は引数の誤り。3 は既にある違う中身の出力があり、--yes がないので書かなかった(標準出力に上書きするパスを出す)
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
require('../../共通/scripts/スキル.js').needSql(); // require() で ESM を読めない版の Node.js では、理由を出して止まる
const { judgeSync, assignIdentities, 字を替える } = require('../../共通/scripts/shared/確かめる.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');
const os = require('os');
const nodePath = require('path');
// シナリオの決まり。欄(業務とドメイン)と、外れと、次にすることを返す
const scenarioRules = (obj, root) => judgeSync({ rules: nodePath.join(__dirname, '決まり', 'まとめ.sql/シナリオの決まり.sql'), inputs: { 対象: { 中身: obj }, 根: { 値: root } } }).出す物;

const SCENARIO_ORDER = ['ID', '名前', '種類', '業務', 'ドメイン', '担い手', '流れ', '始まりの状態', '期待する業務の結果', '出典', '仮の番号', 'シナリオ文', '要素', '区分', '受け渡すデータ', '条件', '条件の文', '業務の結果', '前のシナリオ', '次のシナリオ', '出典の区分', '覆うもの'];
// AI が書く、工程ごとの欄(結合は 区分 と 受け渡すデータ、総合は 条件 と 業務の結果 と 前のシナリオ と 次のシナリオ)と、全工程の欄 シナリオ文 と 出典の区分(結合は必須。総合は、書かないときは「業務の資料」)
const EXTRA_FIELDS = ['シナリオ文', '要素', '区分', '受け渡すデータ', '条件', '条件の文', '業務の結果', '前のシナリオ', '次のシナリオ', '出典の区分', '覆うもの'];

const fail = (code, reason, next) => {
  process.stderr.write(`${止まる文(reason, next)}\n`);
  process.exit(code);
};
// 止まる条件と文は、決まりが組む。NUL と片方だけのサロゲートは SQL の字で変わるので、材料にない私用領域の字に替えて渡し、戻った文で元に戻す
const stops = (name, value) => {
  const { 替える, 戻す: restore } = 字を替える(value);
  const sent = 替える(value);
  return judgeSync({ rules: nodePath.join(__dirname, '決まり', 'まとめ.sql/シナリオを書く止まる文.sql'), inputs: { [name]: { 中身: sent } } }).問題.map((p) => ({ ...p, 理由: restore(p.理由), 直し方: restore(p.直し方) }));
};
// 形のファイルの確かめと、形で書けない決まり(決まり/まとめ.sql/シナリオの確かめ.sql)を通し、外れを 1 件 1 行の配列で返す。root は、出典の相対パスを解くフォルダ
const validateFile = (jsonPath, { root } = {}) => {
  const rules = (f) => nodePath.join(__dirname, '決まり', f);
  let shape;
  try { shape = judgeSync({ rules: rules('まとめ.sql/形だけ.sql'), schemas: { 中身: nodePath.join(__dirname, '..', 'references', 'シナリオの JSON の形.schema.json') }, inputs: { 中身: { パス: jsonPath } } }).問題; }
  catch (e) { return [e.message]; }
  const inputs = { 元: { 中身: JSON.parse(fs.readFileSync(jsonPath, 'utf8')) }, 元の外れ: { 中身: shape.map((p) => `${p.場所}: ${p.理由}`) }, スキルのフォルダ: { 値: nodePath.dirname(__dirname) }, ...(root === undefined ? {} : { 作業: { 値: root } }) };
  return judgeSync({ rules: rules('まとめ.sql/シナリオの確かめ.sql'), inputs }).出す物.行;
};
// ID と仮の番号は、「SC-003」のように、数字でない接頭辞とハイフンに数字が続く形なので、数字だけを取り出す
const num = (id) => Number(String(id).replace(/^\D+-/, ''));
const readJson = (p, what) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    const [bad] = stops('読めない', { 何: what, 道: p, 符号: e.code, 文: e.message });
    return fail(bad.終了, bad.理由, bad.直し方);
  }
};

// 順の先頭に置く欄を決めて、欄の並びをそろえる
const withFirst = (o, first) => { const r = {}; for (const k of first) if (k in o) r[k] = o[k]; for (const k of Object.keys(o)) if (!(k in r)) r[k] = o[k]; return r; };

async function main() {
  const args = process.argv.slice(2);
  const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v === undefined ? '' : v; };
  const prevPath = take('--prev');
  const partsDir = take('--parts-dir');
  const yes = (() => { const i = args.indexOf('--yes'); if (i < 0) return false; args.splice(i, 1); return true; })();
  const root = take('--root') || process.cwd();
  if (partsDir !== null && args.length === 2) {
    // 部分の JSON は、フォルダの中の シナリオの部分-<番号>.json を、番号の小さい順に読む
    // 番号の大きさ順に並べるのは、「2 の次が 10」になるように、ファイル名の数字を数として比べるため
    const names = fs.readdirSync(partsDir).filter((f) => /^シナリオの部分-\d+\.json$/.test(f)).sort((a, b) => parseInt(a.replace(/\D+/, ''), 10) - parseInt(b.replace(/\D+/, ''), 10));
    args.push(...names.map((f) => require('path').join(partsDir, f)));
  }
  const [usage] = judgeSync({ rules: nodePath.join(__dirname, '決まり', 'まとめ.sql/シナリオを書く引数.sql'), inputs: { 引数: { 中身: { 数: args.length, 工程: args[1], 前: prevPath, 部分: partsDir } } } }).問題;
  if (usage) fail(2, usage.理由, usage.直し方);
  const [outPath, stage, ...partPaths] = args;
  const prev = prevPath ? readJson(prevPath, '前の回の JSON') : null;
  const parts = partPaths.map((p) => readJson(p, '部分の JSON'));
  const prevSec = (prev && prev['節']) || {};
  const prevMax = (prevSec['今回の状態'] && prevSec['今回の状態']['これまでに振った最大の番号']) || {};

  // ---- 部分を束ねる ----
  const pick = (k) => parts.flatMap((p) => (Array.isArray(p[k]) ? p[k] : []));
  const one = (k) => parts.map((p) => p[k]).find((v) => v !== undefined);
  const scope = parts.map((p) => p['確かめる範囲']).find((s) => typeof s === 'string' && s.trim() !== '') || '';
  const 定義 = one('入力の定義');
  const places = one('確定した置き場') || [];
  // 部分の外れ(欠け、key と名前の重なり、無い key、足りない箇所の行のない網羅)は、決まり/まとめ.sql/部分の束ね方.sql が全部決める
  const [bundle] = judgeSync({ rules: nodePath.join(__dirname, '決まり', 'まとめ.sql/部分の束ね方.sql'), inputs: { 部分: { 中身: parts }, 前: { 中身: prev } } }).問題;
  if (bundle) fail(bundle.終了, bundle.理由, bundle.直し方);
  const designated = [定義['業務の名前']];
  // 読んだファイルは、部分の番号 1(確定した置き場の全部)の並びを使う
  const read = { ファイル: (parts.find((p) => p['確定した置き場']) || {})['読んだ範囲']?.['ファイル'] || [], 候補: [] };
  const splitRows = pick('見出しの分け方').map((r) => ({ 指摘: '', ...r }));
  const rowMap = new Map();
  for (const r of parts.flatMap((p) => (p['読んだ範囲'] && p['読んだ範囲']['行の表']) || [])) rowMap.set(`${r['ファイル']}\u0000${r['行番号']}`, r);
  if (rowMap.size > 0) read['行の表'] = [...rowMap.values()];

  // ---- 仮に決めた点: ラベルに番号を振る ----
  const prevProv = prevSec['仮に決めた点'] || [];
  let nextProv = Math.max(prevMax['仮'] || 0, ...prevProv.map((r) => r['番号'])) + 1;
  const labelNum = new Map();
  const provMap = new Map();
  for (const r of pick('仮に決めた点')) {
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
  // 業務は定義に渡された業務の名前、ドメインは 決まり/まとめ.sql/シナリオの決まり.sql の欄が出典のファイルから取る
  const filesOf = (kind) => [...new Set(places.filter((p) => p['種類'] === kind).map((p) => p['ファイル']))];
  const allFilesForBusiness = filesOf('業務の資料');
  const detailPaths = filesOf('詳細設計');
  const noBusinessFiles = new Set();
  const prevScenarios = (prev && prev['シナリオ']) || [];
  const byName = new Map(prevScenarios.map((s) => [s['名前'], s]));
  let nextSC = Math.max(prevMax['SC'] || 0, ...prevScenarios.map((s) => num(s['ID']))) + 1;
  const finalScenarios = new Map();
  const idOfFlow = new Map();
  const links = new Map();
  const added = [];
  for (const raw of pick('シナリオ')) {
    const old = byName.get(raw['名前']);
    const id = old ? old['ID'] : `SC-${String(nextSC++).padStart(3, '0')}`;
    if (!old) added.push(id);
    const used = new Set();
    for (const k of raw['仮'] || []) used.add(labelNum.get(k));
    const text = JSON.stringify([raw['名前'], raw['流れ'], raw['始まりの状態'], raw['期待する業務の結果'], raw['担い手'], raw['シナリオ文'], raw['受け渡すデータ'], raw['条件'], raw['業務の結果'], raw['要素'], raw['条件の文']]);
    for (const [k, n] of labelNum) if (text.includes(JSON.stringify(k).slice(1, -1))) used.add(n);
    const body = relabel({ ID: id, 名前: raw['名前'], 種類: raw['種類'], 担い手: raw['担い手'], 流れ: raw['流れ'], 始まりの状態: raw['始まりの状態'], 期待する業務の結果: raw['期待する業務の結果'], 出典: raw['出典'], ...Object.fromEntries(EXTRA_FIELDS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]])) });
    // 結合は、出典の区分を埋めない(書かれていないときは、決まり/まとめ.sql/シナリオの確かめ.sql が外れにする)
    if (stage === '総合' && body['出典の区分'] === undefined) body['出典の区分'] = '業務の資料';
    // シナリオの中で見つけた順によらず、同じ入力から同じ JSON を書く
    body['仮の番号'] = [...used].sort((a, b) => a - b);
    finalScenarios.set(raw['名前'], Object.fromEntries(SCENARIO_ORDER.map((k) => [k, body[k]])));
    idOfFlow.set(raw['流れの番号'], id);
    links.set(id, raw['覆う'] || []);
  }
  // 業務とドメインは、全シナリオをまとめて取る
  const made = [...finalScenarios.values()];
  for (const x of scenarioRules({ シナリオ: made, 業務の資料: allFilesForBusiness, 業務の指定: designated }, root).欄) {
    Object.assign(made[x.i], { 業務: x.業務, ドメイン: x.ドメイン });
    if (!x.取れた) noBusinessFiles.add(made[x.i]['流れ'][0]['出典']['ファイル']);
  }
  // 前の回から残る ID があっても、ID の順に並べて、差分を読みやすくする
  const scenarios = [...finalScenarios.values()].sort((a, b) => num(a['ID']) - num(b['ID']));
  const finalIds = new Set(scenarios.map((s) => s['ID']));
  // 欄 前のシナリオ と 次のシナリオ に書かれたシナリオの名前は、同じ JSON にあるシナリオの ID に置き換える。同じ JSON に無いときは、つながる先の名前のまま残す
  const idByName = new Map(scenarios.map((s) => [s['名前'], s['ID']]));
  for (const s of scenarios) for (const k of ['前のシナリオ', '次のシナリオ']) if (Array.isArray(s[k])) s[k] = s[k].map((n) => idByName.get(n) || n);

  // ---- 仮に決めた点: シナリオから指されるものだけを残す ----
  const referenced = new Set(scenarios.flatMap((s) => s['仮の番号']));
  // 番号の順に並べて、同じ入力から同じ JSON を書く
  const provisional = [...provMap.values()].filter((r) => referenced.has(r['番号'])).sort((a, b) => a['番号'] - b['番号']).map(relabel);

  // ---- 網羅 ----
  const itemKey = (kind, name) => `${kind}\u0000${name}`;
  const cover = new Map();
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
    const row = cover.get(k);
    partMissing.set(`${row['種類']}: ${row['確かめるべきもの']}`, r);
  }
  const coverage = [];
  const missing = [];
  const findings = new Map();
  // 覆うシナリオがあるか(網羅の ○ と ×)は、決まり/まとめ.sql/網羅の判定.sql が決める
  const marks = judgeSync({ rules: nodePath.join(__dirname, '決まり', 'まとめ.sql/網羅の判定.sql'), inputs: { 数: { 中身: [...cover.values()].map((r) => r['シナリオ'].length) } } }).出す物.結果;
  let rowNo = 0;
  for (const row of cover.values()) {
    // 覆うシナリオを、書いた順によらず ID の順に並べて、同じ入力から同じ JSON を書く
    row['シナリオ'].sort();
    const covered = marks[rowNo++];
    const name = `${row['種類']}: ${row['確かめるべきもの']}`;
    if (covered) { coverage.push({ ...row, 網羅: '○', 確かめていない理由: '' }); continue; }
    const old = prevMissing.get(name);
    const given = partMissing.get(name);
    // 前の回の指摘の番号は、「指摘-<番号>」の先頭 3 字(指摘-)を除いて数字にする
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    const oldFinding = prevFindings.get(number);
    const f = given || oldFinding;
    findings.set(number, { 番号: number, 種類: (given && given['種類']) || (oldFinding && oldFinding['種類']) || '欠落', 場所: f['場所'], ファイル: f['ファイル'], 行: f['行'], 問題: f['問題'], 直し方の案: f['直し方の案'], 確かめる相手: (given && given['確かめる相手']) || f['確かめる相手'], 影響: f['影響'] });
    missing.push({ 種類: '移るところ', 名前: name, テストベースのどこに書かれていなかったか: given ? given['テストベースのどこに書かれていなかったか'] : old['テストベースのどこに書かれていなかったか'], 確かめる相手: (given && given['確かめる相手']) || f['確かめる相手'], 指摘: `指摘-${number}` });
    coverage.push({ ...row, 網羅: '×', 確かめていない理由: `足りない箇所: ${name}(指摘-${number})` });
  }
  // 情報の項目の対応(前の回の行は、同じ項目の今回の行で置き換える)と、満たさない項目の指摘 1 件ごとの、足りない箇所の行(種類「情報の項目」)と、業務の資料への指摘 1 件
  const infoRows = new Map();
  for (const r of pick('情報の項目の対応')) infoRows.set(r['項目'], r);
  for (const r of pick('情報の項目の指摘')) {
    const name = `情報の項目: ${r['項目']}`;
    const old = prevMissing.get(name);
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    findings.set(number, { 番号: number, 種類: '欠落', 場所: r['場所'], ファイル: r['ファイル'], 行: r['行'], 問題: r['問題'], 直し方の案: r['直し方の案'], 確かめる相手: r['確かめる相手'], 影響: r['影響'] });
    missing.push({ 種類: '情報の項目', 名前: name, テストベースのどこに書かれていなかったか: r['場所'], 確かめる相手: r['確かめる相手'], 指摘: `指摘-${number}` });
  }
  // 足りない箇所の行を持たない指摘(承認のノードの表の「無い」「食い違い」、食い違いなど)。前の回と同じ指摘は、番号を引き継ぐ
  const pickFields = (n, r) => ({ 番号: n, 種類: r['種類'], 場所: r['場所'], ファイル: r['ファイル'], 行: r['行'], 問題: r['問題'], 直し方の案: r['直し方の案'], 確かめる相手: r['確かめる相手'], 影響: r['影響'] });
  for (const r of pick('指摘')) {
    const old = [...prevFindings.values()].find((q) => q['ファイル'] === r['ファイル'] && q['問題'] === r['問題'] && !findings.has(q['番号']));
    const number = old ? old['番号'] : nextFinding++;
    findings.set(number, pickFields(number, r));
  }
  // 業務の名前を見出しから取れなかったファイルは、足りない箇所と指摘に置く
  for (const file of [...noBusinessFiles].sort()) {
    const name = `業務の名前: ${file}`;
    const old = prevMissing.get(name);
    const number = old ? Number(old['指摘'].slice(3)) : nextFinding++;
    const oldF = prevFindings.get(number);
    // 業務の名前を、ファイルのパスの最後の名前から拡張子を除いて取るため、ディレクトリの部分と拡張子を置き換える。
    const base = String(file).replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    const f = oldF || { 場所: file, ファイル: file, 行: 1, 問題: `${file} に見出しがなく、業務の名前を取れない。`, 直し方の案: `${file} の最初の行に、「# <業務の名前>の業務フロー」の見出しを追加する。`, 確かめる相手: '業務の資料を書いた人', 影響: `業務の名前に、ファイル名の「${base}」を使っているので、シナリオの HTML の業務の塊の名前が実際の業務の名前と違う。` };
    findings.set(number, { 番号: number, 種類: '欠落', 場所: f['場所'], ファイル: f['ファイル'], 行: f['行'], 問題: f['問題'], 直し方の案: f['直し方の案'], 確かめる相手: f['確かめる相手'], 影響: f['影響'] });
    missing.push({ 種類: '業務の名前', 名前: name, テストベースのどこに書かれていなかったか: old ? old['テストベースのどこに書かれていなかったか'] : `${file} に見出しがない`, 確かめる相手: f['確かめる相手'], 指摘: `指摘-${number}` });
  }

  // ---- 出力の組み立て ----
  const findingList = [...findings.values()].sort((a, b) => a['番号'] - b['番号']);
  const prevNums = new Set(prevFindings.keys());
  const nowNums = new Set(findings.keys());
  const tag = (n) => `指摘-${n}`;
  // 前の回との差を、番号の順に並べて報告に出す
  const kept = [...nowNums].filter((n) => prevNums.has(n)).sort((a, b) => a - b).map(tag);
  const gained = [...nowNums].filter((n) => !prevNums.has(n)).sort((a, b) => a - b).map(tag);
  const lost = [...prevNums].filter((n) => !nowNums.has(n)).sort((a, b) => a - b).map(tag);
  const out = {
    工程: stage,
    入力の定義: 定義,
    パスの中の値: one('パスの中の値') || [],
    確定した置き場: places,
    テストの決めごと: one('テストの決めごと') || [],
    数えた流れ: (one('数えた流れ') || []).map((f) => ({ ...f, シナリオ: f['数える'] ? (idOfFlow.get(f['番号']) || '') : '' })),
    ...(one('見つからない資料')?.length ? { 見つからない資料: one('見つからない資料') } : {}),
    業務の資料: allFilesForBusiness,
    ...(detailPaths.length > 0 ? { 詳細設計の資料: detailPaths } : {}),
    確かめる範囲: scope,
    業務の指定: designated,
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
        消したシナリオ: prevScenarios.filter((s) => !finalScenarios.has(s['名前'])).map((s) => s['ID']),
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
  const { fileQuote } = await import('../../共通/scripts/fingerprint.mjs');
  const scIds = assignIdentities(out['シナリオ'], 'シナリオ');
  out['シナリオ'] = out['シナリオ'].map((s, i) => withFirst({ ...s, 識別: scIds[i] }, ['ID', '識別']));
  const pIds = assignIdentities(out['節']['仮に決めた点'], '仮');
  out['節']['仮に決めた点'] = out['節']['仮に決めた点'].map((r, i) => withFirst({ ...r, 識別: pIds[i] }, ['番号', '識別']));
  const cIds = assignIdentities(out['節']['読んだ範囲']['候補'], '候補');
  out['節']['読んだ範囲']['候補'] = out['節']['読んだ範囲']['候補'].map((r, i) => withFirst({ ...r, 識別: cIds[i] }, ['番号', '識別']));
  // 引用は、共通の決まりが、業務の資料の行から作る。読めない行は、決まりが外れにする
  const quotes = judgeSync({ rules: nodePath.join(__dirname, '../../共通/scripts/決まり/まとめ.sql/指摘の引用.sql'), inputs: { 指摘: { 中身: out['節']['業務の資料への指摘'] }, 探す: { 中身: [root] }, 文: { 中身: { 前: '指摘 ', 後: '(引用を作れない。--root で業務の資料の基準のフォルダを渡す)' } } } });
  const quoted = out['節']['業務の資料への指摘'].map((r, i) => ({ ...r, 引用: quotes.出す物.引用[i] || '' }));
  const [noQuote] = stops('外れ', { 形: '引用', 行: quotes.問題.map((x) => x.理由) });
  if (noQuote) fail(noQuote.終了, noQuote.理由, noQuote.直し方);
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
  const judged = shape.length > 0 ? null : scenarioRules(out, root);
  const rules = judged ? judged.外れ : [];
  const all = [...shape, ...rules];
  const [wrong] = stops('外れ', { 形: '全部', 行: all, 次: judged?.次 });
  if (wrong) fail(wrong.終了, wrong.理由, wrong.直し方);
  const text = JSON.stringify(out, null, 2) + '\n';
  const exists = fs.existsSync(outPath);
  const unchanged = exists && fs.readFileSync(outPath, 'utf8') === text;
  const [ask] = stops('上書き', { 在る: exists, 同じ: unchanged, yes });
  if (ask) {
    process.stdout.write(JSON.stringify({ 上書きするパス: [outPath] }) + '\n');
    process.exit(ask.終了);
  }
  // 出力先のフォルダが無ければ、書く前に作る(render-scenarios-html.js と同じ)
  if (!unchanged) { fs.mkdirSync(nodePath.dirname(nodePath.resolve(outPath)), { recursive: true }); fs.writeFileSync(outPath, text); }
  const provisionalNumbers = Object.fromEntries([...labelNum.entries()]);
  process.stdout.write(JSON.stringify({ 書いた: outPath, 変更なし: unchanged, シナリオ: scenarios.length, 追加したシナリオ: added, 仮: provisionalNumbers, 指摘: findingList.map((f) => f['番号']), 網羅: { '○': coverage.filter((r) => r['網羅'] === '○').length, '×': coverage.filter((r) => r['網羅'] === '×').length } }) + '\n');
}

main().catch((e) => fail(1, '失敗した(' + (e && e.message) + ')', 'スクリプトの手順の誤りとして、チャットで AI に伝える'));
