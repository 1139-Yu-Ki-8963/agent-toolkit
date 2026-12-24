#!/usr/bin/env node
// 目的: 元のテストケースの JSON の行ごとに、その行の始まりの画面の URL(欄「開始する画面」の URL か、名前が「なし(外部: …)」の行の手順の「」の中か準備の「<名前>URL: <URL>。」の URL)を並べ、URL のない行は、その理由を出す(step 3-16)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: info/準備情報.json の 画面.facts の行「公開パスの頭」(ないときと読めないときは頭なし)、cases/<工程>/テストケースの場所.json の欄「テストケースの JSON」が指す元の JSON(欄「ID」「前提条件」「手順」「準備」だけ。読むだけで書き換えない)
// 書くもの: なし(標準出力に、行ごとの「<ID> の手順 <番号> の中で開いてよい URL: <URL>(「<画面の名前>」)」の行も出す(工程が総合で、手順の文が「」で名指しした画面の URL が、準備情報.json の 画面.caseScreens の name と url にあるときだけ。app.open に渡してよい URL は、その手順の注記の下だけ)。標準出力に、元の md の行の順に「<ID>: <URL>」(公開パスの頭が「なし」でないときは、/ で始まり頭で始まらない URL に頭を付けた URL。app.open に渡す URL は、この出力のままにする)(URL が 2 つ以上のときは読点で並べる)か「<ID>: なし(<理由>)」の行を出す。理由は「API だけの行」か「テストケースが画面の URL を決めていない(<仮-番号>、括弧のない画面、外部の URL がない、括弧の中が URL でない のどれか)」。行は read-masked.mjs の決まりで伏せ、ID と URL と理由のほかの字は出さない)
// 終了コード: 0 は並べられた、2 は呼び出しの誤りか、場所のファイルか元の JSON を読めないか、元の JSON がスキーマの形を満たさない。2 のときは、標準エラーに、誤りの 1 行のあとに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
import fs from 'node:fs';
import { maskText } from './read-masked.mjs';
import { e2ePath } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, caseTable, startOf, undecidedWhy, placeFile, rowsOf, screenUrlMap, middleUrlsOf, middleUrlLine } from './test-cases.mjs';

const [stage, ...extra] = process.argv.slice(2);
// 中止の表示の <工程> は、引数の工程が工程の名前の形のときだけ、その値で埋める。
const stageName = stage && extra.length === 0 && /^[^/\\.][^/\\]*$/.test(stage) ? stage : '<工程>';
const stop = (m, fix) => {
  console.error(`${maskText(m)}。直し方: ${fix}`);
  // 中止の表示に写す理由と、ユーザーが次にすることの 2 行を出す。
  console.error(`理由: 始まりの URL を並べるスクリプトの呼び出しが誤っているか、場所のファイルか元の JSON を読めない(${maskText(m)})。\nユーザーが次にすること: 場所のファイル \`cases/${stageName}/テストケースの場所.json\` と、その欄が指す元の JSON があるかを確かめてから、もう一度依頼する。`);
  process.exit(2);
};
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/list-start-urls.mjs" <工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する');
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。末尾の / を外すのは、ファイルの名前を / でつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const read = (p, fix) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`${p} を読めない`, fix); } };
// 元のテストケースの JSON のパスは、setting-up-e2e-test-data が書いた場所のファイルの欄「テストケースの JSON」とする。
let MD;
try { MD = caseJsonPath('.', stage); } catch (e) { stop(e.message, 'setting-up-e2e-test-data で、このテストケースの JSON のテスト準備をしてから、もう一度実行する'); }
const loaded = loadCaseFile(MD);
if (loaded.errors.length > 0) stop(`${MD} がスキーマの形を満たさない(${loaded.errors[0]})`, 'designing-black-box-test-cases でテストケースの JSON を作り直す');
// 準備情報.json の 画面.facts の行「公開パスの頭」の値。ファイルがないときと読めないときと、行がないときと、値が「なし」のときは、頭なし。
// app.open('/x') は、アプリの URL のパスを捨てて、サーバーの頭から開くので、頭を付けた URL を出す。
// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head : 'なし' };
}
// 準備情報.json を読めないときは、頭なしで、画面ごとの URL の一覧も空とする。
const INFO = (() => { try { return JSON.parse(fs.readFileSync(e2ePath('.', 'info/準備情報.json'), 'utf8')); } catch { return null; } })();
const HEAD = INFO ? loginUrlsFrom(INFO).head : 'なし';
// 総合の手順の途中で開いてよい URL の材料。準備情報.json の 画面.caseScreens の name と url。
const SCREENS = screenUrlMap(INFO);
const stepsOf = new Map(rowsOf(loaded.obj).map((r) => [r.id, r.手順]));

const t = caseTable(loaded.obj);
const col = (n) => (t ? t.cols.indexOf(n) : -1);
const at = (r, n) => (col(n) < 0 ? '' : r[col(n)] ?? '');
for (const r of t.rows) {
  const id = at(r, 'ID').trim();
  const s = startOf(at(r, '前提条件'), at(r, '手順'), at(r, '準備'), HEAD);
  const line = s.kind === 'api' ? `${id}: なし(API だけの行)`
    : s.kind === 'undecided' ? `${id}: なし(テストケースが画面の URL を決めていない(${undecidedWhy(at(r, '前提条件'))}))`
      : `${id}: ${s.urls.join('、')}`;
  console.log(maskText(line));
  // 工程が総合で、手順の文が「」で名指しした画面の URL が一覧にあるときだけ、手順ごとの行を出す。
  for (const m of middleUrlsOf(stage, stepsOf.get(id) ?? [], SCREENS, HEAD)) console.log(maskText(middleUrlLine(id, m)));
}
