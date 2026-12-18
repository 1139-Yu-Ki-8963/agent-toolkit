#!/usr/bin/env node
// 目的: 場所のファイル cases/<工程>/テストケースの場所.json(setting-up-e2e-test-data が書いた、欄「テストケースの JSON」に元のテストケースの JSON の絶対パスを持つファイル)が依頼のテストケースの JSON の絶対パスを指すかと、そのテストケースの JSON が、スキーマ(designing-black-box-test-cases の references/テストケースの JSON の形.md)の形を満たし、欄「工程」が引数の工程と同じかを確かめる(step 2-5)
// 引数: "<e2e のフォルダ>" <工程> "<テストケースの JSON のパス>"(作業フォルダで実行する。パスは、依頼の文の形のまま渡す)
// 読むもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.json と、<テストケースの JSON のパス> の実体
// 書くもの: なし(標準出力に「テストケースの JSON: <絶対パス>」の 1 行を出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は場所のファイルの欄がテストケースの JSON の絶対パスと同じで、JSON が形を満たす。1 は場所のファイルがないか違う JSON を指すか、JSON を読めないか形を満たさない。2 は呼び出しの誤りか、テストケースの JSON の絶対パスを得られない
import fs from 'node:fs';
import { caseJsonPath, loadCaseFile, placeFile, linkProblems } from './test-cases.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage, jsonPath, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!e2e || !stage || !jsonPath || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, '場所のファイルを確かめるスクリプトの呼び出しが誤っている(引数が "<e2e のフォルダ>" と <工程> と "<テストケースの JSON のパス>" の 3 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/check-case-location.mjs" "<e2e のフォルダ>" <工程> "<テストケースの JSON のパス>" の形で、もう一度実行する。');
}
let abs;
// 依頼の文のパスは相対パスのことがあり、シンボリックリンクを通ることもあるので、実体の絶対パスにしてから比べる。
try { abs = fs.realpathSync(jsonPath); } catch (e) {
  stop(2, `${jsonPath} の絶対パスを得られない(${e.code ?? e.message})。`, 'テストケースの JSON のパスを確かめてから、もう一度依頼する。');
}
console.log(`テストケースの JSON: ${abs}`);
let placed = null;
let why = '';
try { placed = caseJsonPath(e2e, stage); } catch (e) { why = e.message; }
let placedReal = placed;
try { if (placed !== null) placedReal = fs.realpathSync(placed); } catch { placedReal = placed; }
if (placedReal !== abs) {
  stop(1, `${placeFile(e2e, stage)} がないか読めないか(${why || 'なし'})、setting-up-e2e-test-data が準備した JSON(${placed ?? 'なし'})が、依頼のテストケースの JSON(${abs})と違う。`, 'setting-up-e2e-test-data で、このテストケースの JSON のテスト準備をしてから、もう一度依頼する。');
}
const { obj, errors } = loadCaseFile(abs);
// 形が合ったときだけ、節「テストベースへの指摘」の引用が、テストベースのファイルの行にあるかを確かめる
if (errors.length === 0) errors.push(...linkProblems(abs, obj));
if (errors.length === 0 && obj.工程 !== stage) errors.push(`工程: 欄「工程」が ${obj.工程} で、引数の工程 ${stage} と違う`);
if (errors.length > 0) {
  const shown = errors.slice(0, 10).join('、') + (errors.length > 10 ? `、ほか ${errors.length - 10} 件` : '');
  stop(1, `${jsonPath} を読めないか、スキーマの形を満たさない(${shown})。`, 'designing-black-box-test-cases でテストケースの JSON を作り直し(scripts/check-test-cases-json.js で確かめる)、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。');
}
process.exit(0);
