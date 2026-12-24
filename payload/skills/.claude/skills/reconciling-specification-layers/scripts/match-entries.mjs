#!/usr/bin/env node
// 目的: 今の回の記載と、前の回の仕様を結び付ける決め方を、1 つの処理にした部品。仕様管理票を作るスキルの番号の振りと、仕様管理票を検査するスキルの結び付けが、同じ処理を呼び、2 本の決め方が食い違わないようにする。決め方は、文の指紋が同じなら同じ番号、文書の番号が同じで文の重なりが 0.5 以上なら引き継ぎ、決まらない形は「同じ仕様か」の問い合わせ、残りは新しい記載と消えた仕様とする
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: なし(引数の配列だけを読む)
// 書くもの: なし(結び付けの結果を返す)
// 終了コード: 0 は正常
import { isMain, overlapRatio } from './ledger-db.mjs';

// 文書の番号が同じ記載を、同じ仕様として引き継ぐ文の重なりの下限
export const OVERLAP = 0.5;
// 別の見出しか別の文書へ移った形を探す、今回の記載の件数と前の回の仕様の件数の積の上限。超えるときは探さない
export const MOVE_LIMIT = 4_000_000;
export const FORM = {
  同じ文: '同じ文の記載が 2 件以上ある形',
  番号の振り直し: '文書の番号を振り直した形',
  同じ文書の番号: '同じ文書の番号を持つ記載が 2 件以上ある形',
  同じ見出し: '同じ見出しの 1 件と 1 件の組',
  分かれた: '1 件が 2 件以上に分かれた形',
  まとまった: '2 件以上が 1 件にまとまった形',
  入れ替わった: '同じ見出しで 2 件以上が入れ替わった形',
  移った: '別の見出しか別の文書へ移った形',
};
const group = (rows, keyOf) => {
  const m = new Map();
  for (const r of rows) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};
// 質問の文に出す、記載の文の 60 字。60 字を超える文で、比べる相手の文(others)と違いが始まる所が後ろにあるときは、違いの少し前から出し、前を省いた文の頭に「...」を付ける
const WIDTH = 60;
const BEFORE = 10;
export function excerpt(text, others = []) {
  const s = Array.from(String(text));
  if (s.length <= WIDTH) return s.join('');
  // 相手が 2 件以上のときは、同じ文が先頭から最も長く続く相手との違いの位置を使う。全く同じ文の相手は比べない
  let at = 0;
  for (const other of others) {
    if (String(other) === String(text)) continue;
    const t = Array.from(String(other));
    let i = 0;
    while (i < s.length && s[i] === t[i]) i++;
    at = Math.max(at, i);
  }
  const start = at > WIDTH - BEFORE ? at - BEFORE : 0;
  return `${start ? '...' : ''}${s.slice(start, start + WIDTH).join('')}${start + WIDTH < s.length ? '…' : ''}`;
}
const place = (x) => `${x.doc} ${x.line} 行`;

// 同じ仕様かの問い合わせの文と、pending の欄 detail に入れる中身
export function inquiryOf(layer, form, prevs, curs) {
  const list = (xs, others, withNo) => xs.map((x) => `${withNo ? `${x.spec_no} ` : ''}「${excerpt(x.text, others.map((o) => o.text))}」(${place(x)})`).join('と、');
  const question = `前の回の ${list(prevs, curs, true)} と、今回の ${list(curs, prevs, false)} は、同じ仕様ですか(${form})。`;
  const detail = { layer, form, prev: prevs.map((p) => ({ spec_no: p.spec_no, doc: p.doc, line: p.line, text: p.text, fp: p.fp })), cur: curs.map((c) => ({ entry_id: c.entry_id, doc: c.doc, line: c.line, text: c.text, fp: c.fp })) };
  return { question, detail };
}

// 1 つの工程の、今回の記載(curs)と前の回の有効な仕様(prevs)を結び付ける。curs の要素は entry_id、doc、line、heading、text、fp、doc_no を持ち、prevs の要素は spec_no、doc、line、heading、text、fp、doc_no を持つ。
// 戻り値: carries(同じ番号を引き継ぐ { cur, prev } の配列)、inquiries(同じ仕様かを人に聞く { form, prevs, curs } の配列)、fresh(新しい番号を振る今回の記載)、gone(今回の記載にない前の回の仕様)
export function matchEntries(prevs, curs) {
  const carries = [];
  const inquiries = [];
  const usedCur = new Set();
  const usedPrev = new Set();
  const carry = (c, p) => { carries.push({ cur: c, prev: p }); usedCur.add(c.entry_id); usedPrev.add(p.spec_no); };
  const inquire = (form, ps, cs) => { inquiries.push({ form, prevs: ps, curs: cs }); cs.forEach((c) => usedCur.add(c.entry_id)); ps.forEach((p) => usedPrev.add(p.spec_no)); };
  // 1. 文の指紋が同じ記載。前の回と今回が 1 件ずつなら同じ番号のまま、どちらかが 2 件以上なら問い合わせる
  const prevByFp = group(prevs, (p) => p.fp);
  for (const [fp, cs] of group(curs, (c) => c.fp)) {
    const ps = prevByFp.get(fp) ?? [];
    if (ps.length === 0) continue;
    if (cs.length === 1 && ps.length === 1) carry(cs[0], ps[0]);
    else inquire(FORM.同じ文, ps, cs);
  }
  // 2. 文書の番号が同じ記載。文の重なりが 0.5 以上なら引き継ぎ、未満なら、文書の番号を振り直した形として問い合わせる
  const prevByNo = group(prevs.filter((p) => !usedPrev.has(p.spec_no) && p.doc_no), (p) => p.doc_no);
  const curByNo = group(curs.filter((c) => !usedCur.has(c.entry_id) && c.doc_no), (c) => c.doc_no);
  for (const [no, cs] of curByNo) {
    const ps = prevByNo.get(no) ?? [];
    if (ps.length === 0) continue;
    if (cs.length === 1 && ps.length === 1) {
      if (overlapRatio(ps[0].text, cs[0].text) >= OVERLAP) carry(cs[0], ps[0]);
      else inquire(FORM.番号の振り直し, ps, cs);
    } else inquire(FORM.同じ文書の番号, ps, cs);
  }
  // 3. 同じ文書の同じ見出しの中の、残った記載
  const restCur = curs.filter((c) => !usedCur.has(c.entry_id));
  const restPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
  const prevByHead = group(restPrev, (p) => `${p.doc}\u0000${p.heading}`);
  for (const [k, cs] of group(restCur, (c) => `${c.doc}\u0000${c.heading}`)) {
    const ps = prevByHead.get(k) ?? [];
    if (ps.length === 0) continue;
    inquire(ps.length === 1 && cs.length === 1 ? FORM.同じ見出し : ps.length === 1 ? FORM.分かれた : cs.length === 1 ? FORM.まとまった : FORM.入れ替わった, ps, cs);
  }
  // 4. 別の見出しか別の文書へ移った形。文の重なりが 0.5 以上の組を、重なりの大きい順に 1 件ずつ組にする(組み合わせが多すぎるときは、探さない)
  const leftCur = curs.filter((c) => !usedCur.has(c.entry_id));
  const leftPrev = prevs.filter((p) => !usedPrev.has(p.spec_no));
  if (leftCur.length > 0 && leftPrev.length > 0 && leftCur.length * leftPrev.length <= MOVE_LIMIT) {
    const pairs = [];
    for (const c of leftCur) for (const p of leftPrev) { const r = overlapRatio(p.text, c.text); if (r >= OVERLAP) pairs.push([r, c, p]); }
    // 重なりの大きい組から先に決める。同じ大きさのときは記載の番号の順にして、毎回同じ組にする
    pairs.sort((a, b) => b[0] - a[0] || a[1].entry_id - b[1].entry_id);
    for (const [, c, p] of pairs) if (!usedCur.has(c.entry_id) && !usedPrev.has(p.spec_no)) inquire(FORM.移った, [p], [c]);
  }
  // 5. 残った今回の記載は新しい記載、残った前の回の仕様は消えた仕様
  return { carries, inquiries, fresh: curs.filter((c) => !usedCur.has(c.entry_id)), gone: prevs.filter((p) => !usedPrev.has(p.spec_no)) };
}

if (isMain(import.meta.url)) process.exit(0);
