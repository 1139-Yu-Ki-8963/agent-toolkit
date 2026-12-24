#!/usr/bin/env node
// 目的: 今の設計の文書(.md、.markdown、.txt)、コード(JavaScript と TypeScript の関数)、テスト(JavaScript と TypeScript のテストケース)を読み直し、spec.db に今の回を追加する。前の回の行を残して run に 1 行を足し、code_symbol、test_case、source_file を今の読み直しの結果にし、今の記載を entry_now に書く。新しい番号を振らず、requirement、basic_design、detailed_design の行を変えない。コードの関数の直前のコメント `// @impl DD-00001`、単体テストの名前の `[DD-00001]`、結合テストの名前の基本設計の番号、総合テストの名前の要件の番号と、文書の中の上流の番号を読み、番号でつないだつながり(origin が「番号」)を作り直す(人が承認したつながりは変えない)。今の回の読んだ件数は run の reading_config(JSON)の欄「読んだ件数」に書く。今の回は 1 つの取引として spec.db と同じフォルダの一時のファイルに作り、成功したときだけ spec.db と置き換える。結び付けは、仕様管理票を作るスキルの番号の振りと同じ決め方(文の指紋が同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は「同じ仕様か」の問い合わせとして pending に書く)で行い、結び付かない記載は、番号のない新しい記載として entry_now に残す。承認を変えない。探す範囲は、設計の文書のフォルダの下の .md、.markdown、.txt のファイルと、コードとテストのフォルダの下の .js、.jsx、.mjs、.cjs、.ts、.tsx のファイルで、どれも全階層とし、node_modules/、.git/、.tools/ と、名前が「.」で始まるファイルとフォルダを除く。設計の文書の要件の記載が 0 件のときは spec.db を変えずに止まり、コードとテストが 0 件のときは 0 件のまま続ける
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--overwrite]
// 読むもの: <仕様管理のフォルダ>/spec.db、設計の文書、コード、テストのフォルダの下のファイル、../references/文書の読み方の設定.schema.json、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.db(今の回を足したもの)。途中の一時のファイル <仕様管理のフォルダ>/.spec.db.<プロセスの番号>.work(終わる前に消す)。環境変数 TMPDIR の下に、前の回の読み方と、今の回の検査の記録と、「同じ仕様か」の問い合わせの中身の形を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"今の回": {"回の番号", "工程ごとの読んだ件数", "読めなかった資料の件数"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は今の回を書いた。1 は spec.db を読めないか、版がスキルの版と違うか、要件の記載が 0 件か、フォルダを読めないか、spec.db に今の回を書けないか、spec.db に書き出しを決めていない表があるか、前の回の読み方か今の回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、その形を確かめる Ajv を読めない。2 は引数の誤り。5 は node:sqlite を使えない。4 は spec.db があり、--overwrite がない(書かずに、上書きするパスを標準出力に出す)
import fs from 'node:fs';
import path from 'node:path';
import { LAYERS, LedgerError, addRun, allSpecs, ensureWorkTables, guard, isMain, openLedger, requireSqlite } from './ledger-db.mjs';
import { parseArgs, parseSources } from './parse-sources.mjs';
import { openSpecDb, resolveReading, writeRunRecord } from './check-inputs.mjs';
import { inquiryOf, matchEntries } from './match-entries.mjs';
import { checkShape } from './shape-guard.mjs';

// ---- 今の文書と結び付けた仕様の見え方(一時の表) ----
// requirement、basic_design、detailed_design と同じ名前の temp の表を作り、今の文書の中身(結び付いた記載)に置き換えて見せる。疎通の記号を決める固定の SQL と HTML の組み立ては、同じ名前の表を読むので、temp の表があるあいだは、今の文書と比べた結果になる。main の表は変えない
const VIEW_DDL = [
  'CREATE TEMP TABLE requirement(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TEMP TABLE basic_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
  'CREATE TEMP TABLE detailed_design(spec_no TEXT PRIMARY KEY, doc_no TEXT, status TEXT NOT NULL, created_run INTEGER NOT NULL, feature INTEGER, doc TEXT, line INTEGER, heading TEXT, text TEXT, fp TEXT)',
];
const VIEW_FILL = [
  `INSERT INTO temp.requirement SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.requirement r LEFT JOIN main.entry_now e ON e.layer = '要件' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
  `INSERT INTO temp.basic_design SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.basic_design r LEFT JOIN main.entry_now e ON e.layer = '基本設計' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
  `INSERT INTO temp.detailed_design SELECT r.spec_no, CASE WHEN e.entry_id IS NOT NULL THEN e.doc_no ELSE r.doc_no END,
     CASE WHEN r.status <> '有効' THEN r.status WHEN e.entry_id IS NOT NULL OR p.up_no IS NOT NULL THEN '有効' ELSE '削除' END,
     r.created_run, r.feature,
     CASE WHEN e.entry_id IS NOT NULL THEN e.doc ELSE r.doc END, CASE WHEN e.entry_id IS NOT NULL THEN e.line ELSE r.line END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.heading ELSE r.heading END, CASE WHEN e.entry_id IS NOT NULL THEN e.text ELSE r.text END,
     CASE WHEN e.entry_id IS NOT NULL THEN e.fp ELSE r.fp END
   FROM main.detailed_design r LEFT JOIN main.entry_now e ON e.layer = '詳細設計' AND e.spec_no = r.spec_no
   LEFT JOIN (SELECT DISTINCT json_extract(j.value, '$.spec_no') AS up_no FROM main.pending q, json_each(q.detail, '$.prev') j WHERE q.kind = '同じ仕様か') p ON p.up_no = r.spec_no`,
];
const VIEW_DROP = ['DROP TABLE IF EXISTS temp.requirement', 'DROP TABLE IF EXISTS temp.basic_design', 'DROP TABLE IF EXISTS temp.detailed_design'];

export function dropCurrentView(db) {
  for (const sql of VIEW_DROP) db.exec(sql);
}
// entry_now の結び付き(spec_no)と pending の問い合わせから、今の文書と比べた仕様の見え方を作る。結び付いた仕様は今の中身で「有効」、問い合わせ中の仕様は前の回の中身のまま「有効」、そのどちらでもない有効だった仕様は「削除」(文書から消えた仕様)にする
export function createCurrentView(db) {
  dropCurrentView(db);
  for (const sql of VIEW_DDL) db.exec(sql);
  for (const sql of VIEW_FILL) db.exec(sql);
}

// ---- 今の記載と仕様の結び付け ----
// 仕様がつながる要件の番号(問い合わせ中の疎通の記号を、その要件の行に付けるため)。なければ null
function reqOfSpec(db, layer, no) {
  if (layer === '要件') return no;
  if (layer === '基本設計') return db.prepare("SELECT req FROM req_basic_link WHERE bd = ? AND state = '有効' LIMIT 1").get(no)?.req ?? null;
  return db.prepare("SELECT l.req AS req FROM basic_detail_link y JOIN req_basic_link l ON l.bd = y.bd AND l.state = '有効' WHERE y.dd = ? AND y.state = '有効' LIMIT 1").get(no)?.req ?? null;
}

// 「同じ仕様か」の問い合わせの中身(pending の欄 detail)を、形のファイルで確かめ、指す仕様と今の記載が spec.db にあることを確かめて、pending_id ごとの Map で返す。書いた直後と、読む直前に呼ぶ。外れたまま進むと、指摘の場所を取り違えるので、止まる
export function readInquiries(db) {
  // 外れの文が言う並びの位置を、いつも同じ行に直せるように、番号の順に並べる
  const rows = db.prepare("SELECT pending_id, detail FROM pending WHERE kind = '同じ仕様か' ORDER BY pending_id").all();
  const bad = (id, what) => new LedgerError(1, `spec.db の問い合わせ ${id} の中身が形に合わない(${what})。前の版のスキルが書いた問い合わせのときも、この形に合わない`, 'もう一度スキルを実行し、step 3-1(今の文書、コード、テストの読み直し)からやり直す');
  if (rows.length === 0) return new Map();
  const list = rows.map((r) => { try { return JSON.parse(r.detail); } catch { throw bad(r.pending_id, 'JSON として読めない'); } });
  // 問い合わせが増えても待ち時間が延びないように、全部の中身を 1 つの一覧にして、1 回で確かめる
  const lines = checkShape('問い合わせの中身', list);
  // 外れの文は「/<一覧の中の位置>」で始まるので、位置を取り出して、spec.db にある番号に直す
  if (lines.length > 0) throw bad(rows[Number(/^\/([0-9]+)/.exec(lines[0])?.[1] ?? 0)].pending_id, lines.join(' '));
  const entry = db.prepare('SELECT 1 AS n FROM entry_now WHERE entry_id = ? AND layer = ?');
  const specs = Object.fromEntries(LAYERS.map((l) => [l, new Set(allSpecs(db, l).map((x) => x.spec_no))]));
  list.forEach((d, i) => {
    for (const p of d.prev) if (!specs[d.layer].has(p.spec_no)) throw bad(rows[i].pending_id, `仕様 ${p.spec_no} が${d.layer}の表にない`);
    for (const c of d.cur) if (!entry.get(c.entry_id, d.layer)) throw bad(rows[i].pending_id, `記載 ${c.entry_id} が今の記載の表にない`);
  });
  return new Map(rows.map((r, i) => [r.pending_id, list[i]]));
}

// 結び付けの決め方(文の指紋、文書の番号と文の重なり、同じ仕様かの問い合わせ)は、仕様管理票を作るスキルの番号の振りと同じ、match-entries.mjs の 1 つの処理が決める。ここでは、結び付いた記載に前の番号を書き、問い合わせる組を pending に書くだけで、新しい番号を振らず、仕様の表を変えない
export function matchCurrent(db) {
  const count = { 引き継いだ件数: 0, 変わったかもしれない組の件数: 0, 今の文書にない仕様の件数: 0, 番号のない新しい記載の件数: 0 };
  const setNo = db.prepare('UPDATE entry_now SET spec_no = ? WHERE entry_id = ?');
  const addPending = db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('同じ仕様か', ?, ?, ?, NULL, ?, ?)");
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM pending WHERE kind = '同じ仕様か'");
    db.exec('UPDATE entry_now SET spec_no = NULL');
    for (const layer of LAYERS) {
      // 同じ文書から毎回同じ結び付けになるように、読み取った順に並べる
      const cur = db.prepare('SELECT entry_id, doc, line, heading, text, fp, doc_no FROM entry_now WHERE layer = ? ORDER BY entry_id').all(layer);
      const prevs = allSpecs(db, layer).filter((x) => x.status === '有効');
      const m = matchEntries(prevs, cur);
      for (const { cur: c, prev: p } of m.carries) { setNo.run(p.spec_no, c.entry_id); count.引き継いだ件数++; }
      for (const q of m.inquiries) {
        const { question } = inquiryOf(layer, q.form, q.prevs, q.curs);
        // 同じ文を 2 か所に持って食い違わないように、文は写さず、元の表の行を番号で指す
        const detail = { layer, form: q.form, prev: q.prevs.map((p) => ({ spec_no: p.spec_no })), cur: q.curs.map((c) => ({ entry_id: c.entry_id })) };
        addPending.run(layer === '要件' ? '基本設計' : layer, reqOfSpec(db, layer, q.prevs[0].spec_no), q.prevs[0].spec_no, question, JSON.stringify(detail));
        count.変わったかもしれない組の件数++;
      }
      count.今の文書にない仕様の件数 += m.gone.length;
      count.番号のない新しい記載の件数 += m.fresh.length;
    }
    readInquiries(db);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// ---- 番号でつなぐ ----
const PAIR_NAMES = ['要件と基本設計', '基本設計と詳細設計', '詳細設計とコード', '詳細設計と単体テスト', '基本設計と結合テスト', '要件と総合テスト'];
const TEST_UP = { 単体: '詳細設計', 結合: '基本設計', 総合: '要件' };
// 文書が独自に付けた番号(例: FEAT-12)もつながりに数えるために、スキルの番号(例: DD-00001)だけに絞らず、英字 1 から 4 字、ハイフン、数字 1 から 6 字の形を広く拾い、仕様の番号か文書の番号にあるものだけを使う
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;
function indexLayer(db, layer) {
  const rows = allSpecs(db, layer).filter((s) => s.status === '有効');
  const byNo = new Map(rows.map((s) => [s.spec_no, s]));
  const byDoc = new Map();
  for (const s of rows) if (s.doc_no) { if (!byDoc.has(s.doc_no)) byDoc.set(s.doc_no, []); byDoc.get(s.doc_no).push(s); }
  return { rows, resolve: (token) => byNo.get(token) ?? (byDoc.get(token)?.length === 1 ? byDoc.get(token)[0] : null) };
}
// 今の文書の仕様(createCurrentView の後は今の中身)と、今のコード、テストに書かれた番号から、origin が「番号」のつながりを作り直す。人が承認したつながり(origin が「承認」)は残し、同じ組を番号で重ねてつながない
export function linkByNumber(db, form) {
  // 前後が英数字の文字列を番号と取り違えないように、否定の先読みと後読みで番号の語だけを拾う
  const tokenRe = new RegExp(`(?<![A-Za-z0-9-])(?:REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,}|${form})(?![0-9])`, 'g');
  const count = Object.fromEntries(PAIR_NAMES.map((n) => [n, 0]));
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM req_basic_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM basic_detail_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM detail_code_link WHERE origin = '番号' AND state = '有効'");
    db.exec("DELETE FROM test_link WHERE origin = '番号' AND state = '有効'");
    db.exec('UPDATE code_symbol SET ref_no = NULL');
    db.exec('UPDATE test_case SET ref_no = NULL');
    const req = indexLayer(db, '要件');
    const bd = indexLayer(db, '基本設計');
    const dd = indexLayer(db, '詳細設計');
    const docLinks = (down, up, insertSql, existingSql, label) => {
      const ins = db.prepare(insertSql);
      const seen = new Set(db.prepare(existingSql).all().map((r) => `${r.a}\u0000${r.b}`));
      for (const d of down.rows) {
        const own = d.doc_no;
        let first = true;
        // 1 つの文が 2 つ以上の仕様を参照することがあるので、文の中の番号の語を全部拾う
        for (const m of String(d.text ?? '').matchAll(tokenRe)) {
          // 文の先頭(区切りの記号 1 文字の後ろまで)にある自分の番号は、ほかの仕様への参照でないので飛ばす
          if (first && own && m[0] === own && m.index <= 1) { first = false; continue; }
          first = false;
          const u = up.resolve(m[0]);
          if (!u || seen.has(`${u.spec_no}\u0000${d.spec_no}`)) continue;
          seen.add(`${u.spec_no}\u0000${d.spec_no}`);
          ins.run(u.spec_no, d.spec_no, u.fp, d.fp);
          count[label]++;
        }
      }
    };
    docLinks(bd, req, "INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)", 'SELECT req AS a, bd AS b FROM req_basic_link', '要件と基本設計');
    docLinks(dd, bd, "INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)", 'SELECT bd AS a, dd AS b FROM basic_detail_link', '基本設計と詳細設計');
    const seenCode = new Set(db.prepare('SELECT dd, sym_key FROM detail_code_link').all().map((r) => `${r.dd}\u0000${r.sym_key}`));
    const insCode = db.prepare("INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)");
    const setSym = db.prepare('UPDATE code_symbol SET ref_no = ? WHERE sym_key = ?');
    for (const s of db.prepare('SELECT sym_key, fp, ref_raw FROM code_symbol WHERE ref_raw IS NOT NULL').all()) {
      const done = new Set();
      // 1 つのコメントが 2 つ以上の番号を持つことがあるので、番号の語を全部拾う
      for (const token of s.ref_raw.match(REF_TOKEN) ?? []) {
        const u = dd.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setSym.run(u.spec_no, s.sym_key);
        done.add(u.spec_no);
        if (seenCode.has(`${u.spec_no}\u0000${s.sym_key}`)) continue;
        insCode.run(u.spec_no, s.sym_key, u.fp, s.fp);
        count.詳細設計とコード++;
      }
    }
    const layers = { 詳細設計: dd, 基本設計: bd, 要件: req };
    const levelLabel = { 単体: '詳細設計と単体テスト', 結合: '基本設計と結合テスト', 総合: '要件と総合テスト' };
    const seenTest = new Set(db.prepare('SELECT spec_no, test_key FROM test_link').all().map((r) => `${r.spec_no}\u0000${r.test_key}`));
    const setTest = db.prepare('UPDATE test_case SET ref_no = ? WHERE test_key = ?');
    const insTest = db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, '番号', NULL)");
    for (const t of db.prepare('SELECT test_key, level, fp, ref_raw FROM test_case WHERE ref_raw IS NOT NULL').all()) {
      const idx = layers[TEST_UP[t.level]];
      const done = new Set();
      // 1 つのテストの名前が 2 つ以上の番号を持つことがあるので、番号の語を全部拾う
      for (const token of t.ref_raw.match(REF_TOKEN) ?? []) {
        const u = idx.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setTest.run(u.spec_no, t.test_key);
        else if (!seenTest.has(`${u.spec_no}\u0000${t.test_key}`)) insTest.run(u.spec_no, t.level, t.test_key, u.fp, t.fp);
        done.add(u.spec_no);
        count[levelLabel[t.level]]++;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

// ---- 今の回を書く ----
export function readCurrent(db, { docsDir, codeDir, testsDir, reading }) {
  ensureWorkTables(db);
  dropCurrentView(db);
  const runId = addRun(db, JSON.stringify(reading));
  const parsed = parseSources(db, { docsDir: path.resolve(docsDir), codeDir: path.resolve(codeDir), testsDir: path.resolve(testsDir), reading });
  const matched = matchCurrent(db);
  createCurrentView(db);
  const links = linkByNumber(db, reading.文書の番号の形);
  dropCurrentView(db);
  const byLayer = Object.fromEntries(db.prepare('SELECT layer, COUNT(*) AS n FROM entry_now GROUP BY layer').all().map((x) => [x.layer, Number(x.n)]));
  const byLevel = Object.fromEntries(db.prepare('SELECT level, COUNT(*) AS n FROM test_case GROUP BY level').all().map((x) => [x.level, Number(x.n)]));
  const read = {
    要件: byLayer.要件 ?? 0,
    基本設計: byLayer.基本設計 ?? 0,
    詳細設計: byLayer.詳細設計 ?? 0,
    コード: Number(db.prepare('SELECT COUNT(*) AS n FROM code_symbol').get().n),
    単体テスト: byLevel.単体 ?? 0,
    結合テスト: byLevel.結合 ?? 0,
    総合テスト: byLevel.総合 ?? 0,
    読めなかった資料: parsed.unreadable,
  };
  writeRunRecord(db, runId, { 読んだ件数: read });
  return { 回の番号: runId, 工程ごとの読んだ件数: read, 読めなかった資料の件数: parsed.unreadable, 要件の記載の件数: parsed.requirements, 結び付け: matched, つないだ件数: links };
}

function main() {
  requireSqlite();
  const argv = process.argv.slice(2);
  const overwrite = argv.includes('--overwrite');
  const a = parseArgs(argv.filter((x) => x !== '--overwrite'), ['--docs', '--code', '--tests']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 今の文書、コード、テストを読み直すスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/read-current-entries.mjs" "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--overwrite] の形で、もう一度実行する');
    process.exit(2);
  }
  const specDir = a.pos[0];
  const specDb = path.join(specDir, 'spec.db');
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!readable(dir)) throw new LedgerError(1, `今の文書、コード、テストを読めない(${dir})`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  // 今の回を追加すると spec.db の中身が必ず変わるので、使う人の確認(--overwrite)がないときは、書かずに上書きするパスを出す
  if (!overwrite && fs.existsSync(specDb)) {
    console.log(specDb);
    process.exitCode = 4;
    return;
  }
  const first = openSpecDb(specDb);
  let reading;
  try { reading = resolveReading(first).reading; } finally { first.close(); }
  const work = path.join(specDir, `.spec.db.${process.pid}.work`);
  const cleanup = () => { for (const f of [work, `${work}-journal`]) fs.rmSync(f, { force: true }); };
  const cannotWrite = (e) => new LedgerError(1, `spec.db に今の回を書けない(${specDb}。${String(e.message).split('\n')[0]})`, 'フォルダと spec.db の権限と空き容量を確かめてから、もう一度実行する');
  let result;
  try {
    try { fs.copyFileSync(specDb, work); } catch (e) { throw cannotWrite(e); }
    const db = openLedger(work);
    try {
      result = readCurrent(db, { docsDir: a.named['--docs'], codeDir: a.named['--code'], testsDir: a.named['--tests'], reading });
    } finally { db.close(); }
    if (result.要件の記載の件数 === 0) throw new LedgerError(1, `今の文書に要件の記載がない(${a.named['--docs']})`, '文書のフォルダのパスを確かめてから、もう一度実行する(要件の文書は、前の回の spec.db に残る読み方が決める要件のフォルダに置く)');
    try { fs.renameSync(work, specDb); } catch (e) { throw cannotWrite(e); }
  } finally { cleanup(); }
  console.log(JSON.stringify({ 今の回: { 回の番号: result.回の番号, 工程ごとの読んだ件数: result.工程ごとの読んだ件数, 読めなかった資料の件数: result.読めなかった資料の件数 } }));
}
if (isMain(import.meta.url)) guard(main);
