#!/usr/bin/env node
// 目的: 作業中の spec.db の entry_now(今回解析した記載)に、仕様の番号を振る。文の指紋が前の回と同じ記載(1 件と 1 件)は同じ番号のままにし、文書の番号(doc_no)が同じで文の重なりが 0.5 以上の記載は前の番号を引き継ぐ。新しい記載には次の番号を振り、番号は振り直さず、消えた仕様は状態「削除」にして残す。同じ仕様かが決まらない 8 つの形(同じ見出しの 1 件と 1 件、1 件が 2 件に分かれた形、2 件が 1 件にまとまった形、別の見出しか文書へ移った形、文書の番号を振り直した形、同じ文の記載が 2 件以上ある形、同じ文書の番号を持つ記載が 2 件以上ある形、同じ見出しで 2 件以上が入れ替わった形)は、pending の表に書き、答えを受けるまで番号を振らない。形「別の見出しか文書へ移った形」は、残った今回の記載の件数と残った前の回の仕様の件数の積が 400 万を超えるときは、探さずに、残った今回の記載に新しい番号を振り、残った前の回の仕様を状態「削除」にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の entry_now と requirement、basic_design、detailed_design
// 書くもの: <一時フォルダのパス>/spec.db の requirement、basic_design、detailed_design、entry_version、feature、pending、entry_now.spec_no。標準出力に JSON({"振った件数", "引き継いだ件数", "削除にした件数", "同じ仕様かの問い合わせの件数"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は番号を振った。1 は作業中の spec.db を開けないか、今の回がない。2 は引数の誤り。5 は node:sqlite を使えない
import { LAYERS, LedgerError, addEntryVersion, allSpecs, currentRunId, featureId, guard, insertSpec, isMain, nextSpecNo, openWork, setSpecStatus, updateSpec } from './ledger-db.mjs';
import { inquiryOf, matchEntries } from './match-entries.mjs';

// 前の回の仕様の番号から、その仕様がつながる要件の番号を探す(問い合わせ中の印を、その要件の行に付けるため)。列 state が「有効」のつながりだけをたどる。なければ null
export function reqOfSpec(db, layer, no) {
  if (!no) return null;
  if (layer === '要件') return no;
  if (layer === '基本設計') return db.prepare("SELECT req FROM req_basic_link WHERE bd = ? AND state = '有効' LIMIT 1").get(no)?.req ?? null;
  return db.prepare("SELECT l.req AS req FROM basic_detail_link y JOIN req_basic_link l ON l.bd = y.bd AND l.state = '有効' WHERE y.dd = ? AND y.state = '有効' LIMIT 1").get(no)?.req ?? null;
}

// 記載 1 件に、番号を振る。no があるときは、その仕様の中身を今回の記載に更新し、ないときは次の番号を振る
export function numberEntry(db, runId, layer, e, no) {
  const row = { doc_no: e.doc_no, feature: layer === '要件' ? featureId(db, e.feature_name) : null, doc: e.doc, line: e.line, heading: e.heading, text: e.text, fp: e.fp };
  let n = no;
  if (n) updateSpec(db, layer, n, row);
  else { n = nextSpecNo(db, layer); insertSpec(db, layer, n, row, runId); }
  addEntryVersion(db, runId, n, row);
  db.prepare('UPDATE entry_now SET spec_no = ? WHERE entry_id = ?').run(n, e.entry_id);
  return n;
}

// 同じ仕様かの問い合わせを pending に書く。文と中身は、match-entries.mjs の inquiryOf(仕様管理票を検査するスキルと同じ部品)が作る
function addInquiry(db, layer, form, prevs, curs) {
  const { question, detail } = inquiryOf(layer, form, prevs, curs);
  db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, NULL, ?, ?)').run('同じ仕様か', layer === '要件' ? '基本設計' : layer, reqOfSpec(db, layer, prevs[0].spec_no), prevs[0].spec_no, question, JSON.stringify(detail));
}

export function assignNumbers(db) {
  const runId = currentRunId(db);
  if (runId === null) throw new LedgerError(1, '作業中の spec.db に今の回がない', '文書、コード、テストの解析の step を行ってから、もう一度実行する');
  const count = { 振った件数: 0, 引き継いだ件数: 0, 削除にした件数: 0, 同じ仕様かの問い合わせの件数: 0 };
  db.exec('DELETE FROM pending');
  db.exec('BEGIN');
  try {
    for (const layer of LAYERS) {
      // 文書に出てくる順に番号を振るため、解析した順(entry_id)に並べる
      const cur = db.prepare('SELECT entry_id, doc, line, heading, feature_name, text, fp, doc_no FROM entry_now WHERE layer = ? AND spec_no IS NULL ORDER BY entry_id').all(layer);
      const prevs = allSpecs(db, layer).filter((s) => s.status === '有効');
      // 結び付けの決め方(文の指紋、文書の番号と文の重なり、同じ仕様かの問い合わせ)は、match-entries.mjs の 1 つの処理が決める
      const m = matchEntries(prevs, cur);
      for (const { cur: c, prev: p } of m.carries) { numberEntry(db, runId, layer, c, p.spec_no); count.引き継いだ件数++; }
      for (const q of m.inquiries) { addInquiry(db, layer, q.form, q.prevs, q.curs); count.同じ仕様かの問い合わせの件数++; }
      // 残った今回の記載には新しい番号を、残った前の回の仕様は、状態「削除」にする(その仕様を端に持つつながりの state も、setSpecStatus が同じ処理の中で「端の仕様を削除」にする)
      for (const c of m.fresh) { numberEntry(db, runId, layer, c, null); count.振った件数++; }
      for (const p of m.gone) { setSpecStatus(db, layer, p.spec_no, '削除'); count.削除にした件数++; }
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
    console.error('理由: 番号を振るスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/assign-spec-numbers.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = assignNumbers(db);
  db.close();
  console.log(JSON.stringify(c));
}
if (isMain(import.meta.url)) guard(main);
