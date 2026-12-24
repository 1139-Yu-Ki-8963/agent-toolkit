#!/usr/bin/env node
// 目的: spec.db の今の回について、疎通、抜け、ずれを固定の SQL だけで決め、結果を run の reading_config(JSON)の欄「検査の結果」に、指摘 1 件ごとの番号、指紋、指す欄かつながり、規則、ファイル、行、引用、文を表 finding_record に書く(次の回が、なくなった指摘を前の回の中身で報告に出すために使う)。番号は、人が読む通し番号 F001 から(3 桁以上)で、前の回に、指紋 fileQuoteTarget/v1(ファイル、引用、指す欄から作る)が同じ指摘か、指す欄かつながりが同じ指摘があれば前の回の番号を引き継ぎ、なければ、前の回までの最大の番号の次の番号にする(振り直さず、使い回さない)。疎通の記号は decide-marks.mjs の固定の SQL で要件 1 件の 6 列(基本設計、詳細設計、コード、単体テスト、結合テスト、総合テスト)ごとに決める。抜けは、抜けが始まった列でだけ数え(上流の列の抜けでたどれない欄は数えない)、要件が今の文書から消えた孤立は、要件 1 件を抜け 1 件に数える。ずれは、承認したときの両端の指紋が今の中身と違うつながり 1 つと、同じ仕様かの問い合わせ中 1 件をそれぞれ 1 件に数える。読んだファイルが 1 本もない工程(対象外)は、抜けにもずれにも数えない(「同じ仕様か」の問い合わせは数える)。AI の出力を読む箇所を持たない。書く前に、spec.db の今の中身が、最後に書いた中身と同じかを比べ、違うときは書かずに終了コード 1 で止まる。指摘の指紋は、fingerprint.mjs がファイルと空白をそろえた引用から作る fileQuote/v1 と、指す欄かつながりを足した fileQuoteTarget/v1 の 2 つで、規則の番号を入れない
// 引数: "<仕様管理のフォルダ>"
// 読むもの: <仕様管理のフォルダ>/spec.db(今の回を足したもの)、../references/検査の記録.schema.json、../references/問い合わせの中身.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <仕様管理のフォルダ>/spec.db の run の reading_config(今の回の行の欄「検査の結果」)と、表 finding_record の今の回の行(表がないときは作る)。環境変数 TMPDIR の下に、回の検査の記録と、「同じ仕様か」の問い合わせの中身の形を確かめる一時のファイルを作り、終わる前に消す。標準出力に JSON({"検査の結果": {"要確認の件数", "仕様の件数", "抜けの件数", "ずれの件数"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は決めて書いた(抜けとずれが 0 件のときも 0)。1 は spec.db を読めないか、版がスキルの版と違うか、spec.db に今の回がないか、spec.db の中身が今の回を書いたあとに変わったか、spec.db に書き出しを決めていない表があるか、回の検査の記録か「同じ仕様か」の問い合わせの中身が形に合わないか、形を確かめる Ajv を読めないか、結果を書けない。2 は引数の誤り。5 は node:sqlite を使えない
import path from 'node:path';
import { COLS, absentCols, decideMarks, summarize } from './decide-marks.mjs';
import { LedgerError, currentRunId, fingerprint, guard, isMain, normText, requireSqlite } from './ledger-db.mjs';
import { createCurrentView, dropCurrentView, readInquiries } from './read-current-entries.mjs';
import { openSpecDb, readRunRecord, readRunRecords, requireUnchanged, writeRunRecord } from './check-inputs.mjs';
import { fileQuote } from './fingerprint.mjs';

// spec.db の記録と検査の指摘に書く、指紋の欄の名前。作り方の版を名前に持つ(作り方を変えたら、新しい名前にする)
export const QUOTE_KEY = 'fileQuote/v1';
export const TARGET_KEY = 'fileQuoteTarget/v1';
export const RULES = {
  'spec-gap': { kind: '抜け', level: 'error', text: '仕様につながる記載が、今の設計の文書、コード、テストにない' },
  'spec-orphan': { kind: '抜け', level: 'error', text: '仕様の記載が、今の設計の文書から消えた(孤立)' },
  'spec-drift': { kind: 'ずれ', level: 'warning', text: '承認したあとに、つながりの端の中身が変わった' },
  'spec-pending': { kind: 'ずれ', level: 'warning', text: '同じ仕様かが決まっていない(問い合わせ中)' },
};
const GAP_TEXT = {
  基本設計: (r) => `${r} につながる基本設計がない(基本設計の記載がないか、今の文書にない)`,
  詳細設計: (r) => `${r} の基本設計につながる詳細設計がない`,
  コード: (r) => `${r} の詳細設計につながる関数がない`,
  単体テスト: (r) => `${r} の詳細設計の番号を持つ単体テストがない`,
  結合テスト: (r) => `${r} の基本設計の番号を持つ結合テストがない`,
  総合テスト: (r) => `${r} の番号を持つ総合テストがない`,
};
const cut = (s) => (String(s ?? '').length > 80 ? `${String(s).slice(0, 80)}…` : String(s ?? ''));

// 固定の SQL。つながりの 1 つごとに、両端が今の文書で有効なものだけを見る。同じ spec.db から毎回同じ順で出るように、両端の番号の順に並べる
const DRIFT_SQL = {
  reqBasic: `SELECT l.req AS a, l.bd AS b, r.doc AS adoc, r.line AS aline, r.text AS atext, b.doc AS bdoc, b.line AS bline, b.text AS btext, (l.bd_fp <> b.fp) AS bchg
    FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req AND r.status = '有効' JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効'
    WHERE l.state = '有効' AND (l.req_fp <> r.fp OR l.bd_fp <> b.fp) ORDER BY l.req, l.bd`,
  basicDetail: `SELECT l.bd AS a, l.dd AS b, r.doc AS adoc, r.line AS aline, r.text AS atext, b.doc AS bdoc, b.line AS bline, b.text AS btext, (l.dd_fp <> b.fp) AS bchg
    FROM basic_detail_link l JOIN basic_design r ON r.spec_no = l.bd AND r.status = '有効' JOIN detailed_design b ON b.spec_no = l.dd AND b.status = '有効'
    WHERE l.state = '有効' AND (l.bd_fp <> r.fp OR l.dd_fp <> b.fp) ORDER BY l.bd, l.dd`,
  code: `SELECT c.dd AS a, c.sym_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, s.file AS bdoc, s.line AS bline, s.name AS bname, (s.sym_key IS NULL) AS gone, (s.sym_key IS NOT NULL AND c.sym_fp <> s.fp) AS bchg
    FROM detail_code_link c JOIN detailed_design d ON d.spec_no = c.dd AND d.status = '有効' LEFT JOIN code_symbol s ON s.sym_key = c.sym_key
    WHERE c.state = '有効' AND (s.sym_key IS NULL OR c.sym_fp <> s.fp OR c.dd_fp <> d.fp) ORDER BY c.dd, c.sym_key`,
  unit: `SELECT k.spec_no AS a, k.test_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, t.file AS bdoc, t.line AS bline, t.name AS bname, (t.test_key IS NULL) AS gone, (t.test_key IS NOT NULL AND k.test_fp <> t.fp) AS bchg
    FROM test_link k JOIN detailed_design d ON d.spec_no = k.spec_no AND d.status = '有効' LEFT JOIN test_case t ON t.test_key = k.test_key
    WHERE k.level = '単体' AND k.state = '有効' AND (t.test_key IS NULL OR k.test_fp <> t.fp OR k.spec_fp <> d.fp)
      AND NOT EXISTS(SELECT 1 FROM test_case x WHERE x.ref_no = k.spec_no AND x.level = k.level) ORDER BY k.spec_no, k.test_key`,
  integ: `SELECT k.spec_no AS a, k.test_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, t.file AS bdoc, t.line AS bline, t.name AS bname, (t.test_key IS NULL) AS gone, (t.test_key IS NOT NULL AND k.test_fp <> t.fp) AS bchg
    FROM test_link k JOIN basic_design d ON d.spec_no = k.spec_no AND d.status = '有効' LEFT JOIN test_case t ON t.test_key = k.test_key
    WHERE k.level = '結合' AND k.state = '有効' AND (t.test_key IS NULL OR k.test_fp <> t.fp OR k.spec_fp <> d.fp)
      AND NOT EXISTS(SELECT 1 FROM test_case x WHERE x.ref_no = k.spec_no AND x.level = k.level) ORDER BY k.spec_no, k.test_key`,
  e2e: `SELECT k.spec_no AS a, k.test_key AS b, d.doc AS adoc, d.line AS aline, d.text AS atext, t.file AS bdoc, t.line AS bline, t.name AS bname, (t.test_key IS NULL) AS gone, (t.test_key IS NOT NULL AND k.test_fp <> t.fp) AS bchg
    FROM test_link k JOIN requirement d ON d.spec_no = k.spec_no AND d.status = '有効' LEFT JOIN test_case t ON t.test_key = k.test_key
    WHERE k.level = '総合' AND k.state = '有効' AND (t.test_key IS NULL OR k.test_fp <> t.fp OR k.spec_fp <> d.fp)
      AND NOT EXISTS(SELECT 1 FROM test_case x WHERE x.ref_no = k.spec_no AND x.level = k.level) ORDER BY k.spec_no, k.test_key`,
};
const WHERE_SPEC = {
  REQ: 'SELECT doc, line, text FROM requirement WHERE spec_no = ?',
  BD: 'SELECT doc, line, text FROM basic_design WHERE spec_no = ?',
  DD: 'SELECT doc, line, text FROM detailed_design WHERE spec_no = ?',
};
// 「同じ仕様か」の問い合わせと、要件が有効なほかの種類の問い合わせを、同じ spec.db から毎回同じ順で出るように並べる
const PENDING_SQL = "SELECT p.pending_id AS id, p.kind AS kind, p.col AS col, p.req AS req, p.up_no AS up_no, p.down_no AS down_no, p.question AS question FROM pending p LEFT JOIN requirement r ON r.spec_no = p.req AND r.status = '有効' WHERE p.kind = '同じ仕様か' OR r.spec_no IS NOT NULL ORDER BY p.pending_id";

// createCurrentView の後の db と、readInquiries が返した問い合わせの中身から、抜けとずれの指摘の一覧を返す(並びは、ファイル、行、指す欄の順)
export function collectFindings(db, marks, inquiries) {
  const out = [];
  // 同じ spec.db から毎回同じ順で指摘を作るために、仕様の番号の順に見る
  const reqs = db.prepare('SELECT spec_no, status, doc, line, text FROM requirement ORDER BY spec_no').all();
  // 「同じ仕様か」の問い合わせ中の仕様は、前の回の文と行のまま見えていて、その文は今のファイルにないので、引用の確かめの対象にしない
  const asked = new Set([...inquiries.values()].flatMap((d) => d.prev.map((p) => p.spec_no)));
  for (const q of reqs) {
    if (q.status !== '有効') {
      out.push({ rule: 'spec-orphan', 不在: true, file: q.doc ?? '', line: q.line, quote: q.text ?? '', target: `${q.spec_no}:孤立`, message: `${q.spec_no} は、今の設計の文書にない(文書から消えた仕様)` });
      continue;
    }
    const sevs = marks.get(q.spec_no) ?? [];
    sevs.forEach((s, i) => {
      if (s === 4) out.push({ rule: 'spec-gap', 不在: asked.has(q.spec_no), file: q.doc ?? '', line: q.line, quote: q.text ?? '', target: `${q.spec_no}:${COLS[i]}`, message: GAP_TEXT[COLS[i]](q.spec_no) });
    });
  }
  const absent = absentCols(db);
  const entryAt = db.prepare('SELECT doc, line, text FROM entry_now WHERE entry_id = ?');
  for (const p of db.prepare(PENDING_SQL).all()) {
    if (p.kind !== '同じ仕様か' && absent.has(p.col)) continue;
    // 指摘の場所は、「同じ仕様か」では、今の文書の記載(問い合わせの欄 cur の 1 件目)、それ以外では、問い合わせ中の仕様の場所とする
    const cur = inquiries.has(p.id) ? entryAt.get(inquiries.get(p.id).cur[0].entry_id) : null;
    const loc = WHERE_SPEC[String(p.up_no).split('-')[0]] ? db.prepare(WHERE_SPEC[String(p.up_no).split('-')[0]]).get(p.up_no) : null;
    const at = cur ?? loc ?? reqs.find((x) => x.spec_no === p.req) ?? { doc: '', line: null, text: '' };
    // 今の文書から消えた仕様の場所は、今のファイルにないので、引用の確かめの対象にしない
    const 不在 = !cur && (asked.has(p.up_no ?? p.req) || reqs.some((x) => x.spec_no === (p.up_no ?? p.req) && x.status !== '有効'));
    // 同じ上流の仕様に「つながりの案」が 2 件以上あっても、1 件ずつ見分けて番号が重ならないように、欄 target に下流の番号も入れる
    const subject = p.req ?? p.up_no ?? '';
    out.push({ rule: 'spec-pending', 不在, file: at.doc ?? '', line: at.line, quote: at.text ?? '', target: `${subject}:${p.col ?? ''}:${p.up_no ?? ''}:${p.kind}${p.down_no ? `:${p.down_no}` : ''}`, message: `${subject} の${p.col ?? ''}に、同じ仕様かの問い合わせ中(${p.kind})がある: ${cut(p.question)}` });
  }
  // aLabel と bLabel の工程のどちらかが対象外のつながりは、指摘にしない
  const drift = (sql, aLabel, bLabel, isCode) => {
    if (absent.has(aLabel) || absent.has(bLabel === '関数' ? 'コード' : bLabel)) return;
    for (const x of db.prepare(sql).all()) {
      const bChanged = Number(x.bchg) === 1;
      const gone = Number(x.gone ?? 0) === 1;
      const useB = bChanged && Boolean(x.bdoc);
      const file = useB ? x.bdoc : x.adoc;
      const line = useB ? x.bline : x.aline;
      // コードとテストの引用は、その行にある名前にする
      const quote = useB ? (isCode ? x.bname : x.btext ?? x.bname ?? '') : x.atext;
      // 指摘を前の回と結び付ける指紋は、前の版の記録と合うように、工程の名前を付けた文字から作り続ける
      const quoteTarget = useB && isCode ? `${bLabel} ${x.bname}` : undefined;
      const what = gone ? `${bLabel}が今にない` : bChanged ? `${bLabel}の中身が変わった` : `${aLabel}の中身が変わった`;
      out.push({ rule: 'spec-drift', 不在: asked.has(useB ? x.b : x.a), file: file ?? '', line, quote: quote ?? '', quoteTarget, target: `${x.a}→${x.b}`, message: `${x.a} と ${x.b} のつながりが、承認したときと違う(${what})` });
    }
  };
  drift(DRIFT_SQL.reqBasic, '要件', '基本設計', false);
  drift(DRIFT_SQL.basicDetail, '基本設計', '詳細設計', false);
  drift(DRIFT_SQL.code, '詳細設計', '関数', true);
  drift(DRIFT_SQL.unit, '詳細設計', '単体テスト', true);
  drift(DRIFT_SQL.integ, '基本設計', '結合テスト', true);
  drift(DRIFT_SQL.e2e, '要件', '総合テスト', true);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  // 同じ spec.db なら指摘の並びと番号が毎回同じになるように、ファイル、行、指す欄、規則の順に並べる
  out.sort((x, y) => cmp(x.file, y.file) || (x.line ?? 0) - (y.line ?? 0) || cmp(x.target, y.target) || cmp(x.rule, y.rule));
  for (const f of out) {
    f.fp = fileQuote(f.file, f.quote);
    f.fpTarget = fingerprint(`${f.file}\u0000${normText(f.quoteTarget ?? f.quote)}\u0000${f.target}`);
  }
  return out;
}

// 今の回の検査: temp の表で今の文書と比べ、疎通の記号、指摘、4 つの件数を返す。呼ぶ側が dropCurrentView を呼ぶまで、temp の表は残る
export function evaluate(db) {
  const inquiries = readInquiries(db);
  createCurrentView(db);
  const marks = decideMarks(db);
  const findings = collectFindings(db, marks, inquiries);
  numberFindings(db, currentRunId(db) ?? Number.MAX_SAFE_INTEGER, findings);
  const s = summarize(marks);
  const gaps = findings.filter((f) => RULES[f.rule].kind === '抜け').length;
  return { marks, findings, 要確認: s.要確認, 仕様: s.仕様, 抜け: gaps, ずれ: findings.length - gaps };
}

// 今の回より前の回のうち、検査の結果を持つ最後の回の指摘の記録。キーは fpTarget、値は指摘の記録(検査の結果に指紋だけがあり、記録がない指摘の値は null)。なければ null
export function previousFindings(db, runId) {
  // 検査の結果を持つ最後の回で止められるように、新しい回から順に見る
  const ids = db.prepare('SELECT run_id FROM run WHERE run_id < ? ORDER BY run_id DESC').all(runId).map((r) => r.run_id);
  for (const j of readRunRecords(db, ids).values()) {
    if (!j.検査の結果) continue;
    const prev = new Map(j.検査の結果[TARGET_KEY].map((t) => [t, null]));
    for (const { [TARGET_KEY]: fpTarget, [QUOTE_KEY]: fp, ...x } of j.指摘の記録 ?? []) prev.set(fpTarget, { ...x, fpTarget, fp });
    return prev;
  }
  return null;
}

// 今の回の指摘と、前の回の指摘の記録を結び付ける。返す Map は、キーが今の回の指摘、値が前の回の記録(指紋だけの記録は null)で、前の回にない指摘は入らない。
// 先に fpTarget が同じ指摘を結び付ける。文書の引用が変わると fpTarget も変わるので、残りは、引用を含まない欄 target(指す欄かつながり)が同じ指摘を結び付け、同じ抜けが「なくなった」と「新しい」の 2 件に分かれないようにする
export function matchPrevious(findings, prev) {
  const pairs = new Map();
  if (prev === null) return pairs;
  // 番号が重ならないように、前の回の 1 件は 1 回だけ結び付ける
  const seen = new Set();
  for (const f of findings) {
    if (!prev.has(f.fpTarget) || seen.has(f.fpTarget)) continue;
    seen.add(f.fpTarget);
    pairs.set(f, prev.get(f.fpTarget));
  }
  const used = new Set(pairs.values());
  const rest = new Map();
  for (const old of prev.values()) {
    if (!old?.target || used.has(old)) continue;
    if (!rest.has(old.target)) rest.set(old.target, []);
    rest.get(old.target).push(old);
  }
  for (const f of findings) {
    const old = pairs.has(f) ? undefined : rest.get(f.target)?.shift();
    if (old) pairs.set(f, old);
  }
  return pairs;
}

// 指摘 1 件ごとに、人が読む通し番号 F<3 桁以上の番号>(F001 から)を付ける。matchPrevious が前の回の指摘と結び付けた指摘は前の回の番号を引き継ぎ、ほかは、今の回より前のすべての回の記録の最大の番号の次の番号にする(番号は振り直さず、使い回さない)
export function numberFindings(db, runId, findings) {
  // 消えた指摘の番号を、あとの回で別の指摘に使わないために、前の回だけでなく、今の回より前のすべての回の記録(表と、前の版が run の JSON に書いた記録)から最大を取る
  let max = 0;
  const ids = db.prepare('SELECT run_id FROM run WHERE run_id < ?').all(runId).map((r) => r.run_id);
  for (const record of readRunRecords(db, ids).values()) {
    for (const x of record.指摘の記録 ?? []) {
      // 人が読む通し番号 F001 から、数の部分だけを取り出して最大を決める
      const m = /^F([0-9]{3,})$/.exec(String(x.番号 ?? ''));
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  const pairs = matchPrevious(findings, previousFindings(db, runId));
  for (const f of findings) {
    f.番号 = pairs.get(f)?.番号 ?? `F${String(++max).padStart(3, '0')}`;
  }
}

function main() {
  requireSqlite();
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 疎通、抜け、ずれを決めるスクリプトの引数が、"<仕様管理のフォルダ>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-layers.mjs" "<仕様管理のフォルダ>" の形で、もう一度実行する');
    process.exit(2);
  }
  const specDb = path.join(args[0], 'spec.db');
  const db = openSpecDb(specDb);
  const runId = currentRunId(db);
  let read;
  try { read = runId === null ? undefined : readRunRecord(db, runId).読んだ件数; } catch (e) { db.close(); throw e; }
  if (read === undefined) {
    db.close();
    throw new LedgerError(1, `${specDb} に今の回がない(今の文書、コード、テストを読み直していない)`, '今の文書、コード、テストを読み直す step を行ってから、もう一度実行する');
  }
  let r;
  try {
    requireUnchanged(db, runId, specDb);
    r = evaluate(db);
    // 同じ指摘の組なら記録の中身が同じになるように、重なりを除いて文字の順に並べる
    const result = { 要確認: r.要確認, 仕様: r.仕様, 抜け: r.抜け, ずれ: r.ずれ, [TARGET_KEY]: [...new Set(r.findings.map((f) => f.fpTarget))].sort() };
    dropCurrentView(db);
    const records = r.findings.map((f) => ({ 番号: f.番号, [TARGET_KEY]: f.fpTarget, [QUOTE_KEY]: f.fp, target: f.target, rule: f.rule, file: f.file || null, line: f.line ?? null, quote: f.quote || null, message: f.message }));
    writeRunRecord(db, runId, { 検査の結果: result }, records);
  } catch (e) {
    if (e instanceof LedgerError) throw e;
    throw new LedgerError(1, `疎通の記号を決める SQL の結果を spec.db の回のテーブルに書けない(${specDb}。${String(e.message).split('\n')[0]})`, 'spec.db の権限と空き容量を確かめてから、もう一度実行する');
  } finally { db.close(); }
  console.log(JSON.stringify({ 検査の結果: { 要確認の件数: r.要確認, 仕様の件数: r.仕様, 抜けの件数: r.抜け, ずれの件数: r.ずれ } }));
}
if (isMain(import.meta.url)) guard(main);
