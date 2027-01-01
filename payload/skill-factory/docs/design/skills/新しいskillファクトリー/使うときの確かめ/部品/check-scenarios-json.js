#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)の、形のファイル(references/シナリオの JSON の形.schema.json)で書けない決まり(ID と番号の重複、ID と番号が JSON の中にあること、網羅の ○ と × と理由の食い違い、識別の重複と作り方の食い違い、数えた流れとシナリオの 1 対 1、テストの決めごとの全件)を確かめる。直接実行すると、先に 確かめる.mjs の形 で形(欄の抜け、型、決まった値の外)を確かめる
// 引数: <シナリオの JSON のパス> [<引用の基準のフォルダ>]
// 読むもの: 引数の JSON と、確かめる.mjs の形 と references/シナリオの JSON の形.schema.json と assets/テストの決めごと.json。基準のフォルダがあるときは、references/シナリオの JSON の形.つながり.json と 確かめる.mjs のつながり と、基準のフォルダの下の引用のファイルも読む。合否の決まりの shared/シナリオ.sql
// 書くもの: validateObject が環境変数 TMPDIR の下に作る一時フォルダ(終わる前に消す)。直接実行したときは、書くファイルはなし(外れを標準エラーに 1 行 1 件で出す。問題がなければ標準出力に「問題なし:」で始まる 1 行を出す)
// 終了コード: 0 は問題なし。1 は外れがあるか、JSON を読めない。2 は引数の誤り
// export: validate(obj) は、形が合った JSON の外れの文字列の配列を返す。identityOf(種類, 行) と assignIdentities(行の配列, 種類) は識別を作る。validateFile(パス) は、形の確かめ(確かめる.mjs の形)のあとに validate を通した外れの配列を返す。validateObject(オブジェクト) は、同じ確かめをメモリの中の JSON に行う
'use strict';
const fs = require('fs');
const path = require('path');
// 識別は、テストケースとシナリオで同じ作り方を使うので、確かめる.mjs に置く
const { judgeSync, canonical, identityOf, assignIdentities } = require('./shared/確かめる.mjs');
const { spawnSync } = require('child_process');


const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const A = (v) => (Array.isArray(v) ? v : []);
const O = (v) => (isObj(v) ? v : {});


// パスを、基準のフォルダから解決した絶対パスにする。ファイルがあるときは、リンクをたどった先にする(相対と絶対の書き方の違いで比べ誤らないため)
function realOf(base, p) {
  const abs = path.resolve(base, String(p));
  try { return fs.realpathSync(abs); } catch (e) { return abs; }
}
// ファイルが、一覧のパス(ファイルかフォルダ)に当たるか
const isUnder = (base, list, file) => { const f = realOf(base, file); return A(list).some((b) => { const d = realOf(base, b); return f === d || f.startsWith(d.endsWith(path.sep) ? d : d + path.sep); }); };
// 形で書けない決まりの合否は shared/シナリオ.sql が決める。ここは事実(識別の値、工程の決めごとの行、出典のファイルが当たる一覧)を集めて渡す
// opts.stageRules が false のとき(古い JSON を開く画面の描画)は、工程ごとの欄の確かめを行わない。opts.root は、資料の相対パスを解くフォルダ(ないときは、今のフォルダ)
function validate(obj, opts = {}) {
  const top = O(obj);
  const sections = O(top['節']);
  const range = O(sections['読んだ範囲']);
  const root = opts.root || process.cwd();
  const sources = A(top['シナリオ']).map((sc) => {
    if (opts.stageRules === false || top['工程'] !== '結合') return {};
    const files = A(O(sc)['出典']).map((o) => O(o)['ファイル']).filter(isStr);
    const detail = (f) => isUnder(root, top['詳細設計の資料'], f);
    return { 詳: files.some(detail), 業: files.some((f) => !detail(f) && isUnder(root, top['業務の資料'], f)) };
  });
  const facts = {
    工程の欄: opts.stageRules !== false,
    出典: sources,
    決めごと: isObj(obj) ? JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'テストの決めごと.json'), 'utf8'))[top['工程']] ?? null : null,
    場面: assignIdentities(top['シナリオ'], 'シナリオ'),
    流れ: assignIdentities(top['数えた流れ'], '流れ'),
    網羅: assignIdentities(sections['網羅'], '網羅'),
    足りない: assignIdentities(sections['足りない箇所'], '足りない箇所'),
    指摘: assignIdentities(sections['業務の資料への指摘'], '指摘'),
    仮: assignIdentities(sections['仮に決めた点'], '仮'),
    候補: assignIdentities(range['候補'], '候補'),
  };
  const r = judgeSync({ rules: path.join(__dirname, 'shared', 'シナリオ.sql'), inputs: { 中身: { 中身: obj }, 事実: { 中身: facts } } });
  return r.問題.map((p) => p.場所);
}

// 形のファイルで形を確かめ(確かめる.mjs の形)、合ったときだけ validate を通す。外れを 1 件 1 行の配列で返す
function validateFile(jsonPath, opts = {}) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'shared', '確かめる.mjs'), '形', path.join(__dirname, '..', 'references', 'シナリオの JSON の形.schema.json'), jsonPath], { encoding: 'utf8' });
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

// 引用の基準のフォルダがあるとき、つながりの一覧(references/シナリオの JSON の形.つながり.json)を 確かめる.mjs のつながり で確かめ、外れの行の配列を返す
function linkErrors(jsonPath, baseDir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'shared', '確かめる.mjs'), 'つながり', path.join(__dirname, '..', 'references', 'シナリオの JSON の形.つながり.json'), jsonPath, baseDir], { encoding: 'utf8' });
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
