#!/usr/bin/env node
// 目的: テストケースの JSON(全件が実行前のものも、結果入りのものも)を、集計の箱、結果で絞り込むボタン、一覧、テストケースを開くモーダル、各節の表示を持つ 1 ファイルのテスト仕様書の HTML にする。
// 引数: <テストケースの JSON のパス> <出力する HTML のパス>
// 読むもの: 引数の JSON、assets/skill-output.css
// 書くもの: 出力する HTML(JSON が外れのとき、引数の誤りのときは書かない。元の JSON は書き換えない)
// 終了コード: 0 は書けた。1 は JSON を読めないか、形が外れている(標準エラーに「失敗:」で始まる行)。2 は引数の誤り
'use strict';
const fs = require('fs');
const path = require('path');
const { validate } = require('./check-test-cases-json.js');

const RESULTS = ['合格', '不合格', '保留', '実行前'];
const PILL = { 合格: 'r-pass', 不合格: 'r-fail', 保留: 'r-hold', 実行前: 'r-none' };
const TECHS = ['境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'];

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(1); }
const args = process.argv.slice(2);
if (args.length !== 2 || !args[0] || !args[1]) {
  process.stderr.write('使い方: node render-html.js <テストケースの JSON のパス> <出力する HTML のパス>\n');
  process.exit(2);
}
const [jsonPath, outPath] = args;
let doc;
try { doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を読めない(' + (e.code || e.message) + ')'); }
const errors = validate(doc);
if (errors.length) fail(jsonPath + ' が、テストケースの JSON の形から外れている。\n' + errors.join('\n'));

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 文の中のバッククォートで囲んだ字は、バッククォートを出さずに <code> にする。対にならない 1 字は消す。
const txt = (s) => esc(s).replace(/`([^`]+)`/g, '<code class="so-code">$1</code>').replace(/`/g, '');
const dash = (s) => (s === '' || s == null ? '-' : txt(s));
const caseHref = (id) => '<a class="mono" href="#' + esc(id) + '">' + esc(id) + '</a>';
const ids = (list) => (list.length ? list.map(caseHref).join(' ') : '-');
const findingLinks = (s) => txt(s).replace(/指摘-\d+/g, (n) => '<a href="#' + n + '">' + n + '</a>');
const tmpTags = (list) => list.map((n) => '<a class="tmp" href="#仮-' + n + '">仮-' + n + '</a>').join(' ');
const pill = (r) => '<span class="pill ' + PILL[r] + '">' + r + '</span>';
// 見えない JSON の中の「<」は、</script> で閉じないように、字をエスケープする
const jsonScript = (id, obj) => '<script type="application/json" id="' + id + '">' + JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + '</script>';

const cases = doc.テストケース;
const S = doc.節;
const counts = Object.fromEntries(RESULTS.map((r) => [r, cases.filter((c) => c.結果.結果 === r).length]));
const total = cases.length;
const pct = (n, d) => (d === 0 ? '-' : Math.round((n / d) * 100) + '%');
const done = counts.合格 + counts.不合格;

// ---------- 集計の箱と絞り込みのボタン ----------
const stat = (label, n, rate) => '<div class="stat" data-stat="' + label + '"><div class="lbl">' + label + '</div><div class="num">' + n + '<small> 件</small></div><div class="note">' + rate + '</div></div>';
const rateBox = (label, rate, note) => '<div class="stat" data-stat="' + label + '"><div class="lbl">' + label + '</div><div class="num">' + rate + '</div><div class="note">' + note + '</div></div>';
const summaryHtml = '<div class="stats">' +
  stat('全件', total, total ? '100%' : '-') +
  RESULTS.map((r) => stat(r, counts[r], pct(counts[r], total))).join('') +
  rateBox('消化率', pct(done, total), '(合格 + 不合格) ÷ 全件') +
  rateBox('合格率', pct(counts.合格, done), '合格 ÷ (合格 + 不合格)') + '</div>';
const filterHtml = '<div class="filters" role="group" aria-label="結果で絞り込む">' +
  [['すべて', total]].concat(RESULTS.map((r) => [r, counts[r]])).map(([f, n], i) => '<button type="button" class="so-btn flt' + (i === 0 ? ' on' : '') + '" data-filter="' + f + '">' + f + ' ' + n + '</button>').join('') + '</div>';

// ---------- 一覧の表 ----------
const listHtml = '<div class="scroll"><table class="so-table tbl list" data-sec="一覧"><thead><tr><th>ID</th><th>確かめること</th><th class="nw">結果</th><th class="nw">実施日</th><th class="nw">実施者</th></tr></thead><tbody>' +
  cases.map((c) => '<tr class="tc-row" data-id="' + esc(c.ID) + '" data-result="' + c.結果.結果 + '"><td>' + caseHref(c.ID) + '</td><td>' + txt(c.確かめること) + '</td><td class="nw">' + pill(c.結果.結果) + '</td><td class="nw">' + dash(c.結果.実施日) + '</td><td class="nw">' + dash(c.結果.実施者) + '</td></tr>').join('') +
  '</tbody></table></div>';

// ---------- モーダルの中身(テストケース 1 件ごとに template に持つ) ----------
function caseTemplate(c) {
  const r = c.結果;
  const p = c.前提条件;
  const head = '<div class="mh"><div class="m-top"><span class="m-id mono">' + esc(c.ID) + '</span></div>' +
    '<h2 class="m-title">' + txt(c.確かめること) + '</h2>' +
    '<div class="m-target"><span class="lbl">対象</span> ' + txt(c.対象) + '</div>' +
    '<dl class="m-meta"><div><dt>結果</dt><dd class="m-result">' + pill(r.結果) + '</dd></div><div><dt>実施日</dt><dd class="m-date">' + dash(r.実施日) + '</dd></div><div><dt>実施者</dt><dd class="m-who">' + dash(r.実施者) + '</dd></div><div><dt>実施した環境</dt><dd class="m-env">' + dash(r.実施した環境) + '</dd></div></dl></div>';
  const hold = r.結果 === '保留' || r.修正の提案.length
    ? '<div class="holdbox" data-box="hold"><div class="b">' + (r.結果 === '保留' ? '保留の理由' : '修正の提案') + '</div>' + (r.保留の理由 ? '<p class="hold-why">' + txt(r.保留の理由) + '</p>' : '') +
      r.修正の提案.map((x) => '<dl class="prop"><dt>元の文</dt><dd>' + txt(x.元の文) + '</dd><dt>直す案</dt><dd>' + txt(x.直す案) + '</dd><dt>根拠</dt><dd>' + txt(x.根拠) + '</dd><dt>承認</dt><dd>' + esc(x.承認) + '</dd></dl>').join('') + '</div>'
    : '';
  const urlHtml = p.開始する画面.URL ? ' <code class="so-code">' + esc(p.開始する画面.URL) + '</code>' : '';
  const pre = '<h3>前提条件</h3><dl class="pre">' +
    '<dt>実施する利用者</dt><dd>' + txt(p.実施する利用者.役割) + ' ' + tmpTags(p.実施する利用者.仮の番号) + '</dd>' +
    '<dt>開始する画面</dt><dd>' + txt(p.開始する画面.名前) + urlHtml + ' ' + tmpTags(p.開始する画面.仮の番号) + '</dd>' +
    '<dt>事前のデータ</dt><dd>' + txt(p.事前のデータ.内容) + ' ' + tmpTags(p.事前のデータ.仮の番号) + '</dd>' +
    '<dt>先に行うテスト</dt><dd>' + ids(c.先に行うテストケース) + '</dd>' +
    '<dt>準備</dt><dd>' + dash(c.準備) + '</dd></dl>';
  const steps = '<h3>手順と期待結果</h3><div class="scroll"><table class="so-table tbl steps"><thead><tr><th class="nw">No.</th><th>手順</th><th>期待結果</th></tr></thead><tbody>' +
    c.手順.map((s, i) => '<tr><td class="nw">' + (i + 1) + '</td><td>' + txt(s.手順) + '</td><td>' + dash(s.期待結果) + '</td></tr>').join('') + '</tbody></table></div>';
  const actual = '<h3>実際の結果</h3><div class="actual">' + (r.実際の結果.length ? r.実際の結果.map((l) => '<div>' + txt(l) + '</div>').join('') : '<div>-</div>') + '</div><p class="judge"><span class="lbl">判定</span> ' + dash(r.判定) + '</p>';
  const evid = '<h3>証跡</h3>' + (r.証跡.length
    ? '<ul class="evid">' + r.証跡.map((e) => '<li><a href="../' + esc(e.パス) + '">' + txt(e.名前) + '</a></li>').join('') + '</ul><details class="rec"><summary>詳しい記録</summary>' + r.証跡.map((e) => '<div><code class="so-code">' + esc(e.パス) + '</code></div>').join('') + '</details>'
    : '<p>-</p>');
  const tech = '<p class="note">対象のテスト観点: ' + txt(c.テスト観点) + '。テスト技法: ' + (c.テスト技法.length ? txt(c.テスト技法.join('、')) : 'なし') + '</p>';
  return '<template id="tc-' + esc(c.ID) + '">' + head + hold + pre + steps + actual + evid + tech + '</template>';
}

// ---------- 各節の表示 ----------
const table = (sec, head, rows, cls) => '<div class="scroll' + (rows.length > 30 ? ' tall' : '') + '"><table class="so-table tbl ' + (cls || '') + '" data-sec="' + sec + '"><thead><tr>' + head.map((h) => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const section = (id, title, body, n) => '<section class="sec so-card" id="sec-' + id + '"><h2>' + title + (n == null ? '' : ' <span class="count">' + n + ' 件</span>') + '</h2>' + body + '</section>';
const none = '<p class="note">なし</p>';

const st = S.今回の状態;
const findLinks = (a) => (a.length ? a.map((n) => '<a href="#' + n + '">' + n + '</a>').join(' ') : '-');
const stateHtml = '<dl class="pre">' +
  '<dt>回</dt><dd>' + esc(st.回) + '</dd><dt>前の回</dt><dd>' + dash(st.前の回) + '</dd><dt>調べた候補</dt><dd>' + esc(st.調べた候補) + '</dd>' +
  '<dt>この工程に影響のある指摘</dt><dd>' + findLinks(st.この工程に影響のある指摘) + '</dd>' +
  '<dt>消えた指摘</dt><dd>' + findLinks(st.消えた指摘) + '</dd><dt>増えた指摘</dt><dd>' + findLinks(st.増えた指摘) + '</dd><dt>残った指摘</dt><dd>' + findLinks(st.残った指摘) + '</dd>' +
  '<dt>仮に決めた点の件数</dt><dd>前の回 ' + (st.仮に決めた点の件数.前の回 == null ? '-' : st.仮に決めた点の件数.前の回) + ' 件、今回 ' + st.仮に決めた点の件数.今回 + ' 件</dd>' +
  '<dt>追加したテストケース</dt><dd>' + ids(st.追加したテストケース) + '</dd><dt>消したテストケース</dt><dd>' + (st.消したテストケース.length ? esc(st.消したテストケース.join('、')) : '-') + '</dd>' +
  '<dt>中身が変わったテストケース</dt><dd>' + (st.中身が変わったテストケース.length ? st.中身が変わったテストケース.map((x) => caseHref(x.ID) + '(' + esc(x.作り直した列.join('、')) + ')').join(' ') : '-') + '</dd>' +
  '<dt>これまでに振った最大の番号</dt><dd>テストケース ' + st.これまでに振った最大の番号.TC + '、仮 ' + st.これまでに振った最大の番号.仮 + '</dd></dl>';

const coverHtml = table('網羅', ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'], S.網羅.map((x) => '<tr><td>' + txt(x.確かめるべきもの) + '</td><td>' + esc(x.種類) + '</td><td>' + ids(x.テストケース) + '</td><td class="nw">' + esc(x.網羅) + '</td><td>' + (x.確かめていない理由 ? findingLinks(x.確かめていない理由) : '-') + '</td></tr>'));
const traceHtml = table('トレーサビリティ', ['ファイル', '行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'], S.トレーサビリティ.map((x) => '<tr><td>' + txt(x.ファイル) + '</td><td class="nw">' + x.開始行 + (x.終了行 !== x.開始行 ? '〜' + x.終了行 : '') + '</td><td>' + dash(x.原文) + '</td><td>' + esc(x.扱い) + '</td><td>' + (x.決まり ? '<span class="mono">' + esc(x.決まり.番号) + '</span> ' + txt(x.決まり.文) : '-') + '</td><td class="nw">' + dash(x.挙げた人) + '</td><td>' + ids(x.テストケース) + '</td><td>' + dash(x.期待結果の導き方か理由) + '</td></tr>'), 'wide');
const techHtml = table('テスト技法の選定', ['テスト条件'].concat(TECHS), S.テスト技法の選定.map((x) => '<tr><td>' + txt(x.テスト条件) + '</td>' + TECHS.map((t) => '<td><b>' + esc(x.技法[t].判定) + '</b><br>' + txt(x.技法[t].理由) + (x.技法[t].指摘 ? '<br>' + findingLinks(x.技法[t].指摘) : '') + '</td>').join('') + '</tr>'), 'wide');
const tmpHtml = table('仮に決めた点', ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘'], S.仮に決めた点.map((x) => '<tr id="仮-' + x.番号 + '"><td class="nw"><span class="tmp">仮-' + x.番号 + '</span></td><td>' + txt(x.テストベースのどこが読めなかったか) + '</td><td>' + txt(x.仮に決めた中身) + '</td><td>' + txt(x.確かめる相手) + '</td><td>' + (x.指摘 ? findingLinks(x.指摘) : '-') + '</td></tr>'));
const gapHtml = table('足りない箇所', ['種類', '名前', 'テストベースのどこに書かれていなかったか', '確かめる相手', '指摘'], S.足りない箇所.map((x) => '<tr><td>' + esc(x.種類) + '</td><td>' + txt(x.名前) + '</td><td>' + txt(x.テストベースのどこに書かれていなかったか) + '</td><td>' + txt(x.確かめる相手) + '</td><td>' + findingLinks(x.指摘) + '</td></tr>'));
const outHtml = table('テストしない範囲', ['範囲の外と決めたもの', '理由'], S.テストしない範囲.map((x) => '<tr><td>' + txt(x.範囲の外と決めたもの) + '</td><td>' + txt(x.理由) + '</td></tr>'));
const readHtml = '<h3>読んだファイル</h3>' + table('読んだ範囲-ファイル', ['テストベースのファイル', '行の数', '読んだ行の範囲'], S.読んだ範囲.ファイル.map((x) => '<tr><td>' + txt(x.テストベースのファイル) + '</td><td class="nw">' + x.行の数 + '</td><td>' + txt(x.読んだ行の範囲) + '</td></tr>')) +
  '<h3>候補</h3>' + table('読んだ範囲-候補', ['番号', '名前', '出典', '中身の濃さ', '扱い'], S.読んだ範囲.候補.map((x) => '<tr><td class="nw"><span class="mono">候補-' + x.番号 + '</span></td><td>' + txt(x.名前) + '</td><td>' + x.出典.map((o) => '<div>' + txt(o.ファイル) + '(' + txt(o.見出し) + '、' + txt(o.行の範囲) + ')</div>').join('') + '</td><td>' + esc(x.中身の濃さ) + '</td><td>' + esc(x.扱い) + '</td></tr>'));
const headHtml = table('見出しの分け方', ['ファイル', '見出し', '分け方', '決め手になった文', '指摘'], S.見出しの分け方.map((x) => '<tr><td>' + txt(x.ファイル) + '</td><td>' + txt(x.見出し) + '</td><td class="nw"><span class="hk hk-' + (x.分け方 === '範囲' ? 'range' : 'ref') + '">' + esc(x.分け方) + '</span></td><td>' + txt(x.決め手になった文) + '</td><td>' + (x.指摘 ? findingLinks(x.指摘) : '-') + '</td></tr>'));
const findHtml = S.テストベースへの指摘.length
  ? S.テストベースへの指摘.map((x) => '<article class="finding so-card" id="指摘-' + x.番号 + '"><h3><span class="mono">指摘-' + x.番号 + '</span> <span class="so-tag so-tag-warn">' + esc(x.種類) + '</span></h3><dl class="pre"><dt>場所</dt><dd>' + txt(x.場所) + '(' + x.行 + ' 行目)</dd><dt>問題</dt><dd>' + txt(x.問題) + '</dd><dt>直し方の案</dt><dd>' + txt(x.直し方の案) + '</dd><dt>確かめる相手</dt><dd>' + txt(x.確かめる相手) + '</dd><dt>影響</dt><dd>' + txt(x.影響) + '</dd></dl></article>').join('')
  : none;

const sections = [
  ['state', '今回の状態', stateHtml, null],
  ['cover', '網羅', S.網羅.length ? coverHtml : none, S.網羅.length],
  ['trace', 'トレーサビリティ', S.トレーサビリティ.length ? traceHtml : none, S.トレーサビリティ.length],
  ['tech', 'テスト技法の選定', S.テスト技法の選定.length ? techHtml : none, S.テスト技法の選定.length],
  ['tmp', '仮に決めた点', S.仮に決めた点.length ? tmpHtml : none, S.仮に決めた点.length],
  ['gap', '足りない箇所', S.足りない箇所.length ? gapHtml : none, S.足りない箇所.length],
  ['out', 'テストしない範囲', S.テストしない範囲.length ? outHtml : none, S.テストしない範囲.length],
  ['read', '読んだ範囲', readHtml, null],
  ['head', '見出しの分け方', S.見出しの分け方.length ? headHtml : none, S.見出しの分け方.length],
  ['find', 'テストベースへの指摘', findHtml, S.テストベースへの指摘.length],
];

const summary = {
  stage: doc.工程,
  total, counts, rows: cases.length, templates: cases.length,
  consumption: pct(done, total), passRate: pct(counts.合格, done),
  sections: { 網羅: S.網羅.length, トレーサビリティ: S.トレーサビリティ.length, テスト技法の選定: S.テスト技法の選定.length, 仮に決めた点: S.仮に決めた点.length, 足りない箇所: S.足りない箇所.length, テストしない範囲: S.テストしない範囲.length, '読んだ範囲-ファイル': S.読んだ範囲.ファイル.length, '読んだ範囲-候補': S.読んだ範囲.候補.length, 見出しの分け方: S.見出しの分け方.length, 指摘: S.テストベースへの指摘.length },
};

const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8');
// 並び(幅、格子、表示の切り替え)だけを書く。色、余白、文字の大きさは skill-output.css の変数で書く
const CSS = `
*{box-sizing:border-box}
.page{max-width:1180px;margin:0 auto;padding:var(--so-space-2xl) var(--so-space-lg) var(--so-space-3xl);display:flex;flex-direction:column;gap:var(--so-space-xl)}
h1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}
.mono{font-family:var(--so-mono);font-size:var(--so-text-caption);white-space:nowrap}
.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub)}
.note{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);margin:0}
.b{font-weight:var(--so-weight-h3);margin-bottom:var(--so-space-xs)}
.count{font-size:var(--so-text-caption);font-weight:var(--so-weight-body);color:var(--so-sub)}
.nav{display:flex;flex-wrap:wrap;gap:var(--so-space-sm)}.nav a{font-size:var(--so-text-menu);padding:var(--so-space-xs) var(--so-space-md);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);text-decoration:none}
.stats{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:var(--so-space-md)}
.stat{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-md) var(--so-space-lg)}
.num{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.num small{font-size:var(--so-text-menu);font-weight:var(--so-weight-body);color:var(--so-sub)}
.filters{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);margin:var(--so-space-lg) 0 var(--so-space-md)}
.flt.on{color:var(--so-accent);background:var(--so-accent-soft);border-color:var(--so-accent);font-weight:var(--so-weight-h3)}
.scroll{overflow-x:auto;max-width:100%}.scroll.tall{max-height:30em;overflow-y:auto}
.tbl{width:100%}.tbl th,.tbl td{vertical-align:top;text-align:left}.tbl td{min-width:6em}.tbl td.nw,.tbl th.nw{white-space:nowrap;min-width:0}
.tbl.list td.nw{min-width:8em}.tbl.list{min-width:44em}.tbl.list td:nth-child(2){min-width:16em}.tbl.wide{min-width:60em}
.tbl a.mono{white-space:nowrap}
.pill{display:inline-block;white-space:nowrap;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg)}
.pill.r-pass{background:var(--so-ok-bg);border-color:var(--so-ok-bg);color:var(--so-ok)}.pill.r-fail{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.pill.r-hold{background:var(--so-warn-bg);border-color:var(--so-warn-bg);color:var(--so-warn)}.pill.r-none{border-style:dashed;color:var(--so-sub)}
.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-accent-soft);color:var(--so-accent);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap;text-decoration:none}
.hk{white-space:nowrap}
dl.pre{display:grid;grid-template-columns:minmax(0,12em) minmax(0,1fr);gap:var(--so-space-xs) var(--so-space-lg);margin:0}dl.pre dt{font-size:var(--so-text-caption);color:var(--so-sub)}dl.pre dd{margin:0;overflow-wrap:anywhere}
.sec h2{margin-bottom:var(--so-space-md)}
.finding{margin-top:var(--so-space-md)}.finding h3{margin-top:0}
dialog{width:min(56rem,calc(100vw - var(--so-space-lg)));max-height:calc(100vh - var(--so-space-lg));padding:0;border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg)}
dialog::backdrop{background:var(--so-fg);opacity:.5}
.mbar{display:flex;gap:var(--so-space-sm);justify-content:space-between;align-items:center;padding:var(--so-space-md) var(--so-space-lg);border-bottom:1px solid var(--so-line);position:sticky;top:0;background:var(--so-surface)}
.mbar .so-btn{min-height:var(--so-space-3xl);padding:0 var(--so-space-md)}
.mbody{padding:var(--so-space-lg);overflow-wrap:anywhere}
.m-top{display:flex;gap:var(--so-space-md);align-items:center;flex-wrap:wrap}
.m-title{margin:var(--so-space-sm) 0}.m-target{width:100%;padding:var(--so-space-sm) var(--so-space-md);background:var(--so-th);border-radius:var(--so-radius-sm)}
.m-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-md);margin:var(--so-space-md) 0 0}.m-meta dt{font-size:var(--so-text-caption);color:var(--so-sub)}.m-meta dd{margin:0}
.holdbox{margin:var(--so-space-md) 0;padding:var(--so-space-md) var(--so-space-lg);background:var(--so-warn-bg);color:var(--so-warn);border:1px solid var(--so-warn);border-radius:var(--so-radius-md)}
.holdbox p{margin:0 0 var(--so-space-sm)}.holdbox dl.prop{display:grid;grid-template-columns:minmax(0,6em) minmax(0,1fr);gap:var(--so-space-2xs) var(--so-space-md);margin:var(--so-space-sm) 0 0}.holdbox dl.prop dd{margin:0}
.actual div{margin:0 0 var(--so-space-2xs)}.judge{margin:var(--so-space-sm) 0 0;font-weight:var(--so-weight-h3)}
.evid{margin:0;padding-left:var(--so-space-lg)}.rec{margin-top:var(--so-space-sm)}.rec div{margin:var(--so-space-2xs) 0;overflow-wrap:anywhere}
@media (max-width:760px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}dl.pre{grid-template-columns:minmax(0,1fr)}.m-meta{grid-template-columns:minmax(0,1fr)}}
`;

// 埋め込みの JS: 絞り込み、モーダルの開閉、前と次への移動、# の URL の処理を行う
const JS = `
(function(){
var dlg=document.getElementById('modal'),body=document.getElementById('mbody');
var rows=[].slice.call(document.querySelectorAll('.tc-row'));
var cur=null;
function ids(){var v=rows.filter(function(r){return !r.hidden;}).map(function(r){return r.dataset.id;});return v.indexOf(cur)<0?rows.map(function(r){return r.dataset.id;}):v;}
function open(id){
  var t=document.getElementById('tc-'+id);if(!t)return false;
  cur=id;body.replaceChildren(t.content.cloneNode(true));body.scrollTop=0;dlg.scrollTop=0;
  var l=ids(),i=l.indexOf(id);document.getElementById('prev').disabled=i<=0;document.getElementById('next').disabled=i>=l.length-1;
  document.getElementById('mpos').textContent=(i+1)+' / '+l.length;
  if(!dlg.open)dlg.showModal();return true;}
function go(id){if(location.hash.slice(1)!==id)location.hash=id;else open(id);}
function fromHash(){
  var h=decodeURIComponent(location.hash.slice(1));
  if(/^TC-\\d+$/.test(h)){if(!open(h)&&dlg.open)dlg.close();return;}
  if(dlg.open){cur=null;dlg.close();}
  var e=h&&document.getElementById(h);for(var p=e;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
  if(e)e.scrollIntoView();}
window.addEventListener('hashchange',fromHash);
dlg.addEventListener('close',function(){cur=null;if(/^#TC-/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);});
dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close();});
document.getElementById('mclose').addEventListener('click',function(){dlg.close();});
document.getElementById('prev').addEventListener('click',function(){var l=ids(),i=l.indexOf(cur);if(i>0)go(l[i-1]);});
document.getElementById('next').addEventListener('click',function(){var l=ids(),i=l.indexOf(cur);if(i>=0&&i<l.length-1)go(l[i+1]);});
[].slice.call(document.querySelectorAll('.flt')).forEach(function(b){b.addEventListener('click',function(){
  var f=b.dataset.filter;[].slice.call(document.querySelectorAll('.flt')).forEach(function(x){x.classList.toggle('on',x===b);});
  rows.forEach(function(r){r.hidden=!(f==='すべて'||r.dataset.result===f);});});});
fromHash();
})();
`;

const nav = '<nav class="nav" aria-label="節">' + [['list', 'テストケースの一覧']].concat(sections.map((s) => [s[0], s[1]])).map(([id, t]) => '<a href="#sec-' + id + '">' + t + '</a>').join('') + '</nav>';
const html = '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>テスト仕様書(' + esc(doc.工程) + ')</title><style>\n' + SO_CSS + '\n' + CSS + '</style></head><body><div class="page">' +
  '<header><h1>テスト仕様書(' + esc(doc.工程) + ')</h1><p class="note">' + txt(doc.確かめる範囲) + '</p><p class="note">テストベース: ' + txt(doc.テストベース.join('、')) + '。テスト環境: ' + dash(doc.テスト環境) + '</p></header>' + nav +
  '<section class="sec so-card" id="sec-list"><h2>テストケースの一覧</h2>' + summaryHtml + filterHtml + listHtml + '</section>' +
  sections.map((s) => section(s[0], s[1], s[2], s[3])).join('') + '</div>' +
  '<dialog id="modal" aria-label="テストケース"><div class="mbar"><div><button type="button" class="so-btn" id="prev">前へ</button> <button type="button" class="so-btn" id="next">次へ</button> <span class="note" id="mpos"></span></div><button type="button" class="so-btn" id="mclose">閉じる</button></div><div class="mbody" id="mbody"></div></dialog>' +
  cases.map(caseTemplate).join('') +
  jsonScript('summary', summary) + jsonScript('data', doc) + '<script>' + JS + '</script></body></html>\n';

try { fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true }); fs.writeFileSync(outPath, html); } catch (e) { fail(outPath + ' を書けない(' + e.code + ')'); }
process.stdout.write('書いた: ' + outPath + '(テストケース ' + total + ' 件)\n');
