#!/usr/bin/env node
// 目的: spec.db から、仕様管理票.html の中身を組み立てる部品。印は decide-marks.mjs の固定の SQL で決め、表の見出しと機能の行と上の 1 行を HTML に直接書き、要件の行と押したときのモーダルの中身は、HTML の中の JSON に持つ(外のファイルを読まない 1 つの HTML)。書いた 仕様管理票.html が決まりに合うかを確かめる部品でもある
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB。雛形 ../assets/ledger-template.html と、共通の CSS と切り替えのボタンの JS(引数で文字として渡さないときは ../assets/skill-output.css と ../assets/skill-output-theme.js)
// 書くもの: なし(HTML の文字と件数を返す)
// 終了コード: 0 は正常
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLS, absentCols, decideMarks, markOf, needCheck, summarize } from './decide-marks.mjs';
import { isMain } from './ledger-db.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 仕様の文に含まれる < > & " を HTML の文字に置き換え、文が表の構造を壊さないようにするため
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NO_FEATURE = '(機能なし)';
const approvedAt = (nd) => `承認 ${nd.approved_at ?? ''} ${nd.approved_by ?? ''}`.trimEnd();
const place = (doc, line) => (doc ? `${doc} ${line} 行` : 'なし');

// 今の中身と、承認したときの中身の違いを、中身の列に書く文にする
function withDrift(db, S, specNo, approvedFp, now, approvalId) {
  if (!now || approvedFp === now.fp) return now ? now.text : '';
  const old = S.version.get(specNo, approvedFp);
  const who = approvalId ? S.approval.get(approvalId) : null;
  const when = who ? `。承認 ${who.approved_at ?? ''} ${who.approved_by ?? ''}`.trimEnd() : '';
  return `${now.text}(承認のあとに変わった。承認したときの中身: ${old ? old.text : '残っていない'}${when})`;
}

// 上流の記載だけが承認のあとに変わったとき(要件側の文だけが変わった基本設計の行など)に、承認したときの上流の中身と今の中身を書く文。変わっていないときは空の文字列
function upDrift(S, upNo, approvedFp, now) {
  if (!approvedFp || approvedFp === now.fp) return '';
  const old = S.version.get(upNo, approvedFp);
  return `(上流 ${upNo} が承認のあとに変わった。承認したときの中身: ${old ? old.text : '残っていない'}。今の中身: ${now.text})`;
}

function prepare(db) {
  return {
    // 要件は、読む人が番号で探せるように、仕様の番号の順に並べる
    reqs: db.prepare('SELECT r.spec_no, r.status, r.doc, r.line, r.text, r.fp, f.name AS feature FROM requirement r LEFT JOIN feature f ON f.id = r.feature ORDER BY r.spec_no').all(),
    // 同じ spec.db なら同じ HTML になるように、基本設計の番号の順に並べる
    bdOf: db.prepare("SELECT l.bd, l.req_fp, l.bd_fp, l.approval_id, b.status, b.doc, b.line, b.text, b.fp FROM req_basic_link l LEFT JOIN basic_design b ON b.spec_no = l.bd WHERE l.req = ? AND l.state = '有効' ORDER BY l.bd"),
    // 同じ理由で、詳細設計の番号の順に並べる
    ddOf: db.prepare("SELECT y.dd, y.bd_fp, y.dd_fp, y.approval_id, d.status, d.doc, d.line, d.text, d.fp FROM basic_detail_link y LEFT JOIN detailed_design d ON d.spec_no = y.dd WHERE y.bd = ? AND y.state = '有効' ORDER BY y.dd"),
    // 同じ理由で、コードの記号の鍵の順に並べる
    symOf: db.prepare("SELECT c.sym_key, c.sym_fp, c.dd_fp, c.approval_id, s.file, s.line, s.name, s.fp FROM detail_code_link c LEFT JOIN code_symbol s ON s.sym_key = c.sym_key WHERE c.dd = ? AND c.state = '有効' ORDER BY c.sym_key"),
    // 同じ理由で、ファイルと行の順に並べる
    testOf: db.prepare('SELECT file, line, name FROM test_case WHERE ref_no = ? AND level = ? ORDER BY file, line'),
    // 同じ理由で、テストの鍵の順に並べる
    testLinkOf: db.prepare("SELECT k.test_fp, k.spec_fp, k.approval_id, t.file, t.line, t.name, t.fp FROM test_link k LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.spec_no = ? AND k.level = ? AND k.state = '有効' ORDER BY k.test_key"),
    ndOf: db.prepare('SELECT approved_by, approved_at, fp_at_approval FROM no_downstream WHERE no = ? AND layer = ? LIMIT 1'),
    // 聞いた順に出すため、保留の番号の順に並べる
    pendOf: db.prepare('SELECT kind, question FROM pending WHERE req = ? AND col = ? ORDER BY pending_id'),
    // 同じ中身の版が 2 つ以上の回にあるときは、一番新しい回の 1 件だけを使う
    version: { get: (() => { const s = db.prepare('SELECT text FROM entry_version WHERE spec_no = ? AND fp = ? ORDER BY run_id DESC LIMIT 1'); return (a, b) => s.get(a, b); })() },
    approval: { get: (() => { const s = db.prepare('SELECT approved_by, approved_at FROM approval WHERE approval_id = ?'); return (a) => s.get(a); })() },
  };
}

function detailOf(S, q, absent) {
  const D = Object.fromEntries(COLS.map((c) => [c, []]));
  // 対象外の列は、ほかの中身を出さず、対象外の 1 行だけにする
  const closeAbsent = () => { for (const c of absent) D[c] = [[q.spec_no, 'なし', 'この工程のファイルがないため、対象外']]; return D; };
  if (q.status !== '有効') {
    for (const c of COLS) D[c].push([q.spec_no, place(q.doc, q.line), 'この要件は、今の文書にない(文書から消えた仕様)']);
    return closeAbsent();
  }
  const approved = (no, layer, fp) => { const n = S.ndOf.get(no, layer); return n && n.fp_at_approval === fp ? n : null; };
  const bds = S.bdOf.all(q.spec_no);
  const nd = S.ndOf.get(q.spec_no, '基本設計');
  const ndOk = nd && nd.fp_at_approval === q.fp;
  // 総合テストの欄は、後の testRows が要件の番号から決めるので、総合テストを除く 5 列に入れる
  if (ndOk && !bds.length) for (const c of COLS.slice(0, 5)) D[c].push([q.spec_no, approvedAt(nd), '書かないと承認済み']);
  else if (nd && !ndOk) D.基本設計.push([q.spec_no, approvedAt(nd), '「書かない」と承認したあとに、要件の中身が変わった。承認は使わない']);
  const testRows = (no, level, col, fp) => {
    const rows = S.testOf.all(no, level).map((x) => [no, `${x.file} ${x.line} 行`, x.name]);
    for (const k of S.testLinkOf.all(no, level)) {
      const stale = !k.name || k.fp !== k.test_fp || k.spec_fp !== fp;
      rows.push([no, k.file ? `${k.file} ${k.line} 行` : 'なし', `${k.name ?? 'テストが今の文書にない'}${stale ? '(承認のあとに変わった)' : '(承認した)'}`]);
    }
    if (!rows.length) {
      const ok = approved(no, col, fp);
      rows.push(ok ? [no, approvedAt(ok), '書かないと承認済み'] : [no, 'なし', `${no} の番号を持つ${level}テストがない`]);
    }
    D[col].push(...rows);
  };
  for (const l of bds) {
    const bd = l.status === null ? null : { fp: l.fp, text: l.text };
    if (!bd || l.status !== '有効') { D.基本設計.push([l.bd, 'なし', `${l.bd} は、今の文書にない`]); continue; }
    D.基本設計.push([l.bd, place(l.doc, l.line), withDrift(null, S, l.bd, l.bd_fp, bd, l.approval_id) + upDrift(S, q.spec_no, l.req_fp, { fp: q.fp, text: q.text })]);
    testRows(l.bd, '結合', '結合テスト', l.fp);
    const dds = S.ddOf.all(l.bd);
    const bdNd = S.ndOf.get(l.bd, '詳細設計');
    if (!dds.length) {
      const ok = bdNd && bdNd.fp_at_approval === l.fp;
      for (const c of ['詳細設計', 'コード', '単体テスト']) D[c].push([l.bd, ok ? approvedAt(bdNd) : 'なし', ok ? '書かないと承認済み' : `${l.bd} の下流の詳細設計がない`]);
    }
    for (const x of dds) {
      if (x.status !== '有効') { D.詳細設計.push([x.dd, 'なし', `${x.dd} は、今の文書にない`]); continue; }
      D.詳細設計.push([x.dd, place(x.doc, x.line), withDrift(null, S, x.dd, x.dd_fp, { fp: x.fp, text: x.text }, x.approval_id) + upDrift(S, l.bd, x.bd_fp, { fp: l.fp, text: l.text })]);
      const ss = S.symOf.all(x.dd);
      if (!ss.length) {
        const ok = approved(x.dd, 'コード', x.fp);
        D.コード.push(ok ? [x.dd, approvedAt(ok), '書かないと承認済み'] : [x.dd, 'なし', `${x.dd} の番号を持つ関数がない`]);
      }
      for (const s of ss) D.コード.push([x.dd, s.file ? `${s.file} ${s.line} 行` : 'なし', s.name ? `関数 ${s.name}${s.fp !== s.sym_fp ? '(承認のあとに変わった)' : ''}` : '関数が今のコードにない']);
      testRows(x.dd, '単体', '単体テスト', x.fp);
    }
  }
  if (!bds.length && !ndOk) {
    D.基本設計.push([q.spec_no, 'なし', `${q.spec_no} の下流の基本設計がない`]);
    for (const c of ['詳細設計', 'コード', '単体テスト', '結合テスト']) D[c].push([q.spec_no, 'なし', '上流の基本設計がないため、たどれない']);
  }
  testRows(q.spec_no, '総合', '総合テスト', q.fp);
  closeAbsent();
  const first = COLS.find((c) => !absent.has(c));
  for (const c of COLS) {
    for (const p of S.pendOf.all(q.spec_no, c)) {
      // 「同じ仕様か」の問い合わせは工程の抜けではないので、置く列が対象外のときは、対象外でない最初の列に出し、ほかの種類は出さない
      const to = absent.has(c) ? (p.kind === '同じ仕様か' ? first : null) : c;
      if (to) D[to].push([q.spec_no, 'なし', `問い合わせ中(${p.kind}): ${p.question ?? ''}`]);
    }
  }
  return D;
}

// 列の見出しを押したときの、解析したファイルと、上流につながらない記載
function filesAndUnlinked(db, absent) {
  const files = {};
  for (const c of ['要件', ...COLS]) {
    // 読む人がファイルを探せるように、パスの順に並べる
    files[c] = db.prepare('SELECT path, status, reason FROM source_file WHERE layer = ? ORDER BY path').all(c).map((x) => [x.path, x.status, x.reason ?? '']);
  }
  const unlinked = {
    // つながらない記号が多いファイルから見られるように、件数の多い順に並べ、同じ件数はパスの順にする
    コード: db.prepare("SELECT s.file AS file, COUNT(*) AS n FROM code_symbol s WHERE NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.sym_key = s.sym_key AND c.state = '有効') GROUP BY s.file ORDER BY n DESC, s.file").all().map((x) => [x.file, Number(x.n)]),
    // 読む人が番号で探せるように、仕様の番号の順に並べる
    基本設計: db.prepare("SELECT b.spec_no, b.doc, b.line, b.text FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.bd = b.spec_no AND l.state = '有効') ORDER BY b.spec_no").all().map((x) => [x.spec_no, place(x.doc, x.line), x.text]),
    // 同じ理由で、仕様の番号の順に並べる
    詳細設計: db.prepare("SELECT d.spec_no, d.doc, d.line, d.text FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.dd = d.spec_no AND y.state = '有効') ORDER BY d.spec_no").all().map((x) => [x.spec_no, place(x.doc, x.line), x.text]),
  };
  // 工程ごとに分けて見せるため、テストの種類、ファイル、行の順に並べる
  const unlinkedTests = db.prepare("SELECT t.level, t.file, t.line, t.name FROM test_case t WHERE t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') ORDER BY t.level, t.file, t.line").all();
  for (const lv of ['単体', '結合', '総合']) unlinked[`${lv}テスト`] = unlinkedTests.filter((x) => x.level === lv).map((x) => ['なし', `${x.file} ${x.line} 行`, x.name]);
  // 上流の工程が対象外の記載は、つなぐ先がないので、一覧に出さない
  if (absent.has('基本設計')) { unlinked.詳細設計 = []; unlinked.結合テスト = []; }
  if (absent.has('詳細設計')) { unlinked.コード = []; unlinked.単体テスト = []; }
  return { files, unlinked };
}

// 機能の行の欄の印。✕、●、−、対象外、空の順に強い
const groupCell = (rs, i) => {
  const sevs = rs.map((r) => r[4][i]);
  const sev = sevs.find(needCheck) ?? [1, 0, 6].find((s) => sevs.includes(s)) ?? 5;
  return `<td class="m ${needCheck(sev) ? 'ng' : sev === 6 ? 'na' : 'ok'}">${markOf(sev)}</td>`;
};

// 表の見出しと機能の行。client の render と同じ並びと文字にする
export function renderTableHtml(rows) {
  const groups = new Map();
  for (const r of rows) { if (!groups.has(r[1])) groups.set(r[1], []); groups.get(r[1]).push(r); }
  // 要確認の多い機能を先に見せる。同数のときは名前の順にして、毎回同じ並びにする
  const gs = [...groups.entries()].map(([g, rs]) => [g, rs, rs.filter((r) => r[4].some(needCheck)).length]).sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let html = `<tr><th>番号</th><th data-open="files:要件"><span>機能 / 仕様</span></th>${COLS.map((c) => `<th class="m" data-open="files:${c}"><span>${c}</span></th>`).join('')}</tr>`;
  for (const [g, rs, n] of gs) {
    html += `<tr class="g" data-g="${esc(g)}"><td></td><td>${esc(g)} 要確認 ${n} 件</td>${COLS.map((c, i) => groupCell(rs, i)).join('')}</tr>`;
  }
  return html;
}

export function renderLedgerHtml(db, opts = {}) {
  const template = opts.template ?? fs.readFileSync(path.join(HERE, '..', 'assets', 'ledger-template.html'), 'utf8');
  const css = opts.css ?? fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
  const themeJs = opts.themeJs ?? fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');
  const marks = decideMarks(db);
  const S = prepare(db);
  const absent = absentCols(db);
  const detail = {};
  const rows = [];
  for (const q of S.reqs) {
    const sevs = marks.get(q.spec_no) ?? [4, 4, 4, 4, 4, 4];
    rows.push([q.spec_no, q.feature ?? NO_FEATURE, q.text ?? '', place(q.doc, q.line), sevs]);
    detail[q.spec_no] = detailOf(S, q, absent);
  }
  const { files, unlinked } = filesAndUnlinked(db, absent);
  const data = { cols: COLS, rows, files, unlinked, detail };
  const s = summarize(marks);
  // JSON の中の「<」は、script を閉じる文字の並びにならないよう、文字列「\u003c」に置き換える。行の区切りの文字 U+2028 と U+2029 も、文字列「\u2028」「\u2029」に置き換える(置き換えないと script の中で文字列が切れる)
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
  // 雛形の目印を中身に置き換える。中身の中の「$&」などを置き換えの記号として読まないように、値は関数で渡す
  const html = template
    .replace('/*SO*/', () => css)
    .replace('/*SO-THEME*/', () => themeJs)
    .replace('<!--META-->', () => `要確認 ${s.要確認} 件(仕様 ${s.仕様} 件)`)
    .replace('<!--TABLE-->', () => renderTableHtml(rows))
    .replace('<!--DATA-->', () => json);
  return { html, 要確認: s.要確認, 仕様: s.仕様 };
}
// 書いた仕様管理票.html が決まりに合うかを確かめる。外れた箇所の一覧を返す(0 件なら合う)。件数も返す
export function verifyLedgerHtml(html) {
  const errors = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };
  // 仕様の文の中の URL は、参照に数えないので、詳細の JSON を除いて見る
  const shell = html.replace(/<script id="ledger-data"[^>]*>.*?<\/script>/s, '');
  // 外のファイルを読む書き方(src を持つ script、link、img、@import、url()、http の URL)が 1 つもないことを確かめる
  need(!/<script[^>]*\ssrc=|<link\s|<img\s|@import|url\(|https?:\/\//.test(shell), '外のファイルへの参照がある');
  // 埋め込んだ詳細の JSON を取り出して、spec.db の中身と比べるため
  const dm = /<script id="ledger-data" type="application\/json">(.*?)<\/script>/s.exec(html);
  let data = null;
  try { data = dm ? JSON.parse(dm[1]) : null; } catch { data = null; }
  need(data !== null && Array.isArray(data.rows) && data.detail && data.files, '詳細のモーダルの中身(JSON)が HTML の中にない');
  // 書き出した HTML から、表(id が main の table)の中身、先頭の行(見出し)、見出しの文字、上の 1 行の文を取り出し、決まりの形に合うかを見る。タグの中の属性は読み飛ばし、見出しの文字だけを取る
  const table = /<table id="main"[^>]*>(.*?)<\/table>/s.exec(html)?.[1] ?? '';
  // 見出しの行は、表の最初の行にある
  const head = /<tr>(.*?)<\/tr>/s.exec(table)?.[1] ?? '';
  // 列の数と並びを確かめるために、見出しの行から列の名前を取り出す
  const heads = [...head.matchAll(/<th[^>]*>(?:<span>)?([^<]+)/g)].map((m) => m[1]);
  need(JSON.stringify(heads) === JSON.stringify(['番号', '機能 / 仕様', ...COLS]), `表の見出しが 8 列(番号、機能 / 仕様、${COLS.join('、')})でない: ${heads.join('、')}`);
  // 画面の上の件数の表示から、要確認の件数と仕様の件数を取り出す
  const meta = /<p class="so-sub" id="meta">([^<]*)<\/p>/.exec(html)?.[1] ?? '';
  // 件数の前後に余計な文がないことも確かめるため、行の全体の形で見る
  const mm = /^要確認 ([0-9]+) 件\(仕様 ([0-9]+) 件\)$/.exec(meta);
  need(mm !== null, `上の 1 行が「要確認 <件数> 件(仕様 <件数> 件)」の形でない: ${meta}`);
  let needs = 0;
  let total = 0;
  if (data && Array.isArray(data.rows)) {
    total = data.rows.length;
    for (const r of data.rows) {
      const a = r[4];
      need(Array.isArray(a) && a.length === 6 && a.every((x) => Number.isInteger(x) && x >= 0 && x <= 6), `${r[0]} の印が 6 列の 0 から 6 の整数でない`);
      if (!Array.isArray(a)) continue;
      if (a.some(needCheck)) needs++;
      a.forEach((x, i) => { if (x === 5) need(a.slice(0, i).some((y) => needCheck(y) || y === 6), `${r[0]} の ${COLS[i]} が空なのに、左の列に ✕ も対象外もない`); });
    }
    if (mm) need(Number(mm[1]) === needs && Number(mm[2]) === total, `上の 1 行の件数(${mm[1]}、${mm[2]})が、表の要確認 ${needs} 件、仕様 ${total} 件と違う`);
    // 機能の行(class が g の行)から、機能の名前と要確認の件数と、その行の 6 つの欄の印を取り出す
    const groups = [...table.matchAll(/<tr class="g"[^>]*><td><\/td><td>(.*?) 要確認 ([0-9]+) 件<\/td>(.*?)<\/tr>/gs)];
    const byFeature = new Map();
    for (const r of data.rows) { if (!byFeature.has(r[1])) byFeature.set(r[1], []); byFeature.get(r[1]).push(r); }
    need(groups.length === byFeature.size, `機能の行が ${groups.length} 件で、機能の数 ${byFeature.size} と違う`);
    for (let i = 1; i < groups.length; i++) need(Number(groups[i - 1][2]) >= Number(groups[i][2]), '機能の行が、要確認の多い順でない');
    for (const g of groups) {
      // HTML に逃がした 4 つの文字(&、<、>、")を、元の文字に戻して、機能の名前にする
      const name = g[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
      const rs = byFeature.get(name);
      need(rs !== undefined && rs.filter((r) => r[4].some(needCheck)).length === Number(g[2]), `機能「${name}」の要確認の件数が、表と違う`);
      // 機能の行の欄の印(✕、●、−、対象外、空)と、欄の色の種類(ng、ok、na)を取り出す
      const cells = [...g[3].matchAll(/<td class="m (ng|ok|na)">(✕|●|−|対象外|)<\/td>/g)].map((m) => m[2]);
      need(cells.length === 6, `機能「${name}」の欄の印が 6 つでない`);
    }
  }
  need(html.includes('placeholder="探す"'), '検索欄の「探す」がない');
  need(html.includes('so-theme'), '切り替えのボタンの JS がない');
  // 表の外の文だけを取り出すため、style と script と table と dialog と title の中身、残りのタグ、続く空白を取り除く
  const visible = html.replace(/<style>.*?<\/style>/gs, '').replace(/<script[^>]*>.*?<\/script>/gs, '').replace(/<table.*?<\/table>/gs, '').replace(/<dialog.*?<\/dialog>/gs, '').replace(/<title>.*?<\/title>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  need(visible === `仕様管理票 ${meta}`, `表の外の文が、題と上の 1 行だけでない: ${visible.slice(0, 80)}`);
  return { errors, 要確認: needs, 仕様: total };
}

if (isMain(import.meta.url)) process.exit(0);
