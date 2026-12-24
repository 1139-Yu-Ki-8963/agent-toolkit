#!/usr/bin/env node
// 目的: 元のテストケースの JSON の写しに、行ごとの結果の欄(結果、実際の結果、判定、実施日、実施者、実施した環境、証跡、保留の理由、修正の提案)を全件入れた、結果入りのテストケースの JSON を書いて確かめる(step 6-1)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: テストケースの場所.json が指す元のテストケースの JSON(読むだけで書き換えない)、cases/<工程>/ の仕分け.json と突き合わせ.json、work/results/ の all-1、all-2、single の report.json、package.json
// 書くもの: cases/<工程>/テストケース-結果-<番号>.json(番号は 1 から、まだない最初の番号)。標準出力の 1 行目に書いたパス、続けて違反の行と「問題なし」か「問題あり: <件数> 件」を出す。終了コードが 0 でないときは、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す
// 終了コード: 0 は書けて確かめに合う、1 は確かめに合わない(4 点が外れた保留の行か、提案の行がない保留の行か、承認が「する」の提案があるときは、結果の JSON を書かない)、2 は呼び出しの誤りか読むファイルがない。0 でないときは中止する
// ── 確かめる中身 ──
// 結果の値は、行ごとに、次の順で決める(値は 合格、不合格、保留 の 3 つ。流していない行は作らないので、実行前は残らない)。
// - 実行しない行(notRunRow が決める。テストデータの計画.json の欄「保留にした行」にある行と、突き合わせ.json の提案の根拠が NOT_RUN のどれかで始まる行と、欄「実施する利用者」か「事前のデータ」が仮の番号を持つ行)は、実行した結果を読まずに保留にする。欄「保留にした行」の行は、欄の理由の字を、実際の結果と保留の理由に出す。
// - 仕分けの同じ回の行に、分類が保留(テストケースの修正の提案)の行か保留(設計書への質問)の行を持つ行と、突き合わせ.json に提案を持つ行と、期待結果に「外した項目: …」の文を持つ行は、保留にし、保留の理由に、その理由を書く。
// - ほかの行で、all-1、all-2、single のどれかで落ち、仕分けの同じ回の行の分類がすべてアプリの不具合の行は、不合格にする。
// - ほかの行は、3 つの実行のすべてで合格したら合格にし、落ちたのに仕分けで分かれていない行は、違反として出す。
// 欄の値は、実施者が「AI」、実施した環境が「<ブラウザの名前と版> / e2e <版>」(ブラウザの値がないときや混ざるときは、その理由を書く)、実際の結果が人向けの文の配列、判定が 1 行の文、証跡が名前とパスの組、保留の行の修正の提案がその ID の提案とする。
// ── 確かめる中身の終わり ──
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';
import { caseJsonPath, loadCaseFile, rowsOf, sortTable, matchTables, proposalsOf, heldRows, validate, casesDir, planFile, readJson as readJsonFile, notRunRow, heldMap } from './test-cases.mjs';

// 期待結果の「外した項目: …(設計書の矛盾。指摘-番号)」の字を見分け、設計書への質問がある行として扱うため
const OMITTED = /外した項目: [^(]+\(設計書の矛盾。指摘-\d+\)/;
const [stage, ...extra] = process.argv.slice(2);
const cwd = process.cwd();
const stage_ = stage ?? '<工程>';
// 中止するときに、理由とユーザーが次にすることの 2 行を標準エラーに出す。
function abortLines(detail) {
  console.error(`理由: 結果入りのテストケースの JSON を書けないか、書いた JSON が確かめに合わない(${detail})。`);
  console.error(`ユーザーが次にすること: \`${path.join(cwd, 'work', 'results')}/\` の report.json と、場所のファイル \`${path.join(cwd, 'cases', stage_, 'テストケースの場所.json')}\` が指す元のテストケースの JSON と突き合わせと仕分けがあるかと、落ちたテストが仕分けでアプリの不具合か保留に分かれているかを確かめてから、もう一度依頼する。`);
}
const stop = (m) => { console.error(`呼び出しの誤り: ${m}`); abortLines(m); process.exit(2); };
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、決まった名前のファイルだけを読み書きするため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('build-results-json.mjs <工程>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const readJson = (p) => { try { return JSON.parse(read(p)); } catch { return stop(`JSON として読めない: ${p}`); } };

const CASES = casesDir('.', stage);
const RESULTS = e2ePath('.', 'work/results/**');
const ALL1 = path.join(RESULTS, 'all-1', 'report.json');
const ALL2 = path.join(RESULTS, 'all-2', 'report.json');
const matchPath = `${CASES}/突き合わせ.json`;
const sortPath = `${CASES}/仕分け.json`;
const planPath = `${CASES}/テストデータの計画.json`;

let mdPath;
try { mdPath = caseJsonPath('.', stage); } catch (e) { stop(e.message); }
const srcText = read(mdPath);
const loaded = loadCaseFile(mdPath);
if (loaded.errors.length > 0) stop(`${mdPath} がスキーマの形を満たさない(${loaded.errors[0]})`);
if (loaded.obj.工程 !== stage) stop(`${mdPath} の欄「工程」が ${loaded.obj.工程} で、引数の工程 ${stage} と違う`);
let s;
let pTable;
try { s = sortTable('.', stage); [, pTable] = matchTables('.', stage); } catch (e) { stop(e.message); }
const proposalsRaw = proposalsOf('.', stage);
const reps = { [ALL1]: readJson(ALL1).run ?? {}, [ALL2]: readJson(ALL2).run ?? {} };
const pkg = readJson('package.json');

const errors = [];
const sIdx = Object.fromEntries(['ID', '分類', '原因', '根拠', '4 点の点検'].map((n) => [n, s.cols.indexOf(n)]));
// 2 回目の全行の実行を始めた日を、実施日に使うため。
const date = String(reps[ALL2].startedAt ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
if (!date) errors.push(`${ALL2}: run.startedAt が YYYY-MM-DD で始まらない`);
if (errors.length > 0) finish(null);

// 同じ回の仕分けの行: ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行。
const ROLE = /^役割 ([^:]+):/;
function sameRound(id) {
  const at = s.rows.map((r, k) => (r[sIdx.ID] === id ? k : -1)).filter((k) => k >= 0);
  if (at.length === 0) return [];
  const last = at[at.length - 1];
  const group = [s.rows[last]];
  const role = (r) => String(r[sIdx['原因']] ?? '').match(ROLE)?.[1];
  if (!role(s.rows[last])) return group;
  for (let k = last - 1; k >= 0 && s.rows[k][sIdx.ID] === id && role(s.rows[k]) && !group.some((g) => role(g) === role(s.rows[k])); k--) group.unshift(s.rows[k]);
  return group;
}
const proposals = proposalsRaw.map((x) => ({ id: String(x.ID ?? ''), from: String(x.元の文 ?? ''), to: String(x.直す案 ?? ''), ok: String(x.承認 ?? ''), why: String(x.根拠 ?? ''), raw: x }));
// 承認が「する」の提案は、step 2-6 で中止するので、ここに来たら違反にして書かない。
for (const x of proposals.filter((y) => y.ok === 'する')) errors.push(`${x.id}: ${matchPath} の欄「テストケースの修正の提案」に、承認が「する」の提案がある(designing-black-box-test-cases で元のテストケースの JSON を直し、setting-up-e2e-test-data から実行し直す)`);
errors.push(...heldRows(s, pTable, sortPath, matchPath));
if (errors.length > 0) finish(null);

const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
const NO_PERSON = 'テストケースが利用者かデータを決めていない';
const rows = rowsOf(loaded.obj);
const rowOf = (id) => rows.find((r) => r.id === id);
const undecidedPerson = (r) => r !== undefined && (r.役割の仮.length > 0 || r.データの仮.length > 0);
// テストデータの計画.json の欄「保留にした行」(ID と理由の組)。ないときは空。
let plan = {};
try { plan = readJsonFile(planFile('.', stage)); } catch { plan = {}; }
const held = heldMap(plan);
// 提案の根拠と、利用者かデータが仮の番号の行から決めた実行しない行の { ID → 理由 }。実行しない行かどうかは、notRunRow の 1 つの関数で決める。
const fromProposals = new Map(rows.map((r) => r.id).map((id) => [id, NOT_RUN.find((w) => proposals.some((x) => x.id === id && x.why.startsWith(w))) ?? (undecidedPerson(rowOf(id)) ? NO_PERSON : undefined)]).filter(([, w]) => w !== undefined));
const notRunOf = (id) => { const v = notRunRow(id, plan, fromProposals); return v.実行しない ? v.理由 : undefined; };
const SPLIT = '判定が割れたまま';
const voteCol = s.cols.indexOf('判定(はいの数/人数)');

// テストの結果を、all-1、all-2、1 ファイルずつの実行の順に見て、最初に落ちた実行の report.json のパスと、落ちた役割の一覧を返す。すべて合格なら null を返す。
function failedIn(id) {
  const file = `${CASES}/${stage}-${id}.e2e.ts`;
  const single = path.join(RESULTS, 'single', `${stage}-${id}`, 'report.json');
  const all = { ...reps, [single]: fs.existsSync(single) ? readJson(single).run ?? {} : null };
  if (!all[single]) { errors.push(`${id}: ${single} がない`); return null; }
  for (const [p, run] of Object.entries(all)) {
    const mine = (run.results ?? []).filter((x) => x.selected && x.kind === 'test' && x.file === file);
    if (mine.length === 0) { errors.push(`${id}: ${p} の中の ${file} のテストが 0 件(1 件以上のはず)`); return null; }
    const bad = mine.filter((x) => x.status !== 'passed');
    // 落ちたテストの題名の末尾の括弧から役割の名前を取り出し、どの役割が落ちたかを示すため
    if (bad.length > 0) return { path: p, roles: mine.length > 1 ? bad.map((x) => (x.titlePath ?? []).at(-1)?.match(/[((]([^()()]+)[))]$/)?.[1] ?? (x.titlePath ?? []).at(-1) ?? '') : [] };
  }
  return null;
}

// 仕分けの根拠の字から、e2e のフォルダの中にあるファイルのパス(cases/、work/、lib/ で始まるもの)を取り出す。
function evidenceFiles(group) {
  const out = [];
  // 根拠の文から cases/、work/、lib/ で始まるパスを、空白、読点、括弧の手前まで取り出すため
  for (const r of group) for (const m of String(r[sIdx['根拠']] ?? '').matchAll(/(?:cases|work|lib)\/[^\s、:()()「」]+/g)) {
    // パスの末尾に付いた句読点を外し、ファイルの名前にするため
    const p = m[0].replace(/[。,.]+$/, '');
    if (fs.existsSync(p) && !out.includes(p)) out.push(p);
  }
  return out;
}
const proofOf = (name, p) => ({ 名前: name, パス: p });
const toEvidence = (list) => list.map(([name, p]) => proofOf(name, p));

// 1 行の結果の欄を決める。決まらないときは null を返す(errors に理由を足す)。
function fill(id, expectedList) {
  const group = sameRound(id);
  const classes = group.map((r) => r[sIdx['分類']] ?? '');
  const app = classes.length > 0 && classes.every((c) => c === 'アプリの不具合');
  const mine = proposals.filter((x) => x.id === id);
  const open = mine.filter((x) => x.to.includes('<決める値:'));
  const ask = classes.includes('保留(テストケースの修正の提案)') || mine.length > 0;
  const doubt = classes.includes('保留(設計書への質問)') || OMITTED.test(expectedList.join(' '));
  const props = mine.map((x) => ({ 元の文: x.from.trim() || '(なし)', 直す案: x.to.trim() || '(なし)', 根拠: x.why.trim() || '(なし)', 承認: x.raw.承認 }));
  const skipBy = notRunOf(id);
  // 期待結果の文から「指摘-番号」をすべて取り出し、保留の理由に並べるため
  const holdReason = (extra = []) => [ask && `テストケースの修正の提案がある(${mine.length} 件。${matchPath} の欄「テストケースの修正の提案」)`, ...extra, doubt && `設計書への質問がある(${[...expectedList.join(' ').matchAll(/指摘-\d+/g)].map((m) => m[0]).join('、') || sortPath})`].filter(Boolean);
  if (skipBy) {
    // 欄「保留にした行」にある行は、欄の理由の字を、実際の結果と保留の理由に出す。
    if (held.has(id)) return { result: '保留', actual: [`実行していない(${skipBy})`], judge: '保留にした行なので、実行した結果を読まずに保留にした', proofs: [['保留にした行(テストデータの計画)', planPath]], hold: [skipBy, ...holdReason()].join('。'), props };
    return { result: '保留', actual: [`実行していない(${skipBy})`], judge: '実行しない行なので、実行した結果を読まずに保留にした', proofs: [['テストケースの修正の提案', matchPath]], hold: holdReason().join('。') || `実行していない(${skipBy})`, props };
  }
  const before = errors.length;
  const hit = failedIn(id);
  if (errors.length > before) return null;
  const failed = hit?.path ?? null;
  const notes = [];
  if (open.length > 0) notes.push(`直す案の値が決まっていない(${matchPath} の ${id} の、直す案が <決める値: …> を持つ提案 ${open.length} 件)`);
  // 「はいの数/人数」の形の欄のうち、同数か人数が 2 未満の行を選び、判定が決まっていないと示すため
  const split = voteCol < 0 ? [] : group.map((r) => String(r[voteCol] ?? '').match(/^(\d+)\/(\d+)$/)).filter((m) => m && (2 * m[1] === +m[2] || +m[2] < 2));
  if (split.length > 0) notes.push(`${SPLIT}(はいの数/人数 ${split.map((m) => m[0]).join('、')})`);
  const causes = group.length > 0 ? group.map((r) => `${r[sIdx['原因']] || 'なし'}`) : [];
  // 期待結果の末尾の「。」を外し、「…のとおりになった」に続けられるようにするため
  const actualFail = failed ? [...(hit.roles.length > 0 ? [`落ちた役割: ${hit.roles.join('、')}`] : []), ...causes] : expectedList.length > 0 ? expectedList.map((x) => `期待結果「${x.replace(/。$/, "")}」のとおりになった`) : ['期待結果のとおりになった'];
  // 「はいの数/人数」の形の欄だけを集め、判定の数を取り出すため
  const votes = group.map((r) => String(r[voteCol] ?? '').match(/^(\d+)\/(\d+)$/)).filter(Boolean);
  const voteSentence = votes.length > 0 ? `判定者 ${votes.map((m) => m[2]).join('、')} 人中 ${votes.map((m) => m[1]).join('、')} 人が、アプリの不具合と判断` : '';
  const evid = [];
  if (failed) evid.push(['最初に落ちた実行の記録', failed]); else evid.push(['2 回目の全行の実行の記録', ALL2]);
  for (const f of evidenceFiles(group)) evid.push(['仕分けの根拠のファイル', f]);
  if (ask || doubt) {
    return { result: '保留', actual: actualFail, judge: split.length > 0 ? `判定者の答えが同数に割れたまま(はいの数/人数 ${split.map((m) => m[0]).join('、')})` : voteSentence || (classes.length > 0 ? `仕分けの分類: ${[...new Set(classes)].join('、')}` : ''), proofs: [...evid, ...(ask ? [['テストケースの修正の提案', matchPath]] : [])], hold: holdReason(notes).join('。'), props };
  }
  if (failed && app) return { result: '不合格', actual: actualFail, judge: voteSentence || '仕分けの分類が、すべてアプリの不具合', proofs: evid, hold: '', props: [] };
  if (failed) return errors.push(`${id}: ${failed} で落ちたが、同じ回の仕分けの行の分類が「${classes.join('、') || 'なし'}」で、アプリの不具合か保留に分かれていない`) && null;
  return { result: '合格', actual: actualFail, judge: '全行の実行 2 回と 1 ファイルずつの実行が、すべて合格', proofs: evid, hold: '', props: [] };
}

// 実施した環境: 2 回の全行の実行の記録が持つブラウザの名前と版と、e2e の道具の名前と版から決める。決まらないときは、空にせず理由を書く。
const browsers = [...new Set(Object.values(reps).flatMap((run) => (run.results ?? []).filter((x) => x.selected && x.kind === 'test' && String(x.file).startsWith(`${CASES}/`)).flatMap((x) => (x.attempts ?? []).map((a) => a.environment?.browser).filter(Boolean))))];
const version = pkg.devDependencies?.e2e ?? pkg.dependencies?.e2e;
const browserPart = browsers.length === 1 ? browsers[0] : browsers.length === 0 ? '不明(実行の記録にブラウザの値がない)' : `${browsers.join(' と ')} が混ざる`;
const toolPart = version ? `e2e ${version}` : '不明(package.json に e2e の版がない)';
const environment = `${browserPart} / ${toolPart}`;

const result = JSON.parse(srcText);
result.テスト環境 = environment;
for (const tc of result.テストケース) {
  const expectedList = tc.手順.map((x) => x.期待結果).filter((x) => x !== '');
  const v = fill(tc.ID, expectedList);
  if (!v) continue;
  const evidence = toEvidence(v.proofs).filter((x, i, a) => a.findIndex((y) => y.パス === x.パス && y.名前 === x.名前) === i);
  tc.結果 = {
    結果: v.result,
    実際の結果: v.actual,
    判定: v.judge,
    実施日: date,
    実施者: 'AI',
    実施した環境: environment,
    証跡: evidence,
    保留の理由: v.hold,
    修正の提案: v.props,
  };
}
if (errors.length > 0) finish(null);
const bad = validate(result);
if (bad.length > 0) { errors.push(...bad.map((m) => `結果入りの JSON: ${m}`)); finish(null); }

// 番号は 1 から、まだない最初の番号。同時に書かれたファイルを上書きしないため、ないときだけ書く。
let n = 1;
while (fs.existsSync(`${CASES}/テストケース-結果-${n}.json`)) n++;
const outPath = `${CASES}/テストケース-結果-${n}.json`;
try { fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' }); } catch (e) { stop(`書けない: ${outPath}: ${e.message}`); }
// 書いた JSON を読み直して形を確かめ、元のテストケースの JSON が変わっていないことも確かめる。
const back = loadCaseFile(outPath);
for (const m of back.errors) errors.push(`${outPath}: ${m}`);
if (back.obj && back.obj.テストケース.map((c) => c.ID).join('\u0000') !== rows.map((c) => c.id).join('\u0000')) errors.push(`${outPath}: 行の ID が、元のテストケースの JSON の行の ID と、同じ順で 1 行ずつ同じでない`);
if (read(mdPath) !== srcText) errors.push(`${mdPath}: 元のテストケースの JSON が変わった`);
finish(outPath);

function finish(written) {
  if (written && errors.length === 0) console.log(written);
  else if (written) console.log(`書いたファイル: ${written}`);
  for (const e of errors) console.log(e);
  console.log(errors.length > 0 ? `問題あり: ${errors.length} 件` : '問題なし');
  if (errors.length > 0) abortLines(errors.join('、'));
  process.exit(errors.length > 0 ? 1 : 0);
}
