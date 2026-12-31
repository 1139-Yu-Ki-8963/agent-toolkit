#!/usr/bin/env node
// 目的: 仕様台帳を作る手順の動作を、第 1 引数の名前で呼び分ける 1 本
// 引数: <動作の名前> のあとに、動作ごとの引数(各部の「引数」の行)
// 読むもの: 各部の「読むもの」の行
// 書くもの: 各部の「書くもの」の行
// 終了コード: 各部の「終了コード」の行。第 1 引数が動作の名前でないときは 2。どの部も、前提ツール(Ajv 一式)を読めないときは 127(本文の step 1-2 へ進み、入れてよいかを 1 回だけ聞く)
import スキル from '../../共通/scripts/スキル.js';
import { LAYERS, LedgerError, addEntryVersion, allSpecs, currentRunId, featureId, guard, insertSpec, nextSpecNo, openWork, setSpecStatus, updateSpec, inquiryOf, matchEntries, DEFAULT_READING, absentCols, contentHash, excerpt, openLedger, readReadingConfig, requireSqlite, parseArgs, approverName, overlapRatio, today, dumpLedgerSql, renderLedgerHtml, verifyLedgerHtml, indexLayer } from '../../共通/scripts/台帳の部品.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { fileURLToPath } from 'node:url';

export * from '../../共通/scripts/台帳の部品.mjs';
import { guard as __guard, parseSourcesMain as __parseSourcesMain } from '../../共通/scripts/台帳の部品.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 動作を選ぶ, 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

// ======== assign-spec-numbers
// 目的: 作業中の spec.db の entry_now(今回解析した記載)に、仕様の番号を振る。文の指紋が前の回と同じ記載(1 件と 1 件)は同じ番号のままにし、文書の番号(doc_no)が同じで文の重なりが 0.5 以上の記載は前の番号を引き継ぐ。新しい記載には次の番号を振り、番号は振り直さず、消えた仕様は状態「削除」にして残す。同じ仕様かが決まらない 8 つの形(同じ見出しの 1 件と 1 件、1 件が 2 件に分かれた形、2 件が 1 件にまとまった形、別の見出しか文書へ移った形、文書の番号を振り直した形、同じ文の記載が 2 件以上ある形、同じ文書の番号を持つ記載が 2 件以上ある形、同じ見出しで 2 件以上が入れ替わった形)は、pending の表に書き、答えを受けるまで番号を振らない。形「別の見出しか文書へ移った形」は、残った今回の記載の件数と残った前の回の仕様の件数の積が 400 万を超えるときは、探さずに、残った今回の記載に新しい番号を振り、残った前の回の仕様を状態「削除」にする
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の entry_now と requirement、basic_design、detailed_design
// 書くもの: <一時フォルダのパス>/spec.db の requirement、basic_design、detailed_design、entry_version、feature、pending、entry_now.spec_no。標準出力に JSON({"振った件数", "引き継いだ件数", "削除にした件数", "同じ仕様かの問い合わせの件数"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は番号を振った。1 は作業中の spec.db を開けないか、今の回がない。2 は引数の誤り。5 は node:sqlite を使えない
// 前の回の仕様の番号から、その仕様がつながる要件の番号を探す(問い合わせ中の印を、その要件の行に付けるため)。列 state が「有効」のつながりだけをたどる。なければ null
function reqOfSpec(db, layer, no) {
  if (!no) return null;
  if (layer === '要件') return no;
  if (layer === '基本設計') return db.prepare("SELECT req FROM req_basic_link WHERE bd = ? AND state = '有効' LIMIT 1").get(no)?.req ?? null;
  return db.prepare("SELECT l.req AS req FROM basic_detail_link y JOIN req_basic_link l ON l.bd = y.bd AND l.state = '有効' WHERE y.dd = ? AND y.state = '有効' LIMIT 1").get(no)?.req ?? null;
}

// 記載 1 件に、番号を振る。no があるときは、その仕様の中身を今回の記載に更新し、ないときは次の番号を振る
function numberEntry(db, runId, layer, e, no) {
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

function assignNumbers(db) {
  const runId = currentRunId(db);
  judgeRecord({ 種: '回', ある: runId !== null });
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

function assignSpecNumbersMain() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('番号を振るスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" assign-spec-numbers "<一時フォルダのパス>" の形で、もう一度実行する'));
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = assignNumbers(db);
  db.close();
  console.log(JSON.stringify(c));
}

// ======== check-link-proposals
// 目的: step 5-5 の実行者が書いた、案の組 1 つのつながりの案の JSON のうち、共通の確かめ(確かめる.mjs の形 の形と、確かめる.mjs のつながり の番号および根拠の引用がそのファイルのその行にあること)が確かめない範囲を確かめる。確かめる範囲は、組の番号、根拠のファイルと行が番号の指す組の記載の欄「場所」と同じであること、つながりの案の上流の引用と下流の引用が同じ語であること、案の重なり、1 つの下流に 5 件以上の上流が当たる案がないこと、下流の文が識別子(仕様の番号か文書の番号)で 5 件以上の上流を名指しているときは、その下流のつながりの案が名指した上流だけに当たること、欄「決まらない問い」が答え「決まらない」を持たないこと。--show を付けると、step 5-2 が一時フォルダの 組の記載/<組の番号>/組の記載.json に書くのと同じ、組の記載を標準出力に出す
// 引数: "<一時フォルダのパス>" <組の番号> か、"<一時フォルダのパス>" --show <組の番号>
// 読むもの: <一時フォルダのパス>/spec.db の proposal_group、仕様の表、run、<一時フォルダのパス>/つながりの案/<組の番号>.json(--show のときは読まない)
// 書くもの: 標準出力に「<組の番号>.json: 合う」の 1 行(--show のときは、組の記載の JSON)。外れたときは、標準エラーに「理由: 」(直す箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合う(--show は組の記載を出した)。1 は外れる箇所があるか、JSON として読めないか、作業中の spec.db を開けない。2 は引数の誤りか、組の番号がないか、確かめる案のファイルがない。5 は node:sqlite を使えない。6 は欄「決まらない問い」が答え「決まらない」を持つ
const MAX_UP_PER_DOWN = 5;

const SPEC_TABLE = { 要件: 'requirement', 基本設計: 'basic_design', 詳細設計: 'detailed_design' };

// 識別子から上流の仕様の番号の一覧を引く表。1 回の実行の間は仕様の表が変わらないので、呼び出し側が memo を渡すと、組の数だけ仕様の全件を読み直さずに、工程ごとに 1 回だけ作る
function upstreamIds(db, upLayer, memo) {
  if (memo.has(upLayer)) return memo.get(upLayer);
  const ids = new Map();
  const add = (id, no) => { if (!id) return; if (!ids.has(id)) ids.set(id, []); ids.get(id).push(no); };
  // 同じ spec.db なら、名指しの上流をいつも同じ順で返すため、仕様の番号の順に並べる
  for (const u of db.prepare(`SELECT spec_no, doc_no FROM ${SPEC_TABLE[upLayer]} WHERE status = '有効' ORDER BY spec_no`).all()) { add(u.spec_no, u.spec_no); add(u.doc_no, u.spec_no); }
  memo.set(upLayer, ids);
  return ids;
}

// 下流の文が識別子で名指した上流。キーは下流のキー、値は { ups: 上流の仕様の番号の一覧, ids: 文に書かれた識別子の一覧, idOf: 上流ごとの識別子 }。名指しのない下流は持たない。識別子は、上流の工程の有効な仕様の番号か文書の番号で、下流が自分の文頭に持つ文書の番号は数えない。idOf は、上流の仕様の番号ごとの、その上流を指す最初の識別子
function namedUpstreams(db, upLayer, downLayer, downs, memo = new Map()) {
  // 今の回の読み方を使うため、いちばん新しい回の行を先頭にする
  const runRow = db.prepare('SELECT reading_config FROM run ORDER BY run_id DESC LIMIT 1').get();
  const form = (runRow ? JSON.parse(runRow.reading_config).文書の番号の形 : null) ?? DEFAULT_READING.文書の番号の形;
  // 番号でつなぐ処理(link-by-number.mjs)と同じ切り出し方にする(前は英数字と「-」でつながらず、後ろは数字が続かない)
  const tokenRe = new RegExp(`(?<![A-Za-z0-9-])(?:REQ-[0-9]{4,}|BD-[0-9]{4,}|DD-[0-9]{5,}|${form})(?![0-9])`, 'g');
  const ids = upstreamIds(db, upLayer, memo);
  const own = SPEC_TABLE[downLayer] ? db.prepare(`SELECT doc_no FROM ${SPEC_TABLE[downLayer]} WHERE spec_no = ?`) : null;
  const out = new Map();
  for (const d of downs) {
    let text = String(d.text ?? '');
    const head = own?.get(d.key)?.doc_no;
    const at = head ? text.indexOf(head) : -1;
    if (at >= 0 && at <= 1) text = text.slice(at + head.length);
    // 同じ番号を 2 回書いた文の上流を 1 回だけ数え、仕様にない番号の形の語を名指しにしないため、重なりを除き、有効な番号だけを残す
    const hit = [...new Set(text.match(tokenRe) ?? [])].filter((t) => ids.has(t));
    // 名指しの上流の番号を、文の中の語の順によらず、毎回同じ並びにする。idOf は、同じ上流を指す識別子が 2 つ以上あるときに、文で最初のものを残すため、逆順にして渡す(fromEntries は、後の値で上書きする)
    if (hit.length > 0) out.set(d.key, { ups: [...new Set(hit.flatMap((t) => ids.get(t)))].sort(), ids: hit, idOf: Object.fromEntries([...hit].reverse().flatMap((t) => ids.get(t).map((no) => [no, t]))) });
  }
  return out;
}

function loadGroup(db, no, memo) {
  // 組の記載を、組を作ったときの並びのまま返すため、行を入れた順に並べる
  const rows = db.prepare('SELECT pair, feature, up_layer, down_layer, side, item_key, place, text FROM proposal_group WHERE group_no = ? ORDER BY rowid').all(no);
  if (rows.length === 0) return null;
  const 名指し = namedUpstreams(db, rows[0].up_layer, rows[0].down_layer, rows.filter((r) => r.side === 'down').map((r) => ({ key: r.item_key, text: r.text })), memo);
  const up = rows.filter((r) => r.side === 'up').map((r) => ({ key: r.item_key, place: r.place, text: r.text }));
  const allDown = rows.filter((r) => r.side === 'down').map((r) => ({ key: r.item_key, place: r.place, text: r.text }));
  // 名指した上流が 1 件から 4 件の下流は、案が入力から一意に決まるので、実行者に渡さず、名指しの案にする。5 件以上は、番号だけでは上流を絞れないので、実行者が決める
  const fixed = (d) => 名指し.has(d.key) && 名指し.get(d.key).ups.length < MAX_UP_PER_DOWN;
  return {
    名指し,
    名指しの案: allDown.filter(fixed).flatMap((d) => up.filter((u) => 名指し.get(d.key).ups.includes(u.key)).map((u) => ({ up: u, down: d, id: 名指し.get(d.key).idOf[u.key] }))),
    組の番号: no, 機能: rows[0].feature, 上流の工程: rows[0].up_layer, 下流の工程: rows[0].down_layer,
    up,
    down: allDown.filter((d) => !fixed(d)),
  };
}

// 実行者が読む、組の記載(番号、場所、文と、番号のすべての一覧)。欄「番号の一覧」は、確かめる.mjs のつながり が、上流と下流のどちらの番号でもよい欄を確かめるときに読む。名指しの案にした下流は持たない。step 5-2 が組ごとに一時フォルダへ書く
const groupView = (no, group) => ({ 組の番号: no, 機能: group.機能, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の記載: group.up.map((x) => ({ 番号: x.key, 場所: x.place, 文: x.text })), 下流の記載: group.down.map((x) => ({ 番号: x.key, 場所: x.place, 文: x.text })), 番号の一覧: [...group.up, ...group.down].map((x) => x.key) });

// 決まり 決まり/<名前>.sql を流す。問題があれば最初の 1 件で止まり、なければ 出す物 を返す
const SKILL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runRules = (name, inputs) => judgeSync({ rules: path.join(SKILL, 'scripts', '決まり', `${name}.sql`), inputs });
function settle({ 問題: [p], 出す物 }) {
  if (p) throw new LedgerError(p.終了, p.理由, p.直し方);
  return 出す物;
}
// 記録かファイルがないときに、止めるか、飛ばすか、残すかは、決まり 記録の有無.sql が決める
const judgeRecord = (事実) => settle(runRules('記録の有無', { 事実: { 中身: 事実 } })).判定;
// 文字列の値と欄の名前のすべてに f を当てる
const mapStrings = (v, f) => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => mapStrings(x, f)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), mapStrings(x, f)])) : v);
// NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字で戻るので、values のどの字にもない私用領域の字に替えて渡し(send)、戻った文の字を元に戻す(back)
function privateSwap(values) {
  const { 替える, 戻す } = 字を替える(values);
  return { send: (v) => mapStrings(v, 替える), back: 戻す };
}
// JSON をファイルに書き、決まり 書いた JSON の形.sql で、書いたファイルが形のファイル references/<名>.schema.json に合うかを確かめる。合わないときは止まる
function writeChecked(名, file, data, 次) {
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { send, back } = privateSwap(written);
  const [p] = runRules('書いた JSON の形', { 名: { 値: 名 }, 道: { 値: file }, 次: { 値: 次 }, 中身: { 中身: send(written) } }).問題;
  if (p) throw new LedgerError(p.終了, back(p.理由), p.直し方);
}
// 決まり つながりの案.sql に渡す、組の記載の形
const groupInput = (group) => ({ 中身: group && { 組の番号: group.組の番号, 上: group.up, 下: group.down, 名指し: [...(group.名指し ?? [])].map(([key, n]) => ({ key, ups: n.ups, ids: n.ids })) } });
// 案の JSON の、スキル独自の外れた箇所の一覧を返す。0 件なら合う
const verifyProposals = (data, group) => runRules('つながりの案', { 案: { 中身: { v: data } }, 組: groupInput(group) }).出す物.行;

// 5 件以上の上流を名指した下流のうち、実行者の案が 1 件もないものの案。下流が書いた識別子を文に持つ上流のうち、組の記載で先に並ぶ 1 件とつなぐ。形は「名指しの案」と同じ
function namedFallback(data, group) {
  const has = new Set(data.つながりの案.map((p) => p.下流の番号));
  return group.down.filter((d) => group.名指し.has(d.key) && !has.has(d.key)).flatMap((d) => {
    const n = group.名指し.get(d.key);
    const idIn = (u) => n.ids.find((id) => String(u.text).includes(id));
    const up = group.up.find((u) => n.ups.includes(u.key) && idIn(u));
    return up ? [{ up, down: d, id: idIn(up) }] : [];
  });
}

function checkLinkProposalsMain() {
  const args = process.argv.slice(2);
  const show = args[1] === '--show';
  const n = args.length === (show ? 3 : 2) ? Number(args.at(-1)) : NaN;
  const no = Number.isInteger(n) ? n : NaN;
  let group = null;
  if (!Number.isNaN(no)) {
    const db = openWork(args[0]);
    group = loadGroup(db, no);
    db.close();
  }
  const file = path.join(args[0] ?? '', 'つながりの案', `${no}.json`);
  const inputs = { 組: groupInput(group), 組の番号: { 値: String(no) }, 道: { 値: file } };
  if (show) inputs.見せるだけ = { 値: '1' };
  else if (group) try { inputs.案 = { 中身: { v: JSON.parse(fs.readFileSync(file, 'utf8')) } }; } catch (e) { inputs.案の誤り = { 値: String(e.message).split('\n')[0] }; }
  const out = settle(runRules('つながりの案', inputs));
  console.log(show ? JSON.stringify(groupView(no, group)) : out.表示[0]);
}

// ======== link-by-number
// 目的: 番号を書いた記載どうしを、番号でつなぐ。基本設計と詳細設計の文が上流の記載の番号(仕様の番号か文書の番号)を文中に書いた形、コードの関数の直前のコメント `// @impl DD-00001`、単体テストの名前の `[DD-00001]`、結合テストの名前の `[BD-0001]`、総合テストの名前の `[REQ-0001]` を読む。番号が仕様の番号に当たるときは仕様の番号を先に、当たらないときは文書の番号が 1 件に決まるときだけつなぎ、当たらない番号は、つなぎにせず、番号のない記載として残す。つないだ時点の両端の指紋を、つながりの表に持つ。番号でつないだつながり(origin が「番号」)は、実行のたびに作り直し、人が承認したつながり(origin が「承認」)は変えない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の requirement、basic_design、detailed_design、code_symbol、test_case、run、req_basic_link、basic_detail_link
// 書くもの: <一時フォルダのパス>/spec.db の req_basic_link、basic_detail_link、detail_code_link、test_link、code_symbol.ref_no、test_case.ref_no。標準出力に JSON({"要件と基本設計", "基本設計と詳細設計", "詳細設計とコード", "詳細設計と単体テスト", "基本設計と結合テスト", "要件と総合テスト"}。つないだ件数)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はつないだ(0 件でも 0)。1 は作業中の spec.db を開けない。2 は引数の誤り。5 は node:sqlite を使えない
const PAIR_NAMES = ['要件と基本設計', '基本設計と詳細設計', '詳細設計とコード', '詳細設計と単体テスト', '基本設計と結合テスト', '要件と総合テスト'];
const TEST_UP = { 単体: '詳細設計', 結合: '基本設計', 総合: '要件' };
// コードのコメントとテストの名前から、つなぐ先の番号だけを取り出すため、番号の形(英字 1 字から 4 字、「-」、数字 1 桁から 6 桁。例: DD-00001)を拾う正規表現
const REF_TOKEN = /[A-Za-z]{1,4}-[0-9]{1,6}/g;

// 工程ごとの有効な仕様を、仕様の番号と文書の番号で引ける形にする

function linkByNumber(db) {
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

function linkByNumberMain() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('番号でつなぐスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" link-by-number "<一時フォルダのパス>" の形で、もう一度実行する'));
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = linkByNumber(db);
  db.close();
  console.log(JSON.stringify(c));
}

// ======== find-unlinked-groups
// 目的: 番号でつながらなかった記載を、機能 1 つの、隣り合う工程の対(要件と基本設計、基本設計と詳細設計、詳細設計とコード、詳細設計と単体テスト、基本設計と結合テスト、要件と総合テスト)ごとの「案の組」にまとめる。案の組は、下流につながらない上流の記載(人が「下流なし」と承認したものを除く)か、上流につながらない下流の記載(人が「上流なし」と承認したものを除く)を持つ。1 つの組が持つ上流の記載は 30 件までとし、超えるときは組を分ける。1 つの組が持つ下流の記載は 60 件までとし、超えた分は組を分ける。組の中身は、作業中の spec.db の proposal_group の表に書く。上流につながらない下流の記載と、下流につながらない上流の記載は、人が今の指紋で「上流なし」か「下流なし」を承認したものを除き、すべて、どれかの組に入る。上流か下流の工程が、読んだファイルが 1 本もない工程(対象外)の対は、組を作らず、人にも聞かない。下流の文が識別子(仕様の番号か文書の番号)で上流を名指しているときは、その下流を名指された上流の機能の組に入れ、名指された上流は、つながりがあっても組に入れる(「下流なし」と承認した上流は除く)
// 引数: "<一時フォルダのパス>" [--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"](3 つは、そろえて付けるか、すべて付けない)
// 読むもの: 3 つのフォルダの下の、組の記載の欄「場所」が指すファイル(3 つを付けたときだけ)、<一時フォルダのパス>/spec.db の仕様の表、code_symbol、test_case、つながりの表、no_downstream、no_upstream、feature、source_file、run、../references/組の記載.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の proposal_group(実行のたびに作り直す)と、<一時フォルダのパス>/組の記載/<組の番号>/組の記載.json(案の組ごとに 1 つ。実行のたびに作り直す。step 5-5 の実行者が読む、組の記載。1 件から 4 件の上流を識別子で名指した下流は、step 5-6 が案を作るので持たない)と、3 つのフォルダを付けたときだけ、組の記載の欄「場所」が指すファイルの写し(<一時フォルダのパス>/組の記載/<組の番号>/<場所のファイルのパス>。確かめる.mjs のつながり が、根拠の引用がそのファイルのその行にあるかを確かめる元)。標準出力に JSON({"案の組の一覧": [{"組の番号", "機能", "上流の工程", "下流の工程", "上流の記載の件数", "下流の記載の件数"}], "案を出す組": "あり" か "なし"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は組を決めた(0 組でも 0)。1 は作業中の spec.db を開けないか、組の記載が形に合わない。2 は引数の誤り(3 つのフォルダの一部だけを付けたときを含む)。5 は node:sqlite を使えない
const CHUNK = 30;
const DOWN_LIMIT = 60;
const NO_FEATURE = '(機能なし)';
const place = (doc, line) => `${doc} ${line} 行`;
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));
// 対ごとの固定の文。同じ spec.db なら、組の分け方をいつも同じにするため、どの文も記載のキーの順に並べる。上流は、下流につながらず、「書かない」の承認もない記載。下流は、上流につながらず、「上流がない」の承認もない記載
const PAIRS = [
  {
    name: '要件と基本設計', up: '要件', down: '基本設計',
    upSql: "SELECT r.spec_no AS key, r.doc AS doc, r.line AS line, r.text AS text, r.fp AS fp FROM requirement r WHERE r.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) ORDER BY r.spec_no",
    downSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.bd = b.spec_no AND l.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = b.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
  },
  {
    name: '基本設計と詳細設計', up: '基本設計', down: '詳細設計',
    upSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.bd = b.spec_no AND y.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '詳細設計' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
    downSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.dd = d.spec_no AND y.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = d.spec_no AND n.layer = '詳細設計' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
  },
  {
    name: '詳細設計とコード', up: '詳細設計', down: 'コード',
    upSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
    downSql: "SELECT s.sym_key AS key, s.file AS doc, s.line AS line, s.name AS text, s.fp AS fp FROM code_symbol s WHERE NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.sym_key = s.sym_key AND c.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = s.sym_key AND n.layer = 'コード' AND n.fp_at_approval = s.fp) ORDER BY s.sym_key",
  },
  {
    name: '詳細設計と単体テスト', up: '詳細設計', down: '単体テスト',
    upSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = d.spec_no AND t.level = '単体') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = d.spec_no AND k.level = '単体' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = '単体テスト' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '単体' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '単体テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
  {
    name: '基本設計と結合テスト', up: '基本設計', down: '結合テスト',
    upSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = b.spec_no AND t.level = '結合') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = b.spec_no AND k.level = '結合' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '結合テスト' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '結合' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '結合テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
  {
    name: '要件と総合テスト', up: '要件', down: '総合テスト',
    upSql: "SELECT r.spec_no AS key, r.doc AS doc, r.line AS line, r.text AS text, r.fp AS fp FROM requirement r WHERE r.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = r.spec_no AND t.level = '総合') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = r.spec_no AND k.level = '総合' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '総合テスト' AND n.fp_at_approval = r.fp) ORDER BY r.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '総合' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '総合テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
];
// 上流と下流の工程のどちらも対象外でない対。対象外の工程は、案を出さず、人にも聞かない
function pairsInUse(db) {
  const absent = absentCols(db);
  return PAIRS.filter((p) => !absent.has(p.up) && !absent.has(p.down));
}
// 名指されうる上流。有効で、この下流の工程に「書かない」と承認されていないもの
const namableSql = (table) => `SELECT x.spec_no AS key, x.doc AS doc, x.line AS line, x.text AS text, x.fp AS fp FROM ${table} x WHERE x.status = '有効' AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = x.spec_no AND n.layer = ? AND n.fp_at_approval = x.fp)`;

// 機能の名前の引き方。要件の機能、要件につながる基本設計と詳細設計の機能、それ以外は、ファイルのパスが機能の名前か要件の文書の名前を含むかで決める
function featureFinder(db) {
  const name = new Map(db.prepare('SELECT spec_no, f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature').all().map((r) => [r.spec_no, r.name]));
  const bd = new Map();
  // 2 つ以上の上流を持つ記載は、先につないだ上流の機能にするため、行を入れた順に並べる
  for (const r of db.prepare("SELECT bd, req FROM req_basic_link WHERE state = '有効' ORDER BY rowid").all()) if (!bd.has(r.bd) && name.has(r.req)) bd.set(r.bd, name.get(r.req));
  const dd = new Map();
  // 2 つ以上の上流を持つ記載は、先につないだ上流の機能にするため、行を入れた順に並べる
  for (const r of db.prepare("SELECT dd, bd FROM basic_detail_link WHERE state = '有効' ORDER BY rowid").all()) if (!dd.has(r.dd) && bd.has(r.bd)) dd.set(r.dd, bd.get(r.bd));
  const stems = new Map();
  for (const r of db.prepare("SELECT r.doc AS doc, f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature WHERE r.status = '有効' GROUP BY r.doc, f.name").all()) {
    // 「01_貸出.md」のようなファイル名でも、機能の名前と比べられるようにするため、拡張子(最後の「.」以降)と、名前の頭の連番(数字と、続く「_」か「-」)を除く
    const stem = path.basename(String(r.doc)).replace(/\.[^.]*$/, '').replace(/^[0-9]+[_-]?/, '');
    for (const s of [r.name, stem]) if (s && s.length >= 2) stems.set(s.toLowerCase(), r.name);
  }
  // 長い手がかりを先に当てるため、長さの降順に並べ、同じ長さは文字の順に並べる(同じ入力で同じ機能を引くため)
  const keys = [...stems.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const guess = (p) => { const low = String(p).toLowerCase(); for (const k of keys) if (low.includes(k)) return stems.get(k); return null; };
  return { name, bd, dd, guess };
}

function findUnlinkedGroups(db) {
  const ff = featureFinder(db);
  const upFeature = (pair, it) => (pair.up === '要件' ? ff.name.get(it.key) : pair.up === '基本設計' ? ff.bd.get(it.key) : ff.dd.get(it.key)) ?? ff.guess(it.doc) ?? NO_FEATURE;
  db.exec('BEGIN');
  db.exec('DELETE FROM proposal_group');
  const ins = db.prepare('INSERT INTO proposal_group(group_no, pair, feature, up_layer, down_layer, side, item_key, place, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const out = [];
  let no = 0;
  for (const pair of pairsInUse(db)) {
    const byFeature = new Map();
    const slot = (f) => { if (!byFeature.has(f)) byFeature.set(f, { up: [], down: [] }); return byFeature.get(f); };
    const ups = db.prepare(pair.upSql).all();
    for (const it of ups) slot(upFeature(pair, it)).up.push(it);
    const downItems = db.prepare(pair.downSql).all();
    const named = namedUpstreams(db, pair.up, pair.down, downItems);
    const namable = new Map(db.prepare(namableSql(SPEC_TABLE[pair.up])).all(pair.down).map((x) => [x.key, x]));
    const listed = new Set(ups.map((x) => x.key));
    for (const it of downItems) {
      const features = new Set();
      for (const key of named.get(it.key)?.ups ?? []) {
        const u = namable.get(key);
        if (!u) continue;
        const f = upFeature(pair, u);
        features.add(f);
        if (!listed.has(key)) { listed.add(key); slot(f).up.push(u); }
      }
      for (const f of features.size > 0 ? features : [ff.guess(it.doc) ?? NO_FEATURE]) slot(f).down.push(it);
    }
    // 機能の名前の文字の順に並べ、同じ入力で組の番号が同じになるようにする
    for (const f of [...byFeature.keys()].sort()) {
      const { up, down } = byFeature.get(f);
      // 機能を決められなかった下流の記載は、どの機能の組でも候補にする。機能を決められなかった下流の記載だけの組も作り、上流につながらない下流の記載を 1 件も落とさない
      const downs = [...down, ...(f === NO_FEATURE ? [] : (byFeature.get(NO_FEATURE)?.down ?? []))];
      if (up.length === 0 && downs.length === 0) continue;
      // 機能を決められなかった下流の記載は、上流を持つほかの機能の組が、すべて候補に持つので、そのときは、この機能の組を作らない
      if (f === NO_FEATURE && up.length === 0 && [...byFeature].some(([k, v]) => k !== NO_FEATURE && v.up.length > 0)) continue;
      const upChunks = up.length === 0 ? [[]] : chunks(up, CHUNK);
      const downChunks = downs.length === 0 ? [[]] : chunks(downs, DOWN_LIMIT);
      for (const upChunk of upChunks) {
        for (const downChunk of downChunks) {
          no++;
          for (const it of upChunk) ins.run(no, pair.name, f, pair.up, pair.down, 'up', it.key, place(it.doc, it.line), it.text, it.fp);
          for (const it of downChunk) ins.run(no, pair.name, f, pair.up, pair.down, 'down', it.key, place(it.doc, it.line), it.text, it.fp);
          out.push({ 組の番号: no, 機能: f, 上流の工程: pair.up, 下流の工程: pair.down, 上流の記載の件数: upChunk.length, 下流の記載の件数: downChunk.length });
        }
      }
    }
  }
  db.exec('COMMIT');
  return { 案の組の一覧: out, 案を出す組: out.length > 0 ? 'あり' : 'なし' };
}

// 組の記載の欄「場所」(「<フォルダの名前>/<相対パス> <行> 行」)が指すファイルを、組のフォルダの下の同じパスに写す。確かめる.mjs のつながり は、組のフォルダを基準フォルダにして、根拠の引用を写しの行から探す。フォルダの名前は、3 つのフォルダの名前(basename)で決める
function copyCited(groupDir, items, roots) {
  const byName = new Map(roots.map((r) => [path.basename(path.resolve(r)), path.resolve(r)]));
  const done = new Set();
  const cited = [];
  for (const it of items) {
    // 写すファイルを探すため、場所の末尾の行番号を外し、ファイルのパスだけにする
    const m = /^(.*) [0-9]+ 行$/.exec(String(it.場所));
    if (!m || done.has(m[1])) continue;
    done.add(m[1]);
    // フォルダの名前から元の置き場を引くため、パスの最初の部分(フォルダの名前)と、残りの相対パスに分ける
    const [top, ...rest] = m[1].split('/');
    const root = byName.get(top);
    if (!root || rest.length === 0) continue;
    const from = path.join(root, ...rest);
    const ある = fs.existsSync(from);
    cited.push({ from, to: path.join(groupDir, m[1]), ある, ファイル: ある && fs.statSync(from).isFile() });
  }
  for (const i of judgeRecord({ 種: '写し', 一覧: cited.map(({ ある, ファイル }) => ({ ある, ファイル })) })) {
    const { from, to } = cited[i];
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

function findUnlinkedGroupsMain() {
  const argv = process.argv.slice(2);
  const named = {};
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (['--docs', '--code', '--tests'].includes(argv[i]) && i + 1 < argv.length) named[argv[i]] = argv[++i];
    else args.push(argv[i]);
  }
  const roots = ['--docs', '--code', '--tests'].map((k) => named[k]);
  const someRoots = roots.some((x) => x !== undefined);
  const missingRoots = someRoots ? ['--docs', '--code', '--tests'].filter((k) => named[k] === undefined) : [];
  if (args.length !== 1 || missingRoots.length > 0) {
    console.error(args.length !== 1 ? '理由: 案の組を決めるスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない' : `理由: --docs、--code、--tests の 3 つがそろっていない(足りない引数: ${missingRoots.join('、')})`);
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" find-unlinked-groups "<一時フォルダのパス>" [--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"] の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const r = findUnlinkedGroups(db);
  // 組の記載を組ごとのフォルダのファイルにし、step 5-5 の実行者がファイルを読むツールで読めるようにする。確かめる.mjs のつながり が、組のフォルダを基準フォルダにして、先のファイル「組の記載.json」を読む
  const dir = path.join(args[0], '組の記載');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const memo = new Map();
  for (const g of r.案の組の一覧) {
    const view = groupView(g.組の番号, loadGroup(db, g.組の番号, memo));
    fs.mkdirSync(path.join(dir, String(g.組の番号)), { recursive: true });
    writeChecked('組の記載', path.join(dir, String(g.組の番号), '組の記載.json'), view, '作業中の spec.db の proposal_group の表の中身を確かめてから、もう一度実行する');
    if (someRoots) copyCited(path.join(dir, String(g.組の番号)), [...view.上流の記載, ...view.下流の記載], roots);
  }
  db.close();
  console.log(JSON.stringify(r));
}

// ======== find-unanswered-items
// 目的: 上流か下流のつながりがなく、承認も、却下の答えも、今は決めないの答えもない記載(上流なしか下流なしの答えを持たない記載)を、作業中の spec.db から見つける部品。対象は、有効な仕様、関数、テストケースのすべて。ただし、上流か下流の工程が対象外(読んだファイルが 1 本もない)の対は見ない。つながりの案を出す組に入らなかった記載と、AI の案のどれにも入らなかった記載も、この部品が見つける。decide-ask-mode.mjs が、見つけた記載を「上流なし」か「下流なし」の候補として pending の表に書いて人に聞き、check-ledger-ready.mjs が、答えのない記載が 1 件でもあれば書き出しを止める
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: 引数の DB の source_file、find-unlinked-groups.mjs の PAIRS が決める仕様の表、code_symbol、test_case、つながりの表、no_downstream、no_upstream、approval、pending
// 書くもの: insertUnansweredPending が、pending の表に「下流なしの案」と「上流なしの案」の行を書く(findUnansweredItems は書かない)
// 終了コード: 0 は正常
const cut = (s) => (String(s).length > 50 ? `${String(s).slice(0, 50)}…` : String(s));
// 却下の答えの種類。同じ指紋の却下は、答えを持つ記載として数える(却下した記載は、抜けとして仕様管理票に残る)
const REJECT_KINDS = ["下流なし却下", "上流なし却下", "聞き直し却下"];

// 答えを持たない記載の一覧。pair は対の名前、side は 'up'(下流のつながりがない上流の記載)か 'down'(上流のつながりがない下流の記載)。どれが答えを持たないかは、決まり 答えのない記載.sql が決める
function findUnansweredItems(db) {
  const rows = (sql, ...a) => db.prepare(sql).all(...a).map((r) => Object.values(r));
  const items = [];
  const 記載 = [];
  for (const pair of pairsInUse(db)) {
    for (const [side, sql] of [['up', pair.upSql], ['down', pair.downSql]]) {
      for (const it of db.prepare(sql).all()) {
        items.push({ pair: pair.name, up: pair.up, down: pair.down, side, key: it.key, doc: it.doc, line: it.line, text: it.text, fp: it.fp });
        記載.push({ 側: side, 番号: it.key, 列: pair.down, 指紋: contentHash(side === 'up' ? '下流なし' : '上流なし', it.key, it.fp, pair.down) });
      }
    }
  }
  // 承認したときの指紋が今と違う「書かない」の承認は、聞き直しの候補が持つので、ここでは数えない
  const 材料 = {
    記載,
    却下: db.prepare(`SELECT content_hash AS h FROM approval WHERE kind IN (${REJECT_KINDS.map(() => '?').join(', ')})`).all(...REJECT_KINDS).map((r) => r.h),
    待ち: { up: rows('SELECT up_no, col FROM pending WHERE up_no IS NOT NULL'), down: rows('SELECT down_no, col FROM pending WHERE down_no IS NOT NULL') },
    承認: { up: rows('SELECT no, layer FROM no_downstream'), down: rows('SELECT no, layer FROM no_upstream') },
  };
  return runRules('答えのない記載', { 材料: { 中身: privateSwap(材料).send(材料) } }).出す物.行.map((i) => items[i]);
}

// 答えを持たない記載を、「下流なし」か「上流なし」の候補として pending の表に書く。書いた件数を返す
function insertUnansweredPending(db) {
  const items = findUnansweredItems(db);
  const ins = db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, ?, ?, ?)');
  for (const it of items) {
    if (it.side === 'up') {
      ins.run('下流なしの案', it.down, reqOfSpec(db, it.up, it.key), it.key, null, `${place(it.doc, it.line)}「${cut(it.text)}」は、${it.down}につながる記載がありません。${it.down}に書かなくてよいですか(つながりの案に入らなかった記載)。`, JSON.stringify({ 組: null, 上流の工程: it.up, 下流の工程: it.down, 上流の指紋: it.fp, 根拠の引用: '' }));
    } else {
      ins.run('上流なしの案', it.down, null, null, it.key, `${place(it.doc, it.line)}「${cut(it.text)}」は、上流の${it.up}につながる記載がありません。上流の${it.up}に書かれなくてよいですか(つながりの案に入らなかった記載)。`, JSON.stringify({ 組: null, 上流の工程: it.up, 下流の工程: it.down, 下流の指紋: it.fp, 根拠の引用: '' }));
    }
  }
  return items.length;
}

// ======== decide-ask-mode
// 目的: 人に承認してもらう候補を集め、聞き方を決める。候補は、上流か下流のつながりがなく、承認も却下も今は決めないの答えもない記載(find-unanswered-items.mjs が見つけ、このスクリプトが pending の表に「上流なし」か「下流なし」の候補として書く)と、作業中の spec.db の pending の表の行(今の回で「今は決めない」と答えたものを除く)と、承認したときの両端の指紋が今の中身と違う承認(使わずに、その分だけ聞き直す)とする。対象外(読んだファイルが 1 本もない)の工程の行と承認は、「同じ仕様か」を除いて候補にしない。聞き方は、0 件が「なし」、1 件から 4 件が「ユーザー確認」、5 件から 10 件が「番号付きの一覧」、11 件以上が「組」(10 件ずつ)とする。前の回がなく、候補が 51 件以上のときは、欄「初回で多いか」を「はい」にし、候補を機能の名前の順に並べてから番号を振る
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/spec.db の source_file、pending、approval、つながりの表、no_downstream、no_upstream、仕様の表、run、entry_version、code_symbol、test_case、feature、../references/承認の候補の一覧.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の pending(答えを持たない記載の候補の行)と、<一時フォルダのパス>/承認の候補の一覧.json と、標準出力に同じ JSON(聞き方が「組」のときは、欄「聞き方」「初回で多いか」「候補の件数」だけ。前の聞き方の <一時フォルダのパス>/答え/、組の一覧.json、承認の候補を見る.html は、候補の番号が変わるので消す)({"候補": [{"候補の番号", "種類", "機能", "上流の記載", "下流の記載", "質問の文", "元"}], "聞き方", "初回で多いか", "質問の文"(番号付きの一覧のときだけ)})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は候補を集めた(0 件でも 0)。1 は作業中の spec.db を開けないか、承認の候補の一覧が形に合わない。2 は引数の誤り。5 は node:sqlite を使えない
const ANSWER_HELP = '答えの書き方: 承認 1,2 却下 3 今は決めない 4(書かなかった番号は、今は決めない)';
const FIRST_MANY = 51;

function oldText(db, no, fp) {
  // 同じ指紋の文が 2 つ以上の回にあるときは、いちばん新しい回の文を使うため、新しい回を先頭にする
  return db.prepare('SELECT text FROM entry_version WHERE spec_no = ? AND fp = ? ORDER BY run_id DESC LIMIT 1').get(no, fp)?.text ?? null;
}
// 承認したあとに中身が変わった承認の一覧(聞き直す候補)。固定の文で探す
const STALE = [
  { 表: 'req_basic_link', sql: "SELECT l.req AS up, l.bd AS down, l.req_fp AS upfp, l.bd_fp AS downfp, r.fp AS upnow, b.fp AS downnow, r.text AS uptext, b.text AS downtext, 'つながり' AS what FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req AND r.status = '有効' JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' WHERE l.origin = '承認' AND l.state = '有効' AND (l.req_fp <> r.fp OR l.bd_fp <> b.fp)", layer: '要件' },
  { 表: 'basic_detail_link', sql: "SELECT l.bd AS up, l.dd AS down, l.bd_fp AS upfp, l.dd_fp AS downfp, b.fp AS upnow, d.fp AS downnow, b.text AS uptext, d.text AS downtext, 'つながり' AS what FROM basic_detail_link l JOIN basic_design b ON b.spec_no = l.bd AND b.status = '有効' JOIN detailed_design d ON d.spec_no = l.dd AND d.status = '有効' WHERE l.origin = '承認' AND l.state = '有効' AND (l.bd_fp <> b.fp OR l.dd_fp <> d.fp)", layer: '基本設計' },
  { 表: 'detail_code_link', sql: "SELECT l.dd AS up, l.sym_key AS down, l.dd_fp AS upfp, l.sym_fp AS downfp, d.fp AS upnow, s.fp AS downnow, d.text AS uptext, s.name AS downtext, 'つながり' AS what FROM detail_code_link l JOIN detailed_design d ON d.spec_no = l.dd AND d.status = '有効' LEFT JOIN code_symbol s ON s.sym_key = l.sym_key WHERE l.origin = '承認' AND l.state = '有効' AND (l.dd_fp <> d.fp OR s.sym_key IS NULL OR l.sym_fp <> s.fp)", layer: '詳細設計' },
  { 表: 'test_link', sql: "SELECT k.level AS level, k.spec_no AS up, k.test_key AS down, k.spec_fp AS upfp, k.test_fp AS downfp, x.fp AS upnow, t.fp AS downnow, x.text AS uptext, t.name AS downtext, 'つながり' AS what FROM test_link k JOIN (SELECT spec_no, fp, text FROM requirement WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効') x ON x.spec_no = k.spec_no LEFT JOIN test_case t ON t.test_key = k.test_key WHERE k.origin = '承認' AND k.state = '有効' AND (k.spec_fp <> x.fp OR t.test_key IS NULL OR k.test_fp <> t.fp)", layer: null },
  { 表: 'no_downstream', sql: "SELECT n.layer AS layer2, n.no AS up, NULL AS down, n.fp_at_approval AS upfp, NULL AS downfp, x.fp AS upnow, NULL AS downnow, x.text AS uptext, NULL AS downtext, n.layer || 'に書かない' AS what FROM no_downstream n JOIN (SELECT spec_no, fp, text FROM requirement WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効') x ON x.spec_no = n.no WHERE n.fp_at_approval <> x.fp", layer: null },
  { 表: 'no_upstream', sql: "SELECT n.layer AS layer2, n.no AS up, NULL AS down, n.fp_at_approval AS upfp, NULL AS downfp, x.fp AS upnow, NULL AS downnow, x.text AS uptext, NULL AS downtext, '上流に書かない' AS what FROM no_upstream n JOIN (SELECT spec_no AS k, fp, text FROM basic_design WHERE status = '有効' UNION ALL SELECT spec_no, fp, text FROM detailed_design WHERE status = '有効' UNION ALL SELECT sym_key, fp, name FROM code_symbol UNION ALL SELECT test_key, fp, name FROM test_case) x ON x.k = n.no WHERE n.fp_at_approval <> x.fp", layer: null },
];

// 聞き直しの行が関わる工程の列。表ごとの両端と、「書かない」の承認の工程
// 候補を仕様管理票のどの列に出すかを決めるため、仕様の番号の頭の文字(BD-、DD-)から、その仕様の工程の列を決める。要件は列を持たないので null にする
const PREFIX_LAYER = (no) => (/^BD-/.test(no) ? '基本設計' : /^DD-/.test(no) ? '詳細設計' : null);
const staleLayers = (table, r) => ({
  req_basic_link: ['基本設計'], basic_detail_link: ['基本設計', '詳細設計'], detail_code_link: ['詳細設計', 'コード'],
  test_link: [PREFIX_LAYER(r.up), `${r.level}テスト`], no_downstream: [PREFIX_LAYER(r.up), r.layer2], no_upstream: [r.layer2],
}[table]);

function collectCandidates(db) {
  const absent = absentCols(db);
  const featureOf = (req) => (req ? db.prepare('SELECT f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature WHERE r.spec_no = ?').get(req)?.name : null) ?? '(機能なし)';
  // 候補の番号を、同じ spec.db ならいつも同じにするため、書いた順(pending_id)に並べる
  const waiting = db.prepare('SELECT pending_id, kind, col, req, up_no, down_no, question, detail FROM pending ORDER BY pending_id').all().map((p) => ({ p, detail: JSON.parse(p.detail ?? '{}') }));
  const stale = STALE.flatMap((s) => db.prepare(s.sql).all().map((r) => ({ s, r, 元: { 表: s.表, 上流: r.up, 下流: r.down, ...(r.layer2 ? { 工程: r.layer2 } : {}) } })));
  // どの行を候補にするかは、決まり 聞く候補.sql が決める
  const 材料 = {
    対象外: [...absent],
    待ち: waiting.map(({ p, detail }) => ({ 後回し: !!detail.deferred, 元: detail.deferred && detail.元 ? JSON.stringify(detail.元) : null, 種類: p.kind, 列: [p.col, detail.上流の工程] })),
    聞き直し: stale.map(({ s, r, 元 }) => ({ 元: JSON.stringify(元), 列: staleLayers(s.表, r) })),
  };
  const asked = runRules('聞く候補', { 材料: { 中身: privateSwap(材料).send(材料) } }).出す物;
  const cands = asked.待ち.map((i) => {
    const { p } = waiting[i];
    return { 種類: p.kind, 機能: featureOf(p.req), 上流の記載: p.up_no, 下流の記載: p.down_no, 質問の文: p.question, 元: { 表: 'pending', pending_id: p.pending_id } };
  });
  for (const i of asked.聞き直し) {
    const { s, r, 元 } = stale[i];
    // 上流の番号の前の部分(REQ-、BD-、DD-)で、上流の記載がどの工程の仕様かを決めるため
    const layer = s.layer ?? (/^REQ-/.test(r.up) ? '要件' : /^BD-/.test(r.up) ? '基本設計' : /^DD-/.test(r.up) ? '詳細設計' : null);
    const old = oldText(db, r.up, r.upfp);
    // 下流が文書の仕様の番号(REQ-、BD-、DD-で始まる)のときだけ、承認したときの文を探し、コードとテストの名前では探さないため
    const oldDown = r.down && /^(REQ|BD|DD)-/.test(r.down) ? oldText(db, r.down, r.downfp) : null;
    const parts = [`承認した「${r.what}」(${r.up}${r.down ? ` と ${r.down}` : ''})は、承認したあとに記載が変わりました`];
    if (r.upfp !== r.upnow) parts.push(`${r.up} の承認したときの文: 「${old ? excerpt(old, [r.uptext]) : '残っていない'}」、今の文: 「${excerpt(r.uptext, old ? [old] : [])}」`);
    if (r.down && r.downfp !== r.downnow) parts.push(`${r.down} の承認したときの文: 「${oldDown ? excerpt(oldDown, [r.downtext ?? '']) : '残っていない'}」、今の文: 「${r.downtext ? excerpt(r.downtext, oldDown ? [oldDown] : []) : '今の文書、コード、テストにない'}」`);
    cands.push({ 種類: '聞き直し', 機能: featureOf(layer ? reqOfSpec(db, layer, r.up) : null), 上流の記載: r.up, 下流の記載: r.down, 質問の文: `${parts.join('。')}。今の中身でも承認しますか。`, 元 });
  }
  return cands.map((c, i) => ({ 候補の番号: i + 1, ...c }));
}

function askModeOf(n) {
  return n === 0 ? 'なし' : n <= 4 ? 'ユーザー確認' : n <= 10 ? '番号付きの一覧' : '組';
}
const listText = (cands) => `承認の候補が ${cands.length} 件あります。${ANSWER_HELP}\n${cands.map((c) => `${c.候補の番号}. [${c.種類}] ${c.質問の文}`).join('\n')}`;

function decideAskModeMain() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('聞き方を決めるスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" decide-ask-mode "<一時フォルダのパス>" の形で、もう一度実行する'));
    process.exit(2);
  }
  const db = openWork(args[0]);
  // 上流か下流のつながりがなく、答えもない記載を、「上流なし」か「下流なし」の候補にして、人に聞く
  insertUnansweredPending(db);
  const cands = collectCandidates(db);
  const runs = Number(db.prepare('SELECT COUNT(*) AS n FROM run').get().n);
  db.close();
  const mode = askModeOf(cands.length);
  const many = runs <= 1 && cands.length >= FIRST_MANY;
  // 初回で多いときは、同じ機能の候補が続く番号になるように、機能の名前の順に並べてから番号を振り直す。組は番号の順に切る
  if (many) cands.sort((a, b) => (a.機能 < b.機能 ? -1 : a.機能 > b.機能 ? 1 : 0)).forEach((c, i) => { c.候補の番号 = i + 1; });
  const out = { 候補: cands, 聞き方: mode, 初回で多いか: many ? 'はい' : 'いいえ' };
  if (mode === '番号付きの一覧') out.質問の文 = listText(cands);
  // 前の聞き方の答えの文と組の一覧と見る HTML は、候補の番号が変わるので、消す
  for (const name of ['答え', '組の一覧.json', '承認の候補を見る.html']) fs.rmSync(path.join(args[0], name), { recursive: true, force: true });
  fs.mkdirSync(args[0], { recursive: true });
  writeChecked('承認の候補の一覧', path.join(args[0], '承認の候補の一覧.json'), out, '作業中の spec.db の pending の表の中身を確かめてから、もう一度実行する');
  // 聞き方が「組」のときは、候補が多いので、標準出力には聞き方と件数だけを出し、候補の全件は承認の候補の一覧.json に置く(組に分ける step が、そのファイルを読む)
  console.log(JSON.stringify(mode === '組' ? { 聞き方: mode, 初回で多いか: out.初回で多いか, 候補の件数: cands.length } : out));
}

// ======== check-inputs
// 目的: 確定した入力を確かめ、読み方を決める。依頼の文の設定の値(引数 --setting のファイルの JSON)を受けたときは、形のファイル ../共通/references/文書の読み方の設定.schema.json で確かめ、仕様管理のフォルダの 文書の読み方の設定.json の今の中身と比べて、ファイルがないときと中身が違うときは、一時フォルダに写しを書いて、書く一覧に出す(仕様管理のフォルダへは書かない)。node:sqlite を使えない版では、理由「node を 22.5 以上にする」を出して終了コード 5 で止まる。設計の文書、コード、テストのフォルダを読めないとき、設定の値か設定のファイルの形が違うとき、前の回の spec.db の版がスキルの版(整数 2)と違うときは、理由と次にすることを出して終了コード 1 で止まる。設定の形が違うときの次にすることは、「依頼の文の設定の値を直して、もう一度実行する」とする。既定の読み方は、設計の文書のフォルダの下の 要件/、基本設計/、詳細設計/ と、テストのフォルダの下の unit/、integration/、e2e/、見出しの深さ 1、文書の番号の形 [A-Z]{1,4}-[0-9]{1,5} とし、設定があるときは、欄ごとにその値で置き換える
// 引数: --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--ledger "<仕様管理のフォルダ>"] [--setting "<設定の値の JSON を書いたファイル>"] [--config "<文書の読み方の設定.json か「なし」>"] [--prev "<前の回の spec.db か「なし」>"]。--ledger を渡すと、そのフォルダの直下の 文書の読み方の設定.json と spec.db があるときだけ、設定と前の回として使う(直下だけを見て、下のフォルダは見ない。0 件のときは、設定は既定の値、前の回はなし)。--setting は --ledger と一緒に渡し、設定のファイルより先に使う。--config と --prev は、--ledger より先に使う [--tmp "<一時フォルダのパス>"](--setting のときは必須)
// 読むもの: 3 つのフォルダ(読めるかだけ)、仕様管理のフォルダの直下の 文書の読み方の設定.json と spec.db の有無、--setting のファイル(依頼の文の設定の値の JSON。--setting を受けたときだけ)、設定のファイル、前の回の spec.db の db_meta、../../共通/references/文書の読み方の設定.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: --setting の値が今の設定と違うときは <一時フォルダのパス>/文書の読み方の設定.json。標準出力に JSON({"読み方"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。確かめの一時のファイルを環境変数 TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は確かめた。4 は確かめて、中身が違う 文書の読み方の設定.json が既にある(上書きするパスは、標準出力の欄「書く一覧」の「書く先」)。1 はフォルダか設定か前の回の spec.db に誤りがある。2 は引数の誤り。5 は node:sqlite を使えない
// 合否と設定の扱いは 決まり/入力の確かめ.sql が決める
// 設定の 1 つのファイルの事実。誤り は JSON として読めないとき、値の外れ は readReadingConfig が断ったとき(理由の文から、ファイルのパスの部分を除く)
function settingFacts(file, 名) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { 名, 誤り: String(e.message).split('\n')[0] }; }
  const facts = { 名, 道: path.resolve(file), 字: `${JSON.stringify(raw, null, 2)}\n` };
  try { readReadingConfig(file); } catch (e) { if (!(e instanceof LedgerError)) throw e; Object.assign(facts, { 断りの理由: e.reason, 元の道: file }); }
  return facts;
}

function checkInputsMain() {
  requireSqlite();
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests', '--ledger', '--setting', '--config', '--prev', '--tmp']);
  const named = a && a.pos.length === 0 ? a.named : null;
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  const inLedger = (name) => { const f = named?.['--ledger'] ? path.join(named['--ledger'], name) : null; return f && fs.existsSync(f) ? f : null; };
  const inputs = { スキルのフォルダ: { 値: SKILL }, 引数: { 中身: named }, 事実: { 中身: { 読める: ['--docs', '--code', '--tests'].map((k) => readable(named?.[k])), 台帳の設定: inLedger('文書の読み方の設定.json'), 台帳の前の回: inLedger('spec.db') } } };
  const { 設定の元, 前の回: prev } = settle(runRules('入力の確かめ', inputs)).決め[0];
  const asked = named['--setting'] !== undefined;
  const now = asked ? path.join(named['--ledger'], '文書の読み方の設定.json') : null;
  const facts = 設定の元 === null ? null : settingFacts(設定の元, asked ? '依頼の文の設定の値' : `文書の読み方の設定 ${設定の元}`);
  if (asked) Object.assign(facts, { 今ある: fs.existsSync(now), 今と同じ: read(now) === facts.字 });
  const { 書き込み: written } = settle(runRules('入力の確かめ', { ...inputs, 設定: { 中身: facts } })).決め[0];
  // 仕様管理のフォルダへは、SKILL.md の step がこの一時のファイルを読んで書く
  const copy = written === '新規' || written === '上書き' ? path.join(named['--tmp'], '文書の読み方の設定.json') : null;
  if (copy) fs.writeFileSync(copy, facts.字);
  const cfg = copy ?? now ?? 設定の元;
  const reading = readReadingConfig(cfg);
  if (prev) openLedger(prev).close();
  const docs = named['--docs'];
  const tests = named['--tests'];
  console.log(JSON.stringify({
    読み方: {
      工程ごとの文書のフォルダ: Object.fromEntries(Object.entries(reading.文書のフォルダ).map(([k, v]) => [k, path.join(docs, v)])),
      コードのフォルダ: named['--code'],
      工程ごとのテストのフォルダ: Object.fromEntries(Object.entries(reading.テストのフォルダ).map(([k, v]) => [k, path.join(tests, v)])),
      見出しの深さ: reading.見出しの深さ,
      文書の番号の形: reading.文書の番号の形,
      設定の出どころ: asked ? '依頼の文の設定の値' : 設定の元 ?? '既定の値',
      設定のパス: cfg ?? 'なし',
      設定の書き込み: written,
      書く一覧: copy ? [{ 一時フォルダのパス: copy, 書く先: now }] : [],
      前の回の有無: prev !== null,
      '前の回の spec.db のパス': prev ?? 'なし',
    },
  }));
  // 既にあるファイルの上書きは、人の答えを待つので、呼び出し側が分かれる終了コードにする
  if (written === '上書き') process.exitCode = 4;
}

// ======== collect-proposals
// 目的: step 5-5 が書いたつながりの案の JSON のすべてを読み、作業中の spec.db の pending の表に、問い合わせ中の案として書く。下流の文が識別子(仕様の番号か文書の番号)で 1 件から 4 件の上流を名指しているときは、名指した上流のすべてとのつながりの案を、案の組から自分で作って、同じ表に書く。5 件以上を名指していて、実行者の案が 1 件もないときは、その識別子を文に持つ上流のうち、組の記載で先に並ぶ 1 件との案を作って書く。承認前の案は、つながりの表に書かない。人が前に却下した案(承認の記録に、同じ両端の指紋の却下がある案)は書かない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/つながりの案/ の下の JSON のすべてと、<一時フォルダのパス>/spec.db の proposal_group、仕様の表、run、approval、../references/つながりの案.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の pending。標準出力に JSON({"つながりの案"}。書いた件数)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた(案が 0 件でも 0)。1 は案の JSON か spec.db を読めないか、案が形に合わないか、組にない番号がある。2 は引数の誤り。5 は node:sqlite を使えない
const COL = { 基本設計: '基本設計', 詳細設計: '詳細設計', コード: 'コード', 単体テスト: '単体テスト', 結合テスト: '結合テスト', 総合テスト: '総合テスト' };

// 案のファイル 1 つを読む。組があるか、読めるか、形と番号と引用が合うかは、決まり つながりの案.sql が決め、合わないときは止まる。合うときは読んだ JSON を返す
function readProposal(file, no, group) {
  let data, 誤り;
  if (group) try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { 誤り = String(e.message).split('\n')[0]; }
  const keys = { 上: group?.up.map((x) => x.key), 下: group?.down.map((x) => x.key) };
  const { send, back } = privateSwap([data, 誤り, keys]);
  const inputs = { 集める: { 値: '1' }, 道: { 値: file }, 組の番号: { 値: String(no) }, 組: groupInput(group) };
  if (誤り !== undefined) inputs.案の誤り = { 値: send(誤り) };
  else if (group) { inputs.案 = { 中身: { v: data } }; inputs.写 = { 中身: send({ v: data, ...keys }) }; }
  const { 問題: [p], 出す物 } = runRules('つながりの案', inputs);
  if (p) throw new LedgerError(p.終了, back(出す物.理由), p.直し方);
  return data;
}

// 案の JSON を読んで、pending の行にする。承認の記録の却下と重なる案は書かない
function collectProposals(db, tmp) {
  const dir = path.join(tmp, 'つながりの案');
  const count = { つながりの案: 0 };
  const rejected = new Set(db.prepare("SELECT content_hash AS h FROM approval WHERE kind = 'つながり却下'").all().map((r) => r.h));
  const fpOf = db.prepare("SELECT fp FROM proposal_group WHERE group_no = ? AND item_key = ? LIMIT 1");
  const ins = db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, ?, ?, ?)');
  // 組の番号の名前(1.json、2.json ...)のファイルだけを取り、「10.json」が「9.json」の後ろに来るよう、名前の数で小さい順に並べる
  const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /^[0-9]+\.json$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  const addLink = (no, group, u, d, quote) => {
    const upFp = fpOf.get(no, u.key).fp; const downFp = fpOf.get(no, d.key).fp;
    if (rejected.has(contentHash('つながり', u.key, upFp, d.key, downFp))) return;
    ins.run('つながりの案', COL[group.下流の工程], reqOfSpec(db, group.上流の工程, u.key), u.key, d.key, `${u.place}「${cut(u.text)}」と ${d.place}「${cut(d.text)}」は、つながりますか(根拠の語: ${quote})。`, JSON.stringify({ 組: no, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の指紋: upFp, 下流の指紋: downFp, 根拠の引用: quote }));
    count.つながりの案++;
  };
  const memo = new Map();
  db.exec('BEGIN');
  try {
    // 名指しの案は、案の JSON の有無によらず、すべての案の組から作る
    // 同じ spec.db なら、案を書く順をいつも同じにするため、組の番号の順に並べる
    for (const { no } of db.prepare('SELECT DISTINCT group_no AS no FROM proposal_group ORDER BY group_no').all()) {
      const group = loadGroup(db, no, memo);
      for (const p of group.名指しの案) addLink(no, group, p.up, p.down, p.id);
    }
    for (const f of files) {
      const no = parseInt(f, 10);
      const group = loadGroup(db, no, memo);
      const data = readProposal(path.join(dir, f), no, group);
      const up = new Map(group.up.map((x) => [x.key, x]));
      const down = new Map(group.down.map((x) => [x.key, x]));
      for (const p of data.つながりの案) addLink(no, group, up.get(p.上流の番号), down.get(p.下流の番号), p.上流の根拠の引用);
      for (const p of namedFallback(data, group)) addLink(no, group, p.up, p.down, p.id);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

function collectProposalsMain() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('案を問い合わせ中として書くスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" collect-proposals "<一時フォルダのパス>" の形で、もう一度実行する'));
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = collectProposals(db, args[0]);
  db.close();
  console.log(JSON.stringify(c));
}

// ======== apply-answers
// 目的: 人の答え(答えの文のファイル)を読み、承認の候補ごとに、承認、却下、今は決めないを作業中の spec.db に反映する。承認は、approval の表に追記だけで残し(承認した中身のハッシュを持つ)、承認したつながりは、承認したときの両端の指紋と approval_id を添えて、つながりの表に書く。「同じ仕様」と承認した記載は前の番号を引き継ぎ、そうでない記載は新しい番号を振って前の番号を削除にし、番号を振った記載には番号でのつなぎを行う。却下は approval の表に残し、両端の指紋が同じ間は聞き直さない。「今は決めない」は、pending の表に残す。読める答えは反映し、読めない答えの候補だけを残して、その番号を標準出力に出す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/承認の候補の一覧.json、<一時フォルダのパス>/組の一覧.json(組のとき)、<一時フォルダのパス>/答え/ の下の答えの文のファイル、<一時フォルダのパス>/spec.db、../references/組の一覧.つながり.json、../references/承認の候補の一覧.schema.json、../references/組の一覧.schema.json(組のとき)、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の approval、つながりの表、no_downstream、no_upstream、pending、仕様の表、entry_version、entry_now.spec_no。標準出力に JSON({"承認した件数", "却下した件数", "決めなかった件数", "引き継いだ番号の件数", "新しく振った番号の件数"}。読めない候補があるときは、欄「読めない候補の番号」も持つ)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は反映した。1 は承認の候補の一覧、組の一覧、spec.db のどれかを読めないか形に合わない。2 は引数の誤り。5 は node:sqlite を使えない
// 承認の候補の一覧か組の一覧のファイルを読む。読めるか、形に合うか、組の番号が承認の候補の一覧にあるかは、決まり 答えの入力.sql が決め、合わないときは止まる。合うときは読んだ JSON を返す
function readChecked(種, 道, 一時) {
  let 中身, 誤り;
  try { 中身 = JSON.parse(fs.readFileSync(道, 'utf8')); } catch (e) { 誤り = String(e.message).split('\n')[0]; }
  const { send, back } = privateSwap([中身, 誤り]);
  const inputs = { 種: { 値: 種 }, 道: { 値: 道 }, 一時: { 値: 一時 } };
  if (誤り === undefined) inputs.中身 = { 中身: send(中身) }; else inputs.誤り = { 値: send(誤り) };
  const [p] = runRules('答えの入力', inputs).問題;
  if (p) throw new LedgerError(p.終了, back(p.理由), p.直し方);
  return 中身;
}

// 戻り値: 組の一覧の候補の番号のうち、承認の候補の一覧にないものの文の一覧
const checkGroupNumbers = (groupsJson, dir) => runRules('答えの入力', { 種: { 値: '組' }, 道: { 値: path.join(dir, '組の一覧.json') }, 一時: { 値: dir }, 中身: { 中身: groupsJson } }).出す物.番号の外れ;

const LEVEL_OF = { 単体テスト: '単体', 結合テスト: '結合', 総合テスト: '総合' };

// 答えの文「承認 1,2 却下 3 今は決めない 4」を、番号ごとの答えにする。形が読めるかと、番号ごとの答えは、決まり 答えの文.sql が決め、読めないときは null
function parseAnswerText(text, valid) {
  // NUL と片方だけのサロゲートは SQL を通ると変わるので、答えの文に使えない字 U+FFFD にして渡す
  const 字 = String(text).replace(/\0/g, '\uFFFD').toWellFormed();
  const { 答え } = runRules('答えの文', { 答え: { 中身: { 字, 番号: [...valid] } } }).出す物;
  return 答え && new Map(答え);
}

// 答えの文のファイルを読み、番号ごとの答えにする。番号ごとの答えと、読めないかは、決まり 答えの割り当て.sql が決める
function readAnswers(tmp, list) {
  const dir = path.join(tmp, '答え');
  const read = (name) => { try { return fs.readFileSync(path.join(dir, `${name}.txt`), 'utf8').trim(); } catch { return null; } };
  const nos = list.候補.map((c) => c.候補の番号);
  // 1 つの答えの文と、その文が答える番号の組。番号を書く答えは、parseAnswerText が先に読む
  const listed = (t, 番号) => { const m = t === null ? null : parseAnswerText(t, new Set(番号)); return { 文: t, 番号, 読み: m && [...m] }; };
  let units = [];
  // NUL は SQL の字の終わりになるので、答えの語に使えない字 U+FFFD にして渡す
  if (list.聞き方 === 'ユーザー確認') units = nos.map((n) => { const t = read(`候補${n}`); return { 文: t, 番号: [n], 字: t?.replace(/\0/g, '\uFFFD') ?? null }; });
  else if (list.聞き方 === '番号付きの一覧') units = [listed(read('全件'), nos)];
  else if (list.聞き方 === '組') units = readChecked('組', path.join(tmp, '組の一覧.json'), tmp).組の一覧.map((g) => listed(read(`組${g.組の番号}`), g.候補の番号));
  const answers = new Map();
  const unreadable = new Set();
  const 単位 = units.map(({ 番号, 字, 読み }) => ({ 番号, 字, 読み }));
  for (const [i, n, a] of runRules('答えの割り当て', { 単位: { 中身: { 単位, 継ぎ: Object.getOwnPropertyNames(Object.prototype) } } }).出す物.行) {
    if (a === null) unreadable.add(n); else answers.set(n, { 答え: a, 文: units[i].文 });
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
  const found = d.cur.map((c) => db.prepare('SELECT entry_id, doc, line, heading, feature_name, text, fp, doc_no FROM entry_now WHERE entry_id = ?').get(c.entry_id));
  const entries = judgeRecord({ 種: '記載', 引けた: found.map(Boolean) }).map((i) => found[i]);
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
  // 承認か却下のどちらで反映するか、反映しないかは、決まり 聞き直しの反映.sql が決める
  const decide = (事実) => runRules('聞き直しの反映', { 事実: { 中身: { 承認: yes, ...事実 } } }).出す物.反映;
  const specFp = (no) => db.prepare('SELECT fp FROM (SELECT spec_no, fp FROM requirement UNION ALL SELECT spec_no, fp FROM basic_design UNION ALL SELECT spec_no, fp FROM detailed_design) WHERE spec_no = ?').get(no)?.fp ?? null;
  const itemFp = (key) => specFp(key) ?? db.prepare('SELECT fp FROM code_symbol WHERE sym_key = ?').get(key)?.fp ?? db.prepare('SELECT fp FROM test_case WHERE test_key = ?').get(key)?.fp ?? null;
  const subject = `${元.上流 ?? ''} ${元.下流 ?? ''}`.trim();
  const t = 元.表;
  if (t === 'no_downstream' || t === 'no_upstream') {
    const upFp = itemFp(元.上流);
    const row = db.prepare(t === 'no_downstream' ? 'SELECT layer FROM no_downstream WHERE no = ? AND layer = ? LIMIT 1' : 'SELECT layer FROM no_upstream WHERE no = ? AND layer = ? LIMIT 1').get(元.上流, 元.工程);
    const 反映 = decide({ 書かない: true, 行がある: row !== undefined });
    if (反映 === 'なし') return false;
    if (反映 === '承認') {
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
  if (decide({ 書かない: false, 下流がある: downFp !== null }) === '却下') {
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

function applyAnswers(db, tmp) {
  const count = { 承認した件数: 0, 却下した件数: 0, 決めなかった件数: 0, 引き継いだ番号の件数: 0, 新しく振った番号の件数: 0 };
  const file = path.join(tmp, '承認の候補の一覧.json');
  const list = readChecked('候補', file, tmp);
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
      if (judgeRecord({ 種: '答えの行', pendingを指す: 元.表 === 'pending', 行がある: !!p })) continue;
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

function applyAnswersMain() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(止まる文('答えを反映するスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" apply-answers "<一時フォルダのパス>" の形で、もう一度実行する'));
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

// ======== write-ledger
// 目的: (--verify のときは、書いた 3 つのファイルと設定が決まりに合うかを確かめ、件数の JSON を出す。引数は --verify "<仕様管理のフォルダ>") 作業中の spec.db から、仕様管理のフォルダの spec.db(前の回の行を残して回を追加した DB)、spec.sql(spec.db の .dump と同じ文字)、仕様管理票.html を、最終の置き場に直接書く。印は decide-marks.mjs の固定の SQL だけで決め、AI の出力を使わない。書く前に、3 つのファイルの今の中身と書く中身を比べ、中身が同じファイルは書かず、違うファイルがあって --overwrite がないときは、書かずに終了コード 4 で終わる
// 引数: "<一時フォルダのパス>" "<仕様管理のフォルダ>" [--overwrite]
// 読むもの: <一時フォルダのパス>/spec.db、<仕様管理のフォルダ> の spec.db、spec.sql、仕様管理票.html(あるときだけ)、../../共通/assets/ledger-template.html、../../共通/assets/skill-output.css、../../共通/assets/skill-output-theme.js
// 書くもの: <仕様管理のフォルダ>/spec.db、spec.sql、仕様管理票.html(中身が違うものだけ)。一時フォルダの spec.db の entry_now と proposal_group を消す。標準出力に JSON({"書いたファイルの一覧", "変更なしの一覧"})。終了コード 4 のときは、上書きするパスを標準出力に 1 行ずつ出す。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 はすべて同じ中身で書かなかった。1 は作業中の spec.db か雛形を読めないか、書けないか、人の答えがまだない項目がある(印が有効のつながりで両端の指紋が今と違うもの、上流か下流のつながりがなく答えもない記載、答えを待つ候補。何も書かない)。2 は引数の誤り。4 は上書きするファイルがあり、--overwrite がない。5 は node:sqlite を使えない
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
// 標準出力に出すパスの区切りを、OS によらず / にそろえて、実行者が同じ文字列を受け取れるようにするため
const posix = (p) => p.split(path.sep).join('/');

// 書き出す前の確かめ。人の答えがまだない項目が 1 件でもあれば外れとする決まりは、書き出す前の確かめ.sql が持つ
const checkOpen = (db) => runRules('書き出す前の確かめ', { 候補: { 中身: collectCandidates(db) }, 未回答: { 中身: findUnansweredItems(db) } });
const findOpenItems = (db) => checkOpen(db).出す物.外れ;

function writeLedger(tmp, outDir, overwrite) {
  const work = openWork(tmp);
  // 書き出す前の確かめ: 人の答えがない項目が 1 件でもあるときは、何も書かずに外れとして止まる
  try { settle(checkOpen(work)); } catch (e) { work.close(); throw e; }
  // 作業の途中の表(今回解析した記載、案の組)は、最終の spec.db に入れない
  work.exec('DROP TABLE IF EXISTS entry_now');
  work.exec('DROP TABLE IF EXISTS proposal_group');
  const sql = dumpLedgerSql(work);
  const { html } = renderLedgerHtml(work);
  const dbFile = path.join(outDir, 'spec.db');
  const sqlFile = path.join(outDir, 'spec.sql');
  const htmlFile = path.join(outDir, '仕様管理票.html');
  let oldDump = null;
  if (fs.existsSync(dbFile)) { try { const o = openLedger(dbFile); oldDump = dumpLedgerSql(o); o.close(); } catch { oldDump = null; } }
  const same = { db: oldDump === sql, sql: read(sqlFile) === sql, html: read(htmlFile) === html };
  const exists = { db: fs.existsSync(dbFile), sql: fs.existsSync(sqlFile), html: fs.existsSync(htmlFile) };
  // 上書きの指定がなくて止まるか、どのファイルを書くか、変更なしかは、決まり 書き出しの決め.sql が決める
  const files = [['db', dbFile], ['sql', sqlFile], ['html', htmlFile]];
  const plan = runRules('書き出しの決め', { 事実: { 中身: { 上書き: overwrite, ファイル: files.map(([k]) => ({ ある: exists[k], 同じ: same[k] })) } } }).出す物.決め;
  if (plan.終了 === 4) { work.close(); return { code: 4, over: plan.上書き.map((i) => files[i][1]) }; }
  const wrote = [];
  const unchanged = [];
  try {
    fs.mkdirSync(outDir, { recursive: true });
    for (const [i, [k, f]] of files.entries()) {
      if (!plan.書く[i]) { unchanged.push(f); continue; }
      if (k === 'db') { fs.rmSync(f, { force: true }); work.prepare('VACUUM INTO ?').run(f); } else fs.writeFileSync(f, k === 'sql' ? sql : html);
      wrote.push(f);
    }
  } catch (e) {
    work.close();
    throw new LedgerError(1, `${outDir} に書けない(${String(e.message).split('\n')[0]})`, `${outDir} に書けるかを確かめてから、もう一度実行する`);
  }
  work.close();
  return { code: plan.終了, wrote, unchanged };
}

// ---- --verify: 書いたファイルの確かめ
// 合否は 決まり/書いた台帳.sql が決める。ここは、書いた spec.db から作り直した中身を渡す
function writtenFacts(dir) {
  const [dbFile, , htmlFile] = ['spec.db', 'spec.sql', '仕様管理票.html'].map((n) => path.join(dir, n)).filter((f) => fs.existsSync(f));
  if (!htmlFile) return {};
  let db;
  // node:sqlite を使えないのは、書いたファイルの外れではないので、終了コード 5 のまま止まる
  try { db = openLedger(dbFile); } catch (e) { if (e.code === 5) throw e; return { 開けない: e.reason ?? e.message }; }
  const v = verifyLedgerHtml(fs.readFileSync(htmlFile, 'utf8'));
  const facts = { dump: dumpLedgerSql(db), 票: renderLedgerHtml(db).html, 票の外れ: v.errors, 要確認: v.要確認, 仕様: v.仕様, 設定の誤り: settingFacts(path.join(dir, '文書の読み方の設定.json')).誤り };
  db.close();
  return facts;
}

function verifyMain(args) {
  const one = args.length === 1;
  const out = settle(runRules('書いた台帳', { 事実: { 中身: one ? writtenFacts(args[0]) : {} }, ...(one ? { フォルダ: { 値: args[0] } } : {}), スキルのフォルダ: { 値: SKILL } }));
  console.log(JSON.stringify(out.表示[0]));
}

function writeLedgerMain() {
  if (process.argv[2] === '--verify') return verifyMain(process.argv.slice(3));
  const args = process.argv.slice(2);
  const overwrite = args.includes('--overwrite');
  const pos = args.filter((a) => a !== '--overwrite');
  if (pos.length !== 2 || args.some((a) => a.startsWith('--') && a !== '--overwrite')) {
    console.error(止まる文('書くスクリプトの引数が、"<一時フォルダのパス>" と "<仕様管理のフォルダ>" の 2 つでない', 'node "<SKILL.md があるフォルダ>/scripts/仕様台帳.mjs" write-ledger "<一時フォルダのパス>" "<仕様管理のフォルダ>" [--overwrite] の形で、もう一度実行する'));
    process.exit(2);
  }
  const r = writeLedger(pos[0], pos[1], overwrite);
  if (r.code === 4) {
    console.log(r.over.map(posix).join('\n'));
    process.exit(4);
  }
  console.log(JSON.stringify({ 書いたファイルの一覧: r.wrote.map(posix), 変更なしの一覧: r.unchanged.map(posix) }));
  // 書くファイルがすべて同じ中身だったときは、終了コード 3 で、書かなかったことを呼び出した側に伝える
  if (r.code === 3) process.exitCode = 3;
}

export { reqOfSpec, numberEntry, assignNumbers, namedUpstreams, loadGroup, groupView, verifyProposals, namedFallback, linkByNumber, PAIRS, pairsInUse, findUnlinkedGroups, findUnansweredItems, insertUnansweredPending, ANSWER_HELP, FIRST_MANY, collectCandidates, askModeOf, listText, collectProposals, checkGroupNumbers, parseAnswerText, applyAnswers, findOpenItems, writeLedger };

// ======== 動作の名前(第 1 引数)ごとに、もとの 1 本の働きを呼ぶ。動作の名前を除いた引数を、各部が process.argv から読む
const 動作 = {
  'assign-spec-numbers': () => guard(assignSpecNumbersMain),
  'check-link-proposals': () => guard(checkLinkProposalsMain),
  'link-by-number': () => guard(linkByNumberMain),
  'find-unlinked-groups': () => guard(findUnlinkedGroupsMain),
  'decide-ask-mode': () => guard(decideAskModeMain),
  'check-inputs': () => guard(checkInputsMain),
  'collect-proposals': () => guard(collectProposalsMain),
  'apply-answers': () => guard(applyAnswersMain),
  'write-ledger': () => guard(writeLedgerMain),
  'parse-sources': () => __guard(__parseSourcesMain),
};
if (直接か(import.meta.url)) {
  await 動作を選ぶ(動作);
}
