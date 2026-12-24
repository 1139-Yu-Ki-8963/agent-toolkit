#!/usr/bin/env node
// 目的: 人の答え(答えの文のファイル)を読み、承認の候補ごとに、承認、却下、今は決めないを作業中の spec.db に反映する。承認は、approval の表に追記だけで残し(承認した中身のハッシュを持つ)、承認したつながりは、承認したときの両端の指紋と approval_id を添えて、つながりの表に書く。「同じ仕様」と承認した記載は前の番号を引き継ぎ、そうでない記載は新しい番号を振って前の番号を削除にし、番号を振った記載には番号でのつなぎを行う。却下は approval の表に残し、両端の指紋が同じ間は聞き直さない。「今は決めない」は、pending の表に残す。読める答えは反映し、読めない答えの候補だけを残して、その番号を標準出力に出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/承認の候補の一覧.json、<一時フォルダのパス>/組の一覧.json(組のとき)、<一時フォルダのパス>/答え/ の下の答えの文のファイル、<一時フォルダのパス>/spec.db、../references/組の一覧.つながり.json、../references/承認の候補の一覧.schema.json、../references/組の一覧.schema.json(組のとき)、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の approval、つながりの表、no_downstream、no_upstream、pending、仕様の表、entry_version、entry_now.spec_no。標準出力に JSON({"承認した件数", "却下した件数", "決めなかった件数", "引き継いだ番号の件数", "新しく振った番号の件数"}。読めない候補があるときは、欄「読めない候補の番号」も持つ)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は反映した。1 は承認の候補の一覧、組の一覧、spec.db のどれかを読めないか形に合わないか、Ajv 一式を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, approverName, contentHash, currentRunId, guard, isMain, openWork, overlapRatio, setSpecStatus, today } from './ledger-db.mjs';
import { numberEntry } from './assign-spec-numbers.mjs';
import { checkShape } from './shape-guard.mjs';
import { checkGroupNumbers } from './check-group-numbers.mjs';
import { linkByNumber } from './link-by-number.mjs';

const CHOICE = { 承認する: '承認', 却下する: '却下', 今は決めない: '今は決めない' };
const LEVEL_OF = { 単体テスト: '単体', 結合テスト: '結合', 総合テスト: '総合' };
// 全角で書いた答えも、半角の答えと同じ番号と範囲に読むため、全角の数字(０〜９)を半角に、読点(「、」「，」)を「,」に、ハイフンの類(「〜」「~」「－」「ー」「–」「—」)を「-」にそろえる
const normalize = (s) => String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[、，]/g, ',').replace(/[〜~－ー–—]/g, '-');

// 答えの文「承認 1,2 却下 3 今は決めない 4」を、番号ごとの答えにする。書かれなかった番号は「今は決めない」。形が読めないとき(語がない、番号が組の候補にない、最初の答えの語より前に文字がある、「承認」か「却下」に番号がない)は null
export function parseAnswerText(text, valid) {
  const t = normalize(text);
  const out = new Map();
  let any = false;
  // 「1,2 承認」のように番号を先に書いた答えの番号を、捨てて反映しないため、文の頭が答えの語でないときは、答えを読めないとする
  if (!/^\s*(承認|却下|今は決めない)/.test(t)) return null;
  // 1 つの文に混ざった 3 種類の答えを分けて読むため、答えの語(承認、却下、今は決めない)と、次の答えの語の頭(承、却、今)までの番号の文字を、1 組ずつ取り出す
  for (const m of t.matchAll(/(承認|却下|今は決めない)([^承却今]*)/g)) {
    any = true;
    const body = m[2].trim();
    // 「承認」だけの答えは、どの番号の承認かが決まらないので、読めないとして聞き直す
    if (body === '' && m[1] !== '今は決めない') return null;
    // 書き間違いの答えを、読めた番号だけで反映しないため、数字、「,」、空白、「-」、「から」のほかの文字があるときは、答えを読めないとする
    if (!/^[0-9,\s\-から]*$/.test(body)) return null;
    // 「1 から 3」と「1-3」のどちらの書き方も同じ範囲に読むため、「から」を「-」に置き換え、読点か空白で区切った番号を 1 つずつ読む
    for (const part of body.replace(/から/g, '-').split(/[,\s]+/).filter(Boolean)) {
      // 「1-」や「1-2-3」のような、範囲が決まらない書き方を読めないとするため、番号 1 つ(例: 3)か、範囲(例: 1-10)だけを受ける
      const r = /^([0-9]+)(?:-([0-9]+))?$/.exec(part);
      if (!r) return null;
      const a = Number(r[1]);
      const b = r[2] ? Number(r[2]) : a;
      if (b < a || b - a > 1000) return null;
      for (let n = a; n <= b; n++) { if (!valid.has(n)) return null; out.set(n, m[1]); }
    }
  }
  if (!any) return null;
  for (const n of valid) if (!out.has(n)) out.set(n, '今は決めない');
  return out;
}

function readAnswers(tmp, list) {
  const dir = path.join(tmp, '答え');
  const read = (name) => { try { return fs.readFileSync(path.join(dir, `${name}.txt`), 'utf8'); } catch { return null; } };
  const answers = new Map();
  const unreadable = new Set();
  const nos = list.候補.map((c) => c.候補の番号);
  if (list.聞き方 === 'ユーザー確認') {
    for (const n of nos) {
      const t = read(`候補${n}`);
      const a = t === null ? undefined : CHOICE[t.trim()];
      if (a) answers.set(n, { 答え: a, 文: t.trim() }); else unreadable.add(n);
    }
  } else if (list.聞き方 === '番号付きの一覧') {
    const t = read('全件');
    const m = t === null ? null : parseAnswerText(t, new Set(nos));
    for (const n of nos) { if (m) answers.set(n, { 答え: m.get(n), 文: t.trim() }); else unreadable.add(n); }
  } else if (list.聞き方 === '組') {
    let groups = [];
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(tmp, '組の一覧.json'), 'utf8'));
      const shape = checkShape('組の一覧', raw);
      if (shape.length > 0) throw new Error(`形に合わない: ${shape.join('、')}`);
      const links = checkGroupNumbers(raw, tmp);
      if (links.length > 0) throw new Error(`承認の候補の一覧にない番号がある: ${links.join('、')}`);
      groups = raw.組の一覧;
    } catch (e) { throw new LedgerError(1, `組の一覧を読めない(${String(e.message).split('\n')[0]})`, '候補を組に分ける step を行ってから、もう一度実行する'); }
    for (const g of groups) {
      const t = read(`組${g.組の番号}`);
      const m = t === null ? null : parseAnswerText(t, new Set(g.候補の番号));
      for (const n of g.候補の番号) { if (m) answers.set(n, { 答え: m.get(n), 文: t.trim() }); else unreadable.add(n); }
    }
  }
  // 読めない番号を、人が一覧で探せるように、番号の小さい順に並べる
  return { answers, unreadable: [...unreadable].sort((a, b) => a - b) };
}

// 承認したつながりを、工程の対に合う表に書く
function insertLink(db, upLayer, downLayer, up, down, upFp, downFp, id) {
  if (upLayer === '要件' && downLayer === '基本設計') db.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '承認', ?)").run(up, down, upFp, downFp, id);
  else if (upLayer === '基本設計' && downLayer === '詳細設計') db.prepare("INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES(?, ?, ?, ?, '承認', ?)").run(up, down, upFp, downFp, id);
  else if (downLayer === 'コード') db.prepare("INSERT INTO detail_code_link(dd, sym_key, dd_fp, sym_fp, origin, approval_id) VALUES(?, ?, ?, ?, '承認', ?)").run(up, down, upFp, downFp, id);
  else db.prepare("INSERT INTO test_link(spec_no, level, test_key, spec_fp, test_fp, origin, approval_id) VALUES(?, ?, ?, ?, ?, '承認', ?)").run(up, LEVEL_OF[downLayer], down, upFp, downFp, id);
}

// 「同じ仕様か」の答えを反映する。承認は、文の重なりの大きい組から 1 件ずつ前の番号を引き継ぎ、残りの今回の記載には新しい番号を、残りの前の仕様には「削除」を付ける。却下は、今回の記載のすべてに新しい番号を、前の仕様のすべてに「削除」を付ける
function resolveSame(db, runId, d, yes) {
  const layer = d.layer;
  const entries = d.cur.map((c) => db.prepare('SELECT entry_id, doc, line, heading, feature_name, text, fp, doc_no FROM entry_now WHERE entry_id = ?').get(c.entry_id)).filter(Boolean);
  const used = new Set();
  const usedPrev = new Set();
  let inherited = 0;
  let fresh = 0;
  if (yes) {
    const pairs = [];
    for (const e of entries) for (const p of d.prev) pairs.push([overlapRatio(p.text, e.text), e, p]);
    // 重なりの大きい組から結び付けて、似ている度合いの低い前の番号を引き継がないようにするため
    pairs.sort((x, y) => y[0] - x[0] || x[1].entry_id - y[1].entry_id);
    for (const [, e, p] of pairs) {
      if (used.has(e.entry_id) || usedPrev.has(p.spec_no)) continue;
      numberEntry(db, runId, layer, e, p.spec_no);
      used.add(e.entry_id); usedPrev.add(p.spec_no); inherited++;
    }
  }
  for (const e of entries) if (!used.has(e.entry_id)) { numberEntry(db, runId, layer, e, null); fresh++; }
  for (const p of d.prev) if (!usedPrev.has(p.spec_no)) setSpecStatus(db, layer, p.spec_no, '削除');
  return { 引き継いだ: inherited, 振った: fresh };
}

// 承認したあとに中身が変わった承認(聞き直し)の答えを反映する。承認は、今の中身の指紋で承認し直し、却下は、承認を消して却下を残す
function restale(db, 元, yes, text, addApproval) {
  const specFp = (no) => db.prepare('SELECT fp FROM (SELECT spec_no, fp FROM requirement UNION ALL SELECT spec_no, fp FROM basic_design UNION ALL SELECT spec_no, fp FROM detailed_design) WHERE spec_no = ?').get(no)?.fp ?? null;
  const itemFp = (key) => specFp(key) ?? db.prepare('SELECT fp FROM code_symbol WHERE sym_key = ?').get(key)?.fp ?? db.prepare('SELECT fp FROM test_case WHERE test_key = ?').get(key)?.fp ?? null;
  const subject = `${元.上流 ?? ''} ${元.下流 ?? ''}`.trim();
  const t = 元.表;
  if (t === 'no_downstream' || t === 'no_upstream') {
    const upFp = itemFp(元.上流);
    const row = db.prepare(t === 'no_downstream' ? 'SELECT layer FROM no_downstream WHERE no = ? AND layer = ? LIMIT 1' : 'SELECT layer FROM no_upstream WHERE no = ? AND layer = ? LIMIT 1').get(元.上流, 元.工程);
    if (!row) return false;
    if (yes) {
      const id = addApproval('聞き直し承認', text, contentHash(t, 元.上流, upFp, row.layer), subject);
      db.prepare(t === 'no_downstream' ? 'UPDATE no_downstream SET fp_at_approval = ?, approved_by = ?, approved_at = ?, approval_id = ? WHERE no = ? AND layer = ?' : 'UPDATE no_upstream SET fp_at_approval = ?, approved_by = ?, approved_at = ?, approval_id = ? WHERE no = ? AND layer = ?').run(upFp, approverName(), today(), id, 元.上流, 元.工程);
    } else {
      addApproval('聞き直し却下', text, contentHash(t === 'no_downstream' ? '下流なし' : '上流なし', 元.上流, upFp, row.layer), subject);
      db.prepare(t === 'no_downstream' ? 'DELETE FROM no_downstream WHERE no = ? AND layer = ?' : 'DELETE FROM no_upstream WHERE no = ? AND layer = ?').run(元.上流, 元.工程);
    }
    return true;
  }
  const upFp = specFp(元.上流);
  const downFp = itemFp(元.下流);
  const hash = contentHash('つながり', 元.上流, upFp, 元.下流, downFp);
  if (!yes || downFp === null) {
    addApproval('聞き直し却下', text, hash, subject);
    if (t === 'req_basic_link') db.prepare("DELETE FROM req_basic_link WHERE req = ? AND bd = ? AND origin = '承認'").run(元.上流, 元.下流);
    else if (t === 'basic_detail_link') db.prepare("DELETE FROM basic_detail_link WHERE bd = ? AND dd = ? AND origin = '承認'").run(元.上流, 元.下流);
    else if (t === 'detail_code_link') db.prepare("DELETE FROM detail_code_link WHERE dd = ? AND sym_key = ? AND origin = '承認'").run(元.上流, 元.下流);
    else db.prepare("DELETE FROM test_link WHERE spec_no = ? AND test_key = ? AND origin = '承認'").run(元.上流, 元.下流);
    return true;
  }
  const id = addApproval('聞き直し承認', text, hash, subject);
  if (t === 'req_basic_link') db.prepare("UPDATE req_basic_link SET req_fp = ?, bd_fp = ?, approval_id = ? WHERE req = ? AND bd = ? AND origin = '承認'").run(upFp, downFp, id, 元.上流, 元.下流);
  else if (t === 'basic_detail_link') db.prepare("UPDATE basic_detail_link SET bd_fp = ?, dd_fp = ?, approval_id = ? WHERE bd = ? AND dd = ? AND origin = '承認'").run(upFp, downFp, id, 元.上流, 元.下流);
  else if (t === 'detail_code_link') db.prepare("UPDATE detail_code_link SET dd_fp = ?, sym_fp = ?, approval_id = ? WHERE dd = ? AND sym_key = ? AND origin = '承認'").run(upFp, downFp, id, 元.上流, 元.下流);
  else db.prepare("UPDATE test_link SET spec_fp = ?, test_fp = ?, approval_id = ? WHERE spec_no = ? AND test_key = ? AND origin = '承認'").run(upFp, downFp, id, 元.上流, 元.下流);
  return true;
}

export function applyAnswers(db, tmp) {
  const count = { 承認した件数: 0, 却下した件数: 0, 決めなかった件数: 0, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 };
  const file = path.join(tmp, '承認の候補の一覧.json');
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new LedgerError(1, `承認の候補の一覧 ${file} を読めない(${String(e.message).split('\n')[0]})`, '承認の候補を集める step を行ってから、もう一度実行する'); }
  const shape = checkShape('承認の候補の一覧', list);
  if (shape.length > 0) throw new LedgerError(1, `承認の候補の一覧 ${file} が形に合わない(${shape.join('、')})`, '承認の候補を集める step を行ってから、もう一度実行する');
  if (list.候補.length === 0) return { count, unreadable: [] };
  const runId = currentRunId(db);
  const { answers, unreadable } = readAnswers(tmp, list);
  const by = approverName();
  const at = today();
  const addApproval = (kind, answerText, hash, subject) => Number(db.prepare('INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES(?, ?, ?, ?, ?, ?)').run(kind, by, at, answerText, hash, subject).lastInsertRowid);
  const defer = (c, p) => {
    if (p) {
      const d = JSON.parse(p.detail ?? '{}');
      d.deferred = true;
      d.元 = c.元;
      db.prepare('UPDATE pending SET detail = ? WHERE pending_id = ?').run(JSON.stringify(d), p.pending_id);
    } else db.prepare("INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES('聞き直し', NULL, NULL, ?, ?, ?, ?)").run(c.上流の記載, c.下流の記載, c.質問の文, JSON.stringify({ deferred: true, 元: c.元 }));
    count.決めなかった件数++;
  };
  let renumbered = false;
  db.exec('BEGIN');
  try {
    for (const c of list.候補) {
      const a = answers.get(c.候補の番号);
      if (!a) continue;
      const 元 = c.元;
      const p = 元.表 === 'pending' ? db.prepare('SELECT pending_id, kind, col, detail FROM pending WHERE pending_id = ?').get(元.pending_id) : null;
      if (元.表 === 'pending' && !p) continue;
      if (a.答え === '今は決めない') { defer(c, p); continue; }
      const yes = a.答え === '承認';
      if (p) {
        const d = JSON.parse(p.detail ?? '{}');
        const subject = `${c.上流の記載 ?? ''} ${c.下流の記載 ?? ''}`.trim();
        if (p.kind === 'つながりの案') {
          const hash = contentHash('つながり', c.上流の記載, d.上流の指紋, c.下流の記載, d.下流の指紋);
          if (!yes) { addApproval('つながり却下', a.文, hash, subject); count.却下した件数++; } else {
            const id = addApproval('つながり', a.文, hash, subject);
            insertLink(db, d.上流の工程, d.下流の工程, c.上流の記載, c.下流の記載, d.上流の指紋, d.下流の指紋, id);
            count.承認した件数++;
          }
        } else if (p.kind === '下流なしの案') {
          const hash = contentHash('下流なし', c.上流の記載, d.上流の指紋, p.col);
          if (!yes) { addApproval('下流なし却下', a.文, hash, subject); count.却下した件数++; } else {
            const id = addApproval('下流なし', a.文, hash, subject);
            db.prepare('INSERT INTO no_downstream(no, layer, fp_at_approval, approved_by, approved_at, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(c.上流の記載, p.col, d.上流の指紋, by, at, id);
            count.承認した件数++;
          }
        } else if (p.kind === '上流なしの案') {
          const hash = contentHash('上流なし', c.下流の記載, d.下流の指紋, p.col);
          if (!yes) { addApproval('上流なし却下', a.文, hash, subject); count.却下した件数++; } else {
            const id = addApproval('上流なし', a.文, hash, subject);
            db.prepare('INSERT INTO no_upstream(no, layer, fp_at_approval, approved_by, approved_at, approval_id) VALUES(?, ?, ?, ?, ?, ?)').run(c.下流の記載, p.col, d.下流の指紋, by, at, id);
            count.承認した件数++;
          }
        } else if (p.kind === '同じ仕様か') {
          const r = resolveSame(db, runId, d, yes);
          addApproval(yes ? '同じ仕様の引き継ぎ' : '同じ仕様でない', a.文, contentHash(d.layer, ...d.prev.map((x) => x.fp), ...d.cur.map((x) => x.fp)), c.質問の文);
          count.引き継いだ番号の件数 += r.引き継いだ;
          count.新しく振った番号の件数 += r.振った;
          count[yes ? '承認した件数' : '却下した件数']++;
          renumbered = true;
        }
        db.prepare('DELETE FROM pending WHERE pending_id = ?').run(p.pending_id);
      } else if (restale(db, 元, yes, a.文, addApproval)) {
        count[yes ? '承認した件数' : '却下した件数']++;
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  if (renumbered) linkByNumber(db);
  return { count, unreadable };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 答えを反映するスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/apply-answers.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const { count, unreadable } = applyAnswers(db, args[0]);
  db.close();
  if (unreadable.length > 0) {
    console.log(JSON.stringify({ ...count, 読めない候補の番号: unreadable }));
    return;
  }
  console.log(JSON.stringify(count));
}
if (isMain(import.meta.url)) guard(main);
