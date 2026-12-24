#!/usr/bin/env node
// 目的: テストのファイルの案か直し方の案の JSON から、書くファイルとその中身(テストのファイル、lib/ の部品、テストデータの計画、行を追加した突き合わせと仕分け)を作り、テスト準備のファイルの今の中身と書く中身を伏せた形で比べるか、突き合わせに提案を書くか、違うファイルだけを書く(step 3-2、3-4、3-10、5-9、5-11)
// 引数: <compare か proposals か write> <工程> "<案の JSON のパス>"(<e2e のフォルダ> をカレントのフォルダにして実行する。案の JSON は、欄「テストのファイル」を持つときはテストのファイルの案(リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章)、欄「直すファイル」を持つときは直し方の案(リファレンス references/仕分けの JSON の形.md の「直し方の案の JSON の形」の章))
// 読むもの: 案の JSON、書く候補のパスの今のファイル、cases/<工程>/突き合わせ.json と cases/<工程>/仕分け.json(行を追加するとき)、secrets/users.env と secrets/generated.env(伏せる値を集めるだけで、値は出さない)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: compare はなし(今の中身と書く中身が違う既にあるテスト準備のファイルごとに「上書き: <パス>」の行を標準出力に出す)。proposals は cases/<工程>/突き合わせ.json(今の中身と違うときだけ)。write は書く候補のうち、ないファイルと今の中身と違うファイル(案のときは突き合わせを除く)。proposals と write は、ファイルごとに「書いた: <パス>」か「同じなので書かない: <パス>」の行を標準出力に出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 は終わった(compare は上書きするテスト準備のファイルが 0 件、write は部品の件数が 0 件)。1 は読めないか書けないファイルがある。2 は呼び出しの誤りか、案の JSON を読めないか、書く候補のパスがこのスキルの書く置き場にないか、突き合わせ.json に欄「テストケースの修正の提案」がない。4 は compare で上書きするテスト準備のファイルが 1 件以上ある。5 は write で部品(案は欄「部品」、直し方は欄「改造した部品」)が 1 件以上ある
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { e2ePath } from './e2e-layout.mjs';
import { writable, TRIAGE_COLS } from './check-triage-results.mjs';
import { maskLines, valuesOf } from './read-masked.mjs';
import { MATCH_KEYS, SORT_KEYS, emptySort, HELD_KEY, heldMap, withHeldRow, NO_ROLE_MAP_REASON } from './test-cases.mjs';

const PROPOSAL = 'テストケースの修正の提案';
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/write-case-files.mjs" <compare か proposals か write> <工程> "<案の JSON のパス>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。';
// read-masked.mjs のコードのファイルの見分け方の写し。同じファイルを同じ決まりで伏せて比べるため。
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|java|kt|php|cs|rs|vue|svelte|swift|scala)$/i;

class Stop extends Error { constructor(code, reason, next) { super(reason); this.code = code; this.next = next; } }
const stop = (code, reason, next) => { throw new Stop(code, reason, next); };
const text = (v) => typeof v === 'string' && v.trim() !== '';
// secrets の 2 つのファイル(ないファイルは飛ばす)の E2E_USER_<名前>_ID と _PASSWORD の 4 字以上の値を、長い順に集める(read-masked.mjs の --secrets と同じ読み方)。値は出さない。
function secretValues() {
  const known = [];
  for (const name of ['users.env', 'generated.env']) {
    const p = e2ePath('.', `secrets/${name}`);
    if (!fs.existsSync(p)) continue;
    let t;
    try { t = fs.readFileSync(p, 'utf8'); } catch { stop(1, `${p} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
    // 追加した利用者の ID は、利用者の名前(<名前> を英小文字にし _ を - にした字)と同じ字になるので、名前と同じ ID は伏せない。
    const sameAsName = (k, v) => /_ID$/.test(k) && v === k.slice(9, -3).toLowerCase().replaceAll('_', '-');
    known.push(...Object.entries(parseEnv(t)).filter(([k, v]) => /^E2E_USER_[A-Za-z0-9_]+_(ID|PASSWORD)$/.test(k) && v.length >= 4 && !sameAsName(k, v)).map(([, v]) => v));
  }
  // 長い値から先に伏せ、短い値が長い値の一部だけを伏せないようにするため
  return [...new Set(known)].sort((a, b) => b.length - a.length);
}

// 今の中身と書く中身を、同じ決まりで伏せた形どうしで比べる。2 周目で伏せる値は、両方の全文から集めて両方に使う(片方だけで見つかった値で、伏せた形がずれないため)。
function sameMasked(file, cur, next, known) {
  const code = CODE.test(file);
  // 両方から集めた値も長い順に並べ、短い値が先に長い値の一部を伏せないようにするため
  const seen = [...new Set([...valuesOf(cur, { code, known }), ...valuesOf(next, { code, known })])].sort((a, b) => b.length - a.length);
  const m = (t) => maskLines(t, { code, known, seen }).lines.join('\n');
  return m(cur) === m(next);
}

// ファイルの今の全文を返す。ないときは null。あるのに読めないときは 1 で止める。
function readNow(file) {
  if (!fs.existsSync(file)) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch { return stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
}

// JSON の今の全文を、オブジェクトにして返す。読めないときは 1 で止める。
function parseNow(file, raw) {
  try { return JSON.parse(raw); } catch { return stop(1, `${file} を JSON として読めない。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。'); }
}
const dump = (obj) => `${JSON.stringify(obj, null, 2)}\n`;

// 突き合わせ.json の欄「テストケースの修正の提案」の末尾に、提案ごとの行(承認は「未承認」)を追加した全文を返す。追加する行が 0 のときは null。
// 同じ ID と元の文の行が既にあるかは、伏せた形の文で見る(今の全文は伏せていない字を持ち、提案は伏せて読んだ字で書くため)。
function matchWithProposals(file, proposals, known) {
  const raw = readNow(file);
  if (raw === null) stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
  const obj = parseNow(file, raw);
  if (!Array.isArray(obj?.[MATCH_KEYS.proposals])) stop(2, `${file} に、欄「${MATCH_KEYS.proposals}」の配列がない。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。');
  const mask = (s) => maskLines(String(s ?? '').trim(), { known }).lines.join(' ');
  const have = new Set(obj[MATCH_KEYS.proposals].map((p) => `${String(p.ID ?? '').trim()}\u0000${mask(p.元の文)}`));
  let added = 0;
  for (const p of proposals) {
    const key = `${String(p.ID).trim()}\u0000${mask(p.元の文)}`;
    if (have.has(key)) continue;
    have.add(key);
    obj[MATCH_KEYS.proposals].push({ ID: p.ID, 元の文: p.元の文, 直す案: p.直す案, 根拠: p.根拠, 承認: '未承認' });
    added++;
  }
  return added === 0 ? null : dump(obj);
}

// テストデータの計画.json の欄「保留にした行」に、案の欄「保留にした行」(ID と理由の組)の行を足した全文を返す。変わらないときは null。
// 計画の今の欄にある ID は、理由を置き換えない(準備のスキルが書いた行を残す)。今の欄の、理由が「${NO_ROLE_MAP_REASON}」で始まる行(前の実行が書いた行)のうち、案にない ID は、
// 利用者の呼び名.json か secrets/ を直して当たる利用者ができた行なので、欄から外す。
function planWithHeld(file, held) {
  const raw = readNow(file);
  if (raw === null) return null;
  let obj = parseNow(file, raw);
  const now = heldMap(obj);
  const want = new Map(held.map((h) => [String(h.ID).trim(), String(h.理由).trim()]));
  const dropped = [...now].filter(([id, why]) => why.startsWith(NO_ROLE_MAP_REASON) && !want.has(id)).map(([id]) => id);
  if (dropped.length > 0) obj = { ...obj, [HELD_KEY]: (obj[HELD_KEY] ?? []).filter((r) => !dropped.includes(String(r?.ID).trim())) };
  let added = 0;
  for (const [id, why] of want) if (!now.has(id)) { obj = withHeldRow(obj, id, why); added++; }
  return added === 0 && dropped.length === 0 ? null : dump(obj);
}

// 仕分けの雛形の 0 行の JSON(欄「工程」と、行の空の配列)。
const emptyTriage = (stage) => dump(emptySort(stage));

// 仕分け.json の今の全文(ないときは 0 行)の欄「行」の末尾に、仕分けの行ごとの 11 欄の行を追加した全文を返す。
function triageWithRows(file, stage, rows) {
  const raw = readNow(file);
  const obj = raw === null ? emptySort(stage) : parseNow(file, raw);
  if (!Array.isArray(obj?.[SORT_KEYS.rows])) stop(1, `${file} に、欄「${SORT_KEYS.rows}」の配列がない。`, '仕分け.json を作り直してから、もう一度実行する。');
  for (const r of rows) obj[SORT_KEYS.rows].push(Object.fromEntries(TRIAGE_COLS.map((c) => [c, String(r[c])])));
  return dump(obj);
}

export function main(argv) {
  const [mode, stage, json, ...extra] = argv;
  // 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを書かないため。
  if (!['compare', 'proposals', 'write'].includes(mode) || !stage || !json || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
    stop(2, 'テスト準備のファイルを書くスクリプトの呼び出しが誤っている(引数が <compare か proposals か write> と <工程> と "<案の JSON のパス>" の 3 つでない)。', USAGE);
  }
  let plan;
  try { plan = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) { stop(2, `${json} を JSON として読めない(${e.code ?? e.message})。`, '案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。'); }
  const isPlan = plan && Object.hasOwn(plan, 'テストのファイル');
  const isFix = plan && Object.hasOwn(plan, '直すファイル');
  if (isPlan === isFix) stop(2, `${json} が、欄「テストのファイル」と欄「直すファイル」のどちらか 1 つだけを持つ JSON でない。`, '案の JSON を書く step で、テストのファイルの案か直し方の案の形の JSON を書き直してから、もう一度実行する。');
  if (plan.工程 !== stage) stop(2, `${json} の欄「工程」が、引数の工程 ${stage} と違う。`, '確定した依頼の工程を引数と案の JSON の両方に書いて、もう一度実行する。');
  if (mode === 'proposals' && isFix) stop(2, 'proposals は、テストのファイルの案だけを受ける(直し方の案が渡された)。', 'テストのファイルの案の JSON のパスを渡して、もう一度実行する。');
  const list = (k) => {
    const v = plan[k] ?? [];
    if (!Array.isArray(v)) stop(2, `${json} の欄「${k}」が配列でない。`, '案の JSON を書く step で、リファレンスの形の JSON を書き直してから、もう一度実行する。');
    return v;
  };
  const files = isPlan ? [...list('テストのファイル'), ...list('部品')] : list('直すファイル');
  const proposals = isPlan ? list('実行しない行の提案') : list('追加する提案');
  const rows = isFix ? list('仕分けの行') : [];
  // 案の欄「保留にした行」(あってもなくてもよい)。ID と理由の空でない文字列の組。
  const held = isPlan && Object.hasOwn(plan, HELD_KEY) ? list(HELD_KEY) : [];
  for (const h of held) if (!text(h?.ID) || !text(h?.理由)) stop(2, `${json} の欄「${HELD_KEY}」に、欄「ID」か欄「理由」が空の行がある。`, '案の JSON を書く step で、保留にした行の ID と理由を書き直してから、もう一度実行する。');
  const partCount = isPlan ? list('部品').length : list('改造した部品').length;
  const MATCH = e2ePath('.', 'cases/<工程>/突き合わせ.json', { 工程: stage });
  const TRIAGE = e2ePath('.', 'cases/<工程>/仕分け.json', { 工程: stage });
  const DATA_PLAN = e2ePath('.', 'cases/<工程>/テストデータの計画.json', { 工程: stage });
  const LIB = e2ePath('.', 'lib/');
  // 書く候補のパスを、何も読まず何も書かないうちにすべて確かめる(1 件でも外れたら、どのファイルも書かないため)。
  const bad = files.filter((f) => !text(f?.パス) || typeof f?.全文 !== 'string' || f.パス.split('/').includes('..') || !writable(f.パス, false, { 工程: stage })).map((f) => f?.パス ?? 'パスなし');
  if (bad.length > 0) stop(2, `書く候補のパス ${bad.join('、')} が、全文を持たないか、定義 assets/e2e-layout.json でこのスキルが作るか書き換える置き場にない。`, '案の JSON のパスを、e2e のフォルダからの相対のパスで、このスキルが作るか書き換える置き場に直してから、もう一度実行する。');
  const known = secretValues();
  // 書く候補(パスと全文)。突き合わせと仕分けは、今の全文に行を追加して作る。
  // proposals は突き合わせだけを書くので、ほかの書く候補を読まない。
  const cands = mode === 'proposals' ? [] : files.map((f) => ({ path: f.パス, body: f.全文 }));
  if (proposals.length > 0 && (mode !== 'write' || isFix)) {
    const body = matchWithProposals(MATCH, proposals, known);
    if (body !== null) cands.push({ path: MATCH, body });
  }
  // 保留にした行は、突き合わせと同じ step(proposals)で、テストデータの計画.json に書く。write は書き直さない。
  if (isPlan && mode !== 'write' && plan.戻ったとき === false) {
    const body = planWithHeld(DATA_PLAN, held);
    if (body !== null) cands.push({ path: DATA_PLAN, body });
  }
  if (mode === 'write' && isPlan && plan.戻ったとき === false) cands.push({ path: TRIAGE, body: emptyTriage(stage) });
  if (mode === 'write' && isFix) cands.push({ path: TRIAGE, body: triageWithRows(TRIAGE, stage, rows) });
  const prep = (p) => p.startsWith(LIB) || p === MATCH || p === DATA_PLAN;
  // 書く候補ごとに、今の全文があるかと、伏せた形で同じかを決める。
  const judged = cands.map((c) => {
    const now = readNow(c.path);
    return { ...c, exists: now !== null, same: now !== null && sameMasked(c.path, now, c.body, known) };
  });
  if (mode === 'compare') {
    const over = judged.filter((c) => prep(c.path) && c.exists && !c.same);
    for (const c of over) console.log(`上書き: ${c.path}`);
    return over.length > 0 ? 4 : 0;
  }
  for (const c of judged) {
    if (c.same) { console.log(`同じなので書かない: ${c.path}`); continue; }
    try {
      fs.mkdirSync(path.dirname(c.path), { recursive: true });
      fs.writeFileSync(c.path, c.body);
    } catch { stop(1, `${c.path} を書けない。`, 'フォルダの権限を確かめてから、もう一度実行する。'); }
    console.log(`書いた: ${c.path}`);
  }
  if (mode === 'proposals') return 0;
  return partCount > 0 ? 5 : 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`理由: ${e.message}`);
    console.error(`ユーザーが次にすること: ${e.next}`);
    process.exit(e.code);
  }
}
