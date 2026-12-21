#!/usr/bin/env node
// 目的: シナリオの JSON(シナリオ-<工程>.json)から、左のサイドバーの項目ごとに、シナリオの一覧と流れ、網羅の表、仮に決めた点、足りない箇所、業務の資料への指摘、読んだ範囲を出す 1 ファイルの HTML(シナリオ-<工程>.html)を書く。
// 引数: <シナリオの JSON のパス> <出力する HTML のパス>
// 読むもの: 引数の JSON、assets/skill-output.css と skill-output-theme.js
// 書くもの: 出力する HTML(JSON が外れのとき、引数の誤りのときは書かない。元の JSON は書き換えない)
// 終了コード: 0 は書けた。1 は JSON を読めないか、形が外れている(標準エラーに「理由:」と「ユーザーが次にすること:」で始まる 2 行)。2 は引数の誤り
//
// 色、文字、枠は、assets/skill-output.css の変数で書き、サイドバーの見た目(頭の 3 行、まとまりの見出し、数字だけの件数、選んだ項目の左の線)は、テスト仕様書の HTML と同じにする。
// 単体、結合、総合の切り替えは持たない(1 つの JSON は 1 つの工程だけを持つ)。
'use strict';
const fs = require('fs');
const path = require('path');
const { validateFile } = require('./check-scenarios-json.js');

const FOLD_ROWS = 40; // 表の行がこの数を超えたら、この数より後ろの行を隠す
const FINDING_KINDS = ['欠落', '矛盾', '曖昧'];

function fail(msg, next) { process.stderr.write('理由: ' + msg + '\nユーザーが次にすること: ' + next + '\n'); process.exit(1); }
// HTML の記号 & < > " は、画面にそのまま出すために、文字参照に置き換える
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// パスの最後の「/」までのフォルダの部分を除き、ファイル名だけにする
const baseName = (p) => String(p).replace(/^.*\//, '');
// 文の中の「フォルダ/…/ファイル名.拡張子」は、ファイル名だけにする
const stripDirs = (s) => String(s == null ? '' : s).replace(/(?:[^\s、。()()「」『』`<>|:/]+\/)+([^\s、。()()「」『』`<>|:/]+\.[A-Za-z0-9]+)(:\d+(?:-\d+)?)?/g, '$1$2');
// 業務の資料の名前。ファイル名から、フォルダと拡張子を除く。2 本以上のときは「<最初のファイル名> ほか <残りの本数> 本」
const specName = (list) => { const names = list.map((p) => baseName(p).replace(/\.[^.]+$/, '')); return names.length >= 2 ? names[0] + ' ほか ' + (names.length - 1) + ' 本' : (names[0] || '業務の資料なし'); };
// 文の中のバッククォートで囲んだ字は、バッククォートを出さずに <code> にする。タグの中と <script>、<style> の中は変えない
const codeSpans = (html) => html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>)/).map((part, i) => (i % 2 ? part : part.replace(/`([^`]+)`/g, '<code class="so-code">$1</code>').replace(/`/g, ''))).join('');
const DASH = '<span class="dash"></span>';
// 欄 受け渡すデータ と 業務の結果 は、文字列の配列。画面では読点でつなぐ(文字列 1 つの JSON も、1 件の配列として読む)
const asList = (v) => (Array.isArray(v) ? v : (v ? [v] : []));
// 工程ごとの、上の帯の色の名前と、観点の 1 行
const STAGE_VIEW = {
  結合: { cls: 'join', view: '機能と機能のあいだで、データが正しく渡るか(画面、WF、DB、外部 I/F)' },
  総合: { cls: 'all', view: '業務の結果が、要件どおりになるか(請求、返金、状態、相手に届くもの)' },
};
// 結合のシナリオの区分。名前、印の字、印の色の名前、単位と確かめることの 1 文
const KUBUNS = [
  ['内部結合', '内', 'in', 'WF の経路 1 本か画面遷移 1 本。申請から最終承認の完了まで。確かめるのは、画面遷移と DB の更新内容'],
  ['外部結合', '外', 'out', '外部 I/F・バッチとの連携 1 本。きっかけから、連携先のデータが更新されるまで。確かめるのは、スタブ、ログ、連携ファイル'],
];
// 文の中の「指摘-<番号>」を、指摘の行へのリンクに置き換える
const fLink = (s) => esc(s).replace(/指摘-\d+/g, (n) => '<a href="#' + n + '">' + n + '</a>');
// 文の中の 仮-番号、指摘-番号、SC-番号 に印を付ける
const rich = (s) => esc(stripDirs(s))
  .replace(/指摘-\d+/g, (n) => '<a href="#' + n + '">' + n + '</a>')
  .replace(/仮-\d+/g, (t) => '<span class="tmp">' + t + '</span>');
const scLink = (id) => '<a class="mono" href="#' + id.toLowerCase() + '">' + esc(id) + '</a>';
const srcText = (o) => baseName(o.ファイル) + ' ' + o.行の範囲 + ' 行';
const foldTable = (n, label, html) => n > FOLD_ROWS ? '<details class="tmore"><summary>' + label + 'は ' + n + ' 行。先頭の ' + FOLD_ROWS + ' 行を出している(押すと全行を出す)</summary></details><div class="tclip">' + html + '</div>' : html;
const table = (head, rows, cls, hcls) => '<div class="scroll"><table class="mx' + (cls ? ' ' + cls : '') + '"><thead><tr>' + head.map((h, i) => '<th' + (hcls && hcls[i] && /c-opt|ctr/.test(hcls[i]) ? ' class="' + hcls[i].split(' ').filter((c) => c === 'c-opt' || c === 'ctr').join(' ') + '"' : '') + '>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';

function build(J) {
  const S = J.工程, N = J.節, st = N.今回の状態;
  const scs = J.シナリオ;
  const name = specName(J.業務の資料);
  const html = codeSpans(page(J, S, N, st, scs, name));
  return html;
}

function page(J, S, N, st, scs, name) {
  const first = st.回 === '1 回目';
  const nMain = scs.filter((x) => x.種類 === '主要').length, nExc = scs.length - nMain;
  const cover = N.網羅, ok = cover.filter((r) => r.網羅 === '○').length, ng = cover.length - ok;
  const tmpRows = N.仮に決めた点, gapRows = N.足りない箇所, fRows = N.業務の資料への指摘.slice().sort((a, b) => a.番号 - b.番号);
  const rd = N.読んだ範囲;
  const next = 'テスト仕様書-' + S + '.html';
  const usedBy = {};
  scs.forEach((x) => x.仮の番号.forEach((n) => { (usedBy[n] = usedBy[n] || []).push(x.ID); }));
  const kindN = (k) => fRows.filter((x) => x.種類 === k).length;
  const list = (a) => (a.length ? a.join('、') : 'なし');

  const pg = (v, title, lead, body, hidden) => '<section class="view" id="' + v + '"' + (hidden === false ? '' : ' hidden') + '><div class="sec so-card"><div class="crumb">' + esc(S) + 'のシナリオ</div><h1>' + title + '</h1><p class="lead">' + lead + '</p>' + body + '</div></section>';
  const kpi = (label, n, sub, warn) => '<div class="kpi' + (warn ? ' warn' : '') + '"><div class="lbl">' + label + '</div><div class="num">' + n + ' <small>件</small></div><div class="sub">' + sub + '</div></div>';

  // ---------- 上の帯(どの画面にも出す) ----------
  const sv = STAGE_VIEW[S];
  const band = '<div class="sec so-card scopebar"' + (sv ? ' data-stg="' + sv.cls + '"' : '') + ' data-scope="band"><b class="sb-name">' + esc(name) + '</b><span class="pill stg-pill">' + esc(S) + 'のシナリオ</span>'
    + '<span class="sb-files">業務の資料: ' + J.業務の資料.map((b) => esc(baseName(b))).join('、') + '</span><span class="sb-next">次に作るテストケースの HTML: ' + esc(next) + '</span>'
    + (sv ? '<span class="sb-view"><b>このシナリオで見ること:</b> ' + esc(sv.view) + '</span>' : '') + '</div>';

  // ---------- 工程ごとの、欄の有無(JSON に欄があるときだけ、欄と列を出す) ----------
  const hasK = S === '結合' && scs.some((x) => x.区分);
  const joinList = S === '結合' && scs.some((x) => x.区分 || x.シナリオ文 || x.受け渡すデータ);
  const allList = S === '総合' && scs.some((x) => x.条件 || x.条件の文 || x.シナリオ文 || x.業務の結果 || (x.前のシナリオ || []).length || (x.次のシナリオ || []).length);
  const hasSrc = scs.some((x) => x.出典の区分);
  const srcFilter = S === '結合' && hasSrc;
  const hasMain = scs.some((x) => x.シナリオ文);
  const kubunN = (k) => scs.filter((x) => x.区分 === k).length;

  // ---------- 今回の状態 ----------
  let nextText;
  if (fRows.length && tmpRows.length) nextText = '業務の資料への指摘が ' + fRows.length + ' 件、確かめる相手のいる仮に決めた点が ' + tmpRows.length + ' 件残っている。業務の資料を直して、もう一度流す。';
  else if (fRows.length) nextText = '業務の資料への指摘が ' + fRows.length + ' 件残っている。業務の資料を直して、もう一度流す。';
  else if (tmpRows.length) nextText = '確かめる相手のいる仮に決めた点が ' + tmpRows.length + ' 件残っている。確かめる相手に聞いて業務の資料を直し、もう一度流す。';
  else nextText = '業務の資料への指摘は 0 件で、仮に決めた点も 0 件。テストケースを作ってよいかを、確認する人が決める。';
  const diffKeys = [['消えた指摘', 'gone'], ['増えた指摘', 'new'], ['残った指摘', '']];
  const diffHtml = first ? '<p class="sub">前の回との差: なし(この工程の 1 回目)</p>'
    : '<div class="diff"><span class="lbl">前の回との差</span>' + diffKeys.map(([k, c]) => '<span class="dchip ' + c + '">' + k + ' <b>' + st[k].length + '</b></span>').join('') + '<span class="dchip">仮に決めた点 <b>' + (st.仮に決めた点の件数.前の回 == null ? 'なし' : st.仮に決めた点の件数.前の回) + ' → ' + st.仮に決めた点の件数.今回 + '</b></span><span class="dchip new">追加したシナリオ <b>' + st.追加したシナリオ.length + '</b></span><span class="dchip gone">消したシナリオ <b>' + st.消したシナリオ.length + '</b></span></div>';
  const scopeCard = '<div class="sec so-card scope" data-scope="card"><div class="scope-head"><span class="lbl">このシナリオの範囲</span><h2 class="scope-name">' + esc(name) + '</h2><span class="pill">' + esc(S) + 'のシナリオ</span></div>'
    + '<dl class="scope-fields"><div><dt>業務の資料</dt><dd>' + J.業務の資料.map((b) => '<span class="path-line">' + esc(baseName(b)) + '</span>').join('') + '</dd></div><div><dt>回</dt><dd>' + esc(st.回) + '</dd></div><div><dt>次に作るもの</dt><dd>' + esc(next) + '</dd></div></dl>'
    + '<div class="scope-range"><div class="lbl">確かめる範囲</div><p>' + esc(stripDirs(J.確かめる範囲)) + '</p></div></div>';
  const statePage = '<section class="view" id="state" hidden>' + scopeCard + '<div class="sec so-card"><div class="crumb">' + esc(S) + 'のシナリオ</div><h1>今回の状態</h1><p class="lead">' + esc(nextText) + '</p>'
    + '<div class="kpis">' + kpi('シナリオ', scs.length, '主要 ' + nMain + '・例外 ' + nExc)
    + kpi('網羅', cover.length, '確かめている ' + ok + '・確かめていない ' + ng, ng > 0)
    + kpi('仮に決めた点', tmpRows.length, '確かめる相手に聞く', tmpRows.length > 0)
    + kpi('業務の資料への指摘', fRows.length, '欠落 ' + kindN('欠落') + '・矛盾 ' + kindN('矛盾') + '・曖昧 ' + kindN('曖昧'), fRows.length > 0) + '</div>' + diffHtml
    + '<p class="small">' + (first ? '前の回はない。' : '前の回がある。') + '調べた候補は、' + esc(st.調べた候補) + '。これまでに振った最大の番号は、シナリオ ' + st.これまでに振った最大の番号.SC + '、仮 ' + st.これまでに振った最大の番号.仮 + '(次の回の新しいシナリオと仮に決めた点は、この次の番号から振り、消した番号は使い回さない)。</p>'
    + '<p class="note">終わりの条件は 2 つ。1: 業務の資料への指摘が 0 件か、残りのすべてを「今回は直さない」と決めた(スキルはこの決定を記録しない)。2: 確かめる相手のいる仮に決めた点が 0 件。この画面は、テストケースを作ってよいかを判定しない。</p></div></section>';

  // ---------- ドメインと業務の塊 ----------
  const doms = [];
  scs.forEach((x) => {
    let D = doms.find((q) => q.d === x.ドメイン);
    if (!D) { D = { d: x.ドメイン, k: 'd' + doms.length, bizs: [] }; doms.push(D); }
    let B = D.bizs.find((q) => q.b === x.業務);
    if (!B) { B = { b: x.業務, k: D.k + 'b' + D.bizs.length, dom: D, items: [] }; D.bizs.push(B); }
    B.items.push(x);
  });
  const hasDom = doms.some((D) => D.d !== '');
  const allBiz = doms.flatMap((D) => D.bizs);
  const bizOf = {};
  allBiz.forEach((B) => B.items.forEach((x) => { bizOf[x.ID] = B; }));
  const domLabel = (d) => d || 'ドメインなし';
  const mainOf = (a) => a.filter((x) => x.種類 === '主要').length;
  const countText = (a) => hasK ? KUBUNS.filter(([k]) => a.some((x) => x.区分 === k)).map(([k]) => k + ' ' + a.filter((x) => x.区分 === k).length).join('・') || a.length + ' 件' : a.length + ' 件(主要 ' + mainOf(a) + '・例外 ' + (a.length - mainOf(a)) + ')';
  const bizLabel = (B) => B.b + (allBiz.filter((q) => q.b === B.b).length > 1 ? ' [' + domLabel(B.dom.d) + ']' : '');
  const filterBar = (lead, tail) => '<div class="filters" data-so-keep>' + (lead || '') + (hasDom ?'<label class="fl">ドメイン <select class="fsel f-dom" aria-label="ドメインで絞り込む"><option value="">すべて</option>' + doms.map((D) => '<option value="' + D.k + '">' + esc(domLabel(D.d)) + '(' + D.bizs.reduce((n, B) => n + B.items.length, 0) + ')</option>').join('') + '</select></label>' : '')
    + '<label class="fl">業務 <select class="fsel f-biz" aria-label="業務で絞り込む"><option value="">すべて</option>' + allBiz.map((B) => '<option value="' + B.k + '" data-dom="' + B.dom.k + '">' + esc(bizLabel(B)) + '(' + B.items.length + ')</option>').join('') + '</select></label>' + (tail || '') + '</div>';
  // 塊: ドメインがあるときは、ドメイン、業務の 2 段。bizBody(B) は業務の塊の中身(表)を返す
  const bizBlock = (B, body, head) => '<details class="grp bgrp" open data-dom="' + B.dom.k + '" data-biz="' + B.k + '"><summary><b>' + esc(B.b) + '</b><span class="gcount">' + head + '</span></summary>' + body + '</details>';
  const tiers = (bodyOf, headOf) => doms.map((D) => {
    const inner = D.bizs.map((B) => bizBlock(B, bodyOf(B), headOf(B))).join('');
    if (!hasDom) return inner;
    const n = D.bizs.reduce((m, B) => m + B.items.length, 0);
    return '<details class="grp dgrp" open data-dom="' + D.k + '"><summary><b>' + esc(domLabel(D.d)) + '</b><span class="gcount">業務 ' + D.bizs.length + '・' + countText(D.bizs.flatMap((B) => B.items)) + '</span></summary>' + inner + '</details>';
  }).join('');

  // ---------- シナリオ ----------
  const scRow = (x) => '<tr class="scn-row" data-sc="' + esc(x.ID) + '" id="' + esc(x.ID.toLowerCase()) + '" tabindex="0" role="button" aria-expanded="false" aria-controls="flow-' + esc(x.ID) + '"><td class="nw mono">' + esc(x.ID) + '</td><td>' + rich(x.名前) + '</td><td class="nw">' + esc(x.種類) + '</td><td>' + esc(stripDirs(x.担い手)) + '</td><td class="num-r">' + x.流れ.length + '</td><td class="nw">'
    + (x.仮の番号.length ? x.仮の番号.map((n) => '<span class="tmp">仮-' + n + '</span>').join(' ') : DASH) + '</td></tr>';
  const flowCard = (x) => '<tr class="scn-flow" id="flow-' + esc(x.ID) + '" hidden><td colspan="6"><div class="flowcard">'
    + '<div class="fc-head"><span class="mono">' + esc(x.ID) + '</span><b>' + rich(x.名前) + '</b><span class="pill">' + esc(x.種類) + '</span></div>'
    + '<div class="fc-grid"><dl><dt>始まりの状態</dt><dd>' + rich(x.始まりの状態) + '</dd></dl><dl><dt>期待する業務の結果</dt><dd>' + rich(x.期待する業務の結果) + '</dd></dl></div>'
    + '<ol class="steps2">' + x.流れ.map((f, i) => '<li><span class="stn">' + (i + 1) + '</span><span class="pill">' + esc(f.種類) + '</span><span class="stx">' + rich(f.名前) + '<span class="who">(' + esc(stripDirs(f.担い手)) + ')</span></span><span class="src">' + esc(srcText(f.出典)) + '</span></li>').join('') + '</ol>'
    + '</div></td></tr>';
  // ---------- 一覧の列(JSON に欄があるときだけ、新しい列を出す。欄がない古い JSON は、今の列のまま) ----------
  const kPill = (x) => { const e = KUBUNS.find(([k]) => k === x.区分); return e ? '<span class="kpill"><span class="ticon ti-' + e[2] + '">' + e[1] + '</span> ' + esc(e[0]) + '</span>' : DASH; };
  const srcPill = (x) => x.出典の区分 ? '<span class="srcpill sp-' + (x.出典の区分 === '詳細設計' ? 'dd' : 'biz') + '">' + esc(x.出典の区分) + '</span>' : DASH;
  const tmpCell = (x) => x.仮の番号.length ? x.仮の番号.map((n) => '<span class="tmp">仮-' + n + '</span>').join(' ') : DASH;
  // つながる先が、同じ JSON にあるシナリオの ID ならリンクにし、ないときは、書かれた名前のまま出す
  const idSet = new Set(scs.map((x) => x.ID));
  const ref = (v) => (idSet.has(v) ? scLink(v) : esc(v));
  const chainCell = (x) => { const p = x.前のシナリオ || [], n = x.次のシナリオ || []; return p.length || n.length ? (p.length ? '<div>前: ' + p.map(ref).join('、') + '</div>' : '') + (n.length ? '<div>次: ' + n.map(ref).join('、') + '</div>' : '') : 'なし'; };
  const condText = (x) => x.条件の文 || (x.条件 || []).map((c) => c.値).join('・');
  // 結合の列「どこから → どこへ」は、流れの最初の段の名前と最後の段の名前(段が 1 つのときは、その段の名前だけ)
  const fromTo = (x) => { const a = x.流れ[0].名前, b = x.流れ[x.流れ.length - 1].名前; return x.流れ.length > 1 ? rich(a) + ' → ' + rich(b) : rich(a); };
  let layout = null;
  if (joinList) {
    layout = { cls: 'scn-join', cols: [{ h: 'ID', c: (x) => esc(x.ID), cls: 'nw mono' }]
      .concat(hasK ? [{ h: '区分', c: kPill, cls: 'nw' }] : [])
      .concat([{ h: 'どこから → どこへ', c: fromTo }])
      .concat(scs.some((x) => x.受け渡すデータ) ? [{ h: '受け渡すデータ', c: (x) => (asList(x.受け渡すデータ).length ? rich(asList(x.受け渡すデータ).join('、')) : DASH), cls: 'c-opt' }] : [])
      .concat([{ h: '渡った先で確かめる登録・表示', c: (x) => rich(x.期待する業務の結果), cls: 'c-opt' }])
      .concat(hasSrc ? [{ h: '出典', c: srcPill, cls: 'nw c-opt' }] : [])
      .concat([{ h: '仮', c: tmpCell, cls: 'nw' }]) };
  } else if (allList) {
    layout = { cls: 'scn-all', cols: [{ h: 'ID', c: (x) => esc(x.ID), cls: 'nw mono' }, { h: '誰が', c: (x) => esc(stripDirs(x.担い手)), cls: 'nw' }]
      .concat(scs.some((x) => x.条件の文 || x.条件) ? [{ h: 'どんな状態で(条件)', c: (x) => (condText(x) ? esc(condText(x)) : DASH) }] : [])
      .concat([{ h: hasMain ? '何をして' : '名前', c: (x) => rich(x.シナリオ文 || x.名前) }, { h: '確かめる業務の結果', c: (x) => rich(asList(x.業務の結果).join('、') || x.期待する業務の結果) }])
      .concat(scs.some((x) => (x.前のシナリオ || []).length || (x.次のシナリオ || []).length) ? [{ h: '業務の連なり', c: chainCell, cls: 'nw c-opt' }] : [])
      .concat(hasSrc ? [{ h: '出典', c: srcPill, cls: 'nw c-opt' }] : []) };
  }
  const layoutRow = (x) => '<tr class="scn-row" data-sc="' + esc(x.ID) + '"' + (x.区分 ? ' data-k="' + esc(x.区分) + '"' : '') + (x.出典の区分 ? ' data-src="' + esc(x.出典の区分) + '"' : '') + ' id="' + esc(x.ID.toLowerCase()) + '" tabindex="0" role="button" aria-expanded="false" aria-controls="flow-' + esc(x.ID) + '">'
    + layout.cols.map((c) => '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + '>' + c.c(x) + '</td>').join('') + '</tr>';
  const stepList = (x) => '<ol class="steps2">' + x.流れ.map((f, i) => '<li><span class="stn">' + (i + 1) + '</span><span class="pill">' + esc(f.種類) + '</span><span class="stx">' + rich(f.名前) + '<span class="who">(' + esc(stripDirs(f.担い手)) + ')</span></span><span class="src">' + esc(srcText(f.出典)) + '</span></li>').join('') + '</ol>';
  const layoutFlow = (x) => joinList
    ? '<tr class="scn-flow" id="flow-' + esc(x.ID) + '" hidden><td colspan="' + layout.cols.length + '"><div class="flowcard">' + (x.シナリオ文 ? '<p class="scn-sentence">' + rich(x.シナリオ文) + '</p>' : '') + '<div class="fc-grid fc-grid3"><dl><dt>始点</dt><dd>' + rich(x.始まりの状態) + '</dd></dl><dl><dt>終点</dt><dd>' + rich(x.流れ[x.流れ.length - 1].名前) + '</dd></dl><dl><dt>確かめること</dt><dd>' + rich(x.期待する業務の結果) + '</dd></dl></div>' + stepList(x) + '</div></td></tr>'
    : flowCard(x).replace('colspan="6"', 'colspan="' + layout.cols.length + '"');

  // ---------- 結合: シナリオの区分の欄 ----------
  const covered = (k, item) => scs.some((x) => x.区分 === k && x.覆うもの === item);
  const kubunKinds = hasK ? KUBUNS.filter(([k]) => kubunN(k) > 0) : [];
  const chips = (k) => { const items = (J.覆うべきもの && J.覆うべきもの[k]) || []; return items.length ? '<span class="chips">' + items.map((it) => (covered(k, it) ? '<span class="chip ok">' + esc(it) + '✓</span>' : '<span class="chip none">' + esc(it) + ' 無し</span>')).join('') + '</span>' : ''; };
  const kubunCard = kubunKinds.length ? '<div class="sec so-card kub" data-scope="kubun"><div class="cards-head"><h2>シナリオの区分</h2><span class="sub">区分ごとの件数と、覆うべき経路と連携の覆い具合。押すと、その区分だけに絞る。</span></div><div class="kcards" data-so-keep>'
    + kubunKinds.map(([k, ic, c, sent]) => '<button type="button" class="kcard" data-k="' + k + '" aria-pressed="false"><span class="kc-head"><span class="ticon ti-' + c + '">' + ic + '</span><b class="kc-name">' + k + '</b><span class="kc-n">' + kubunN(k) + ' <small>件</small></span></span><span class="kc-sent">' + esc(sent) + '</span>' + chips(k) + '</button>').join('') + '</div></div>' : '';
  const kPills = hasK ? '<span class="kpills" role="group" aria-label="区分で絞り込む"><span class="lbl">区分</span><button type="button" class="kbtn" data-k="" aria-pressed="true">すべて ' + scs.length + '</button>' + kubunKinds.map(([k]) => '<button type="button" class="kbtn" data-k="' + k + '" aria-pressed="false">' + k + ' ' + kubunN(k) + '</button>').join('') + '</span>' : '';
  const srcSelect = srcFilter ? '<label class="fl">出典 <select class="fsel f-src" aria-label="出典で絞り込む"><option value="">すべて</option>' + ['業務の資料', '詳細設計'].filter((s) => scs.some((x) => x.出典の区分 === s)).map((s) => '<option value="' + s + '">' + s + '(' + scs.filter((x) => x.出典の区分 === s).length + ')</option>').join('') + '</select></label>' : '';

  // ---------- 総合: 業務ごとの「業務の結果と、結果を左右する条件」の欄 ----------
  const condVal = (x, n) => { const c = (x.条件 || []).find((q) => q.名前 === n); return c ? c.値 : null; };
  const condBlock = (B) => {
    const rows = B.items.filter((x) => x.条件 || x.業務の結果);
    if (!rows.length) return '';
    const names = [];
    rows.forEach((x) => (x.条件 || []).forEach((c) => { if (!names.includes(c.名前)) names.push(c.名前); }));
    const results = [];
    rows.forEach((x) => asList(x.業務の結果).forEach((r) => { if (!results.includes(r)) results.push(r); }));
    // 列ごとに、2 件以上のシナリオが持つ値(最も多い値)を基準とし、基準と違う値を太字にする
    const base = {};
    names.forEach((n) => { const cnt = {}; rows.forEach((x) => { const v = condVal(x, n); if (v != null) cnt[v] = (cnt[v] || 0) + 1; }); const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; base[n] = best && best[1] > 1 ? best[0] : null; });
    const head = ['シナリオ'].concat(names, results.length ? ['業務の結果'] : []);
    const trs = rows.map((x) => '<tr><td class="nw">' + scLink(x.ID) + '</td>' + names.map((n) => { const v = condVal(x, n); return '<td class="ctr">' + (v == null ? DASH : base[n] !== null && v !== base[n] ? '<b>' + esc(v) + '</b>' : esc(v)) + '</td>'; }).join('') + (results.length ? '<td>' + (asList(x.業務の結果).length ? esc(asList(x.業務の結果).join('、')) : DASH) + '</td>' : '') + '</tr>');
    return '<div class="sec so-card cond-card" data-scope="cond" data-dom="' + B.dom.k + '" data-biz="' + B.k + '"><div class="cards-head"><h2>' + esc(B.b) + 'の業務の結果と、結果を左右する条件</h2>' + (names.length ? '<span class="sub">条件の組み合わせ 1 つが、シナリオ 1 件</span>' : '') + '</div>'
      + (results.length ? '<div class="rchips" data-so-keep><span class="lbl">業務の結果</span>' + results.map((r) => '<span class="rchip">' + esc(r) + '</span>').join('') + '</div>' : '')
      + table(head, trs, 'cond', head.map((h, i) => (i > 0 && i <= names.length ? 'ctr' : ''))) + '</div>';
  };
  const condCards = S === '総合' ? allBiz.map(condBlock).join('') : '';

  // ---------- 業務の連なり(前と次のシナリオが続く並び) ----------
  const byId = Object.fromEntries(scs.map((x) => [x.ID, x]));
  const seenChain = new Set();
  const chains = [];
  scs.filter((x) => !(x.前のシナリオ || []).length && (x.次のシナリオ || []).length).forEach((s) => {
    const ch = [];
    for (let cur = s; cur && !seenChain.has(cur.ID); cur = byId[(cur.次のシナリオ || [])[0]]) { seenChain.add(cur.ID); ch.push(cur); }
    if (ch.length >= 2) chains.push(ch);
  });
  const chainHtml = chains.length ? '<div class="chain" data-so-keep><span class="lbl">業務の連なり</span>' + chains.map((ch) => '<span class="chain-row">' + ch.map((x) => '<a class="cnode" href="#' + esc(x.ID.toLowerCase()) + '"><span class="mono">' + esc(x.ID) + '</span> ' + esc(stripDirs(x.名前)) + '</a>').join('<span class="arrow" aria-hidden="true">→</span>') + '</span>').join('') + '</div>' : '';

  const scnBody = '<div class="cards-head"><h2>シナリオ</h2><span class="sub">' + scs.length + ' 件(主要 ' + nMain + '、例外 ' + nExc + ')。業務' + (hasDom ? 'とドメイン' : '') + 'ごとの塊で並べている。1 件を押すと、流れが開く。</span></div>' + filterBar(kPills, srcSelect)
    + '<div class="groups">' + tiers((B) => layout ? table(layout.cols.map((c) => c.h), B.items.map((x) => layoutRow(x) + layoutFlow(x)), 'scn2' + (layout.cls ? ' ' + layout.cls : ''), layout.cols.map((c) => c.cls)) : table(['ID', '名前', '種類', '担い手', '段の数', '仮の番号'], B.items.map((x) => scRow(x) + flowCard(x)), 'scn'), (B) => countText(B.items)) + '</div>' + chainHtml;
  const scnPage = '<section class="view" id="scn" hidden>' + kubunCard + condCards + '<div class="sec so-card">' + scnBody + '</div></section>';

  // ---------- 網羅の表 ----------
  const coverRow = (r, i) => '<tr data-r="' + i + '"><td>' + rich(r.確かめるべきもの) + '</td><td class="nw">' + esc(r.種類) + '</td><td class="ids">' + (r.シナリオ.length ? r.シナリオ.map(scLink).join(' ') : '<span class="miss">なし</span>') + '</td><td class="nw ' + (r.網羅 === '○' ? 'covered' : 'nospec') + '">' + esc(r.網羅) + '</td><td>' + (r.確かめていない理由 ? fLink(stripDirs(r.確かめていない理由)) : DASH) + '</td></tr>';
  const coverHead = ['確かめるべきもの', '種類', 'シナリオ', '網羅', '確かめていない理由'];
  const coverOf = (B) => cover.map((r, i) => [r, i]).filter(([r]) => r.シナリオ.some((id) => bizOf[id] === B));
  const loose = cover.map((r, i) => [r, i]).filter(([r]) => r.シナリオ.length === 0);
  const coverGroups = doms.map((D) => {
    const inner = D.bizs.map((B) => { const rows = coverOf(B); return bizBlock(B, table(coverHead, rows.map(([r, i]) => coverRow(r, i))), rows.length + ' 行'); }).join('');
    return hasDom ? '<details class="grp dgrp" open data-dom="' + D.k + '"><summary><b>' + esc(domLabel(D.d)) + '</b><span class="gcount">業務 ' + D.bizs.length + '</span></summary>' + inner + '</details>' : inner;
  }).join('') + (loose.length ? '<details class="grp bgrp loose" open data-loose="1"><summary><b>どの業務のシナリオにも覆われていない行</b><span class="gcount">' + loose.length + ' 行(絞り込みが「すべて」のときだけ出す)</span></summary>' + table(coverHead, loose.map(([r, i]) => coverRow(r, i))) + '</details>' : '');
  const coverPage = pg('cover', '網羅の表', '確かめるべきもの ' + cover.length + ' 件のうち、シナリオで確かめている ' + ok + ' 件、確かめていない ' + ng + ' 件。確かめていない所は、足りない箇所と指摘を持つ。業務の塊で並べ、複数の業務のシナリオが覆う行は、それぞれの塊に出る。',
    filterBar() + '<div class="groups">' + coverGroups + '</div>');

  // ---------- シナリオの補足 ----------
  const tmpPage = pg('tmp', '仮に決めた点', '業務の資料に書かれていないので、シナリオを作るために仮に決めた点。確かめる相手に聞いて、業務の資料を直す。',
    tmpRows.length ? foldTable(tmpRows.length, '仮に決めた点の表', table(['番号', '業務の資料のどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘', '使うシナリオ'], tmpRows.map((r) => '<tr><td class="nw"><span class="tmp">仮-' + r.番号 + '</span></td><td>' + rich(r.テストベースのどこが読めなかったか) + '</td><td>' + rich(r.仮に決めた中身) + '</td><td>' + esc(r.確かめる相手) + '</td><td class="nw">' + (r.指摘 ? fLink(r.指摘) : 'なし') + '</td><td class="ids">' + ((usedBy[r.番号] || []).map(scLink).join(' ') || 'なし') + '</td></tr>'))) : '<p class="sub">仮に決めた点はない</p>');
  const gapsPage = pg('gaps', '足りない箇所', '業務の資料に決まりがなく、シナリオで覆えなかった所(観点表のマス、移るところ、見つからなかった工程の単位)。',
    gapRows.length ? foldTable(gapRows.length, '足りない箇所の表', table(['種類', '名前', '業務の資料のどこに書かれていなかったか', '確かめる相手', '指摘'], gapRows.map((r) => '<tr><td class="nw">' + esc(r.種類) + '</td><td>' + rich(r.名前) + '</td><td>' + rich(r.テストベースのどこに書かれていなかったか) + '</td><td>' + esc(r.確かめる相手) + '</td><td class="nw">' + fLink(r.指摘) + '</td></tr>'))) : '<p class="sub">足りない箇所はない</p>');
  const fRowHtml = (x) => '<details class="frow" id="指摘-' + x.番号 + '"><summary><span class="mono">指摘-' + x.番号 + '</span><span class="kind k-' + esc(x.種類) + '">' + esc(x.種類) + '</span><span class="fplace">' + esc(stripDirs(x.場所)) + '</span><span class="fprob">' + esc(stripDirs(x.問題)) + '</span><span class="fask">' + esc(x.確かめる相手) + '</span></summary>'
    + '<dl class="fbody"><div><dt>場所</dt><dd>' + esc(stripDirs(x.場所)) + '</dd></div><div><dt>確かめる相手</dt><dd>' + esc(x.確かめる相手) + '</dd></div><div><dt>何が問題か</dt><dd>' + esc(stripDirs(x.問題)) + '</dd></div><div><dt>直し方の案</dt><dd>' + esc(stripDirs(x.直し方の案)) + '</dd></div><div><dt>影響</dt><dd>' + esc(stripDirs(x.影響)) + '</dd></div></dl>'
    + '<details class="more"><summary>詳しい記録</summary><code class="so-code">' + esc(x.ファイル) + ':' + esc(x.行) + '</code></details></details>';
  const findingsPage = pg('findings', '業務の資料への指摘', 'この工程に影響のある指摘 ' + fRows.length + ' 件(' + FINDING_KINDS.map((k) => k + ' ' + kindN(k)).join('・') + ')。1 行を押すと、直し方の案と影響が開く。',
    fRows.length ? '<section class="flist"><div class="fhead"><span>番号</span><span>種類</span><span>場所</span><span>何が問題か</span><span>確かめる相手</span></div>' + fRows.map(fRowHtml).join('\n') + '</section>' : '<p class="sub">指摘はありません</p>');
  const splits = rd.見出しの分け方;
  const nRange = splits.filter((r) => r.分け方 === '範囲').length;
  const readPage = pg('read', '読んだ範囲', '業務の資料の ' + rd.ファイル.length + ' ファイルのうち、業務の流れの見出しだけを読んだ。読んだ候補 ' + rd.候補.length + ' 件、見出し ' + splits.length + ' 個(範囲 ' + nRange + '、参照 ' + (splits.length - nRange) + ')。',
    '<h3>読んだファイル</h3>' + (rd.ファイル.length ? table(['業務の資料のファイル', '行の数', '読んだ行の範囲'], rd.ファイル.map((r) => '<tr><td><span class="path" title="' + esc(r.テストベースのファイル) + '"><span class="pbase">' + esc(baseName(r.テストベースのファイル)) + '</span></span></td><td class="num-r">' + r.行の数 + '</td><td>' + esc(r.読んだ行の範囲) + '</td></tr>')) : '<p class="sub">なし</p>')
    + '<h3>読んだ候補</h3>' + (rd.候補.length ? foldTable(rd.候補.length, '候補の表', table(['候補', '書かれている所', '中身の濃さ', '扱い'], rd.候補.map((r) => '<tr><td>' + rich(r.名前) + '</td><td>' + r.出典.map((o) => '<div>' + esc(baseName(o.ファイル)) + '(' + esc(stripDirs(o.見出し)) + '、' + esc(o.行の範囲) + ')</div>').join('') + '</td><td class="nw">' + esc(r.中身の濃さ) + '</td><td>' + esc(r.扱い) + '</td></tr>'))) : '<p class="sub">なし</p>')
    + '<h3>見出しの分け方</h3>' + (splits.length ? foldTable(splits.length, '見出しの分け方の表', table(['業務の資料のファイル', '見出し', '分け方', '決め手になった文', '指摘'], splits.map((r) => '<tr><td><span class="path" title="' + esc(r.ファイル) + '"><span class="pbase">' + esc(baseName(r.ファイル)) + '</span></span></td><td>' + esc(stripDirs(r.見出し)) + '</td><td class="nw"><span class="hk hk-' + (r.分け方 === '範囲' ? 'range' : 'ref') + '">' + esc(r.分け方) + '</span></td><td>' + rich(r.決め手になった文) + '</td><td class="nw">' + (r.指摘 ? fLink(r.指摘) : 'なし') + '</td></tr>'))) : '<p class="sub">見出しの行はない</p>'));

  // ---------- 記録と読み方 ----------
  const recordPage = pg('record', '記録', 'この画面の元にしたシナリオの JSON の、確かめる範囲と回。',
    '<dl class="rec"><div><dt>確かめる範囲</dt><dd>' + esc(stripDirs(J.確かめる範囲)) + '</dd></div><div><dt>回</dt><dd>' + esc(st.回) + '</dd></div><div><dt>前の回のシナリオの JSON</dt><dd>' + esc(baseName(st.前の回)) + '</dd></div><div><dt>業務の資料のファイルの数</dt><dd>' + J.業務の資料.length + ' ファイル</dd></div></dl>'
    + '<details class="more"><summary>詳しい記録</summary><dl class="msec"><div><dt>業務の資料</dt><dd><ul class="baselist">' + J.業務の資料.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul></dd></div></dl></details>');
  const guidePage = pg('guide', '読み方', '確認する人の読み方と、画面の印と語の意味。',
    '<div class="box"><div class="b">確認する人(くり返しの間)</div><ol><li>「今回の状態」で、次にすることと、前の回との差を見る。</li><li>「シナリオ」で、1 件を押して、流れと、始まりの状態と、期待する業務の結果が、業務の資料のとおりかを見る。</li><li>「網羅の表」で、確かめていない所と、その指摘を見る。</li><li>業務の資料の誤りは、業務の資料を直す。AI の作り方の誤りは、チャットで伝える。直したら、スキルを流し直す。</li><li>承認したシナリオから、テストケースを作る(テスト仕様書-' + esc(S) + '.html ができる)。</li></ol></div>'
    + '<dl class="rec"><div><dt><span class="tmp">仮-1</span></dt><dd>業務の資料に書かれていないので、仮に決めた点。中身と確かめる相手は、「仮に決めた点」にある。</dd></div><div><dt>欠落・矛盾・曖昧</dt><dd>欠落: 業務の資料に書かれていない。矛盾: 2 か所以上で値や決まりが食い違う。曖昧: 2 通り以上に読める。</dd></div><div><dt>画面、処理、外部</dt><dd>シナリオの流れの段の種類。画面は人が見る画面、処理は API とバッチと機能、外部はメールと通知と他のシステム。</dd></div></dl>');

  // ---------- サイドバー ----------
  const item = (v, label, n, cls) => '<a class="item' + (cls ? ' ' + cls : '') + '" href="#' + v + '" data-v="' + v + '"><span>' + label + '</span>' + (n == null ? '' : '<span class="cnt' + (v === 'findings' && n > 0 ? ' warn' : '') + '">' + n + '</span>') + '</a>';
  const side = '<nav class="side" aria-label="目次"><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody">'
    + '<div class="stitle">シナリオ</div><div class="sname" title="' + esc(name) + '">' + esc(name).replace(/([_-])/g, '$1<wbr>') + '</div><div class="ssub"><span class="spill">' + esc(S) + '</span><span class="spill">' + esc(st.回) + '</span></div>'
    + item('state', '今回の状態', null, 'top') + item('scn', 'シナリオ', scs.length) + item('cover', '網羅の表', cover.length)
    + '<div class="grp">シナリオの補足</div>' + item('tmp', '仮に決めた点', tmpRows.length) + item('gaps', '足りない箇所', gapRows.length) + item('findings', '業務の資料への指摘', fRows.length) + item('read', '読んだ範囲', rd.ファイル.length)
    + '<div class="sfoot">' + item('record', '記録', null, 'quiet') + item('guide', '読み方', null, 'quiet') + '</div></div></nav>';

  const summary = { stage: S, scenarios: scs.length, main: nMain, exception: nExc, sections: { 網羅: cover.length, 仮に決めた点: tmpRows.length, 足りない箇所: gapRows.length, 業務の資料への指摘: fRows.length, '読んだ範囲-ファイル': rd.ファイル.length, '読んだ範囲-候補': rd.候補.length, 見出しの分け方: splits.length }, ids: scs.map((x) => x.ID), steps: scs.map((x) => x.流れ.length), pages: ['state', 'scn', 'cover', 'tmp', 'gaps', 'findings', 'read', 'record', 'guide'] };
  // HTML の script の中に JSON を埋めるとき、「<」が閉じタグに読まれないように、「<」を文字の表記に置き換える。
  const data = JSON.stringify(J).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(name) + 'のシナリオ(' + esc(S) + ')</title>\n<style>\n' + STYLE + '\n</style>\n<script>\n' + SO_JS + '\n</script></head><body>\n<div class="layout">\n' + side + '\n<main class="page">\n' + band + '\n'
    + [statePage, scnPage, coverPage, tmpPage, gapsPage, findingsPage, readPage, recordPage, guidePage].join('\n')
    + '\n</main></div>\n<script id="summary" type="application/json">' + JSON.stringify(summary).replace(/</g, '\\u003c') + '</script>\n<script id="data" type="application/json">' + data + '</script>\n<script>\n' + SCRIPT + '\n</script></body></html>\n';
}

const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8');
// 明るい表示と暗い表示の切り替えのボタンを作る JS。skill-output.css と同じく、写しを読んで <head> の中に入れる
const SO_JS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output-theme.js'), 'utf8');
// 並び(幅、格子、表示の切り替え)だけを書く。色、余白、文字の大きさは skill-output.css の変数で書く。サイドバーと表と指摘の行の見た目は、テスト仕様書の HTML と同じにする
const CSS_BODY = `
*{box-sizing:border-box}
.layout{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;overflow-x:hidden;background:var(--so-surface);border-right:1px solid var(--so-line);padding:var(--so-space-xl) var(--so-space-md) var(--so-space-2xl) max(var(--so-space-md),env(safe-area-inset-left,0px))}
.tocbtn{display:none}.sidebody{display:flex;flex-direction:column;min-height:100%}
.stitle{font-size:var(--so-text-caption);color:var(--so-sub);padding:0 var(--so-space-sm)}.sname{font-size:var(--so-text-h3);line-height:var(--so-leading-h3);font-weight:var(--so-weight-h1);padding:var(--so-space-2xs) var(--so-space-sm) 0;word-break:keep-all;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden}
.ssub{display:flex;flex-wrap:wrap;gap:var(--so-space-xs);font-size:var(--so-text-caption);color:var(--so-sub);padding:var(--so-space-xs) var(--so-space-sm) var(--so-space-md)}
.spill{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap;border:1px solid var(--so-line);border-radius:var(--so-radius-full);padding:0 var(--so-space-sm)}
.grp{font-size:var(--so-text-caption);color:var(--so-sub);letter-spacing:.04em;margin-top:var(--so-space-lg);border-top:1px solid var(--so-line-row);padding:var(--so-space-md) var(--so-space-md) var(--so-space-xs);font-weight:var(--so-weight-h1)}
.item{position:relative;display:flex;justify-content:space-between;gap:var(--so-space-sm);align-items:baseline;padding:var(--so-space-sm) var(--so-space-md) var(--so-space-sm) var(--so-space-md);border-left:3px solid transparent;border-radius:0 var(--so-radius-sm) var(--so-radius-sm) 0;color:var(--so-fg);text-decoration:none;font-size:var(--so-text-menu)}.item>span:first-child{min-width:0;text-wrap:pretty}.item:not(.on):hover{background:var(--so-th)}.item.on{background:var(--so-accent-soft);border-left-color:var(--so-accent);color:var(--so-accent);font-weight:var(--so-weight-h1)}
.item .cnt{flex:none;font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}.item.on .cnt{font-weight:var(--so-weight-body)}.item .cnt.warn{color:var(--so-fix)}.item.quiet:not(.on){color:var(--so-sub)}
.sfoot{margin-top:auto;padding-top:var(--so-space-sm);border-top:1px solid var(--so-line-row);display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-sm)}.sfoot .item{flex:none}
.page{max-width:1120px;width:100%;margin:0;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) var(--so-space-3xl);overflow-wrap:break-word;display:flex;flex-direction:column;gap:var(--so-space-lg)}
.view{display:flex;flex-direction:column;gap:var(--so-space-lg)}.view[hidden]{display:none}
h1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}
.sec>h3:first-child,.sec>.crumb+h1{margin-top:0}
.crumb{font-size:var(--so-text-caption);color:var(--so-sub)}.sec>p{margin:var(--so-space-sm) 0 0}.lead{color:var(--so-fg);font-size:var(--so-text-body)}
.sub{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}.small{font-size:var(--so-text-caption)}.b{font-weight:var(--so-weight-h1);margin-bottom:var(--so-space-xs)}
.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);letter-spacing:.04em}
.note{font-size:var(--so-text-caption);color:var(--so-sub)}
.mono{font-family:var(--so-mono);font-size:var(--so-text-caption);white-space:nowrap}
.box{padding:0}.box ol,.box ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-xl);font-size:var(--so-text-menu)}
.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-accent-soft);color:var(--so-accent);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap}
.pill{display:inline-block;max-width:100%;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);line-height:var(--so-leading-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg);white-space:nowrap}
dl dt{font-size:var(--so-text-caption);color:var(--so-sub)}dl dd{margin:var(--so-space-2xs) 0 0}
.scroll{overflow-x:auto}
.mx{width:100%;border-collapse:collapse;font-size:var(--so-text-menu);background:var(--so-surface)}
.mx th,.mx td{border:0;border-bottom:1px solid var(--so-line-row);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left}
.mx thead th{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);background:var(--so-th)}
.mx td{min-width:5em;background:var(--so-surface)}.mx td.nw,.mx td.nw *{white-space:nowrap}.mx td.ids{min-width:8em}
.covered{background:var(--so-accent-soft)!important}.nospec{background:var(--so-th)!important;color:var(--so-sub)}
.miss{color:var(--so-fix);font-weight:var(--so-weight-h3)}.num-r{text-align:right;white-space:nowrap}
.num{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.num small{font-size:var(--so-text-menu);font-weight:var(--so-weight-body);color:var(--so-sub)}.gone{color:var(--so-fg)}.new{color:var(--so-fix)}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;overflow:hidden;margin-top:var(--so-space-md)}.kpi{box-shadow:-1px -1px 0 0 var(--so-line-row);padding:var(--so-space-md) var(--so-space-lg);min-width:0;display:grid;grid-template-rows:auto auto auto;align-content:start}.kpi.warn .num{color:var(--so-fix)}
.diff{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);align-items:center;margin-top:var(--so-space-lg)}.dchip{background:var(--so-th);border-radius:var(--so-radius-sm);padding:var(--so-space-xs) var(--so-space-md);font-size:var(--so-text-caption)}.dchip.gone b{color:var(--so-fg)}.dchip.new b{color:var(--so-fix)}
.scope-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md)}.scope-name{margin:0;font-size:var(--so-text-h1);line-height:var(--so-leading-h1);overflow-wrap:anywhere}
.scope-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--so-space-lg);margin:var(--so-space-lg) 0 0}.scope-fields dd{overflow-wrap:anywhere}.path-line{display:block}
.scope-range{border-top:1px solid var(--so-line-row);margin-top:var(--so-space-lg);padding-top:var(--so-space-md)}.scope-range p{margin:var(--so-space-xs) 0 0}
.scopebar{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md);padding:var(--so-space-md) var(--so-space-lg)}.sb-files{min-width:0;overflow-wrap:anywhere;color:var(--so-sub);font-size:var(--so-text-caption)}.sb-next{margin-left:auto;font-size:var(--so-text-caption);color:var(--so-sub);overflow-wrap:anywhere}
.rec{display:grid;gap:var(--so-space-md);margin:var(--so-space-md) 0 0}.rec>div{display:grid;grid-template-columns:12em minmax(0,1fr);gap:var(--so-space-md)}.baselist{margin:0;padding-left:var(--so-space-lg);max-height:24em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}
.msec{display:grid;gap:var(--so-space-md);margin:0}.more>summary{cursor:pointer;font-size:var(--so-text-menu)}.more[open]>summary{margin-bottom:var(--so-space-md)}
.path{display:inline-flex;max-width:100%;min-width:0;vertical-align:bottom;font-family:var(--so-mono);font-size:var(--so-text-caption)}.pbase{flex:0 1 auto;min-width:0;overflow-wrap:anywhere}
.dash::after{content:'–';color:var(--so-line)}
.cards-head{display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-md);align-items:baseline;margin-bottom:var(--so-space-sm)}.cards-head h2{margin:0}
.scn-row{cursor:pointer}.scn-row:hover td{background:var(--so-accent-soft)}.scn-row[aria-expanded="true"] td{background:var(--so-accent-soft)}.scn-row:focus-visible{outline:2px solid var(--so-accent);outline-offset:-2px}
.scn-flow>td{padding:0;background:var(--so-th)}.scn-flow[hidden]{display:none}
.flowcard{padding:var(--so-space-lg) var(--so-space-xl);background:var(--so-th);display:flex;flex-direction:column;gap:var(--so-space-md)}
.fc-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md)}
.fc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--so-space-lg)}.fc-grid dd{overflow-wrap:anywhere}
.steps2{margin:0;padding:0;list-style:none;display:grid;gap:var(--so-space-xs)}.steps2 li{display:grid;grid-template-columns:2em auto minmax(0,1fr) auto;gap:var(--so-space-md);align-items:baseline;padding:var(--so-space-xs) 0;border-top:1px solid var(--so-line-row)}.stn{font-family:var(--so-mono);font-size:var(--so-text-caption);color:var(--so-sub);text-align:right}.stx{overflow-wrap:anywhere}
.who{color:var(--so-sub)}.src{font-size:var(--so-text-caption);color:var(--so-sub);text-align:right;overflow-wrap:anywhere}
.filters{display:flex;flex-wrap:wrap;gap:var(--so-space-md);align-items:center;margin:var(--so-space-sm) 0 var(--so-space-md)}.fl{display:flex;align-items:center;gap:var(--so-space-sm);font-size:var(--so-text-menu);color:var(--so-sub)}.fsel{font:inherit;color:var(--so-fg);background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:var(--so-space-xs) var(--so-space-md);max-width:100%;min-height:36px}
.groups{display:flex;flex-direction:column;gap:var(--so-space-md)}details.grp[hidden]{display:none}details.grp>summary{cursor:pointer;display:flex;flex-wrap:wrap;align-items:baseline;gap:var(--so-space-xs) var(--so-space-md);padding:var(--so-space-sm) var(--so-space-xs);border-top:1px solid var(--so-line-row);font-size:var(--so-text-body)}.gcount{font-size:var(--so-text-caption);color:var(--so-sub)}details.dgrp>details.bgrp{margin-left:var(--so-space-lg)}details.dgrp>summary{background:var(--so-th)}
details.tmore>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu)}details.tmore:not([open])+.tclip tbody>tr:nth-child(n+41){display:none}
.flist{margin-top:var(--so-space-md)}
.fhead,details.frow>summary{display:grid;grid-template-columns:5.5em 4em minmax(0,1.2fr) minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);padding:var(--so-space-sm) var(--so-space-lg);align-items:baseline}
.fhead{background:var(--so-th);font-size:var(--so-text-caption);color:var(--so-sub)}details.frow{border-top:1px solid var(--so-line-row)}details.frow>summary{cursor:pointer;list-style:none;font-size:var(--so-text-menu)}details.frow>summary::-webkit-details-marker{display:none}
.fplace,.fprob,.fask{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fplace{color:var(--so-sub);font-size:var(--so-text-caption)}details.frow[open]>summary .fprob{white-space:normal}
.fbody{margin:0;padding:var(--so-space-sm) var(--so-space-lg) var(--so-space-md);display:grid;gap:var(--so-space-sm);font-size:var(--so-text-menu);background:var(--so-th)}
details.frow:target{outline:2px solid var(--so-accent)}
.kind{justify-self:start;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}
.k-欠落{background:var(--so-th);color:var(--so-fg)}.k-矛盾{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.k-曖昧{background:var(--so-accent-soft);border-color:var(--so-accent-soft);color:var(--so-accent)}
.hk{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}.hk-range{background:var(--so-th);color:var(--so-fg)}.hk-ref{background:var(--so-th);border-color:var(--so-th);color:var(--so-sub)}
:root{--stg-join:#1f3f7a;--stg-join-fill:#1f3f7a;--stg-all:#1b6a3a;--stg-all-fill:#1b6a3a;--ti-in:#2f5fb8;--ti-out:#8a5a1c}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--stg-join:#8fb3ec;--stg-join-fill:#2f5fb8;--stg-all:#7fd49a;--stg-all-fill:#1f7a45;--ti-in:#4a79d0;--ti-out:#b07a2c}}
:root[data-theme="dark"]{--stg-join:#8fb3ec;--stg-join-fill:#2f5fb8;--stg-all:#7fd49a;--stg-all-fill:#1f7a45;--ti-in:#4a79d0;--ti-out:#b07a2c}
.scopebar[data-stg="join"]{--stg:var(--stg-join);--stg-fill:var(--stg-join-fill)}.scopebar[data-stg="all"]{--stg:var(--stg-all);--stg-fill:var(--stg-all-fill)}
.scopebar[data-stg]{border-left:4px solid var(--stg)}.so-theme-toggle{position:absolute;top:var(--so-space-md);right:var(--so-space-md)}
.scn-sentence{margin:0;font-size:var(--so-text-body);overflow-wrap:anywhere}
@media (min-width:761px){.page{padding-top:calc(var(--so-space-md) * 2 + 44px)}}
.stg-pill{background:var(--stg-fill,var(--so-th));border-color:var(--stg-fill,var(--so-line));color:#fff}
.sb-view{flex:1 1 100%;font-size:var(--so-text-menu);overflow-wrap:anywhere}
.ticon{display:inline-flex;align-items:center;justify-content:center;width:1.7em;height:1.7em;border-radius:var(--so-radius-sm);color:#fff;font-size:var(--so-text-caption);font-weight:var(--so-weight-h1);flex:none}.ti-in{background:var(--ti-in)}.ti-out{background:var(--ti-out)}
.kub .cards-head{margin-bottom:var(--so-space-md)}.kcards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--so-space-md)}
.kcard{font:inherit;text-align:left;display:flex;flex-direction:column;gap:var(--so-space-sm);min-width:0;padding:var(--so-space-md) var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg);cursor:pointer}
.kcard[aria-pressed="true"]{border:2px solid var(--so-accent);padding:calc(var(--so-space-md) - 1px) calc(var(--so-space-lg) - 1px)}.kcard:focus-visible{outline:2px solid var(--so-accent);outline-offset:2px}
.kc-head{display:flex;align-items:center;gap:var(--so-space-sm)}.kc-name{font-size:var(--so-text-body)}.kc-n{margin-left:auto;font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:1}.kc-n small{font-size:var(--so-text-caption);font-weight:var(--so-weight-body);color:var(--so-sub)}
.kc-sent{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub)}
.chips{display:flex;flex-wrap:wrap;gap:var(--so-space-xs)}.chip{font-size:var(--so-text-caption);padding:0 var(--so-space-sm);border-radius:var(--so-radius-sm);white-space:nowrap}.chip.ok{background:var(--so-ok-bg);color:var(--so-ok)}.chip.none{background:var(--so-fix-bg);color:var(--so-fix);font-weight:var(--so-weight-h3)}
.kpills{display:flex;flex-wrap:wrap;align-items:center;gap:var(--so-space-sm);margin-right:auto}
.kbtn{font:inherit;font-size:var(--so-text-menu);min-height:36px;padding:0 var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-full);background:var(--so-surface);color:var(--so-fg);cursor:pointer}.kbtn[aria-pressed="true"]{background:var(--so-accent);border-color:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}
.kpill{white-space:nowrap}
.srcpill{font-size:var(--so-text-caption);border:1px solid var(--so-line);border-radius:var(--so-radius-full);padding:0 var(--so-space-md);white-space:nowrap}.sp-biz{background:var(--so-th)}.sp-dd{background:var(--so-warn-bg);border-color:var(--so-warn-bg);color:var(--so-warn)}
.rchips{display:flex;flex-wrap:wrap;align-items:center;gap:var(--so-space-sm);margin:var(--so-space-sm) 0 var(--so-space-md)}.rchip{font-size:var(--so-text-menu);border:1px solid var(--so-line);border-radius:var(--so-radius-full);padding:0 var(--so-space-md)}
.mx .ctr{text-align:center}.cond-card[hidden],.kub[hidden]{display:none}
.chain{display:flex;flex-wrap:wrap;align-items:center;gap:var(--so-space-sm) var(--so-space-md);margin-top:var(--so-space-lg)}.chain-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--so-space-sm)}.cnode{border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:var(--so-space-2xs) var(--so-space-md);font-size:var(--so-text-menu);color:var(--so-fg);text-decoration:none}.arrow{color:var(--so-sub)}
.fc-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
details.grp{margin-top:0;border-top:0;padding:0;font-size:var(--so-text-body);font-weight:var(--so-weight-body);letter-spacing:normal;color:var(--so-fg)}
@media (max-width:1100px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:760px){.layout{padding-top:calc(var(--so-space-md) * 2 + 44px)}.kcards,.fc-grid3{grid-template-columns:minmax(0,1fr)}.mx.scn2 .c-opt{display:none}.mx.scn2 th,.mx.scn2 td{padding:var(--so-space-sm) var(--so-space-xs)}.mx.scn2 td{min-width:0}details.dgrp>details.bgrp{margin-left:0}.mx.scn thead th{white-space:nowrap}.mx.scn th,.mx.scn td{padding:var(--so-space-sm) var(--so-space-xs)}.fl{width:100%}.fsel{flex:1;min-width:0}.layout{display:block}.side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--so-line);padding:var(--so-space-md) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.tocbtn{display:block;width:100%;min-height:44px;padding:0 var(--so-space-xl);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);font-size:var(--so-text-body)}.side:not(.open) .sidebody{display:none}.side.open .sidebody{margin-top:var(--so-space-sm)}.page{padding:var(--so-space-lg) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.scope-fields,.fc-grid{grid-template-columns:minmax(0,1fr)}.rec>div{grid-template-columns:minmax(0,1fr);gap:var(--so-space-2xs)}.fhead{display:none}details.frow>summary{grid-template-columns:5.5em minmax(0,1fr)}.fprob{grid-column:1/-1}.fplace,.fask{display:none}.flowcard{padding:var(--so-space-md)}.steps2 li{grid-template-columns:2em auto minmax(0,1fr)}.steps2 .src{grid-column:2/-1;text-align:left}.sb-next{margin-left:0}.mx.scn th:nth-child(4),.mx.scn td:nth-child(4),.mx.scn th:nth-child(5),.mx.scn td:nth-child(5){display:none}.mx.scn td{min-width:0}}
`;
const STYLE = SO_CSS + '\n' + CSS_BODY;

// ブラウザで動く部分。単体、結合、総合の切り替えは持たない
const SCRIPT = `var VIEWS=['state','scn','cover','tmp','gaps','findings','read','record','guide'];
function rows(){return Array.prototype.slice.call(document.querySelectorAll('.scn-row'));}
function setOpen(row,open){
 var f=document.getElementById('flow-'+row.dataset.sc);if(!f)return;
 row.setAttribute('aria-expanded',String(open));f.hidden=!open;
}
function toggle(row){setOpen(row,row.getAttribute('aria-expanded')!=='true');}
function show(){
 var h=decodeURIComponent(location.hash.slice(1)),v='scn',target=null,m;
 if(VIEWS.indexOf(h)>=0)v=h;
 else if(/^sc-\\d+$/i.test(h)){v='scn';target=h.toUpperCase();}
 else if(/^指摘-\\d+$/.test(h)){v='findings';target=h;}
 document.querySelectorAll('.view').forEach(function(e){e.hidden=e.id!==v;});
 document.querySelectorAll('.side .item').forEach(function(a){var on=a.dataset.v===v;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(v==='scn'&&target){var r=rows().filter(function(x){return x.dataset.sc===target;})[0];if(r){document.querySelectorAll('.fsel').forEach(function(x){x.value='';});setK('');var g=r.closest('details.bgrp');if(g)g.open=true;var gd=r.closest('details.dgrp');if(gd)gd.open=true;setOpen(r,true);r.scrollIntoView();}}
 else if(v==='findings'&&target){var d=document.getElementById(target);if(d){d.open=true;d.scrollIntoView();}}
 else window.scrollTo(0,0);
 var side=document.querySelector('.side');side.classList.remove('open');var b=side.querySelector('.tocbtn');if(b)b.setAttribute('aria-expanded','false');
}
function curK(){var b=document.querySelector('.kbtn[aria-pressed="true"]');return b?b.dataset.k:'';}
function setK(k){
 document.querySelectorAll('.kbtn').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.k===k));});
 document.querySelectorAll('.kcard').forEach(function(c){c.setAttribute('aria-pressed',String(k!==''&&c.dataset.k===k));});
 filt();
}
function filt(){
 var d=document.querySelector('.f-dom'),dv=d?d.value:'',bv=document.querySelector('.f-biz').value;
 var kv=curK(),sf=document.querySelector('.f-src'),sv=sf?sf.value:'';
 rows().forEach(function(r){var off=(kv!==''&&r.dataset.k!==kv)||(sv!==''&&r.dataset.src!==sv);r.hidden=off;var f=document.getElementById('flow-'+r.dataset.sc);if(f)f.hidden=off||r.getAttribute('aria-expanded')!=='true';});
 document.querySelectorAll('.f-biz option[data-dom]').forEach(function(o){var off=dv!==''&&o.dataset.dom!==dv;o.hidden=off;o.disabled=off;});
 if(bv&&dv){var o=document.querySelector('.f-biz option[value="'+bv+'"]');if(o&&o.dataset.dom!==dv){bv='';document.querySelectorAll('.f-biz').forEach(function(x){x.value='';});}}
 document.querySelectorAll('details.grp').forEach(function(g){
  var off=false;
  if(g.dataset.loose)off=dv!==''||bv!=='';
  else if(g.classList.contains('dgrp'))off=(dv!==''&&g.dataset.dom!==dv)||(bv!==''&&g.querySelector('.bgrp[data-biz="'+bv+'"]')===null);
  else off=(dv!==''&&g.dataset.dom!==dv)||(bv!==''&&g.dataset.biz!==bv);
  if(!off&&!g.classList.contains('dgrp')&&g.querySelector('.scn-row')&&!g.querySelector('.scn-row:not([hidden])'))off=true;
  g.hidden=off;
 });
 document.querySelectorAll('details.dgrp').forEach(function(g){if(!g.hidden&&g.querySelector('.scn-row')&&!g.querySelector('.scn-row:not([hidden])'))g.hidden=true;});
 document.querySelectorAll('.cond-card').forEach(function(c){c.hidden=(dv!==''&&c.dataset.dom!==dv)||(bv!==''&&c.dataset.biz!==bv);});
}
document.addEventListener('change',function(e){
 var t=e.target;if(!t.classList||!t.classList.contains('fsel'))return;
 var c=t.classList.contains('f-dom')?'.f-dom':'.f-biz';
 document.querySelectorAll(c).forEach(function(x){x.value=t.value;});
 if(c==='.f-dom'){document.querySelectorAll('.f-biz').forEach(function(x){x.value='';});}
 filt();
});
document.addEventListener('click',function(e){
 if(!e.target.closest)return;
 var b=e.target.closest('.tocbtn');if(b){var n=b.closest('.side');n.classList.toggle('open');b.setAttribute('aria-expanded',n.classList.contains('open')?'true':'false');return;}
 var kb=e.target.closest('.kbtn');if(kb){setK(kb.dataset.k);return;}
 var kc=e.target.closest('.kcard');if(kc){setK(kc.getAttribute('aria-pressed')==='true'?'':kc.dataset.k);return;}
 var r=e.target.closest('.scn-row');if(r&&!e.target.closest('a')){toggle(r);}
});
document.addEventListener('keydown',function(e){
 var r=e.target.closest&&e.target.closest('.scn-row');
 if(r&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggle(r);}
});
(function(){var f=rows()[0];if(f&&!location.hash)setOpen(f,true);})();
window.addEventListener('hashchange',show);filt();show();`;

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || !args[0] || !args[1]) {
    process.stderr.write('理由: 引数が、node render-scenarios-html.js <シナリオの JSON のパス> <出力する HTML のパス> の形でない\nユーザーが次にすること: 引数をこの形にそろえて、もう一度実行する\n');
    process.exit(2);
  }
  const [jsonPath, outPath] = args;
  let J;
  try { J = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を読めない(' + (e.code || e.message) + ')', 'シナリオの JSON のパスと中身の書き方を確かめてから、もう一度実行する'); }
  const errors = validateFile(jsonPath, { stageRules: false });
  if (errors.length) fail(jsonPath + ' が、シナリオの JSON の形から外れている。\n' + errors.join('\n'), 'node check-scenarios-json.js で外れた箇所を確かめて直してから、もう一度実行する');
  const html = build(J);
  try { fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true }); fs.writeFileSync(outPath, html); } catch (e) { fail(outPath + ' を書けない(' + e.code + ')', '出力する HTML のフォルダに書けるかを確かめてから、もう一度実行する'); }
  process.stdout.write('書いた: ' + outPath + '(シナリオ ' + J.シナリオ.length + ' 件)\n');
}

module.exports = { build };
