#!/usr/bin/env node
// 目的: テストのファイルの案か直し方の案の JSON から、書くファイルとその中身(テストのファイル、lib/ の部品、テストデータの計画、行を追加した突き合わせと仕分け)を作り、テスト準備のファイルの今の中身と書く中身を伏せた形で比べるか、突き合わせに提案を書くか、違うファイルだけを書く(step 3-2、3-4、3-10、5-9、5-11)
// 引数: <compare か proposals か write> <工程> "<案の JSON のパス>"(<e2e のフォルダ> をカレントのフォルダにして実行する。案の JSON は、欄「テストのファイル」を持つときはテストのファイルの案(リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章)、欄「直すファイル」を持つときは直し方の案(リファレンス references/仕分けの JSON の形.md の「直し方の案の JSON の形」の章))
// 読むもの: 案の JSON、書く候補のパスの今のファイル、cases/<工程>/突き合わせ.md と cases/<工程>/仕分け.md(行を追加するとき)、secrets/users.env と secrets/generated.env(伏せる値を集めるだけで、値は出さない)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: compare はなし(今の中身と書く中身が違う既にあるテスト準備のファイルごとに「上書き: <パス>」の行を標準出力に出す)。proposals は cases/<工程>/突き合わせ.md(今の中身と違うときだけ)。write は書く候補のうち、ないファイルと今の中身と違うファイル(案のときは突き合わせを除く)。proposals と write は、ファイルごとに「書いた: <パス>」か「同じなので書かない: <パス>」の行を標準出力に出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 は終わった(compare は上書きするテスト準備のファイルが 0 件、write は部品の件数が 0 件)。1 は読めないか書けないファイルがある。2 は呼び出しの誤りか、案の JSON を読めないか、書く候補のパスがこのスキルの書く置き場にないか、突き合わせに表「テストケースの修正の提案」がない。3 は compare で上書きするテスト準備のファイルが 1 件以上あるか、write で部品(案は欄「部品」、直し方は欄「改造した部品」)が 1 件以上ある
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { e2ePath } from './e2e-layout.mjs';
import { writable, TRIAGE_COLS } from './check-triage-results.mjs';
import { maskLines, valuesOf } from './read-masked.mjs';

const PROPOSAL = 'テストケースの修正の提案';
const USAGE = 'node "<SKILL.md があるフォルダ>/scripts/write-case-files.mjs" <compare か proposals か write> <工程> "<案の JSON のパス>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。';
// read-masked.mjs のコードのファイルの見分け方の写し。同じファイルを同じ決まりで伏せて比べるため。
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|java|kt|php|cs|rs|vue|svelte|swift|scala)$/i;

class Stop extends Error { constructor(code, reason, next) { super(reason); this.code = code; this.next = next; } }
const stop = (code, reason, next) => { throw new Stop(code, reason, next); };
const text = (v) => typeof v === 'string' && v.trim() !== '';
// 表のセルに入れる字。縦棒を逃がし、改行で表の行が切れないように空白にする。
const cell = (v) => String(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
// 行を、逃がしていない | で区切る(count-approved-proposals.mjs の cells の写し)。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// 行の並びの表を、直前の見出しの文と、見出しの行と最後の行の番号とともに返す。コードの囲みの中は読まない(count-approved-proposals.mjs の tables と同じ見分け方)。
function tables(lines) {
  const out = [];
  let title = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { title = h[1].trim(); continue; }
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ title, head: i, last: j - 1, rows: lines.slice(i + 2, j).map(cells) });
      i = j - 1;
    }
  }
  return out;
}

// 今の全文の行の並びの at 行目のあとに、行を追加した全文を返す。改行の字(LF か CRLF)と、末尾の改行の有無は今の全文に合わせる。
function insertAfter(raw, at, add) {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);
  lines.splice(at + 1, 0, ...add);
  return lines.join(eol);
}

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
  return [...new Set(known)].sort((a, b) => b.length - a.length);
}

// 今の中身と書く中身を、同じ決まりで伏せた形どうしで比べる。2 周目で伏せる値は、両方の全文から集めて両方に使う(片方だけで見つかった値で、伏せた形がずれないため)。
function sameMasked(file, cur, next, known) {
  const code = CODE.test(file);
  const seen = [...new Set([...valuesOf(cur, { code, known }), ...valuesOf(next, { code, known })])].sort((a, b) => b.length - a.length);
  const m = (t) => maskLines(t, { code, known, seen }).lines.join('\n');
  return m(cur) === m(next);
}

// ファイルの今の全文を返す。ないときは null。あるのに読めないときは 1 で止める。
function readNow(file) {
  if (!fs.existsSync(file)) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch { return stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。'); }
}

// 突き合わせの今の全文の表「テストケースの修正の提案」の最後の行のあとに、提案ごとの行を追加した全文を返す。追加する行が 0 のときは null。
// 同じ ID と元の文の行が既にあるかは、伏せた形の行で見る(今の全文は伏せていない字を持ち、提案は伏せて読んだ字で書くため)。
function matchWithProposals(file, proposals, known) {
  const raw = readNow(file);
  if (raw === null) stop(1, `${file} を読めない。`, 'ファイルの権限を確かめてから、もう一度実行する。');
  const masked = maskLines(raw, { known }).lines;
  const t = tables(masked).find((x) => x.title === PROPOSAL);
  if (!t) stop(2, `${file} に、見出し「${PROPOSAL}」の下の表がない。`, 'setting-up-e2e-test-data で突き合わせを作り直してから、もう一度実行する。');
  const header = cells(masked[t.head]);
  const iId = header.indexOf('ID');
  const iFrom = header.indexOf('元の文');
  const have = new Set(t.rows.map((r) => `${r[iId] ?? ''}\u0000${r[iFrom] ?? ''}`));
  const add = [];
  for (const p of proposals) {
    const key = `${cell(p.ID).trim()}\u0000${maskLines(cell(p.元の文).trim(), { known }).lines.join(' ')}`;
    if (have.has(key)) continue;
    have.add(key);
    add.push(`| ${cell(p.ID)} | ${cell(p.元の文)} | ${cell(p.直す案)} | ${cell(p.根拠)} | |`);
  }
  return add.length === 0 ? null : insertAfter(raw, t.last, add);
}

// 仕分けの雛形の 0 行の表(リファレンス references/書くファイルの形.md の「仕分けの雛形」の章の見出しと 11 列)。
const emptyTriage = (stage) => `# ${stage}の失敗の仕分け\n\n| ${TRIAGE_COLS.join(' | ')} |\n|${TRIAGE_COLS.map(() => '---').join('|')}|\n`;

// 仕分けの今の全文(ないときは 0 行の表)の最初の表の最後の行のあとに、仕分けの行ごとの 11 列の行を追加した全文を返す。
function triageWithRows(file, stage, rows) {
  const raw = readNow(file) ?? emptyTriage(stage);
  const add = rows.map((r) => `| ${TRIAGE_COLS.map((c) => cell(r[c])).join(' | ')} |`);
  const t = tables(raw.split(/\r?\n/))[0];
  if (t) return insertAfter(raw, t.last, add);
  // 表のない仕分けは、末尾に 0 行の表の見出しの行と区切りの行を置いてから追加する。
  const tail = emptyTriage(stage).split('\n').slice(2, 4);
  return `${raw.replace(/\s*$/, '\n\n')}${[...tail, ...add].join('\n')}\n`;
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
  const partCount = isPlan ? list('部品').length : list('改造した部品').length;
  const MATCH = e2ePath('.', 'cases/<工程>/突き合わせ.md', { 工程: stage });
  const TRIAGE = e2ePath('.', 'cases/<工程>/仕分け.md', { 工程: stage });
  const DATA_PLAN = e2ePath('.', 'cases/<工程>/テストデータの計画.md', { 工程: stage });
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
    return over.length > 0 ? 3 : 0;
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
  return partCount > 0 ? 3 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`理由: ${e.message}`);
    console.error(`ユーザーが次にすること: ${e.next}`);
    process.exit(e.code);
  }
}
