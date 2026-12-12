#!/usr/bin/env node
// 目的: 場所のファイル cases/<工程>/テストケースの場所.txt(setting-up-e2e-test-data が書いた、元の md の絶対パスの 1 行)が依頼のテストケースの md の絶対パスを指すかと、テストケースの md が 1 行目「# <工程>のテストケース」、15 列の最初の表、節「仮に決めた点」、表の行を持つかを確かめる(step 2-5)
// 引数: "<e2e のフォルダ>" <工程> "<テストケースの md のパス>"(作業フォルダで実行する。パスは、依頼の文の形のまま渡す)
// 読むもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.txt の 1 行目と、<テストケースの md のパス> の実体のパスと全文(1 行目、最初の表の見出しの行と行の数、見出しの行の語だけを見る)
// 書くもの: なし(標準出力に「テストケースの md: <絶対パス>」の 1 行を出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は場所のファイルの 1 行目がテストケースの md の絶対パスと同じで、md が決まった形を持つ。1 は場所のファイルがないか違う md を指すか、md を読めないか決まった形を持たない。2 は呼び出しの誤りか、テストケースの md の絶対パスを得られない
import fs from 'node:fs';
import { e2ePath } from './e2e-layout.mjs';

// テストケースの md(designing-black-box-test-cases の形)の最初の表が持つ 15 列。結果の列は、古い名前も受ける。
const COLUMNS = [['ID'], ['対象'], ['テスト観点'], ['確かめること'], ['テスト技法'], ['前提条件'], ['つながる前の行'], ['準備'], ['手順'], ['期待結果'], ['結果(合格、不合格、保留)', '結果(合格、不合格、未実施)'], ['実際の結果'], ['実施日'], ['実施者'], ['証跡と不具合の番号']];

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage, mdPath, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!e2e || !stage || !mdPath || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, '場所のファイルを確かめるスクリプトの呼び出しが誤っている(引数が "<e2e のフォルダ>" と <工程> と "<テストケースの md のパス>" の 3 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/check-case-location.mjs" "<e2e のフォルダ>" <工程> "<テストケースの md のパス>" の形で、もう一度実行する。');
}
let abs;
// 依頼の文のパスは相対パスのことがあり、シンボリックリンクを通ることもあるので、実体の絶対パスにしてから比べる。
try { abs = fs.realpathSync(mdPath); } catch (e) {
  stop(2, `${mdPath} の絶対パスを得られない(${e.code ?? e.message})。`, 'テストケースの md のパスを確かめてから、もう一度依頼する。');
}
const locFile = e2ePath(e2e, 'cases/<工程>/テストケースの場所.txt', { 工程: stage });
let first = null;
try { first = fs.readFileSync(locFile, 'utf8').split(/\r?\n/)[0].trim(); } catch { first = null; }
console.log(`テストケースの md: ${abs}`);
if (first !== abs) {
  stop(1, `${locFile} がないか、setting-up-e2e-test-data が準備した md(${first ?? 'なし'})が、依頼のテストケースの md(${abs})と違う。`, 'setting-up-e2e-test-data で、このテストケースの md のテスト準備をしてから、もう一度依頼する。');
}

// 読めない md は、空の md として、すべての確かめに外れたことにする。
let text = '';
try { text = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, ''); } catch { text = ''; }
const lines = text.split(/\r?\n/);
const missing = [];
if (lines[0].trim() !== `# ${stage}のテストケース`) missing.push('1 行目');
const isTableLine = (l) => l.trim().startsWith('|');
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const head = lines.findIndex(isTableLine);
const names = head < 0 ? [] : cells(lines[head]);
for (const [name, ...old] of COLUMNS) if (![name, ...old].some((c) => names.includes(c))) missing.push(name);
if (!lines.some((l) => /^#{1,6}\s.*仮に決めた点/.test(l))) missing.push('節「仮に決めた点」');
// 表の行は、見出しの行の次から表が続く間の行のうち、区切りの行(| と - と : と空白だけの行)を除いた行とする。
let rows = 0;
for (let i = head + 1; head >= 0 && i < lines.length && isTableLine(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows++;
if (rows === 0) missing.push('表の行');
if (missing.length > 0) {
  stop(1, `${mdPath} を読めないか、1 行目が「# ${stage}のテストケース」でないか、テストケースの md に、列か節 ${missing.join('、')} がない。`, 'designing-black-box-test-cases でテストケースの md を作って承認し、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。');
}
process.exit(0);
