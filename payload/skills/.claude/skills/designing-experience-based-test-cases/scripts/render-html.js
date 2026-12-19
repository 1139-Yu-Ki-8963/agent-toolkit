#!/usr/bin/env node
// 経験ベースのテストケースの md 1 本から、同じ名前の .html に、テスト仕様書と網羅表の 2 つの画面を持つ 1 ファイルの HTML を書く。
// 使い方: node render-html.js <テストケースの md のパス>
// 終了コード: 0 は書けた、1 は md を読めないか形が違うか HTML を書けない(標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const NAME_RE = /^テストケース-(単体|結合|総合)-経験ベース(?:-\d+)?\.md$/;
const HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', '結果(合格、不合格、保留)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'], OLD_HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', '準備', '手順', '期待結果', '結果(合格、不合格、未実施)', '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const KEYS = ['id', 'target', 'viewpoint', 'check', 'technique', 'precondition', 'prev', 'preparation', 'steps', 'expected', 'result', 'actual', 'date', 'tester', 'evidence'];
const HEADS = {
  '今回の状態': ['項目', '値'],
  '網羅': ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'],
  '仕様のトレーサビリティ': ['行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'],
  '経験ベースの技法の選定': ['テスト条件', 'エラー推測', 'チェックリストベースのテスト', '探索的テスト'],
  '仮に決めた点': ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'],
  '足りない箇所': ['技法と項目', 'テストベースのどこに書かれていなかったか(見た資料と節)', '確かめる相手', '指摘の番号'],
  'テストしない範囲': ['範囲の外と決めたもの', '理由'],
};
const REQUIRED = ['網羅', '仮に決めた点'];
const TECHS = HEADS['経験ベースの技法の選定'].slice(1);
const KINDS = ['誤りの型', 'チェックリストの項目', 'テストチャーター'];

function fail(msg) { process.stderr.write('失敗: ' + msg + '\n'); process.exit(1); }
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function splitRow(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; continue; }
    if (t[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseMd(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { fail(file + ' を読めない(' + e.code + ')'); }
  const lines = text.split(/\r?\n/);
  const titleLine = lines.find(l => /^# /.test(l));
  if (!titleLine) fail(file + ' が 1 行目の見出し「# <工程>のテストケース」を持たない');
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^- (テストベース|確かめる範囲|テスト環境):\s*(.*)$/);
    if (m && !(m[1] in meta)) meta[m[1]] = m[2];
  }
  const sections = [{ heading: null, tables: [] }];
  for (let i = 0; i < lines.length; i++) {
    if (/^## /.test(lines[i])) { sections.push({ heading: lines[i].slice(3).trim(), tables: [] }); continue; }
    if (!(/^\|/.test(lines[i]) && i + 1 < lines.length && /^\|\s*-/.test(lines[i + 1]))) continue;
    const head = splitRow(lines[i]);
    const rows = [];
    for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(splitRow(lines[i]));
    sections[sections.length - 1].tables.push({ head, rows });
    i--;
  }
  const main = sections[0].tables[0];
  if (!main || ![HEADER, OLD_HEADER].some(h => main.head.join('|') === h.join('|'))) fail(file + ' のテストケースの表の見出しの行が 15 列(古い md は、列「つながる前の行」のない 14 列)の決まった形でない');
  const cases = main.rows.map(r => {
    if (r.length !== main.head.length) fail(file + ' の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、見出しの列の数 ' + main.head.length + ' 個でない');
    return Object.fromEntries((main.head.length === HEADER.length ? KEYS : KEYS.filter(k => k !== 'prev')).map((k, j) => [k, r[j]]));
  });
  const sec = name => sections.find(s => s.heading === name);
  const table = name => {
    const s = sec(name);
    if (!s) { if (REQUIRED.includes(name)) fail(file + ' が、節「' + name + '」を持たない'); return null; }
    const t = s.tables[0];
    const want = HEADS[name];
    if (!t || t.head.join('|') !== want.join('|')) fail(file + ' の節「' + name + '」の表の見出しが「' + want.join('、') + '」でない');
    t.rows.forEach(r => { if (r.length !== want.length) fail(file + ' の節「' + name + '」の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、' + want.length + ' 個でない'); });
    return t;
  };
  const tables = Object.fromEntries(Object.keys(HEADS).map(k => [k, table(k)]));
  const stage = path.basename(file).match(NAME_RE)[1];
  return { stage, file: path.basename(file), base: meta['テストベース'] || '', range: meta['確かめる範囲'] || '', env: meta['テスト環境'] || '', cases, tables, read: (sec('読んだ範囲') || { tables: [] }).tables };
}

// 文の中の「フォルダ/…/ファイル名.拡張子」は、ファイル名だけにする。フォルダ付きの場所は、「詳しい記録」の中に出す
const shortPath = s => String(s).replace(/(?:[^\s、。()()「」『』`<>|:/]+\/)+([^\s、。()()「」『』`<>|:/]+\.[A-Za-z0-9]+)/g, '$1');
// 文の中の TC-番号、仮-番号、「画面の外:」に印を付ける(md にない TC-番号は、リンクにしない)
let CUR_IDS = new Set();
let STAGE = '';
const tcId = id => STAGE + '-' + id.toLowerCase();
const tcA = id => CUR_IDS.has(id) ? '<a class="mono" href="#' + esc(tcId(id)) + '">' + id + '</a>' : '<span class="mono miss" title="この md にないテストケース">' + id + '</span>';
const R = s => esc(shortPath(s)).replace(/TC-\d+/g, tcA).replace(/仮-\d+/g, t => '<span class="tmp">' + t + '</span>').replace(/画面の外:/g, '<span class="off">画面の外</span>');
function numbered(s) {
  const map = new Map();
  for (const p of String(s).split(/\s(?=\d+\.\s)/)) { const m = p.match(/^(\d+)\.\s*(.*)$/); if (m) map.set(+m[1], m[2]); }
  return map;
}
const resultOf = c => c.result || '未実施';
const splitBases = s => String(s || '').split('、').map(x => x.trim()).filter(Boolean);
const simple = (t, empty, wide) => t && t.rows.length ? '<div class="scroll"><table class="mx' + (wide ? ' wide' : '') + '"><thead><tr>' + t.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + t.rows.map(r => '<tr>' + r.map(x => '<td>' + R(shortPath(x)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">' + empty + '</p>';

function renderSpec(doc) {
  const S = doc.stage;
  const tmpById = Object.fromEntries(((doc.tables['仮に決めた点'] || {}).rows || []).map(r => [r[0], r]));
  const counts = {};
  doc.cases.forEach(c => { counts[resultOf(c)] = (counts[resultOf(c)] || 0) + 1; });
  const st = doc.tables['今回の状態'];
  const statePanel = st ? '<div class="st" aria-label="今回の状態"><div class="st-head"><h2>今回の状態</h2></div><dl class="facts">' + st.rows.map(r => '<div><dt>' + esc(r[0]) + '</dt><dd>' + R(r[1]) + '</dd></div>').join('') + '</dl></div>' : '<p class="sub">この md は節「今回の状態」を持たない。</p>';
  const cards = doc.cases.map(c => {
    const steps = numbered(c.steps), exp = numbered(c.expected);
    const nums = [...new Set([...steps.keys(), ...exp.keys()])].sort((a, b) => a - b);
    const rows = nums.length ? nums.map(k => '<tr><td class="mono dim">' + k + '</td><td>' + R(steps.get(k) || '') + '</td><td>' + (exp.has(k) ? R(exp.get(k)) : '<span class="faint">この手順では見ない</span>') + '</td></tr>').join('') : '<tr><td class="mono dim">1</td><td>' + R(c.steps) + '</td><td>' + R(c.expected) + '</td></tr>';
    const used = [...new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])];
    const tmpHtml = used.length ? '<div class="tmpbox"><div class="lbl warn">仕様に書かれていない点(このテストケースで仮に決めたこと)</div><ul>' + used.map(t => '<li><span class="tmp">' + t + '</span> ' + (tmpById[t] ? esc(tmpById[t][1]) + '。' + esc(tmpById[t][2]) + '。<span class="sub">確かめる相手: ' + esc(tmpById[t][3]) + '</span>' : '<span class="sub">節「仮に決めた点」にない</span>') + '</li>').join('') + '</ul></div>' : '';
    const dash = v => v ? esc(v) : 'なし';
    return '<article id="' + esc(tcId(c.id)) + '" class="card"><header><span class="mono">' + esc(c.id) + '</span><h3>' + esc(c.check) + '</h3><span class="pill r-' + esc(resultOf(c)) + '">' + esc(resultOf(c)) + '</span></header>'
      + '<dl class="grid3"><div><dt>対象</dt><dd>' + esc(c.target.split('/').join(' / ')) + '</dd></div><div><dt>テスト観点</dt><dd>' + esc(c.viewpoint) + '</dd></div><div><dt>テスト技法</dt><dd>' + esc(c.technique) + '</dd></div><div><dt>1. 準備</dt><dd>' + R(c.preparation) + '</dd></div><div class="span2"><dt>2. 前提条件</dt><dd>' + R(c.precondition) + '</dd></div>' + (c.prev === undefined ? '' : '<div class="span2"><dt>つながる前の行</dt><dd>' + R(c.prev) + '</dd></div>') + '</dl>'
      + '<div class="scroll"><table class="tbl"><thead><tr><th style="width:56px">No.</th><th>手順</th><th style="width:48%">期待結果</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + tmpHtml
      + '<dl class="grid4 res"><div><dt>実際の結果</dt><dd>' + dash(c.actual) + '</dd></div><div><dt>実施日</dt><dd>' + dash(c.date) + '</dd></div><div><dt>実施者</dt><dd>' + dash(c.tester) + '</dd></div><div><dt>証跡と不具合の番号</dt><dd>' + dash(c.evidence) + '</dd></div></dl></article>';
  }).join('\n');
  const list = doc.cases.map(c => '<tr><td class="mono"><a href="#' + esc(tcId(c.id)) + '">' + esc(c.id) + '</a></td><td>' + esc(c.check) + '</td><td>' + esc(c.technique) + '</td><td><span class="pill r-' + esc(resultOf(c)) + '">' + esc(resultOf(c)) + '</span></td></tr>').join('') || '<tr><td colspan="4" class="sub">テストケースはありません</td></tr>';
  return '<div class="view" id="spec-' + esc(S) + '" hidden><section class="so-card"><div><h1>' + esc(S) + 'の経験ベースのテスト仕様書</h1>' + (doc.range ? '<p class="sub">' + esc(doc.range) + '</p>' : '') + '</div>\n' + statePanel
    + '\n<div class="box grid3 read"><div><div class="b">読み方 <span class="role">テストを行う人</span></div><ol><li>「準備」のものを用意する。</li><li>「前提条件」の状態にする。</li><li>手順を 1 から順に行い、同じ番号の期待結果と合うかを見る。探索的テストは、手順のチャーターの目的と範囲を、時間の枠の中で探索する。</li><li>結果を、テストケースの md の結果の列に書く。</li></ol></div>'
    + '<div class="sub legend span2"><div><span class="tmp">仮-1</span> 仕様に書かれていないので、仮に決めた点。中身と確かめる相手は、各テストケースの下にある。</div><div><span class="off">画面の外</span> 受信箱、API の応答のような、画面でない所で確かめる結果。</div><div>この HTML は、ブラックボックステストの「テスト仕様書.html」に入らない。</div></div></div>'
    + '\n<dl class="facts"><div><dt>テストベース</dt><dd>' + splitBases(doc.base).length + ' ファイル(<a href="#bases">詳しい記録</a>に一覧)</dd></div><div><dt>テスト環境</dt><dd>' + (doc.env ? esc(doc.env) : '<span class="sub">実施するときに書く</span>') + '</dd></div><div><dt>テストケース</dt><dd>' + doc.cases.length + ' 件</dd></div><div><dt>結果</dt><dd>' + (Object.entries(counts).map(([k, v]) => '<span class="pill r-' + esc(k) + '">' + esc(k) + ' ' + v + '</span>').join(' ') || 'なし') + '</dd></div></dl></section>'
    + '\n<section class="box0 so-card"><div class="scroll"><table class="tbl"><thead><tr><th>ID</th><th>確かめること</th><th>テスト技法</th><th>結果</th></tr></thead><tbody>' + list + '</tbody></table></div></section>\n' + cards + '\n</div>';
}

function renderCoverage(doc) {
  const S = doc.stage;
  const cov = doc.tables['網羅'].rows;
  const trace = doc.tables['仕様のトレーサビリティ'];
  const techs = doc.tables['経験ベースの技法の選定'];
  const kinds = [...KINDS, ...new Set(cov.map(r => r[1]).filter(k => !KINDS.includes(k)))];
  const byKind = kinds.map(k => [k, cov.filter(r => r[1] === k)]).filter(([, rs]) => rs.length);
  const ok = cov.filter(r => r[3] === '○').length;
  const used = TECHS.filter((t, j) => techs && techs.rows.some(r => /^使った/.test(r[j + 1])));
  const card = (label, big, unit, text) => '<div class="box"><div class="lbl">' + label + '</div><div class="big">' + big + ' <span>' + unit + '</span></div><div>' + text + '</div></div>';
  const covHtml = byKind.length ? '<div class="scroll"><table class="mx"><thead><tr><th>種類</th><th>確かめるべきもの</th><th>テストケース</th><th>網羅</th><th>確かめていない理由</th></tr></thead><tbody>' + byKind.map(([k, rs]) => rs.map((r, j) => '<tr>' + (j === 0 ? '<th rowspan="' + rs.length + '">' + esc(k) + '</th>' : '') + '<td>' + R(r[0]) + '</td><td>' + R(r[2]) + '</td><td class="' + (r[3] === '○' ? 'covered' : 'nospec') + '">' + esc(r[3]) + '</td><td>' + R(r[4]) + '</td></tr>').join('')).join('') + '</tbody></table></div>' : '<p class="sub">網羅の行はない。</p>';
  const techHtml = techs && techs.rows.length ? '<div class="scroll"><table class="mx wide"><thead><tr>' + techs.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + techs.rows.map(r => '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map(c => { const m = c.match(/^(使った|見送った):\s*(.*)$/); return '<td class="' + (m && m[1] === '使った' ? 'use' : 'skip') + '">' + (m ? '<b>' + m[1] + '</b>: ' + R(m[2]) : R(c)) + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">技法の選定の行はない。</p>';
  const read = doc.read.map(t => simple(t, 'なし')).join('');
  return '<div class="view" id="coverage-' + esc(S) + '" hidden><section class="so-card"><div><h1>' + esc(S) + 'の経験ベースのテストの網羅表</h1><p class="sub">経験ベースの技法(エラー推測、チェックリストベースのテスト、探索的テスト)で確かめるべきものの全部を並べ、テストケースにしたもの、見送ったものと理由を示す。</p></div>'
    + '\n<div class="grid3">' + card('1. 網羅', ok, '/ ' + cov.length + ' 行を確かめた', byKind.map(([k, rs]) => esc(k) + ' ' + rs.length).join('、') || 'なし') + card('2. 経験ベースの技法', used.length, '/ ' + TECHS.length + ' 技法を使った', esc(used.join('、') || 'なし')) + card('3. 仕様', trace ? trace.rows.length : 0, '行を見た', 'テストベース ' + splitBases(doc.base).length + ' ファイル') + '</div></section>'
    + '\n<section class="so-card"><h2>1. 網羅</h2>' + covHtml + '</section>\n<section class="so-card"><h2>2. 経験ベースの技法の選定</h2>' + techHtml + '</section>'
    + '\n<section class="so-card"><h2>3. 仕様のトレーサビリティ</h2>' + simple(trace, 'この md は節「仕様のトレーサビリティ」の行を持たない。', true) + '</section>'
    + '\n<section class="so-card"><h2>4. 仮に決めた点、足りない箇所、テストしない範囲、読んだ範囲</h2><h3>仮に決めた点</h3>' + simple(doc.tables['仮に決めた点'], 'なし') + '<h3>足りない箇所</h3>' + simple(doc.tables['足りない箇所'], 'なし') + '<h3>テストしない範囲</h3>' + simple(doc.tables['テストしない範囲'], 'なし') + '<h3>読んだ範囲</h3>' + (read || '<p class="sub">なし</p>') + '</section>\n</div>';
}

// 明るい表示と暗い表示の切り替えのボタンを作る JS。skill-output.css と同じく、写しを読んで <head> の中に入れる
const SO_JS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output-theme.js'), 'utf8');
const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8'); const STYLE = SO_CSS + "\n\n \n*{box-sizing:border-box}\n\n.page{max-width:1180px;margin:0 auto;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:var(--so-space-xl)}\n.view{display:flex;flex-direction:column;gap:var(--so-space-xl)}.view[hidden]{display:none}\n.topnav{display:flex;flex-wrap:wrap;gap:var(--so-space-md);justify-content:space-between}\n.topnav nav{display:flex;border:1px solid var(--so-line);border-radius:var(--so-radius-md);overflow:hidden;background:var(--so-surface)}\n.topnav a{padding:var(--so-space-sm) var(--so-space-md);font-size:var(--so-text-menu);border-radius:var(--so-radius-sm);color:var(--so-sub);text-decoration:none}.topnav a.on{background:var(--so-accent-soft);color:var(--so-accent);font-weight:var(--so-weight-h3)}\nh1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}\n.sub{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}.faint{color:var(--so-sub)}.dim{color:var(--so-sub)}.b{font-weight:var(--so-weight-h1);margin-bottom:var(--so-space-xs)}\n.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);letter-spacing:.04em}.lbl.warn{color:var(--so-warn)}\n.mono{font-family:var(--so-mono);font-size:var(--so-text-caption);white-space:nowrap}\n.card{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);overflow:hidden}.box0{overflow:hidden}.box{background:var(--so-th);border-radius:var(--so-radius-md);padding:var(--so-space-lg) var(--so-space-xl)}\n.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--so-space-md) var(--so-space-3xl)}.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-sm) var(--so-space-2xl)}\n.read ol{margin:0;padding-left:1.4em;font-size:var(--so-text-menu)}.legend{display:flex;flex-direction:column;gap:var(--so-space-sm)}\n.role{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-accent);background:var(--so-accent-soft);border-radius:var(--so-radius-sm);padding:var(--so-space-2xs) var(--so-space-sm);white-space:nowrap}\n.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-warn-bg);color:var(--so-warn);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap}\n.off{font-size:var(--so-text-caption);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-xs);white-space:nowrap}\n.pill{display:inline-block;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);background:var(--so-th);color:var(--so-sub);white-space:nowrap}\n.pill.r-合格{background:var(--so-ok-bg);color:var(--so-ok)}.pill.r-不合格{background:var(--so-fix-bg);color:var(--so-fix)}\n.facts{margin:var(--so-space-md) 0 0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;overflow:hidden}\n.facts>div{box-shadow:-1px -1px 0 0 var(--so-line-row);padding:var(--so-space-md) var(--so-space-lg)}.facts dt,dl dt{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub)}dl dd{margin:var(--so-space-2xs) 0 0}\n.scroll{overflow-x:auto}\n.tbl{width:100%;border-collapse:collapse;font-size:var(--so-text-menu)}.tbl th{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);text-align:left;background:var(--so-th);padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line-row)}.tbl td{padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line-row);vertical-align:top}\n.card header{display:flex;gap:var(--so-space-md);align-items:baseline;padding:var(--so-space-lg) var(--so-space-xl);border-bottom:1px solid var(--so-line-row)}.card h3{margin:0;flex:1}\n.card>dl{margin:0;padding:var(--so-space-lg) var(--so-space-xl)}.span2{grid-column:span 2}\n.tmpbox{background:var(--so-warn-bg);padding:var(--so-space-md) var(--so-space-xl);font-size:var(--so-text-menu)}.tmpbox ul{margin:var(--so-space-xs) 0 0;padding-left:1.2em}\n.res{border-top:1px dashed var(--so-line);font-size:var(--so-text-menu)}\n.st-head{display:flex;flex-wrap:wrap;gap:var(--so-space-sm) var(--so-space-lg);align-items:baseline;margin-top:var(--so-space-lg)}.st-head h2{margin:0}\n.big{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1)}.big span{font-size:var(--so-text-body);font-weight:var(--so-weight-body);color:var(--so-sub)}\n.mx{border-collapse:collapse;font-size:var(--so-text-menu);background:var(--so-surface);width:100%}.mx.wide{min-width:1000px}\n.mx th,.mx td{border:0;border-bottom:1px solid var(--so-line-row);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left}.mx thead th{background:var(--so-th);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub)}\n.covered,.use{background:var(--so-ok-bg)}.nospec{background:var(--so-warn-bg);color:var(--so-warn)}.skip{color:var(--so-sub)}\n.miss{color:var(--so-fix);font-weight:var(--so-weight-h3)}\n @media (max-width:760px){.grid3,.grid4,.facts{grid-template-columns:1fr}.span2{grid-column:auto}}\n.page{overflow-wrap:break-word}.page .mono,.page .tmp,.page .off,.page .so-code{overflow-wrap:normal}\n.tbl td .pill,.tbl td .mono,.tbl td:first-child a{white-space:nowrap;overflow-wrap:normal}\n.tbl{min-width:560px}\n.topnav nav{flex-wrap:wrap}.topnav a{white-space:nowrap}\n.bases summary{cursor:pointer}.bases.so-card ul{margin:var(--so-space-sm) 0 0;padding-left:1.2em;max-height:16em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}\n.mx tbody th{text-align:left;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);background:var(--so-th)}\n @media (max-width:760px){.topnav{flex-direction:column}.topnav a{flex:1 1 auto;text-align:center;padding:var(--so-space-sm) var(--so-space-md);font-size:var(--so-text-menu)}}";
const CLIENT = "var S=%STAGE%;function show(){var h=decodeURIComponent(location.hash.slice(1));var v='spec',t=null;if(h==='coverage'||h==='coverage-'+S)v='coverage';else if(h==='bases'){document.getElementById('bases').open=true;t='bases';}else if(h.indexOf(S+'-tc-')===0)t=h;document.querySelectorAll('.view').forEach(function(e){e.hidden=e.id!==v+'-'+S;});document.querySelectorAll('[data-v]').forEach(function(a){a.classList.toggle('on',a.dataset.v===v);});var e=t&&document.getElementById(t);if(e)e.scrollIntoView();else window.scrollTo(0,0);}window.addEventListener('hashchange',show);show();";

function renderPage(doc) {
  STAGE = doc.stage;
  CUR_IDS = new Set(doc.cases.map(c => c.id));
  const bases = splitBases(doc.base);
  const summary = { stage: doc.stage, file: doc.file, cases: doc.cases.length, coverage: doc.tables['網羅'].rows.length, ids: doc.cases.map(c => c.id) };
  const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(doc.stage) + 'の経験ベースのテスト仕様書</title>\n<style>\n' + STYLE +'\n</style>\n<script>\n' + SO_JS + '\n</script></head><body>\n<div class="page">'
    + '\n<div class="topnav"><nav aria-label="画面"><a href="#spec-' + esc(doc.stage) + '" data-v="spec">経験ベースのテスト仕様書</a><a href="#coverage-' + esc(doc.stage) + '" data-v="coverage">網羅表</a></nav></div>'
    + '\n<details class="bases so-card" id="bases"><summary>詳しい記録</summary><div class="sub">元の md: ' + esc(doc.file) + '</div><ul>' + bases.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul></details>'
    + '\n' + renderSpec(doc) + '\n' + renderCoverage(doc) + '\n</div>\n<script id="summary" type="application/json">' + json(summary) + '</script>\n<script>' + CLIENT.replace('%STAGE%', json(doc.stage)) + '</script></body></html>\n';
}

const args = process.argv.slice(2);
if (args.length !== 1) { process.stderr.write('使い方: node render-html.js <テストケースの md のパス>\n'); process.exit(2); }
const mdPath = args[0];
if (!NAME_RE.test(path.basename(mdPath))) fail(mdPath + ' の名前が「テストケース-<工程>-経験ベース.md」か「テストケース-<工程>-経験ベース-<番号>.md」の形でない');
const out = mdPath.replace(/\.md$/, '.html');
const doc = parseMd(mdPath);
try { fs.writeFileSync(out, renderPage(doc)); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
process.stdout.write('書いた: ' + out + '(' + doc.stage + ' ' + doc.cases.length + ' 件。網羅 ' + doc.tables['網羅'].rows.length + ' 行)\n');
