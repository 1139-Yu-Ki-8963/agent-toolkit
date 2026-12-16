#!/usr/bin/env node
// 目的: 測る設定の JSON 1 本から、5 つの条件(ふだんの幅、幅 320px、最大の幅、文字だけ 200%、暗い配色)と 6 つのデータの状態の 30 通りで、画面の要素ごとの数をブラウザの中で測り、崩れの種類と重さと観点を決め、測った結果の facts.json と、レポートの下書きの draft.json を書く。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): 測る設定を書く(--config、--config-from)、API の応答を取る(--capture)、測る(測る設定の JSON を渡す)、下書きを決める(--facts)、道具を確かめる(--check)を 1 本で受け持つ。どれも同じ Chromium の起動と、崩れの判定の関数を共有するので、引数で分けるほうが、同じ関数を何本ものスクリプトに写さずに済む。
// 引数: --config-from <target.json のパス>、--capture <measure.json のパス>、<measure.json のパス>、--facts <measure.json のパス>、--check <ツールのフォルダ> <道具の名前> のどれか
// 読むもの: target.json、measure.json、items.json、values.json、facts.json と、測る画面のファイル。--check のときは assets/tools.package.json とツールのフォルダ
// 書くもの: measure.json、api-sample.json、facts.json、draft.json(一時フォルダの中)
// 終了コード: 0 は正常、1 は描けない文字があるか --check でツールがない、2 は呼び出しの誤りか止まった(1 の描けない文字と 2 の止まったときは、標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行も出す)
// 使い方: node measure-breaks.js --config <一時フォルダ> (--url <URL> [--api <API のパス> [--storage-state <ファイルの絶対パス>]] | --page <ページの絶対パス> --root <配るフォルダの絶対パス> | --db <対象のファイルの絶対パス>) [--file <対象のファイルの絶対パス>(--url の道だけ)] [--width <px>] [--max-width <px>] か、node measure-breaks.js --capture <測る設定の JSON のパス> か、node measure-breaks.js <測る設定の JSON のパス> か、node measure-breaks.js --facts <測る設定の JSON のパス> か、node measure-breaks.js --check <ツールのフォルダ> <道具の名前(playwright、chromium、@playwright/browser-chromium、mustache、ajv、parse5、es-module-lexer)>
// --config は、一時フォルダに measure.json を書く(標準出力に「書いた:」で始まる 1 行)。測る設定に scope がないときは、測り始めに点検する範囲を決める。測る設定に name(画面の名前)がないときは、測り始めに、開いた画面から画面の名前を決める。--file は、画面の名前を決めるときに読む対象のファイルの絶対パスを、measure.json の file に書く。--api は API の道で、measure.json に api と storageState を書く。
// --config-from <一時フォルダ>/target.json は、確定した入力 target.json から、--config と同じ測る設定 measure.json を、target.json と同じフォルダに書く。target.json の形: { "measure": { "url": "<URL>", "scope": "<点検する範囲のセレクタ>", "worstCaseHtml": "<部品の名前>.worst-case.html(page の代わり。base と root を伴い、page は confirmed-input.json の書く先のパスから決める)", "base": "<絶対パス>", "page": "<絶対パス>", "root": "<絶対パス>", "db": "<絶対パス>", "api": "<API のパス>", "storageState": "<絶対パス>", "file": "<絶対パス>", "width": <px>, "maxWidth": <px> } }(measure の外の route などの項目は読まない。--url、--page、--root、--db、--api、--storage-state、--file、--width、--max-width と 1 対 1。使わない項目は書かないか null)。
// 測り始めに、点検する範囲の見える列の見出し(th と role=columnheader の要素の文字)を集め、一時フォルダの items.json の label と others の text にない見出しがあれば、「止まる: 項目にない見出し <一覧>」を標準エラーに出して終了コード 2 で止まる(items.json がないときは確かめない)。
// 失敗の種類: 点検する範囲を決めるときに点検用の行の値が画面に 1 つも出ない Error は tag 'not-shown'、項目にない見出しの Error は tag 'unknown-headings' と、detail を持つ。DB に入れる道の測るテストが、tag と detail を failure.json に写す。
// --facts は、DB に入れる道で一時フォルダに書かれた facts.json(1 つの設定で測った結果)から下書きを決める。
// --capture は、API の道で、ふだんの幅で URL を開いて本当の応答を api-sample.json に書き、応答の中の行の配列の場所を measure.json の api.rows に書く(標準出力に「書いた:」で始まる 1 行)。
// 終了コード: 0 は正常(標準出力に「決めた:」で始まる 1 行。--check ではツールがある)、1 はブラウザが描けない文字がある(標準出力に「描けない文字:」で始まる 1 行)か、--check でツールがないか版が違う、2 は呼び出しの誤り(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');

const VERSION = '1.65.1';
const CONDITIONS = [
  { id: 'normal', label: 'ふだんの幅' },
  { id: 'narrow', label: '狭い画面(幅 320px)' },
  { id: 'wide', label: '広い画面' },
  { id: 'text', label: '文字の拡大 200%(文字だけを拡大)' },
  { id: 'dark', label: '暗い配色' },
];
const STATES = [
  { id: 'sample', label: 'ふだんのデータ' },
  { id: 'worst', label: '点検用のデータ' },
  { id: 'empty', label: '0 件' },
  { id: 'one', label: '1 件' },
  { id: 'many', label: '1,000 件' },
  { id: 'stop', label: '処理が止まる値' },
];
// 崩れのレポートの直すところの、スクリプトが決める文(本来の表示の言い回しの候補 forms、題の頭 titleHead、本来の表示の頭 expectedHead、実際の表示 actual)を、測った事実 measured だけから書く。題と本来の表示は、AI が書く困りごと trouble と言い回しの選び form から、check-report.js が組み立てる。
// 崩れの種類ごとの、本来の表示の言い回しの候補(「<expectedHead><言い回し>。」の言い回し)。AI は、下書きの forms の中から 1 つを texts.json の form に、そのままの字で書く。
const FORMS = {
  '処理が止まる': ['画面が止まらず、点検用のデータのまま描かれる'],
  '画面の外に出る': ['画面の幅の中で折り返して、全文が読める', '横にスクロールして、全文が読める'],
  '切れる': ['全文が出る', '行数を決めて、収まらない分は「…」で省く'],
  '誤った文字': ['入れた文字のまま、欠けず化けずに出る'],
  '値がないときの文字': ['値がないときは、何も出さない', '値がないときは、「—」を出す'],
  '重なる': ['隣の部品と重ならず、全部が読める'],
  '枠の外に出る': ['枠の中で折り返して、全文が読める', '枠の中で、収まらない分は「…」で省く'],
  'つぶれる': ['幅を保って、形が崩れない'],
  '行の先頭の記号': ['行の先頭に、句点、閉じかぎ、長音の記号が来ない'],
  '何も出ない': ['0 件のときは、0 件と分かる文が出る'],
};
const formsOf = kind => (FORMS[kind] || ['崩れずに、全文が読める']).slice();
// 崩れの向きの名前。切れるは右、下、右と下、枠の外に出るは横、縦、横と縦(量の x と y が両方 1px 以上なら、2 つを合わせた名前)。画面の外に出るとつぶれるは横。ほかの種類は向きを持たず null。
const DIRECTIONS = { 切れる: ['右', '下', '右と下'], 枠の外に出る: ['横', '縦', '横と縦'] };
const directionOf = (kind, x, y) => {
  const names = DIRECTIONS[kind];
  if (names) return Math.round(x) > 0 && Math.round(y) > 0 ? names[2] : Math.round(y) > 0 && !(Math.round(x) > 0) ? names[1] : names[0];
  return ['画面の外に出る', 'つぶれる'].includes(kind) ? '横' : null;
};
const px = n => Math.round(n) + 'px';
const clip = (t, n) => [...String(t)].slice(0, n).join('');
// 題の頭。画面の文字による呼び名があるときは、かぎかっこで引いた呼び名、ないときは、崩れが出た所の名前。
const titleHeadOf = (measured, place) => {
  const label = measured && measured.label;
  return label ? '「' + clip(label, 18) + '」' : clip(place || '画面', 18);
};
// 本来の表示の頭。題の頭に「は、」を続ける。
const expectedHeadOf = head => head + 'は、';
// 測った事実から、実際の表示の文を書く。向きと量(向きの名前の右と横は x、下と縦は y)、箱の大きさ、隠れた文字(全文と見えている所の組)を、持っているものだけ、決まった順に並べる。
// fix: { kind, stateLabel, conditionLabel, measured: { direction, x, y, box, hidden: [{ full, visible }] } }
function measuredActualOf(fix) {
  const m = fix && fix.measured;
  if (!m) return '';
  const where = fix.stateLabel + 'の画面(' + fix.conditionLabel + ')で、';
  const verb = { 切れる: '切れる', つぶれる: '縮む', 画面の外に出る: 'はみ出す', 枠の外に出る: 'はみ出す' }[fix.kind];
  const moves = String(m.direction || '').split('と').filter(Boolean).map(d => [d, d === '右' || d === '横' ? m.x : m.y]).filter(([, a]) => a > 0);
  const amount = Math.max(m.x || 0, m.y || 0);
  const parts = [moves.length && verb ? moves.map(([d, a]) => d + 'に ' + px(a)).join('、') + ' ' + verb : fix.kind + (amount > 0 ? '(量 ' + px(amount) + ')' : '')];
  if (m.box) parts.push('箱の大きさは幅 ' + px(m.box.w) + '、高さ ' + px(m.box.h));
  if (Array.isArray(m.hidden) && m.hidden.length) parts.push('隠れた文字は、' + m.hidden.map(h => '全文「' + h.full + '」のうち、見えているのは' + (h.visible ? '「' + h.visible + '」' : 'なし')).join('、'));
  return where + parts.join('、') + '。';
}
const KINDS = [
  ['処理が止まる', '使う人が困る'], ['画面の外に出る', '使う人が困る'], ['切れる', '使う人が困る'], ['誤った文字', '使う人が困る'],
  ['値がないときの文字', '決める'], ['重なる', '読みにくい'], ['枠の外に出る', '読みにくい'], ['つぶれる', '読みにくい'],
  ['行の先頭の記号', '気になる'], ['何も出ない', '気になる'],
];
const WEIGHTS = ['使う人が困る', '読みにくい', '気になる', '決める'];
const SHAPE = ['画面の外に出る', '切れる', '重なる', '枠の外に出る', 'つぶれる'];
const VIEWPOINTS = [
  ['長い文字', '長い値で、列がつぶれたり枠を越えたりしないか', SHAPE, '長い値でも、列はつぶれず、枠も越えませんでした。'],
  ['短い文字', '1 文字だけの値でも、形が保たれるか', ['重なる', 'つぶれる'], '1 文字だけの値でも、形は保たれました。'],
  ['特殊な文字', '異体字、絵文字、半角カナ、全角の英数字が、欠けたり化けたりしないか', ['誤った文字'], '異体字、絵文字、半角カナ、全角の英数字は、欠けず、化けもしませんでした。'],
  ['日付と金額', '和暦や、億と万の書き方でも、列に収まるか', [...SHAPE, '誤った文字'], '和暦や、億と万の書き方でも、列に収まりました。'],
  ['折り返す位置', '行の先頭に、句点、閉じかぎ、長音の記号が来ないか', ['行の先頭の記号'], '行の先頭に、句点、閉じかぎ、長音の記号は来ませんでした。'],
  ['値がない', '値のない行で、変な文字や取り残された記号が出たり、行の形が崩れたりしないか', ['値がないときの文字', ...SHAPE], '値のない行でも、変な文字は出ず、行の形も保たれました。'],
  ['大きな数', '桁の多い数が読めるか', [...SHAPE, '誤った文字'], '桁の多い数も、読める形で出ました。'],
  ['0 件', '1 件もないことが、読む人に伝わるか', ['何も出ない'], '1 件もないときも、そのことが画面の文字で伝わりました。'],
  ['1 件', '1 件だけでも、形が保たれるか', SHAPE, '1 件だけでも、形は保たれました。'],
  ['1,000 件', '大量の行でも使えるか', SHAPE, '1,000 件の行でも、形は保たれました。'],
  ['処理が止まる値', 'その値が入っても、画面が描かれるか', ['処理が止まる'], 'その値が入っても、画面は描かれました。'],
  ['画面の条件', 'データによらず、狭い画面、広い画面、文字の拡大、暗い配色で、形が保たれるか', KINDS.map(k => k[0]), 'データによらず、どの条件でも形は保たれました。'],
].map(([id, question, kinds, ok]) => ({ id, label: id === '画面の条件' ? '値によらない崩れ' : id, question, kinds, ok }));
// 1,000 件の状態で、画面に出た行が入れた行より少ない理由。崩れではなく、点検の範囲の事実として書く。
const LIMIT_REASON = '一度に出す数に上限がある(ページ分けか API の上限)';
const STILL = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}[data-worst-case-switch]{display:none!important}';
const MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const USAGE = '使い方: node measure-breaks.js --config <一時フォルダ> (--url <URL> [--api <API のパス> [--storage-state <ファイルの絶対パス>]] | --page <ページの絶対パス> --root <配るフォルダの絶対パス> | --db <対象のファイルの絶対パス>) [--width <px>] [--max-width <px>] か、node measure-breaks.js --config-from <一時フォルダ>/target.json か、node measure-breaks.js --capture <測る設定の JSON のパス> か、node measure-breaks.js <測る設定の JSON のパス> か、node measure-breaks.js --facts <測る設定の JSON のパス> か、node measure-breaks.js --check <ツールのフォルダ> <道具の名前(playwright、chromium、@playwright/browser-chromium、mustache、ajv、parse5、es-module-lexer)>\n';

const str = v => typeof v === 'string' && v.trim() !== '';
function need(ok, msg) { if (!ok) throw new Error(msg); }

// 測る設定に幅と高さがないときも、よくある画面の大きさで測れるようにするため。
const WIDTH = { actualWidth: 1280, maxWidth: 1920, height: 900 };

function check(c, facts) {
  need(c && str(c.tools) && str(c.outDir) && str(c.values), 'tools、outDir、values のどれかがない');
  for (const k of Object.keys(WIDTH)) if (c[k] === undefined) c[k] = WIDTH[k];
  need(c.scope === undefined || str(c.scope), 'scope が空でない文字列でない');
  // API の道の測る設定が、ページを開けない形で渡らないようにするため。
  need(c.api === undefined || (c.api && /^\/[^?#\s]*$/.test(c.api.path) && (c.api.rows === undefined || typeof c.api.rows === 'string') && str(c.url)), 'api が、/ で始まる path を持つ url の設定でない');
  need(c.storageState === undefined || str(c.storageState), 'storageState が空でない文字列でない');
  // ブラウザの画面の大きさにできない値で測らないため。
  need(Number.isInteger(c.actualWidth) && c.actualWidth >= 320 && Number.isInteger(c.maxWidth) && c.maxWidth >= 320 && Number.isInteger(c.height) && c.height >= 200, 'actualWidth、maxWidth か height が整数でないか小さすぎる');
  need(c.file === undefined || str(c.file), 'file が空でない文字列でない');
  if (facts) { need(str(c.url) || str(c.page) || str(c.name) || str(c.file), 'DB に入れる道の測る設定が、画面の名前 name も対象のファイルの名前 file も持たない'); return; }
  need(str(c.url) !== str(c.page), 'url と page のどちらか 1 つだけを持たない');
  need(!str(c.page) || str(c.root), 'page を持つのに root がない');
}

function contextOptions(c0, cond) { const c = Object.assign({}, WIDTH, clean(c0));
  // 狭い画面は 320 の幅に、広い画面は上限の幅にし、ほかの条件はふだんの幅で測るため。
  const w = { normal: c.actualWidth, narrow: 320, wide: c.maxWidth }[cond] || c.actualWidth;
  const o = { viewport: { width: w, height: c.height }, colorScheme: cond === 'dark' ? 'dark' : 'light', reducedMotion: 'reduce' };
  if (c.storageState) o.storageState = c.storageState;
  return o;
}
const conditionCss = () => STILL;

// ブラウザの中で動く。点検する範囲の要素ごとの数を測り、崩れの候補を (種類, 要素の名前) ごとにまとめて返す。
async function collect(o) {
  const vw = document.documentElement.clientWidth;
  const SKIP = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'WBR'];
  const css = new Map(), boxes = new Map();
  const st = e => { if (!css.has(e)) css.set(e, getComputedStyle(e)); return css.get(e); };
  const rect = e => { if (!boxes.has(e)) boxes.set(e, e.getBoundingClientRect()); return boxes.get(e); };
  const seg = e => {
    let s = e.tagName.toLowerCase();
    // 行ごとに変わる番号を名前に入れないため。
    if (e.id && !/\d/.test(e.id)) s += '#' + e.id;
    // 行ごとに変わる番号を除き、class の並びの違いで名前が変わらないようにするため。
    const cls = [...e.classList].filter(c => !/^\D*\d+$/.test(c)).sort();
    if (cls.length) s += '.' + cls.join('.');
    if (e.tagName === 'TD' || e.tagName === 'TH') s += ':列' + (e.cellIndex + 1);
    return s;
  };
  const mkKey = top => { const keys = new Map(); const f = e => { if (!keys.has(e)) keys.set(e, e === top || !e.parentElement ? seg(e) : f(e.parentElement) + ' > ' + seg(e)); return keys.get(e); }; return f; };
  // nodeType 3 は文字の節で、要素が自分で文字を持つかを見分けるため。
  const own = e => [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim() !== '');
  // 目に見えない部品は、測る相手から外す。不透明度 0 の要素(祖先が 0 の要素も)と、位置を画面に固定した要素(祖先が固定のものも)のうち画面の外にすべてあるもの。
  const vh = document.documentElement.clientHeight, clear = new Map(), fixed = new Map();
  const seeThrough = e => { if (!e || e === document.documentElement) return false; if (!clear.has(e)) clear.set(e, parseFloat(st(e).opacity) === 0 || seeThrough(e.parentElement)); return clear.get(e); };
  const pinned = e => { if (!e || e === document.documentElement) return false; if (!fixed.has(e)) fixed.set(e, st(e).position === 'fixed' || pinned(e.parentElement)); return fixed.get(e); };
  const away = (e, r) => pinned(e) && (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw);
  const shown = e => { const s = st(e), r = rect(e); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !seeThrough(e) && !away(e, r); };
  const usable = e => !SKIP.includes(e.tagName) && !e.closest('[data-worst-case-switch]') && !(e.parentElement && e.parentElement.closest('svg'));
  // 空白を 1 つにまとめ、数字を 0 に置き換え、先頭の 200 字で切って、行ごとの違いで名前が分かれないようにするため。
  const ownText = e => own(e).map(n => n.data).join('').replace(/[ \t\r\n]+/g, ' ').trim().replace(/\d+/g, '0').slice(0, 200);
  let pageTexts = [];
  // 0 件のときに出る代わりの文字が、点検する範囲の外にあるかを調べるため。
  if (o.pageTexts) { const pk = mkKey(document.body); pageTexts = [...new Set([document.body, ...document.body.querySelectorAll('*')].filter(e => usable(e) && own(e).length && shown(e)).map(e => pk(e) + '\t' + ownText(e)))].sort(); }
  const root = o.scope ? document.querySelector(o.scope) : document.body;
  if (!root) return { noScope: true, width: vw, shapes: {}, rowsFound: 0, hits: [], crossing: [], texts: [], all: {}, missing: [], pageTexts };
  const key = mkKey(root);
  const els = [root, ...root.querySelectorAll('*')].filter(usable);
  const loc = e => { const a = []; for (let x = e; x && x !== root; x = x.parentElement) a.unshift([...x.parentElement.children].indexOf(x)); return a; };
  const inScroller = e => { for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) if (['auto', 'scroll'].includes(st(p).overflowX) || ['auto', 'scroll'].includes(st(p).overflowY)) return true; return false; };
  // 行の高さが文字の高さより小さい要素で、文字の描画の箱だけが要素の箱の外に出るのを、枠の外に出る崩れにしないため。
  const textRects = e => own(e).flatMap(n => { const r = document.createRange(), lh = parseFloat(st(e).lineHeight); r.selectNodeContents(n); return [...r.getClientRects()].map(x => { const d = lh > 0 && x.height > lh ? (x.height - lh) / 2 : 0; return d ? { left: x.left, right: x.right, top: x.top + d, bottom: x.bottom - d, width: x.width, height: lh } : x; }); });
  const ext = e => { const b = rect(e); let l = b.left, t = b.top, r = b.right, d = b.bottom; for (const x of textRects(e)) { l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); d = Math.max(d, x.bottom); } return { left: l, top: t, right: r, bottom: d }; };
  const lines = e => new Set(textRects(e).filter(r => r.width > 0).map(r => Math.round(r.top))).size;
  // 1 行の文字だけを持つ要素の、文字の絵の範囲(Canvas の measureText で、合字が効く形で測る)。測れない要素は null。
  const cv = document.createElement('canvas').getContext('2d');
  const ink = e => {
    const s = st(e), ns = own(e);
    if (e.children.length || ns.length !== 1 || s.letterSpacing !== 'normal' || s.textTransform !== 'none' || !s.writingMode.startsWith('horizontal') || s.direction !== 'ltr') return null;
    const r = document.createRange(); r.selectNodeContents(ns[0]);
    const rs = [...r.getClientRects()].filter(x => x.width > 0);
    if (rs.length !== 1) return null;
    cv.font = [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(' ');
    // 空白をまとめた、画面に描かれるままの文字で幅と高さを測るため。
    const m = cv.measureText(ns[0].data.replace(/[ \t\r\n]+/g, ' ').trim());
    // 行の高さに左右されずに、絵の上下の位置を決めるため。
    const x = rs[0], base = x.top + (x.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
    const l = x.left - m.actualBoundingBoxLeft, rt = x.left + m.actualBoundingBoxRight;
    if (!(rt > l)) return null;
    return { left: l, right: rt, top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent };
  };
  // 背景や枠が見える要素は、箱が見えるので、絵だけで測らないため。
  const plain = e => { const s = st(e); return /^rgba\(.*, 0\)$|^transparent$/.test(s.backgroundColor) && s.backgroundImage === 'none' && ['Top', 'Right', 'Bottom', 'Left'].every(d => parseFloat(s['border' + d + 'Width']) === 0 || s['border' + d + 'Style'] === 'none') && s.boxShadow === 'none'; };
  // 文字の箱 x が枠 f の外に出るときだけ、枠や背景を持たない 1 行の文字の絵の範囲で測り直し、絵が枠の中にあれば、外に出ないとする。
  // 要素自身の箱との比べ(own が true)は絵だけで測り、枠との比べは、要素の箱が文字の箱だけで決まるとき(幅が文字の幅と同じ)だけ絵だけで測り、幅などを決めた箱は、箱も測る。
  const outside = (e, x, f, own) => {
    const out = y => y.left < f.left - 1 || y.right > f.right + 1 || y.top < f.top - 1 || y.bottom > f.bottom + 1;
    if (!out(x) || !plain(e)) return out(x);
    const i = ink(e);
    if (!i) return true;
    const b = rect(e), t = textRects(e)[0], bare = own || (t && Math.abs(b.width - t.width) <= 1);
    return out(bare ? i : { left: Math.min(i.left, b.left), right: Math.max(i.right, b.right), top: Math.min(i.top, b.top), bottom: Math.max(i.bottom, b.bottom) });
  };
  const media = e => ['IMG', 'SVG', 'svg', 'VIDEO', 'CANVAS', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.tagName);
  const hides = (e, ax) => ['hidden', 'clip'].includes(st(e)['overflow' + ax]);
  const visibleOverflow = e => st(e).overflowX === 'visible' && st(e).overflowY === 'visible';
  const vis = els.filter(shown);
  const hits = [];
  const TABLE_PARTS = ['TBODY', 'THEAD', 'TFOOT', 'TR', 'COLGROUP', 'COL', 'CAPTION'];
  const hit = (kind, e, extra) => { const t = TABLE_PARTS.includes(e.tagName) ? e.closest('table') : null; hits.push(Object.assign({ kind, e: t && root.contains(t) ? t : e, src: e }, extra)); };

  const cross = vis.filter(e => {
    const x = ext(e);
    if (!(x.left < vw && x.right > vw + 1)) return false;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) if (st(p).overflowX !== 'visible' && rect(p).right <= vw + 1) return false;
    return true;
  });
  for (const e of cross) if (!cross.some(c => c !== e && e.contains(c))) hit('画面の外に出る', e, { amt: ext(e).right - vw });

  const cuts = [];
  for (const e of vis) {
    const s = st(e);
    if (!hides(e, 'X') && !hides(e, 'Y')) continue;
    if (s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none')) continue;
    const cx = hides(e, 'X') ? e.scrollWidth - e.clientWidth : 0, cy = hides(e, 'Y') ? e.scrollHeight - e.clientHeight : 0;
    if (cx <= 1 && cy <= 1) continue;
    const b = rect(e), inner = { left: b.left + e.clientLeft, top: b.top + e.clientTop, right: b.left + e.clientLeft + e.clientWidth, bottom: b.top + e.clientTop + e.clientHeight };
    const out = x => x.left < inner.left - 1 || x.top < inner.top - 1 || x.right > inner.right + 1 || x.bottom > inner.bottom + 1;
    const has = [e, ...e.querySelectorAll('*')].some(d => (media(d) || own(d).length > 0) && shown(d) && out(ext(d)));
    cuts.push({ e, cx, cy, has, inner });
  }
  const scrollers = vis.filter(e => ['auto', 'scroll'].includes(st(e).overflowX) && e.scrollWidth > e.clientWidth + 1);
  // スクロールのあとの画面の変化が終わってから測るため。
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
  const linked = new Set();
  for (const s of scrollers) {
    const before = cuts.map(c => c.e.scrollLeft), was = s.scrollLeft;
    s.scrollLeft = s.scrollWidth;
    await frame();
    cuts.forEach((c, i) => { if (c.e !== s && c.e.scrollLeft !== before[i]) linked.add(c.e); });
    s.scrollLeft = was;
    cuts.forEach((c, i) => { c.e.scrollLeft = before[i]; });
    await frame();
  }
  // 切れる要素の、全文と、見えている所(切り取りの内側の箱に収まる文字)の組。文字は 300 字まで見て、40 字までを持つ。空白は 1 つにまとめる。
  const clipOf = (e, inner) => {
    const full = [], vis = [];
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && full.length < 300; n = w.nextNode()) {
      const r = document.createRange();
      for (let i = 0; i < n.data.length && full.length < 300; i += n.data.codePointAt(i) > 0xffff ? 2 : 1) {
        const ch = n.data.slice(i, i + (n.data.codePointAt(i) > 0xffff ? 2 : 1));
        if (/\s/.test(ch)) { if (full.length && full[full.length - 1] !== ' ') { full.push(' '); if (vis.length && vis[vis.length - 1] !== ' ') vis.push(' '); } continue; }
        r.setStart(n, i); r.setEnd(n, i + ch.length);
        const b = r.getClientRects()[0];
        full.push(ch);
        if (b && b.left >= inner.left - 1 && b.right <= inner.right + 1 && b.top >= inner.top - 1 && b.bottom <= inner.bottom + 1) vis.push(ch);
      }
    }
    return { full: full.join('').trim().slice(0, 40), visible: vis.join('').trim().slice(0, 40) };
  };
  for (const c of cuts) if (!linked.has(c.e)) hit('切れる', c.e, { cut: [c.cx, c.cy], has: c.has, amt: Math.max(c.cx, c.cy), clip: c.has ? clipOf(c.e, c.inner) : null });

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seenText = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement;
    if (!e || !vis.includes(e)) continue;
    const t = n.data;
    // 文字化けと記号の重ね書きと、途中で切れた絵文字を見つけるため。
    if ((/�|([円%％件人個点歳¥￥$＄])\1|[%％]{2}|[¥￥][\s\d,.]*\d[\s\d,.]*円/.test(t) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(t)) && !seenText.has('誤' + key(e))) { seenText.add('誤' + key(e)); hit('誤った文字', e); }
    // 値がないときに、プログラムの値や区切りの記号だけが画面に残ったことを見つけるため。
    if ((/(^|[^A-Za-z0-9_])(undefined|null|NaN|\[object Object\]|Invalid Date)(?![A-Za-z0-9_])/.test(t) || /\(\s*\)|（\s*）|「\s*」|^\s*[\/／・:：,、]|[\/／・:：,、]\s*$|[\/／]\s*[\/／]/.test(t)) && !seenText.has('値' + key(e))) { seenText.add('値' + key(e)); hit('値がないときの文字', e); }
  }

  const parents = new Map();
  for (const e of vis) if (e !== root && e.parentElement) { if (!parents.has(e.parentElement)) parents.set(e.parentElement, []); parents.get(e.parentElement).push(e); }
  for (const kids of parents.values()) {
    // 上にある要素から順に、下の要素と重なるかを見るため。
    kids.sort((a, b) => rect(a).top - rect(b).top);
    for (let i = 0; i < kids.length; i++) {
      const a = rect(kids[i]);
      for (let j = i + 1; j < kids.length && rect(kids[j]).top < a.bottom - 1; j++) {
        const b = rect(kids[j]);
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) hit('重なる', kids[j], { amt: (Math.min(a.right, b.right) - Math.max(a.left, b.left)) * (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) });
      }
    }
  }

  for (const e of vis) {
    if (own(e).length) {
      const b = rect(e), x = ext(e);
      if (outside(e, x, b, true)) { if (visibleOverflow(e) && !inScroller(e)) { hit('枠の外に出る', e, { amt: Math.max(b.left - x.left, x.right - b.right, b.top - x.top, x.bottom - b.bottom), cut: [Math.max(0, b.left - x.left, x.right - b.right), Math.max(0, b.top - x.top, x.bottom - b.bottom)] }); continue; } }
    }
    const p = e.parentElement;
    if (e === root || !p) continue;
    const ps = st(p);
    if (ps.display.startsWith('inline') || ps.display === 'contents' || !visibleOverflow(p) || inScroller(e)) continue;
    const pr = rect(p), x = ext(e);
    if (outside(e, x, pr)) hit('枠の外に出る', e, { amt: Math.max(pr.left - x.left, x.right - pr.right, pr.top - x.top, x.bottom - pr.bottom), cut: [Math.max(0, pr.left - x.left, x.right - pr.right), Math.max(0, pr.top - x.top, x.bottom - pr.bottom)] });
  }

  const HEAD = '、。，．,.」』)）】ー!！?？';
  for (const e of vis) {
    if (!own(e).length) continue;
    // 文字の大きさが読めないときは 16 とし、文字を置ける幅を文字の数で比べるため。
    const s = st(e), size = parseFloat(s.fontSize) || 16;
    const width = s.display.startsWith('inline') ? rect(e).width : e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const n = lines(e);
    // 列が狭くなりすぎて、数文字ずつに折り返した崩れを見つけるため。
    if (width < size * 4 && n >= 3) hit('つぶれる', e, { amt: size * 4 - width });
    // 折り返しのない文字には、2 行目からの先頭がないため。
    if (n < 2) continue;
    let top = null, fresh = false, found = '';
    for (const t of own(e)) {
      const r = document.createRange();
      // サロゲートの対の文字は 2 つ分進み、絵文字を 1 文字として扱うため。
      for (let i = 0; i < t.data.length && !found; i += t.data.codePointAt(i) > 0xffff ? 2 : 1) {
        // サロゲートの対の文字も 1 文字の枠で取るため。
        r.setStart(t, i); r.setEnd(t, i + (t.data.codePointAt(i) > 0xffff ? 2 : 1));
        const b = r.getClientRects()[0];
        if (!b) continue;
        if (top !== null && b.top > top + 1) fresh = true;
        top = top === null ? b.top : Math.max(top, b.top);
        const ch = t.data.slice(i, r.endOffset);
        if (fresh && ch.trim() !== '') { if (HEAD.includes(ch)) found = ch; fresh = false; }
      }
    }
    if (found) hit('行の先頭の記号', e, { ch: found });
  }

  const inside = (a, b) => a !== b && a.contains(b);
  const drop = new Set();
  for (const h of hits) {
    if (h.kind === '枠の外に出る' && hits.some(c => (c.kind === '切れる' && inside(c.e, h.e)) || (c.kind === '画面の外に出る' && h.e.contains(c.e)))) drop.add(h);
    if (h.kind === '切れる' && hits.some(c => c.kind === '切れる' && inside(c.e, h.e) && Math.abs(c.cut[0] - h.cut[0]) <= 1 && Math.abs(c.cut[1] - h.cut[1]) <= 1)) drop.add(h);
  }
  const container = e => {
    for (let x = e; x && x !== document.body.parentElement; x = x.parentElement) {
      if (['TABLE', 'UL', 'OL', 'DL'].includes(x.tagName) || ['table', 'grid', 'list', 'listbox', 'treegrid'].includes(x.getAttribute('role'))) return x;
      const kids = [...x.children].filter(k => !SKIP.includes(k.tagName) && shown(k)).map(seg);
      if (kids.length >= 2 && kids.some((k, i) => kids.indexOf(k) !== i)) return x;
      if (x === root) break;
    }
    return null;
  };
  const rowOf = e => { const c = container(e); if (!c) return null; const tr = c.tagName === 'TABLE' && e.closest('tr'); if (tr && tr.closest('table') === c) return tr; for (let x = e; x && x !== c; x = x.parentElement) if (x.parentElement === c) return x; return null; };
  // 行の文字を、点検用の値と比べられる形で持つため。
  const flat = x => (x.innerText || x.textContent || '').replace(/[ \t\r\n]+/g, ' ').trim();
  const groups = new Map();
  for (const h of hits) {
    if (drop.has(h)) continue;
    const k = h.kind + '\n' + key(h.e);
    if (!groups.has(k)) {
      const c = container(h.e);
      groups.set(k, { kind: h.kind, key: key(h.e), locs: [], texts: [], rows: [], clips: [], has: false, container: c ? key(c) : null, containerLoc: c ? loc(c) : null, picks: [] });
    }
    const g = groups.get(k);
    const row = rowOf(h.src);
    const b = rect(h.e);
    g.picks.push([h.amt || 0, loc(h.e), row ? flat(row).slice(0, 500) : '', b.left >= vw - 1, [b.left, b.top, b.width, b.height].map(Math.round)]);
    // 空白をまとめて先頭の 300 字で切り、記録を短く、同じ文字を 1 つにまとめられるようにするため。
    const t = (h.src.textContent || '').replace(/[ \t\r\n]+/g, ' ').trim().slice(0, 300);
    if (g.texts.length < 200 && !g.texts.includes(t)) g.texts.push(t);
    if (h.kind !== '切れる' || h.has) g.has = true;
    if (h.ch && !g.ch) g.ch = h.ch;
    // 切れる崩れと枠の外に出る崩れの、横(右)と縦(下)の量。いちばん量の大きい箇所のものとする。
    if (h.cut && (g.axisAmt === undefined || (h.amt || 0) > g.axisAmt)) { g.axisAmt = h.amt || 0; g.cutXY = h.cut; }
    if (h.clip && h.clip.full && g.clips.length < 3 && !g.clips.some(x => x.full === h.clip.full)) g.clips.push(h.clip);
  }
  // 画面写真で崩れのいちばん大きい箇所から囲み、ふだんの状態からある見た目と、点検用の行で大きく崩れたかを見分けるため。
  for (const g of groups.values()) { g.picks.sort((a, b) => b[0] - a[0]); const on = g.picks.filter(p => !p[3]), use = on.length ? on : g.picks; if (!on.length && use.length) g.off = true; g.locs = use.slice(0, 3).map(p => p[1]); g.rows = [...new Set(use.slice(0, 3).map(p => p[2]).filter(Boolean))]; g.amt = g.picks.length ? g.picks[0][0] : 0; g.boxes = [...new Map(g.picks.map(p => [p[4].join(','), p[4]])).values()].slice(0, 100); g.rowAmts = g.picks.filter(p => p[2]).slice(0, 50).map(p => [p[2], p[0]]); delete g.picks; delete g.axisAmt; }
  const shapes = {};
  for (const e of vis) {
    if (e.children.length || ['TD', 'TH', 'INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) || [...flat(e)].length > 1) continue;
    const s = st(e);
    // 目に見える形を持つ要素だけを比べるため。
    if (!(['IMG', 'svg', 'SVG', 'CANVAS'].includes(e.tagName) || s.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0)) continue;
    const r = rect(e), k = key(e);
    if (!shapes[k] || r.width < shapes[k].w) { const row = rowOf(e); shapes[k] = { w: r.width, h: r.height, loc: loc(e), left: r.left, row: row ? flat(row).slice(0, 500) : '' }; }
  }
  // 点検用の行の値が画面に出たかを探すため。
  const shown2 = (root.innerText || '').replace(/[ \t\r\n]+/g, ' ');
  const rowsFound = (o.probes || []).filter(group => group.some(p => shown2.includes(p))).length;
  // ふだんのデータと 0 件の画面を、要素と文字の両方で比べて、何も出ないかを見るため。
  const texts = [...new Set(vis.filter(e => own(e).length).map(e => key(e) + '\t' + ownText(e)))].sort();
  const all = {};
  for (const e of vis) if (!(key(e) in all)) all[key(e)] = loc(e);
  // 一覧の行の数。表の行(見出しと足の行を除く)と、同じ種類の子の要素が 2 つ以上並ぶ所の、いちばん多い数。1,000 件の状態で、画面が一度に出す数を確かめるため。
  const rowsIn = x => {
    if (x.tagName === 'TABLE') return [...x.querySelectorAll('tr')].filter(r => r.closest('table') === x && !r.closest('thead, tfoot') && r.querySelector('td') && shown(r)).length;
    const n = new Map();
    for (const k of x.children) if (!SKIP.includes(k.tagName) && shown(k)) n.set(k.tagName, (n.get(k.tagName) || 0) + 1);
    const most = [...n.values()].reduce((a, b) => Math.max(a, b), 0);
    // 1 つしかない子を一覧として数えないため。
    return most >= 2 ? most : 0;
  };
  const listRows = vis.reduce((a, x) => Math.max(a, rowsIn(x)), 0);
  // 崩れの記録を種類と場所の順に並べ、実行ごとに同じ並びの結果にするため。
  const out = { width: vw, shapes, rowsFound, listRows, pageTexts, hits: [...groups.values()].sort((a, b) => (a.kind + a.key < b.kind + b.key ? -1 : 1)), crossing: [...new Set(cross.map(key))].sort(), texts, all, missing: [] };
  // o.rowTexts が真のとき(ふだんのデータの状態)は、一覧の行ごとの文字を返す。点検用のデータの崩れた行が、ふだんの行か点検用の行かを見分けるため。
  if (o.rowTexts) out.rowTexts = [...new Set(vis.map(rowOf).filter(Boolean).map(r => flat(r).slice(0, 500)).filter(Boolean))].sort();
  if (o.glyphs) {
    // 文字を描いて、その画素を比べるため。
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g2 = cv.getContext('2d', { willReadFrequently: true });
    // 2 つの文字の描かれた形が同じかを、同じ大きさと位置で描いて比べるため。
    const pic = (ch, f) => { g2.clearRect(0, 0, 64, 64); g2.font = '40px ' + f; g2.fillText(ch, 4, 48); return g2.getImageData(0, 0, 64, 64).data.join(''); };
    const byFont = new Map();
    for (const e of vis) for (const t of own(e)) for (const ch of t.data) if (ch.trim() !== '') { const f = st(e).fontFamily; if (!byFont.has(f)) byFont.set(f, new Set()); byFont.get(f).add(ch); }
    const miss = new Set();
    for (const [f, chars] of byFont) { const ref = pic('͸', f); for (const ch of chars) if (pic(ch, f) === ref) miss.add(ch); }
    // 結果を実行ごとに同じ並びにするため。
    out.missing = [...miss].sort();
  }
  return out;
}

// 値なし(undefined)の項目を落とす。E2E の道具の browser.evaluate は、引数と戻り値に値なしがあると止まるため。
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// 親の class の違いで、同じ崩れが別の崩れに分かれないようにするため。
const strip = k => k.split(' > ').map((s, i, a) => (i === a.length - 1 ? s : s.replace(/\..*$/, ''))).join(' > ');
// レポートに出す場所の名前を、末尾の 3 つの要素に短くするため。
const name = k => k.split(' > ').slice(-3).join(' > ');
// 値が単語の途中で一致したのかを見分けるため。
const word = ch => ch !== undefined && /[\p{L}\p{N}._@+-]/u.test(ch);
const holds = (t, s) => { if (t !== '' && s.startsWith(t)) return true; if ([...s].length >= 4) return t.includes(s); for (let i = t.indexOf(s); i >= 0; i = t.indexOf(s, i + 1)) if (!word(t[i - 1]) && !word(t[i + s.length])) return true; return false; };
const commonKey = ks => { const parts = ks.map(k => k.split(' > ')); const out = []; for (let i = 0; parts.every(p => i < p.length && p[i] === parts[0][i]); i++) out.push(parts[0][i]); return out.join(' > '); };
// 測った結果が持つ点検する範囲を 1 つ返す。設定ごとに違うときは止める。
function scopeOf(facts, c) {
  const scopes = [...new Set([facts.scope, ...facts.runs.map(r => r.scope)].filter(str))];
  need(scopes.length <= 1, '設定ごとに点検する範囲が違う(' + scopes.join(' と ') + ')');
  return scopes[0] || (c && c.scope) || 'body';
}
// 絶対パスから、ファイルの名前だけを取るため。
const baseOf = p => String(p).split(/[\\/]/).pop();
// 画面の名前の最後の手がかり。対象のファイルの名前、ページのパスの末尾、URL の末尾の語かホストの順。
function fallbackName(c) {
  if (str(c.file)) return baseOf(c.file);
  if (str(c.page)) return baseOf(c.page);
  if (str(c.url)) { try { const u = new URL(c.url); return u.pathname.split('/').filter(Boolean).pop() || u.host; } catch (e) { return c.url; } }
  return '';
}
// 下書きに書く画面の名前。測る設定の name、測った結果の run の name、最後の手がかりの順。
function screenOf(facts, c) { return str(c.name) ? c.name : (facts.runs.find(r => str(r.name)) || {}).name || fallbackName(c); }
// 下書きに書く、画面の場所(URL、ページのパス、対象のファイルの名前)と、その呼び名。
function placeOf(facts, c) {
  if (str(c.url)) return { value: c.url, label: 'URL' };
  if (str(c.page)) return { value: c.page, label: 'ページのパス' };
  if (str(c.file)) return { value: baseOf(c.file), label: '対象のファイル' };
  return { value: screenOf(facts, c), label: '画面' };
}
const weightOf = kind => KINDS.find(k => k[0] === kind)[1];
const idx = (list, id) => list.findIndex(x => x.id === id);

// 測った結果から、崩れの一覧と、観点ごとの結果と、レポートの下書きを決める。ブラウザを使わない。
function decide(facts, doc, c) {
  // 描けない文字があるかを 1 回で見るため。
  const missing = [...new Set(facts.runs.flatMap(r => r.missing || []))].sort();
  if (missing.length) { const e = new Error('描けない文字: ' + missing.join(' ')); e.missing = missing; throw e; }
  const scope = scopeOf(facts, c);
  need(facts.runs.every(r => !r.noScope || ['empty', 'stop'].includes(r.state)), '点検する範囲 ' + scope + ' に当たる要素がない');
  const first = facts.runs.find(r => r.condition === 'normal' && r.state === 'sample');
  need(first && first.texts.length > 0 && first.errors.length === 0, 'ふだんのデータでも、ふだんの幅の画面に文字が描かれない' + (first && first.errors.length ? '(' + first.errors[0] + ')' : ''));
  const probeRows = new Set(doc.values.filter(v => v.state === 'worst' && v.search.length).map(v => v.row));
  const w = facts.runs.find(r => r.condition === 'normal' && r.state === 'worst');
  const bad = facts.runs.find(r => r.state === 'worst' && r.errors.length);
  need(w && !bad && (probeRows.size ? w.rowsFound > 0 : w.texts.length > 0), '点検用のデータの画面が描かれない' + (bad ? '(' + bad.errors[0] + ')' : '(点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない)'));
  if (facts.db) {
    const rejRows = new Set((facts.rejected || []).filter(r => r.state === 'worst').map(r => r.row));
    // 点検用の値の大半が画面に出ないまま、崩れを決めないため。
    need(rejRows.size * 2 <= doc.sets.worst.length, 'DB が、入れた点検用の行の半分を超える ' + rejRows.size + ' 行を受け付けなかった');
    const can = [...probeRows].filter(r => !rejRows.has(r)).length;
    // 点検用の値の大半が画面に描かれないまま、崩れを決めないため。
    need(w.rowsFound * 2 >= can, '画面に出た点検用の行が、入れた行の半分より少ない(' + w.rowsFound + ' 行 / ' + can + ' 行)');
  }
  let occs = [];
  for (const r of facts.runs) {
    if (r.state === 'stop' && r.errors.length) occs.push({ kind: '処理が止まる', key: 'ページ', cond: r.condition, state: r.state, texts: [], locs: [[]], has: true, container: null, error: r.errors[0] });
    for (const h of r.hits) occs.push(Object.assign({}, h, { cond: r.condition, state: r.state }));
    const base = r.state !== 'sample' && r.shapes && facts.runs.find(x => x.condition === r.condition && x.state === 'sample');
    if (base && base.shapes) for (const [k, v] of Object.entries(r.shapes)) {
      const b = base.shapes[k];
      // 文字の長い値に押されて、飾りやアイコンの幅だけが縮んだ崩れを見つけ、画面の外でも赤い枠を付けられるようにするため。
      if (b && v.w < b.w * 0.75 && Math.abs(v.h - b.h) <= b.h * 0.1) occs.push({ kind: 'つぶれる', key: k, cond: r.condition, state: r.state, texts: [], rows: v.row ? [v.row] : [], locs: [v.loc], off: !!r.width && v.left >= r.width - 1, has: true, container: null, amt: b.w - v.w });
    }
  }
  if (doc.values.some(v => v.state === 'worst' && v.viewpoint === '値がない')) {
    // 要素の文字に、読める文字があるかを見るため。
    const WORD = /[\p{L}\p{N}]/u;
    const known = doc.values.filter(v => v.state === 'worst' && v.viewpoint !== '値がない').flatMap(v => v.search).filter(x => x.trim() !== '');
    const split = x => [x.slice(0, x.indexOf('\t')), x.slice(x.indexOf('\t') + 1)];
    for (const r of facts.runs.filter(x => x.state === 'worst')) {
      const s = facts.runs.find(x => x.condition === r.condition && x.state === 'sample');
      if (!s) continue;
      const had = new Set(s.texts.map(split).filter(([, t]) => WORD.test(t)).map(([k]) => k));
      const got = new Set(r.hits.filter(h => h.kind === '値がないときの文字').map(h => h.key));
      const left = new Map();
      for (const [k, t] of r.texts.map(split)) { if (!had.has(k) || got.has(k) || WORD.test(t) || known.some(v => t.includes(v))) continue; left.set(k, [...(left.get(k) || []), t]); }
      for (const [k, ts] of left) occs.push({ kind: '値がないときの文字', key: k, cond: r.condition, state: 'worst', texts: ts, locs: [(r.all || {})[k] || []], has: true, container: null });
    }
  }
  for (const cond of CONDITIONS.map(x => x.id)) {
    const s = facts.runs.find(r => r.condition === cond && r.state === 'sample'), e = facts.runs.find(r => r.condition === cond && r.state === 'empty');
    if (!s || !e) continue;
    const keysOf = r => new Set(r.texts.map(x => x.split('\t')[0])), ek = keysOf(e);
    const page = s.pageTexts && e.pageTexts;
    const gone = [...keysOf(s)].filter(k => !ek.has(k)), added = page ? e.pageTexts.filter(x => !s.pageTexts.includes(x)) : e.texts.filter(x => !s.texts.includes(x));
    if (!gone.length || added.length) continue;
    let k = commonKey(gone);
    while (k.includes(' > ') && !(k in e.all)) k = k.slice(0, k.lastIndexOf(' > '));
    occs.push({ kind: '何も出ない', key: k, cond, state: 'empty', texts: [], locs: [e.all[k] || []], has: true, container: null });
  }
  for (const cond of CONDITIONS.map(x => x.id)) {
    const s = facts.runs.find(r => r.condition === cond && r.state === 'sample');
    const base = new Set(s ? s.crossing : []);
    if (!base.size) continue;
    for (const o of occs) if (o.cond === cond && o.kind === '画面の外に出る' && base.has(o.key)) Object.assign(o, { key: 'ページ', locs: [[]], texts: [], boxes: [], rowAmts: [] });
  }
  const boxOf = new Map();
  for (const o of occs) if (o.container && !boxOf.has(o.key)) boxOf.set(o.key, [o.container, o.containerLoc]);
  for (const o of occs) if (!o.container && boxOf.has(o.key)) [o.container, o.containerLoc] = boxOf.get(o.key);
  const condsOf = new Map();
  for (const o of occs) { const k = o.kind + '\n' + o.key; if (!condsOf.has(k)) condsOf.set(k, new Set()); condsOf.get(k).add(o.cond); }
  const onlyText = occs.filter(o => o.key !== 'ページ' && o.container && [...condsOf.get(o.kind + '\n' + o.key)].every(x => x === 'text'));
  const pick = new Map();
  for (const o of onlyText) { const k = o.container; const now = pick.get(k); if (!now || KINDS.findIndex(x => x[0] === o.kind) < KINDS.findIndex(x => x[0] === now)) pick.set(k, o.kind); }
  for (const o of onlyText) Object.assign(o, { kind: pick.get(o.container), origKey: o.key, key: o.container });

  const groups = new Map();
  for (const o of occs) { const k = o.kind + '\n' + (o.key === 'ページ' ? 'ページ' : strip(o.key)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
  const breaks = [];
  for (const list of groups.values()) {
    const runs = new Map();
    for (const o of list) { const r = o.cond + '/' + o.state; if (!runs.has(r)) runs.set(r, new Set()); runs.get(r).add(o.key); }
    const split = [...runs.values()].some(s => s.size > 1);
    const parts = new Map();
    for (const o of list) { const k = split ? o.key : 'one'; if (!parts.has(k)) parts.set(k, []); parts.get(k).push(o); }
    for (const p of parts.values()) breaks.push(p);
  }
  // 記録を条件の順、状態の順に並べるため。
  const order = o => idx(CONDITIONS, o.cond) * 10 + idx(STATES, o.state);
  const photoOrder = ['worst', 'empty', 'one', 'many', 'stop', 'sample'];
  const out = breaks.map(list => {
    // 実行ごとに同じ順で示すため。
    list.sort((a, b) => order(a) - order(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    // 崩れの種類と場所を 1 つに決めるため。
    const kind = list[0].kind, key = list.map(o => o.key).sort()[0];
    const layout = list.every(o => list.some(x => x.cond === o.cond && x.state === 'sample'));
    let weight = weightOf(kind);
    if (kind === '切れる' && list.every(o => !o.has)) weight = '気になる';
    // 赤い枠が画面の中に入る写真を先に選び、なければ横へスクロールして撮る写真を選ぶため。
    const seen = o => !o.locs.some(l => l.length) ? 2 : o.off ? 1 : 0;
    // 崩れがよく見え、赤い枠が入る 1 枚をレポートに使うため。
    const shot = [...list].sort((a, b) => seen(a) - seen(b) || photoOrder.indexOf(a.state) - photoOrder.indexOf(b.state) || idx(CONDITIONS, a.cond) - idx(CONDITIONS, b.cond))[0];
    return { kind, key, name: key === 'ページ' ? 'ページ' : name(key), weight, layout, occs: list, shot: shot.state === 'sample' ? Object.assign({}, shot, { state: 'worst' }) : shot, values: [] };
  });
  // レポートで重い崩れから示すため。
  out.sort((a, b) => WEIGHTS.indexOf(a.weight) - WEIGHTS.indexOf(b.weight) || KINDS.findIndex(k => k[0] === a.kind) - KINDS.findIndex(k => k[0] === b.kind) || order(a.occs[0]) - order(b.occs[0]) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  // ふだんの状態からある見た目: ふだんのデータのふだんの幅で出て、ほかのすべての記録が、同じ条件のふだんのデータの同じ要素の同じ場所(縦横 1px の中)の崩れと同じもの。入れた値の崩れに数えず、レポートの別の節に載せる。
  const sameBox = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 1);
  const asSample = (o, list) => list.some(s => s.state === 'sample' && s.cond === o.cond && s.key === o.key && (o.boxes || []).every(x => (s.boxes || []).some(y => sameBox(x, y))));
  const base = out.filter(b => b.occs.some(o => o.state === 'sample' && o.cond === 'normal') && b.occs.every(o => o.state === 'sample' || asSample(o, b.occs)));
  for (const b of base) out.splice(out.indexOf(b), 1);

  const vp = id => VIEWPOINTS.find(v => v.id === id);
  const rejected = (facts.rejected || []).filter(r => r.state !== 'many');
  const rejectOf = v => rejected.find(r => r.viewpoint === v.viewpoint && r.item === v.item && (r.row === undefined || r.row === v.row));
  const values = doc.values.map((v, i) => Object.assign({ i }, v));
  for (const v of values) { const r = rejectOf(v); if (r) { v.rejected = r.reason; if (r.unmakeable) v.unmade = true; } }
  // 崩れた行の文字から、その行に入れた点検用の値を返す。値の文字を持つ行は、その行の値。値の文字を持たず、同じ条件のふだんのデータのどの行とも違う行は、値の文字を持たない点検用の行(値がない行)の値。
  const live = values.filter(v => v.state === 'worst' && !v.rejected);
  const rowNos = [...new Set(live.map(v => v.row))];
  const bare = rowNos.filter(i => live.filter(v => v.row === i).every(v => !v.search.length));
  const rowValues = (t, cond) => {
    // 一意の項目の列の値の末尾 4 文字を行ごとの番号に置き換えた行も、どの点検用の行かを行の文字で決めるため。
    const hit = rowNos.filter(i => live.some(v => v.row === i && v.search.some(s => holds(t, s) || ([...s].length >= 8 && holds(t, [...s].slice(0, -4).join(''))))));
    if (hit.length) return live.filter(v => hit.includes(v.row));
    const sr = (facts.runs.find(r => r.condition === cond && r.state === 'sample') || {}).rowTexts;
    return Array.isArray(sr) && !sr.includes(t) ? live.filter(v => bare.includes(v.row)) : [];
  };
  // ふだんのデータでも同じ条件で出る崩れでも、点検用のデータで、同じ条件のふだんのデータより 1px を超えて大きく崩れた行が点検用の行なら、値によらない崩れにせず、その行の値の崩れにする。
  for (const b of out) {
    if (!b.layout) continue;
    const got = [];
    for (const o of b.occs.filter(x => x.state === 'worst')) {
      const top = Math.max(...b.occs.filter(s => s.state === 'sample' && s.cond === o.cond).map(s => s.amt || 0));
      for (const [t, amt] of o.rowAmts || []) if (amt > top + 1) for (const v of rowValues(t, o.cond)) if (!got.includes(v)) got.push(v);
    }
    if (!got.length) continue;
    // 値がほかの崩れに付いたときも、直すところには、その行に入れた値として出す。
    b.layout = false; b.sameRow = got; b.fromRows = true;
    for (const v of got) if (!v.at) { v.at = b; b.values.push(v); if (v.search.length && !b.occs.some(o => o.texts.some(t => v.search.some(s => holds(t, s) && t.includes(s))))) v.byRow = true; }
  }
  for (const v of values) {
    if (v.rejected || v.at) continue;
    const inState = b => !b.layout && b.occs.some(o => o.state === v.state);
    let b;
    const own = x => x.occs.filter(o => o.state === 'worst' && !x.occs.some(y => y.state === 'sample' && y.cond === o.cond));
    if (v.state === 'worst' && v.search.length) {
      b = out.find(x => inState(x) && vp(v.viewpoint).kinds.includes(x.kind) && own(x).some(o => o.texts.some(t => v.search.some(s => holds(t, s)))));
      if (b && !own(b).some(o => o.texts.some(t => v.search.some(s => holds(t, s) && t.includes(s))))) v.byRow = true;
    }
    else if (v.state === 'worst') b = out.find(x => inState(x) && vp(v.viewpoint).kinds.filter(k => !SHAPE.includes(k)).includes(x.kind));
    else b = out.find(x => !x.layout && x.occs.some(o => o.state === v.state && !x.occs.some(w => w.state === 'worst' && w.cond === o.cond)));
    if (b) { b.values.push(v); v.at = b; }
  }
  for (const b of out) {
    if (b.layout || b.values.length || b.fromRows) continue;
    const mine = b.occs.filter(o => o.state === 'worst' && !b.occs.some(y => y.state === 'sample' && y.cond === o.cond));
    // 値の文字を持たない点検用の行(値がない行)で崩れたときは、その行の値を付ける。
    for (const o of mine) for (const [t] of o.rowAmts || []) for (const v of rowValues(t, o.cond).filter(x => !x.search.length)) if (!v.at) { v.at = b; b.values.push(v); }
    if (b.values.length) continue;
    const rowTexts = mine.flatMap(o => o.rows || []);
    b.sameRow = values.filter(v => v.state === 'worst' && v.search.length && !v.rejected && rowTexts.some(t => v.search.some(x => holds(t, x))));
    if (b.kind === '誤った文字') for (const v of b.sameRow) if (!v.at && vp(v.viewpoint).kinds.includes('誤った文字')) { v.at = b; v.byRow = true; b.values.push(v); }
  }
  for (const b of out) {
    if (b.layout) { b.viewpoint = '画面の条件'; continue; }
    const only = ['empty', 'one', 'many', 'stop'].find(st => b.occs.some(o => o.state === st));
    const byKind = () => VIEWPOINTS.find(p => p.id !== '画面の条件' && p.kinds.includes(b.kind)) || VIEWPOINTS[VIEWPOINTS.length - 1];
    if (!b.occs.some(o => o.state === 'worst') && only) { const p = VIEWPOINTS.find(p => values.some(v => v.viewpoint === p.id && v.state === only)); b.viewpoint = (p || byKind()).id; continue; }
    const own = (b.values.length || !b.fromRows ? b.values : b.sameRow).find(v => vp(v.viewpoint).kinds.includes(b.kind));
    const states = new Set(b.occs.map(o => o.state));
    const near = VIEWPOINTS.find(p => p.id !== '画面の条件' && p.kinds.includes(b.kind) && values.some(v => v.viewpoint === p.id && states.has(v.state)));
    b.viewpoint = own ? own.viewpoint : near ? near.id : VIEWPOINTS.find(p => p.kinds.includes(b.kind)).id;
  }
  const place = placeOf(facts, c);
  const fixes = out.filter(b => b.weight !== '決める'), decisions = out.filter(b => b.weight === '決める');
  fixes.forEach((b, i) => { b.no = i + 1; });
  decisions.forEach((b, i) => { b.no = i + 1; });
  const ref = b => (b.weight === '決める' ? '決めてほしいこと ' : '直すところ ') + b.no;
  const limit = manyLimit(facts, doc);
  const views = VIEWPOINTS.map(p => {
    const mine = values.filter(v => v.viewpoint === p.id);
    const f = fixes.filter(b => b.viewpoint === p.id), d = decisions.filter(b => b.viewpoint === p.id);
    const elsewhere = [...new Set(mine.filter(v => v.at && v.at.viewpoint !== p.id && p.kinds.includes(v.at.kind)).map(v => v.at))];
    const rej = mine.filter(v => v.rejected);
    let result, answer;
    if (f.length) { result = { kind: '直す', n: f.length }; answer = '直すところが ' + f.length + ' 件見つかりました。'; }
    else if (d.length) { result = { kind: '決める', n: d.length }; answer = '決めてほしいことが ' + d.length + ' 件あります。'; }
    else if (elsewhere.length) { result = { kind: '別の観点に記載', n: elsewhere.length }; answer = 'この観点の値で起きた崩れは、' + elsewhere.map(ref).join('、') + ' に載せています。'; }
    else if (p.id !== '画面の条件' && (!mine.length || rej.length === mine.length)) { result = { kind: '対象外', n: rej.length }; answer = !rej.length ? 'この画面には、この観点で値を入れる項目がありません。' : rej.every(v => v.unmade) ? rej[0].rejected + '。' : 'この観点の値は、テスト用の DB に入らないため、画面に出ていません(' + rej[0].rejected + ')。'; }
    else { result = { kind: '問題なし', n: 0 }; answer = p.ok; }
    let shownValues = mine.filter(v => !v.rejected).map(v => ({ item: v.item, label: v.label }));
    // 1,000 件の状態で、画面に出た行が入れた行より少ないときは、上限そのものを崩れにせず、点検の範囲の事実として、理由を書く。画面に出た行の数は、描き終わるまでの待ちで実行ごとに変わるので、書かない。問題なしにはしない。
    if (p.id === '1,000 件' && limit) {
      shownValues = [{ item: '入れた ' + limit.inserted.toLocaleString('ja-JP') + ' 件のうち', label: '一度に出す数の上限までを画面に出した' }];
      const note = 'この画面は、' + LIMIT_REASON + 'ため、入れた ' + limit.inserted.toLocaleString('ja-JP') + ' 件のすべては画面に出ませんでした。';
      if (result.kind === '問題なし') { result = { kind: '一部だけ点検', n: 0 }; answer = note + '画面に出た行では、形は保たれました。'; } else answer += note;
    }
    return { id: p.id, label: p.label, question: p.question, result, answer, values: shownValues, rejected: rej.map(v => ({ item: v.item, label: v.label, reason: v.unmade ? '測っていない' : 'DB に入らない値(' + v.rejected + ')' })), fixes: f.map(b => b.no), decisions: d.map(b => b.no) };
  });
  const labelOf = (list, id) => list.find(x => x.id === id).label;
  const sampleAt = b => { const sr = facts.runs.find(r => r.condition === b.shot.cond && r.state === 'sample'), k = b.shot.origKey || b.shot.key; return sr && sr.all && k !== 'ページ' && sr.all[k] ? [sr.all[k]] : []; };
  // 測った事実。画面の文字による呼び名 label、崩れの向き direction(切れるは右、下、右と下。枠の外に出るは横、縦、横と縦。この 2 つの種類では null にしない)、横と縦の量 x と y(px)、箱の大きさ box、隠れた文字 hidden(全文 full と見えている所 visible の組。切れるときだけ。3 件まで)を持つ。
  const measuredOf = b => {
    const here = b.occs.filter(o => o.cond === b.shot.cond && o.state === b.shot.state);
    const top = here.slice().sort((x, y) => (y.amt || 0) - (x.amt || 0))[0] || b.shot;
    const box = (top.boxes || [])[0];
    const words = [...new Set(here.flatMap(o => o.texts || []).map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean))];
    const amt = Math.round(top.amt || 0);
    // 量の x(横、右)と y(縦、下)。切れる崩れと枠の外に出る崩れは、測った 2 つの量を使い、測れていないときは、量 amt を x に置く。
    const xy = top.cutXY ? [Math.round(top.cutXY[0]), Math.round(top.cutXY[1])] : DIRECTIONS[b.kind] ? [amt, 0] : ['画面の外に出る', 'つぶれる'].includes(b.kind) ? [amt, 0] : [0, 0];
    const direction = directionOf(b.kind, xy[0], xy[1]);
    const hidden = b.kind === '切れる' ? [...new Map(here.flatMap(o => o.clips || []).map(c => [c.full, c])).values()].slice(0, 3).map(c => ({ full: c.full, visible: c.visible })) : [];
    return { label: words[0] ? words[0].slice(0, 20) : null, direction, x: xy[0], y: xy[1], box: box ? { w: box[2], h: box[3] } : null, hidden };
  };
  const actualOf = b => {
    const shown = [...new Set(b.occs.flatMap(o => o.texts).map(t => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 3);
    const where = labelOf(STATES, b.shot.state) + 'の画面(' + labelOf(CONDITIONS, b.shot.cond) + ')';
    return shown.length ? where + 'に、' + shown.map(t => '「' + t + '」').join('、') + 'と出る。' : where + 'に、値がないときの文字が出る。';
  };
  // 写真の赤い枠の要素の記録(崩れの向き、量、箱の大きさ、隠れた文字、画面の文字による呼び名)だけから、測った事実を決める。
  const item = b => ({
    no: b.no, weight: b.weight, kind: b.kind, viewpoint: b.viewpoint, viewpointLabel: vp(b.viewpoint).label, place: b.name,
    conditions: [...new Set(b.occs.map(o => labelOf(CONDITIONS, o.cond)))], states: [...new Set(b.occs.map(o => labelOf(STATES, o.state)))],
    values: b.layout ? [] : b.values.length ? b.values.map(v => Object.assign({ item: v.item, label: v.label }, v.byRow ? { sameRow: true } : {})) : (b.sameRow || []).map(v => ({ item: v.item, label: v.label, sameRow: true })),
    photo: { condition: b.shot.cond, state: b.shot.state, conditionLabel: labelOf(CONDITIONS, b.shot.cond), stateLabel: labelOf(STATES, b.shot.state), frames: b.key === 'ページ' || b.kind === '何も出ない' ? [] : b.shot.locs.slice(0, 3), sampleFrames: sampleAt(b) },
  });
  const okValues = views.filter(v => v.result.kind === '問題なし').reduce((n, v) => n + v.values.length, 0);
  const byValue = fixes.filter(b => !b.layout).length, byLayout = fixes.length - byValue;
  const baseline = base.map(b => ({ kind: b.kind, place: b.name, conditions: [...new Set(b.occs.map(o => labelOf(CONDITIONS, o.cond)))], texts: [...new Set(b.occs.flatMap(o => o.texts).map(t => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 3) }));
  // 0 件、1 件、1,000 件のうち、作れない状態(値が unmakeable を持つ)と、作って測った状態の名前。
  const unmade = ['empty', 'one', 'many'].filter(s => values.some(v => v.state === s && v.unmade)).map(s => labelOf(STATES, s));
  const madeStates = ['empty', 'one', 'many'].filter(s => facts.runs.some(r => r.state === s) && !unmade.includes(labelOf(STATES, s))).map(s => labelOf(STATES, s));
  return {
    name: screenOf(facts, c), target: place.value, targetLabel: place.label, scope, width: { actual: c.actualWidth, max: c.maxWidth },
    conditions: CONDITIONS.map(x => ({ id: x.id, label: x.label, fixes: fixes.filter(b => b.occs.some(o => o.cond === x.id)).length })),
    counts: { fixes: fixes.length, byValue, byLayout, decisions: decisions.length, okValues },
    conclusion: '直すところが ' + fixes.length + ' 件見つかりました。入れた値で起きる崩れが ' + byValue + ' 件、値によらず画面の作りで起きる崩れが ' + byLayout + ' 件です。決めてほしいことは ' + decisions.length + ' 件です。' + (baseline.length ? 'このほかに、ふだんのデータでも同じ所に同じ形で出る、ふだんの状態からある見た目が ' + baseline.length + ' 件あり、直すところとは別に載せています。' : ''),
    data: Object.assign({ worstRows: doc.sets.worst.length, stopRows: doc.sets.stop.length }, unmade.length ? { made: madeStates, unmade } : {}, limit ? { limit: Object.assign({ state: '1,000 件', reason: LIMIT_REASON }, limit) } : {}),
    viewpoints: views,
    baseline,
    // 直すところの AI が書く欄は trouble、form、fix、where の 4 つ。題 title と本来の表示 expected は check-report.js が組み立て、measured、actual、titleHead、expectedHead、forms は、ここでスクリプトが書く。
    fixes: fixes.map(b => {
      const measured = measuredOf(b), titleHead = titleHeadOf(measured, b.name);
      return Object.assign(item(b), { measured, titleHead, expectedHead: expectedHeadOf(titleHead), forms: formsOf(b.kind), actual: measuredActualOf({ kind: b.kind, stateLabel: labelOf(STATES, b.shot.state), conditionLabel: labelOf(CONDITIONS, b.shot.cond), measured }), trouble: '', form: '', title: '', expected: '', frameLabel: '', fix: '', where: '' });
    }),
    decisions: decisions.map(b => Object.assign(item(b), { title: '', expected: '', actual: actualOf(b), candidates: '', recommend: '' })),
  };
}

function serve(root) {
  const top = fs.realpathSync(root);
  return new Promise((ok, ng) => {
    const server = http.createServer((req, res) => {
      let file;
      try { file = path.join(top, decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)); } catch (e) { res.writeHead(400); res.end(); return; }
      if (file !== top && !file.startsWith(top + path.sep)) { res.writeHead(403); res.end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, body) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(body);
      });
    });
    server.on('error', ng);
    server.listen(0, '127.0.0.1', () => ok(server));
  });
}

function pageUrl(base, state) { const u = new URL(base); u.searchParams.set('data', state); return u.href; }

async function prepare(page, cond) {
  await page.evaluate(css => { const st = document.createElement('style'); st.setAttribute('data-worst-case-still', ''); st.textContent = css; document.head.appendChild(st); }, conditionCss(cond));
  // px で決めた文字も含めて、すべての文字を 2 倍にするため。
  if (cond === 'text') await page.evaluate(() => { const all = [document.documentElement, ...document.documentElement.querySelectorAll('*')]; const size = all.map(e => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => e.style.setProperty('font-size', size[i] * 2 + 'px', 'important')); });
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
}

// API の道の、行の配列の場所を決める。応答の中の、オブジェクトの配列のうち、いちばん長いもの(同じ長さなら道の名前の順で最初)の道を返す。応答そのものが配列なら空の文字列、なければ null。
function findRows(json) {
  const found = [];
  const walk = (v, p) => {
    if (Array.isArray(v)) { if (v.length && v.every(x => x && typeof x === 'object' && !Array.isArray(x))) found.push([p, v.length]); return; }
    if (v && typeof v === 'object') for (const k of Object.keys(v)) if (!k.includes('.')) walk(v[k], p ? p + '.' + k : k);
  };
  walk(json, '');
  // 行の配列が 2 つ以上あるときに、いつも同じ 1 つを選ぶため。
  found.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return found.length ? found[0][0] : null;
}

// 応答の中の rowsPath の行の配列を、rows の各行を「本当の最初の行に、その行の値を重ねたもの」にした配列に替えて返す。配列がないときは null。rows の行が持たない最上位の項目のうち、名前が id か _id か、小文字のあとの Id(userId、fieldId)で終わる数と文字列の項目(valid や paid は対象にしない)は、行ごとに違う値にする(数は、本当の行のその項目の最大の値の次から 1 ずつ、文字列は元の値に -wc<行の番号> を付ける)。React の key が重ならないようにするため。
function replaceRows(json, rowsPath, rows) {
  const keys = rowsPath === '' ? [] : rowsPath.split('.');
  const holder = keys.slice(0, -1).reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), json);
  const real = keys.length ? (holder && typeof holder === 'object' ? holder[keys[keys.length - 1]] : undefined) : json;
  if (!Array.isArray(real)) return null;
  const first = real[0] && typeof real[0] === 'object' ? real[0] : {};
  // 画面に描かれない id が全行で同じ値になり、React の key が重なるのを防ぐため。
  const ids = Object.keys(first).filter(k => /^id$|_id$|[a-z]Id$/.test(k) && ['number', 'string'].includes(typeof first[k]));
  const top = k => Math.max(...real.filter(x => x && typeof x[k] === 'number').map(x => x[k]));
  const out = rows.map((r, i) => Object.assign({}, first, Object.fromEntries(ids.filter(k => !(k in r)).map(k => [k, typeof first[k] === 'number' ? top(k) + i + 1 : first[k] + '-wc' + (i + 1)])), r));
  if (!keys.length) return out;
  holder[keys[keys.length - 1]] = out;
  return json;
}

// api.path に当たる要求の応答を、状態の行に替えて返す道を、ページに付ける。替えられない応答は、そのまま返し、理由を errors に足す。
async function routeApi(page, api, rows, errors) {
  await page.route(u => u.pathname === api.path, async route => {
    try {
      const res = await route.fetch();
      let json = null;
      try { json = await res.json(); } catch (e) { json = null; }
      const out = json === null ? null : replaceRows(json, api.rows, rows);
      if (out === null) { errors.push(api.path + ' の応答に、行の配列(場所: ' + (api.rows === '' ? '応答そのもの' : api.rows) + ')がない'); await route.fulfill({ response: res }); return; }
      const headers = Object.fromEntries(Object.entries(res.headers()).filter(([k]) => !['content-length', 'content-encoding', 'transfer-encoding'].includes(k)));
      await route.fulfill({ status: res.status(), headers, body: JSON.stringify(out) });
    } catch (e) { await route.abort().catch(() => {}); }
  });
}

async function openPage(browser, c, base, cond, state, fn, sets) {
  const context = await browser.newContext(contextOptions(c, cond));
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message).split('\n')[0]));
    if (c.api) { need(sets && Array.isArray(sets[state]), 'values.json の sets に ' + state + ' の行の配列がない'); await routeApi(page, c.api, sets[state], errors); }
    const url = c.api ? base : pageUrl(base, state);
    // 開けないページで長く止まらないため。
    const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    need(!res || res.ok(), url + ' を開けない(HTTP ' + (res && res.status()) + ')');
    // あとから読み込むデータを待ちつつ、通信が続くページでも止まらないため。
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    need(!c.api || new URL(page.url()).pathname === new URL(base).pathname, 'ログインの状態で画面を開けない(' + page.url() + ' に移った)');
    await prepare(page, cond);
    return await fn(page, errors);
  } finally { await context.close(); }
}

async function withPages(c, fn) {
  let server = null, browser = null;
  try {
    need(!c.api || typeof c.api.rows === 'string', '測る設定に api.rows がない(--capture を先に実行する)');
    const sets = c.api ? JSON.parse(fs.readFileSync(c.values, 'utf8')).sets : undefined;
    let base = c.url;
    if (!str(base)) { server = await serve(c.root); base = 'http://127.0.0.1:' + server.address().port + '/' + c.page.split('/').map(encodeURIComponent).join('/'); }
    browser = await require(path.join(c.tools, 'node_modules', 'playwright')).chromium.launch({ headless: true });
    return await fn((cond, state, f) => openPage(browser, c, base, cond, state, f, sets));
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(r => server.close(r));
  }
}

// 点検用の行ごとの、値の文字の一覧を返す。行の順は、点検用の行の順(値の文字がない行は空の配列)。
function rowStrings(doc) {
  return doc.sets.worst.map((_, i) => doc.values.filter(v => v.state === 'worst' && v.row === i).flatMap(v => v.search));
}

// ブラウザの中で動く。画面の中の文字を持つ要素ごとに、body からの子の番号の並びと文字を返す。
function listTexts() {
  const SKIP = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'WBR'];
  const items = [];
  const walk = (e, path) => {
    if (SKIP.includes(e.tagName) || e.hasAttribute('data-worst-case-switch') || e.tagName.toLowerCase() === 'svg') return;
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0) {
      // 要素が自分で持つ文字の節だけを、空白をまとめた形で取るため。
      const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').replace(/[ \t\r\n]+/g, ' ').trim();
      if (t) items.push([path, t]);
    }
    [...e.children].forEach((k, i) => walk(k, path.concat(i)));
  };
  walk(document.body, []);
  return { items };
}

// ブラウザの中で動く。body からの子の番号の並びが指す要素(なければ、ある所まで)を、表の中なら外側の table まで上げ、セレクタにして返す。
function resolveScope(o) {
  const body = document.body;
  let e = body;
  for (const i of o.path) { const k = e.children[i]; if (!k) break; e = k; }
  const t = e.closest('table');
  if (t && body.contains(t)) e = t;
  if (e === document.documentElement) e = body;
  if (e === body) return 'body';
  if (e.id) { const s = '#' + CSS.escape(e.id); if (document.querySelectorAll(s).length === 1) return s; }
  const p = [];
  let top = body, x = e;
  for (; x !== body; x = x.parentElement) {
    if (x !== e && x.id && document.querySelectorAll('#' + CSS.escape(x.id)).length === 1) { top = x; break; }
    p.unshift(x.tagName.toLowerCase() + ':nth-child(' + ([...x.parentElement.children].indexOf(x) + 1) + ')');
  }
  return (top === body ? 'body' : '#' + CSS.escape(top.id)) + ' > ' + p.join(' > ');
}

// 点検する範囲を決める。ふだんの幅で、ふだんのデータと点検用のデータの 2 つのページを開き、点検用の行の値の文字を持つ要素と、2 つのページで文字が違う要素を、すべて含むいちばん内側の要素を範囲にする。
async function decideScope(visit, probes, conditions, rejectedRows) {
  const cond = !conditions || conditions.includes('normal') ? 'normal' : conditions[0];
  const base = (await visit(cond, 'sample', async page => page.evaluate(listTexts))).items;
  return visit(cond, 'worst', async (page, errors) => {
    const items = (await page.evaluate(listTexts)).items;
    const live = probes.filter((g, i) => g.length && !rejectedRows().has(i)).flat();
    const A = items.filter(([, t]) => live.some(s => holds(t, s))).map(x => x[0]);
    if (!A.length) { const e = new Error('点検用のデータの画面が描かれない' + (errors.length ? '(' + errors[0] + ')' : '(点検用の行の値の文字が、ふだんの幅の画面に 1 つも出ていない)')); if (!errors.length) Object.assign(e, { tag: 'not-shown', detail: { state: 'worst', condition: cond } }); throw e; }
    const sm = new Map(base.map(([p, t]) => [p.join('/'), t])), wm = new Map(items.map(([p, t]) => [p.join('/'), t]));
    const B = [...wm].filter(([k, t]) => sm.get(k) !== t).concat([...sm].filter(([k]) => !wm.has(k))).map(([k]) => (k === '' ? [] : k.split('/').map(Number)));
    const all = [...A, ...B];
    const path = [];
    for (let i = 0; all.every(p => i < p.length && p[i] === all[0][i]); i++) path.push(all[0][i]);
    return page.evaluate(resolveScope, { path });
  });
}

// ブラウザの中で動く。最初の <h1> の中の子要素の文字の並びと、o.diff の番号の子要素を空にした <h1> の中身と、ページの <title> の文字を返す。o.text が真なら、画面に見えている文字 text も返す。
function headingOf(o) {
  // 対象のファイルの title 属性の文字が、画面に見えているかを確かめるため。
  const text = o.text ? { text: (document.body.innerText || '').replace(/\s+/g, ' ') } : {};
  const h = document.querySelector('h1');
  if (!h) return Object.assign({ kids: [], html: '', title: document.title || '' }, text);
  const c = h.cloneNode(true), els = [...c.querySelectorAll('*')];
  for (const i of o.diff || []) if (els[i]) els[i].textContent = '';
  return Object.assign({ kids: [...h.querySelectorAll('*')].map(e => e.textContent), html: c.innerHTML, title: document.title || '' }, text);
}

// 対象のファイルの中の、引用符で囲んだ固定の文字列の属性 title="…" の文字を、ファイルに出る順に返す。ファイルが絶対パスでないか読めないときは空の配列。
function titleAttrs(file) {
  if (!str(file) || !path.isAbsolute(file)) return [];
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return []; }
  // 画面に出る固定の見出しだけを使うため。
  return [...text.matchAll(/(?<![\w-])title=(?:"([^"{}<>\n]+)"|'([^'{}<>\n]+)')/g)].map(m => (m[1] || m[2]).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// 画面の名前を、測るときに開いた画面(ふだんの幅、ふだんのデータ)から決める。順は、1) 最初の <h1> の文字(ふだんのデータと点検用のデータの状態で文字が違う子要素は、それを含む括弧ごと除く)、2) 対象のファイル c.file の中の文字列の属性 title="…" のうち、文字が開いた画面に見えている最初のもの、3) 開いた画面の <title>、4) 対象のファイルの名前などの最後の手がかり。
async function nameWith(c, visit, conditions) {
  const cond = !conditions || conditions.includes('normal') ? 'normal' : conditions[0];
  const get = (state, o) => visit(cond, state, async page => page.evaluate(headingOf, o));
  const a = await get('sample', { text: true });
  if (a.html !== '') {
    const b = await get('worst', {});
    const diff = [];
    for (let i = 0; i < Math.max(a.kids.length, b.kids.length); i++) if (a.kids[i] !== b.kids[i]) diff.push(i);
    const h = await get('sample', { diff });
    const t = screenName('<h1>' + h.html + '</h1>', '');
    if (t) return t;
  }
  const seen = titleAttrs(c.file).find(t => a.text.includes(t));
  if (seen) return seen;
  // どれも見つからない画面にも名前を付け、title の文字の中の山括弧をタグと読ませないため。
  return screenName('<title>' + String(a.title).replace(/</g, '&lt;') + '</title>', fallbackName(c));
}

// ブラウザの中で動く。点検する範囲の見える列の見出し(th と role=columnheader の要素)の文字を、重ならずに出る順に返す。
function listHeadings(o) {
  const root = o.scope ? document.querySelector(o.scope) : document.body;
  if (!root) return [];
  const els = [root, ...root.querySelectorAll('*')].filter(e => e.matches('th, [role="columnheader"]'));
  const shown = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  // 見出しの文字を items.json の label と同じ形で比べるため。
  return [...new Set(els.filter(shown).map(e => (e.textContent || '').replace(/[ \t\r\n]+/g, ' ').trim()).filter(Boolean))];
}
// 項目の型の一覧 items.json の、画面に出す名前 label の一覧と、項目にしない見出し others の text の一覧。ファイルがないか読めないときは undefined。
function readLabels(outDir) {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(outDir, 'items.json'), 'utf8'));
    // 項目にしない見出しを、画面にあっても止まらない見出しとして扱うため。
    const others = Array.isArray(d.others) ? d.others.map(o => String(o.text).replace(/\s+/g, ' ').trim()) : [];
    // 見出しと同じ形の文字で比べるため。
    return Array.isArray(d.items) ? d.items.map(it => String(it.label).replace(/\s+/g, ' ').trim()).concat(others) : undefined;
  } catch (e) { return undefined; }
}

// 5 つの条件と 6 つのデータの状態の 30 通りで開いたページを測る。c.name がなければ、nameWith で画面の名前を決め、各 run の name に書く。visit は、条件と状態のページを開き、渡した関数を呼ぶ。
// opt.conditions は測る条件の名前の配列(なければ 5 つ)、opt.rows は rowStrings の戻り値、opt.rejected は DB が受け付けなかった行の配列(visit が足していく)、opt.labels は項目の画面に出す名前の一覧(なければ c.outDir の items.json)。c.scope がなければ、点検する範囲を決める。
// 点検する範囲の見える列の見出しに、labels にないものがあれば、「止まる: 項目にない見出し <一覧>」の Error(stop が true)を投げる。
async function measureWith(c, visit, opt) {
  const { conditions, rows = [], rejected = [] } = opt || {};
  const runs = [];
  const probes = rows.filter(g => g.length);
  const rejectedRows = () => new Set(rejected.filter(r => r.state === 'worst').map(r => r.row));
  const scope = str(c.scope) ? c.scope : rows.length ? await decideScope(visit, rows, conditions, rejectedRows) : 'body';
  const labels = (opt && opt.labels) || (str(c.outDir) ? readLabels(c.outDir) : undefined);
  if (labels) {
    const cond = !conditions || conditions.includes('normal') ? 'normal' : conditions[0];
    const heads = await visit(cond, 'sample', async page => page.evaluate(listHeadings, clean({ scope })));
    const lost = heads.filter(h => !labels.includes(h));
    if (lost.length) { const e = new Error('止まる: 項目にない見出し ' + lost.map(h => '「' + h + '」').join('、')); Object.assign(e, { stop: true, tag: 'unknown-headings', detail: { headings: lost, scope } }); throw e; }
  }
  const name = str(c.name) ? undefined : await nameWith(c, visit, conditions);
  for (const s of STATES) for (const k of CONDITIONS) {
    if (conditions && !conditions.includes(k.id)) continue;
    runs.push(await visit(k.id, s.id, async (page, errors) => Object.assign({ condition: k.id, state: s.id, errors: [...errors], scope }, name === undefined ? {} : { name }, await page.evaluate(collect, clean({ scope, glyphs: k.id === 'normal' && ['sample', 'worst'].includes(s.id), probes, pageTexts: ['sample', 'empty'].includes(s.id), rowTexts: s.id === 'sample' })))));
  }
  return runs;
}

// 一時フォルダの facts.json(DB に入れる道が 1 つの設定で測った結果)を読む。DB に入らなかった行は、重ねずに 1 つにする。
function readFacts(dir) {
  const file = path.join(dir, 'facts.json');
  need(fs.existsSync(file), dir + ' に facts.json がない');
  const f = JSON.parse(fs.readFileSync(file, 'utf8'));
  need(Array.isArray(f.runs), 'facts.json が runs の配列を持たない');
  const rejected = [...new Map((f.rejected || []).map(r => [JSON.stringify(r), r])).values()];
  const out = { runs: f.runs, rejected, db: Boolean(f.db) };
  const scope = scopeOf({ scope: undefined, runs: [...f.runs, { scope: f.scope }] }, null);
  if (f.runs.some(r => r.scope) || f.scope) out.scope = scope;
  return out;
}

// 見出しの中身の HTML から、中身が空の子要素(スクリプトが埋める所)を除く。それを含む括弧(半角と全角)の組は、括弧ごと除く。
function emptyChildless(html) {
  // スクリプトが埋める前の子要素を見つけるため。
  const EMPTY = /<([a-zA-Z][\w-]*)\b[^>]*>(?:\s|&nbsp;)*<\/\1\s*>/g, MARK = '\u0001';
  // 空の子要素を含む括弧を括弧ごと除くため。
  const GROUP = /[(（][^()（）\u0001]*\u0001[^()（）]*[)）]/g;
  let h = html;
  // 空の子要素を内側から順に見つけるため。
  for (let g = h.replace(EMPTY, MARK); g !== h; g = h.replace(EMPTY, MARK)) h = g;
  // 入れ子の括弧も除くため。
  for (let g = h.replace(GROUP, ''); g !== h; g = h.replace(GROUP, '')) h = g;
  // 括弧の外の空の子要素は、その要素だけを除くため。
  return h.replace(/\u0001/g, '');
}

// 対象のファイルの中身から、画面の名前を決める。いちばん上の見出し <h1> の文字、ないときは <title> の文字、どちらもないときは fallback。見出しの中の中身が空の子要素は、名前に入れない。
function screenName(text, fallback) {
  // h1 を先に、なければ title を探し、タグの中の改行を含む中身を取るため。
  for (const tag of ['h1', 'title']) for (const m of text.matchAll(new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'gi'))) {
    // スクリプトが埋める所を名前に入れないため。
    const t = emptyChildless(m[1]).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    if (t) return t;
  }
  return fallback;
}

// API の道で、ふだんの幅で url を開き、api.path に当たる最初の応答を api-sample.json に書き、行の配列の場所を measure.json の api.rows に書く。waitMs は、応答を待つ時間(ミリ秒)。
async function capture(file, waitMs = 15000) {
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(Object.assign({}, c), false);
  need(c.api && str(c.url), '測る設定に api がない(--config に --api を付けて書き直す)');
  const browser = await require(path.join(c.tools, 'node_modules', 'playwright')).chromium.launch({ headless: true });
  try {
    const context = await browser.newContext(contextOptions(c, 'normal'));
    const page = await context.newPage();
    let hit = null, wake = null;
    const got = new Promise(r => { wake = r; });
    page.on('response', r => { if (!hit && new URL(r.url()).pathname === c.api.path && r.request().method() !== 'OPTIONS') { hit = r; wake(); } });
    // 開けないページで長く止まらないため。
    const res = await page.goto(c.url, { waitUntil: 'load', timeout: 30000 });
    need(!res || res.ok(), c.url + ' を開けない(HTTP ' + (res && res.status()) + ')');
    // あとから読み込むデータを待ちつつ、通信が続くページでも止まらないため。
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    need(new URL(page.url()).pathname === new URL(c.url).pathname, 'ログインの状態で画面を開けない(' + page.url() + ' に移った)');
    let timer = null;
    if (!hit) await Promise.race([got, new Promise(r => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
    // 待つ時間をミリ秒から秒に直して伝えるため。
    need(hit, c.api.path + ' に当たる応答が ' + waitMs / 1000 + ' 秒で来ない');
    need(hit.ok(), c.api.path + ' の応答が HTTP ' + hit.status());
    let json = null;
    try { json = await hit.json(); } catch (e) { json = null; }
    need(json !== null, c.api.path + ' の応答が JSON でない');
    const rows = findRows(json);
    need(rows !== null, c.api.path + ' の応答に、オブジェクトの配列がない(行が 1 件もないときも含む)');
    const sample = path.join(c.outDir, 'api-sample.json');
    fs.writeFileSync(sample, JSON.stringify(json, null, 2) + '\n');
    c.api.rows = rows;
    fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
    return { sample: sample.split(path.sep).join('/'), rows };
  } finally { await browser.close(); }
}

// --config の引数から measure.json を書く。戻り値は終了コード。
async function writeConfig(argv) {
  const opt = {};
  // --config と書く先のパスの 2 つのあとから、名前と値の対を 2 つずつ読むため。
  for (let i = 2; i < argv.length; i += 2) {
    const k = argv[i];
    if (!['--url', '--page', '--root', '--db', '--file', '--api', '--storage-state', '--width', '--max-width'].includes(k) || argv[i + 1] === undefined || opt[k] !== undefined) { process.stderr.write(USAGE); return 2; }
    opt[k] = argv[i + 1];
  }
  if (argv.length < 2 || argv[1].startsWith('--') || !validModes(opt)) { process.stderr.write(USAGE); return 2; }
  return buildConfig(path.resolve(argv[1]), opt);
}

const validModes = opt => ['--url', '--page', '--db'].filter(k => opt[k] !== undefined).length === 1 && (opt['--page'] !== undefined) === (opt['--root'] !== undefined) && !(opt['--api'] !== undefined && opt['--url'] === undefined) && !(opt['--storage-state'] !== undefined && opt['--api'] === undefined) && !(opt['--file'] !== undefined && opt['--url'] === undefined);
const TARGET_KEYS = { url: '--url', page: '--page', root: '--root', db: '--db', file: '--file', api: '--api', storageState: '--storage-state', width: '--width', maxWidth: '--max-width', scope: '--scope' };

// --config-from の入力 target.json(項目は --config の引数と 1 対 1)から、--config と同じ測る設定を、target.json と同じフォルダに書く。戻り値は終了コード。
function configFrom(argv) {
  if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
  const file = path.resolve(argv[1]);
  const all = JSON.parse(fs.readFileSync(file, 'utf8'));
  need(all && typeof all === 'object' && !Array.isArray(all), 'target.json がオブジェクトでない');
  const t = all.measure;
  need(t && typeof t === 'object' && !Array.isArray(t), 'target.json が、測る設定の値を持つ measure のオブジェクトを持たない');
  const opt = {};
  if (typeof t.worstCaseHtml === 'string') {
    // 測るのは、切り替えを組み込んだ <書く先のパス>/<部品の名前>.worst-case.html。書く先のパスは同じフォルダの confirmed-input.json から読む(相対なら t.base が基準)。
    need(typeof t.base === 'string' && path.isAbsolute(t.base) && typeof t.root === 'string' && path.isAbsolute(t.root), 'target.json の measure が、worstCaseHtml と一緒に絶対パスの base と root を持たない');
    const ciFile = path.join(path.dirname(file), 'confirmed-input.json');
    need(fs.existsSync(ciFile), 'confirmed-input.json がない(' + ciFile + ')');
    const dest = JSON.parse(fs.readFileSync(ciFile, 'utf8'))['書く先のパス'];
    need(typeof dest === 'string' && dest !== '' && dest !== 'なし', 'confirmed-input.json の「書く先のパス」がない');
    const page = path.resolve(t.base, dest, t.worstCaseHtml);
    let root = path.resolve(t.root);
    while (path.relative(root, page).startsWith('..')) root = path.dirname(root);
    opt['--page'] = page; opt['--root'] = root;
  }
  for (const [k, v] of Object.entries(t)) {
    if (k === 'page' && opt['--page'] !== undefined) continue;
    if (k === 'root' && opt['--root'] !== undefined) continue;
    if (!Object.hasOwn(TARGET_KEYS, k)) continue;
    if (v === null || v === undefined) continue;
    need(typeof v === 'string' || Number.isInteger(v), 'target.json の「' + k + '」が文字列か整数でない');
    opt[TARGET_KEYS[k]] = String(v);
  }
  need(validModes(opt), 'target.json の項目の組が、--config の引数の組(url か page と root か db のどれか 1 つの道。api は url と、storageState は api と、file は url と一緒)でない');
  return buildConfig(path.dirname(file), opt);
}

// 測る設定 measure.json を dir に書く。opt は、--config の引数の名前(--url など)から値の文字列への組。戻り値は終了コード。
function buildConfig(dir, opt) {
  need(fs.existsSync(dir) && fs.statSync(dir).isDirectory(), dir + ' がフォルダでない');
  const posix = p => p.split(path.sep).join('/');
  const c = { tools: posix(path.resolve(__dirname, '..', '.tools')), outDir: posix(dir), values: posix(path.join(dir, 'values.json')) };
  if (opt['--url'] !== undefined) {
    const u = new URL(opt['--url']);
    need(['http:', 'https:'].includes(u.protocol), '--url が http か https の URL でない');
    c.url = u.href;
    if (opt['--file'] !== undefined) {
      need(path.isAbsolute(opt['--file']) && fs.existsSync(opt['--file']) && fs.statSync(opt['--file']).isFile(), '--file が絶対パスのファイルでない');
      c.file = posix(opt['--file']);
    }
    if (opt['--api'] !== undefined) {
      // クエリのない、/ で始まる path だけを応答の待ち先にするため。
      need(/^\/[^?#\s]*$/.test(opt['--api']), '--api が、/ で始まるクエリのない path でない');
      c.api = { path: opt['--api'] };
    }
    if (opt['--storage-state'] !== undefined) {
      need(path.isAbsolute(opt['--storage-state']) && fs.existsSync(opt['--storage-state']) && fs.statSync(opt['--storage-state']).isFile(), '--storage-state が絶対パスのファイルでない');
      c.storageState = posix(opt['--storage-state']);
    }
  } else if (opt['--page'] !== undefined) {
    need(path.isAbsolute(opt['--page']) && path.isAbsolute(opt['--root']), '--page と --root が絶対パスでない');
    need(fs.existsSync(opt['--root']) && fs.statSync(opt['--root']).isDirectory(), '--root がフォルダでない');
    need(fs.existsSync(opt['--page']) && fs.statSync(opt['--page']).isFile(), '--page がファイルでない');
    const root = fs.realpathSync(opt['--root']), page = fs.realpathSync(opt['--page']);
    const rel = path.relative(root, page);
    need(rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel), '--page が --root の外にある');
    c.root = posix(root); c.page = posix(rel);
  } else {
    const target = opt['--db'];
    need(path.isAbsolute(target) && fs.existsSync(target), '--db の対象が絶対パスのファイルでない');
    need(fs.statSync(target).isFile(), 'DB の道の対象がフォルダ');
    c.file = posix(target);
  }
  if (opt['--scope'] !== undefined) { need(opt['--scope'].trim() !== '', 'scope が空'); c.scope = opt['--scope']; }
  // 数字だけの文字を、整数の幅として受け取るため。
  const int = (k, d) => { if (opt[k] === undefined) return d; need(/^\d+$/.test(opt[k]), k + ' が整数でない'); return Number(opt[k]); };
  c.actualWidth = int('--width', WIDTH.actualWidth); c.maxWidth = int('--max-width', WIDTH.maxWidth); c.height = WIDTH.height;
  check(Object.assign({}, c), opt['--db'] !== undefined);
  const file = path.join(dir, 'measure.json');
  fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
  process.stdout.write('書いた: ' + posix(file) + '\n');
  return 0;
}

// DB に入らなかった行の値を、DB に入らない値として返す。行を持たない値(0 件、1 件、1,000 件)は、DB に入らなかった行の番号 index を持つ(1,000 件の状態で、DB が受け付けた行を数えるため)。
function rejectedFor(doc, state, index, reason) {
  return doc.values.filter(v => v.state === state && (v.row === undefined || v.row === index)).map(v => Object.assign({ viewpoint: v.viewpoint, item: v.item, reason, state, row: v.row }, v.row === undefined ? { index } : {}));
}

// 作れない状態(絞り込めず、ほかの行も一緒に出るので作れない 0 件と 1 件)の値を返す。reason は、使う人が読む理由の文(句点なし)。レポートは、DB に入らない値と分けて、この理由を答えにする。
function unmakeableFor(doc, state, reason) {
  return doc.values.filter(v => v.state === state).map(v => ({ viewpoint: v.viewpoint, item: v.item, reason, state, row: v.row, unmakeable: true }));
}

// 1,000 件の状態で、画面の一覧に出た行の数が、入れた行(DB が受け付けなかった行を除く)より少ないときの { inserted }。少なくないときと、数えていないときは null。画面に出た行の数は、実行ごとに変わるので返さない。
function manyLimit(facts, doc) {
  const r = (facts.runs || []).find(x => x.condition === 'normal' && x.state === 'many');
  if (!r || typeof r.listRows !== 'number' || !doc.sets || !Array.isArray(doc.sets.many)) return null;
  const rej = (facts.rejected || []).filter(x => x.state === 'many' && !x.unmakeable);
  const inserted = doc.sets.many.length - new Set(rej.map((x, i) => (x.index === undefined ? 'n' + i : x.index))).size;
  return r.listRows < inserted ? { inserted } : null;
}

// 行を入れる前とあとの、表ごとの件数の違いを返す。
function countDiff(before, after) {
  // 件数が変わった表だけを、表の名前の順に報告するため。
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().filter(t => before[t] !== after[t]).map(t => t + ' ' + before[t] + ' 件から ' + after[t] + ' 件');
}

// tools.package.json(固定の版の一覧)の道具の名前。chromium は @playwright/browser-chromium の別名。
function toolVersions() { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'tools.package.json'), 'utf8')).dependencies; }
function toolName(which) { return which === 'chromium' ? '@playwright/browser-chromium' : which; }
function hasTool(tools, which) {
  const name = toolName(which), want = toolVersions()[name];
  if (!want) return false;
  const dir = path.join(tools, 'node_modules', name);
  try {
    if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version !== want) return false;
    if (name === 'playwright') return fs.existsSync(path.join(dir, 'cli.js'));
    if (name === '@playwright/browser-chromium') return fs.existsSync(path.join(dir, 'install.js')) && fs.existsSync(require(path.join(tools, 'node_modules', 'playwright')).chromium.executablePath());
    return true;
  } catch (e) { return false; }
}

// 中止するときに、実行者が中止の表示の「理由」と「ユーザーが次にすること」を写せるように、その 2 行を標準エラーに出す。
const NEXT_CHECK = '標準エラーの理由を確かめてから、もう一度実行する。';
const NEXT_SANDBOX = 'Claude Code の サンドボックス の中で「listen EPERM」か Chromium の起動の失敗が出るときは、サンドボックス の外で実行してから、もう一度実行する。';
const NEXT_FONT = '`SKILL.md` の「## 前提ツール」の章の「書体の入れ方:」の表の、実行している OS の行を読み、行にコマンドがあれば、そのコマンドで日本語と絵文字の書体を入れる。行が「なし」の OS では、描けない文字が、画面のどの値から来たかを対象のファイルで確かめる。そのあとで、もう一度実行する。';
const NEXT_MEASURE = '標準エラーが「止まる: 項目にない見出し <一覧>」のときは、その見出しを描く項目の事実を `items-facts.json` に足して step 4-5 から実行し直す。標準エラーが「点検用のデータの画面が描かれない」のときは、`items-facts.json` の `stops` の答えを、値なしで描く処理が止まる行の根拠で確かめ直して step 4-5 から実行し直すか、部品がその値の形で止まらないように直すか、その画面を対象のパスから外してから、もう一度実行する。開発サーバーの URL を添えたときは、そのサーバーが動いていて URL を開けるかを確かめ、ふだんのデータで画面が描かれることをブラウザで確かめてから、もう一度実行する。点検の道が「API」で、標準エラーが「ログインの状態で画面を開けない」のときは、プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。' + NEXT_SANDBOX;
const NEXT_FACTS = '標準エラーが「止まる: 項目にない見出し <一覧>」のときは、その見出しを描く項目の事実を `items-facts.json` に足して step 4-5 から実行し直す。「設定ごとに点検する範囲が違う」のときは、依頼の文に点検する範囲を書く。そのあとで、もう一度実行する。';
function stopLines(reason, next) { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); }
function firstLine(e) { return String(e.message).split('\n')[0]; }
// --capture の止まり方ごとの理由とユーザーが次にすること。止まり方は、capture が投げる Error の文で見分ける。
function captureStop(msg) {
  if (msg.includes('ログインの状態で画面を開けない')) return ['ログインの状態で画面を開けない(' + msg + ')', 'プロジェクトの E2E の準備(global setup)を実行して、ログインの状態のファイルを作り直してから、もう一度実行する。ログインの状態のファイルが「なし」のときは、プロジェクトの Playwright の設定の `storageState` にログインの状態のファイルを決めてから、もう一度実行する。'];
  if (/秒で来ない/.test(msg)) return [msg, '開発サーバーと API のサーバーと開発 DB が動いているかと、依頼の文の URL が、その API を呼ぶ画面の URL かを確かめてから、もう一度実行する。'];
  if (msg.includes('オブジェクトの配列がない')) return [msg, '開発 DB に、この画面が描く行を 1 件以上入れてから、もう一度実行する。'];
  return ['API の応答を取れない(' + msg + ')', NEXT_CHECK + NEXT_SANDBOX];
}

async function main(argv) {
  if (argv[0] === '--check') {
    if (argv.length !== 3 || !['chromium', ...Object.keys(toolVersions())].includes(argv[2])) { process.stderr.write(USAGE); return 2; }
    return hasTool(argv[1], argv[2]) ? 0 : 1;
  }
  if (argv[0] === '--config') {
    try { return await writeConfig(argv); } catch (e) { process.stderr.write('失敗: ' + firstLine(e) + '\n'); stopLines('測る設定を書けない(' + firstLine(e) + ')', NEXT_CHECK); return 2; }
  }
  if (argv[0] === '--config-from') {
    try { return configFrom(argv); } catch (e) { process.stderr.write('失敗: ' + firstLine(e) + '\n'); stopLines('測る設定を書けない(' + firstLine(e) + ')', NEXT_CHECK); return 2; }
  }
  if (argv[0] === '--capture') {
    if (argv.length !== 2) { process.stderr.write(USAGE); return 2; }
    try { const r = await capture(argv[1]); process.stdout.write('書いた: ' + r.sample + '(行の配列の場所: ' + (r.rows === '' ? '応答そのもの' : r.rows) + ')\n'); return 0; } catch (e) { process.stderr.write('失敗: ' + firstLine(e) + '\n'); stopLines(...captureStop(firstLine(e))); return 2; }
  }
  const facts = argv[0] === '--facts';
  if (argv.length !== (facts ? 2 : 1)) { process.stderr.write(USAGE); return 2; }
  try {
    const c = JSON.parse(fs.readFileSync(argv[facts ? 1 : 0], 'utf8'));
    check(c, facts);
    const doc = JSON.parse(fs.readFileSync(c.values, 'utf8'));
    const factsPath = path.join(c.outDir, 'facts.json');
    let f;
    if (facts) f = readFacts(c.outDir);
    else { const runs = await withPages(c, visit => measureWith(c, visit, { rows: rowStrings(doc) })); f = { runs, rejected: [], scope: runs[0].scope }; fs.writeFileSync(factsPath, JSON.stringify(f) + '\n'); }
    let d;
    try { d = decide(f, doc, c); } catch (e) { if (e.missing) { process.stdout.write('描けない文字: ' + e.missing.join(' ') + '\n'); stopLines('点検に使うブラウザが描けない文字(' + e.missing.join(' ') + ')があり、崩れを決められない。', NEXT_FONT); return 1; } throw e; }
    fs.writeFileSync(path.join(c.outDir, 'draft.json'), JSON.stringify(d, null, 2) + '\n');
    process.stdout.write('決めた: 直すところ ' + d.counts.fixes + ' 件、決めてほしいこと ' + d.counts.decisions + ' 件、問題がなかった値 ' + d.counts.okValues + ' 件(' + path.join(c.outDir, 'draft.json').split(path.sep).join('/') + ')\n');
    return 0;
  } catch (e) {
    process.stderr.write((e.stop ? '' : '失敗: ') + firstLine(e) + '\n');
    stopLines((facts ? '崩れを決められない(' : '画面を測れない(') + firstLine(e) + ')', facts ? NEXT_FACTS : NEXT_MEASURE);
    return 2;
  }
}

if (require.main === module) main(process.argv.slice(2)).then(code => process.exit(code));
module.exports = { FORMS, formsOf, DIRECTIONS, directionOf, titleHeadOf, expectedHeadOf, measuredActualOf, LIMIT_REASON, unmakeableFor, manyLimit, titleAttrs, fallbackName, screenOf, placeOf, findRows, replaceRows, routeApi, capture, CONDITIONS, STATES, KINDS, VIEWPOINTS, holds, check, contextOptions, conditionCss, collect, decide, rowStrings, listTexts, resolveScope, decideScope, headingOf, nameWith, screenName, serve, pageUrl, prepare, openPage, withPages, measureWith, readFacts, listHeadings, readLabels, configFrom, clean, rejectedFor, countDiff, hasTool };
