#!/usr/bin/env node
// 目的: 案の JSON(テストのファイルの案の欄「部品」か、直し方の案の欄「改造した部品」)の部品のすべてが、このスキルが改造してよいプロジェクトが持つ部品の置き場(定義 assets/e2e-layout.json)にあり、頭に持ち主の行を残しているかを確かめ、info/準備情報.json の欄「プロジェクトが持つ部品」の、その件の wrote と lastCheck をまとめて書き換える(step 3-11、3-13、5-12、5-14)
// 引数: "<e2e のフォルダ>" --plan "<案の JSON>" 未確認(step 3-11、5-12)か、"<e2e のフォルダ>" --plan "<案の JSON>" --rerun-result '<rerun-fixed-tests.mjs の標準出力の最後の行の JSON の字>'(step 3-13、5-14)
// 読むもの: references/準備情報.schema.json(read-preparation-info.mjs で読む)、案の JSON、部品ごとの <e2e のフォルダ>/<パス> の頭の 5 行、<e2e のフォルダ>/info/準備情報.json、定義 assets/e2e-layout.json(check-triage-results.mjs の writable で読む)
// 書くもの: <e2e のフォルダ>/info/準備情報.json(欄「プロジェクトが持つ部品」の、部品の件だけ。wrote は何を調べて書いたか、lastCheck は「未確認」か、--rerun-result の準備の検査 4 と 5 から決めた「合格」か「不合格: 準備の検査 <番号> が合格でない」。件がないときは、雛形を「なし」、版を「なし」にして末尾に追加する。未確認のときは、今の wrote が何を調べて書いたかと同じで、今の lastCheck が「未確認」の件は書かない)。標準出力に、部品ごとの「書いた: <パス>(<lastCheck>)」か「書かない(同じ中身): <パス>」の行。部品が 0 件のときは、標準出力に「部品が 0 件なので、準備情報を書かない」の 1 行だけを出す。終了コード 1 と 2 のときは、標準エラーに、誤りの 1 行のあとに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
// 終了コード: 0 は書けたか、部品が 0 件(--rerun-result の JSON も読まずに終える)、1 は部品のどれかが持ち主の行を持たないか、プロジェクトが持つ部品の置き場にない、2 は引数の誤りか、案の JSON か準備情報を読めないか、--rerun-result の JSON が準備の検査 4 と 5 の合否を持たないか、準備情報を書けない(1 と 2 のときは、準備情報のどの件も書かない)
import fs from 'node:fs';
import path from 'node:path';
import { layout, e2ePath } from './e2e-layout.mjs';
import { writable } from './check-triage-results.mjs';
import { numberItems } from './number-preparation-items.mjs';
import { fillEmpty, partProblems } from './read-preparation-info.mjs';

// 持ち主の行は、定義 assets/e2e-layout.json の projectHeader の 2 行目「// プロジェクトが持つ。スキルは上書きしない」とする。
const OWNER_LINE = layout.projectHeader[1];
const KEY = 'プロジェクトが持つ部品';
const UNCHECKED = '未確認';
const args = process.argv.slice(2);
const dir = args[0];
const infoPath = () => e2ePath(dir || process.cwd(), 'info/準備情報.json');
// 誤りの 1 行のあとに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を出して終える。
// 1 は部品の持ち主の行か置き場の誤りとし、file にその部品のパスを渡す。2 は部品の一覧を書けない誤りとし、next を渡さないときは準備情報の確かめを、ユーザーが次にすることにする。
const stop = (code, m, { file, next } = {}) => {
  console.error(m);
  // 誤りの 1 行は、括弧に入れるため、末尾の句点を外す。
  const detail = m.replace(/。$/, '');
  const lines = code === 1
    ? [`${file} が、頭に持ち主の行「${OWNER_LINE}」を持たないか、持ち主がプロジェクトでこのスキルが作るか書き換える置き場にない(${detail})。`, 'その部品の頭に持ち主の行を戻すか、setting-up-e2e-test-harness で部品を作り直してから、もう一度依頼する。']
    : [`プロジェクトが持つ部品の一覧を書けない(${detail})。`, next ?? `\`${infoPath()}\` があり JSON として読めるかを確かめてから、もう一度依頼する。`];
  console.error(`理由: ${lines[0]}\nユーザーが次にすること: ${lines[1]}`);
  process.exit(code);
};
const USAGE = '使い方: node scripts/update-project-parts.mjs "<e2e のフォルダ>" --plan "<案の JSON>" 未確認 か、"<e2e のフォルダ>" --plan "<案の JSON>" --rerun-result \'<実行し直しの結果の JSON の字>\'';
const unchecked = args.length === 4 && args[3] === UNCHECKED;
const rerun = args.length === 5 && args[3] === '--rerun-result';
// 使い方の文から頭の「使い方: 」を外し、次に実行する形として出すため
if (!dir || args[1] !== '--plan' || !args[2] || !(unchecked || rerun)) stop(2, USAGE, { next: `\`${USAGE.replace(/^使い方: /, '')}\` の形で、もう一度実行する。` });
const planPath = args[2];
const planNext = `\`${planPath}\` が、テストのファイルの案(欄「部品」)か直し方の案(欄「改造した部品」)の形の JSON かを確かめてから、もう一度実行する。`;
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch (e) { stop(2, `${planPath} を JSON として読めない(${e.code ?? e.message})。`, { next: planNext }); }
// テストのファイルの案は欄「部品」を、直し方の案は欄「改造した部品」を持つ。どちらの案か決まらないときは、書く部品を決められないので止める。
const has = (k) => plan && typeof plan === 'object' && k in plan;
if (has('部品') === has('改造した部品')) stop(2, `${planPath} が、欄「部品」と欄「改造した部品」のどちらか 1 つだけを持たない。`, { next: planNext });
const field = has('部品') ? '部品' : '改造した部品';
const parts = plan[field];
if (!Array.isArray(parts)) stop(2, `${planPath} の欄「${field}」が配列でない。`, { next: planNext });
// 改造した部品がないときは、準備情報に書くことがないので、ほかの入力を読まずに終える。
if (parts.length === 0) { console.log('部品が 0 件なので、準備情報を書かない'); process.exit(0); }
parts.forEach((p, k) => {
  if (typeof p?.パス !== 'string' || !p.パス.trim() || typeof p?.何を調べて書いたか !== 'string' || !p.何を調べて書いたか.trim()) stop(2, `${planPath} の欄「${field}」の ${k + 1} 件目が、パスと何を調べて書いたかの 2 つの字を持たない。`, { next: planNext });
});

let lastCheck = UNCHECKED;
if (rerun) {
  const rerunNext = 'rerun-fixed-tests.mjs を --prep を付けて実行し直し、標準出力の最後の行の JSON を渡して、もう一度実行する。';
  let r;
  try { r = JSON.parse(args[4]); } catch { stop(2, '実行し直しの結果を JSON として読めない。', { next: rerunNext }); }
  // rerun-fixed-tests.mjs は、--prep のときだけ prep に { passed, failedIds, violations } を出し、準備の検査 4 と 5 の合否を分けて持たない。
  // 違反の行は「<report.json のパス>: …」の形なので、準備の検査 4(setup)の report.json のパスで始まる違反を検査 4 に、ほかの違反を検査 5 に数える。
  const prep = r?.prep;
  if (!prep || typeof prep !== 'object' || typeof prep.passed !== 'boolean' || !Array.isArray(prep.violations)) stop(2, '実行し直しの結果が、準備の検査 4 と 5 の合否(欄「prep」の passed と violations)を持たない。', { next: rerunNext });
  if (!prep.passed) {
    const SETUP_REPORT = path.join(e2ePath('.', 'work/results/**'), 'setup', 'report.json');
    const v = prep.violations.map(String);
    const failed = [];
    if (v.some((x) => x.startsWith(`${SETUP_REPORT}:`))) failed.push('4');
    if (v.some((x) => !x.startsWith(`${SETUP_REPORT}:`))) failed.push('5');
    // 不合格なのに違反の行がないときは、どちらの検査が落ちたかを決められないので止める。
    if (failed.length === 0) stop(2, '実行し直しの結果の準備の検査が不合格なのに、違反の行がない。', { next: rerunNext });
    lastCheck = `不合格: 準備の検査 ${failed.join('、')} が合格でない`;
  } else lastCheck = '合格';
}

// 部品のすべてを確かめてから書き、1 件でも誤りがあれば、準備情報のどの件も書かない。
for (const p of parts) {
  const file = p.パス;
  // 当てる置き場は、check-triage-results.mjs の writable と同じく、いちばん細かい置き場とする(lib/data.ts は lib/<部品>.ts でなく lib/data.ts の置き場。.. を持つパスは当てない)。
  if (!writable(file, true)) stop(1, `${file} は、定義 assets/e2e-layout.json で、持ち主がプロジェクトで、このスキルに作るか書き換えるの扱いがある置き場にない。このスキルが改造してよい部品のパスを渡してください。`, { file });
  const full = path.join(dir, file);
  let head;
  // 持ち主の行は部品の頭の 5 行に置く決まりなので、頭の 5 行だけを見る。
  try { head = fs.readFileSync(full, 'utf8').split('\n').slice(0, 5); } catch { stop(2, `${full} を読めない。部品のパスを確かめてください。`); }
  if (!head.some((l) => l.trim() === OWNER_LINE)) stop(1, `${full} の頭の 5 行に「${OWNER_LINE}」がない。改造するときも、この行を残してください。`, { file });
}
const info = infoPath();
let json;
try { json = JSON.parse(fs.readFileSync(info, 'utf8')); } catch { stop(2, `${info} を JSON として読めない。setting-up-e2e-test-harness で準備情報を作り直してください。`); }
// 前の版が空の字で書いた値を埋める(書くときに、今の形に直る)。
const before = json;
json = fillEmpty(json).data;
// 欄がないか配列でないときは、空の配列にして、件を追加できるようにする。
const list = Array.isArray(json[KEY]) ? json[KEY] : (json[KEY] = []);
const out = [];
let changed = false;
for (const p of parts) {
  const wrote = p.何を調べて書いたか.trim();
  let item = list.find((x) => x.file === p.パス);
  // 未確認を書くときに、前の回で同じ中身を書いた件は、書き直す中身がないので飛ばす。
  if (unchecked && item && item.wrote === wrote && item.lastCheck === UNCHECKED) { out.push(`書かない(同じ中身): ${p.パス}`); continue; }
  if (!item) list.push((item = { file: p.パス, template: 'なし', version: 'なし', wrote: '', lastCheck: '' }));
  item.wrote = wrote;
  item.lastCheck = lastCheck;
  changed = true;
  out.push(`書いた: ${p.パス}(${lastCheck})`);
}
// 人が読めるように、字下げ 2 の JSON に末尾の改行を付けて書く。
// 書けないときは、終了コード 1(持ち主の行の誤り)と分けるため、2 で終える。
// 部品の件が形に合うかを、書く前と、書いたあとに読み直して確かめる。ほかの欄の外れ(前の版の形)では止まらない。
const stopIfBad = (value) => {
  let bad;
  try { bad = partProblems(value); } catch (e) { stop(2, e.message); }
  if (bad.length > 0) stop(2, `部品の件が形に合わない(${bad.join('、')})。`);
};
if (changed) {
  json = numberItems(json, before);
  stopIfBad(json);
  let after;
  try {
    fs.writeFileSync(info, JSON.stringify(json, null, 2) + '\n');
    after = JSON.parse(fs.readFileSync(info, 'utf8'));
  } catch (e) { stop(2, `${info} を書けない(${e.code ?? e.message})。`); }
  stopIfBad(after);
}
for (const l of out) console.log(l);
