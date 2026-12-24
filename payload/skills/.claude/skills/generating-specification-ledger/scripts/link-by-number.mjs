#!/usr/bin/env node
// 目的: 番号を書いた記載どうしを、番号でつなぐ。基本設計と詳細設計の文が上流の記載の番号(仕様の番号か文書の番号)を文中に書いた形、コードの関数の直前のコメント `// @impl DD-00001`、単体テストの名前の `[DD-00001]`、結合テストの名前の `[BD-0001]`、総合テストの名前の `[REQ-0001]` を読む。番号が仕様の番号に当たるときは仕様の番号を先に、当たらないときは文書の番号が 1 件に決まるときだけつなぎ、当たらない番号は、つなぎにせず、番号のない記載として残す。つないだ時点の両端の指紋を、つながりの表に持つ。番号でつないだつながり(origin が「番号」)は、実行のたびに作り直し、人が承認したつながり(origin が「承認」)は変えない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の requirement、basic_design、detailed_design、code_symbol、test_case、run、req_basic_link、basic_detail_link
// 書くもの: <一時フォルダのパス>/spec.db の req_basic_link、basic_detail_link、detail_code_link、test_link、code_symbol.ref_no、test_case.ref_no。標準出力に JSON({"要件と基本設計", "基本設計と詳細設計", "詳細設計とコード", "詳細設計と単体テスト", "基本設計と結合テスト", "要件と総合テスト"}。つないだ件数)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はつないだ(0 件でも 0)。1 は作業中の spec.db を開けない。2 は引数の誤り。5 は node:sqlite を使えない
import { DEFAULT_READING, allSpecs, guard, isMain, openWork } from './ledger-db.mjs';

const PAIR_NAMES = ['要件と基本設計', '基本設計と詳細設計', '詳細設計とコード', '詳細設計と単体テスト', '基本設計と結合テスト', '要件と総合テスト'];
const TEST_UP = { 単体: '詳細設計', 結合: '基本設計', 総合: '要件' };
// コードのコメントとテストの名前から、つなぐ先の番号だけを取り出すため、番号の形(英字 1 字から 4 字、「-」、数字 1 桁から 6 桁。例: DD-00001)を拾う正規表現
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;

// 工程ごとの有効な仕様を、仕様の番号と文書の番号で引ける形にする
function indexLayer(db, layer) {
  const rows = allSpecs(db, layer).filter((s) => s.status === '有効');
  const byNo = new Map(rows.map((s) => [s.spec_no, s]));
  const byDoc = new Map();
  for (const s of rows) if (s.doc_no) { if (!byDoc.has(s.doc_no)) byDoc.set(s.doc_no, []); byDoc.get(s.doc_no).push(s); }
  return { rows, resolve: (token) => byNo.get(token) ?? (byDoc.get(token)?.length === 1 ? byDoc.get(token)[0] : null) };
}

export function linkByNumber(db) {
  // 今の回の読み方を使うため、いちばん新しい回の行を先頭にする
  const runRow = db.prepare('SELECT reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
  const form = (runRow ? JSON.parse(runRow.reading_config).文書の番号の形 : null) ?? DEFAULT_READING.文書の番号の形;
  // 仕様の番号(REQ-、BD-、DD-)か、文書に書かれた番号の形で、番号の前後が英数字と「-」でつながっていないものだけを拾う正規表現(別の語の一部を番号にしない)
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
    // 文書どうし: 下流の文が書いた番号を、上流の工程の仕様に当てる。自分の文書の番号(文頭)は、上流の番号に数えない
    const docLinks = (down, up, insertSql, existingSql, label) => {
      const ins = db.prepare(insertSql);
      // 人が承認したつながりが既にある組は、番号でつながない
      const seen = new Set(db.prepare(existingSql).all().map((r) => `${r.a}\u0000${r.b}`));
      for (const d of down.rows) {
        const own = d.doc_no;
        let first = true;
        // 1 つの文が 2 つ以上の上流を書くことがあり、文頭の自分の番号を位置で見分けるので、番号を出てくる順に、位置と一緒にすべて拾う
        for (const m of String(d.text ?? '').matchAll(tokenRe)) {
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
    // コード: 関数の直前のコメントの番号を、詳細設計の仕様に当てる
    const insCode = db.prepare("INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES(?, ?, ?, ?, '番号', NULL)");
    const setSym = db.prepare('UPDATE code_symbol SET ref_no = ? WHERE sym_key = ?');
    for (const s of db.prepare('SELECT sym_key, fp, ref_raw FROM code_symbol WHERE ref_raw IS NOT NULL').all()) {
      const done = new Set();
      // 1 つのコメントが 2 つ以上の番号を書くことがあるので、番号の形の語をすべて拾う
      for (const token of s.ref_raw.match(REF_TOKEN) ?? []) {
        const u = dd.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setSym.run(u.spec_no, s.sym_key);
        done.add(u.spec_no);
        insCode.run(u.spec_no, s.sym_key, u.fp, s.fp);
        count.詳細設計とコード++;
      }
    }
    // テスト: 単体は詳細設計、結合は基本設計、総合は要件の番号。1 つのテストが複数の番号を書いたときは、最初の番号を test_case.ref_no に、残りを test_link に持つ
    const layers = { 詳細設計: dd, 基本設計: bd, 要件: req };
    const levelLabel = { 単体: '詳細設計と単体テスト', 結合: '基本設計と結合テスト', 総合: '要件と総合テスト' };
    const setTest = db.prepare('UPDATE test_case SET ref_no = ? WHERE test_key = ?');
    const insTest = db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, '番号', NULL)");
    for (const t of db.prepare('SELECT test_key, level, fp, ref_raw FROM test_case WHERE ref_raw IS NOT NULL').all()) {
      const idx = layers[TEST_UP[t.level]];
      const done = new Set();
      // 1 つのテストが 2 つ以上の番号を書くことがあるので、番号の形の語をすべて拾う
      for (const token of t.ref_raw.match(REF_TOKEN) ?? []) {
        const u = idx.resolve(token);
        if (!u || done.has(u.spec_no)) continue;
        if (done.size === 0) setTest.run(u.spec_no, t.test_key);
        else insTest.run(u.spec_no, t.level, t.test_key, u.fp, t.fp);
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

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 番号でつなぐスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/link-by-number.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = linkByNumber(db);
  db.close();
  console.log(JSON.stringify(c));
}
if (isMain(import.meta.url)) guard(main);
