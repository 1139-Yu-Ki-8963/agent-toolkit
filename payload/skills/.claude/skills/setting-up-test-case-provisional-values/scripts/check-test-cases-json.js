#!/usr/bin/env node
// 目的: テストケースの JSON(テストケース-<工程>.json と、結果入りの テストケース-結果-<番号>.json)の、形のファイル(references/テストケースの JSON の形.schema.json)で書けない決まり(ID と識別の重複、先に行うテストケースの循環、仮の番号と指摘の番号と ID が節にあること、網羅の ○ と × と理由の食い違い、扱いごとの決まり、識別の作り方、結合と総合のテストケースのテストの種類)を確かめる。直接実行すると、先に check-shape.mjs で形(欄の抜け、型、決まった値の外)を確かめる
// 引数: <テストケースの JSON のパス> [<引用の基準のフォルダ>]
// 読むもの: 引数の JSON と、check-shape.mjs と references/テストケースの JSON の形.schema.json と references/テストの種類.md。基準のフォルダがあるときは、references/テストケースの JSON の形.つながり.json と check-links.mjs と、基準のフォルダの下の引用のファイルも読む
// 書くもの: 関数 validateObject だけが、OS の一時フォルダの下の test-cases-json-<乱数>/ に確かめる JSON を書き、終わる前に消す。ほかはなし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、形が合った JSON の外れの文字列の配列を返す。identityOf(種類, 行) と assignIdentities(行の配列, 種類) は識別を作る。validateFile(パス) は、形の確かめ(check-shape.mjs)のあとに validate を通した外れの配列を返す。validateObject(オブジェクト) は、同じ確かめをメモリの中の JSON に行う
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const HANDLINGS = ['見出し', '空の行', '決まりを挙げた', '決まりを含まない', 'テストケースにしていない候補', '別の工程で扱う(単体)', '別の工程で扱う(結合)', '別の工程で扱う(総合)', '候補の外', '参照の見出しの決まり(候補の外)'];
const OUT_OF_SCOPE = ['ホワイトボックステスト', '経験ベースの技法', '受け入れテスト', '移行と業務(運用など)の領域', 'システム統合テスト(結合に仮に置いた)'];
const TECHNIQUES = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];
// テストケースの ID が「TC-<数字>」の形かを見分けるため
const ID_RE = /^TC-\d+$/;
const TYPE_FILE = path.join(__dirname, '..', 'references', 'テストの種類.md');
// 工程(結合か総合)の表の列「種類」の値の配列。単体は、表がないので null
function typeNamesOf(stage) {
  if (stage !== '結合' && stage !== '総合') return null;
  // 工程の名前の章の見出しの行と、次の章の見出しの行で全文を分け、その工程の章の中身だけを取り出すため
  const part = (fs.readFileSync(TYPE_FILE, 'utf8').split(new RegExp('^## ' + stage + '$', 'm'))[1] || '').split(/^## /m)[0];
  // 章の中の表の行(| で始まる行)だけを残し、見出しの行と区切りの行を除いて、1 列目の種類の名前を取るため
  return part.split('\n').filter((l) => /^\|/.test(l)).slice(2).map((l) => l.split('|')[1].trim());
}
// 指摘を指す値が「指摘-<数字>」の形かを見分けるため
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
  // 欄の並びが違っても同じ中身なら同じ文字列になるように、欄の名前を辞書順に並べるため
  if (isObj(v)) return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
// 空白(全角を含む)の連続を 1 つの半角空白にして、前後を除く(指紋の引用と同じそろえ方)
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// 識別の元になる中身。後の回で書き換わる欄(前提条件、準備、手順、結果、仮に決めた中身)は入れない
function identityInput(kind, row) {
  const r = O(row);
  if (kind === 'テストケース') return { 対象: r['対象'], テスト観点: r['テスト観点'], 確かめること: r['確かめること'], テスト技法: r['テスト技法'] };
  if (kind === '仮') return { テストベースのどこが読めなかったか: r['テストベースのどこが読めなかったか'] };
  if (kind === '指摘') return { ファイル: r['ファイル'], 引用: isStr(r['引用']) ? norm(r['引用']) : r['引用'], 種類: r['種類'] };
  if (kind === '候補') return { 名前: r['名前'], 出典: r['出典'] };
  if (kind === '決まり') return { 文: r['文'] };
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

function validate(obj) {
  const errors = [];
  const err = (p, m) => errors.push(`${p}: ${m}`);
  if (!isObj(obj)) return ['(全体): オブジェクトでない'];
  const cases = A(obj['テストケース']);
  const sections = O(obj['節']);

  // ---- テストケース ----
  const ids = new Set();
  const priorOf = new Map();
  const phaseRefs = new Set();
  const typeNames = typeNamesOf(obj['工程']);
  cases.forEach((tc, i) => {
    const p = `テストケース[${i}]`;
    if (!isObj(tc)) return;
    if (typeNames) {
      const t = tc['テストの種類'];
      if (t === undefined) err(`${p}.テストの種類`, `${obj['工程']}のテストケースは、この欄が必須。references/テストの種類.md の${obj['工程']}の表の種類の名前を書く`);
      else if (!typeNames.includes(t)) err(`${p}.テストの種類`, `references/テストの種類.md の${obj['工程']}の表にない名前: ${JSON.stringify(t)}(${typeNames.join('、')} のどれかを書く)`);
    }
    if (isStr(tc.ID)) {
      if (ids.has(tc.ID)) err(`${p}.ID`, `ID が重複している: ${tc.ID}`);
      ids.add(tc.ID);
      priorOf.set(tc.ID, A(tc['先に行うテストケース']).filter(isStr));
    }
    const c = O(tc['前提条件']);
    for (const part of ['実施する利用者', '開始する画面', '事前のデータ']) for (const n of A(O(c[part])['仮の番号'])) if (isInt(n)) phaseRefs.add(n);
    const screen = O(c['開始する画面']);
    if (isStr(screen['URL']) && screen['URL'].trim() === '' && A(screen['仮の番号']).length === 0) err(`${p}.前提条件.開始する画面`, 'URL と 仮の番号 の両方が空');
    const steps = A(tc['手順']);
    if (steps.length > 0 && !steps.some((s) => !blank(O(s)['期待結果']))) err(`${p}.手順`, '空でない期待結果を持つ手順が 1 つもない');
  });
  const dupIds = assignIdentities(cases, 'テストケース');
  cases.forEach((tc, i) => {
    if (isObj(tc) && isStr(tc['識別']) && tc['識別'] !== dupIds[i]) err(`テストケース[${i}].識別`, `識別が、対象とテスト観点と確かめることとテスト技法から作った値 ${dupIds[i]} と違う`);
  });
  const dupTc = new Set();
  for (const tc of cases) if (isObj(tc) && isStr(tc['識別'])) { if (dupTc.has(tc['識別'])) err('テストケース', `識別が重複している: ${tc['識別']}`); dupTc.add(tc['識別']); }
  for (const [id, priors] of priorOf) for (const q of priors) if (ID_RE.test(q) && !ids.has(q)) err(`テストケース ${id}.先に行うテストケース`, `存在しない ID を指す: ${q}`);
  const state = new Map();
  const visit = (id, stack) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { err(`テストケース ${id}.先に行うテストケース`, `循環している: ${[...stack.slice(stack.indexOf(id)), id].join(' → ')}`); return; }
    state.set(id, 1);
    for (const q of priorOf.get(id) || []) if (ids.has(q)) visit(q, [...stack, id]);
    state.set(id, 2);
  };
  for (const id of priorOf.keys()) visit(id, []);

  // ---- 節 ----
  const idListOk = (v, p) => A(v).forEach((q, i) => { if (isStr(q) && !ids.has(q)) err(`${p}[${i}]`, `存在しないテストケースの ID: ${q}`); });

  const findings = A(sections['テストベースへの指摘']);
  const findingNums = new Set();
  findings.forEach((row, i) => {
    const p = `節.テストベースへの指摘[${i}]`;
    if (!isObj(row)) return;
    if (isInt(row['番号'])) { if (findingNums.has(row['番号'])) err(`${p}.番号`, `番号が重複している: ${row['番号']}`); findingNums.add(row['番号']); }
    for (const k of ['問題', '直し方の案', '影響']) if (isStr(row[k]) && row[k].trim() !== '' && !row[k].trim().endsWith('。')) err(`${p}.${k}`, '末尾が「。」でない');
  });
  const fIds = assignIdentities(findings, '指摘');
  findings.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== fIds[i]) err(`節.テストベースへの指摘[${i}].識別`, `識別が、ファイルと引用と種類から作った値 ${fIds[i]} と違う`); });
  const hasFindings = Array.isArray(sections['テストベースへの指摘']);
  const findingRef = (o, k, p, { required = false } = {}) => {
    const v = O(o)[k];
    if (v === undefined || (v === '' && !required)) return;
    if (!isStr(v) || !FINDING_RE.test(v)) { err(`${p}.${k}`, `${required ? '' : '空の文字列か '}指摘-<番号> の形でない: ${JSON.stringify(v)}`); return; }
    if (hasFindings && !findingNums.has(Number(v.slice(3)))) err(`${p}.${k}`, `節.テストベースへの指摘に無い番号: ${v}`);
  };
  const findingList = (v, p) => A(v).forEach((s, i) => { if (isStr(s) && FINDING_RE.test(s) && hasFindings && !findingNums.has(Number(s.slice(3)))) err(`${p}[${i}]`, `節.テストベースへの指摘に無い番号: ${s}`); });

  const st = O(sections['今回の状態']);
  for (const k of ['増えた指摘', '残った指摘', 'この工程に影響のある指摘']) findingList(st[k], `節.今回の状態.${k}`);
  idListOk(st['追加したテストケース'], '節.今回の状態.追加したテストケース');
  A(st['中身が変わったテストケース']).forEach((row, i) => { if (isStr(O(row)['ID']) && !ids.has(row['ID'])) err(`節.今回の状態.中身が変わったテストケース[${i}].ID`, `存在しないテストケースの ID: ${row['ID']}`); });
  A(st['指摘の状態']).forEach((row, i) => { if (isStr(O(row)['番号']) && row['状態'] !== 'なくなった' && hasFindings && !findingNums.has(Number(row['番号'].slice(3)))) err(`節.今回の状態.指摘の状態[${i}].番号`, `節.テストベースへの指摘に無い番号: ${row['番号']}`); });

  A(sections['網羅']).forEach((row, i) => {
    const p = `節.網羅[${i}]`;
    if (!isObj(row)) return;
    idListOk(row['テストケース'], `${p}.テストケース`);
    const has = A(row['テストケース']).length > 0;
    if (row['網羅'] === '○') {
      if (!has) err(p, '網羅が ○ なのに、テストケースが空');
      if (!blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が ○ のとき、空でない値は外れ');
    } else if (row['網羅'] === '×') {
      if (has) err(p, '網羅が × なのに、テストケースが空でない');
      if (blank(row['確かめていない理由'])) err(`${p}.確かめていない理由`, '網羅が × のとき、空の値は外れ');
    }
  });

  const trace = A(sections['トレーサビリティ']);
  trace.forEach((row, i) => {
    const p = `節.トレーサビリティ[${i}]`;
    if (!isObj(row)) return;
    if (isInt(row['開始行']) && isInt(row['終了行']) && row['終了行'] < row['開始行']) err(`${p}.終了行`, '開始行より小さい');
    idListOk(row['テストケース'], `${p}.テストケース`);
    const rule = isObj(row['決まり']) ? row['決まり'] : null;
    const h = row['扱い'];
    const tcs = A(row['テストケース']);
    if (h === '決まりを挙げた') {
      if (!rule) err(`${p}.決まり`, '扱いが 決まりを挙げた のとき、null は外れ');
      if (blank(row['挙げた人'])) err(`${p}.挙げた人`, '扱いが 決まりを挙げた のとき、空の値は外れ');
      if (blank(row['原文'])) err(`${p}.原文`, '扱いが 決まりを挙げた のとき、空の値は外れ');
      if (blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, '扱いが 決まりを挙げた のとき、空の値は外れ');
    } else if (h === '参照の見出しの決まり(候補の外)') {
      if ((rule === null) !== blank(row['挙げた人'])) err(p, '決まりと挙げた人は、両方を書くか両方を空にする');
      if (tcs.length > 0) err(`${p}.テストケース`, '扱いが 参照の見出しの決まり(候補の外) のとき、空でない値は外れ');
      if (blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, '空の値');
    } else if (HANDLINGS.includes(h)) {
      if (rule) err(`${p}.決まり`, `扱いが ${h} のとき、null でない値は外れ`);
      if (!blank(row['挙げた人'])) err(`${p}.挙げた人`, `扱いが ${h} のとき、空でない値は外れ`);
      if (tcs.length > 0) err(`${p}.テストケース`, `扱いが ${h} のとき、空でない値は外れ`);
      if (h !== '見出し' && h !== '空の行' && blank(row['期待結果の導き方か理由'])) err(`${p}.期待結果の導き方か理由`, `扱いが ${h} のとき、空の値は外れ`);
    }
  });
  const rules = trace.map((row) => O(O(row)['決まり'])).filter((r) => isStr(r['文']));
  const rIds = assignIdentities(rules, '決まり');
  rules.forEach((r, i) => { if (isStr(r['識別']) && r['識別'] !== rIds[i]) err('節.トレーサビリティ.決まり', `${r['番号']} の識別が、文から作った値 ${rIds[i]} と違う`); });

  A(sections['テスト技法の選定']).forEach((row, i) => {
    for (const t of TECHNIQUES) {
      const c = O(O(O(row)['技法'])[t]);
      const tp = `節.テスト技法の選定[${i}].技法.${t}`;
      if (c['判定'] === '使えなかった') findingRef(c, '指摘', tp, { required: true });
      else if (c['判定'] && c['指摘'] !== '') err(`${tp}.指摘`, `判定が ${c['判定']} のとき、空の文字列でない値は外れ`);
    }
  });

  const phases = A(sections['仮に決めた点']);
  const phaseNums = new Set();
  phases.forEach((row, i) => {
    const p = `節.仮に決めた点[${i}]`;
    if (!isObj(row)) return;
    if (isInt(row['番号'])) { if (phaseNums.has(row['番号'])) err(`${p}.番号`, `番号が重複している: 仮-${row['番号']}`); phaseNums.add(row['番号']); }
    findingRef(row, '指摘', p);
  });
  const pIds = assignIdentities(phases, '仮');
  phases.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== pIds[i]) err(`節.仮に決めた点[${i}].識別`, `識別が、テストベースのどこが読めなかったかから作った値 ${pIds[i]} と違う`); });
  for (const n of phaseRefs) if (!phaseNums.has(n)) err('テストケース.前提条件.仮の番号', `節.仮に決めた点に無い番号: 仮-${n}`);

  A(sections['足りない箇所']).forEach((row, i) => findingRef(row, '指摘', `節.足りない箇所[${i}]`, { required: true }));
  const seenOut = A(sections['テストしない範囲']).map((row) => O(row)['範囲の外と決めたもの']);
  for (const k of OUT_OF_SCOPE) if (!seenOut.includes(k)) err('節.テストしない範囲', `決まった行がない: ${k}`);

  const cand = A(O(sections['読んだ範囲'])['候補']);
  const candNums = new Set();
  cand.forEach((row, i) => { if (isInt(O(row)['番号'])) { if (candNums.has(row['番号'])) err(`節.読んだ範囲.候補[${i}].番号`, `番号が重複している: 候補-${row['番号']}`); candNums.add(row['番号']); } });
  const cIds = assignIdentities(cand, '候補');
  cand.forEach((row, i) => { if (isObj(row) && isStr(row['識別']) && row['識別'] !== cIds[i]) err(`節.読んだ範囲.候補[${i}].識別`, `識別が、名前と出典から作った値 ${cIds[i]} と違う`); });

  A(sections['見出しの分け方']).forEach((row, i) => findingRef(row, '指摘', `節.見出しの分け方[${i}]`));
  return errors;
}

// 形のファイルで形を確かめ(check-shape.mjs)、合ったときだけ validate を通す。外れを 1 件 1 行の配列で返す
function validateFile(jsonPath) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check-shape.mjs'), path.join(__dirname, '..', 'references', 'テストケースの JSON の形.schema.json'), jsonPath], { encoding: 'utf8' });
  if (r.status !== 0) return (r.stderr || '').split('\n').filter(Boolean).length ? (r.stderr || '').split('\n').filter(Boolean) : ['形の確かめを実行できない(終了コード ' + r.status + ')'];
  return validate(JSON.parse(fs.readFileSync(jsonPath, 'utf8')));
}

// 組み立てたオブジェクトを、一時フォルダのファイルに書いて validateFile を通す(テストと、メモリの中の JSON を確かめるスクリプトが使う)
function validateObject(obj) {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'test-cases-json-'));
  try {
    const p = path.join(dir, 'テストケース.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    return validateFile(p);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 引用の基準のフォルダがあるとき、つながりの一覧(references/テストケースの JSON の形.つながり.json)を check-links.mjs で確かめ、外れの行の配列を返す
function linkErrors(jsonPath, baseDir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check-links.mjs'), path.join(__dirname, '..', 'references', 'テストケースの JSON の形.つながり.json'), jsonPath, baseDir], { encoding: 'utf8' });
  if (r.status === 0) return [];
  const lines = (r.stderr || '').split('\n').filter(Boolean);
  return lines.length ? lines : ['つながりの確かめを実行できない(終了コード ' + r.status + ')'];
}

module.exports = { validate, validateFile, validateObject, identityOf, assignIdentities, canonical };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1 && args.length !== 2) {
    process.stderr.write('理由: 引数が、node check-test-cases-json.js <テストケースの JSON のパス> [<引用の基準のフォルダ>] の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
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
  const errors = validateFile(args[0]);
  if (errors.length === 0 && args.length === 2) errors.push(...linkErrors(args[0], args[1]));
  if (errors.length > 0) {
    process.stderr.write('理由: テストケースの JSON の形から外れた箇所が ' + errors.length + ' 件ある\n' + errors.join('\n') + '\nユーザーが次にすること: 上の行の箇所を直してから、もう一度実行する\n');
    process.exit(1);
  }
  process.stdout.write(`問題なし: ${args[0]}\n`);
}
