#!/usr/bin/env node
// テストケースの md の結果の 5 列を、突き合わせの扱いで埋めた写しを書いて確かめる(step 6-1)。
// 使い方: <e2e のフォルダ> をカレントのフォルダにして node write-results-md.mjs <工程>
// 終了コード: 0 は書けて確かめに合う、1 は確かめに合わない、2 は呼び出しの誤りか読むファイルがない。
import fs from 'node:fs';
import path from 'node:path';

const RESULT = '結果(合格、不合格、未実施)';
const FIVE = [RESULT, '実際の結果', '実施日', '実施者', '証跡と不具合の番号'];
const EVIDENCE = 'results/all-2/report.json';
const [stage, ...extra] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!stage || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) stop('write-results-md.mjs <工程>');
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return stop(`読めない: ${p}`); } };
const readJson = (p) => { try { return JSON.parse(read(p)); } catch { return stop(`JSON として読めない: ${p}`); } };
// 行を、エスケープしていない | で区切る。先頭と末尾の区切りの外も 1 つずつの区切りとして残し、つなぎ直すと元の行に戻る。
const segs = (line) => line.split(/(?<!\\)\|/);
const cells = (line) => segs(line.trim()).slice(1, -1).map((c) => c.trim());

// ファイルの最初の表の、見出しの行と、データの行の始めと終わりの番号を返す。コードの囲みの中は読まない。
function firstTable(lines) {
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    if (lines[i].trim().startsWith('|') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) j++;
      return { head: i, start: i + 2, end: j - 1 };
    }
  }
  return null;
}

const mdPath = `テストケース/テストケース-${stage}.md`;
const src = read(mdPath).split('\n');
const match = read(`突き合わせ-${stage}.md`).split('\n');
const run = readJson(EVIDENCE).run;
const pkg = readJson('package.json');
const t = firstTable(src);
const m = firstTable(match);
if (!t) stop(`${mdPath} に、テストケースの表がない`);
if (!m) stop(`突き合わせ-${stage}.md に、表がない`);

const errors = [];
const head = cells(src[t.head]);
const idx = Object.fromEntries(['ID', ...FIVE].map((n) => [n, head.indexOf(n)]));
for (const [n, c] of Object.entries(idx)) if (c < 0) errors.push(`${mdPath}: 列「${n}」がない`);
const mHead = cells(match[m.head]);
const mIdx = Object.fromEntries(['ID', '扱い', 'アプリの実際', '不具合の候補'].map((n) => [n, mHead.indexOf(n)]));
for (const [n, c] of Object.entries(mIdx)) if (c < 0) errors.push(`突き合わせ-${stage}.md: 列「${n}」がない`);
const date = String(run?.startedAt ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
if (!date) errors.push(`${EVIDENCE}: run.startedAt が YYYY-MM-DD で始まらない`);
const version = pkg.devDependencies?.e2e ?? pkg.dependencies?.e2e;
if (!version) errors.push('package.json: e2e の版がない');
if (errors.length > 0) finish(null);

// 突き合わせの扱いから、結果、実際の結果、証跡と不具合の番号の 3 つを決める。
const rowsOfMatch = match.slice(m.start, m.end + 1).map(cells);
function fill(id) {
  const r = rowsOfMatch.filter((x) => x[mIdx.ID] === id);
  if (r.length !== 1) return errors.push(`${id}: 突き合わせの行が ${r.length} 行ある(1 行のはず)`) && null;
  const [how, actual, bug] = [r[0][mIdx['扱い']], r[0][mIdx['アプリの実際']], r[0][mIdx['不具合の候補']]];
  const mark = bug === 'はい' ? '(不具合の候補)' : '';
  if (how === '期待結果のまま書く') return ['合格', '期待結果のとおり', `\`${EVIDENCE}\``];
  if (how === 'アプリの実際に合わせて書く') return ['不合格', actual, `食い違い${mark}。${EVIDENCE}`];
  if (how === '部品が無いことを確かめる') return ['不合格', actual, `できない${mark}。${EVIDENCE}`];
  return errors.push(`${id}: 突き合わせの扱い「${how}」が、3 つの扱いのどれでもない`) && null;
}
const out = src.slice();
for (let i = t.start; i <= t.end; i++) {
  const s = segs(src[i]);
  if (s.length !== head.length + 2) { errors.push(`${i + 1} 行目: 列の数が ${s.length - 2}(見出しは ${head.length})`); continue; }
  const v = fill(cells(src[i])[idx.ID]);
  if (!v) continue;
  const values = { [RESULT]: v[0], '実際の結果': v[1], '実施日': date, '実施者': `AI(e2e ${version})`, '証跡と不具合の番号': v[2] };
  for (const n of FIVE) s[idx[n] + 1] = ` ${values[n]} `;
  out[i] = s.join('|');
}
if (errors.length > 0) finish(null);

// 番号を 2 から 1 ずつ足し、まだない最初の名前に書く。テストケースの md そのものは書き換えない。
let n = 2;
while (fs.existsSync(`テストケース/テストケース-${stage}-${n}.md`)) n++;
const outPath = `テストケース/テストケース-${stage}-${n}.md`;
try { fs.writeFileSync(outPath, out.join('\n'), { flag: 'wx' }); } catch (e) { stop(`書けない: ${outPath}: ${e.message}`); }

// 書いたファイルを読み直し、行の ID、結果の 5 列の値の形、元との違いを確かめる。
const got = fs.readFileSync(outPath, 'utf8').split('\n');
const checks = { [RESULT]: /^(合格|不合格)$/u, '実際の結果': /./u, '実施日': /^\d{4}-\d{2}-\d{2}$/u, '実施者': /^AI\(e2e /u, '証跡と不具合の番号': /results\/all-2\/report\.json/u };
if (got.length !== src.length) errors.push(`行の数が元と違う: ${got.length} 行(元は ${src.length} 行)`);
for (let i = 0; i < Math.min(got.length, src.length); i++) {
  if (i < t.start || i > t.end) { if (got[i] !== src[i]) errors.push(`${i + 1} 行目: テストケースの表の行のほかが、元と違う`); continue; }
  const [a, b] = [segs(src[i]), segs(got[i])];
  const id = cells(src[i])[idx.ID];
  if (cells(got[i])[idx.ID] !== id) errors.push(`${i + 1} 行目: ID が元の ${id} と違う`);
  const five = new Set(FIVE.map((x) => idx[x] + 1));
  if (a.length !== b.length || a.some((x, k) => !five.has(k) && x !== b[k])) errors.push(`${id}: 結果の 5 列のほかの列が、元と違う`);
  for (const x of FIVE) if (!checks[x].test(cells(got[i])[idx[x]] ?? '')) errors.push(`${id}: 列「${x}」が /${checks[x].source}/ に合わない`);
}
finish(outPath);

function finish(written) {
  for (const e of errors) console.log(e);
  if (written && errors.length === 0) console.log(written);
  else if (written) console.log(`書いたファイル: ${written}`);
  console.log(errors.length > 0 ? `問題あり: ${errors.length} 件` : '問題なし');
  process.exit(errors.length > 0 ? 1 : 0);
}
