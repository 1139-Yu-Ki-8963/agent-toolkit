#!/usr/bin/env node
// 目的: 実行しない行を除く全行を 2 回続けて実行し、1 ファイルずつ実行して、実行ごとに report と rows を確かめる。落ちた実行があっても、すべての実行を最後まで行う(step 4-1)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: cases/<工程>/ のテストのファイルと突き合わせ.json と仕分け.json(あるときだけ)と、テストケースの場所.json が指す元のテストケースの JSON(読むだけで書き換えない)、package.json の scripts
// 書くもの: work/results/all-1/、all-2/、single/<工程>-<ID>/、work/logs/<実行の名前>.txt(秘密の語と鍵の形の文字列を持つ行を除く)。標準出力の最後の行に、実行の結果の要約の JSON(runs、notRun、remaining)を出す。終了コード 2 のときは、標準エラーに、呼び出しの誤りの行と、「理由: 」の行と「ユーザーが次にすること: 」の行を出す
// 終了コード: 0 はすべて合格、1 は落ちたテストがある(要約の remaining が空なら step 6-1、1 件以上なら step 5-1 へ進む)、2 は呼び出しの誤りか、読むファイルがない(中止する)
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、実行しない行(突き合わせの表「テストケースの修正の提案」に、根拠が「テストケースの手順を、この e2e の道具ではそのまま行えない」か「テストケースが画面の URL を決めていない」で始まる行を持つ行と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行。承認の値にかかわらない)を除き、`npm run test:e2e -- cases/<工程>/ --output work/results/all-1`、`work/results/all-2`、テストケースの表の行ごとの `npm run test:e2e -- cases/<工程>/<工程>-<ID>.e2e.ts --output work/results/single/<工程>-<ID>` の順に実行し、実行ごとに report と rows を確かめ(rows は、実行しない行のテストのファイルが残っていれば、その行を落ちたとし、行ごとのファイルのテストが 1 件以上で、「A か B」の行の役割ごとのテストがすべて合格のときだけ、その行を合格とし、落ちたテストの題名を出す)、落ちた実行があってもすべての実行を最後まで実行し、実行の出力を `work/logs/<実行の名前>.txt` に書く。
// 期待結果のまま書いたテストは、アプリの不具合の行で毎回落ちるので、スクリプトは落ちた実行で止めない。
// 要約の JSON の remaining は、落ちたテストの行の ID のうち、`cases/<工程>/仕分け.json` の ID ごとの同じ回の行(`references/書くファイルの形.md` の「仕分けの雛形」の章の語の定義)の分類のすべてがアプリの不具合か保留(テストケースの修正の提案)か保留(設計書への質問)の ID を除いた ID の配列(重ならない。仕分け.json がないときは、落ちたテストの ID のすべて)とする。
// ── 確かめる中身の終わり ──
// 工程ごとのファイルは cases/<工程>/ に置く。元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.json の欄「テストケースの JSON」)とする。
// 元の JSON は読むだけで、書き換えない。
// 実行の出力は、秘密の語と鍵の形の文字列を持つ行を除いて work/logs/<実行の名前>.txt に書く。e2e の実行の結果は work/results/ の下に書く。標準出力の最後の行は、実行の結果の要約の JSON とする。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { e2ePath } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, rowsOf, preText, matchFile, sortTable, readJson, MATCH_KEYS, sortFile } from './test-cases.mjs';

const [stage, ...extra] = process.argv.slice(2);
// 中止するときは、誤りの行のあとに、理由とユーザーが次にすることの 2 行を標準エラーに出す。<e2e のフォルダ> はカレントのフォルダ、<工程> は引数の値で埋める。
const stop = (m) => {
  console.error(`呼び出しの誤り: ${m}`);
  console.error(`理由: テストの実行のスクリプトの呼び出しが誤っているか、読むファイルがない(${m})。`);
  console.error(`ユーザーが次にすること: \`${path.join(process.cwd(), 'package.json')}\` の scripts に \`test:e2e\` があるかと、場所のファイル \`${path.join(process.cwd(), 'cases', stage ?? '<工程>', 'テストケースの場所.json')}\` が元のテストケースの JSON を指すかを確かめてから、もう一度依頼する。`);
  process.exit(2);
};
if (!stage || extra.length > 0) stop('run-e2e-tests.mjs <工程>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
// 秘密の語(KEY、SECRET、TOKEN、PASSWORD、JWT)と、鍵の形の文字列(eyJ で始まる長い文字列、sk_test_ か sk_live_ で始まる文字列)を持つ行を、ログに書かないための正規表現。
const SECRET = /KEY|SECRET|TOKEN|PASSWORD|JWT|eyJ[A-Za-z0-9_-]{20,}|sk_(test|live)_/;
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のパスの末尾の / を外し、後ろに「/<ファイルの名前>」をつないで使う。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const RESULTS = e2ePath('.', 'work/results/**');
const LOGS = e2ePath('.', 'work/logs/**');
// 元のテストケースの JSON のパスは、場所のファイルの欄「テストケースの JSON」とする。
let mdPath;
try { mdPath = caseJsonPath('.', stage); } catch (e) { stop(e.message); }

// 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つか(テストケースが利用者かデータを決めていない行)。check-preparation-gates.mjs の untriedRows と同じ条件。
const undecidedPerson = (pre) => /仮-\d+/.test(String(pre ?? '').match(/だれ: ([^。]+)。/)?.[1] ?? '') || /仮-\d+/.test(String(pre ?? '').match(/データ: (.+)。\s*$/)?.[1] ?? '');
// 実行しない行の ID を返す。実行しない行は、突き合わせ.json の欄「テストケースの修正の提案」に、根拠が NOT_RUN のどれかで始まる提案の行を持つ行と、
// 元のテストケースの JSON の欄「実施する利用者」か「事前のデータ」が仮の番号を持つ行(undecidedPerson。呼ぶ側が追加する)とする。
// NOT_RUN は、手順をこの e2e の道具でそのまま行えない行と、開始する画面の URL をテストケースが決めていない行(仮の番号か括弧のない画面)の根拠の頭の語。
// このスキルは、提案を元のテストケースの JSON にもほかのファイルにも入れないので、提案の承認の値にかかわらず、その行を実行しない。
// 突き合わせ.json がないか、欄がないときは、空を返す。
const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
function notRunIds(file) {
  if (!fs.existsSync(file)) return new Set();
  let j;
  try { j = readJson(file); } catch { return stop(`JSON として読めない: ${file}`); }
  const list = Array.isArray(j?.[MATCH_KEYS.proposals]) ? j[MATCH_KEYS.proposals] : [];
  return new Set(list.filter((p) => NOT_RUN.some((w) => String(p?.根拠 ?? '').startsWith(w))).map((p) => String(p.ID)));
}

const loaded = loadCaseFile(mdPath);
if (loaded.errors.length > 0) stop(`${mdPath} がスキーマの形を満たさない(${loaded.errors[0]})`);
const mdRows = rowsOf(loaded.obj).map((r) => ({ id: r.id, pre: preText(r) }));
const ids = mdRows.map((r) => r.id);
if (ids.length === 0) stop(`${mdPath} のテストケースが 0 件`);
const notRun = new Set([...notRunIds(matchFile('.', stage)), ...mdRows.filter((r) => undecidedPerson(r.pre)).map((r) => r.id)]);
const runIds = ids.filter((id) => !notRun.has(id));
// 実行する行が 0 行のときは、step 3-5 で中止するはずの状態なので止める。
if (runIds.length === 0) stop(`${mdPath} の行がすべて実行しない行で、実行する行が 0 行`);
let pkg;
try { pkg = JSON.parse(read('package.json')); } catch { stop('package.json を JSON として読めない'); }
if (!pkg.scripts?.['test:e2e']) stop('package.json の scripts に test:e2e がない');
if (!fs.existsSync(CASES)) stop(`${CASES}/ がない`);

// 仕分けの表の、ID ごとの同じ回の行の分類のすべてがアプリの不具合か保留(…)の ID を集める(rerun-fixed-tests.mjs の except と roundOf と同じ決め方)。
// 仕分け.json がないときは、空にする。仕分けの形の誤りで実行のあとに止まらないように、テストを実行する前に読む。
const sortPath = sortFile('.', stage);
function settledIds() {
  if (!fs.existsSync(sortPath)) return new Set();
  let sort;
  try { sort = sortTable('.', stage); } catch (e) { return stop(e.message); }
  const sid = sort.cols.indexOf('ID');
  const scl = sort.cols.indexOf('分類');
  const swhy = sort.cols.indexOf('原因');
  if (sort.rows.some((r) => r[sid] === '' || r[scl] === '')) stop(`${sortPath} の行に、欄「ID」か「分類」がない`);
  // 同じ回の、役割ごとの行を見分けるため、原因の頭の「役割 <役割>: 」から役割を取り出す。
  const roleOf = (r) => (swhy < 0 ? undefined : String(r[swhy] ?? '').match(/^役割 ([^:]+):/)?.[1]);
  const roundOf = (id) => {
    // 同じ回の行の終わりを決めるため、ID の最後の行の位置を探す。
    const last = sort.rows.map((r, k) => (r[sid] === id ? k : -1)).filter((k) => k >= 0).pop();
    const group = [sort.rows[last]];
    // 最後の行が役割の行なら、直前に続く違う役割の同じ ID の役割の行だけを前に追加し、前の回の行を入れない。
    if (roleOf(sort.rows[last])) for (let k = last - 1; k >= 0 && sort.rows[k][sid] === id && roleOf(sort.rows[k]) && !group.some((g) => roleOf(g) === roleOf(sort.rows[k])); k--) group.unshift(sort.rows[k]);
    return group.map((r) => r[scl]);
  };
  // 同じ回の行の分類のすべてがアプリの不具合か保留(…)の ID だけを集め、1 つでも直す役割が残る ID は入れない。
  return new Set([...new Set(sort.rows.map((r) => r[sid]))].filter((id) => roundOf(id).every((c) => /^(アプリの不具合|保留\(テストケースの修正の提案\)|保留\(設計書への質問\))$/.test(c))));
}
const settled = settledIds();

// npm をシェルを通さずに引数の配列で起動する。Windows では、npm の実体の npm-cli.js を node で起動する。
function npm(args) {
  // 標準入力を閉じて、実行が入力を待たずに進むようにし、標準出力と標準エラーを文字列で受けてログに書く。
  const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 * 1024 };
  if (process.platform === 'win32') return spawnSync(process.execPath, [path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args], opts);
  return spawnSync('npm', args, opts);
}
// report.json がこの実行で新しく書かれたかを、実行の前と後の更新の時刻で見分ける。ないときは null を返す。
const mtime = (p) => { try { return fs.statSync(p, { bigint: true }).mtimeNs; } catch { return null; } };

// テストを 1 回実行し、出力を秘密の行を除いてログに書き、この実行で新しく書かれた report.json の run を返す。
function run(name, output, args) {
  const file = `${output}/report.json`;
  const before = mtime(file);
  const r = npm(['run', 'test:e2e', '--', ...args, '--output', output]);
  if (r.error) stop(`npm を起動できない: ${r.error.message}`);
  fs.mkdirSync(LOGS, { recursive: true });
  // 実行の出力から、秘密の語と鍵の形を持つ行を除いて書き、秘密の値をログに残さない。
  fs.writeFileSync(path.join(LOGS, `${name}.txt`), [r.stdout ?? '', r.stderr ?? ''].join(r.stdout?.endsWith('\n') === false ? '\n' : '').split(/\r?\n/).filter((l) => !SECRET.test(l)).join('\n'));
  const after = mtime(file);
  // 前の実行の report.json を、この実行の結果と取り違えないため、実行の前から変わっていない report.json では止める。
  if (after === null || (before !== null && after <= before)) stop(`report.json が書かれていない: ${file}`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).run ?? {}; } catch { return stop(`JSON として読めない: ${file}`); }
}

// report を確かめ(report)、確かめる行の ID ごとにテストのファイルと report の中のテストを確かめる(rows)。
function check(name, output, rep, want, all) {
  const violations = [];
  const failed = [];
  const s = rep.summary ?? {};
  if (rep.status !== 'passed') violations.push(`run.status が ${rep.status}`);
  // 落ちたテスト、止まったテスト、時々落ちたテスト、飛ばしたテストがないことを確かめる。
  for (const k of ['failed', 'interrupted', 'flaky', 'skipped']) if (s[k] !== 0) violations.push(`summary.${k} が ${s[k]}`);
  if (!(s.selected > 0) || s.passed !== s.selected) violations.push(`summary.passed が ${s.passed}、selected が ${s.selected}`);
  if ((rep.errors ?? []).length > 0) violations.push(`run.errors が ${rep.errors.length} 件`);
  // setup の結果を行のテストと数えないため、選んだテストのうち種類が test のものだけを取り出す。
  const tests = (rep.results ?? []).filter((x) => x.selected && x.kind === 'test');
  // その工程の行ごとのテストのファイルを確かめるため、名前が <工程>- で始まり .e2e.ts で終わるファイルを集める。
  const files = fs.readdirSync(CASES).filter((f) => f.startsWith(`${stage}-`) && f.endsWith('.e2e.ts'));
  for (const id of want) {
    const file = `${CASES}/${stage}-${id}.e2e.ts`;
    const mine = tests.filter((x) => x.file === file);
    if (!files.includes(`${stage}-${id}.e2e.ts`)) failed.push({ id, file, status: 'ファイルがない' });
    else if (mine.length === 0) failed.push({ id, file, status: 'report の件数 0' });
    else {
      // 「A か B」の行は、1 つのファイルが役割ごとのテストを持つ。すべてが合格のときだけ合格とし、落ちたテストの題名を残す。
      const bad = mine.filter((x) => x.status !== 'passed');
      // 2 件以上のテストを持つファイルは、どの役割が落ちたかを残すため、落ちたテストの題名を添える。
      if (bad.length > 0) failed.push({ id, file, status: bad.map((x) => (mine.length > 1 ? `${x.status}(${(x.titlePath ?? []).at(-1) ?? ''})` : x.status)).join('、') });
    }
  }
  // 全行の実行のときは、古いファイルと書いてはいけないファイルを見つけるため、md にない行のファイルと、実行しない行のファイルを落ちたとする。
  if (all) for (const f of files) { const id = f.slice(stage.length + 1, -'.e2e.ts'.length); if (!ids.includes(id)) failed.push({ id, file: `${CASES}/${f}`, status: 'MD にない行' }); else if (notRun.has(id)) failed.push({ id, file: `${CASES}/${f}`, status: '実行しない行のファイル' }); }
  return { name, output, passed: violations.length === 0 && failed.length === 0, failed, violations };
}

// 全行の 1 回目、全行の 2 回目、1 ファイルずつの順に実行し、続けて 2 回と 1 ファイルずつで確かめる。
// ほかの工程のテストの合否をこの工程の合否に混ぜないため、全行の実行は、工程のフォルダのテストだけを選ぶ。
const plan = [
  ['all-1', path.join(RESULTS, 'all-1'), [`${CASES}/`], runIds, true],
  ['all-2', path.join(RESULTS, 'all-2'), [`${CASES}/`], runIds, true],
  ...runIds.map((id) => [`single-${stage}-${id}`, path.join(RESULTS, 'single', `${stage}-${id}`), [`${CASES}/${stage}-${id}.e2e.ts`], [id], false]),
];
const runs = [];
for (const [name, output, args, want, all] of plan) {
  const one = check(name, output, run(name, output, args), want, all);
  runs.push(one);
  // アプリの不具合の行で毎回落ちても、すべての実行の結果をそろえるため、落ちた理由を行で示せないときだけ止める。
  if (!one.passed && one.failed.length === 0) stop(`実行 ${name} が落ちたが、落ちたテストの行の ID がない(${one.violations.join('、')})`);
}
for (const r of runs) {
  console.log(`実行 ${r.name}(${r.output}): ${r.passed ? '合格' : '不合格'}`);
  for (const v of r.violations) console.log(`${r.name}: ${v}`);
  for (const f of r.failed) console.log(`${r.name}: ${f.id} ${f.file} ${f.status}`);
}
if (notRun.size > 0) console.log(`実行しない行:${[...notRun].join('、')}`);
// 次に直す落ちたテストを決めるため、落ちたテストの行の ID を重ねずに集め、仕分けでアプリの不具合か保留に分かれた ID を除く。
const remaining = [...new Set(runs.flatMap((r) => r.failed.map((f) => f.id)))].filter((id) => !settled.has(id));
console.log(JSON.stringify({ runs, notRun: [...notRun], remaining }));
process.exit(runs.every((r) => r.passed) ? 0 : 1);
