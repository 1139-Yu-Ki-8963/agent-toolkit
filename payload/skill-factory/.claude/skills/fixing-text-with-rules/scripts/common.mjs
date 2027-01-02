#!/usr/bin/env node
// 目的: ほかのスクリプトが使う、一時フォルダの JSON の読み書き、表の読み取り、指示文の空欄の書き込み、直しの対を当てる処理を持つ
// 引数: なし(ほかのスクリプトが読み込む)
// 読むもの: 呼び出した側が渡すファイルと、このスクリプトの 1 つ上の references/委任の指示文.md
// 書くもの: 呼び出した側が渡す一時フォルダの下のファイル
// 終了コード: 1 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AGAIN = '一時フォルダの中身を確かめてから、もう一度実行する。';

export function stop(code, reason, next) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
}

export function argsOf(names) {
  const args = process.argv.slice(2);
  if (args.length !== names.length || !args[0]) stop(2, `引数が、${names.join('、')} の ${names.length} つでない。`, 'この値を渡して、もう一度実行する。');
  return args;
}

export const shown = (p) => p.split(path.sep).join('/');
// 先頭の ~ はホームのフォルダに読み替え、逆引用符の囲みは除く
export const real = (p) => path.resolve(p.trim().replace(/^`(.*)`$/, '$1').replace(/^~(?=\/|$)/, os.homedir()));
export const linesOf = (text) => text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim().replace(/^[-*] /, '').trim()).filter(Boolean);

export function readText(file, next = AGAIN) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return stop(1, `${shown(file)} を読めない(${e.code})。`, next); }
}

export function readJson(tmp, name) {
  const file = path.join(tmp, name);
  const text = readText(file);
  try { return JSON.parse(text); } catch { return stop(1, `${shown(file)} が JSON の形でない。`, AGAIN); }
}

export const writeJson = (tmp, name, value) => fs.writeFileSync(path.join(tmp, name), `${JSON.stringify(value, null, 2)}\n`);

// 表のセルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切り、縦線の文字に戻す
export const cellsOf = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replaceAll('\\|', '|'));
export const rowOf = (cells) => `| ${cells.map((c) => String(c).replace(/\r?\n/g, ' ').replaceAll('|', '\\|')).join(' | ')} |`;

// 見出しの行が columns と同じ最初の表の行を返す。その表がないか、列の数が違うか、空のセルがあるときは null
export function tableOf(text, columns) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim());
  const at = lines.findIndex((l) => l.startsWith('|') && cellsOf(l).join('|') === columns.join('|'));
  if (at < 0) return null;
  const rows = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.startsWith('|')) break;
    if (!/^\|\s*:?-+/.test(l)) rows.push(cellsOf(l));
  }
  return rows.length === 0 || rows.some((c) => c.length !== columns.length || c.includes('')) ? null : rows;
}

export const FINDING = ['ファイル:行', '根拠', '引用', '違反の内容', '直し方の案'];

// 「ファイル:行」を、ファイルの絶対パスと行に分ける
export function placeOf(text) {
  const m = /^(.*):(\d+)/.exec(text.replaceAll('`', ''));
  return m ? { file: real(m[1]), line: Number(m[2]) } : { file: real(text.replaceAll('`', '')), line: 0 };
}

// 指摘を見分ける鍵(ファイル:行、根拠、引用)
export function keyOf(f) {
  const { file, line } = placeOf(f['ファイル:行']);
  return JSON.stringify([file, line, f.根拠, f.引用]);
}

// 指摘の表を、列の名前を持つ件の一覧にする。「指摘なし」は 0 件。形が違うときは null
export function findingsOf(text) {
  const rows = tableOf(text, FINDING);
  if (rows) return rows.map((c) => Object.fromEntries(FINDING.map((name, i) => [name, c[i]])));
  return text.trim().split('\n').at(-1).trim() === '指摘なし' ? [] : null;
}

// リファレンスの章のコードブロックの空欄の行を、値の行に置き換え、章の返す書式を続けた指示文を返す
export function promptOf(chapter, blanks) {
  const ref = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '委任の指示文.md');
  const again = 'スキルを入れ直してから、もう一度実行する。';
  const lines = readText(ref, again).replace(/\r\n/g, '\n').split('\n');
  const at = lines.indexOf(`## ${chapter}`);
  const open = lines.indexOf('```text', at);
  const close = lines.indexOf('```', open);
  const format = lines.indexOf('### サブエージェントが返す書式', close);
  if (at < 0 || open < 0 || close < 0 || format < 0) stop(1, `${shown(ref)} の章「${chapter}」に、指示文のコードブロックか、返す書式がない。`, again);
  // 返す書式の節は、次の章の見出しまで。コードブロックの中の「## 」は見出しに数えない
  let inside = false;
  let end = lines.length;
  for (let i = format; i < lines.length; i++) {
    if (lines[i].startsWith('```')) inside = !inside;
    else if (!inside && lines[i].startsWith('## ')) { end = i; break; }
  }
  let body = lines.slice(open + 1, close);
  for (const [blank, values] of blanks) {
    if (!body.some((l) => l.trim() === blank)) stop(1, `${shown(ref)} の章「${chapter}」に、空欄 ${blank} がない。`, again);
    body = body.flatMap((l) => (l.trim() === blank ? values.map((v) => `${l.slice(0, l.indexOf(blank))}${v}`) : [l]));
  }
  return `${body.join('\n')}\n\n${lines.slice(format, end).join('\n').trimEnd()}\n`;
}

// 直す前の全文に、対をまとめて当てる。前の文が 1 か所だけにないか、2 つの対の範囲が重なるときは、その対を bad で返す
export function applyPairs(text, pairs) {
  const spots = [];
  for (const p of pairs) {
    const at = text.indexOf(p.前の文);
    if (p.前の文 === '' || at < 0 || text.indexOf(p.前の文, at + 1) >= 0) return { bad: p, why: '前の文が、ファイルの中で 1 か所だけにない' };
    spots.push({ at, end: at + p.前の文.length, p });
  }
  spots.sort((a, b) => a.at - b.at);
  let out = '';
  let from = 0;
  for (const s of spots) {
    if (s.at < from) return { bad: s.p, why: '前の文の範囲が、ほかの対と重なる' };
    out += text.slice(from, s.at) + s.p.後の文;
    from = s.end;
  }
  return { text: out + text.slice(from) };
}

// 対が持つファイルのパスを、重複なく並べる
export const filesOf = (pairs) => [...new Set(pairs.map((p) => p.ファイル))];
// 対象のファイルを書いたあとの中止で、元に戻す案内
export const restoreOf = (pairs) => `${filesOf(pairs).join('、')} を、版の記録(git など)で元に戻してから、もう一度実行する。`;

// ファイルごとの全文を一時フォルダの folder に書き、書くファイルの組の一覧を <folder>の一覧.json と標準出力に出す
export function writeContents(tmp, folder, texts) {
  const dir = path.join(path.resolve(tmp), folder);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const list = texts.map(([file, text], i) => {
    const at = path.join(dir, `${i + 1}${path.extname(file)}`);
    fs.writeFileSync(at, text);
    return { 中身: shown(at), 書く先: file };
  });
  writeJson(tmp, `${folder}の一覧.json`, { 書くファイル: list });
  for (const x of list) console.log(`書くファイル: ${x.中身} → ${x.書く先}`);
  return list;
}

// 直さないと決めた箇所の一覧に、規約集が決めた語と、保留と、保留に移した対を追加した、今の一覧の行を返す
export function skipRowsOf(request, sorted, majority, moved) {
  const of = (no) => majority.find((m) => m.番号 === no);
  return [
    ...request.直さないと決めた箇所の一覧,
    ...sorted.filter((s) => s.種類 !== '直す指摘').map((s) => rowOf([of(s.番号).引用, of(s.番号).根拠, s.理由])),
    ...moved.map((m) => rowOf([m.前の文, m.根拠, m.理由])),
  ];
}
