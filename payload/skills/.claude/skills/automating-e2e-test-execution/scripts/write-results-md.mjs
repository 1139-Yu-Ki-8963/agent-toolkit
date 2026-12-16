#!/usr/bin/env node
// 目的: 元のテストケースの md の行ごとの結果の 5 列を、実行した結果、仕分け、テストケースの修正の提案、期待結果の外した項目の文で決め、結果のファイルに書いて確かめる(step 6-1)
// 引数: <工程>(<e2e のフォルダ> をカレントのフォルダにして実行する)
// 読むもの: テストケースの場所.txt が指す元の md(読むだけで書き換えない)、cases/<工程>/ の仕分け.md と突き合わせ.md、work/results/ の all-1、all-2、single の report.json
// 書くもの: cases/<工程>/結果-<番号>.md(番号は 2 から、まだない最初の番号)。1 行目に書いたパスを標準出力に、呼び出しの誤りを標準エラーに出す。終了コードが 0 でないときは、標準エラーに「理由: 」の行と「ユーザーが次にすること: 」の行を出す
// 終了コード: 0 は書けて確かめに合う、1 は確かめに合わない(4 点が外れた保留の行か、提案の行がない保留の行があるときは、結果の md を書かない)、2 は呼び出しの誤りか読むファイルがない。0 でないときは中止する
// ── 確かめる中身(SKILL.md の手順から移した説明) ──
// スクリプトは、元の md を、場所のファイル `cases/<工程>/テストケースの場所.txt` の 1 行目のパスで読み、元の md の行ごとに結果の 5 列の値を決め、`cases/<工程>/結果-<番号>.md`(番号は 2 から、まだない最初の番号)に、見出し `# <工程>の結果`、行 `- テストケース: <元の md の絶対パス>`、ID と結果の 5 列の表(行は元の md の行の順)を書き、書いたあとに、列、行の ID の順、結果の 5 列の値の形と、元の md が変わっていないことを確かめる。
// 行「- テストケース:」の次に、行「- テストケースの中身の指紋: <値>」(fingerprint.mjs)と、実行の記録のブラウザの名前と版が 1 つに決まるときの行「- テスト環境: <名前> <版>」を書く。
// 突き合わせの表「テストケースの修正の提案」に承認が「する」の提案があるときは、スクリプトは書かずに終了コード 1 で止まる(step 2-6 で中止するので、ここには来ない)。
// スクリプトは、書く前に、step 7-1 の終わりの条件の仕分けの表と同じ関数(check-end-conditions.mjs の heldRows の写し)で、仕分けの保留の行が 4 点とも通ること(根拠が「テストケースが役割か所属を決めていない」で始まる同じ ID の提案を持つ保留(テストケースの修正の提案)の行は、1 点目が外れてもよい)と、保留(テストケースの修正の提案)の行が表「テストケースの修正の提案」の列「ID」に同じ ID の行を持つことを確かめ、違反があるときは、結果のファイルを書かずに終了コード 1 で止まる。
// 結果の値は、行ごとに、次の順で決める。
// - 実行しない行は、実行した結果を読まずに `保留(テストケースの修正の提案がある)`(期待結果の欄に外した項目の文を持つときは、`保留(テストケースの修正の提案がある、設計書への質問がある)`)とし、実際の結果に「実行していない(<実行しない行にした提案の根拠の頭の語。「テストケースの手順を、この e2e の道具ではそのまま行えない」か「テストケースが画面の URL を決めていない」。前提条件の「だれ:」の呼び名か「データ:」が仮-番号の行は「テストケースが利用者かデータを決めていない」>)」、証跡と不具合の番号に突き合わせのパスを書く。
// - 仕分けの同じ回の行の列「判定(はいの数/人数)」が同数(はいの数の 2 倍が人数)の行は、証跡と不具合の番号に「判定が割れたまま(はいの数/人数 <値>。…)」を添える。
// - `cases/<工程>/仕分け.md` の同じ回の行に、分類が保留(テストケースの修正の提案)の行を持つ行と、突き合わせの表「テストケースの修正の提案」に同じ ID の行を持つ行(提案はどのファイルにも入れないので、承認の値にかかわらない)は、理由「テストケースの修正の提案がある」を持つ。直す案が `<決める値: …>` を持つ行は、証跡と不具合の番号に「直す案の値が決まっていない」と書く。
// - 「A か B」の行は、1 つのファイルの役割ごとのテストがすべて合格のときだけ合格とし、1 つでも落ちたら、その ID の結果を、落ちたテストの仕分けの最後の行で決める(不合格か保留)。実際の結果の頭に「落ちた役割: <役割の一覧>。」を書き、レポートは、この実際の結果を出す。
// - 仕分けの同じ回の行に、分類が保留(設計書への質問)の行を持つ行と、期待結果の欄に「外した項目: <項目>(設計書の矛盾。指摘-<番号>)」の文を持つ行は、理由「設計書への質問がある」を持つ。
// - 理由を持つ行は、`保留(<理由を読点で並べたもの>)` とする。仕分けの同じ回の行にアプリの不具合の行があっても、理由を持つときは保留とし(同じ回の行に保留が 1 つでもあれば保留)、証跡と不具合の番号に、アプリの不具合の候補を添える。
// - ほかの行で、`work/results/all-1/`、`work/results/all-2/`、`work/results/single/<工程>-<ID>/` の report.json のどれかで落ち、仕分けの同じ回の行の分類がすべてアプリの不具合の行は、`不合格(アプリの不具合の候補)` とする。
// - ほかの行は、3 つの実行のすべてで合格したら `合格` とし、落ちたのに仕分けで分かれていない行は、違反として出す。
// 元の md の列「結果」の見出しが古い名前 `結果(合格、不合格、未実施)` のときも、結果のファイルの列は新しい名前 `結果(合格、不合格、保留)` で書く。
// ── 確かめる中身の終わり ──
// e2e のフォルダの結果のファイル cases/<工程>/結果-<番号>.md(列は ID と結果の 5 列)に書いて確かめる(step 6-1)。
// 元のテストケースの md のパスは、setting-up-e2e-test-data が書いた場所のファイル(cases/<工程>/テストケースの場所.txt)の 1 行目とする。元の md は読むだけで、書き換えない。
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';
import { fingerprint } from './fingerprint.mjs';

const RESULT = '結果(合格、不合格、保留)';
// 前の版の designing-black-box-test-cases が書いた列の名前の md も、テストケースの表として受けるため。
const OLD_RESULT = '結果(合格、不合格、未実施)';
const REST = ['実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const FIVE = [RESULT, ...REST];
const OUT_COLS = ['ID', ...FIVE];
const RESULTS = e2ePath('.', 'work/results/**');
const ALL1 = path.join(RESULTS, 'all-1', 'report.json');
const ALL2 = path.join(RESULTS, 'all-2', 'report.json');
const PROPOSAL = 'テストケースの修正の提案';
// 期待結果の欄から、設計書の矛盾のために外した項目を見つけるため。
const OMITTED = /外した項目: [^(]+\(設計書の矛盾。指摘-\d+\)/;
// 書いたあとに、列「結果」の値が決まった 5 つの形のどれかかを確かめるため。
const VALUE = /^(合格|不合格\(アプリの不具合の候補\)|保留\((テストケースの修正の提案がある|設計書への質問がある|テストケースの修正の提案がある、設計書への質問がある)\))$/u;
const [stage, ...extra] = process.argv.slice(2);
// 中止するときに、理由とユーザーが次にすることの 2 行を標準エラーに出す。<e2e のフォルダ> はカレントのフォルダ、<工程> は引数の値で埋める。
function abortLines(detail) {
  const cwd = process.cwd();
  console.error(`理由: 結果のファイルを書けないか、書いた結果のファイルが確かめに合わない(${detail})。`);
  console.error(`ユーザーが次にすること: \`${path.join(cwd, 'work', 'results')}/\` の report.json と、場所のファイル \`${path.join(cwd, 'cases', stage ?? '<工程>', 'テストケースの場所.txt')}\` が指す元の md と突き合わせと仕分けがあるかと、落ちたテストが仕分けでアプリの不具合か保留に分かれているかと、保留の行が 4 点の点検を通り、保留(テストケースの修正の提案)の行が提案の行を持つかを確かめてから、もう一度依頼する。`);
}
const stop = (m) => { console.error(`呼び出しの誤り: ${m}`); abortLines(m); process.exit(2); };
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、決まった名前のファイルだけを読み書きするため。
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('write-results-md.mjs <工程>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const readJson = (p) => { try { return JSON.parse(read(p)); } catch { return stop(`JSON として読めない: ${p}`); } };
// 行を、エスケープしていない | で区切る。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// ファイルの表を、直前の見出しの文と、列と、データの行とともに返す。コードの囲みの中は読まない。
function tables(lines) {
  const out = [];
  let title = '';
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // コードの囲みの中の表を数えないため、囲みの始まりと終わりの行で、囲みの中かを切り替える。
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    // 表がどの節のものかを知るため、見出しの文を次の表に付ける。
    const h = lines[i].match(/^#{1,6}\s+(.*)$/);
    if (h) { title = h[1].trim(); continue; }
    // 表の始まりを、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分けるため。
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      // 列の名前の行と区切りの行を飛ばし、本体の行から表の行の終わりを探すため。
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      out.push({ title, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells) });
      // 外の繰り返しが i を 1 つ進めるので、表の次の行を読み飛ばさないため。
      i = j - 1;
    }
  }
  return out;
}

// 工程ごとのファイルは cases/<工程>/ に置く。
// 置き場のパスは、3 つのスキルが同じ中身で持つ定義 assets/e2e-layout.json から取る。
// 定義のフォルダのパスは末尾に / を持つので、ファイルの名前を / でつなぐために末尾の / を外す。
const CASES = e2ePath('.', 'cases/<工程>/', { 工程: stage }).replace(/\/$/, '');
const mdPath = read(`${CASES}/テストケースの場所.txt`).split('\n')[0].trim();
const matchPath = `${CASES}/突き合わせ.md`;
const sortPath = `${CASES}/仕分け.md`;
const srcText = read(mdPath);
const t = tables(srcText.split('\n'))[0];
const p = tables(read(matchPath).split('\n')).find((x) => x.title === PROPOSAL);
const s = tables(read(sortPath).split('\n'))[0];
const reps = { [ALL1]: readJson(ALL1).run ?? {}, [ALL2]: readJson(ALL2).run ?? {} };
const pkg = readJson('package.json');
if (!t) stop(`${mdPath} に、テストケースの表がない`);
if (!p) stop(`${matchPath} に、見出し「${PROPOSAL}」の下の表がない`);
if (!s) stop(`${sortPath} に、表がない`);

const errors = [];
const idx = Object.fromEntries(['ID', '期待結果'].map((n) => [n, t.cols.indexOf(n)]));
for (const [n, c] of Object.entries(idx)) if (c < 0) errors.push(`${mdPath}: 列「${n}」がない`);
if (!t.cols.includes(RESULT) && !t.cols.includes(OLD_RESULT)) errors.push(`${mdPath}: 列「${RESULT}」がない`);
const pIdx = Object.fromEntries(['ID', '元の文', '直す案', '承認'].map((n) => [n, p.cols.indexOf(n)]));
for (const [n, c] of Object.entries(pIdx)) if (c < 0) errors.push(`${matchPath}: 表「${PROPOSAL}」に、列「${n}」がない`);
const sIdx = Object.fromEntries(['ID', '分類', '原因', '根拠', '4 点の点検'].map((n) => [n, s.cols.indexOf(n)]));
for (const [n, c] of Object.entries(sIdx)) if (c < 0) errors.push(`${sortPath}: 列「${n}」がない`);
// 2 回目の全行の実行を始めた日を、実施日に使うため。
const date = String(reps[ALL2].startedAt ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
if (!date) errors.push(`${ALL2}: run.startedAt が YYYY-MM-DD で始まらない`);
// e2e の版を実施者に書くため。
const version = pkg.devDependencies?.e2e ?? pkg.dependencies?.e2e;
if (!version) errors.push('package.json: e2e の版がない');
if (errors.length > 0) finish(null);

// 仕分けの ID ごとの最後の行と、提案の表の行を、ID で引けるようにする。
// 同じ回の仕分けの行: ID ごとの最後の行と、最後の行の原因が「役割 <役割>: 」で始まるときは、その直前に続く、原因が「役割 」で始まる違う役割の同じ ID の行。
// 「A か B」の行は、同じ回に、落ちた役割ごとに 1 行ずつを続けて書くため。
const ROLE = /^役割 ([^:]+):/;
function sameRound(id) {
  const at = s.rows.map((r, k) => (r[sIdx.ID] === id ? k : -1)).filter((k) => k >= 0);
  if (at.length === 0) return [];
  const last = at[at.length - 1];
  const group = [s.rows[last]];
  const role = (r) => String(r[sIdx['原因']] ?? '').match(ROLE)?.[1];
  if (!role(s.rows[last])) return group;
  // 同じ回に書いた役割ごとの行だけを集め、同じ役割が出たところで止めて前の回の行を入れないため。
  for (let k = last - 1; k >= 0 && s.rows[k][sIdx.ID] === id && role(s.rows[k]) && !group.some((g) => role(g) === role(s.rows[k])); k--) group.unshift(s.rows[k]);
  return group;
}
const why = p.cols.indexOf('根拠');
const proposals = p.rows.map((r) => ({ id: r[pIdx.ID], from: r[pIdx['元の文']], to: r[pIdx['直す案']], ok: r[pIdx['承認']], why: why < 0 ? '' : r[why] ?? '' }));
// このスキルは、提案を元の md にもほかのファイルにも入れない。承認が「する」の提案は、step 2-6 で中止するので、ここに来たら違反にして書かない。
for (const x of proposals.filter((y) => y.ok === 'する')) errors.push(`${x.id}: ${matchPath} の表「${PROPOSAL}」に、承認が「する」の提案がある(designing-black-box-test-cases で元の md を直して承認し、setting-up-e2e-test-data から実行し直す)`);
// step 7-1 の終わりの条件(check-end-conditions.mjs の仕分け)と同じ heldRows で、4 点が外れた保留の行と、提案の行がない保留(テストケースの修正の提案)の行を確かめ、あれば結果の md を書かない。
errors.push(...heldRows(s, p, sortPath, matchPath));
if (errors.length > 0) finish(null);
// 実行しない行は、根拠が NOT_RUN のどれかで始まる提案の行を持つ行と、前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行とする。
// NOT_RUN は、手順をこの e2e の道具でそのまま行えない行と、前提条件の「画面:」の URL をテストケースが決めていない行(仮-番号か括弧のない画面)の根拠の頭の語。
// この行は、step 3-1 でテストのファイルを書かず、実行しないので、実行した結果を読まずに保留にする。戻り値は、当たった頭の語か undefined。
const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
// 前提条件の「だれ:」の呼び名か「データ:」が仮-番号を持つ行(テストケースが利用者かデータを決めていない行)も、実行しない行とし、実際の結果の括弧の中を NO_PERSON にする。
// 条件は check-preparation-gates.mjs の untriedRows と同じ。
const NO_PERSON = 'テストケースが利用者かデータを決めていない';
const preCol = t.cols.indexOf('前提条件');
const undecidedPerson = (pre) => /仮-\d+/.test(String(pre ?? '').match(/だれ: ([^。]+)。/)?.[1] ?? '') || /仮-\d+/.test(String(pre ?? '').match(/データ: (.+)。\s*$/)?.[1] ?? '');
const notRunOf = (id) => NOT_RUN.find((w) => proposals.some((x) => x.id === id && x.why.startsWith(w))) ?? (preCol >= 0 && undecidedPerson(t.rows.find((r) => r[idx.ID] === id)?.[preCol]) ? NO_PERSON : undefined);
// 判定者を追加しても、はいといいえが同数のまま残った行(仕分けの列「判定(はいの数/人数)」で、はいの数の 2 倍が人数か、数えた答えが 2 つより少ない)の証跡に添える語。
const SPLIT = '判定が割れたまま';
const voteCol = s.cols.indexOf('判定(はいの数/人数)');
const notRunIds = new Set();

// テストの結果を、all-1、all-2、1 ファイルずつの実行の順に見て、最初に落ちた実行の report.json のパスと、落ちた役割の一覧を返す。すべて合格なら null を返す。
// 「A か B」の行は、1 つのファイルが役割ごとのテスト(題名の末尾が「(<役割>)」)を持ち、すべてが合格のときだけ合格とする。
function failedIn(id) {
  const file = `${CASES}/${stage}-${id}.e2e.ts`;
  const single = path.join(RESULTS, 'single', `${stage}-${id}`, 'report.json');
  const all = { ...reps, [single]: fs.existsSync(single) ? readJson(single).run ?? {} : null };
  if (!all[single]) { errors.push(`${id}: ${single} がない`); return null; }
  for (const [path, run] of Object.entries(all)) {
    const mine = (run.results ?? []).filter((x) => x.selected && x.kind === 'test' && x.file === file);
    if (mine.length === 0) { errors.push(`${id}: ${path} の中の ${file} のテストが 0 件(1 件以上のはず)`); return null; }
    const bad = mine.filter((x) => x.status !== 'passed');
    // 証跡に最初に落ちた実行を書き、実際の結果に、題名の末尾の半角か全角の括弧の中の役割を、落ちた役割として書くため。
    if (bad.length > 0) return { path, roles: mine.length > 1 ? bad.map((x) => (x.titlePath ?? []).at(-1)?.match(/[((]([^()()]+)[))]$/)?.[1] ?? (x.titlePath ?? []).at(-1) ?? '') : [] };
  }
  return null;
}

// 1 行の、結果、実際の結果、証跡と不具合の番号の 3 つを決める。
function fill(id, expected) {
  // 同じ回の仕分けの行に保留が 1 つでもあれば保留、ほかは、すべての行がアプリの不具合のときだけ不合格にする。
  const group = sameRound(id);
  const classes = group.map((r) => r[sIdx['分類']] ?? '');
  const app = classes.length > 0 && classes.every((c) => c === 'アプリの不具合');
  const mine = proposals.filter((x) => x.id === id);
  // 提案はどのファイルにも入れないので、提案を持つ行は保留にする。直す案が <決める値: …> を持つ提案は、そのことも証跡に書く。
  const open = mine.filter((x) => x.to.includes('<決める値:'));
  const ask = classes.includes('保留(テストケースの修正の提案)') || mine.length > 0;
  const doubt = classes.includes('保留(設計書への質問)') || OMITTED.test(expected);
  const skipBy = notRunOf(id);
  if (skipBy) {
    notRunIds.add(id);
    return [`保留(${['テストケースの修正の提案がある', doubt && '設計書への質問がある'].filter(Boolean).join('、')})`, `実行していない(${skipBy})`, `テストケースの修正の提案(${matchPath} の表「${PROPOSAL}」)。\`${matchPath}\``];
  }
  const before = errors.length;
  const hit = failedIn(id);
  if (errors.length > before) return null;
  const failed = hit?.path ?? null;
  const notes = [];
  if (open.length > 0) notes.push(`直す案の値が決まっていない(${matchPath} の表「${PROPOSAL}」の ${id} の、直す案が <決める値: …> を持つ提案 ${open.length} 件)`);
  if (ask) notes.push(`テストケースの修正の提案(${matchPath} の表「${PROPOSAL}」)`);
  // 判定者を追加しても同数のまま残った行(はいの数の 2 倍が人数か、人数が 2 より少ない行)を見つけるため。
  const split = voteCol < 0 ? [] : group.map((r) => String(r[voteCol] ?? '').match(/^(\d+)\/(\d+)$/)).filter((m) => m && (2 * m[1] === +m[2] || +m[2] < 2));
  if (split.length > 0) notes.push(`${SPLIT}(はいの数/人数 ${split.map((m) => m[0]).join('、')}。判定者ごとの答えは ${sortPath} の列「根拠」)`);
  // 設計書への質問の置き場を示すため、期待結果の欄の指摘の番号を並べ、ないときは仕分けを書く。
  if (doubt) notes.push(`設計書への質問(${[...expected.matchAll(/指摘-\d+/g)].map((m) => m[0]).join('、') || sortPath})`);
  if (failed && classes.includes('アプリの不具合')) notes.push(`アプリの不具合の候補(${sortPath})`);
  const proof = `\`${failed ?? ALL2}\``;
  // アプリの振る舞いと、どの役割で落ちたかと、それを確かめた場所を示すため。
  const actual = failed ? `${hit.roles.length > 0 ? `落ちた役割: ${hit.roles.join('、')}。` : ''}${group.length > 0 ? group.map((r) => `${r[sIdx['原因']] || 'なし'}${r[sIdx['根拠']] && r[sIdx['根拠']] !== 'なし' ? `(${r[sIdx['根拠']]})` : ''}`).join('。') : 'なし'}` : '期待結果のとおり';
  if (ask || doubt) return [`保留(${[ask && 'テストケースの修正の提案がある', doubt && '設計書への質問がある'].filter(Boolean).join('、')})`, actual, `${notes.join('。')}。${proof}`];
  // 同じ回の行がすべてアプリの不具合で、保留が 1 つもないときだけ不合格にするため。
  if (failed && app) return ['不合格(アプリの不具合の候補)', actual, `${notes.join('。')}。${proof}`];
  // 直していない役割を残したまま、結果を書かないため。
  if (failed) return errors.push(`${id}: ${failed} で落ちたが、同じ回の仕分けの行の分類が「${classes.join('、') || 'なし'}」で、アプリの不具合か保留に分かれていない`) && null;
  return ['合格', actual, proof];
}

// ── 保留の行の確かめ。check-end-conditions.mjs と write-results-md.mjs に、ここから heldRows までを同じ形で写す。──
// 引数: t は仕分けの最初の表、p は表「テストケースの修正の提案」(どれも { cols, rows })。sortName と matchName は、違反の行に出す仕分けと突き合わせのファイルの名前。
// 保留の行は 4 点とも通る(役割か所属を決めていない提案を持つ保留(テストケースの修正の提案)の行だけは、1 点目が外れてもよい)。
// 保留(テストケースの修正の提案)の行は、表「テストケースの修正の提案」の列「ID」に同じ ID の行を持つ。列がないときは、その確かめをしない(列の抜けは呼ぶ側が出す)。
// 戻り値: 違反の行の配列。
function heldRows(t, p, sortName, matchName) {
  const ALL_PASSED = '操作する人 通った、事前データと場面 通った、手順のとおり 通った、確かめる文 通った';
  const NO_ROLE = 'テストケースが役割か所属を決めていない';
  // 列の並びによらずに読むため、列の名前で位置を引く。
  const [idc, cls, four] = ['ID', '分類', '4 点の点検'].map((n) => t.cols.indexOf(n));
  const [pid, why] = ['ID', '根拠'].map((n) => p.cols.indexOf(n));
  const out = [];
  for (const r of t.rows) {
    const id = idc >= 0 ? r[idc] ?? '' : '';
    const v = cls >= 0 ? r[cls] ?? '' : '';
    const held = v === '保留(テストケースの修正の提案)';
    const role = pid >= 0 && why >= 0 && p.rows.some((x) => x[pid] === id && String(x[why] ?? '').startsWith(NO_ROLE));
    // 点検を通っていない行を保留にして結果を決めないため。役割か所属を決めていない提案を持つ行だけは、1 点目が外れてもよい。
    if (v.startsWith('保留(') && four >= 0 && r[four] !== ALL_PASSED && !(held && /^操作する人 外れた、/.test(r[four] ?? '') && role)) out.push(`${sortName}: ${id}: 分類が「${v}」で、4 点の点検が「${r[four]}」`);
    if (held && pid >= 0 && !p.rows.some((x) => x[pid] === id)) out.push(`${sortName}: ${id}: 分類が保留(テストケースの修正の提案)で、${matchName} の表「テストケースの修正の提案」にこの ID の行がない`);
  }
  return out;
}
// ── 保留の行の確かめ、ここまで ──

// 元の md の行の順に、ID と結果の 5 列の行を作る。元の md の結果の 5 列は、空のまま読むだけにする。
const ids = t.rows.map((r) => r[idx.ID] ?? '');
const outRows = [];
for (const r of t.rows) {
  if (r.length !== t.cols.length) { errors.push(`${r[idx.ID] ?? '?'}: 列の数が ${r.length}(見出しは ${t.cols.length})`); continue; }
  const v = fill(r[idx.ID], r[idx['期待結果']] ?? '');
  if (!v) continue;
  const values = { [RESULT]: v[0], '実際の結果': v[1], '実施日': date, '実施者': `AI(e2e ${version})`, '証跡と不具合の番号': v[2] };
  outRows.push(`| ${[r[idx.ID], ...FIVE.map((n) => values[n])].join(' | ')} |`);
}
if (errors.length > 0) finish(null);

// 番号を 2 から 1 ずつ追加し、まだない最初の名前に書く。元のテストケースの md は書き換えない。
// 番号 1 は元の md に当たるので、結果のファイルの番号は 2 から始める。
let n = 2;
while (fs.existsSync(`${CASES}/結果-${n}.md`)) n++;
const outPath = `${CASES}/結果-${n}.md`;
// 書き戻しが、テストのあとに元の md が変わったかと、使ったブラウザを知るため、頭の行に指紋とテスト環境を書く。
// ブラウザは、この工程の 2 回の全行の実行の記録が持つ値が 1 つに決まるときだけ書く。
const browsers = [...new Set(Object.values(reps).flatMap((run) => (run.results ?? []).filter((x) => x.selected && x.kind === 'test' && String(x.file).startsWith(`${CASES}/`)).flatMap((x) => (x.attempts ?? []).map((a) => a.environment?.browser).filter(Boolean))))];
const head = [`- テストケース: ${mdPath}`, `- テストケースの中身の指紋: ${fingerprint(srcText)}`, ...(browsers.length === 1 ? [`- テスト環境: ${browsers[0]}`] : [])];
const text = `# ${stage}の結果\n\n${head.join('\n')}\n\n| ${OUT_COLS.join(' | ')} |\n|${OUT_COLS.map(() => '---').join('|')}|\n${outRows.join('\n')}\n`;
// 同時に書かれたファイルを上書きしないため、ないときだけ書く。
try { fs.writeFileSync(outPath, text, { flag: 'wx' }); } catch (e) { stop(`書けない: ${outPath}: ${e.message}`); }

// 書いたファイルを読み直し、列、行の ID の順、結果の 5 列の値の形を確かめる。元の md が変わっていないことも確かめる。
const got = tables(fs.readFileSync(outPath, 'utf8').split('\n'))[0];
// 書いたあとに形を確かめるため、列ごとの値の形を決める(証跡は work/results/ の下の report.json)。
const checks = { [RESULT]: VALUE, '実際の結果': /./u, '実施日': /^\d{4}-\d{2}-\d{2}$/u, '実施者': /^AI\(e2e /u, '証跡と不具合の番号': /work\/results\/\S+\/report\.json/u };
if (!got || got.cols.join(',') !== OUT_COLS.join(',')) errors.push(`${outPath}: 列が「${OUT_COLS.join('、')}」でない`);
else {
  const gotIds = got.rows.map((r) => r[0]);
  // ID に現れない字でつないで比べ、行の抜けと増えと並びの違いを見つけるため。
  if (gotIds.join('\u0000') !== ids.join('\u0000')) errors.push(`${outPath}: 行の ID が、元の md の行の ID と、同じ順で 1 行ずつ同じでない`);
  for (const r of got.rows) {
    if (r.length !== OUT_COLS.length) { errors.push(`${r[0]}: 列の数が ${r.length}(${OUT_COLS.length} のはず)`); continue; }
    // 実行しない行の証跡は、実行した結果でなく、突き合わせの提案の表を指す。
    const ck = notRunIds.has(r[0]) ? { ...checks, '証跡と不具合の番号': new RegExp(`\`${matchPath}\``, 'u') } : checks;
    FIVE.forEach((x, k) => { if (!ck[x].test(r[k + 1] ?? '')) errors.push(`${r[0]}: 列「${x}」が /${ck[x].source}/ に合わない`); });
  }
}
if (read(mdPath) !== srcText) errors.push(`${mdPath}: 元の md が変わった`);
finish(outPath);

function finish(written) {
  for (const e of errors) console.log(e);
  if (written && errors.length === 0) console.log(written);
  else if (written) console.log(`書いたファイル: ${written}`);
  console.log(errors.length > 0 ? `問題あり: ${errors.length} 件` : '問題なし');
  if (errors.length > 0) abortLines(errors.join('、'));
  process.exit(errors.length > 0 ? 1 : 0);
}
