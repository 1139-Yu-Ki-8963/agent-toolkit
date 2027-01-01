#!/usr/bin/env node
// 目的: テストケースの JSON(テストケース-<工程>.json と、結果入りの テストケース-結果-<番号>.json)の、形のファイル(references/テストケースの JSON の形.schema.json)で書けない決まり(ID と識別の重複、先に行うテストケースの循環、仮の番号と指摘の番号と ID が節にあること、網羅の ○ と × と理由の食い違い、扱いごとの決まり、識別の作り方、結合と総合のテストケースのテストの種類)を確かめる。直接実行すると、先に 確かめる.mjs の形 で形(欄の抜け、型、決まった値の外)を確かめる
// 引数: <テストケースの JSON のパス> [<引用の基準のフォルダ>]
// 読むもの: 引数の JSON と、確かめる.mjs の形 と references/テストケースの JSON の形.schema.json と references/テストの種類.md。基準のフォルダがあるときは、references/テストケースの JSON の形.つながり.json と 確かめる.mjs のつながり と、基準のフォルダの下の引用のファイルも読む。合否の決まりの shared/テストケース.sql
// 書くもの: 関数 validateObject だけが、OS の一時フォルダの下の test-cases-json-<乱数>/ に確かめる JSON を書き、終わる前に消す。ほかはなし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、形が合った JSON の外れの文字列の配列を返す。identityOf(種類, 行) と assignIdentities(行の配列, 種類) は識別を作る。validateFile(パス) は、形の確かめ(確かめる.mjs の形)のあとに validate を通した外れの配列を返す。validateObject(オブジェクト) は、同じ確かめをメモリの中の JSON に行う
'use strict';
const fs = require('fs');
const path = require('path');
// 識別は、テストケースとシナリオで同じ作り方を使うので、確かめる.mjs に置く
const { judgeSync, canonical, identityOf, assignIdentities } = require('./shared/確かめる.mjs');
const { spawnSync } = require('child_process');

const TYPE_FILE = path.join(__dirname, '..', 'references', 'テストの種類.md');
// 工程(結合か総合)の表の列「種類」の値の配列。単体は、表がないので null
function typeNamesOf(stage) {
  if (stage !== '結合' && stage !== '総合') return null;
  // 工程の名前の章の見出しの行と、次の章の見出しの行で全文を分け、その工程の章の中身だけを取り出すため
  const part = (fs.readFileSync(TYPE_FILE, 'utf8').split(new RegExp('^## ' + stage + '$', 'm'))[1] || '').split(/^## /m)[0];
  // 章の中の表の行(| で始まる行)だけを残し、見出しの行と区切りの行を除いて、1 列目の種類の名前を取るため
  return part.split('\n').filter((l) => /^\|/.test(l)).slice(2).map((l) => l.split('|')[1].trim());
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (isObj(v) ? v : {});


// 形で書けない決まりの合否は shared/テストケース.sql が決める。ここは事実(種類の名前、識別の値、輪)を集めて渡す
function validate(obj) {
  const sections = O(O(obj)['節']);
  const rules = A(sections['トレーサビリティ']).map((row) => O(O(row)['決まり'])).filter((r) => isStr(r['文']));
  const facts = {
    種類: typeNamesOf(O(obj)['工程']),
    ケース: assignIdentities(O(obj)['テストケース'], 'テストケース'),
    指摘: assignIdentities(sections['テストベースへの指摘'], '指摘'),
    仮: assignIdentities(sections['仮に決めた点'], '仮'),
    候補: assignIdentities(O(sections['読んだ範囲'])['候補'], '候補'),
    決まりの行: rules,
    決まり: assignIdentities(rules, '決まり'),
    輪: cyclesOf(A(O(obj)['テストケース'])),
  };
  const r = judgeSync({ rules: path.join(__dirname, 'shared', 'テストケース.sql'), inputs: { 中身: { 中身: obj }, 事実: { 中身: facts } } });
  return r.問題.map((p) => p.場所);
}

// 「先に行うテストケース」をたどって戻る道を [ID, 道] の配列で返す(同じ ID が 2 件あるときは、後の件の値を使う)
function cyclesOf(cases) {
  const prior = new Map();
  for (const tc of cases) if (isObj(tc) && isStr(tc.ID)) prior.set(tc.ID, A(tc['先に行うテストケース']).filter(isStr));
  const out = [];
  const state = new Map();
  const visit = (id, stack) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { out.push([id, [...stack.slice(stack.indexOf(id)), id].join(' → ')]); return; }
    state.set(id, 1);
    for (const q of prior.get(id) || []) if (prior.has(q)) visit(q, [...stack, id]);
    state.set(id, 2);
  };
  for (const id of prior.keys()) visit(id, []);
  return out;
}

// 形のファイルで形を確かめ(確かめる.mjs の形)、合ったときだけ validate を通す。外れを 1 件 1 行の配列で返す
function validateFile(jsonPath) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'shared', '確かめる.mjs'), '形', path.join(__dirname, '..', 'references', 'テストケースの JSON の形.schema.json'), jsonPath], { encoding: 'utf8' });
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

// 引用の基準のフォルダがあるとき、つながりの一覧(references/テストケースの JSON の形.つながり.json)を 確かめる.mjs のつながり で確かめ、外れの行の配列を返す
function linkErrors(jsonPath, baseDir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'shared', '確かめる.mjs'), 'つながり', path.join(__dirname, '..', 'references', 'テストケースの JSON の形.つながり.json'), jsonPath, baseDir], { encoding: 'utf8' });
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
