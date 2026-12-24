#!/usr/bin/env node
// 目的: このスキルのスクリプトが共通に使う部品として、一時フォルダの中間成果物の名前、中止の 2 行の出し方、形のファイルとつながりの一覧で確かめる JSON の読み書き、パスの読み方、Markdown の章の区切り方と表の読み方、直しの案をテスト計画書に写す処理(期待する結果と前提の状況の置き換えと、前提の状況の見出しの決め方と、追加するファイルの行の形)を持つ
// 引数: なし(ほかのスクリプトが import して使う)
// 読むもの: readJson と writeJson と misfits が、一時フォルダの JSON と、このスキルの references/<形の名前>.schema.json と、あるときだけ references/<形の名前>.つながり.json と、つながりの一覧が指すファイルと、load-ajv.mjs が読む Ajv 一式を読む
// 書くもの: writeJson が、一時フォルダの JSON を書く。stop と usage が、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 単独で実行したときは、何もせずに 0 で終わる。stop は、読み込んだスクリプトを、渡された終了コード(渡さないときは 1)で終わらせる。usage は 2 で終わらせる。misfits と readJson と writeJson は、形の確かめを実行できないときに 2 で終わらせる
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as runLinks } from './check-links.mjs';
import { run as runShape } from './check-shape.mjs';

// 一時フォルダの中のファイルの名前。中間成果物の表の置き場と同じ名前にする
export const FILES = {
  record: '読んだ判定の記録.json',
  original: '読んだテスト計画書.md',
  plan: '読んだテスト計画書.json',
  runs: '実行の記録の中止の理由.json',
  kinds: '種別の表.json',
  fix: '直しの案.json',
  list: '書く一覧.json',
  values: '手順の進め方の値.json',
};

// 外れの行と、中止の 2 行を標準エラーに出して終える
export const stop = (reason, todo, { code = 1, lines = [] } = {}) => {
  for (const l of lines) console.error(l);
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${todo}`);
  process.exit(code);
};
export const usage = (form) => stop('スクリプトに渡した引数の数か値が、決めた形と違う。', `${form} の形で、もう一度実行する。`, { code: 2 });

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');

// 一時フォルダの JSON を、同じ名前の形のファイルと、あるときはつながりの一覧で確かめ、外れの行の一覧を返す(合うときは空)。つながりの基準フォルダは、一時フォルダとする
export function misfits(dir, name) {
  const file = path.join(dir, name);
  const form = path.join(REFERENCES, path.basename(name, '.json'));
  const cannot = (r) => stop(`${file} の形の確かめを実行できない(${r.lines.join(' ')})。`, 'step 1-2 から行い直して、前提ツール(ajv、ajv-formats、ajv-keywords)を入れてから、もう一度実行する。', { code: 2 });
  const shape = runShape(`${form}.schema.json`, file);
  if (shape.code === 2) cannot(shape);
  if (shape.lines.length > 0 || !fs.existsSync(`${form}.つながり.json`)) return shape.lines;
  const links = runLinks(`${form}.つながり.json`, file, dir);
  if (links.code === 2) cannot(links);
  return links.lines;
}

const mustFit = (dir, name) => {
  const lines = misfits(dir, name);
  if (lines.length > 0) stop(`${path.join(dir, name)} の中身が、形のファイルかつながりの一覧に合わない(${lines.length} 件。${lines[0]})。`, '標準エラーの行が指す欄の元になった、判定の記録かテスト計画書の値を確かめてから、もう一度実行する。', { lines });
};

// 読む直前に形を確かめる。JSON として読めないときは、形の確かめの前に、理由を分けて止まる
export const readJson = (dir, name) => {
  let value;
  try { value = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (e) {
    stop(`${path.join(dir, name)} を JSON として読めない(${e.code ?? e.message})。`, 'このファイルを書く step が終わっているかを確かめてから、もう一度実行する。');
  }
  mustFit(dir, name);
  return value;
};

// step 2-5 が置いたテスト計画書の写しを読む
export const readOriginal = (dir) => {
  const file = path.join(dir, FILES.original);
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return stop(`${file} を読めない(${e.code ?? e.message})。`, 'step 2-5 の read-test-plan.mjs が終了コード 0 で終わったかを確かめてから、もう一度実行する。'); }
};

// 書いた直後に、読むときと同じ形のファイルで確かめる
export const writeJson = (dir, name, value) => {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2) + '\n');
  mustFit(dir, name);
};

// 一覧を読点で区切る。0 件は「なし」(全スキル共通の決まりの「2. チャットへの表示の書式」の一覧の書き方)
export const joinList = (list) => (list.length === 0 ? 'なし' : list.join('、'));

// 判定の記録とテスト計画書に書かれたパスは、書かれたとおりに使い、`~` だけをホームのフォルダに置き換える。
// `/` でも `~` でも始まらないパスは、スクリプトを実行しているフォルダ(作業フォルダ)からの相対パスとして読む
// ホームを表す記号は、記号と区切りの 2 文字の並びをファイルに書かないよう、1 文字の定数にする
const HOME = '~';
export const resolvePath = (p) => (p === HOME || p.startsWith(HOME + '/') ? path.join(os.homedir(), p.slice(1)) : path.resolve(process.cwd(), p));
// 書かれたパスの形を保ったまま、フォルダの部分を取る(表示に使うので、区切りは / にする)。末尾の / が残ると、フォルダ自身を 1 つ上と取り違えるので、先に除く
export const dirOf = (p) => path.posix.dirname(p.replace(/\/+$/, ''));

// 行を、コードブロックの中か外かで印を付ける。
// コードブロックは、3 つ以上の逆引用符で始まる行で開き、開いた行の逆引用符の数以上の逆引用符だけの行で閉じる。閉じる行がないときは、ファイルの終わりまでをブロックの中とする
export function markCode(lines) {
  let fence = 0;
  return lines.map((text) => {
    if (fence === 0) {
      // 閉じる行を見分けるには開いた行の逆引用符の数が要るので、行の頭の逆引用符の並びを取り出す
      const m = text.match(/^(`{3,})/);
      if (m) { fence = m[1].length; return { text, inCode: true }; }
      return { text, inCode: false };
    }
    const t = text.trim();
    // 逆引用符のほかに文字がある行を、閉じる行と取り違えないように、行の全体で比べる
    if (/^`+$/.test(t) && t.length >= fence) fence = 0;
    return { text, inCode: true };
  });
}

// コードブロックの外の、prefix(「## 」か「### 」)で始まる行で区切る。章は { title, start, end }
export function splitChapters(lines, prefix = '## ', from = 0, to = lines.length) {
  const marked = markCode(lines);
  const heads = [];
  for (let i = from; i < to; i++) if (!marked[i].inCode && lines[i].startsWith(prefix)) heads.push(i);
  return {
    marked,
    chapters: heads.map((start, k) => ({ title: lines[start].slice(prefix.length).trim(), start, end: k + 1 < heads.length ? heads[k + 1] : to })),
  };
}

// 表の行のセルを、前に \ のない | だけで区切る。セルの文字は、\| を含めて表のとおりに写す(書き戻すときに一字一句同じにするため)
export const cells = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());

// 章の中の最初の表を、見出しの行の列の名前で読む。行ごとに、元の行の添字を欄 _line に持つ
export function readTable(marked, chapter) {
  let header = null;
  const rows = [];
  for (let i = chapter.start + 1; i < chapter.end; i++) {
    const l = marked[i];
    if (l.inCode || !l.text.trim().startsWith('|')) { if (header) break; continue; }
    const c = cells(l.text.trim());
    if (!header) { header = c; continue; }
    // 見出しと本文を分ける行(ハイフンと、寄せ方のコロンだけの行)を、値の行として数えないために除く
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    rows.push({ ...Object.fromEntries(header.map((h, k) => [h, c[k] ?? ''])), _line: i });
  }
  return { header: header ?? [], rows };
}

// ユーザーに見せる一覧の塊(step 3-4 の質問の前と、修正の結果で同じ形)。0 件のときは「ユーザーに見せる一覧: なし」の 1 行
export const listBlocks = (list) => (list.length === 0
  ? ['ユーザーに見せる一覧: なし']
  : list.flatMap((x) => [`**ユーザーに見せる一覧: ケース ${x['ケースの番号']}**`, `- 直せない項目: ${x['直せない項目']}`, `- 理由: ${x['理由']}`, '']));

// 表のセルに置く文。セルの区切りに読まれないよう、| を \| にし、改行を空白にする
export const toCell = (s) => String(s).replace(/\r?\n/g, ' ').replace(/(?<!\\)\|/g, '\\|');

// 中身を囲むコードブロックの逆引用符は、中身の中のどの逆引用符の並びより長く、3 つ以上とする(テスト計画書の雛形の「- 中身:」の形)
const fenceFor = (text) => '`'.repeat(Math.max(3, ...[...String(text).matchAll(/`+/g)].map((m) => m[0].length + 1)));
// 末尾の改行を残すと、コードブロックの最後に空の行が増えるので、1 つだけ除く
const block = (text) => { const f = fenceFor(text); return [f, ...String(text).replace(/\n$/, '').split('\n'), f]; };

// 追加するファイル 1 件の行。新しく作るファイルは「- パス:」「- 中身:」とコードブロック、既にあるファイルは「- パス:」「- 元のファイル:」と、変える箇所ごとの「- 変える前の文:」「- 変えた後の文:」の組
export function fileLines(f) {
  if (f['既にある'] === 'はい') {
    const out = [`- パス: ${f['パス']}`, `- 元のファイル: ${f['元のファイル']}`];
    for (const c of f['変える箇所'] ?? []) out.push('- 変える前の文:', '', ...block(c['変える前の文']), '- 変えた後の文:', '', ...block(c['変えた後の文']));
    return out;
  }
  return [`- パス: ${f['パス']}`, '- 中身:', '', ...block(f['中身'])];
}

// 直しの案を、読んだテスト計画書の全文に写す。
// 戻り値: { text: 新しい全文, cases: ケースごとの { 番号, 期待する結果: {前, 後} か null, 前提の状況: {前, 後} か null, 追加するファイル: [{パス, 行}] }, fixed: 直したケースの番号, error: 写せない理由か null }
export function applyFixes(planText, fix) {
  const lines = planText.split('\n');
  const { marked, chapters } = splitChapters(lines);
  const chapter = (t) => chapters.find((c) => c.title === t);
  const caseCh = chapter('テストケースの一覧');
  const setupCh = chapter('前提の状況として置くファイルとコマンド');
  if (!caseCh || !setupCh) return { error: 'テスト計画書に、章「テストケースの一覧」か「前提の状況として置くファイルとコマンド」がない' };
  const { header, rows } = readTable(marked, caseCh);
  const iExp = header.indexOf('期待する結果');
  const iSet = header.indexOf('前提の状況');
  const heads = splitChapters(lines, '### ', setupCh.start + 1, setupCh.end).chapters;
  const useCount = (name) => rows.filter((r) => r['前提の状況'] === name).length;

  const rowEdits = new Map(); // 行の添字 → 新しいセルの配列
  const addUnder = new Map(); // 見出しの名前 → 追加する行
  const newHeads = []; // { name, lines }
  const cases = [];
  for (const c of fix['ケース'] ?? []) {
    const no = String(c['ケースの番号']);
    const row = rows.find((r) => r['番号'] === no);
    if (!row) return { error: `ケース ${no} が、テスト計画書のテストケースの一覧の表にない` };
    const cs = cells(lines[row._line].trim());
    const out = { 番号: no, 期待する結果: null, 前提の状況: null, 追加するファイル: [] };
    const e = c['期待する結果'] ?? {};
    // 新しい期待する結果が行の今の期待する結果と一字一句同じときは、直す箇所にしない
    if (e['直すか'] === '直す' && toCell(e['後の文']) !== cs[iExp]) { out.期待する結果 = { 前: cs[iExp], 後: toCell(e['後の文']) }; cs[iExp] = toCell(e['後の文']); }
    const files = c['追加するファイル'] ?? [];
    if (files.length > 0) {
      const add = files.map((f) => ({ パス: f['パス'], 行: fileLines(f) }));
      const addLines = add.flatMap((a, k) => (k === 0 ? a.行 : ['', ...a.行]));
      out.追加するファイル = add;
      const cur = cs[iSet];
      if (cur === 'なし') {
        // 前提の状況が「なし」のケースは、見出し「ケース <番号> の前提の状況」を作る
        const name = `ケース ${no} の前提の状況`;
        newHeads.push({ name, lines: addLines });
        out.前提の状況 = { 前: cur, 後: name };
        cs[iSet] = name;
      } else {
        const h = heads.find((x) => x.title === cur);
        if (!h) return { error: `ケース ${no} の前提の状況「${cur}」の見出しが、章「前提の状況として置くファイルとコマンド」にない` };
        if (useCount(cur) <= 1) {
          // 見出しを使うケースがこのケースだけのときは、見出しの下の最後に追加する
          addUnder.set(cur, [...(addUnder.get(cur) ?? []), ...addLines]);
        } else {
          // 2 件以上のケースが使う見出しは、元の見出しの下の行のすべてと追加する行を持つ新しい見出しを作る
          // フォルダのパスの末尾の / が残ると、見出しに出す名前が空になるので除く
          const name = `${cur}に ${files.map((f) => path.posix.basename(f['パス'].replace(/\/+$/, ''))).join('、')} を追加したもの`;
          const body = lines.slice(h.start + 1, h.end);
          while (body.length && body[0].trim() === '') body.shift();
          while (body.length && body[body.length - 1].trim() === '') body.pop();
          newHeads.push({ name, lines: [...body, '', ...addLines] });
          out.前提の状況 = { 前: cur, 後: name };
          cs[iSet] = name;
        }
      }
    }
    if (out.期待する結果 || out.前提の状況) rowEdits.set(row._line, cs);
    cases.push(out);
  }

  // 行の添字がずれないよう、後ろの章から順に変える。表の行は、その場で置き換える
  const result = [...lines];
  for (const [i, cs] of rowEdits) result[i] = `| ${cs.join(' | ')} |`;
  let tail = [];
  for (const n of newHeads) tail.push('', `### ${n.name}`, '', ...n.lines);
  // 章の終わりの空の行を除いた位置に追加する
  let end = setupCh.end;
  while (end > setupCh.start + 1 && result[end - 1].trim() === '') end--;
  const pieces = [];
  for (const h of [...heads].reverse()) {
    const more = addUnder.get(h.title);
    if (!more) continue;
    let at = h.end;
    while (at > h.start + 1 && result[at - 1].trim() === '') at--;
    pieces.push({ at, add: ['', ...more], prio: 1 });
  }
  if (tail.length > 0) {
    // 章の本文が「なし」だけのときは、「なし」の行を消してから追加する
    const body = result.slice(setupCh.start + 1, end).filter((l) => l.trim() !== '');
    if (body.length === 1 && body[0].trim() === 'なし') {
      const k = result.findIndex((l, i) => i > setupCh.start && i < end && l.trim() === 'なし');
      pieces.push({ at: k, add: [], remove: 1, prio: 2 });
      tail = tail.slice(1);
    }
    pieces.push({ at: end, add: tail, prio: 0 });
  }
  // 行の番号がずれないように、後ろの位置から順に変える。同じ位置に追加するときは、あとで追加した行が前に来るので、新しい見出し、見出しの下に追加する行、「なし」の行の削除の順に行う
  pieces.sort((a, b) => b.at - a.at || a.prio - b.prio);
  for (const p of pieces) result.splice(p.at, p.remove ?? 0, ...p.add);
  // 番号は文字列なので、10 が 2 より前に来ないように、数として並べる
  const fixed = cases.filter((c) => c.期待する結果 || c.前提の状況 || c.追加するファイル.length > 0).map((c) => c.番号).sort((a, b) => Number(a) - Number(b));
  return { text: result.join('\n'), cases, fixed, error: null };
}
