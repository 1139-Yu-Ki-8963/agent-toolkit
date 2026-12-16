#!/usr/bin/env node
// 目的: render-results-html.mjs が書いたテスト結果のレポートの HTML の件数とリンクを確かめ、Playwright があるときは幅 375px と 1280px で崩れないかを測る(step 7-6)
// 引数: <工程> <レポートの HTML のパス>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: レポートの HTML、cases/<工程>/ の結果-<番号>.md と仕分け.md と突き合わせ.md と記録.md、Playwright のパッケージ
// 書くもの: なし(問題を 1 行 1 件で標準出力に出す。幅の確かめを飛ばしたときは「幅の確かめを飛ばした: Playwright がない」の行を出す)
// 終了コード: 0 は問題なし、1 は問題あり、2 は呼び出しの誤りか読めない、5 はブラウザを起動できない、6 は時間切れかブラウザが落ちた。1 と 2 は中止し、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す(5 と 6 は中止しない)
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、レポートの件数が md と合うか、リンクの先がすべてあるかを確かめ、Playwright が見つかるときは、幅 375px と 1280px で、7 つの画面(375px では目次を開いた形も)のページの幅、はみ出す要素、高さを測り、画面ごとの測った値を 1 行ずつ出す。
// スクリプトは、Playwright を、node の `require`、環境変数 `NODE_PATH` のフォルダ、`npm root -g` のフォルダの順に探し、どの場所でも、パッケージ playwright と playwright-core の順に探す。
// ── 確かめる中身の終わり ──
// 1. 件数が md と同じか(結果のファイル cases/<工程>/結果-<番号>.md の行と結果の値ごとの数、仕分けの行、提案の行、記録の最後の節の行、目次の件数、画面のカードと表の行)
// 2. リンクの先が、すべてあるか(# のリンクはページの中の id、ほかのリンクは HTML のフォルダから見たファイル)
// 3. 幅 375px と 1280px で、7 つの画面(375px では目次を開いた形も)が、ページの幅が画面の幅を超えず、横に動く枠の外の要素がはみ出さず、
//    高さが 20,000px を超えないか(Playwright で測る。designing-black-box-test-cases の check-html.js と同じ測り方)
// Playwright がないときは、3 を飛ばし、「幅の確かめを飛ばした: Playwright がない」の行を出して、1 と 2 の結果で終える。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { e2ePath } from './e2e-layout.mjs';

// スマホとパソコンの幅で確かめるため。
const WIDTHS = [375, 1280];
// 1 画面 900px の約 22 枚分を超える画面を見つけるため。
const MAX_HEIGHT = 20000;
// 止まった処理で待ち続けないため。環境変数で小さくできる。
const STEP_MS = +process.env.CHECK_RESULTS_HTML_STEP_MS || 60000;
// Playwright の上限を 1 回の処理の上限より長くし、止まった画面と幅を、上限を超えた処理の名前で返すため。
const PW_MS = STEP_MS + 5000;
// render-results-html.mjs の 7 つの画面と同じ順の id で、画面ごとに件数と幅を確かめるため。
const VIEWS = ['now', 'cases', 'fail', 'hold', 'prop', 'sort', 'log'];
const RESULT = '結果(合格、不合格、保留)';
const [stage, htmlPath, ...extra] = process.argv.slice(2);
// 中止する終了コード(1 と 2)のときに、理由とユーザーが次にすることの 2 行を標準エラーに出す。5 と 6 は中止しないので出さない。
const abortLines = (why, next) => { console.error(`理由: ${why}`); console.error(`ユーザーが次にすること: ${next}`); };
const stop = (m, code = 2) => {
  console.log(`${code === 2 ? '呼び出しの誤り' : '失敗'}: ${m}`);
  // <e2e のフォルダ> はカレントのフォルダで埋め、結果のファイルは、レポートの名前の番号から決まるときだけパスで示す。
  const no = path.basename(htmlPath ?? '').match(/-(\d+)\.html$/)?.[1];
  const md = stage && no ? `結果のファイル \`${path.join(process.cwd(), 'cases', stage, `結果-${no}.md`)}\`` : '結果のファイル';
  if (code === 2) abortLines(`テスト結果のレポートの確かめのスクリプトの呼び出しが誤っているか、読むファイルがない(${m})。`, `レポートのパス${htmlPath ? ` \`${path.resolve(htmlPath)}\`` : ''}と、${md}があるかを確かめてから、もう一度依頼する。`);
  process.exit(code);
};
if (!stage || !htmlPath || extra.length > 0) stop('check-results-html.mjs <工程> <レポートの HTML のパス>');
// レポートの名前から番号を取り出し、同じ番号の結果のファイルを読むため。
const no = path.basename(htmlPath).match(/-(\d+)\.html$/)?.[1];
if (!no || path.basename(htmlPath) !== `結果-${stage}-${no}.html`) stop(`レポートの名前が 結果-${stage}-<番号>.html の形でない: ${htmlPath}`);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
// エスケープしていない | だけで区切り、列の値を比べるため。
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
// md の表を、直前の見出しの文とともに返す。コードの囲みの中は読まない。
function tables(text) {
  const lines = text.split('\n');
  const out = [];
  let title = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 見出しの文を控え、次の表がどの節のものかを知るため。
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { title = h[1].trim(); continue; }
    // 表の見出しの行と区切りの行の組を、表の始まりとするため。
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ title, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells) });
      i = j - 1;
    }
  }
  return out;
}

const html = read(htmlPath);
const problems = [];
let summary;
// render-results-html.mjs が書いた件数の JSON を読み、その HTML かを確かめるため。
try { summary = JSON.parse(html.match(/<script id="summary" type="application\/json">([\s\S]*?)<\/script>/)[1]); } catch { stop(`${htmlPath} に、summary の欄がないか JSON として読めない`); }

// ---------- 1. 件数 ----------
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のパスの末尾の / を外し、`${CASES}/<ファイルの名前>` の形でつなぐため。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const md = tables(read(`${CASES}/結果-${no}.md`))[0];
const rc = md ? md.cols.indexOf(RESULT) : -1;
if (rc < 0) stop(`${CASES}/結果-${no}.md に、列「${RESULT}」を持つ表がない`);
const vals = md.rows.map((r) => r[rc]);
const prop = tables(read(`${CASES}/突き合わせ.md`)).find((x) => x.title === 'テストケースの修正の提案');
const sort = tables(read(`${CASES}/仕分け.md`))[0];
const rec = read(`${CASES}/記録.md`);
// 同じ見出しの節が追加されていく記録の、最後の節「E2E テストの作成と実行」だけを数えるため。
const last = tables(rec.slice(Math.max(rec.lastIndexOf('\n## E2E テストの作成と実行'), 0)));
const want = {
  cases: vals.length, pass: vals.filter((v) => v === '合格').length, fail: vals.filter((v) => v.startsWith('不合格')).length, hold: vals.filter((v) => v.startsWith('保留')).length,
  prop: prop ? prop.rows.length : 0, sort: sort ? sort.rows.length : 0, log: last.find((x) => x.title === '実行したコマンド')?.rows.length ?? 0,
};
for (const [k, v] of Object.entries(want)) if (summary[k] !== v) problems.push(`件数: ${k} は md ${v} 件、HTML ${summary[k]} 件`);
if (want.pass + want.fail + want.hold !== want.cases) problems.push(`件数: 結果の値が合格、不合格、保留のどれでもない行が ${want.cases - want.pass - want.fail - want.hold} 行ある`);
// 画面の区切りの中身を取り出し、画面ごとのカードと表の行を数えるため。
const section = (id) => (html.match(new RegExp(`<section class="view" id="${id}"[\\s\\S]*?</section>`)) || [''])[0];
for (const v of VIEWS) if (!section(v)) problems.push(`画面: #${v} がない`);
for (const v of VIEWS.slice(1)) {
  // 目次の項目の件数を取り出し、md の件数と比べるため。
  const n = html.match(new RegExp(`data-v="${v}" data-n="(\\d+)"`))?.[1];
  if (+n !== want[v]) problems.push(`件数: 目次の ${v} は ${n} 件で、md の ${want[v]} 件でない`);
}
// カードの始まりと表の行の始まりの字で区切って数え、抜けと重なりを見つけるため。
const cardsOf = (v) => section(v).split('<details class="card"').length - 1;
const rowsOf = (v) => section(v).split('<tr class="r">').length - 1;
if (cardsOf('cases') !== want.cases) problems.push(`件数: テストケースのカードが ${cardsOf('cases')} 枚で、${want.cases} 件でない`);
if (cardsOf('fail') !== want.fail) problems.push(`件数: 不合格のカードが ${cardsOf('fail')} 枚で、${want.fail} 件でない`);
for (const v of ['hold', 'prop', 'sort', 'log']) if (rowsOf(v) !== want[v]) problems.push(`件数: #${v} の表の行が ${rowsOf(v)} 行で、${want[v]} 件でない`);

// ---------- 2. リンクの先 ----------
// ページの中の id を集め、# のリンクの先を確かめるため。
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
// HTML のエスケープを元の文字に戻し、リンクの値をパスとして読むため。&amp; は最後に戻し、2 重に戻さない。
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
for (const m of html.matchAll(/href="([^"]*)"/g)) {
  const h = unesc(m[1]);
  if (h.startsWith('#')) { if (!ids.has(h.slice(1))) problems.push(`リンク: ${h} の先がない`); continue; }
  let p;
  // 区切りごとに URL の形を戻し、日本語のパスのリンクもファイルとして探すため。
  try { p = path.resolve(path.dirname(htmlPath), h.split('/').map(decodeURIComponent).join('/')); } catch { problems.push(`リンク: ${h} を読めない`); continue; }
  if (!fs.existsSync(p)) problems.push(`リンク: ${h} の先のファイルがない`);
}

// ---------- 3. 画面の幅 ----------
// Playwright を、require、環境変数 NODE_PATH のフォルダ、npm root -g の順に探す。どの場所でも、パッケージ playwright と、同じ chromium を持つ playwright-core の順に探す。
function loadPlaywright() {
  // 付属のテストで、Playwright がないときの動きを、マシンによらずに確かめるため。
  if (process.env.CHECK_RESULTS_HTML_NO_PLAYWRIGHT === '1') return null;
  const req = createRequire(import.meta.url);
  const dirs = (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean);
  try { dirs.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch { /* npm がないときは、ほかの場所だけを探す */ }
  for (const id of ['playwright', 'playwright-core', ...dirs.flatMap((d) => [path.join(d, 'playwright'), path.join(d, 'playwright-core')])]) { try { return req(id); } catch { /* 次の場所を探す */ } }
  return null;
}
const finish = () => {
  problems.forEach((p) => console.log(p));
  console.log(problems.length ? `問題あり: ${problems.length} 件` : `問題なし: ${htmlPath}`);
  if (problems.length) abortLines(`テスト結果のレポートが確かめに合わない(${problems.join('、')})。`, `違反の行とレポート \`${path.resolve(htmlPath)}\` を、このスキルの作成者に渡す。`);
  process.exit(problems.length ? 1 : 0);
};
class Timeout extends Error {}
// ページの中のスクリプトには Playwright の上限がかからないので、1 回の処理ごとに上限を付けるため。
const within = (what, pr) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(new Timeout(what)), STEP_MS); })]).finally(() => clearTimeout(t)); };
const pw = loadPlaywright();
// 件数とリンクが合うときだけ幅を測り、ブラウザを起動できなかったときも、件数とリンクは合っていると読めるようにするため。
if (problems.length > 0) finish();
if (!pw) { console.log('幅の確かめを飛ばした: Playwright がない'); finish(); }
else {
  (async () => {
    let browser;
    try { browser = await within('ブラウザの起動', pw.chromium.launch({ timeout: PW_MS })); } catch (e) {
      if (e instanceof Timeout || e.name === 'TimeoutError') stop('ブラウザの起動が時間切れ', 6);
      stop(`ブラウザを起動できない(${String(e.message).split('\n')[0]})`, 5);
    }
    for (const w of WIDTHS) {
      const page = await within(`${w}px の画面を作る`, browser.newPage({ viewport: { width: w, height: 900 } }));
      page.setDefaultTimeout(PW_MS);
      await within(`${w}px で開く`, page.goto(`file://${path.resolve(htmlPath)}`));
      // 760px 以下では目次がボタンで開くので、開いた目次もはみ出さないかを測るため。
      for (const t of VIEWS.flatMap((x) => (w <= 760 ? [x, `${x}(目次を開いた形)`] : [x]))) {
        const toc = t.endsWith('(目次を開いた形)');
        await within(`${w}px で ${t} に切り替える`, page.evaluate(([h, open]) => { if (location.hash.slice(1) !== h) location.hash = h; document.querySelector('.side').classList.toggle('open', open); }, [t.replace('(目次を開いた形)', ''), toc]));
        // 切り替えたあとの画面が描かれるのを待つため。
        await page.waitForTimeout(50);
        const r = await within(`${w}px の ${t} を測る`, page.evaluate(() => {
          const bad = [];
          // 横に動く枠は、overflow が auto か scroll の要素だけとする。末尾を「…」で切る要素は、開くと全文が出るので、目次の外でははみ出しに数えない。
          const scrollable = (e) => { const o = getComputedStyle(e).overflowX; return o === 'auto' || o === 'scroll'; };
          document.querySelectorAll('.view:not([hidden]) *, .side *').forEach((e) => {
            if (!e.getClientRects().length) return;
            for (let p = e.parentElement; p; p = p.parentElement) if (scrollable(p)) return;
            if (scrollable(e)) return;
            if (getComputedStyle(e).textOverflow === 'ellipsis' && !e.closest('.side')) return;
            // 1px までの差は丸めの誤差として数えないため。
            if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) bad.push(`${e.id ? `#${e.id}` : e.tagName.toLowerCase() + (e.className ? `.${String(e.className).split(' ')[0]}` : '')} ${e.scrollWidth}px>${e.clientWidth}px`);
          });
          // はみ出した要素は最初の 5 個と残りの数だけを返し、違反の行を増やしすぎずに数を見せるため。
          return { page: document.documentElement.scrollWidth, view: innerWidth, height: document.documentElement.scrollHeight, bad: bad.slice(0, 5), more: Math.max(0, bad.length - 5) };
        }));
        console.log(`幅 ${w}px の ${t}: ページの幅 ${r.page}px(画面の幅 ${r.view}px)、高さ ${r.height}px、はみ出す要素 ${r.bad.length + r.more} 個`);
        if (r.height > MAX_HEIGHT) problems.push(`高さ: ${w}px の ${t} で、画面の高さが ${r.height}px あり、${MAX_HEIGHT}px を超える`);
        if (r.page > r.view) problems.push(`幅: ${w}px の ${t} で、ページの幅が ${r.page}px あり、画面の幅 ${r.view}px を超える`);
        r.bad.forEach((b) => problems.push(`幅: ${w}px の ${t} で、${b} がはみ出す`));
        if (r.more) problems.push(`幅: ${w}px の ${t} で、ほかに ${r.more} 個がはみ出す`);
      }
      await page.close();
    }
    await browser.close();
    finish();
  })().catch((e) => {
    const msg = String(e.message).split('\n')[0];
    // 時間切れか、ブラウザが途中で落ちたときは 6 で止め、サンドボックスの外で実行し直すかを決められるようにするため。
    if (e instanceof Timeout || e.name === 'TimeoutError' || /Target (crashed|closed)|Page crashed/.test(msg)) stop(`時間切れか、ブラウザが途中で落ちた(${msg})`, 6);
    stop(`ブラウザで開けない(${msg})`, 2);
  });
}
