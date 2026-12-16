#!/usr/bin/env node
// 目的: 元のテストケースの md の行ごとに、その行の始まりの画面の URL(前提条件の「画面:」の括弧の中の URL か、「なし(外部: …)」の行の手順の「」の中か準備の「<名前>URL: <URL>。」の URL)を並べ、URL のない行は、その理由を出す(step 3-16)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: info/準備情報.json の 画面.facts の行「公開パスの頭」(ないときと読めないときは頭なし)、cases/<工程>/テストケースの場所.txt の 1 行目が指す元の md(最初の表の列「ID」「前提条件」「手順」「準備」だけ。読むだけで書き換えない)
// 書くもの: なし(標準出力に、元の md の行の順に「<ID>: <URL>」(公開パスの頭が「なし」でないときは、/ で始まり頭で始まらない URL に頭を付けた URL。app.open に渡す URL は、この出力のままにする)(URL が 2 つ以上のときは読点で並べる)か「<ID>: なし(<理由>)」の行を出す。理由は「API だけの行」か「テストケースが画面の URL を決めていない(<仮-番号>、括弧のない画面、外部の URL がない、括弧の中が URL でない のどれか)」。行は read-masked.mjs の決まりで伏せ、ID と URL と理由のほかの字は出さない)
// 終了コード: 0 は並べられた、2 は呼び出しの誤りか、場所のファイルか元の md を読めないか、最初の表に列「ID」か「前提条件」がない。2 のときは、標準エラーに、誤りの 1 行のあとに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す
import fs from 'node:fs';
import { maskText } from './read-masked.mjs';
import { e2ePath, withPublicPrefix } from './e2e-layout.mjs';

const [stage, ...extra] = process.argv.slice(2);
// 中止の表示の <工程> は、引数の工程が工程の名前の形のときだけ、その値で埋める。
const stageName = stage && extra.length === 0 && /^[^/\\.][^/\\]*$/.test(stage) ? stage : '<工程>';
const stop = (m, fix) => {
  console.error(`${maskText(m)}。直し方: ${fix}`);
  // 中止の表示に写す理由と、ユーザーが次にすることの 2 行を出す。
  console.error(`理由: 始まりの URL を並べるスクリプトの呼び出しが誤っているか、場所のファイルか元の md を読めない(${maskText(m)})。\nユーザーが次にすること: 場所のファイル \`cases/${stageName}/テストケースの場所.txt\` と、その 1 行目が指す元の md があるかを確かめてから、もう一度依頼する。`);
  process.exit(2);
};
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('呼び出しの誤り: 引数が <工程> の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/list-start-urls.mjs" <工程> を、<e2e のフォルダ> をカレントのフォルダにして実行する');
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。末尾の / を外すのは、ファイルの名前を / でつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const PLACE = `${CASES}/テストケースの場所.txt`;
const read = (p, fix) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`${p} を読めない`, fix); } };
// 元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイルの 1 行目とする。
const MD = read(PLACE, 'setting-up-e2e-test-data で、このテストケースの md のテスト準備をしてから、もう一度実行する').split(/\r?\n/)[0].trim();
const text = read(MD, '場所のファイルの 1 行目が指す元の md があるかを確かめる');
// 準備情報.json の 画面.facts の行「公開パスの頭」の値。ファイルがないときと読めないときと、行がないときと、値が「なし」のときは、頭なし。
// app.open('/x') は、アプリの URL のパスを捨てて、サーバーの頭から開くので、頭を付けた URL を出す。
// 準備情報.json を読んだ値の ログイン.urls の loginUrl(ログインの画面の URL)と homeUrl(ログインのあとの最初の画面の URL)の値を返す。
// 戻り値: { login, home }。欄がないときは undefined、値が「なし」のときは null。
function loginUrlsFrom(info) {
  const u = info?.categories?.ログイン?.urls ?? {};
  const get = (k) => { const v = u[k]?.value; return typeof v !== 'string' ? undefined : v.trim() === 'なし' ? null : v.trim(); };
  // テストケースの URL に付ける公開パスの頭(画面.facts の行「公開パスの頭」。行がないか「なし」のときは付けない)
  const head = info?.categories?.画面?.facts?.find((f) => f?.name === '公開パスの頭')?.value;
  return { login: get('loginUrl'), home: get('homeUrl'), head: typeof head === 'string' ? head.trim() : 'なし' };
}
const HEAD = (() => {
  try { return loginUrlsFrom(JSON.parse(fs.readFileSync(e2ePath('.', 'info/準備情報.json'), 'utf8'))).head; } catch { return 'なし'; }
})();

// 最初の表の列と行を返す。逃がした縦棒(\|)はセルの区切りと見ず、| に戻す(check-test-files.mjs の tables の cells と同じ)。コードの囲みの中は読まない。
const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
function firstTable(lines) {
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // コードの囲みの中の表を読まないため、囲みの始まりと終わりの行で、囲みの中かを切り替える。
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    // 表の始まりを、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分けるため。
    if (fence || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(cells(lines[j]));
    return { cols: cells(lines[i]), rows };
  }
  return null;
}

// ── check-test-files.mjs と check-preparation-gates.mjs の startOf の写し(2 つは同じ中身)。2 つのスクリプトは読み込むと
// 自身の確かめを実行して終わり、startOf を export しないので、読み込まずに写す。直すときは、3 つを同じ中身にする。──
// head は 準備情報の「公開パスの頭」(HEAD)。urls の / で始まる URL に、withPublicPrefix で頭を付ける(origin 付きの URL と、頭で始まる URL は、そのまま)。
// 行の始まりを、前提条件の「画面:」と、列「手順」と「準備」の字から決める。括弧の中の読点のあとの語は読まない。戻り値: { kind, urls }。
// url: 括弧の頭が / か origin 付きの URL の画面。urls はその URL。api: 「外部:」でない「なし(…)」(API だけの行)と、「画面:」のない行。urls は空。
// external: 「なし(外部: …)」で、手順の「」の中か、準備の「<名前>URL: <URL>。」に、/ か origin 付きの URL を持つ行。urls はその URL(テストケースが決めた URL)。
// undecided: 括弧の中が仮-番号の画面と、括弧のない画面と、URL を持たない「なし(外部: …)」。テストケースが始まりの URL を決めていないので、urls は空。
function startOf(pre, steps = '', prep = '', head = '') {
  // 括弧の中と、手順と準備の値が URL かを見分けるため
  const isUrl = (u) => /^(https?:\/\/|\/)/.test(u);
  // 前提条件の「画面:」の字だけを読むため
  const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
  // API だけの行に、どの URL も開かせないため
  if (v === '' || (v.startsWith('なし') && !/^なし[(（]外部:/.test(v))) return { kind: 'api', urls: [] };
  if (v.startsWith('なし')) {
    // テストケースが決めた始まりの URL だけを、開いてよい URL にするため
    const urls = [...new Set([...[...steps.matchAll(/「([^」]*)」/g)].map((m) => m[1].trim()), ...[...prep.matchAll(/URL: ([^。\s]+)。/g)].map((m) => m[1])].filter(isUrl))].map((u) => withPublicPrefix(u, head));
    return { kind: urls.length > 0 ? 'external' : 'undecided', urls };
  }
  // 末尾の括弧の中の読点より前だけを読み、「、仮-1」のような添えの語を読まないため
  const inner = v.match(/[(（]([^)）]*)[)）]$/)?.[1]?.split('、')[0]?.trim() ?? '';
  return isUrl(inner) ? { kind: 'url', urls: [withPublicPrefix(inner, head)] } : { kind: 'undecided', urls: [] };
}
// ── 写しの終わり ──

// startOf が undecided とした行の、URL を決めていない形を 1 つの語にする。startOf と同じく、「画面:」の字と末尾の括弧の中の読点より前を読む。
function undecidedWhy(pre) {
  const v = pre.match(/画面: ([^。]+)。/)?.[1]?.trim() ?? '';
  if (v.startsWith('なし')) return '外部の URL がない';
  const paren = v.match(/[(（]([^)）]*)[)）]$/);
  if (!paren) return '括弧のない画面';
  // 括弧の中の仮-番号を、そのまま理由に写すため(突き合わせの提案の根拠「テストケースが画面の URL を決めていない(仮-2)」と同じ形にする)
  return paren[1].split('、')[0].trim().match(/仮-\d+/)?.[0] ?? '括弧の中が URL でない';
}

const t = firstTable(text.split(/\r?\n/));
const col = (n) => (t ? t.cols.indexOf(n) : -1);
if (col('ID') < 0 || col('前提条件') < 0) stop(`${MD} の最初の表に、列「ID」か「前提条件」がない`, 'designing-black-box-test-cases でテストケースの md を作り直す');
const at = (r, n) => (col(n) < 0 ? '' : r[col(n)] ?? '');
for (const r of t.rows) {
  const id = at(r, 'ID').trim();
  const s = startOf(at(r, '前提条件'), at(r, '手順'), at(r, '準備'), HEAD);
  const line = s.kind === 'api' ? `${id}: なし(API だけの行)`
    : s.kind === 'undecided' ? `${id}: なし(テストケースが画面の URL を決めていない(${undecidedWhy(at(r, '前提条件'))}))`
      : `${id}: ${s.urls.join('、')}`;
  console.log(maskText(line));
}
