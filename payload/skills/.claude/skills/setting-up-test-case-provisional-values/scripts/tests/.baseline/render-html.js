#!/usr/bin/env node
// 目的: テストケースの md と指摘のデータから、1 ファイルの HTML「テスト仕様書.html」を書く。
// 引数: <出力先のフォルダ> [--findings <指摘の材料の JSON>] か --list <出力先のフォルダ>
// 読むもの: 出力先のフォルダの md と HTML、md の行「- 突き合わせの表:」が指すファイル、指摘の材料の JSON、references/テスト観点表.md、assets/skill-output.css
// 書くもの: 出力先のフォルダの「テスト仕様書.html」(--list では書かない)
// 終了コード: 0 は成功。1 は読めないか形が違うか書けない。2 は呼び出しの誤り
//
// 出力先のフォルダの、工程ごとのテストケースの md(番号の最も大きいもの)と、テストベースへの指摘のデータから、
// テスト仕様書、網羅表、テストベースへの指摘を、左のサイドバーの項目ごとに出す 1 ファイルの HTML「テスト仕様書.html」を書く。
// 指摘のデータは、この HTML の中に持ち、同じ工程の指摘だけを入れ替える。
// 使い方:
//   node render-html.js <出力先のフォルダ>                              md と指摘のデータから HTML を書き直す
//   node render-html.js <出力先のフォルダ> --findings <指摘の材料の JSON>  指摘のデータを入れ替えてから書き直し、番号の対応を標準出力に JSON で出す
//   node render-html.js --list <出力先のフォルダ>                       既にある指摘の番号、種類、場所、何が問題か、工程を JSON で出す
// 終了コード: 0 は書けた(--list は読めた)、1 は読めないか形が違うか書けない(references/テスト観点表.md の 3 つの表を含む。標準エラーに「失敗:」)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');

const RESULT_HEAD = '結果(合格、不合格、保留)', OLD_RESULT_HEAD = '結果(合格、不合格、未実施)', HEADER = ['ID', '対象', 'テスト観点', '確かめること', 'テスト技法', '前提条件', 'つながる前の行', '準備', '手順', '期待結果', RESULT_HEAD, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'], OLD_HEADER = HEADER.filter(h => h !== 'つながる前の行');
const KEYS = ['id', 'target', 'viewpoint', 'check', 'technique', 'precondition', 'prev', 'preparation', 'steps', 'expected', 'result', 'actual', 'date', 'tester', 'evidence'];
const HEADS = {
  '網羅': ['確かめるべきもの', '種類', 'テストケース', '網羅', '確かめていない理由'],
  '今回の状態': ['項目', '値'],
  '仕様のトレーサビリティ': ['行', '原文', '扱い', '決まり', '挙げた人', 'テストケース', '期待結果の導き方か理由'],
  'テスト技法の選定': ['テスト条件', '境界値分析', '同値分割法', 'デシジョンテーブルテスト', '状態遷移テスト', '直交表', 'シナリオテスト'],
  '仮に決めた点': ['番号', 'テストベースのどこが読めなかったか', '仮に決めた中身', '確かめる相手', '指摘の番号'],
  // 節「読んだ範囲」の直後に置く節。前の形の md は持たないので、REQUIRED に入れない
  '見出しの分け方': ['テストベースのファイル', '見出し', '分け方', '決め手になった文', '指摘の番号'],
};
const REQUIRED = ['網羅', '仮に決めた点', '今回の状態', '仕様のトレーサビリティ', 'テスト技法の選定'];
const STAGES = ['単体', '結合', '総合'];
// テスト観点表の縦軸、横軸、工程ごとに使う行は、スキルの references/テスト観点表.md の 3 つの表から読む(loadViewTable)
const VIEW_TABLE = path.join(__dirname, '..', 'references', 'テスト観点表.md');
// QUALITY_HEAD と AREA_HEAD は、章「縦軸」の表の見出しの名前と、章「横軸」の表の 1 列目の見出しの名前
let QUALITIES, AREAS, AREA_LABEL, STAGE_ROWS, STAGE_NOTE, NEVER_ROWS, TOTAL_CELLS, QUALITY_HEAD, AREA_HEAD;
const TECHS = HEADS['テスト技法の選定'].slice(1);
const VALUE_KIND = { '境界の値': '境界値分析', '値のグループ(正しい値)': '同値分割法', '値のグループ(誤った値)': '同値分割法', '条件の組み合わせ': 'デシジョンテーブルテスト', '状態の移り変わり': '状態遷移テスト', '値の組(2 つの因子)': '直交表', '業務の流れ(主要業務)': 'シナリオテスト', '業務の流れ(例外業務)': 'シナリオテスト' };
const TESTER = 'テストを行う人';
const NOT_RUN = '実行していない(', PROPOSAL = 'テストケースの修正の提案', PROPOSAL_COLS = ['ID', '元の文', '直す案', '根拠', '承認'];
const FOLD_ROWS = 40; // 表の行がこの数を超えたら、この数より後ろの行を隠す
const MOVE_KIND = '移るところ';
const FIND_GROUP = 100; // 指摘の一覧を、この件数ずつの畳みに分ける
// 行が FOLD_ROWS を超える表は、先頭の FOLD_ROWS 行を見せ、後ろの行を隠す(画面が空に見えず、伸びすぎもしないように)。
// 表を 2 つに割らないのは、行をまたぐセル(rowspan)を崩さないため。押すと全行を出す
const foldTable = (n, label, html) => n > FOLD_ROWS ? '<details class="tmore"><summary>' + label + 'は ' + n + ' 行。先頭の ' + FOLD_ROWS + ' 行を出している(押すと全行を出す)</summary></details><div class="tclip">' + html + '</div>' : html;
// 網羅の行「<移るところ>(業務：<流れ>)」を、流れと移るところに分ける
const splitMove = s => { const m = String(s).match(/^(.*)\((業務：[^()]+)\)$/); return m ? { flow: m[2].trim(), move: m[1].trim() } : { flow: '(流れの名前なし)', move: String(s) }; };
const HTML_NAME = 'テスト仕様書.html';
const KINDS = ['欠落', '矛盾', '曖昧'];
const TEXT_KEYS = ['kind', 'place', 'problem', 'fix', 'ask', 'impact'];
const TECH_NOTE = { 境界値分析: '境界値分析(境界の両側の 2 値)', 同値分割法: '同値分割法(値のまとまりごとに 1 つ)', デシジョンテーブルテスト: 'デシジョンテーブルテスト(条件の組み合わせの列ごとに 1 つ)', 状態遷移テスト: '状態遷移テスト(決まった移り変わりごとに 1 つ)', 直交表: '直交表(2 つの因子の値の組ごとに、どれかの行で 1 回)', シナリオテスト: 'シナリオテスト(業務の流れごとに 1 つ)' };
// 指摘の番号の一覧を、続く番号をまとめて書く(指摘-13〜16)
function joinFindings(list) {
  const ns = [...new Set(list)].map(x => +x.replace('指摘-', '')).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < ns.length;) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j - i >= 2 ? '指摘-' + ns[i] + '〜' + ns[j] : ns.slice(i, j + 1).map(n => '指摘-' + n).join('、')); i = j + 1; }
  return out.join('、');
}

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

// テスト観点表.md の章「縦軸」「横軸」「工程ごとに使う行」の表を読み、観点表の行と列と、工程ごとに見る行と説明を決める
function loadViewTable() {
  let text;
  try { text = fs.readFileSync(VIEW_TABLE, 'utf8'); } catch (e) { fail(VIEW_TABLE + ' を読めない(' + e.code + ')'); }
  const lines = text.split(/\r?\n/);
  // 章の見出しの次の行から、次の章の前までにある最初の表の見出しの名前と行(見出しの行と区切りの行を除く)を返す。
  // 差し替えてよい見出しの名前(縦軸の表と横軸の表の 1 列目)は列の数だけを確かめ、ほかの見出しの名前は fixed の名前と同じかを確かめる
  const tableOf = (name, cols, fixed = []) => {
    const at = lines.findIndex(l => l.trim() === '## ' + name);
    if (at < 0) fail(VIEW_TABLE + ' が、章「' + name + '」を持たない');
    let i = at + 1;
    while (i < lines.length && !/^## /.test(lines[i]) && !(/^\|/.test(lines[i]) && /^\|\s*-/.test(lines[i + 1] || ''))) i++;
    const head = i < lines.length && !/^## /.test(lines[i]) ? splitRow(lines[i]) : [];
    if (head.length !== cols || head.some(c => !c)) fail(VIEW_TABLE + ' の章「' + name + '」の表の見出しが、名前のある ' + cols + ' 列でない');
    fixed.forEach((f, k) => { if (f && head[k] !== f) fail(VIEW_TABLE + ' の章「' + name + '」の表の ' + (k + 1) + ' 列目の見出しが「' + f + '」でない'); });
    const rows = [];
    for (i += 2; i < lines.length && /^\|/.test(lines[i]); i++) {
      const r = splitRow(lines[i]);
      if (r.length !== head.length || r.some(c => !c)) fail(VIEW_TABLE + ' の章「' + name + '」の行「' + lines[i].trim() + '」が、値のある ' + head.length + ' 個のセルを持たない');
      rows.push(r);
    }
    if (!rows.length) fail(VIEW_TABLE + ' の章「' + name + '」の表が、行を持たない');
    if (new Set(rows.map(r => r[0])).size !== rows.length) fail(VIEW_TABLE + ' の章「' + name + '」の表の列「' + head[0] + '」に、同じ値の行がある');
    return { head, rows };
  };
  const quals = tableOf('縦軸', 1);
  QUALITY_HEAD = quals.head[0];
  QUALITIES = quals.rows.map(r => r[0]);
  const areaT = tableOf('横軸', 2, [null, '説明']);
  AREA_HEAD = areaT.head[0];
  const areas = areaT.rows;
  AREAS = areas.map(r => r[0]);
  AREA_LABEL = Object.fromEntries(areas.map(r => [r[0], r[0] + '(' + r[1] + ')']));
  const stageT = tableOf('工程ごとに使う行', 3, ['工程', '使う行', '説明']);
  const stages = stageT.rows;
  if (stages.map(r => r[0]).join('|') !== STAGES.join('|')) fail(VIEW_TABLE + ' の章「工程ごとに使う行」の列「' + stageT.head[0] + '」が、単体、結合、総合の 3 行でない');
  STAGE_ROWS = {};
  for (const [s, use] of stages) {
    STAGE_ROWS[s] = use.split('、').map(x => x.trim());
    const bad = STAGE_ROWS[s].filter(q => !QUALITIES.includes(q));
    if (bad.length) fail(VIEW_TABLE + ' の章「工程ごとに使う行」の' + s + 'の' + stageT.head[1] + '「' + bad.join('、') + '」が、章「縦軸」の' + QUALITY_HEAD + 'にない');
  }
  // どの工程でも見ない行
  NEVER_ROWS = QUALITIES.filter(q => !STAGES.some(s => STAGE_ROWS[s].includes(q)));
  // 説明の文の後ろに、この工程では見ず、ほかの工程で見る行(灰色の行)があるときだけ「ほかの行は灰色にした。」を追加する
  STAGE_NOTE = Object.fromEntries(stages.map(([s, , note]) => [s, note + (QUALITIES.some(q => !STAGE_ROWS[s].includes(q) && !NEVER_ROWS.includes(q)) ? 'ほかの行は灰色にした。' : '')]));
  TOTAL_CELLS = QUALITIES.length * AREAS.length;
}

// 突き合わせの表のファイルの、見出し「テストケースの修正の提案」の下の表を、ID ごとの行の一覧にする。ファイルも表もないときは空
function readProposals(file) {
  let lines;
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch (e) { return {}; }
  const out = {};
  let inside = false, fence = false, cols = null;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { inside = h[1].trim() === PROPOSAL; cols = null; continue; }
    if (!inside || !lines[i].trim().startsWith('|')) { cols = null; continue; }
    const cells = splitRow(lines[i]);
    if (!cols) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) { cols = PROPOSAL_COLS.map(n => cells.indexOf(n)); i++; }
      continue;
    }
    const [id, from, to, why, ok] = cols.map(k => k < 0 ? '' : cells[k] || '');
    if (id) (out[id] = out[id] || []).push({ from, to, why, ok });
  }
  return out;
}

function parseMd(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { fail(file + ' を読めない(' + e.code + ')'); }
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const titleLine = lines.find(l => /^# /.test(l));
  if (!titleLine) fail(file + ' が 1 行目の見出し「# <工程>のテストケース」を持たない');
  const stage = titleLine.slice(2).trim().replace(/のテストケース$/, '');
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^- (テストベース|確かめる範囲|テスト環境|突き合わせの表):\s*(.*)$/);
    if (m && !(m[1] in meta)) meta[m[1]] = m[2];
  }
  const sections = [{ heading: null, tables: [] }];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^## /.test(l)) { sections.push({ heading: l.slice(3).trim(), tables: [] }); i++; continue; }
    if (/^\|/.test(l) && i + 1 < lines.length && /^\|\s*-/.test(lines[i + 1])) {
      const head = splitRow(l);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(splitRow(lines[i])); i++; }
      sections[sections.length - 1].tables.push({ head, rows });
      continue;
    }
    i++;
  }
  const main = sections[0].tables[0]; if (main) main.head = main.head.map(h => h === OLD_RESULT_HEAD ? RESULT_HEAD : h);
  if (!main || ![HEADER, OLD_HEADER].some(h => main.head.join('|') === h.join('|'))) fail(file + ' のテストケースの表の見出しの行が 15 列(古い md は、列「つながる前の行」のない 14 列)の決まった形でない');
  const cases = main.rows.map(r => {
    if (r.length !== main.head.length) fail(file + ' の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、' + main.head.length + ' 個でない');
    const o = {};
    main.head.forEach((h, j) => { o[KEYS[HEADER.indexOf(h)]] = r[j]; });
    return o;
  });
  const sec = name => sections.find(s => s.heading === name);
  const table = name => {
    const s = sec(name);
    if (!s) { if (REQUIRED.includes(name)) fail(file + ' が、節「' + name + '」を持たない'); return null; }
    const t = s.tables[0];
    const want = HEADS[name];
    if (!t || t.head.join('|') !== want.join('|')) fail(file + ' の節「' + name + '」の表の見出しが「' + want.join('、') + '」でない');
    t.rows.forEach(r => { if (r.length !== want.length) fail(file + ' の節「' + name + '」の行「' + (r[0] || '') + '」のセルが ' + r.length + ' 個で、' + want.length + ' 個でない'); });
    return t.rows;
  };
  const otherTables = name => (sec(name) || { tables: [] }).tables;
  const trace = table('仕様のトレーサビリティ');
  if (trace) {
    const readT = otherTables('読んだ範囲')[0];
    const readLines = readT ? Object.fromEntries(readT.rows.map(x => [x[0], +x[1]])) : {};
    const byFile = {};
    for (const row of trace) {
      const m = String(row[0]).match(/^(.*):(\d+)(?:-(\d+))?$/);
      if (!m) fail(file + ' の節「仕様のトレーサビリティ」の行「' + row[0] + '」が「<パス>:<行の番号>」か「<パス>:<始まり>-<終わり>」でない');
      const a = +m[2], b = m[3] ? +m[3] : a;
      if (a < 1 || b < a) fail(file + ' の節「仕様のトレーサビリティ」の行「' + row[0] + '」の範囲が、1 以上で始まりから終わりの順でない');
      const list = (byFile[m[1]] = byFile[m[1]] || []);
      const last = list[list.length - 1];
      if (last && last.a === a && last.b === b && (row[2] === '決まりを挙げた' || row[2] === '参照の見出しの決まり(候補の外)')) continue; // 同じ行の 2 つ目からの決まり
      list.push({ a, b, line: row[0] });
    }
    for (const [f, list] of Object.entries(byFile)) {
      let next = 1;
      for (const x of list) {
        if (x.a !== next) fail(file + ' の節「仕様のトレーサビリティ」で、' + f + ' の ' + next + ' 行目' + (x.a > next ? 'から ' + (x.a - 1) + ' 行目までが、どの行にも入っていない' : 'のあとの行「' + x.line + '」が、前の行と重なる'));
        next = x.b + 1;
      }
      if (readLines[f] && next - 1 !== readLines[f]) fail(file + ' の節「仕様のトレーサビリティ」が ' + f + ' の ' + (next - 1) + ' 行目までで、節「読んだ範囲」の行の数 ' + readLines[f] + ' と合わない');
    }
  }
  return {
    stage, file: path.basename(file), base: meta['テストベース'] || '', range: meta['確かめる範囲'] || '', env: meta['テスト環境'] || '', cases,
    proposals: meta['突き合わせの表'] ? readProposals(path.resolve(path.dirname(file), meta['突き合わせの表'].replace(/^`|`$/g, '').trim())) : {},
    state: table('今回の状態'), coverage: table('網羅'), trace, techs: table('テスト技法の選定'),
    tmp: table('仮に決めた点'), heads: table('見出しの分け方'), missing: otherTables('足りない箇所')[0], outScope: otherTables('テストしない範囲')[0], read: otherTables('読んだ範囲'),
  };
}

// 「TC-001〜TC-004」「指摘-1〜指摘-9」を 1 件ずつに広げる
function expand(s, prefix) {
  const re = new RegExp(prefix + '(\\d+)(?:〜' + prefix + '(\\d+))?', 'g');
  const out = [];
  let m;
  while ((m = re.exec(String(s)))) {
    const a = +m[1], b = m[2] ? +m[2] : a, w = m[1].length;
    for (let n = a; n <= b && out.length < 500; n++) out.push(prefix + (prefix === 'TC-' ? String(n).padStart(w, '0') : n));
  }
  return out;
}
// 長いパスは、フォルダの部分を「…」で縮め、ファイルの名前を残す(違いが名前にあるので、末尾を切らない。全文は title で出す)
const pathHtml = f => { f = String(f); const i = f.lastIndexOf('/'); return '<span class="path" title="' + esc(f) + '">' + (i >= 0 ? '<span class="pdir">' + esc(f.slice(0, i + 1)) + '</span>' : '') + '<span class="pbase">' + esc(f.slice(i + 1)) + '</span></span>'; };
const tcId = (stage, id) => stage + '-' + id.toLowerCase();
// 今の工程の md にあるテストケースの ID(ない ID は、リンクにせず、印を付ける)
let CUR_IDS = new Set();
const tcA = (stage, id) => CUR_IDS.has(id) ? '<a class="mono" href="#' + tcId(stage, id) + '">' + id + '</a>' : '<span class="mono miss" title="この md にないテストケース">' + id + '</span>';
const tcLinks = (stage, s) => expand(s, 'TC-').map(id => tcA(stage, id)).join(' ');
const fLinks = s => esc(s).replace(/指摘-\d+/g, n => '<a href="#' + n + '">' + n + '</a>');
// 文の中の TC-番号、仮-番号、「画面の外:」に印を付ける
function rich(s, stage) {
  return esc(s)
    .replace(/TC-\d+/g, id => stage ? tcA(stage, id) : id)
    .replace(/指摘-\d+/g, n => '<a href="#' + n + '">' + n + '</a>')
    .replace(/仮-\d+/g, t => '<span class="tmp">' + t + '</span>')
    .replace(/画面の外:/g, '<span class="off">画面の外</span>').replace(/\s*外した項目: /g, '<br><span class="off">外した項目</span> ');
}
function numbered(s) {
  const map = new Map();
  const parts = String(s).split(/\s(?=\d+\.\s)/);
  for (const p of parts) { const m = p.match(/^(\d+)\.\s*(.*)$/); if (m) map.set(+m[1], m[2]); }
  return map;
}
const resultOf = c => c.result || '実行前', RESULT_KIND = [['合格', /^合格$/, 'r-pass'], ['不合格', /^不合格/, 'r-fail'], ['保留', /^保留/, 'r-hold']], resultKind = c => RESULT_KIND.find(k => k[1].test(c.result || '')) || ['実行前', null, 'r-none'];

// 実際の結果と証跡の文を、人向けの文と、ファイルの場所の一覧に分ける。
// 場所(work/results/all-1/report.json、trace.md:61)は文から抜き、バッククォートで囲まれた別の字はコードの見た目で出し、
// 文は句点(。)のあとで 1 文ずつの行に分ける。dropProposal が真のときは、文「テストケースの修正の提案(…)」を出さない(モーダルの上の修正の提案と同じことなので)
const FILE_EXT = 'md|json|js|mjs|cjs|html|css|txt|csv|png|jpg|log|yml|yaml|ts|tsx|sql|sh';
const PATH_CH = '[^\\s、。,()()「」『』`<>|:]';
const PATH_SRC = PATH_CH + '+\\.(?:' + FILE_EXT + ')(?::\\d+(?:-\\d+)?)?';
const PATH_ONLY = new RegExp('^' + PATH_SRC + '$'), PATH_IN_TEXT = new RegExp(PATH_SRC + '(?:\\s*(?:から|[をにでのとへはが]))?', 'g');
const PROPOSAL_SENTENCE = new RegExp(PROPOSAL + '(?:[((][^))]*[))])?[。.]?', 'g');
function human(s, dropProposal) {
  let t = String(s == null ? '' : s);
  if (dropProposal) t = t.replace(PROPOSAL_SENTENCE, '');
  const paths = [], codes = [];
  t = t.replace(/`([^`]+)`/g, (_, inner) => {
    if (PATH_ONLY.test(inner.trim())) { paths.push(inner.trim()); return ''; }
    codes.push(inner);
    return '\u0000' + (codes.length - 1) + '\u0000';
  });
  t = t.replace(PATH_IN_TEXT, m => { paths.push(m.replace(/\s*(?:から|[をにでのとへはが])$/, '')); return ''; });
  t = t.replace(/[((]\s*[))]|「\s*」/g, '').replace(/\s{2,}/g, ' ').replace(/([。、])\1+/g, '$1').replace(/、([。])/g, '$1').replace(/^[。、\s]+/, '').trim();
  const lines = t.split(/(?<=。)/).map(x => x.trim()).filter(x => x && x !== '。');
  const html = lines.map(x => '<span class="sent">' + esc(x).replace(/\u0000(\d+)\u0000/g, (_, i) => '<code class="so-code">' + esc(codes[+i]) + '</code>') + '</span>').join('');
  return { html, paths };
}

const notRun = c => String(c.actual || '').startsWith(NOT_RUN);
const notRunMark = c => notRun(c) ? '<span class="notrun">実行していない</span>' : '';
const pill = c => '<span class="pill ' + resultKind(c)[2] + '">' + resultKind(c)[0] + '</span>';
const FILTERS = ['すべて', '合格', '不合格', '保留', '実行前'];

// 一覧の上の集計と数え方の文
function summaryHtml(cases) {
  const all = cases.length;
  const n = k => cases.filter(c => resultKind(c)[0] === k).length;
  const [pass, fail, hold, none] = FILTERS.slice(1).map(n);
  const skipped = cases.filter(c => resultKind(c)[0] === '保留' && notRun(c)).length;
  const rate = (a, b) => b ? Math.round(a / b * 1000) / 10 + '%' : '—';
  const box = (label, num, sub) => '<div class="kpi"><div class="lbl">' + label + '</div><div class="num">' + num + '</div><div class="sub">' + sub + '</div></div>';
  const count = (label, k, extra) => box(label, k + ' <small>件</small>', '全件の ' + rate(k, all) + (extra || ''));
  return '<div class="kpis sum">' + box('全件', all + ' <small>件</small>', 'テストケース') + count('合格', pass) + count('不合格', fail)
    + count('保留', hold, '。うち実行していない ' + skipped + ' 件') + count('実行前', none)
    + box('消化率', rate(pass + fail, all), '(合格 ' + pass + ' + 不合格 ' + fail + ')÷ 全件 ' + all)
    + box('合格率', rate(pass, pass + fail), '合格 ' + pass + ' ÷(合格 ' + pass + ' + 不合格 ' + fail + ')') + '</div>'
    + '<p class="note">数え方: 結果の列が「合格」で合格、「不合格」で始まると不合格、「保留」で始まると保留、空かそのほかの値は実行前に数える。実行していないは、保留のうち実際の結果が「実行していない(」で始まる行。割合は全件に対する割合。消化率は(合格+不合格)÷全件、合格率は合格÷(合格+不合格)。</p>';
}

// 絞り込みのボタンと、テストケースの一覧の表
function listHtml(S, cases) {
  const buttons = FILTERS.map((f, i) => '<button type="button" class="fbtn" data-f="' + f + '" aria-pressed="' + (i === 0) + '">' + f + ' ' + (i ? cases.filter(c => resultKind(c)[0] === f).length : cases.length) + '</button>').join('');
  const rows = cases.map(c => '<tr class="tc-row" data-kind="' + resultKind(c)[0] + '" data-case="' + esc(tcId(S, c.id)) + '"><td class="nw"><a class="mono" href="#' + esc(tcId(S, c.id)) + '">' + esc(c.id) + '</a></td><td class="ck">' + esc(c.check) + '</td><td class="nw c-res">' + pill(c) + '</td><td class="nw c-date">' + (esc(c.date) || '—') + '</td><td class="nw c-tester">' + (esc(c.tester) || '—') + '</td></tr>').join('');
  return '<div class="filters" role="group" aria-label="結果で絞り込む">' + buttons + '</div>'
    + '<p class="sub">表示 <b class="shown">' + cases.length + '</b> 件(全 ' + cases.length + ' 件)</p>'
    + '<div class="scroll tlist"><table class="mx tcl"><thead><tr><th>ID</th><th>確かめること</th><th>結果</th><th>実施日</th><th>実施者</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<p class="sub none-row" hidden>この結果のテストケースはありません</p>';
}

// 保留の行の、理由とテストケースの修正の提案
function holdHtml(c, proposals) {
  if (resultKind(c)[0] !== '保留') return '';
  const reason = (String(c.result).match(/^保留[((](.*)[))]$/) || [])[1];
  const list = Object.prototype.hasOwnProperty.call(proposals, c.id) ? proposals[c.id] : [];
  const items = list.map(p => '<dl class="prop">' + [['元の文', p.from], ['直す案', p.to], ['根拠', p.why], ['承認', p.ok]].map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + (v ? esc(v) : '—') + '</dd></div>').join('') + '</dl>').join('');
  return '<section class="hold"><h3>保留の理由</h3><p>' + (reason ? esc(reason) : '—') + (notRun(c) ? '<br>' + human(c.actual).html : '') + '</p><h3>テストケースの修正の提案</h3>' + (items || '<p>なし</p>') + '</section>';
}

function renderStage(doc, bases, store) {
  const S = doc.stage;
  // 項目 1 つの画面。題名と 1 文の説明と本文だけを持つ
  const page = (v, title, lead, body) => '<section class="view" id="' + v + '-' + esc(S) + '" hidden><div class="crumb">' + esc(S) + '</div><h1>' + title + '</h1><p class="lead">' + lead + '</p>' + body + '</section>';
  CUR_IDS = new Set(doc.cases.map(c => c.id));
  const R = t => rich(t, S);
  const L = t => tcLinks(S, t);
  const st = Object.fromEntries((doc.state || []).map(r => [r[0], r[1]]));
  const tmpRows = doc.tmp;
  const tmpById = Object.fromEntries(tmpRows.map(r => [r[0], r]));
  const others = tmpRows.filter(r => r[3] !== TESTER);
  const byAsk = {};
  others.forEach(r => { byAsk[r[3]] = (byAsk[r[3]] || 0) + 1; });
  const tester = tmpRows.length - others.length;
  const affected = st['この工程に影響のある指摘'] ? expand(st['この工程に影響のある指摘'], '指摘-') : null;
  const resultCounts = {};
  doc.cases.forEach(c => { resultCounts[resultKind(c)[0]] = (resultCounts[resultKind(c)[0]] || 0) + 1; });

  // ---------- 今回の状態 ----------
  const first = /^1 回目/.test(st['回'] || '');
  const list = k => (st[k] && st[k] !== 'なし') ? expand(st[k], '指摘-') : [];
  const stageFindings = store.findings.filter(x => x.impacts[S]);
  const kindN = k => stageFindings.filter(x => x.kind === k).length;
  const aff = stageFindings.length;
  const moveRowsAll = doc.coverage.filter(r => r[1] === MOVE_KIND);
  const flowCount = new Set(moveRowsAll.map(r => splitMove(r[0]).flow)).size;
  const targetCount = new Set(doc.cases.map(c => c.target)).size;
  let nextText;
  if (aff && others.length) nextText = 'この工程に影響のある指摘が ' + aff + ' 件、テストを行う人以外に確かめる仮に決めた点が ' + others.length + ' 件残っている。テストベースを直して、もう一度流す。';
  else if (aff) nextText = 'この工程に影響のある指摘が ' + aff + ' 件残っている。テストベースを直すか、今回は直さないと決めて、もう一度流す。';
  else if (others.length) nextText = 'テストを行う人以外に確かめる仮に決めた点が ' + others.length + ' 件残っている。確かめる相手に聞いてテストベースを直し、もう一度流す。';
  else nextText = 'この工程に影響のある指摘は 0 件で、テストを行う人以外に確かめる仮に決めた点も 0 件。確定してよいかを、確認する人が決める。';
  const kpi = (label, n, sub, warn) => '<div class="kpi' + (warn ? ' warn' : '') + '"><div class="lbl">' + label + '</div><div class="num">' + n + ' <small>件</small></div><div class="sub">' + sub + '</div></div>';
  const resultText = ['合格', '不合格', '保留', '実行前'].map(k => k + ' ' + (resultCounts[k] || 0)).join('・');
  const diffKeys = [['消えた指摘', 'gone'], ['増えた指摘', 'new'], ['残った指摘', '']];
  const diffHtml = first ?'<p class="sub">前の回との差: なし(この工程の 1 回目)</p>'
    : '<div class="diff"><span class="lbl">前の回との差</span>' + diffKeys.map(([k, c]) => '<span class="dchip ' + c + '">' + k + ' <b>' + list(k).length + '</b></span>').join('') + '<span class="dchip">仮に決めた点 <b>' + esc(st['仮に決めた点の件数'] || '') + '</b></span></div>'
      + (diffKeys.some(([k]) => list(k).length) ? '<p class="small">' + diffKeys.filter(([k]) => list(k).length).map(([k]) => esc(k.replace('指摘', '')) + ': ' + (k === '消えた指摘' ? esc(st[k]) : fLinks(st[k]))).join('。') + '。消えた指摘は、テストベースが直ったもの。増えた指摘は、新しく見つかったもの。</p>' : '');
  const tcDiffKeys = [['追加したテストケース', 'new'], ['消したテストケース', 'gone'], ['中身が変わったテストケース', 'new']];
  const tcDiffIds = k => (st[k] && st[k] !== 'なし') ? (String(st[k]).match(/TC-\d+/g) || []) : [];
  const tcDiffHtml = (first || !tcDiffKeys.some(([k]) => st[k])) ? '' : '<div class="diff"><span class="lbl">テストケースの前の回との差</span>' + tcDiffKeys.map(([k, c]) => '<span class="dchip ' + c + '">' + k.replace('テストケース', '') + ' <b>' + tcDiffIds(k).length + '</b></span>').join('') + '</div>'
    + (tcDiffKeys.some(([k]) => tcDiffIds(k).length) ? '<p class="small">' + tcDiffKeys.filter(([k]) => tcDiffIds(k).length).map(([k]) => esc(k) + ': ' + (k === '消したテストケース' ? esc(st[k]) : esc(st[k]).replace(/TC-\d+/g, id => tcA(S, id)))).join('。') + '。追加したテストケースと中身が変わったテストケースは、承認し直す。中身が変わったテストケースの括弧は、作り直した列。消したテストケースは、この md にないので、リンクにしない。</p>' : '');
  const statePage = page('state', '今回の状態', esc(nextText),
    '<div class="kpis">' + kpi('テストケース', doc.cases.length, S === '結合' && flowCount ? '業務の流れ ' + flowCount + ' 本から' : '対象 ' + targetCount + ' 個から')
    + kpi('この工程に影響のある指摘', aff, '欠落 ' + kindN('欠落') + '・矛盾 ' + kindN('矛盾') + '・曖昧 ' + kindN('曖昧'), aff > 0)
    + kpi('仮に決めた点', tmpRows.length, Object.entries(byAsk).map(([k, v]) => esc(k) + ' ' + v).concat(TESTER + ' ' + tester).join('・'), others.length > 0)
    + kpi('結果', doc.cases.length, resultText) + '</div>' + diffHtml + tcDiffHtml
    + '<p class="small">' + ((st['前の回の md'] || 'なし') === 'なし' ? '前の回の md はない。' : '前の回の md は ' + esc(st['前の回の md']) + '。') + '調べた候補は、' + esc(st['調べた候補'] || '') + '。' + (st['これまでに振った最大の番号'] ? 'これまでに振った最大の番号は、' + esc(st['これまでに振った最大の番号']) + '(次の回の新しいテストケースと仮に決めた点は、この次の番号から振り、消した番号は使い回さない)。' : '') + '</p>'
    + '<p class="note">終わりの条件は 2 つ。1: この工程に影響のある指摘が 0 件か、残りのすべてを「今回は直さない」と決めた(スキルはこの決定を記録しないので、件数から引かない。影響の欄に「この工程のテストケースは当たらない」と書いた指摘も、件数に入る)。2: テストを行う人以外に確かめる仮に決めた点が 0 件。この画面は、確定してよいかを判定しない。</p>');

  // ---------- テストケースの一覧と、モーダルの中身 ----------
  const details = doc.cases.map(c => {
    const steps = numbered(c.steps), exp = numbered(c.expected);
    const nums = [...new Set([...steps.keys(), ...exp.keys()])].sort((a, b) => a - b);
    const rows = nums.length && exp.size
      ? nums.map(n => '<tr><td class="mono dim">' + n + '</td><td>' + R(steps.get(n) || '') + '</td><td>' + (exp.has(n) ? R(exp.get(n)) : '<span class="faint">この手順では見ない</span>') + '</td></tr>').join('')
      : '<tr><td class="mono dim">1</td><td>' + R(c.steps) + '</td><td>' + R(c.expected) + '</td></tr>';
    const used = [...new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])];
    const tmpHtml = used.length ? '<div class="tmpbox"><div class="lbl warn">仕様に書かれていない点(このテストケースで仮に決めたこと)</div><ul>' + used.map(t => {
      const r = tmpById[t];
      return '<li><span class="tmp">' + t + '</span> ' + (r ? esc(r[1]) + '。' + esc(r[2]) + '。<span class="sub">確かめる相手: ' + esc(r[3]) + (r[4] && r[4] !== 'なし' ? '(' + fLinks(r[4]) + ')' : '') + '</span>' : '<span class="sub">節「仮に決めた点」にない</span>') + '</li>';
    }).join('') + '</ul></div>' : '';
    const dash = v => v ? esc(v) : '—';
    const act = human(c.actual), evi = human(c.evidence, true);
    const files = [...new Set([...act.paths, ...evi.paths])];
    const humanDd = h => h.html || '—';
    const recHtml = '<details class="more"><summary>詳しい記録</summary>'
      + '<dl class="msec"><div><dt>ファイルの場所</dt><dd>' + (files.length ? '<ul class="files">' + files.map(f => '<li><code class="so-code">' + esc(f) + '</code></li>').join('') + '</ul>' : 'なし') + '</dd></div></dl>'
      + '<dl class="msec"><div><dt>テスト観点</dt><dd>' + dash(c.viewpoint) + '</dd></div><div><dt>テスト技法</dt><dd>' + dash(c.technique) + '</dd></div></dl></details>';
    return `<template id="${esc(tcId(S, c.id))}" class="tc">
<header class="mh"><h2><span class="mono">${esc(c.id)}</span> ${esc(c.check)}</h2>
<dl class="mmeta"><div><dt>対象</dt><dd>${dash(c.target)}</dd></div><div><dt>結果</dt><dd>${pill(c)}${notRunMark(c)}</dd></div><div><dt>実施日</dt><dd class="nw">${dash(c.date)}</dd></div><div><dt>実施者</dt><dd>${dash(c.tester)}</dd></div><div><dt>実施した環境</dt><dd>${doc.env ? esc(doc.env) : '記録なし'}</dd></div></dl></header>
${holdHtml(c, doc.proposals)}
<dl class="msec"><div><dt>前提条件</dt><dd>${R(c.precondition)}</dd></div>${c.prev === undefined ? '' : '<div><dt>つながる前の行</dt><dd>' + (c.prev === 'なし' ? 'なし' : c.prev.split('、').map(x => tcA(S, esc(x.trim()))).join('、')) + '</dd></div>'}<div><dt>準備</dt><dd>${R(c.preparation)}</dd></div></dl>
<h3>手順と期待結果</h3>
<div class="scroll"><table class="tbl"><thead><tr><th style="width:56px">No.</th><th>手順</th><th style="width:48%">期待結果</th></tr></thead><tbody>${rows}</tbody></table></div>
${tmpHtml}
<dl class="msec"><div><dt>実際の結果</dt><dd>${humanDd(act)}</dd></div></dl>
<dl class="msec"><div><dt>証跡と不具合の番号</dt><dd>${humanDd(evi)}</dd></div></dl>
${recHtml}
</template>`;
  });

  const casesPage = page('cases', 'テストケース', '1 行を押すと、そのテストケースの詳しい中身を開く。結果のボタンで、一覧を絞り込む。',
    doc.cases.length ? summaryHtml(doc.cases) + listHtml(S, doc.cases) + details.join('\n') : '<p class="sub">テストケースはありません</p>');
  const usedBy = {};
  doc.cases.forEach(c => { for (const t of new Set([c.precondition, c.preparation, c.steps, c.expected].join(' ').match(/仮-\d+/g) || [])) (usedBy[t] = usedBy[t] || []).push(c.id); });
  const tmpTable = tmpRows.length ? foldTable(tmpRows.length, '仮に決めた点の表', '<div class="scroll"><table class="mx"><thead><tr><th>番号</th><th>テストベースのどこが読めなかったか</th><th>仮に決めた中身</th><th>確かめる相手</th><th>指摘</th><th>使うテストケース</th></tr></thead><tbody>'
    + tmpRows.map(r => '<tr><td class="nw"><span class="tmp">' + esc(r[0]) + '</span></td><td>' + R(r[1]) + '</td><td>' + R(r[2]) + '</td><td>' + esc(r[3]) + '</td><td class="nw">' + (r[4] && r[4] !== 'なし' ? fLinks(r[4]) : 'なし') + '</td><td class="ids">' + ((usedBy[r[0]] || []).map(id => tcA(S, id)).join(' ') || 'なし') + '</td></tr>').join('') + '</tbody></table></div>') : '<p class="sub">仮に決めた点はない</p>';
  const tmpPage = page('tmp', '仮に決めた点', 'テストベースに書かれていないので、テストケースを作るために仮に決めた点。確かめる相手がテストを行う人以外の ' + others.length + ' 件は、テストベースを直す相手に確かめる。', tmpTable);
  const gapRows = doc.missing ? doc.missing.rows : [];
  const gapsPage = page('gaps', '足りない箇所', 'テストベースに決まりがなく、テストケースを作れなかった所(テスト観点表のマス、結合の移るところ、見つからなかった工程の単位)。',
    gapRows.length ? foldTable(gapRows.length, '足りない箇所の表', '<div class="scroll"><table class="mx"><thead><tr><th>観点表のマスか単位</th><th>テストベースのどこに書かれていなかったか</th><th>確かめる相手</th><th>指摘</th></tr></thead><tbody>' + gapRows.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + R(r[1]) + '</td><td>' + esc(r[2]) + '</td><td class="nw">' + (r[3] && r[3] !== 'なし' ? fLinks(r[3]) : 'なし') + '</td></tr>').join('') + '</tbody></table></div>') : '<p class="sub">足りない箇所はない</p>');

  // ---------- 網羅表 ----------
  const trace = doc.trace || [];
// 列「行」は「パス:行」か「パス:始まり-終わり」。行ごとに、扱いを 1 つ決める
  const spanOf = line => { const m = String(line).match(/^(.*):(\d+)(?:-(\d+))?$/); return m ? { file: m[1], a: +m[2], b: m[3] ? +m[3] : +m[2] } : { file: String(line), a: 0, b: -1 }; };
  const kindOfLine = {};
  trace.forEach(r => { const sp = spanOf(r[0]); for (let n = sp.a; n <= sp.b; n++) kindOfLine[sp.file + ':' + n] = r[2]; });
  const lineCount = Object.keys(kindOfLine).length;
  const cells = {};
  doc.coverage.filter(r => r[1] === 'テスト観点').forEach(r => {
    const m = r[0].match(/^(.*)\(([^×()]+?)\s*×\s*([^()]+?)\)$/);
    // テスト観点表.md の縦軸と横軸にないマスは、数えない
    if (!m || !QUALITIES.includes(m[2].trim()) || !AREAS.includes(m[3].trim())) return;
    const key = m[2].trim() + '|' + m[3].trim();
    (cells[key] = cells[key] || []).push({ name: m[1].trim(), cases: r[2], mark: r[3], reason: r[4] });
  });
  // 見る行は、この工程で使う行(STAGE_ROWS)と、md がマスを持つ行。見る行のマスは、md にマスがなくても見るマスに数える
  const seenRows = QUALITIES.filter(q => STAGE_ROWS[S].includes(q) || AREAS.some(a => cells[q + '|' + a]));
  const seen = seenRows.length * AREAS.length;
  const okCells = Object.values(cells).filter(v => v.some(x => x.mark === '○')).length;
  const usedTechs = TECHS.filter((t, j) => (doc.techs || []).some(r => /^使った/.test(r[j + 1])));
  // 仕様のカード: 見出しと空の行は、決まりを含まない行に入れる
  const specGroups = {};
  Object.values(kindOfLine).forEach(k => { const g = (k === '見出し' || k === '空の行' || k === '決まりを含まない') ? '決まりを含まない' : k.replace(/^別の工程で扱う.*$/, '別の工程で扱う'); specGroups[g] = (specGroups[g] || 0) + 1; });
  const specOrder = Object.keys(specGroups).sort((a, b) => (a === '決まりを挙げた' ? -1 : b === '決まりを挙げた' ? 1 : a === '決まりを含まない' ? 1 : b === '決まりを含まない' ? -1 : 0));
  const specText = specOrder.map(k => esc(k) + (/候補$/.test(k) ? 'の行 ' : '行 ') + specGroups[k]).join('、');
  // 見ない行が 1 行だけのときは「<見ない行>を除く <見る行の数> 行」、ほかは見る行を「と」でつなぐ
  const leftRows = QUALITIES.filter(q => !seenRows.includes(q));
  const rowsText = leftRows.length === 1 && seenRows.length >= 2 ? leftRows[0] + 'を除く ' + seenRows.length + ' 行' : seenRows.join('と') + 'の行';
  const gapFindings = joinFindings(Object.values(cells).filter(v => !v.some(x => x.mark === '○')).flatMap(v => v.flatMap(x => (x.reason.match(/指摘-\d+/g) || []))));
  const notUsed = TECHS.filter(t => !usedTechs.includes(t) && (doc.techs || []).some(rw => !/^掛けない/.test(rw[TECHS.indexOf(t) + 1])));
  const cantUse = notUsed.filter(t => (doc.techs || []).some(rw => /^使えなかった/.test(rw[TECHS.indexOf(t) + 1])));
  const skipped = notUsed.length - cantUse.length;
  const techRest = [skipped ? '見送った ' + skipped + ' 技法' : '', cantUse.length ? '使えなかった ' + cantUse.length + ' 技法' : ''].filter(Boolean).join('と、');
  const traceHtml = (() => {
    const files = [];
    const byFile = {};
    for (const row of trace) { const f = spanOf(row[0]).file; if (!byFile[f]) { byFile[f] = []; files.push(f); } byFile[f].push(row); }
    const sum = files.map(f => {
      const rows = byFile[f];
      const lines = Math.max(0, ...rows.map(x => spanOf(x[0]).b));
      const rules = rows.filter(x => x[2] === '決まりを挙げた');
      const noTc = rules.filter(x => x[5] === 'なし').length;
      return { f, rows, lines, rules: rules.length, noTc };
    });
    const id = f => 'tr-' + S + '-' + files.indexOf(f);
    const summary = '<div class="scroll"><table class="mx"><thead><tr><th>ファイル</th><th>行の数</th><th>決まり</th><th>テストケースのない決まり</th></tr></thead><tbody>'
      + sum.map(x => '<tr><td><a href="#' + id(x.f) + '">' + pathHtml(x.f) + '</a></td><td class="num-r">' + x.lines + '</td><td class="num-r">' + x.rules + '</td><td class="num-r">' + (x.noTc ? '<span class="miss">' + x.noTc + '</span>' : '0') + '</td></tr>').join('') + '</tbody></table></div>';
    // テストケースのない決まりを持つファイルは、先の 3 つだけを開いて出す(画面が伸びすぎないように)
    const openSet = new Set(sum.filter(x => x.noTc && x.rows.length <= 40).slice(0, 3).map(x => x.f));
    const body = sum.map(x => {
      const out = [];
      for (let k = 0; k < x.rows.length;) {
        let n = 1;
        while (k + n < x.rows.length && x.rows[k + n][0] === x.rows[k][0]) n++;
        const grp = x.rows.slice(k, k + n);
        const [line, src, kind] = grp[0];
        const sp = spanOf(line);
        const ln = sp.b > sp.a ? sp.a + '〜' + sp.b : String(sp.a);
        const cls = kind === '決まりを挙げた' ? 'k-rule' : (kind === '見出し' || kind === '空の行' || kind === '決まりを含まない' || kind === '候補の外' || kind === '参照の見出しの決まり(候補の外)') ? 'k-none' : 'k-other';
        grp.forEach((row, j) => {
          const head = j === 0 ? '<td class="ln" rowspan="' + n + '">' + esc(ln) + '</td><td class="src" rowspan="' + n + '">' + esc(src) + '</td><td class="' + cls + '" rowspan="' + n + '">' + esc(kind) + '</td>' : '';
          if (kind === '決まりを挙げた' || kind === '参照の見出しの決まり(候補の外)') out.push('<tr>' + head + '<td>' + esc(row[3]) + '</td><td>' + esc(row[4]) + '</td><td>' + (row[5] === 'なし' ? '<span class="miss">なし</span>' : L(row[5])) + '</td><td>' + R(row[6]) + '</td></tr>');
          else out.push('<tr>' + head + '<td colspan="4" class="sub">' + R(row[6]) + '</td></tr>');
        });
        k += n;
      }
      return '<details class="tfile" id="' + id(x.f) + '"' + (openSet.has(x.f) ? ' open' : '') + '><summary>' + pathHtml(x.f) + ' <span class="sub">' + x.lines + ' 行、決まり ' + x.rules + (x.noTc ? '、テストケースのない決まり ' + x.noTc : '') + '</span></summary>'
        + '<div class="scroll"><table class="mx wide"><thead><tr><th>行</th><th style="width:30%">原文</th><th style="width:13%">扱い</th><th style="width:20%">決まり</th><th>挙げた人</th><th>テストケース</th><th style="width:20%">期待結果の導き方</th></tr></thead><tbody>' + out.join('') + '</tbody></table></div></details>';
    }).join('');
    return '<h3>ファイルごとの要約</h3>' + summary + '<h3>ファイルごとの決まりと範囲</h3><p class="small">ファイルの名前を押すと開く。赤い数は、テストケースのない決まり。</p>' + body;
  })();
  const qualityRows = QUALITIES.map(q => {
    const later = STAGES.filter(x => x !== doc.stage && STAGE_ROWS[x].includes(q));
    if (!seenRows.includes(q)) return '<tr><th class="offc">' + esc(q) + '</th><td class="offc" colspan="' + AREAS.length + '">' + (NEVER_ROWS.includes(q) ? 'どの工程でも見ない(' + esc(q) + 'は、このスキルのブラックボックステストの外)' : 'この工程では見ない' + (later.length ? '(' + later.join('と') + 'で見る)' : '')) + '</td></tr>';
    let prev = null;
    return '<tr><th>' + esc(q) + '</th>' + AREAS.map(a => {
      const v = cells[q + '|' + a];
      // 見る行の、md にないマスは、足りない箇所と同じ灰色の地と言葉で出す
      if (!v) { prev = null; return '<td class="nospec">仕様に決まりがなく作れなかったマス</td>'; }
      const ok = v.some(x => x.mark === '○');
      const key = ok ? null : v.map(x => x.name + '|' + x.reason).join('/');
      const same = key && key === prev;
      prev = key;
      if (same) return '<td class="nospec">同上(' + joinFindings(v.flatMap(x => x.reason.match(/指摘-\d+/g) || [])) + ')</td>';
      return '<td class="' + (ok ? 'covered' : 'nospec') + '">' + v.map(x => ok ? '<div class="sub">' + esc(x.name) + '</div>' + L(x.cases) : '<div class="small">' + esc(x.name) + '</div>' + R(x.reason)).join('') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  const techHtml = (() => {
    const rows = doc.techs.map((r, ri) => {
      if (r.slice(1).every(c => /^掛けない/.test(c))) return '<tr><th>' + esc(r[0]) + '</th><td class="skip" colspan="' + TECHS.length + '"><b>技法を掛けない</b>: ' + R(r[1].replace(/^掛けない:\s*/, '')) + '</td></tr>';
      return '<tr><th>' + esc(r[0]) + '</th>' + r.slice(1).map((c, ci) => {
        const above = ri > 0 ? doc.techs[ri - 1][ci + 1] : null;
        if (above && above === c && !/^(使った|掛けない)/.test(c)) c = c.replace(/^(見送った|使えなかった):.*$/, '$1: 同上');
        const m = c.match(/^(使った|見送った|使えなかった|掛けない):\s*(.*)$/);
        const k = m ? m[1] : '';
        const cls = k === '使った' ? 'use' : k === '使えなかった' ? 'nospec' : 'skip';
        return '<td class="' + cls + '">' + (k === '使った' || k === '使えなかった' ? '<b>' + k + '</b>' : esc(k)) + (m ? ': ' + R(m[2]) : R(c)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return foldTable(doc.techs.length, 'テスト技法の選定の表', '<div class="scroll"><table class="mx wide"><thead><tr><th style="width:14%">テスト条件</th>' + TECHS.map(t => '<th>' + t + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>');
  })();
  const values = {};
  doc.coverage.filter(r => VALUE_KIND[r[1]]).forEach(r => { (values[VALUE_KIND[r[1]]] = values[VALUE_KIND[r[1]]] || []).push(r); });
  const valueRows = Object.values(values).reduce((a, x) => a + x.length, 0);
  const valuesHtml = Object.keys(values).length ? foldTable(valueRows, '技法が求める値の表', '<div class="scroll"><table class="mx"><thead><tr><th>技法</th><th>技法が求める値</th><th>テストケース</th></tr></thead><tbody>' + Object.entries(values).map(([t, rs]) => rs.map((r, j) => '<tr>' + (j === 0 ? '<td rowspan="' + rs.length + '">' + (TECH_NOTE[t] || t) + '</td>' : '') + '<td>' + esc(r[0]) + (/^(値のグループ|業務の流れ)/.test(r[1]) ? '<span class="sub">' + esc(r[1].replace(/^(値のグループ|業務の流れ)/, '')) + '</span>' : '') + '</td><td>' + (r[3] === '○' ? L(r[2]) : '<span class="miss">なし</span> ' + R(r[4])) + '</td></tr>').join('')).join('') + '</tbody></table></div>') : '<p class="sub">技法が求める値はない(技法を掛けていない)。</p>';
  const simple = (t, empty) => t && t.rows.length ? '<div class="scroll"><table class="mx"><thead><tr>' + t.head.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + t.rows.map(r => '<tr>' + r.map(x => '<td>' + R(x) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="sub">' + empty + '</p>';
  // テストできなかった単位は、「足りない箇所」の工程の単位の行と、網羅の工程の単位の行のうち、理由が「どの候補の流れにも入らなかった」で始まる行
  const unitRows = (doc.missing ? doc.missing.rows.filter(r => /^工程の単位:/.test(r[0])).map(r => [r[0].replace(/^工程の単位:\s*/, ''), r[1] + (r[3] && r[3] !== 'なし' ? '(' + r[3] + ')' : '')]) : [])
    .concat(doc.coverage.filter(r => r[1] === '工程の単位' && /^どの候補の流れにも入らなかった/.test(r[4] || '')).map(r => [r[0].replace(/^工程の単位:\s*/, ''), r[4]]));
  const units = doc.missing || unitRows.length ? { head: ['単位', '理由'], rows: unitRows } : null;
  const moveRows = doc.coverage.filter(r => r[1] === MOVE_KIND);
  let movesSub = '';
  const movesHtml = (() => {
    if (!moveRows.length) return '';
    const flows = [];
    const byFlow = {};
    moveRows.forEach(r => { const x = splitMove(r[0]); if (!byFlow[x.flow]) { byFlow[x.flow] = []; flows.push(x.flow); } byFlow[x.flow].push({ move: x.move, r }); });
    const ok = moveRows.filter(r => r[3] === '○').length;
    const table = flows.map(f => byFlow[f].map((x, j) => '<tr class="move">' + (j === 0 ? '<td rowspan="' + byFlow[f].length + '">' + esc(f) + '</td>' : '') + '<td class="mono-w">' + esc(x.move) + '</td><td class="' + (x.r[3] === '○' ? 'covered' : 'nospec') + '">' + (x.r[3] === '○' ? L(x.r[2]) : '<span class="miss">なし</span> ' + R(x.r[4])) + '</td></tr>').join('')).join('');
    const flowRows = doc.coverage.filter(r => /^業務の流れ/.test(r[1]));
    const flowOk = flowRows.filter(r => r[3] === '○').length;
    movesSub = '業務の流れ ' + flows.length + ' 本の中で、画面から画面、機能から機能へ移るところ ' + moveRows.length + ' か所。テストケースで確かめたのは ' + ok + ' か所。確かめていない所は、移る先か移る先へつなぐ機能が書かれていない所で、理由と指摘を書く。' + (flowRows.length ? '流れを通すシナリオは ' + flowRows.length + ' 本で、テストケースで確かめたのは ' + flowOk + ' 本。' : '流れを通すシナリオはない。');
    const flowTable = flowRows.length ? '<h3>流れを通すシナリオ</h3><div class="scroll"><table class="mx"><thead><tr><th style="width:22%">種類</th><th>通る並び</th><th style="width:34%">テストケース</th></tr></thead><tbody>' + flowRows.map(r => '<tr class="flow"><td>' + esc(r[1].replace(/^業務の流れ/, '').replace(/^\(|\)$/g, '')) + '</td><td class="mono-w">' + esc(r[0]) + '</td><td class="' + (r[3] === '○' ? 'covered' : 'nospec') + '">' + (r[3] === '○' ? L(r[2]) : '<span class="miss">なし</span> ' + R(r[4])) + '</td></tr>').join('') + '</tbody></table></div>' : '';
    return foldTable(moveRows.length, '移るところの表', '<div class="scroll"><table class="mx"><thead><tr><th style="width:22%">業務の流れ</th><th>移るところ</th><th style="width:34%">テストケース</th></tr></thead><tbody>' + table + '</tbody></table></div>') + flowTable;
  })();
  const candT = doc.read[1];
  const cands = candT ? { head: ['候補', '書かれている所', '中身の濃さ'], rows: candT.rows.filter(r => /テストケースにしていない/.test(r[3])).map(r => r.slice(0, 3)) } : null;

  // ---------- 見出しの分け方 ----------
  // doc.heads が null のときは、節「見出しの分け方」を持たない前の形の md で、画面もサイドバーの項目も出さない
  const heads = doc.heads;
  const headsPage = (() => {
    if (!heads) return '';
    const kindN = (rs, k) => rs.filter(r => r[2] === k).length;
    const withF = heads.filter(r => r[4] && r[4] !== 'なし').length;
    const top = '<div class="kpis">' + kpi('見出し', heads.length, 'テストベースのファイル ' + new Set(heads.map(r => r[0])).size + ' 本')
      + kpi('範囲', kindN(heads, '範囲'), '分け方が範囲の見出し') + kpi('参照', kindN(heads, '参照'), '分け方が参照の見出し')
      + kpi('指摘のある見出し', withF, '指摘の番号を持つ見出し', withF > 0) + '</div>';
    const lead = '見出し ' + heads.length + ' 個のうち、範囲 ' + kindN(heads, '範囲') + ' 個、参照 ' + kindN(heads, '参照') + ' 個。テストベースのファイルごとにまとめ、見出しごとの分け方と、決め手になった文を出す。';
    if (!heads.length) return page('heads', '見出しの分け方', lead, top + '<p class="sub">見出しの行はない</p>');
    // ファイルごとに、初めて出た順にまとめる
    const files = [];
    const byFile = {};
    heads.forEach(r => { if (!byFile[r[0]]) { byFile[r[0]] = []; files.push(r[0]); } byFile[r[0]].push(r); });
    const kindCell = k => '<td class="nw"><span class="hk hk-' + (k === '範囲' ? 'range' : k === '参照' ? 'ref' : 'other') + '">' + esc(k) + '</span></td>';
    const sumTable = '<h3>ファイルごとの件数</h3>' + foldTable(files.length, 'ファイルごとの件数の表', '<div class="scroll"><table class="mx"><thead><tr><th>テストベースのファイル</th><th>見出し</th><th>範囲</th><th>参照</th></tr></thead><tbody>'
      + files.map(f => '<tr><td>' + pathHtml(f) + '</td><td class="num-r">' + byFile[f].length + '</td><td class="num-r">' + kindN(byFile[f], '範囲') + '</td><td class="num-r">' + kindN(byFile[f], '参照') + '</td></tr>').join('') + '</tbody></table></div>');
    const rows = files.map(f => byFile[f].map((r, j) => '<tr>' + (j === 0 ? '<td rowspan="' + byFile[f].length + '">' + pathHtml(f) + '<div class="sub">範囲 ' + kindN(byFile[f], '範囲') + '・参照 ' + kindN(byFile[f], '参照') + '</div></td>' : '')
      + '<td>' + esc(r[1]) + '</td>' + kindCell(r[2]) + '<td>' + R(r[3]) + '</td><td>' + (r[4] && r[4] !== 'なし' ? fLinks(r[4]) : 'なし') + '</td></tr>').join('')).join('');
    const table = '<h3>見出しごとの分け方</h3><p class="small">枠の付いた「範囲」と灰色の地の「参照」で分け方を見分ける。指摘の番号を押すと、その指摘を開く。</p>'
      + foldTable(heads.length, '見出しの分け方の表', '<div class="scroll"><table class="mx wide" style="table-layout:fixed"><thead><tr><th style="width:22%">テストベースのファイル</th><th style="width:24%">見出し</th><th style="width:7em">分け方</th><th>決め手になった文</th><th style="width:9.5em">指摘の番号</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    return page('heads', '見出しの分け方', lead, top + sumTable + table);
  })();

  const movesPage = moveRows.length ? page('moves', '業務の流れと移るところ', movesSub, movesHtml) : '';
  const tracePage = page('trace', '仕様のトレーサビリティ', 'テストベースの全 ' + lineCount + ' 行を、決まりの行(1 行ずつ)と、扱いが同じで続く行をまとめた範囲の行で覆う(' + (specText || '—') + ')。決まりは 2 人の突き合わせ役が挙げる。', traceHtml);
  // 横軸の列の幅は、縦軸の列(11%)を除いた残りの幅を、横軸の列の数で割った幅とする
  const areaWidth = +((100 - 11) / AREAS.length).toFixed(4) + '%';
  const matrixPage = page('matrix', 'テスト観点表', TOTAL_CELLS + ' マス(' + esc(QUALITY_HEAD) + ' ' + QUALITIES.length + ' × ' + esc(AREA_HEAD) + ' ' + AREAS.length + ')のうち、この工程で見るのは ' + seen + ' マス(' + esc(rowsText) + ')。確かめた ' + okCells + '、仕様に決まりがない ' + (seen - okCells) + (gapFindings ? '(' + gapFindings + ')' : '') + '。見ない ' + (TOTAL_CELLS - seen) + '。',
    '<p class="small">' + esc(STAGE_NOTE[doc.stage] || '') + '薄い紺の地は確かめたマス、灰色の地は仕様に決まりがなく作れなかったマスか確かめていないマス、行の全体を 1 つの灰色のマスにした行はこの工程で見ない行。</p><div class="scroll"><table class="mx" style="min-width:' + (110 + 130 * AREAS.length) + 'px"><thead><tr><th style="width:11%">' + esc(QUALITY_HEAD + ' \\ ' + AREA_HEAD) + '</th>' + AREAS.map(a => '<th style="width:' + areaWidth + '">' + esc(AREA_LABEL[a]) + '</th>').join('') + '</tr></thead><tbody>' + qualityRows + '</tbody></table></div>');
  const techPage = page('tech', 'テスト技法の選定', TECHS.length + ' 技法のうち ' + usedTechs.length + ' 技法を使った(' + (usedTechs.join('、') || 'なし') + ')' + (techRest ? '。' + techRest + 'は、理由つき' : '') + '。',
    techHtml + '<h3>使った技法が求める値と、テストケース</h3>' + valuesHtml);
  const outCount = (doc.outScope ? doc.outScope.rows.length : 0) + (units ? units.rows.length : 0) + (cands ? cands.rows.length : 0);
  const outPage = page('out', 'テストしない範囲', 'このスキルの範囲の外と決めたもの、テストできなかった単位、読んだが今回テストケースにしていない候補。',
    simple(doc.outScope, 'なし') + '<h3>テストできなかった単位</h3>' + simple(units, 'なし') + '<h3>読んだが、今回テストケースにしていない候補</h3>' + simple(cands, 'なし(読んだ候補は、すべてテストケースにした)'));
  const recordPage = page('record', '記録', 'この画面の元にした md と、テストベースの一覧。',
    '<dl class="rec"><div><dt>md</dt><dd class="mono-w">' + esc(doc.file) + '</dd></div><div><dt>確かめる範囲</dt><dd>' + (doc.range ? esc(doc.range) : '—') + '</dd></div><div><dt>テスト環境</dt><dd>' + (doc.env ? esc(doc.env) : '<span class="sub">実施するときに書く</span>') + '</dd></div>'
    + '<div><dt>回</dt><dd>' + esc(st['回'] || '—') + '</dd></div><div><dt>指摘を更新した工程</dt><dd>' + esc(STAGES.filter(s => store.updated[s]).map(s => s + '(' + store.updated[s] + ')').join('、') || 'なし') + '</dd></div>'
    + '<div><dt>テストベース(この工程の md は ' + baseCount(doc.base) + ' ファイル。全工程で ' + bases.length + ' ファイル)</dt><dd><ul class="baselist">' + bases.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul></dd></div></dl>');

  const pages = [statePage, casesPage, tmpPage, gapsPage, movesPage, tracePage, headsPage, matrixPage, techPage, outPage, recordPage].join('\n');
  const pageIds = ['state', 'cases', 'tmp', 'gaps'].concat(moveRows.length ? ['moves'] : [], ['trace'], heads ? ['heads'] : [], ['matrix', 'tech', 'out', 'record']).map(v => v + '-' + S);
  const counts = { cases: doc.cases.length, tmp: tmpRows.length, gaps: gapRows.length, moves: moveRows.length, trace: trace.filter(r => r[2] === '決まりを挙げた').length, heads: heads ? heads.length : 0, matrix: seen, tech: usedTechs.length, out: outCount, findings: stageFindings.length };
  const asks = {};
  stageFindings.forEach(x => { asks[x.ask] = (asks[x.ask] || 0) + 1; });
  const sub = first ?'1 回目' : (st['回'] || '') + '(前の回から 指摘 ' + ((d => (d > 0 ? '+' : '') + d)(list('増えた指摘').length - list('消えた指摘').length)) + ' 件)';
  return { pages, ids: pageIds, counts, asks, sub, hasMoves: moveRows.length > 0, hasHeads: !!heads };
}


const SO_CSS = fs.readFileSync(path.join(__dirname, '..', 'assets', 'skill-output.css'), 'utf8'); const STYLE = SO_CSS + "\n\n\n\n*{box-sizing:border-box}\n\n.page{max-width:1180px;margin:0 auto;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px));display:flex;flex-direction:column;gap:var(--so-space-xl)}\n.view{display:flex;flex-direction:column;gap:var(--so-space-xl)}.view[hidden]{display:none}\nh1{margin:0}h2{margin:0 0 var(--so-space-sm)}h3{margin:var(--so-space-md) 0 var(--so-space-sm)}\n.sub{color:var(--so-sub);font-size:var(--so-text-caption);line-height:var(--so-leading-caption)}.small{font-size:var(--so-text-caption)}.faint{color:var(--so-sub)}.dim{color:var(--so-sub)}.b{font-weight:var(--so-weight-h1);margin-bottom:var(--so-space-xs)}\n.lbl{font-size:var(--so-text-caption);line-height:var(--so-leading-caption);color:var(--so-sub);letter-spacing:.04em}.lbl.warn{color:var(--so-fix)}\n.mono{font-family:var(--so-mono);font-size:var(--so-text-caption);white-space:nowrap}\n.box,.card{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md)}.box{padding:var(--so-space-lg) var(--so-space-xl)}.card{overflow:hidden}\n.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--so-space-md) var(--so-space-3xl)}.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-sm) var(--so-space-2xl)}\n.tmp{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-accent-soft);color:var(--so-accent);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);white-space:nowrap}\n.off{font-size:var(--so-text-caption);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-xs);white-space:nowrap}\n.pill{display:inline-block;max-width:100%;font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);line-height:var(--so-leading-h3);padding:var(--so-space-2xs) var(--so-space-md);border-radius:var(--so-radius-full);border:1px solid var(--so-line);background:var(--so-th);color:var(--so-fg);white-space:nowrap}\n.pill.r-pass{background:var(--so-ok-bg);border-color:var(--so-ok-bg);color:var(--so-ok)}.pill.r-fail{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.pill.r-hold{background:var(--so-th);border-color:var(--so-accent);color:var(--so-accent)}.pill.r-none{background:var(--so-th);border-style:dashed;color:var(--so-sub)}\ndl dt{font-size:var(--so-text-caption);color:var(--so-sub)}dl dd{margin:var(--so-space-2xs) 0 0}\n.scroll{overflow-x:auto}\n.tbl{width:100%;border-collapse:collapse;font-size:var(--so-text-menu)}.tbl th{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);text-align:left;background:var(--so-th);padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line)}.tbl td{padding:var(--so-space-sm) var(--so-space-md);border-bottom:1px solid var(--so-line);vertical-align:top;min-width:7em}\n.card header{display:flex;gap:var(--so-space-md);align-items:baseline;padding:var(--so-space-lg) var(--so-space-xl);border-bottom:1px solid var(--so-line)}.card h3{margin:0;flex:1}\n.card>dl{margin:0;padding:var(--so-space-lg) var(--so-space-xl)}\n.tmpbox{background:var(--so-th);border-top:1px solid var(--so-line);padding:var(--so-space-md) var(--so-space-xl);font-size:var(--so-text-menu)}.tmpbox ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}\n.res{border-top:1px dashed var(--so-line);font-size:var(--so-text-menu)}\n.num{font-size:var(--so-text-h1);font-weight:var(--so-weight-h1);line-height:var(--so-leading-h1)}.num small{font-size:var(--so-text-menu);font-weight:var(--so-weight-body);color:var(--so-sub)}.gone{color:var(--so-fg)}.new{color:var(--so-fix)}\n.note{font-size:var(--so-text-caption);color:var(--so-sub)}\n.mx{border-collapse:collapse;font-size:var(--so-text-menu);background:var(--so-surface);width:100%}.mx.wide{min-width:1000px}\n.mx th,.mx td{border:1px solid var(--so-line);padding:var(--so-space-sm) var(--so-space-md);vertical-align:top;text-align:left}.mx td{min-width:6em}.mx td.ln{min-width:0}.mx td.ids{min-width:18em}.mx thead th{background:var(--so-th);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub)}\n.ln{font-family:var(--so-mono);font-size:var(--so-text-caption);color:var(--so-sub);text-align:right}.src{font-family:var(--so-mono);font-size:var(--so-text-caption)}\n.k-rule{color:var(--so-fg);font-weight:var(--so-weight-h1)}.k-other{color:var(--so-accent)}.k-none{color:var(--so-sub)}\n.covered,.use{background:var(--so-accent-soft)}.nospec{background:var(--so-th);color:var(--so-sub)}.skip{color:var(--so-sub)}.offc{background:var(--so-th);color:var(--so-sub)}\n.miss{color:var(--so-fix);font-weight:var(--so-weight-h3)}\n@media (max-width:760px){.grid3,.grid4{grid-template-columns:minmax(0,1fr)}}";

function readStore(htmlPath) {
  if (!fs.existsSync(htmlPath)) return { next: 1, bases: [], updated: {}, findings: [] };
  let html;
  try { html = fs.readFileSync(htmlPath, 'utf8'); } catch (e) { fail(htmlPath + ' を読めない(' + e.code + ')'); }
  const m = html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) fail(htmlPath + ' が、このスクリプトで書いた指摘の HTML でない(データの欄がない)');
  let store;
  try { store = JSON.parse(m[1]); } catch (e) { fail(htmlPath + ' のデータの欄を JSON として読めない'); }
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(store) || !Array.isArray(store.findings) || typeof store.next !== 'number' || !Array.isArray(store.bases) || !isObj(store.updated)
    || !store.findings.every(f => isObj(f) && isObj(f.impacts) && typeof f.n === 'number')) fail(htmlPath + ' のデータの欄の形が違う');
  return store;
}

function readInput(jsonPath) {
  let input;
  try { input = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { fail(jsonPath + ' を JSON として読めない(' + (e.code || e.message) + ')'); }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail(jsonPath + ' が JSON のオブジェクトでない');
  if (!STAGES.includes(input.stage)) fail(jsonPath + ' の stage が、単体、結合、総合のどれでもない');
  if (!Array.isArray(input.base) || !input.base.every(b => typeof b === 'string')) fail(jsonPath + ' の base が文字の配列でない');
  if (!Array.isArray(input.findings)) fail(jsonPath + ' の findings が配列でない');
  const keys = new Set();
  const sames = new Set();
  input.findings.forEach((f, i) => {
    const where = jsonPath + ' の findings の ' + (i + 1) + ' 件目';
    if (f === null || typeof f !== 'object' || Array.isArray(f)) fail(where + ' がオブジェクトでない');
    if (!f.key) fail(where + ' が key を持たない');
    if (f.same !== undefined && typeof f.same !== 'string') fail(where + '(' + f.key + ')の same が文字でない');
    if (f.same) {
      if (sames.has(f.same)) fail(where + '(' + f.key + ')の same「' + f.same + '」が、ほかの件と重なる(同じ指摘は 1 件に束ねる)');
      sames.add(f.same);
    }
    if (keys.has(f.key)) fail(where + ' の key「' + f.key + '」が重なる');
    keys.add(f.key);
    for (const k of TEXT_KEYS) if (typeof f[k] !== 'string' || !f[k].trim()) fail(where + '(' + f.key + ')が ' + k + ' を持たない');
    if (!KINDS.includes(f.kind)) fail(where + '(' + f.key + ')の kind が、欠落、矛盾、曖昧のどれでもない');
    if (typeof f.file !== 'string' || !input.base.includes(f.file)) fail(where + '(' + f.key + ')の file が、base にあるテストベースのパスでない');
    if (!Number.isInteger(f.line) || f.line < 1) fail(where + '(' + f.key + ')の line が、1 以上の整数でない');
  });
  return input;
}


// テストベースのパスの一覧(「、」区切り)を配列にする
const splitBases = s => String(s || '').split('、').map(x => x.trim()).filter(Boolean);
const baseCount = s => splitBases(s).length;

// 出力先のフォルダから、工程ごとに番号の最も大きいテストケースの md を探す
function findMds(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { fail(dir + ' を読めない(' + e.code + ')'); }
  const best = {};
  for (const n of names) {
    const m = n.match(/^テストケース-(単体|結合|総合)(?:-(\d+))?\.md$/);
    if (!m) continue;
    const no = m[2] ? +m[2] : 1;
    if (!best[m[1]] || no > best[m[1]].no) best[m[1]] = { no, file: n };
  }
  return STAGES.filter(s => best[s]).map(s => path.join(dir, best[s].file));
}

// 指摘のデータを、今回の工程の材料で入れ替える(同じ工程の前の影響を外し、どの工程の影響も持たなくなった指摘を消す)
function applyFindings(store, input, inputPath) {
  const byNo = new Map(store.findings.map(x => [x.no, x]));
  for (const x of input.findings) if (x.same && !byNo.has(x.same)) fail(inputPath + ' の ' + x.key + ' の same「' + x.same + '」が、既にある指摘にない');
  const before = new Set(store.findings.filter(x => x.impacts[input.stage]).map(x => x.no));
  for (const x of store.findings) delete x.impacts[input.stage];
  const numbers = {};
  for (const x of input.findings) {
    let target = x.same ? byNo.get(x.same) : null;
    if (!target) {
      target = { n: store.next, no: '指摘-' + store.next, impacts: {} };
      store.next++;
      store.findings.push(target);
      byNo.set(target.no, target);
    }
    for (const k of ['kind', 'place', 'problem', 'fix', 'ask', 'file', 'line']) target[k] = x[k];
    target.impacts[input.stage] = target.impacts[input.stage] ? target.impacts[input.stage] + (/。$/.test(target.impacts[input.stage]) ? '' : '。') + x.impact : x.impact;
    numbers[x.key] = target.no;
  }
  store.bases = [...new Set([...store.bases, ...input.base])];
  store.findings = store.findings.filter(x => Object.keys(x.impacts).length > 0).sort((a, b) => a.n - b.n);
  const now = new Date();
  store.updated[input.stage] = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const count = {};
  for (const k of KINDS) count[k] = new Set(input.findings.filter(x => x.kind === k).map(x => numbers[x.key])).size;
  const after = new Set(Object.values(numbers));
  const byNum = (a, b) => a.slice(3) - b.slice(3);
  const diff = {
    removed: [...before].filter(n => !after.has(n)).sort(byNum),
    added: [...after].filter(n => !before.has(n)).sort(byNum),
    kept: [...after].filter(n => before.has(n)).sort(byNum),
  };
  return { numbers, count, total: store.findings.length, diff };
}

// テストベースへの指摘の画面
function renderFindings(store, stagesWithMd, tcIds, askList) {
  const F = store.findings.slice().sort((a, b) => a.n - b.n);
  const caseLink = (stage, t) => esc(t).replace(/TC-\d+/g, id => (tcIds[stage] || new Set()).has(id) ? '<a class="mono" href="#' + tcId(stage, id) + '">' + id + '</a>' : id);
  const rows = F.map(x => '<details class="frow" id="' + esc(x.no) + '" data-st="' + STAGES.filter(st => x.impacts[st]).join(' ') + '" data-ask="' + askList.indexOf(x.ask) + '"><summary><span class="mono">' + esc(x.no) + '</span><span class="kind k-' + esc(x.kind) + '">' + esc(x.kind) + '</span><span class="fplace">' + esc(x.place) + '</span><span class="fprob">' + esc(x.problem) + '</span><span class="fask">' + esc(x.ask) + '</span></summary>'
    + '<dl class="fbody"><div><dt>場所</dt><dd>' + esc(x.place) + '</dd></div><div><dt>確かめる相手</dt><dd>' + esc(x.ask) + '</dd></div><div><dt>何が問題か</dt><dd>' + esc(x.problem) + '</dd></div><div><dt>直し方の案</dt><dd>' + esc(x.fix) + '</dd></div><div><dt>影響(工程ごと)</dt><dd>' + STAGES.filter(st => x.impacts[st]).map(st => '<div class="imp"><span class="stg">' + st + '</span> ' + caseLink(st, x.impacts[st]) + '</div>').join('') + '</dd></div></dl></details>');
  // 番号の順に FIND_GROUP 件ずつの畳みに分ける。絞ったあとに、行の残る最初の畳みだけを開く
  const chunks = Array.from({ length: Math.ceil(F.length / FIND_GROUP) }, (_, k) => '<details class="fgroup"' + (k === 0 ? ' open' : '') + '><summary>' + esc(F[k * FIND_GROUP].no) + '〜' + esc(F[Math.min(F.length, (k + 1) * FIND_GROUP) - 1].no) + '</summary>' + rows.slice(k * FIND_GROUP, (k + 1) * FIND_GROUP).join('\n') + '</details>').join('\n');
  const kinds = KINDS.map(k => k + ' ' + F.filter(x => x.kind === k).length).join('・');
  const askN = askList.map(a => esc(a) + ' ' + F.filter(x => x.ask === a).length).join('、');
  return '<section class="view" id="findings" hidden><div class="crumb" id="fcrumb">テストベースへの指摘</div><h1 id="ftitle">全工程の指摘</h1><p class="lead" id="flead">工程をまたいで 1 つの一覧。1 行が 1 件の指摘で、押すと直し方の案と工程ごとの影響が開く。</p>'
    + '<p class="small" id="fall">全 ' + F.length + ' 件(' + kinds + ')。確かめる相手ごと: ' + (askN || 'なし') + '</p>'
    + '<section class="flist" id="flist"><div class="fhead"><span>番号</span><span>種類</span><span>場所</span><span>何が問題か</span><span>確かめる相手</span></div>'
    + (F.length ? chunks : '<p class="sub empty-f">指摘はありません</p>') + '<p class="sub" id="fnone" hidden>この絞り込みに当たる指摘はありません</p></section></section>';
}

// 読み方の画面(工程によらず 1 つ)
function renderGuide() {
  return '<section class="view" id="guide" hidden><div class="crumb">読み方</div><h1>読み方</h1><p class="lead">確認する人とテストを行う人の読み方と、画面の印と語の意味。</p>'
    + '<div class="grid2"><div class="box"><div class="b">確認する人(くり返しの間)</div><ol>'
    + '<li>「今回の状態」で、次にすることと、前の回との差を見る。</li><li>「テストベースへの指摘」で直し方の案を、網羅表の項目で見送った所と仕様にない所を見る。</li><li>テストケースごとに、確かめることと期待結果が仕様のとおりかを見る。</li>'
    + '<li>見つけた誤りを分ける。テストベースの誤りは、テストベースを直す。AI の作り方の誤りは、チャットで伝える。今回は直さないものは、そのままにする。</li><li>テストベースを直したら、スキルを流し直す。md は次の回に作り直すので、手で直さない。</li></ol></div>'
    + '<div class="box"><div class="b">テストを行う人(確定のあと)</div><ol><li>「前提条件」の状態にする。</li><li>「準備」のものを用意する。</li><li>手順を 1 から順に行い、同じ番号の期待結果と合うかを見る。</li><li>結果を、テストケースの md の結果の列に、合格、不合格(アプリの不具合の候補)、保留(&lt;理由&gt;)のどれかで書く。</li></ol></div></div>'
    + '<div class="box"><div class="b">指摘の直し方の選び方(確認する人)</div><ul><li>テストベースの誤りなら、「直し方の案」を見て、テストベースを直す。自分で直せないときは、「確かめる相手」に渡す。</li><li>指摘そのものが誤り(AI の作り方の誤り)なら、チャットで伝える。</li><li>今回は直さないと決めたものは、そのままにする。スキルは、この決定を記録しない。</li><li>直したら、スキルを流し直す。直った指摘は、次の回に、その工程の一覧から消える。</li></ul></div>'
    + '<dl class="rec"><div><dt><span class="tmp">仮-1</span></dt><dd>仕様に書かれていないので、仮に決めた点。中身と確かめる相手は、各テストケースの中と「仮に決めた点」にある。</dd></div><div><dt><span class="off">画面の外</span></dt><dd>受信箱、API の応答、会員の状態のような、画面でない所で確かめる結果。</dd></div>'
    + '<div><dt>テストベース</dt><dd>テストのために集めた情報で、仕様書、画面定義書、要件定義書、API の仕様のような、文字で書かれたインプット資料。ソースコード、テストケース、テスト計画書は含まない。</dd></div>'
    + '<div><dt>欠落・矛盾・曖昧</dt><dd>欠落: テストベースに書かれていない。矛盾: 2 か所以上で値や決まりが食い違う。曖昧: 2 通り以上に読める。</dd></div><div><dt>結果の値</dt><dd>合格: 手順のとおりに行い、期待結果のとおりになった。不合格(アプリの不具合の候補): 環境の不足とテストコードの誤りを除いても、期待結果のとおりにならなかった。保留(テストケースの修正の提案がある、設計書への質問がある): テストケースを直す案か、テストベースへの質問があり、答えが出るまで合否を決めない。期待結果から外した項目を持つテストケースも、保留にする。実行前: 結果の列が空。</dd></div><div><dt><span class="off">外した項目</span></dt><dd>テストベースの矛盾のために、期待結果から外した項目。括弧の中の指摘の番号が、その矛盾の指摘を指す。</dd></div></dl></section>';
}

const CSS_EXTRA = `
.layout{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;overflow-x:hidden;background:var(--so-surface);border-right:1px solid var(--so-line);padding:var(--so-space-xl) var(--so-space-md) var(--so-space-2xl) max(var(--so-space-md),env(safe-area-inset-left,0px))}
.side[hidden]{display:none}.tocbtn{display:none}
.stitle{font-size:var(--so-text-h2);font-weight:var(--so-weight-h1);padding:0 var(--so-space-sm)}.ssub{font-size:var(--so-text-caption);color:var(--so-sub);padding:var(--so-space-2xs) var(--so-space-sm) var(--so-space-md)}
.swrow{display:flex;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);overflow:hidden;margin:0 var(--so-space-xs) var(--so-space-md)}.sw{flex:1;text-align:center;padding:var(--so-space-sm) 0;font-size:var(--so-text-menu);color:var(--so-sub);text-decoration:none}.sw.on{background:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}.sw.none{color:var(--so-sub)}
.grp{font-size:var(--so-text-caption);color:var(--so-sub);letter-spacing:.04em;padding:var(--so-space-lg) var(--so-space-sm) var(--so-space-xs);font-weight:var(--so-weight-h3)}
.item{display:flex;justify-content:space-between;gap:var(--so-space-sm);align-items:baseline;padding:var(--so-space-sm) var(--so-space-md);border-radius:var(--so-radius-sm);color:var(--so-fg);text-decoration:none;font-size:var(--so-text-menu)}.item>span:first-child{min-width:0}.item:hover{background:var(--so-th)}.item.on{background:var(--so-accent-soft);color:var(--so-accent);font-weight:var(--so-weight-h3)}
.item .cnt{font-size:var(--so-text-caption);color:var(--so-sub);white-space:nowrap}.item.sub2{padding-left:var(--so-space-2xl);font-size:var(--so-text-menu)}.item .ask{min-width:0;overflow-wrap:anywhere}
.page{max-width:1120px;width:100%;margin:0;padding:var(--so-space-2xl) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) var(--so-space-3xl)}
.view{gap:var(--so-space-md)}.view>p{margin:0}.crumb{font-size:var(--so-text-caption);color:var(--so-sub)}.view>h1{margin:0}.lead{color:var(--so-fg);font-size:var(--so-text-body)}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--so-space-md)}.kpi{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md);padding:var(--so-space-lg) var(--so-space-xl);min-width:0}.kpi.warn .num{color:var(--so-fix)}
.diff{display:flex;flex-wrap:wrap;gap:var(--so-space-sm);align-items:center;margin-top:var(--so-space-lg)}.dchip{background:var(--so-th);border-radius:var(--so-radius-sm);padding:var(--so-space-xs) var(--so-space-md);font-size:var(--so-text-caption)}.dchip.gone b{color:var(--so-fg)}.dchip.new b{color:var(--so-fix)}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--so-space-md);margin-bottom:var(--so-space-md)}.grid2 ol{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-xl);font-size:var(--so-text-menu)}
.rec{display:grid;gap:var(--so-space-md);margin:var(--so-space-md) 0 0}.rec>div{display:grid;grid-template-columns:12em minmax(0,1fr);gap:var(--so-space-md)}.baselist{margin:0;padding-left:var(--so-space-lg);max-height:24em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}
@media (max-width:760px){.layout{display:block}.side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--so-line);padding:var(--so-space-md) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.tocbtn{display:block;width:100%;min-height:44px;padding:0 var(--so-space-xl);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);font-size:var(--so-text-body)}.side:not(.open) .sidebody{display:none}.side.open .sidebody{margin-top:var(--so-space-sm)}.page{padding:var(--so-space-lg) max(var(--so-space-lg),env(safe-area-inset-right,0px)) var(--so-space-3xl) max(var(--so-space-lg),env(safe-area-inset-left,0px))}.kpis,.grid2{grid-template-columns:repeat(2,minmax(0,1fr))}.rec>div{grid-template-columns:minmax(0,1fr);gap:var(--so-space-2xs)}}
.side,.side *,.page,.page *{overflow-wrap:anywhere}
.mono,.tmp,.off,.role,.chip,.kind{white-space:normal}
.pill{white-space:nowrap}.tcl td.c-res{min-width:7em}.tcl td.c-date{min-width:8.5em}.tcl td.c-tester{min-width:9em}
.view>.crumb,.view>.sub,.view>.note,.view>.small,.view>p,.view>h3{color:var(--so-fg)}
.tbl td{background:var(--so-surface)}.filters{padding:var(--so-space-sm);background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-md)}.tc-row:hover td{background:var(--so-accent-soft)}
.mmeta dd.nw{white-space:nowrap}.sent{display:block;max-width:40em}.files{margin:0;padding:0;list-style:none;display:grid;gap:var(--so-space-xs)}.more>summary{cursor:pointer;font-size:var(--so-text-menu)}.more[open]>summary{margin-bottom:var(--so-space-md)}.more .msec{margin-bottom:var(--so-space-md)}
.topnav nav{flex-wrap:wrap}.topnav nav[hidden]{display:none}.topnav a,.topnav span{white-space:nowrap}.topnav span.none{padding:var(--so-space-sm) var(--so-space-lg);color:var(--so-sub)}
.bases summary{cursor:pointer}.bases ul{margin:var(--so-space-sm) 0 0;padding-left:var(--so-space-lg);max-height:16em;overflow:auto;font-family:var(--so-mono);font-size:var(--so-text-caption)}
tr.file th{background:var(--so-accent-soft);color:var(--so-accent);font-family:var(--so-mono);font-size:var(--so-text-caption);font-weight:var(--so-weight-h3)}
.mx.fx{min-width:1120px}
.grid21{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);font-size:var(--so-text-menu)}
.col{display:flex;flex-direction:column;gap:var(--so-space-sm)}.row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:var(--so-space-sm)}
.chips{display:flex;flex-wrap:wrap;gap:var(--so-space-xs)}.chip{font-family:var(--so-mono);font-size:var(--so-text-caption);background:var(--so-th);border-radius:var(--so-radius-sm);padding:0 var(--so-space-sm);text-decoration:none;white-space:nowrap}
.box ul{margin:var(--so-space-xs) 0 0;padding-left:var(--so-space-lg)}.num-r{text-align:right;white-space:nowrap}
.kind{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md);white-space:nowrap}
.k-欠落{background:var(--so-th);color:var(--so-fg)}.k-矛盾{background:var(--so-fix-bg);border-color:var(--so-fix-bg);color:var(--so-fix)}.k-曖昧{background:var(--so-surface);border-color:var(--so-accent);color:var(--so-accent)}
.imp{margin-bottom:var(--so-space-xs)}.stg{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);color:var(--so-sub);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);padding:0 var(--so-space-xs);margin-right:var(--so-space-2xs)}
details.frow:target{outline:2px solid var(--so-accent)}
.kpis.sum{grid-template-columns:repeat(7,minmax(0,1fr));gap:var(--so-space-sm)}.kpis.sum .kpi{padding:var(--so-space-md)}@media (max-width:1100px){.kpis.sum{grid-template-columns:repeat(4,minmax(0,1fr))}}@media (max-width:760px){.kpis.sum{grid-template-columns:repeat(2,minmax(0,1fr))}}
.filters{display:flex;flex-wrap:wrap;gap:var(--so-space-sm)}.fbtn{font:inherit;font-size:var(--so-text-menu);min-height:44px;padding:0 var(--so-space-lg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-surface);color:var(--so-fg);cursor:pointer}.fbtn[aria-pressed="true"]{background:var(--so-accent);border-color:var(--so-accent);color:var(--so-on-accent);font-weight:var(--so-weight-h1)}
.tlist{max-height:70vh;overflow:auto;border:1px solid var(--so-line)}.tcl thead th{position:sticky;top:0}.tcl td.ck{min-width:14em}.tc-row{cursor:pointer}.tc-row:hover{background:var(--so-accent-soft)}
.notrun{display:inline-block;margin-left:var(--so-space-xs);font-size:var(--so-text-caption);color:var(--so-warn);background:var(--so-warn-bg);border-radius:var(--so-radius-sm);padding:0 var(--so-space-sm)}
.tcdlg{width:min(880px,calc(100vw - 24px));max-height:calc(100vh - 48px);padding:0;border:1px solid var(--so-line);border-radius:var(--so-radius-md);background:var(--so-surface);color:var(--so-fg);overflow:hidden}.tcdlg[open]{display:flex;flex-direction:column}.tcdlg::backdrop{background:rgba(0,0,0,.55)}
.mbar{display:flex;gap:var(--so-space-sm);align-items:center;padding:var(--so-space-sm) var(--so-space-lg);border-bottom:1px solid var(--so-line);background:var(--so-th)}.mbar .pos{flex:1;font-size:var(--so-text-caption);color:var(--so-sub)}.mbar .fbtn:disabled{opacity:.4;cursor:default}
.mbody{overflow:auto;min-height:0;padding:var(--so-space-lg) var(--so-space-xl);display:flex;flex-direction:column;gap:var(--so-space-lg);overflow-wrap:anywhere}.mbody>*{flex:none}.mbody h2,.mbody h3{margin:0}.mbody .tmpbox{border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}
.mmeta{display:grid;grid-template-columns:repeat(auto-fit,minmax(9em,1fr));gap:var(--so-space-sm) var(--so-space-lg);margin:var(--so-space-sm) 0 0}.msec{display:grid;gap:var(--so-space-md);margin:0}
.hold{border:1px solid var(--so-accent);border-radius:var(--so-radius-sm);padding:var(--so-space-md) var(--so-space-lg)}.hold p{margin:var(--so-space-xs) 0 var(--so-space-md)}.prop{display:grid;gap:var(--so-space-xs);margin:var(--so-space-sm) 0 0;padding-top:var(--so-space-sm);border-top:1px dashed var(--so-line)}
.full{grid-column:1/-1}
.mx td.nw,.mx td.nw *{white-space:nowrap;overflow-wrap:normal}
.path{display:inline-flex;max-width:100%;min-width:0;vertical-align:bottom;font-family:var(--so-mono);font-size:var(--so-text-caption)}.pdir{flex:0 100 auto;min-width:1.5em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pbase{flex:0 1 auto;min-width:0}
details.tgroup{margin-top:var(--so-space-sm)}details.tgroup>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;font-size:var(--so-text-menu)}details.tgroup>summary .gt{font-weight:var(--so-weight-h1)}
details.tmore>summary{padding:var(--so-space-sm) var(--so-space-xs);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu)}details.tmore:not([open])+.tclip tbody>tr:nth-child(n+41){display:none}
.mono-w{font-family:var(--so-mono);font-size:var(--so-text-caption)}
.cards-head{display:flex;flex-wrap:wrap;gap:var(--so-space-xs) var(--so-space-md);align-items:baseline}.cards-head h2{margin:0}
details.tfile{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);margin-top:var(--so-space-sm)}details.tfile>summary{padding:var(--so-space-sm) var(--so-space-lg);cursor:pointer}
.flist{background:var(--so-surface);border:1px solid var(--so-line);border-radius:var(--so-radius-sm);overflow:hidden}
.fhead,details.frow>summary{display:grid;grid-template-columns:5.5em 4em minmax(0,1.2fr) minmax(0,2fr) minmax(0,1fr);gap:var(--so-space-md);padding:var(--so-space-sm) var(--so-space-lg);align-items:baseline}
.fhead{background:var(--so-th);font-size:var(--so-text-caption);color:var(--so-sub)}details.frow{border-top:1px solid var(--so-line)}details.frow>summary{cursor:pointer;list-style:none;font-size:var(--so-text-menu)}details.frow>summary::-webkit-details-marker{display:none}
.fplace,.fprob,.fask{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fplace{color:var(--so-sub);font-size:var(--so-text-caption)}details.frow[open]>summary .fprob{white-space:normal}
.fbody{margin:0;padding:var(--so-space-sm) var(--so-space-lg) var(--so-space-md);display:grid;gap:var(--so-space-sm);font-size:var(--so-text-menu);background:var(--so-th)}
@media (max-width:760px){.fhead{display:none}details.frow>summary{grid-template-columns:5.5em minmax(0,1fr)}.fprob{grid-column:1/-1}.fplace,.fask{display:none}}
details.fgroup{border-top:1px solid var(--so-line)}details.fgroup>summary{padding:var(--so-space-sm) var(--so-space-lg);cursor:pointer;color:var(--so-accent);font-size:var(--so-text-menu);background:var(--so-th)}
.empty{padding:var(--so-space-2xl);text-align:center}
.hk{font-size:var(--so-text-caption);font-weight:var(--so-weight-h3);border-radius:var(--so-radius-full);border:1px solid var(--so-line);padding:var(--so-space-2xs) var(--so-space-md)}.hk-range{background:var(--so-th);color:var(--so-fg)}.hk-ref{background:var(--so-th);border-color:var(--so-th);color:var(--so-sub)}.hk-other{background:var(--so-surface);border-style:dashed;color:var(--so-sub)}
@media (max-width:760px){.grid21{grid-template-columns:1fr}.topnav{flex-direction:column}.topnav nav{flex-wrap:nowrap}.topnav a,.topnav span.none{flex:1 1 auto;text-align:center;padding:var(--so-space-sm) var(--so-space-md);font-size:var(--so-text-menu)}}`;
function renderPage(docs, store, dir) {
  const stagesWithMd = docs.map(d => d.stage);
  const bases = [...new Set([...docs.flatMap(d => splitBases(d.base)), ...store.bases])];
  const askList = [...new Set(store.findings.slice().sort((a, b) => a.n - b.n).map(x => x.ask))];
  const parts = docs.map(d => renderStage(d, bases, store));
  // 工程ごとのサイドバー。件数は、その工程の md と指摘のデータから数える
  const item = (S, v, label, n, unit) => '<a class="item" href="#' + v + '-' + esc(S) + '" data-v="' + v + '" data-n="' + n + '"><span>' + label + '</span><span class="cnt">' + (unit === '' ? n : n + ' ' + unit) + '</span></a>';
  const sides = docs.map((d, i) => {
    const S = d.stage, c = parts[i].counts;
    const stageSw = STAGES.map(x => stagesWithMd.includes(x) ? '<a class="sw" data-s="' + x + '" href="#state-' + x + '">' + x + '</a>' : '<span class="sw none" title="この工程の md はまだない">' + x + '</span>').join('');
    return '<nav class="side" data-side="' + esc(S) + '" aria-label="目次" hidden><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody">'
      + '<div class="stitle">テスト仕様書</div><div class="ssub">' + esc(parts[i].sub) + '・テストベース ' + bases.length + ' ファイル</div><div class="swrow">' + stageSw + '</div>'
      + '<a class="item top" href="#state-' + esc(S) + '" data-v="state"><span>今回の状態</span></a>'
      + '<div class="grp">テスト仕様書</div>' + item(S, 'cases', 'テストケース', c.cases, '件') + item(S, 'tmp', '仮に決めた点', c.tmp, '件') + item(S, 'gaps', '足りない箇所', c.gaps, '件')
      + '<div class="grp">網羅表</div>' + (parts[i].hasMoves ? item(S, 'moves', '業務の流れと移るところ', c.moves, 'か所') : '') + item(S, 'trace', '仕様のトレーサビリティ', c.trace, '決まり') + (parts[i].hasHeads ? item(S, 'heads', '見出しの分け方', c.heads, '見出し') : '') + item(S, 'matrix', 'テスト観点表', c.matrix, 'マス') + item(S, 'tech', 'テスト技法の選定', c.tech, '技法') + item(S, 'out', 'テストしない範囲', c.out, '件')
      + '<div class="grp">テストベースへの指摘</div><a class="item" href="#findings-' + esc(S) + '" data-v="findings-' + esc(S) + '" data-n="' + c.findings + '"><span>この工程の指摘</span><span class="cnt">' + c.findings + ' 件</span></a>'
      + Object.entries(parts[i].asks).map(([a, n]) => '<a class="item sub2" href="#who-' + esc(S) + '-' + askList.indexOf(a) + '" data-v="who-' + esc(S) + '-' + askList.indexOf(a) + '"><span class="ask">' + esc(a) + '</span><span class="cnt">' + n + ' 件</span></a>').join('')
      + '<a class="item" href="#findings" data-v="findings"><span>全工程の指摘</span><span class="cnt">' + store.findings.length + ' 件</span></a>'
      + '<div class="grp"></div><a class="item" href="#record-' + esc(S) + '" data-v="record"><span>記録</span></a><a class="item" href="#guide" data-v="guide"><span>読み方</span></a></div></nav>';
  }).join('\n');
  const summary = { stages: Object.fromEntries(docs.map((d, i) => [d.stage, { file: d.file, open: [...new Set([d.cases[0], d.cases.find(c => resultKind(c)[0] === '保留')].filter(Boolean).map(c => tcId(d.stage, c.id)))], cases: d.cases.length, coverage: d.coverage.length, moves: d.coverage.filter(r => r[1] === MOVE_KIND).length, ids: d.cases.map(c => c.id), pages: parts[i].ids }])), findings: store.findings.length, bases: bases.length };
  const data = JSON.stringify(store).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>テスト仕様書</title>
<style>
${STYLE}${CSS_EXTRA}
</style></head><body>
<div class="layout">
${sides || '<nav class="side" aria-label="目次"><button type="button" class="tocbtn" aria-expanded="false">目次</button><div class="sidebody"><div class="stitle">テスト仕様書</div><div class="ssub">テストケースの md がまだない</div><a class="item" href="#findings" data-v="findings"><span>全工程の指摘</span><span class="cnt">' + store.findings.length + ' 件</span></a><a class="item" href="#guide" data-v="guide"><span>読み方</span></a></div></nav>'}
<main class="page">
${parts.map(p => p.pages).join('\n')}
${stagesWithMd.length ? '' : '<section class="view box empty" id="none" hidden><p>テストケースの md が、まだ 1 つもない。</p></section>'}
${renderFindings(store, stagesWithMd, Object.fromEntries(docs.map(d => [d.stage, new Set(d.cases.map(c => c.id))])), askList)}
${renderGuide()}
</main></div>
<dialog class="tcdlg" id="tcdlg" aria-label="テストケースの詳しい中身"><div class="mbar"><button type="button" class="fbtn" id="mprev">前へ</button><button type="button" class="fbtn" id="mnext">次へ</button><span class="pos" id="mpos"></span><button type="button" class="fbtn" id="mclose">閉じる</button></div><div class="mbody" id="mbody"></div></dialog>
<script id="summary" type="application/json">${JSON.stringify(summary).replace(/</g, '\\u003c')}</script>
<script id="data" type="application/json">${data}</script>
<script>
var IDS=${JSON.stringify(Object.fromEntries(docs.map(d => [d.stage, d.cases.map(c => c.id)]))).replace(/</g, '\\u003c')};
var STAGES=${JSON.stringify(stagesWithMd)};var ASKS=${JSON.stringify(askList).replace(/</g, '\\u003c')};var cur={stage:STAGES[0]||null,v:'state'};
var PAGE=/^(state|cases|tmp|gaps|moves|trace|heads|matrix|tech|out|record)-(.+)$/;
function has(s){return STAGES.indexOf(s)>=0;}
var DLG=document.getElementById('tcdlg'),opened=null;
function tid(s,id){return s+'-'+id.toLowerCase();}
function findCase(h){
 var list=(has(cur.stage)?[cur.stage]:[]).concat(STAGES),i,j,s,id;
 for(i=0;i<list.length;i++){s=list[i];if(IDS[s].indexOf(h)>=0)return{s:s,id:h};}
 for(i=0;i<STAGES.length;i++){s=STAGES[i];for(j=0;j<IDS[s].length;j++){id=IDS[s][j];if(h===s+'-'+id||h===tid(s,id))return{s:s,id:id};}}
 return null;
}
function caseHash(c){return STAGES.filter(function(s){return IDS[s].indexOf(c.id)>=0;}).length>1?c.s+'-'+c.id:c.id;}
function setHash(h){try{history.replaceState(null,'','#'+h);}catch(e){}}
function rowsOf(s){return Array.prototype.slice.call(document.querySelectorAll('[id="cases-'+s+'"] .tc-row'));}
function filterCases(view,f){
 var n=0;
 view.querySelectorAll('.tc-row').forEach(function(r){r.hidden=f!=='すべて'&&r.dataset.kind!==f;if(!r.hidden)n++;});
 view.querySelectorAll('.filters .fbtn').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.f===f));});
 view.querySelector('.shown').textContent=n;
 view.querySelector('.none-row').hidden=n>0;
}
function openCase(c){
 var key=tid(c.s,c.id),t=document.getElementById(key);if(!t)return;
 var rows=rowsOf(c.s),row=rows.filter(function(r){return r.dataset.case===key;})[0];
 if(row&&row.hidden)filterCases(document.getElementById('cases-'+c.s),'すべて');
 var shown=rows.filter(function(r){return!r.hidden;}),at=shown.indexOf(row);
 opened={c:c,shown:shown,at:at};
 var body=document.getElementById('mbody');body.textContent='';body.appendChild(t.content.cloneNode(true));
 document.getElementById('mpos').textContent=(at+1)+' / '+shown.length+' 件';
 document.getElementById('mprev').disabled=at<=0;document.getElementById('mnext').disabled=at>=shown.length-1;
 setHash(caseHash(c));
 if(!DLG.open)DLG.showModal();
 body.scrollTop=0;
}
function step(d){
 var r=opened&&opened.shown[opened.at+d];if(!r)return;
 var s=opened.c.s,id=IDS[s].filter(function(x){return tid(s,x)===r.dataset.case;})[0];
 openCase({s:s,id:id});
}
document.getElementById('mprev').addEventListener('click',function(){step(-1);});
document.getElementById('mnext').addEventListener('click',function(){step(1);});
document.getElementById('mclose').addEventListener('click',function(){DLG.close();});
DLG.addEventListener('click',function(e){if(e.target===DLG)DLG.close();});
DLG.addEventListener('close',function(){var c=findCase(decodeURIComponent(location.hash.slice(1)));if(!DLG.open&&c)setHash('cases-'+c.s);});
document.addEventListener('click',function(e){
 if(!e.target.closest)return;
 var f=e.target.closest('.filters .fbtn');if(f){filterCases(f.closest('.view'),f.dataset.f);return;}
 var r=e.target.closest('.tc-row');if(r&&!e.target.closest('a'))location.hash=r.dataset.case;
});
function show(){
 var h=decodeURIComponent(location.hash.slice(1)),target=null,filt=null,m,cs=findCase(h);
 if(cs){cur.v='cases';cur.stage=cs.s;}
 else if((m=h.match(PAGE))&&has(m[2])){cur.v=m[1];cur.stage=m[2];}
 else if((m=h.match(/^(spec|coverage)-(.+)$/))&&has(m[2])){cur.v=m[1]==='spec'?'cases':'trace';cur.stage=m[2];}
 else if(h==='spec'||h==='coverage'){cur.v=h==='spec'?'cases':'trace';}
 else if((m=h.match(/^(findings|fs)-(.+)$/))&&has(m[2])){cur.v='findings';cur.stage=m[2];filt={st:m[2],key:'findings-'+m[2]};}
 else if((m=h.match(/^who-(.+)-(\\d+)$/))&&has(m[1])){cur.v='findings';cur.stage=m[1];filt={st:m[1],ask:m[2],key:h};}
 else if(h==='findings'||h==='flist'){cur.v='findings';filt={key:'findings'};}
 else if(/^指摘-\\d+$/.test(h)){cur.v='findings';filt={key:'findings'};target=h;}
 else if((m=h.match(/^tr-(.+)-\\d+$/))&&has(m[1])){cur.v='trace';cur.stage=m[1];target=h;}
 else if(h==='bases'){cur.v='record';}
 else if(h==='guide'){cur.v='guide';}
 if(cur.v==='findings'&&!filt)filt={key:'findings'};
 var id=cur.v==='findings'?'findings':cur.v==='guide'?'guide':(cur.stage?cur.v+'-'+cur.stage:'none');
 if(!document.getElementById(id)){cur.v='state';id=cur.stage?'state-'+cur.stage:'none';}
 var el=document.getElementById(id);
 document.querySelectorAll('.view').forEach(function(v){v.hidden=v!==el;});
 document.querySelectorAll('.side[data-side]').forEach(function(n){n.hidden=n.dataset.side!==cur.stage;n.classList.remove('open');var b=n.querySelector('.tocbtn');if(b)b.setAttribute('aria-expanded','false');});
 var key=cur.v==='findings'?filt.key:cur.v;
 document.querySelectorAll('.side .item').forEach(function(a){a.classList.toggle('on',a.dataset.v===key);});
 document.querySelectorAll('.side .sw[data-s]').forEach(function(a){var s=a.dataset.s;a.classList.toggle('on',s===cur.stage);a.dataset.keep='';
  if(cur.v==='guide'||(cur.v==='findings'&&!filt.st)){a.href=location.hash||'#';a.dataset.keep='1';return;}
  if(cur.v==='findings'){var w=filt.ask!=null&&document.querySelector('.side[data-side="'+s+'"] [data-v="who-'+s+'-'+filt.ask+'"]');a.href=w?'#who-'+s+'-'+filt.ask:'#findings-'+s;return;}
  a.href='#'+(document.getElementById(cur.v+'-'+s)?cur.v:'state')+'-'+s;});
 if(cur.v==='findings')filterFindings(filt,target);
 if(target){var t2=document.getElementById(target);if(t2){for(var p=t2;p;p=p.parentElement){if(p.tagName==='DETAILS')p.open=true;if(p.classList&&p.classList.contains('tclip')&&p.previousElementSibling)p.previousElementSibling.open=true;}t2.scrollIntoView();}}else if(!cs){window.scrollTo(0,0);}
 if(cs)openCase(cs);else if(DLG.open)DLG.close();
}
function filterFindings(f,target){
 var any=0;
 document.querySelectorAll('details.frow').forEach(function(r){var ok=(!f.st||(' '+r.dataset.st+' ').indexOf(' '+f.st+' ')>=0)&&(f.ask==null||r.dataset.ask===f.ask);r.hidden=!ok;if(ok)any++;});
 var first=true;
 document.querySelectorAll('details.fgroup').forEach(function(g){var vis=g.querySelectorAll('details.frow:not([hidden])').length;g.hidden=!vis;if(!target){g.open=vis>0&&first;if(vis)first=false;}});
 document.getElementById('fnone').hidden=any>0||!document.querySelector('details.frow');
 document.getElementById('fall').hidden=!!(f.st||f.ask!=null);
 document.getElementById('fcrumb').textContent=f.st?f.st+' ・ テストベースへの指摘':'テストベースへの指摘';
 document.getElementById('ftitle').textContent=f.ask!=null?ASKS[+f.ask]+'に確かめる指摘':f.st?f.st+'に影響のある指摘':'全工程の指摘';
 document.getElementById('flead').textContent=(f.st?'この工程に影響のある指摘 ':'工程をまたいだ指摘の全件 ')+any+' 件。1 行を押すと、直し方の案と工程ごとの影響が開く。';
}
document.addEventListener('click',function(e){if(!e.target.closest)return;var b=e.target.closest('.tocbtn');if(b){var n=b.closest('.side');n.classList.toggle('open');b.setAttribute('aria-expanded',n.classList.contains('open')?'true':'false');return;}
 var a=e.target.closest('.side a');if(!a)return;
 if(a.dataset.keep==='1'){e.preventDefault();cur.stage=a.dataset.s;show();return;}
 var sd=a.closest('.side');sd.classList.remove('open');var tb=sd.querySelector('.tocbtn');if(tb)tb.setAttribute('aria-expanded','false');});
window.addEventListener('hashchange',show);show();
</script></body></html>

`;
}

function writeHtml(dir, docs, store) {
  const out = path.join(dir, HTML_NAME);
  try { fs.writeFileSync(out, renderPage(docs, store, dir)); } catch (e) { fail(out + ' を書けない(' + e.code + ')'); }
  return out;
}

// 指摘のデータを、出力先のフォルダの HTML から読む
const loadStore = dir => readStore(path.join(dir, HTML_NAME));

const args = process.argv.slice(2);
function usage() {
  process.stderr.write('使い方: node render-html.js <出力先のフォルダ> [--findings <指摘の材料の JSON>]\n       node render-html.js --list <出力先のフォルダ>\n');
  process.exit(2);
}
if (args[0] === '--list') {
  if (args.length !== 2) usage();
  const store = loadStore(args[1]);
  process.stdout.write(JSON.stringify(store.findings.map(x => ({ no: x.no, kind: x.kind, place: x.place, problem: x.problem, stages: STAGES.filter(s => x.impacts[s]) })), null, 1) + '\n');
  process.exit(0);
}
if (!(args.length === 1 || (args.length === 3 && args[1] === '--findings'))) usage();
const dir = args[0];
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) fail(dir + ' がフォルダでない');
loadViewTable();
const store = loadStore(dir);
let result = null;
if (args.length === 3) result = applyFindings(store, readInput(args[2]), args[2]);
const docs = findMds(dir).map(parseMd);
if (!result && !docs.length) fail(dir + ' に、名前が テストケース-<工程>.md の形の md が 1 つもない(経験ベースの md は、designing-experience-based-test-cases の render-html.js で HTML にする)');
const out = writeHtml(dir, docs, store);
if (result) process.stdout.write(JSON.stringify(Object.assign({ html: out }, result)) + '\n');
else process.stdout.write('書いた: ' + out + '(工程 ' + docs.map(d => d.stage + ' ' + d.cases.length + ' 件').join('、') + '。指摘 ' + store.findings.length + ' 件)\n');
