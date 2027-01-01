#!/usr/bin/env node
// 目的: このスキルが e2e のフォルダに書くものと、結果の表示を扱う。動作の名前を 1 つ目の引数で受ける
// 引数: <cases か parts か end> <動作ごとの引数>
// 読むもの: 動作ごとに、下の見出しの行に書く
// 書くもの: 動作ごとに、下の見出しの行に書く
// 終了コード: 0 は終わった。1 は読めないか書けないファイルがあるなどの失敗。2 は呼び出しの誤りを含む。4 は cases compare で上書きするファイルがある。5 は cases write で部品が 1 件以上(動作ごとの中身は下の見出しの行)
// export: numberItems、identify、PARTS、fillEmpty、partProblems、EMPTY_BEFORE
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from '../../共通/scripts/e2e-layout.mjs';
import { writable, TRIAGE_COLS } from './e2e-facts.mjs';
import { judgeSync, valueErrors, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { fillEmpty as fillByRules, EMPTY_BEFORE } from '../../共通/scripts/read-preparation-info.mjs';
// node:util の parseEnv がない版でも版の確かめまで進めるように、名前を指して import せず、使うときに引く
import util from 'node:util';
import { maskLines, valuesOf } from '../../共通/scripts/read-masked.mjs';
import { MATCH_KEYS, SORT_KEYS, emptySort, HELD_KEY, heldMap, withHeldRow, NO_ROLE_MAP_REASON } from '../../共通/scripts/test-cases.mjs';
import { spawnSync } from 'node:child_process';
import { numberItems, identify, PARTS } from '../../共通/scripts/number-preparation-items.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// ---- 項目の識別と番号
// 識別は、項目の置き場と、項目を見分ける値(部品は file、行は id)から作るので、同じ項目なら何度作り直しても同じになる。番号は、人が読む通し番号(部品は B001 から、行は J001 から)で、前に振った番号を保ち、ない項目には、いちばん大きい番号の次を振る。

export { numberItems, identify, PARTS };

// ---- 前の版の準備情報の読み方と、部品の件の形
export { EMPTY_BEFORE };

// 空の字の欄をどう扱うかと、「なし」を入れる理由は、決まり 決まり/まとめ.sql/空の字を埋める.sql が決める(共通の read-preparation-info.mjs が流す)。NUL と片方だけのサロゲートは、替えて渡して戻す
export function fillEmpty(data) {
  const { sent, restore } = swapped(data);
  return JSON.parse(JSON.stringify(fillByRules(sent)), (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [restore(k), x])) : restore(v)));
}

// NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、どの字にもない私用領域の字に替えて渡し、戻った字は restore で元に戻す。欄の名前も替える(SQL は、NUL を持つ名前を NUL の前で切る)
function swapped(material) {
  const texts = [];
  JSON.stringify(material, (k, v) => { texts.push(k); if (typeof v === 'string') texts.push(v); return v; });
  const { 替える: send, 戻す } = 字を替える(texts);
  const sent = material === undefined ? undefined : JSON.parse(JSON.stringify(material, (_, v) => (typeof v === 'string' ? send(v) : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [send(k), x])) : v)));
  const restore = (v) => (typeof v === 'string' ? 戻す(v) : v);
  return { sent, restore };
}

// 部品の件を書くスキルが、書く件の外れだけで止まるための確かめ。合否は 共通/scripts/決まり/まとめ.sql/部品の件の形.sql が決める。合わない行の配列を返す。形のファイルを読めないときは、その文で投げる
export function partProblems(data) {
  const { sent, restore } = swapped(data);
  const bad = judgeSync({ rules: fileURLToPath(new URL('../../共通/scripts/決まり/まとめ.sql/部品の件の形.sql', import.meta.url)), inputs: { 準備情報: { 中身: sent } } }).問題;
  if (bad[0]?.終了 === 2) throw new Error(restore(bad[0].理由));
  return bad.map((p) => restore(p.理由));
}

// JSON の読み込みと、欄や値の有無の合否は 決まり/まとめ.sql/読み込みの合否.sql が決める。最初の問題(理由、直し方、終了)を返し、ないときは undefined
function judgeRead(material) {
  const { sent, restore } = swapped(material);
  const [p] = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/読み込みの合否.sql', import.meta.url)), inputs: { 件: { 中身: sent } } }).問題;
  return p && { 理由: restore(p.理由), 直し方: p.直し方 === null ? undefined : restore(p.直し方), 終了: p.終了 };
}

// 欄が配列かを SQL が決めるための、値の型の名前
const typeName = (v) => (Array.isArray(v) ? 'array' : typeof v);

// ---- 動作 parts
// 目的: 案の JSON(テストのファイルの案の欄「部品」か、直し方の案の欄「改造した部品」)の部品のすべてが、このスキルが改造してよいプロジェクトが持つ部品の置き場(定義 ../共通/assets/e2e-layout.json)にあり、頭に持ち主の行を残しているかを確かめ、info/準備情報.json の欄「プロジェクトが持つ部品」の、その件の wrote と lastCheck をまとめて書き換える(step 3-11、3-13、5-12、5-14)
// 引数: "<e2e のフォルダ>" --plan "<案の JSON>" 未確認(step 3-11、5-12)か、"<e2e のフォルダ>" --plan "<案の JSON>" --rerun-result '<e2eを動かす.mjs rerun-fixed-tests の標準出力の最後の行の JSON の字>'(step 3-13、5-14)
// 読むもの: ../共通/references/準備情報.schema.json、案の JSON、部品ごとの <e2e のフォルダ>/<パス> の頭の 5 行、<e2e のフォルダ>/info/準備情報.json、定義 ../共通/assets/e2e-layout.json(e2e-facts.mjs の writable で読む)
// 書くもの: <e2e のフォルダ>/info/準備情報.json(欄「プロジェクトが持つ部品」の、部品の件だけ。wrote は何を調べて書いたか、lastCheck は「未確認」か、--rerun-result の準備の検査 4 と 5 から決めた「合格」か「不合格: 準備の検査 <番号> が合格でない」。件がないときは、雛形を「なし」、版を「なし」にして末尾に追加する。未確認のときは、今の wrote が何を調べて書いたかと同じで、今の lastCheck が「未確認」の件は書かない)。標準出力に、部品ごとの「書いた: <パス>(<lastCheck>)」か「書かない(同じ中身): <パス>」の行。部品が 0 件のときは、標準出力に「部品が 0 件なので、準備情報を書かない」の 1 行だけを出す。終了コード 1 と 2 のときは、標準エラーに、誤りの 1 行のあとに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
// export: numberItems、identify、PARTS、fillEmpty、partProblems、EMPTY_BEFORE
// 終了コード: 0 は書けたか、部品が 0 件(--rerun-result の JSON も読まずに終える)、1 は部品のどれかが持ち主の行を持たないか、プロジェクトが持つ部品の置き場にない、2 は引数の誤りか、案の JSON か準備情報を読めないか、--rerun-result の JSON が準備の検査 4 と 5 の合否を持たないか、準備情報を書けない(1 と 2 のときは、準備情報のどの件も書かない)
// ---- 部品の件を書く
function parts(argv) {
// 持ち主の行は、定義 ../共通/assets/e2e-layout.json の projectHeader の 2 行目「// プロジェクトが持つ。スキルは上書きしない」とする。
const OWNER_LINE = layout.projectHeader[1];
const KEY = 'プロジェクトが持つ部品';
const UNCHECKED = '未確認';
const args = argv;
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
  console.error(止まる文(lines[0], lines[1]));
  process.exit(code);
};
const USAGE = '使い方: node scripts/e2e-write.mjs parts "<e2e のフォルダ>" --plan "<案の JSON>" 未確認 か、"<e2e のフォルダ>" --plan "<案の JSON>" --rerun-result \'<実行し直しの結果の JSON の字>\'';
const unchecked = args.length === 4 && args[3] === UNCHECKED;
const rerun = args.length === 5 && args[3] === '--rerun-result';
// 使い方の文から頭の「使い方: 」を外し、次に実行する形として出すため
if (!dir || args[1] !== '--plan' || !args[2] || !(unchecked || rerun)) stop(2, USAGE, { next: `\`${USAGE.replace(/^使い方: /, '')}\` の形で、もう一度実行する。` });
const planPath = args[2];
const planNext = `\`${planPath}\` が、テストのファイルの案(欄「部品」)か直し方の案(欄「改造した部品」)の形の JSON かを確かめてから、もう一度実行する。`;
const stopRead = (material) => { const p = judgeRead(material); if (p) stop(p.終了, p.理由, { next: p.直し方 }); };
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch (e) { stopRead({ 種: '案', 道: planPath, 誤り: String(e.code ?? e.message), 次: planNext }); }
// 合否は 決まり/まとめ.sql/部品の案.sql が決める。NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、どの字にもない私用領域の字に替えて渡し、戻った字で元に戻す
const judge = (name, material) => {
  const { sent, restore } = swapped(material);
  const got = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/部品の案.sql', import.meta.url)), inputs: { [name]: { 中身: sent } } });
  const [p] = got.問題;
  if (p) stop(p.終了, restore(p.理由), { file: restore(p.場所), next: p.直し方 === null ? undefined : restore(p.直し方) });
  return got.出す物;
};
const field = judge('案', { 道: planPath, 次: planNext, 案: plan }).欄;
const parts = plan[field];
// 改造した部品がないときは、準備情報に書くことがないので、ほかの入力を読まずに終える。
if (parts.length === 0) { console.log('部品が 0 件なので、準備情報を書かない'); process.exit(0); }

let lastCheck = UNCHECKED;
if (rerun) {
  const rerunNext = 'e2eを動かす.mjs rerun-fixed-tests を --prep を付けて実行し直し、標準出力の最後の行の JSON を渡して、もう一度実行する。';
  let r;
  try { r = JSON.parse(args[4]); } catch { stopRead({ 種: '実行し直し', 次: rerunNext }); }
  // 合否と lastCheck は 決まり/まとめ.sql/実行し直しの合否.sql が決める。e2eを動かす.mjs rerun-fixed-tests は、--prep のときだけ prep に { passed, failedIds, violations } を出す
  const got = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/実行し直しの合否.sql', import.meta.url)), inputs: { 結果: { 中身: r }, 違反: { 中身: Array.isArray(r?.prep?.violations) ? r.prep.violations.map(String) : [] }, 検査4の頭: { 値: `${path.join(e2ePath('.', 'work/results/**'), 'setup', 'report.json')}:` }, 次: { 値: rerunNext } } });
  if (got.問題[0]) stop(2, got.問題[0].理由, { next: got.問題[0].直し方 });
  lastCheck = got.出す物.lastCheck;
}

// 部品のすべてを確かめてから書き、1 件でも誤りがあれば、準備情報のどの件も書かない。
// 置き場に当たらない部品のファイルは開かない。持ち主の行は部品の頭の 5 行に置く決まりなので、頭の 5 行だけを渡す。
judge('部品', { 持ち主の行: OWNER_LINE, 行: parts.map((p) => {
  const file = p.パス;
  const full = path.join(dir, file);
  const 書 = writable(file, true);
  let head = null;
  if (書) try { head = fs.readFileSync(full, 'utf8').split('\n').slice(0, 5); } catch { head = null; }
  return { パス: file, 道: full, 書, 頭: head };
}) });
const info = infoPath();
let json;
try { json = JSON.parse(fs.readFileSync(info, 'utf8')); } catch { stopRead({ 種: '準備情報', 道: info }); }
// 前の版が空の字で書いた値を埋める(書くときに、今の形に直る)。
const before = json;
json = fillEmpty(json).data;
// 欄がないか配列でないときは、空の配列にして、件を追加できるようにする。引き継ぐかは 決まり/まとめ.sql/読み込みの合否.sql が決める
const current = json[KEY];
const { 引き継ぐ } = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/読み込みの合否.sql', import.meta.url)), inputs: { 件: { 中身: { 種: '部品の欄', 型: current === undefined ? 'なし' : current === null ? 'null' : typeName(current) } } } }).出す物;
const list = 引き継ぐ ? current : (json[KEY] = []);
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
  judge('形', { 外れ: bad });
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
}

// ---- 動作 cases
// 目的: テストのファイルの案か直し方の案の JSON から、書くファイルとその中身(テストのファイル、lib/ の部品、テストデータの計画、行を追加した突き合わせと仕分け)を作り、テスト準備のファイルの今の中身と書く中身を伏せた形で比べるか、突き合わせに提案を書くか、違うファイルだけを書く(step 3-2、3-4、3-10、5-9、5-11)
// 引数: <compare か proposals か write> <工程> "<案の JSON のパス>"(<e2e のフォルダ> をカレントのフォルダにして実行する。案の JSON は、欄「テストのファイル」を持つときはテストのファイルの案(リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章)、欄「直すファイル」を持つときは直し方の案(リファレンス references/仕分けの JSON の形.md の「直し方の案の JSON の形」の章))
// 読むもの: 案の JSON、合否の決まり 決まり/まとめ.sql/書く案の形.sql、書く候補のパスの今のファイル、cases/<工程>/突き合わせ.json と cases/<工程>/仕分け.json(行を追加するとき)、secrets/users.env と secrets/generated.env(伏せる値を集めるだけで、値は出さない)、このスクリプトの 1 つ上の ../共通/assets/e2e-layout.json
// 書くもの: compare はなし(今の中身と書く中身が違う既にあるテスト準備のファイルごとに「上書き: <パス>」の行を標準出力に出す)。proposals は cases/<工程>/突き合わせ.json(今の中身と違うときだけ)。write は書く候補のうち、ないファイルと今の中身と違うファイル(案のときは突き合わせを除く)。proposals と write は、ファイルごとに「書いた: <パス>」か「同じなので書かない: <パス>」の行を標準出力に出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 は終わった(compare は上書きするテスト準備のファイルが 0 件、write は部品の件数が 0 件)。1 は読めないか書けないファイルがある。2 は呼び出しの誤りか、案の JSON を読めないか、書く候補のパスがこのスキルの書く置き場にないか、突き合わせ.json に欄「テストケースの修正の提案」がない。4 は compare で上書きするテスト準備のファイルが 1 件以上ある。5 は write で部品(案は欄「部品」、直し方は欄「改造した部品」)が 1 件以上ある
const caseWriter = (() => {
const PROPOSAL = 'テストケースの修正の提案';
// read-masked.mjs のコードのファイルの見分け方の写し。同じファイルを同じ決まりで伏せて比べるため。
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|java|kt|php|cs|rs|vue|svelte|swift|scala)$/i;

class Stop extends Error { constructor(code, reason, next) { super(reason); this.code = code; this.next = next; } }
const stop = (code, reason, next) => { throw new Stop(code, reason, next); };
const stopRead = (material) => { const p = judgeRead(material); if (p) stop(p.終了, p.理由, p.直し方); };
const text = (v) => typeof v === 'string' && v.trim() !== '';
// secrets の 2 つのファイル(ないファイルは飛ばす)の E2E_USER_<名前>_ID と _PASSWORD の 4 字以上の値を、長い順に集める(read-masked.mjs の --secrets と同じ読み方)。値は出さない。
function secretValues() {
  const known = [];
  for (const name of ['users.env', 'generated.env']) {
    const p = e2ePath('.', `secrets/${name}`);
    if (!fs.existsSync(p)) continue;
    let t;
    try { t = fs.readFileSync(p, 'utf8'); } catch { stop(1, `${p} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
    // 追加した利用者の ID は、利用者の名前(<名前> を英小文字にし _ を - にした字)と同じ字になるので、名前と同じ ID は伏せない。
    const sameAsName = (k, v) => /_ID$/.test(k) && v === k.slice(9, -3).toLowerCase().replaceAll('_', '-');
    known.push(...Object.entries(util.parseEnv(t)).filter(([k, v]) => /^E2E_USER_[A-Za-z0-9_]+_(ID|PASSWORD)$/.test(k) && v.length >= 4 && !sameAsName(k, v)).map(([, v]) => v));
  }
  // 長い値から先に伏せ、短い値が長い値の一部だけを伏せないようにするため
  return [...new Set(known)].sort((a, b) => b.length - a.length);
}

// 今の中身と書く中身を、同じ決まりで伏せた形どうしで比べる。2 周目で伏せる値は、両方の全文から集めて両方に使う(片方だけで見つかった値で、伏せた形がずれないため)。
function sameMasked(file, cur, next, known) {
  const code = CODE.test(file);
  // 両方から集めた値も長い順に並べ、短い値が先に長い値の一部を伏せないようにするため
  const seen = [...new Set([...valuesOf(cur, { code, known }), ...valuesOf(next, { code, known })])].sort((a, b) => b.length - a.length);
  const m = (t) => maskLines(t, { code, known, seen }).lines.join('\n');
  return m(cur) === m(next);
}

// ファイルの今の全文を返す。ないときは null。あるのに読めないときは 1 で止める。
function readNow(file) {
  if (!fs.existsSync(file)) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch { return stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
}

// JSON の今の全文を、オブジェクトにして返す。読めないときは 1 で止める。
function parseNow(file, raw) {
  try { return JSON.parse(raw); } catch { return stopRead({ 種: '今の読み', 道: file }); }
}
const dump = (obj) => `${JSON.stringify(obj, null, 2)}\n`;

// 突き合わせ.json の欄「テストケースの修正の提案」の末尾に、提案ごとの行(承認は「未承認」)を追加した全文を返す。追加する行が 0 のときは null。
// 同じ ID と元の文の行が既にあるかは、伏せた形の文で見る(今の全文は伏せていない字を持ち、提案は伏せて読んだ字で書くため)。
function matchWithProposals(file, proposals, known) {
  const raw = readNow(file);
  if (raw === null) stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
  const obj = parseNow(file, raw);
  stopRead({ 種: '突き合わせの欄', 道: file, 欄: MATCH_KEYS.proposals, 型: typeName(obj?.[MATCH_KEYS.proposals]) });
  const mask = (s) => maskLines(String(s ?? '').trim(), { known }).lines.join(' ');
  const have = new Set(obj[MATCH_KEYS.proposals].map((p) => `${String(p.ID ?? '').trim()}\u0000${mask(p.元の文)}`));
  let added = 0;
  for (const p of proposals) {
    const key = `${String(p.ID).trim()}\u0000${mask(p.元の文)}`;
    if (have.has(key)) continue;
    have.add(key);
    obj[MATCH_KEYS.proposals].push({ ID: p.ID, 元の文: p.元の文, 直す案: p.直す案, 根拠: p.根拠, 承認: '未承認' });
    added++;
  }
  return added === 0 ? null : dump(obj);
}

// テストデータの計画.json の欄「保留にした行」に、案の欄「保留にした行」(ID と理由の組)の行を足した全文を返す。変わらないときは null。
// 計画の今の欄にある ID は、理由を置き換えない(準備のスキルが書いた行を残す)。今の欄の、理由が「${NO_ROLE_MAP_REASON}」で始まる行(前の実行が書いた行)のうち、案にない ID は、
// 利用者の呼び名.json か secrets/ を直して当たる利用者ができた行なので、欄から外す。
function planWithHeld(file, held) {
  const raw = readNow(file);
  if (raw === null) return null;
  let obj = parseNow(file, raw);
  const now = heldMap(obj);
  const want = new Map(held.map((h) => [String(h.ID).trim(), String(h.理由).trim()]));
  const dropped = [...now].filter(([id, why]) => why.startsWith(NO_ROLE_MAP_REASON) && !want.has(id)).map(([id]) => id);
  if (dropped.length > 0) obj = { ...obj, [HELD_KEY]: (obj[HELD_KEY] ?? []).filter((r) => !dropped.includes(String(r?.ID).trim())) };
  let added = 0;
  for (const [id, why] of want) if (!now.has(id)) { obj = withHeldRow(obj, id, why); added++; }
  return added === 0 && dropped.length === 0 ? null : dump(obj);
}

// 仕分けの雛形の 0 行の JSON(欄「工程」と、行の空の配列)。
const emptyTriage = (file, stage) => checkedTriage(file, emptySort(stage));

// 仕分け.json の今の全文(ないときは 0 行)の欄「行」の末尾に、仕分けの行ごとの 11 欄の行を追加した全文を返す。
function triageWithRows(file, stage, rows) {
  const raw = readNow(file);
  const obj = raw === null ? emptySort(stage) : parseNow(file, raw);
  stopRead({ 種: '仕分けの欄', 道: file, 欄: SORT_KEYS.rows, 型: typeName(obj?.[SORT_KEYS.rows]) });
  for (const r of rows) obj[SORT_KEYS.rows].push(Object.fromEntries(TRIAGE_COLS.map((c) => [c, String(r[c])])));
  return checkedTriage(file, obj);
}

// 仕分け.json に書く全文。形のファイルに合わないときは、どのファイルも書かずに止まる
function checkedTriage(file, obj) {
  const lines = valueErrors(スキル.part(fileURLToPath(new URL('../references/仕分け.schema.json', import.meta.url))), obj);
  if (lines.length > 0) stop(1, `${file} に書く中身が、形のファイル 仕分け.schema.json に合わない(${lines.join(' / ')})`, '外れた欄を直してから、もう一度実行する');
  return dump(obj);
}

function writeCases(argv) {
  const [mode, stage, json] = argv;
  // 引数と案の形と書く候補のパスの合否は 決まり/まとめ.sql/書く案の形.sql が決め、先頭の問題で止まる(どのファイルも読まず書かないうちに確かめる)
  const judge = (inputs) => { const [p] = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/書く案の形.sql', import.meta.url)), inputs: { 引数: { 中身: argv }, ...inputs } }).問題; if (p) stop(p.終了, p.理由, p.直し方); };
  judge({});
  let plan;
  try { plan = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) { stopRead({ 種: '書く案', 道: json, 誤り: String(e.code ?? e.message) }); }
  const isPlan = plan && Object.hasOwn(plan, 'テストのファイル');
  const isFix = plan && Object.hasOwn(plan, '直すファイル');
  const list = (k) => (Array.isArray(plan?.[k]) ? plan[k] : []);
  const files = isPlan ? [...list('テストのファイル'), ...list('部品')] : list('直すファイル');
  const proposals = isPlan ? list('実行しない行の提案') : list('追加する提案');
  const rows = isFix ? list('仕分けの行') : [];
  // 案の欄「保留にした行」(あってもなくてもよい)。ID と理由の空でない文字列の組。
  const held = isPlan && Object.hasOwn(plan, HELD_KEY) ? list(HELD_KEY) : [];
  judge({ 案: { 中身: plan }, 候補: { 中身: files.map((f) => ({ 名: String(f?.パス ?? 'パスなし'), 書: text(f?.パス) && writable(f.パス, false, { 工程: stage }) })) } });
  const partCount = isPlan ? list('部品').length : list('改造した部品').length;
  const MATCH = e2ePath('.', 'cases/<工程>/突き合わせ.json', { 工程: stage });
  const TRIAGE = e2ePath('.', 'cases/<工程>/仕分け.json', { 工程: stage });
  const DATA_PLAN = e2ePath('.', 'cases/<工程>/テストデータの計画.json', { 工程: stage });
  const LIB = e2ePath('.', 'lib/');
  const known = secretValues();
  // 書く候補(パスと全文)。突き合わせと仕分けは、今の全文に行を追加して作る。
  // proposals は突き合わせだけを書くので、ほかの書く候補を読まない。
  const cands = mode === 'proposals' ? [] : files.map((f) => ({ path: f.パス, body: f.全文 }));
  if (proposals.length > 0 && (mode !== 'write' || isFix)) {
    const body = matchWithProposals(MATCH, proposals, known);
    if (body !== null) cands.push({ path: MATCH, body });
  }
  // 保留にした行は、突き合わせと同じ step(proposals)で、テストデータの計画.json に書く。write は書き直さない。
  if (isPlan && mode !== 'write' && plan.戻ったとき === false) {
    const body = planWithHeld(DATA_PLAN, held);
    if (body !== null) cands.push({ path: DATA_PLAN, body });
  }
  if (mode === 'write' && isPlan && plan.戻ったとき === false) cands.push({ path: TRIAGE, body: emptyTriage(TRIAGE, stage) });
  if (mode === 'write' && isFix) cands.push({ path: TRIAGE, body: triageWithRows(TRIAGE, stage, rows) });
  // 書く候補ごとに、今の全文があるかと、伏せた形で同じかを決める。
  const judged = cands.map((c) => {
    const now = readNow(c.path);
    return { ...c, exists: now !== null, same: now !== null && sameMasked(c.path, now, c.body, known) };
  });
  // どれが上書きに当たるかと終了コードは 決まり/まとめ.sql/上書きの判定.sql が決める
  if (mode === 'compare') {
    const got = judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/上書きの判定.sql', import.meta.url)), inputs: { 候補: { 中身: judged.map(({ path: p, exists, same }) => ({ path: p, exists, same })) }, 置き場: { 中身: { lib: LIB, match: MATCH, plan: DATA_PLAN } } } }).出す物;
    for (const p of got.上書き) console.log(`上書き: ${p}`);
    return got.終了;
  }
  for (const c of judged) {
    if (c.same) { console.log(`同じなので書かない: ${c.path}`); continue; }
    try {
      fs.mkdirSync(path.dirname(c.path), { recursive: true });
      fs.writeFileSync(c.path, c.body);
    } catch { stop(1, `${c.path} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。'); }
    console.log(`書いた: ${c.path}`);
  }
  if (mode === 'proposals') return 0;
  return partCount > 0 ? 5 : 0;
}

function cases(argv) {
  try { process.exit(writeCases(argv)); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(止まる文(e.message, e.next));
    process.exit(e.code);
  }
}
return cases;
})();

// ---- 動作 end と count
// 目的: 成果物の表示を作って標準出力に出す。end は step 7-5 の終わりの条件の結果を出す。表示の行の決まりは assets/手順の進め方/結果の表示.md
// 引数: end "<一時フォルダのパス>" [--set <値の名前>=<値>]...(--set は、手順の進め方の値に追加する値。値が [ か { で始まるときは JSON として読む。値のファイルは書き換えない)
// 読むもの: end のときは、<一時フォルダのパス>/手順の進め方の値.json(e2e のフォルダ、工程、準備の検査の結果、終わりの条件のコマンドの結果、結果入りのテストケースの JSON のパス、結果入りのテスト仕様書のパス、書いたファイルとフォルダ)、<e2e のフォルダ>/cases/<工程>/突き合わせ.json の欄「テストケースの修正の提案」の欄「根拠」と「承認」と「ID」、<e2e のフォルダ>/cases/<工程>/テストデータの計画.json の欄「保留にした行」(あるときだけ)、決まり/まとめ.sql/結果の件数.sql の出力(子のプロセスで実行する)
// 書くもの: なし(標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は表示を出した。1 は結果のファイルの値を数えられないか、突き合わせを読めない。2 は呼び出しの誤りか、値のファイルを読めないか、要る値がない
function show(mode, argv) {
const SKILL = 'automating-e2e-test-execution';
const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
const list = (x) => (Array.isArray(x) ? x : x === undefined || x === null || x === '' ? [] : [x]);
const rest = argv;
const stopRead = (material) => { const p = judgeRead(material); if (p) stop(p.終了, p.理由, p.直し方); };


if (mode !== 'end' || !rest[0]) stop(2, '表示のスクリプトの呼び出しが誤っている(1 つ目の引数が end でないか、end の一時フォルダのパスがない)。', 'node "<SKILL.md があるフォルダ>/scripts/e2e-write.mjs" end "<一時フォルダのパス>" の形で、もう一度実行する。');
const [tmp, ...sets] = rest;
let v;
try { v = JSON.parse(fs.readFileSync(path.join(tmp, '手順の進め方の値.json'), 'utf8')); } catch { stopRead({ 種: '値の読み', 一時: tmp }); }
for (let i = 0; i < sets.length; i++) {
  if (sets[i] !== '--set' || !sets[i + 1] || !sets[i + 1].includes('=')) stop(2, `引数 ${sets[i]} を読めない。`, '--set <値の名前>=<値> の形で渡して、もう一度実行する。');
  const kv = sets[++i];
  const k = kv.slice(0, kv.indexOf('='));
  const s = kv.slice(kv.indexOf('=') + 1);
  // 値が [ か { で始まるときは、JSON として読むため
  if (/^[[{]/.test(s)) { try { v[k] = JSON.parse(s); } catch { stopRead({ 種: 'set', 名: k }); } } else v[k] = s;
}
const need = ['e2e のフォルダ', '工程', '準備の検査の結果', '終わりの条件のコマンドの結果', '結果の JSON のパス', 'テスト仕様書のパス'];
// SQL には、ない(null)か、字か、そのほか(0)かだけを渡す
stopRead({ 種: '要る値', 名: need, 値: need.map((k) => { const x = v[k]; return x === undefined || x === null ? null : typeof x === 'string' ? x : 0; }) });
const e2e = v['e2e のフォルダ'];
const stage = v['工程'];
const out = ['**終わりの条件の結果**'];
const written = list(v['書いたファイルとフォルダ']).map(String);
// 結果入りのテストケースの JSON と結果入りのテスト仕様書は、手順の進め方のスクリプトが書いたので、実行者が渡した一覧になくても追加する(パスは e2e のフォルダからのパスなので、e2e のフォルダをつなぐ)。
for (const p of [v['結果の JSON のパス'], v['テスト仕様書のパス']].map((x) => path.join(e2e, String(x)))) if (!written.includes(p)) written.push(p);
out.push(`- 書いたファイルとフォルダ: ${written.length ? written.join('、') : 'なし'}`);
// 準備の検査と終わりの条件の行は、スクリプトが出した「<頭の語> <名前>: 終了コード <値>」の行だけを、出した順に写す。
for (const l of list(v['準備の検査の結果']).map(String).filter((x) => /^準備の検査 .+: 終了コード \d+$/.test(x))) out.push(`- ${l}`);
for (const l of list(v['終わりの条件のコマンドの結果']).map(String).filter((x) => /^終わりの条件 .+: 終了コード \d+$/.test(x))) out.push(`- ${l}`);

// 結果の値ごとの件数は、決まり/まとめ.sql/結果の件数.sql が数えた行「- 結果の件数: …」をそのまま写す。
const count = spawnSync(process.execPath, [fileURLToPath(new URL('../../共通/scripts/shared/書き出す.mjs', import.meta.url)), fileURLToPath(new URL('./決まり/まとめ.sql/結果の件数.sql', import.meta.url)), `元:=${v['結果の JSON のパス']}`], { encoding: 'utf8', cwd: e2e });
const countLine = (count.stdout ?? '').split('\n').find((l) => l.startsWith('- 結果の件数: '));
const why = (count.stderr ?? '').split('\n').filter(Boolean);
const uncounted = judgeRead({ 種: '件数', 状態: count.status, 行: countLine ?? null, 誤り行: why });
if (uncounted) {
  console.error(why.join('\n'));
  stop(uncounted.終了, uncounted.理由, uncounted.直し方);
}
out.push(countLine);

// 欄「テストケースの修正の提案」は、突き合わせ.json の欄。数と ID と判定者の答えだけを出し、元の文と直す案の字は出さない。
const matchPath = path.join(e2e, 'cases', stage, '突き合わせ.json');
let rows = [];
let found;
// 読めないときは、型を undefined として、欄がないときと同じ合否にする
try { found = JSON.parse(fs.readFileSync(matchPath, 'utf8'))?.テストケースの修正の提案; } catch { found = undefined; }
stopRead({ 種: '提案の欄', 道: matchPath, 型: typeName(found) });
rows = found;
out.push(`- テストケースの修正の提案: ${matchPath}(承認が「未承認」の行 ${rows.filter((r) => r.承認 === '未承認').length} 件)`);
for (const r of rows.filter((x) => String(x.根拠 ?? '').startsWith('判定が割れたまま') && x.承認 !== 'する')) {
  // 判定者ごとの答えは、根拠の頭の「判定が割れたまま(判定者 1: はい、…)」の括弧の中。
  const m = String(r.根拠).match(/^判定が割れたまま[((]([^))]*)[))]/);
  out.push(`- 判定が割れたまま: ${r.ID}(${m ? m[1] : 'なし'})。判定者を追加しても多数が決まらないので、保留(テストケースの修正の提案がある)にした`);
}
// 保留にした行(テストデータの計画.json の欄「保留にした行」)は、ID と理由を出す。欄がないか、ファイルを読めないときは、出さない。
let plan;
let planError = null;
let planExists = true;
try { plan = JSON.parse(fs.readFileSync(path.join(e2e, 'cases', stage, 'テストデータの計画.json'), 'utf8')); } catch (e) { planError = e.message; planExists = e.code !== 'ENOENT'; }
if (judgeSync({ rules: fileURLToPath(new URL('./決まり/まとめ.sql/読み込みの合否.sql', import.meta.url)), inputs: { 件: { 中身: swapped({ 種: '保留の計画', 有: planExists, 誤り: planError }).sent } } }).出す物.保留を出す) {
  try {
    for (const [id, why] of heldMap(plan)) out.push(`- 保留にした行: ${id}(理由: ${why})。実行せず、結果を保留にした`);
  } catch { /* 保留の行を作れないときは出さない */ }
}
console.log(out.join('\n'));
process.exit(0);
}

const ACTIONS = { cases: caseWriter, parts, end: (a) => show('end', a) };
if (直接か(import.meta.url)) {
  const [action, ...args] = process.argv.slice(2);
  if (Object.hasOwn(ACTIONS, action ?? '')) await ACTIONS[action](args);
  else {
    console.error(止まる文('動作の名前がないか違う。', 'node scripts/e2e-write.mjs <cases か parts か end> <動作ごとの引数> の形で、もう一度実行する。'));
    process.exit(2);
  }
}
