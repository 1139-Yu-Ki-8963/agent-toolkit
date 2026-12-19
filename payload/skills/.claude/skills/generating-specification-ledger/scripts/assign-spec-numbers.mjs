#!/usr/bin/env node
// 目的: 作業中の spec.db の entry_now(今回解析した記載)に、仕様の番号を振る。文の指紋が前の回と同じ記載(1 件と 1 件)は同じ番号のままにし、文書の番号(doc_no)が同じで文の重なりが 0.5 以上の記載は前の番号を引き継ぐ。新しい記載には次の番号を振り、番号は振り直さず、消えた仕様は状態「削除」にして残す。同じ仕様かが決まらない 8 つの形(同じ見出しの 1 件と 1 件、1 件が 2 件に分かれた形、2 件が 1 件にまとまった形、別の見出しか文書へ移った形、文書の番号を振り直した形、同じ文の記載が 2 件以上ある形、同じ文書の番号を持つ記載が 2 件以上ある形、同じ見出しで 2 件以上が入れ替わった形)は、pending の表に書き、答えを受けるまで番号を振らない。形「別の見出しか文書へ移った形」は、残った今回の記載の件数と残った前の回の仕様の件数の積が 400 万を超えるときは、探さずに、残った今回の記載に新しい番号を振り、残った前の回の仕様を状態「削除」にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の entry_now と requirement、basic_design、detailed_design
// 書くもの: <一時フォルダのパス>/spec.db の requirement、basic_design、detailed_design、entry_version、feature、pending、entry_now.spec_no。標準出力に JSON({"振った件数", "引き継いだ件数", "削除にした件数", "同じ仕様かの問い合わせの件数"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は番号を振った。1 は作業中の spec.db を開けないか、今の回がない。2 は引数の誤り
import { LAYERS, LedgerError, addEntryVersion, allSpecs, currentRunId, featureId, guard, insertSpec, isMain, nextSpecNo, openWork, overlapRatio, setSpecStatus, updateSpec } from './ledger-db.mjs';

const OVERLAP = 0.5;
const cut = (s) => (String(s).length > 60 ? `${String(s).slice(0, 60)}…` : String(s));
const group = (rows, keyOf) => {
  const m = new Map();
  for (const r of rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};

// 前の回の仕様の番号から、その仕様がつながる要件の番号を探す(問い合わせ中の印を、その要件の行に付けるため)。なければ null
export function reqOfSpec(db, layer, no) {
  if (!no) return null;
  if (layer === '要件') return no;
  if (layer === '基本設計') return db.prepare('SELECT req FROM req_basic_link WHERE bd = ? LIMIT 1').get(no)?.req ?? null;
  return db.prepare('SELECT l.req AS req FROM basic_detail_link y JOIN req_basic_link l ON l.bd = y.bd WHERE y.dd = ? LIMIT 1').get(no)?.req ?? null;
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

const place = (x) => `${x.doc} ${x.line} 行`;
function addInquiry(db, layer, form, prevs, curs) {
  const list = (xs, withNo) => xs.map((x) => `${withNo ? `${x.spec_no} ` : ''}「${cut(x.text)}」(${place(x)})`).join('と、');
  const question = `前の回の ${list(prevs, true)} と、今回の ${list(curs, false)} は、同じ仕様ですか(${form})。`;
  const detail = { layer, form, prev: prevs.map((p) => ({ spec_no: p.spec_no, doc: p.doc, line: p.line, text: p.text, fp: p.fp })), cur: curs.map((c) => ({ entry_id: c.entry_id, doc: c.doc, line: c.line, text: c.text, fp: c.fp })) };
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
      const cur = db.prepare('SELECT entry_id, doc, line, heading, feature_name, text, fp, doc_no FROM entry_now WHERE layer = ? AND spec_no IS NULL ORDER BY entry_id').all(layer);
      const prevs = allSpecs(db, layer).filter((s) => s.status === '有効');
      const usedCur = new Set();
      const usedPrev = new Set();
      const carry = (c, p) => { numberEntry(db, runId, layer, c, p.spec_no); usedCur.add(c.entry_id); usedPrev.add(p.spec_no); count.引き継いだ件数++; };
      const inquire = (form, ps, cs) => { addInquiry(db, layer, form, ps, cs); cs.forEach((c) => usedCur.add(c.entry_id)); ps.forEach((p) => usedPrev.add(p.spec_no)); count.同じ仕様かの問い合わせの件数++; };
      // 1. 文の指紋が同じ記載。前の回と今回が 1 件ずつなら同じ番号のまま、どちらかが 2 件以上なら問い合わせる
      const prevByFp = group(prevs, (p) => p.fp);
      for (const [fp, cs] of group(cur, (c) => c.fp)) {
        const ps = prevByFp.get(fp) ?? [];
        if (ps.length === 0) continue;
        if (cs.length === 1 && ps.length === 1) carry(cs[0], ps[0]);
        else inquire('同じ文の記載が 2 件以上ある形', ps, cs);
      }
      // 2. 文書の番号が同じ記載。文の重なりが 0.5 以上なら引き継ぎ、未満なら、文書の番号を振り直した形として問い合わせる
      const prevByNo = group(prevs.filter((p) => !usedPrev.has(p.spec_no) && p.doc_no), (p) => p.doc_no);
      const curByNo = group(cur.filter((c) => !usedCur.has(c.entry_id) && c.doc_no), (c) => c.doc_no);
      for (const [no, cs] of curByNo) {
        const ps = prevByNo.get(no) ?? [];
        if (ps.length === 0) continue;
        if (cs.length === 1 && ps.length === 1) {
          if (overlapRatio(ps[0].text, cs[0].text) >= OVERLAP) carry(cs[0], ps[0]);
          else inquire('文書の番号を振り直した形', ps, cs);
        } else inquire('同じ文書の番号を持つ記載が 2 件以上ある形', ps, cs);
      }
      // 3. 同じ文書の同じ見出しの中の、残った記載
      const restCur = cur.filter((c) => !usedCur.has(c.entry_id));
      const restPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
      const prevByHead = group(restPrev, (p) => `${p.doc}\u0000${p.heading}`);
      for (const [k, cs] of group(restCur, (c) => `${c.doc}\u0000${c.heading}`)) {
        const ps = prevByHead.get(k) ?? [];
        if (ps.length === 0) continue;
        const form = ps.length === 1 && cs.length === 1 ? '同じ見出しの 1 件と 1 件の組' : ps.length === 1 ? '1 件が 2 件以上に分かれた形' : cs.length === 1 ? '2 件以上が 1 件にまとまった形' : '同じ見出しで 2 件以上が入れ替わった形';
        inquire(form, ps, cs);
      }
      // 4. 別の見出しか別の文書へ移った形。文の重なりが 0.5 以上の組を、重なりの大きい順に 1 件ずつ組にする(組み合わせが多すぎるときは、探さない)
      const leftCur = cur.filter((c) => !usedCur.has(c.entry_id));
      const leftPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
      if (leftCur.length > 0 && leftPrev.length > 0 && leftCur.length * leftPrev.length <= 4_000_000) {
        const pairs = [];
        for (const c of leftCur) for (const p of leftPrev) { const r = overlapRatio(p.text, c.text); if (r >= OVERLAP) pairs.push([r, c, p]); }
        pairs.sort((a, b) => b[0] - a[0] || a[1].entry_id - b[1].entry_id);
        for (const [, c, p] of pairs) if (!usedCur.has(c.entry_id) && !usedPrev.has(p.spec_no)) inquire('別の見出しか別の文書へ移った形', [p], [c]);
      }
      // 5. 残った今回の記載には新しい番号を、残った前の回の仕様は、状態「削除」にする
      for (const c of cur) if (!usedCur.has(c.entry_id)) { numberEntry(db, runId, layer, c, null); count.振った件数++; }
      for (const p of prevs) if (!usedPrev.has(p.spec_no)) { setSpecStatus(db, layer, p.spec_no, '削除'); count.削除にした件数++; }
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
