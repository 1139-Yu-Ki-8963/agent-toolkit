#!/usr/bin/env node
// 目的: 元のテストケースの JSON の形を確かめ、違反がないときだけ、元の JSON の絶対パスを持つ場所の JSON を e2e のフォルダに書く。--compare のときは、書かずに今の中身と比べた結果を出す。--ask のときは、中身が同じなら書かず、ないなら書き、この実行の前からあり中身が違うときは、書かずに「上書きするファイル: <パス>」を出して終了コード 4 で終わる
// 引数: [--compare か --ask] "<元のテストケースの JSON のパス>" "<e2e のフォルダ>"(引数なしの形は、上書きしてよいと決まったあとに書く)
// 読むもの: <元のテストケースの JSON のパス>(読むだけで、書き換えず、写しも作らない)、<e2e のフォルダ>/cases/<工程>/テストケースの場所.json
// 書くもの: <e2e のフォルダ>/cases/<工程>/テストケースの場所.json(--compare のときと、--ask で「同じ」か「違う」のときは書かない)。標準出力に「提案: 」の行と、「同じ: <パス>」「違う: <パス>」「ない: <パス>」「書いた: <パス>」「上書きするファイル: <パス>」の行を出す
// 終了コード: 0 は違反なし(--ask では、同じで書かなかったか、なかったので書いた)。1 は違反あり。2 は呼び出しの誤りか、読めないか書けない。4 は --ask で、場所の JSON がこの実行の前からあり中身が違う(書いていない)
// 元の JSON は読むだけで、書き換えず、写しも作らない。場所の JSON は {"テストケースの JSON": "<絶対パス>"} の 1 欄だけを持つ。
// テストケースの JSON の形は、designing-black-box-test-cases と同じ字の check-test-cases-json.js で確かめる。前提条件が前の行を指す行は、人が承認した元の文なので違反にせず、「提案: 」で始まる行で出す。
import fs from 'node:fs';
import path from 'node:path';
import { readJsonFile, validateCases } from './test-cases-json.mjs';
import { validatePlace } from './check-setup-json.mjs';

// --compare は、書く前に比べる step が、形を確かめ、書かずに比べた結果だけを得るため
const compare = process.argv[2] === '--compare';
// --ask は、比べて書く step が、上書きの前だけユーザーに聞くため
const ask = process.argv[2] === '--ask';
const [srcPath, e2eDir, ...extra] = process.argv.slice(compare || ask ? 3 : 2);
// 中止の表示の「理由」と「ユーザーが次にすること」を、実行者が写せる 2 行で出すため(--compare は、ほかのスクリプトの部品として使うので出さない)
const reason = (code, detail) => {
  if (compare) return;
  if (!ask) { console.error(`理由: 場所の JSON ${path.join(e2eDir ?? '', 'cases', '<工程>', 'テストケースの場所.json')} を書けない(${detail})。`); console.error(`ユーザーが次にすること: ${e2eDir} に書けるかを確かめてから、もう一度依頼する。`); return; }
  if (code === 1) { console.error(`理由: 元のテストケースの JSON ${srcPath} の形が違う(${detail})。`); console.error('ユーザーが次にすること: designing-black-box-test-cases で元のテストケースの JSON を作り直し、ユーザーが承認してから、もう一度依頼する。'); return; }
  console.error(`理由: 元のテストケースの JSON ${srcPath} を読めないか、場所の JSON を今の中身と比べられない(${detail})。`);
  console.error(`ユーザーが次にすること: 元のテストケースの JSON と、${e2eDir} を読めるかを確かめてから、もう一度依頼する。`);
};
const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); reason(2, m); process.exit(2); };
if (!srcPath || !e2eDir || extra.length > 0) stop('引数の数が違う', 'node write-test-case-place.mjs [--compare か --ask] "<元のテストケースの JSON のパス>" "<e2e のフォルダ>" の形で実行し直す');
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`, 'パスと読み取りの権限を直して実行し直す'); } };
const text = readText(srcPath);
let obj;
try { obj = readJsonFile(srcPath); } catch (e) { stop(e.message, 'テストケースの JSON のパスを直して実行し直す'); }

const errors = validateCases(obj);
const stage = obj?.工程;
// パスの区切りを持つ工程で、場所の JSON を e2e のフォルダの外に書かないため
if (typeof stage !== 'string' || stage === '' || /[/\\]/.test(stage)) stop('元の JSON の欄「工程」が、単体、結合、総合のどれでもない', 'designing-black-box-test-cases で作り直し、ユーザーが承認してから、もう一度依頼してもらう');
const notes = [];
// 前提条件が別の行の ID か「前の行」を書く行を、行ごとに読めるようにする直しの提案に回すため(元の文なので違反にしない)
for (const c of Array.isArray(obj.テストケース) ? obj.テストケース : []) {
  const pre = c?.前提条件 ?? {};
  const t = [pre.実施する利用者?.役割, pre.開始する画面?.名前, pre.事前のデータ?.内容].filter((x) => typeof x === 'string').join(' ');
  // 前提条件の字の中の「英字-数字」の ID か「前の行」を見分け、前の行を指す提案を出すため
  if (/([A-Za-z]+-[0-9]+|前の行)/u.test(t)) notes.push(`提案: ${c.ID}: 前提条件が前の行を指している`);
}

// 違反がないときだけ、元の JSON の絶対パスを場所の JSON に書き、読み直して確かめる。元の JSON が書き換わっていないことも確かめる。
const place = path.join(e2eDir, 'cases', stage, 'テストケースの場所.json');
const body = () => `${JSON.stringify({ 'テストケースの JSON': fs.realpathSync(srcPath) }, null, 2)}\n`;
let askResult = null;
if (errors.length === 0 && (compare || ask)) {
  askResult = !fs.existsSync(place) ? 'ない' : readText(place) === body() ? '同じ' : '違う';
  console.log(`${askResult}: ${place}`);
}
if (askResult === '違う' && ask) console.log(`上書きするファイル: ${place}`);
if (errors.length === 0 && !compare && !(ask && askResult !== 'ない')) {
  try {
    fs.mkdirSync(path.dirname(place), { recursive: true });
    fs.writeFileSync(place, body());
  } catch (e) { stop(`書けない: ${place}(${e.message})`, 'e2e のフォルダの書き込みの権限を直して実行し直す'); }
  const written = readText(place);
  if (written !== body()) errors.push(`${place}: 中身が、元の JSON の絶対パスを持つ 1 欄の JSON でない`);
  else validatePlace(JSON.parse(written)).forEach((e) => errors.push(`${place}: ${e}`));
  if (readText(srcPath) !== text) errors.push(`${srcPath}: 確かめの間に、元の JSON が変わった`);
  if (errors.length === 0) console.log(`${ask ? '書いた' : '場所の JSON'}: ${place}`);
}
// 失敗の文は標準エラーに、提案の行と結果の行は標準出力に出すため
for (const e of errors) console.error(e);
for (const n of notes) console.log(n);
if (errors.length > 0) console.error(`問題あり: ${errors.length} 件(提案 ${notes.length} 件)。直し方: 上の行が挙げた箇所を、designing-black-box-test-cases で元の JSON の側で直し、ユーザーが承認してから、もう一度依頼してもらう`);
else console.log(`問題なし(提案 ${notes.length} 件)`);
if (errors.length > 0) reason(1, errors.slice(0, 3).join('、'));
process.exit(errors.length > 0 ? 1 : askResult === '違う' && ask ? 4 : 0);
