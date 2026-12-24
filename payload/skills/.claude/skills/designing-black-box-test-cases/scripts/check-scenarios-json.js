#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)の、形のファイル(references/シナリオの JSON の形.schema.json)で書けない決まり(ID と番号の重複、ID と番号が JSON の中にあること、網羅の ○ と × と理由の食い違い、識別の重複と作り方の食い違い、数えた流れとシナリオの 1 対 1、テストの決めごとの全件)を確かめる。直接実行すると、先に check-shape.mjs で形(欄の抜け、型、決まった値の外)を確かめる
// 引数: <シナリオの JSON のパス> [<引用の基準のフォルダ>]
// 読むもの: 引数の JSON と、check-shape.mjs と references/シナリオの JSON の形.schema.json と assets/テストの決めごと.json。基準のフォルダがあるときは、references/シナリオの JSON の形.つながり.json と check-links.mjs と、基準のフォルダの下の引用のファイルも読む
// 書くもの: validateObject が環境変数 TMPDIR の下に作る一時フォルダ(終わる前に消す)。直接実行したときは、書くファイルはなし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、形が合った JSON の外れの文字列の配列を返す。identityOf(種類, 行) と assignIdentities(行の配列, 種類) は識別を作る。validateFile(パス) は、形の確かめ(check-shape.mjs)のあとに validate を通した外れの配列を返す。validateObject(オブジェクト) は、同じ確かめをメモリの中の JSON に行う
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

// シナリオの ID と指摘の番号の、決まった形だけを通すため
const SC_RE = /^SC-\d+$/;
const FINDING_RE = /^指摘-\d+$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isInt = (v) => Number.isInteger(v);
const blank = (v) => !isStr(v) || v.trim() === '';
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (isObj(v) ? v : {});

// キーを辞書順にそろえた JSON 文字列(同じ中身なら、欄の並びによらず同じ文字列になる)
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (isObj(v)) return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
// 空白(全角を含む)の連続を 1 つの半角空白にして、前後を除く(指紋の引用と同じそろえ方)
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// 識別の元になる中身。流し直しで書き換わる欄(流れ、仮に決めた中身、期待する業務の結果)は入れない
function identityInput(kind, row) {
  const r = O(row);
  if (kind === 'シナリオ') return { 名前: r['名前'], 業務: r['業務'], 種類: r['種類'] };
  if (kind === '仮') return { テストベースのどこが読めなかったか: r['テストベースのどこが読めなかったか'] };
  if (kind === '指摘') return { ファイル: r['ファイル'], 引用: isStr(r['引用']) ? norm(r['引用']) : r['引用'], 種類: r['種類'] };
  if (kind === '候補') return { 名前: r['名前'], 出典: r['出典'] };
  if (kind === '流れ') return { 流れ: r['流れ'], 出典: r['出典'] };
  if (kind === '網羅') return { 種類: r['種類'], 確かめるべきもの: r['確かめるべきもの'] };
  if (kind === '足りない箇所') return { 種類: r['種類'], 名前: r['名前'] };
  throw new Error('識別の種類が決まった値でない: ' + kind);
}
// 同じ中身が 2 件以上あるときは、2 件目から出現の順の番号を足して分ける(同じ入力なら、何度作り直しても同じになる)
function identityOf(kind, row, n = 0) {
  const text = canonical(identityInput(kind, row)) + (n > 0 ? '#' + n : '');
  return crypto.createHash('sha256').update(kind + '\n' + text).digest('hex').slice(0, 16);
}
function assignIdentities(rows, kind) {
  const seen = new Map();
  return A(rows).map((row) => {
    const key = canonical(identityInput(kind, row));
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    return identityOf(kind, row, n);
  });
}

// 工程ごとの欄。結合は 区分 と 受け渡すデータ を必ず持ち、総合の欄を持たない。総合はその逆。シナリオ文は、全工程で必ず持つ
const JOIN_FIELDS = ['区分', '受け渡すデータ'];
const ALL_FIELDS = ['条件', '業務の結果', '前のシナリオ', '次のシナリオ'];
const ALL_OPTIONAL = ['条件の文'];

// パスを、基準のフォルダから解決した絶対パスにする。ファイルがあるときは、リンクをたどった先にする(相対と絶対の書き方の違いで比べ誤らないため)
function realOf(base, p) {
  const abs = path.resolve(base, String(p));
  try { return fs.realpathSync(abs); } catch (e) { return abs; }
}
// ファイルが、一覧のパス(ファイルかフォルダ)に当たるか
const isUnder = (base, list, file) => { const f = realOf(base, file); return A(list).some((b) => { const d = realOf(base, b); return f === d || f.startsWith(d.endsWith(path.sep) ? d : d + path.sep); }); };
// 結合の欄 出典の区分 は必須。「詳細設計」は、トップの欄 詳細設計の資料 のファイルの出典を 1 件以上、「業務の資料」は、業務の資料(詳細設計の資料を除く)の出典を 1 件以上持つ
function checkSourceKind(obj, sc, p, err, base) {
  const kind = sc['出典の区分'];
  if (kind === undefined) { err(`${p}.出典の区分`, '結合のシナリオに、欄 出典の区分 が無い'); return; }
  const files = A(sc['出典']).map((o) => O(o)['ファイル']).filter(isStr);
  const detail = (f) => isUnder(base, obj['詳細設計の資料'], f);
  if (kind === '詳細設計' && !files.some(detail)) err(`${p}.出典`, '出典の区分が「詳細設計」なのに、出典にトップの欄 詳細設計の資料 のファイルと行の範囲がない');
  if (kind === '業務の資料' && !files.some((f) => !detail(f) && isUnder(base, obj['業務の資料'], f))) err(`${p}.出典`, '出典の区分が「業務の資料」なのに、出典に業務の資料のファイルがない');
}

// opts.stageRules が false のとき(古い JSON を開く画面の描画)は、工程ごとの欄の確かめを行わない。opts.root は、資料の相対パスを解くフォルダ(ないときは、今のフォルダ)
function validate(obj, opts = {}) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  if (!isObj(obj)) return ['(全体): オブジェクトでない'];
  const sections = O(obj['節']);

  // ---- シナリオ ----
  const scenarios = A(obj['シナリオ']);
  const scenarioIds = new Set();
  const scenarioPhases = [];
  scenarios.forEach((sc, i) => {
    const p = `シナリオ[${i}]`;
    if (!isObj(sc)) return;
    if (opts.stageRules !== false) {
      if (blank(sc['シナリオ文'])) err(`${p}.シナリオ文`, 'シナリオ文が無いか空(全工程で必ず持つ)');
      const [need, forbid] = obj['工程'] === '結合' ? [JOIN_FIELDS, ALL_FIELDS.concat(ALL_OPTIONAL)] : obj['工程'] === '総合' ? [ALL_FIELDS, JOIN_FIELDS] : [[], []];
      for (const k of need) if (sc[k] === undefined) err(`${p}.${k}`, `${obj['工程']}のシナリオに、欄 ${k} が無い`);
      if (obj['工程'] === '結合') checkSourceKind(obj, sc, p, err, opts.root || process.cwd());
      for (const k of forbid) if (sc[k] !== undefined) err(`${p}.${k}`, `${obj['工程']}のシナリオに、${obj['工程'] === '結合' ? '総合' : '結合'}の欄 ${k} がある`);
    }
    if (isStr(sc.ID)) { if (scenarioIds.has(sc.ID)) err(`${p}.ID`, `ID が重複している: ${sc.ID}`); scenarioIds.add(sc.ID); }
    for (const n of A(sc['仮の番号'])) if (isInt(n)) scenarioPhases.push(n);
  });
  const scIds = assignIdentities(scenarios, 'シナリオ');
  scenarios.forEach((sc, i) => { if (isObj(sc) && isStr(sc['識別']) && sc['識別'] !== scIds[i]) err(`シナリオ[${i}].識別`, `識別が、名前と業務と種類から作った値 ${scIds[i]} と違う`); });
  const seenScId = new Set();
  for (const sc of scenarios) if (isObj(sc) && isStr(sc['識別'])) { if (seenScId.has(sc['識別'])) err('シナリオ', `識別が重複している: ${sc['識別']}`); seenScId.add(sc['識別']); }

  const idList = (v, p) => A(v).forEach((q, i) => { if (isStr(q) && SC_RE.test(q) && !scenarioIds.has(q)) err(`${p}[${i}]`, `トップの シナリオ に無い ID: ${q}`); });

  // ---- テストの決めごと: 工程の決めごとの全件を、1 回ずつ持つ ----
  const ruleDefs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'テストの決めごと.json'), 'utf8'))[obj['工程']];
  if (ruleDefs && Array.isArray(obj['テストの決めごと'])) {
    const rows = obj['テストの決めごと'].map(O);
    for (const d of ruleDefs) {
      const hit = rows.filter((r) => r['決めごと'] === d['決めごと']);
      if (hit.length !== 1) err('テストの決めごと', `決めごと「${d['決めごと']}」が ${hit.length} 件ある(1 件にする)`);
      else if (!d['選べる値'].includes(hit[0]['値'])) err('テストの決めごと', `決めごと「${d['決めごと']}」の値が選べない: ${hit[0]['値']}`);
    }
    for (const r of rows) if (!ruleDefs.some((d) => d['決めごと'] === r['決めごと'])) err('テストの決めごと', `${obj['工程']}に無い決めごと: ${r['決めごと']}`);
  }

  // ---- 数えた流れ: 数える流れとシナリオは 1 対 1 ----
  if (Array.isArray(obj['数えた流れ'])) {
    const nums = new Set();
    const used = new Map();
    obj['数えた流れ'].map(O).forEach((f, i) => {
      const p = `数えた流れ[${i}]`;
      if (nums.has(f['番号'])) err(`${p}.番号`, `番号が重複している: ${f['番号']}`);
      nums.add(f['番号']);
      if (f['数える'] !== true) {
        if (f['シナリオ'] !== '') err(`${p}.シナリオ`, '数えない流れに、シナリオがある');
        if (blank(f['理由'])) err(`${p}.理由`, '数えない流れに、理由が無い');
        return;
      }
      if (f['理由'] !== '') err(`${p}.理由`, '数える流れに、理由がある');
      const sc = scenarios.find((x) => isObj(x) && x.ID === f['シナリオ']);
      if (!sc) { err(`${p}.シナリオ`, `数える流れに当たるシナリオが無い: ${JSON.stringify(f['シナリオ'])}`); return; }
      if (used.has(sc.ID)) err(`${p}.シナリオ`, `同じシナリオに、流れが 2 つ当たる: ${sc.ID}`);
      used.set(sc.ID, f);
      if (sc['種類'] !== f['種類']) err(`${p}.種類`, `シナリオ ${sc.ID} の種類と違う`);
      if ((sc['区分'] ?? '') !== f['区分']) err(`${p}.区分`, `シナリオ ${sc.ID} の区分と違う`);
    });
    for (const sc of scenarios) if (isObj(sc) && !used.has(sc.ID)) err(`シナリオ(${sc.ID})`, '数えた流れに、このシナリオに当たる流れが無い');
  }

  // ---- 識別が任意の欄(数えた流れ、網羅、足りない箇所): 持つ行だけ、作り方で作った値と同じかを確かめる ----
  for (const [rows, kind, at, from] of [[obj['数えた流れ'], '流れ', '数えた流れ', '流れと出典'], [sections['網羅'], '網羅', '節.網羅', '種類と確かめるべきもの'], [sections['足りない箇所'], '足りない箇所', '節.足りない箇所', '種類と名前']]) {
    const ids = assignIdentities(rows, kind);
    A(rows).forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== ids[i]) err(`${at}[${i}].識別`, `識別が、${from}から作った値 ${ids[i]} と違う`); });
  }

  // ---- 指摘 ----
  const findings = A(sections['業務の資料への指摘']);
  const hasFindings = Array.isArray(sections['業務の資料への指摘']);
  const findingNums = new Set();
  findings.forEach((row, i) => {
    if (isObj(row) && isInt(row['番号'])) { if (findingNums.has(row['番号'])) err(`節.業務の資料への指摘[${i}].番号`, `番号が重複している: ${row['番号']}`); findingNums.add(row['番号']); }
  });
  const fIds = assignIdentities(findings, '指摘');
  findings.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== fIds[i]) err(`節.業務の資料への指摘[${i}].識別`, `識別が、ファイルと引用と種類から作った値 ${fIds[i]} と違う`); });
  const findingRef = (o, k, p, { required = false } = {}) => {
    const v = O(o)[k];
    if (v === undefined || (v === '' && !required)) return;
    if (!isStr(v) || !FINDING_RE.test(v)) { err(`${p}.${k}`, `${required ? '' : '空の文字列か '}指摘-<番号> の形でない: ${JSON.stringify(v)}`); return; }
    if (hasFindings && !findingNums.has(Number(v.slice(3)))) err(`${p}.${k}`, `節.業務の資料への指摘に無い番号: ${v}`);
  };
  const findingList = (v, p) => A(v).forEach((s, i) => { if (isStr(s) && FINDING_RE.test(s) && hasFindings && !findingNums.has(Number(s.slice(3)))) err(`${p}[${i}]`, `節.業務の資料への指摘に無い番号: ${s}`); });

  const st = O(sections['今回の状態']);
  for (const k of ['増えた指摘', '残った指摘', 'この工程に影響のある指摘']) findingList(st[k], `節.今回の状態.${k}`);
  idList(st['追加したシナリオ'], '節.今回の状態.追加したシナリオ');
  A(st['指摘の状態']).forEach((row, i) => { if (isStr(O(row)['番号']) && row['状態'] !== 'なくなった' && hasFindings && !findingNums.has(Number(row['番号'].slice(3)))) err(`節.今回の状態.指摘の状態[${i}].番号`, `節.業務の資料への指摘に無い番号: ${row['番号']}`); });

  // ---- 網羅 ----
  A(sections['網羅']).forEach((row, i) => {
    const p = `節.網羅[${i}]`;
    if (!isObj(row)) return;
    idList(row['シナリオ'], `${p}.シナリオ`);
    const has = A(row['シナリオ']).length > 0;
    if (row['網羅'] === '○') {
      if (!has) err(p, '網羅が ○ なのに、シナリオが空');
      if (!blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が ○ のとき、空でない値は外れ');
    } else if (row['網羅'] === '×') {
      if (has) err(p, '網羅が × なのに、シナリオが空でない');
      if (blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が × のとき、空の値は外れ');
    }
  });

  // ---- 仮に決めた点 ----
  const phases = A(sections['仮に決めた点']);
  const seenPhase = new Set();
  phases.forEach((row, i) => {
    const p = `節.仮に決めた点[${i}]`;
    if (!isObj(row)) return;
    if (isInt(row['番号'])) { if (seenPhase.has(row['番号'])) err(`${p}.番号`, `番号が重複している: 仮-${row['番号']}`); seenPhase.add(row['番号']); }
    findingRef(row, '指摘', p);
  });
  const pIds = assignIdentities(phases, '仮');
  phases.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== pIds[i]) err(`節.仮に決めた点[${i}].識別`, `識別が、テストベースのどこが読めなかったかから作った値 ${pIds[i]} と違う`); });
  for (const n of new Set(scenarioPhases)) if (!seenPhase.has(n)) err('シナリオ.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);

  A(sections['足りない箇所']).forEach((row, i) => findingRef(row, '指摘', `節.足りない箇所[${i}]`, { required: true }));

  // ---- 読んだ範囲 ----
  const range = O(sections['読んだ範囲']);
  const cand = A(range['候補']);
  const seenCand = new Set();
  cand.forEach((row, i) => { if (isInt(O(row)['番号'])) { if (seenCand.has(row['番号'])) err(`節.読んだ範囲.候補[${i}].番号`, `番号が重複している: 候補-${row['番号']}`); seenCand.add(row['番号']); } });
  const cIds = assignIdentities(cand, '候補');
  cand.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== cIds[i]) err(`節.読んだ範囲.候補[${i}].識別`, `識別が、名前と出典から作った値 ${cIds[i]} と違う`); });
  A(range['見出しの分け方']).forEach((row, i) => findingRef(row, '指摘', `節.読んだ範囲.見出しの分け方[${i}]`));
  return errors;
}

// 形のファイルで形を確かめ(check-shape.mjs)、合ったときだけ validate を通す。外れを 1 件 1 行の配列で返す
function validateFile(jsonPath, opts = {}) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check-shape.mjs'), path.join(__dirname, '..', 'references', 'シナリオの JSON の形.schema.json'), jsonPath], { encoding: 'utf8' });
  if (r.status !== 0) {
    const lines = (r.stderr || '').split('\n').filter(Boolean);
    return lines.length ? lines : ['形の確かめを実行できない(終了コード ' + r.status + ')'];
  }
  return validate(JSON.parse(fs.readFileSync(jsonPath, 'utf8')), opts);
}

// 組み立てたオブジェクトを、一時フォルダのファイルに書いて validateFile を通す(テストと、メモリの中の JSON を確かめるスクリプトが使う)
function validateObject(obj, opts = {}) {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'scenarios-json-'));
  try {
    const p = path.join(dir, 'シナリオ.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    return validateFile(p, opts);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 引用の基準のフォルダがあるとき、つながりの一覧(references/シナリオの JSON の形.つながり.json)を check-links.mjs で確かめ、外れの行の配列を返す
function linkErrors(jsonPath, baseDir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check-links.mjs'), path.join(__dirname, '..', 'references', 'シナリオの JSON の形.つながり.json'), jsonPath, baseDir], { encoding: 'utf8' });
  if (r.status === 0) return [];
  const lines = (r.stderr || '').split('\n').filter(Boolean);
  return lines.length ? lines : ['つながりの確かめを実行できない(終了コード ' + r.status + ')'];
}

module.exports = { validate, validateFile, validateObject, identityOf, assignIdentities, canonical, isUnder };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1 && args.length !== 2) {
    process.stderr.write('理由: 引数が、node check-scenarios-json.js <シナリオの JSON のパス> [<引用の基準のフォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  } catch (e) {
    process.stderr.write(`理由: ${args[0]} を JSON として読めない(${e.code || e.message})\nユーザーが次にすること: JSON のパスと中身の書き方を確かめてから、もう一度実行する\n`);
    process.exit(1);
  }
  // 形(Ajv)と形で書けない決まり、基準のフォルダがあるときは引用の確かめの順に確かめる
  const errors = validateFile(args[0], { root: args[1] });
  if (errors.length === 0 && args.length === 2) errors.push(...linkErrors(args[0], args[1]));
  if (errors.length > 0) {
    process.stderr.write('理由: シナリオの JSON の形から外れた箇所が ' + errors.length + ' 件ある\n' + errors.join('\n') + '\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
