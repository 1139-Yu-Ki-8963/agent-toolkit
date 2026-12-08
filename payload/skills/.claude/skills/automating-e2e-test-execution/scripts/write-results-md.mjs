#!/usr/bin/env node
// テストケースの md の結果の 5 列を、流した結果、仕分け、テストケースの修正の提案、期待結果の外した項目の文で埋めた写しを書いて確かめる(step 6-1)。
// 使い方: <e2e のフォルダ> をカレントのフォルダにして node write-results-md.mjs <工程>
// 終了コード: 0 は書けて確かめに合う、1 は確かめに合わない、2 は呼び出しの誤りか読むファイルがない。
import fs from 'node:fs';

const RESULT = '結果(合格、不合格、保留)';
const OLD_RESULT = '結果(合格、不合格、未実施)';
const REST = ['実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const ALL1 = 'results/all-1/report.json';
const ALL2 = 'results/all-2/report.json';
const PROPOSAL = 'テストケースの修正の提案';
const OMITTED = /外した項目: [^(]+\(設計書の矛盾。指摘-\d+\)/;
const VALUE = /^(合格|不合格\(アプリの不具合の候補\)|保留\((テストケースの修正の提案がある|設計書への質問がある|テストケースの修正の提案がある、設計書への質問がある)\))$/u;
const [stage, ...extra] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('write-results-md.mjs <工程>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const readJson = (p) => { try { return JSON.parse(read(p)); } catch { return stop(`JSON として読めない: ${p}`); } };
// 行を、エスケープしていない | で区切る。先頭と末尾の区切りの外も 1 つずつの区切りとして残し、つなぎ直すと元の行に戻る。
const segs = (line) => line.split(/(?<!\\)\|/);
const cells = (line) => segs(line.trim()).slice(1, -1).map((c) => c.trim());

// ファイルの表を、直前の見出しの文と、見出しの行と、データの行の始めと終わりの番号とともに返す。コードの囲みの中は読まない。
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
      out.push({ title, head: i, start: i + 2, end: j - 1, cols: cells(lines[i]), rows: lines.slice(i + 2, j).map(cells) });
      i = j - 1;
    }
  }
  return out;
}

const mdPath = `テストケース/テストケース-${stage}.md`;
const matchPath = `突き合わせ-${stage}.md`;
const sortPath = `仕分け-${stage}.md`;
const src = read(mdPath).split('\n');
const t = tables(src)[0];
const p = tables(read(matchPath).split('\n')).find((x) => x.title === PROPOSAL);
const s = tables(read(sortPath).split('\n'))[0];
const reps = { [ALL1]: readJson(ALL1).run ?? {}, [ALL2]: readJson(ALL2).run ?? {} };
const pkg = readJson('package.json');
if (!t) stop(`${mdPath} に、テストケースの表がない`);
if (!p) stop(`${matchPath} に、見出し「${PROPOSAL}」の下の表がない`);
if (!s) stop(`${sortPath} に、表がない`);

const errors = [];
const head = cells(src[t.head]);
const resultCol = head.includes(RESULT) ? RESULT : OLD_RESULT;
const FIVE = [resultCol, ...REST];
const idx = Object.fromEntries(['ID', '期待結果', ...FIVE].map((n) => [n, head.indexOf(n)]));
for (const [n, c] of Object.entries(idx)) if (c < 0) errors.push(`${mdPath}: 列「${n === OLD_RESULT ? RESULT : n}」がない`);
const pIdx = Object.fromEntries(['ID', '元の文', '直す案', '承認'].map((n) => [n, p.cols.indexOf(n)]));
for (const [n, c] of Object.entries(pIdx)) if (c < 0) errors.push(`${matchPath}: 表「${PROPOSAL}」に、列「${n}」がない`);
const sIdx = Object.fromEntries(['ID', '分類', '原因', '根拠'].map((n) => [n, s.cols.indexOf(n)]));
for (const [n, c] of Object.entries(sIdx)) if (c < 0) errors.push(`${sortPath}: 列「${n}」がない`);
const date = String(reps[ALL2].startedAt ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
if (!date) errors.push(`${ALL2}: run.startedAt が YYYY-MM-DD で始まらない`);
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
  for (let k = last - 1; k >= 0 && s.rows[k][sIdx.ID] === id && role(s.rows[k]) && !group.some((g) => role(g) === role(s.rows[k])); k--) group.unshift(s.rows[k]);
  return group;
}
const why = p.cols.indexOf('根拠');
const proposals = p.rows.map((r) => ({ id: r[pIdx.ID], from: r[pIdx['元の文']], to: r[pIdx['直す案']], ok: r[pIdx['承認']], why: why < 0 ? '' : r[why] ?? '' }));
// 承認が「する」の提案は、写しの行が直す案を持ち、元の文を持たない(元の文が直す案の一部のときは、直す案を持つ)ときに、反映した提案とする。
const applied = (line, x) => line.includes(x.to) && (!line.includes(x.from) || x.to.includes(x.from));
// 流さない行は、根拠が NOT_RUN のどれかで始まり、写しに反映していない(承認が「する」でないか、直す案が <決める値: …> を持つか、反映していない)提案の行を持つ行とする。
// NOT_RUN は、手順をこの e2e の道具でそのまま行えない行と、前提条件の「画面:」の URL をテストケースが決めていない行(仮-番号か括弧のない画面)の根拠の頭の語。
// この行は、step 3-4 でテストのファイルを書かず、流さないので、流した結果を読まずに保留にする。戻り値は、当たった頭の語か undefined。
const NOT_RUN = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
const notRunOf = (id, line) => NOT_RUN.find((w) => proposals.some((x) => x.id === id && x.why.startsWith(w) && !(x.ok === 'する' && !x.to.includes('<決める値:') && applied(line, x))));
// 判定者を足しても、はいといいえが同数のまま残った行(仕分けの列「判定(はいの数/人数)」で、はいの数の 2 倍が人数か、数えた答えが 2 つより少ない)の証跡に添える語。
const SPLIT = '判定が割れたまま';
const voteCol = s.cols.indexOf('判定(はいの数/人数)');
const notRunIds = new Set();

// テストの結果を、all-1、all-2、1 ファイルずつの流しの順に見て、最初に落ちた流しの report.json のパスと、落ちた役割の一覧を返す。すべて合格なら null を返す。
// 「A か B」の行は、1 つのファイルが役割ごとのテスト(題名の末尾が「(<役割>)」)を持ち、すべてが合格のときだけ合格とする。
function failedIn(id) {
  const file = `tests/${stage}-${id}.e2e.ts`;
  const single = `results/single/${stage}-${id}/report.json`;
  const all = { ...reps, [single]: fs.existsSync(single) ? readJson(single).run ?? {} : null };
  if (!all[single]) { errors.push(`${id}: ${single} がない`); return null; }
  for (const [path, run] of Object.entries(all)) {
    const mine = (run.results ?? []).filter((x) => x.selected && x.kind === 'test' && x.file === file);
    if (mine.length === 0) { errors.push(`${id}: ${path} の中の ${file} のテストが 0 件(1 件以上のはず)`); return null; }
    const bad = mine.filter((x) => x.status !== 'passed');
    if (bad.length > 0) return { path, roles: mine.length > 1 ? bad.map((x) => (x.titlePath ?? []).at(-1)?.match(/[((]([^()()]+)[))]$/)?.[1] ?? (x.titlePath ?? []).at(-1) ?? '') : [] };
  }
  return null;
}

// 1 行の、結果、実際の結果、証跡と不具合の番号の 3 つを決める。
function fill(id, line, expected) {
  // 同じ回の仕分けの行に保留が 1 つでもあれば保留、ほかは、すべての行がアプリの不具合のときだけ不合格にする。
  const group = sameRound(id);
  const classes = group.map((r) => r[sIdx['分類']] ?? '');
  const app = classes.length > 0 && classes.every((c) => c === 'アプリの不具合');
  const mine = proposals.filter((x) => x.id === id);
  // 直す案が <決める値: …> を持つ提案は、承認が「する」でも写しに入れず、保留にする。
  const open = mine.filter((x) => x.to.includes('<決める値:'));
  const ask = classes.includes('保留(テストケースの修正の提案)') || open.length > 0 || mine.some((x) => x.ok !== 'する' || !applied(line, x));
  const doubt = classes.includes('保留(設計書への質問)') || OMITTED.test(expected);
  const skipBy = notRunOf(id, line);
  if (skipBy) {
    notRunIds.add(id);
    return [`保留(${['テストケースの修正の提案がある', doubt && '設計書への質問がある'].filter(Boolean).join('、')})`, `流していない(${skipBy})`, `テストケースの修正の提案(${matchPath} の表「${PROPOSAL}」)。\`${matchPath}\``];
  }
  const before = errors.length;
  const hit = failedIn(id);
  if (errors.length > before) return null;
  const failed = hit?.path ?? null;
  const notes = [];
  if (open.length > 0) notes.push(`直す案の値が決まっていない(${matchPath} の表「${PROPOSAL}」の ${id} の、直す案が <決める値: …> を持つ提案 ${open.length} 件)`);
  if (ask) notes.push(`テストケースの修正の提案(${matchPath} の表「${PROPOSAL}」)`);
  const split = voteCol < 0 ? [] : group.map((r) => String(r[voteCol] ?? '').match(/^(\d+)\/(\d+)$/)).filter((m) => m && (2 * m[1] === +m[2] || +m[2] < 2));
  if (split.length > 0) notes.push(`${SPLIT}(はいの数/人数 ${split.map((m) => m[0]).join('、')}。判定者ごとの答えは ${sortPath} の列「根拠」)`);
  if (doubt) notes.push(`設計書への質問(${[...expected.matchAll(/指摘-\d+/g)].map((m) => m[0]).join('、') || sortPath})`);
  if (failed && classes.includes('アプリの不具合')) notes.push(`アプリの不具合の候補(${sortPath})`);
  const proof = `\`${failed ?? ALL2}\``;
  const actual = failed ? `${hit.roles.length > 0 ? `落ちた役割: ${hit.roles.join('、')}。` : ''}${group.length > 0 ? group.map((r) => `${r[sIdx['原因']] || 'なし'}${r[sIdx['根拠']] && r[sIdx['根拠']] !== 'なし' ? `(${r[sIdx['根拠']]})` : ''}`).join('。') : 'なし'}` : '期待結果のとおり';
  if (ask || doubt) return [`保留(${[ask && 'テストケースの修正の提案がある', doubt && '設計書への質問がある'].filter(Boolean).join('、')})`, actual, `${notes.join('。')}。${proof}`];
  if (failed && app) return ['不合格(アプリの不具合の候補)', actual, `${notes.join('。')}。${proof}`];
  if (failed) return errors.push(`${id}: ${failed} で落ちたが、同じ回の仕分けの行の分類が「${classes.join('、') || 'なし'}」で、アプリの不具合か保留に分かれていない`) && null;
  return ['合格', actual, proof];
}

const out = src.slice();
if (resultCol === OLD_RESULT) { const h = segs(src[t.head]); h[idx[OLD_RESULT] + 1] = h[idx[OLD_RESULT] + 1].replace(OLD_RESULT, RESULT); out[t.head] = h.join('|'); }
for (let i = t.start; i <= t.end; i++) {
  const sg = segs(src[i]);
  if (sg.length !== head.length + 2) { errors.push(`${i + 1} 行目: 列の数が ${sg.length - 2}(見出しは ${head.length})`); continue; }
  const c = cells(src[i]);
  const v = fill(c[idx.ID], src[i], c[idx['期待結果']]);
  if (!v) continue;
  const values = { [resultCol]: v[0], '実際の結果': v[1], '実施日': date, '実施者': `AI(e2e ${version})`, '証跡と不具合の番号': v[2] };
  for (const n of FIVE) sg[idx[n] + 1] = ` ${values[n]} `;
  out[i] = sg.join('|');
}
if (errors.length > 0) finish(null);

// 番号を 2 から 1 ずつ足し、まだない最初の名前に書く。テストケースの md そのものは書き換えない。
let n = 2;
while (fs.existsSync(`テストケース/テストケース-${stage}-${n}.md`)) n++;
const outPath = `テストケース/テストケース-${stage}-${n}.md`;
try { fs.writeFileSync(outPath, out.join('\n'), { flag: 'wx' }); } catch (e) { stop(`書けない: ${outPath}: ${e.message}`); }

// 書いたファイルを読み直し、行の ID、結果の 5 列の値の形、元との違い(古い列の名前を新しい名前にした見出しの行を除く)を確かめる。
const got = fs.readFileSync(outPath, 'utf8').split('\n');
const checks = { [resultCol]: VALUE, '実際の結果': /./u, '実施日': /^\d{4}-\d{2}-\d{2}$/u, '実施者': /^AI\(e2e /u, '証跡と不具合の番号': /results\/\S+\/report\.json/u };
if (got.length !== src.length) errors.push(`行の数が元と違う: ${got.length} 行(元は ${src.length} 行)`);
for (let i = 0; i < Math.min(got.length, src.length); i++) {
  if (i === t.head) { if (got[i] !== src[i].replace(OLD_RESULT, RESULT)) errors.push(`${i + 1} 行目: 見出しの行が、列「結果」の名前のほかで元と違う`); continue; }
  if (i < t.start || i > t.end) { if (got[i] !== src[i]) errors.push(`${i + 1} 行目: テストケースの表の行のほかが、元と違う`); continue; }
  const [a, b] = [segs(src[i]), segs(got[i])];
  const id = cells(src[i])[idx.ID];
  if (cells(got[i])[idx.ID] !== id) errors.push(`${i + 1} 行目: ID が元の ${id} と違う`);
  const five = new Set(FIVE.map((x) => idx[x] + 1));
  if (a.length !== b.length || a.some((x, k) => !five.has(k) && x !== b[k])) errors.push(`${id}: 結果の 5 列のほかの列が、元と違う`);
  // 流さない行の証跡は、流した結果でなく、突き合わせの提案の表を指す。
  const ck = notRunIds.has(id) ? { ...checks, '証跡と不具合の番号': new RegExp(`\`${matchPath}\``, 'u') } : checks;
  for (const x of FIVE) if (!ck[x].test(cells(got[i])[idx[x]] ?? '')) errors.push(`${id}: 列「${x === OLD_RESULT ? RESULT : x}」が /${ck[x].source}/ に合わない`);
}
finish(outPath);

function finish(written) {
  for (const e of errors) console.log(e);
  if (written && errors.length === 0) console.log(written);
  else if (written) console.log(`書いたファイル: ${written}`);
  console.log(errors.length > 0 ? `問題あり: ${errors.length} 件` : '問題なし');
  process.exit(errors.length > 0 ? 1 : 0);
}
