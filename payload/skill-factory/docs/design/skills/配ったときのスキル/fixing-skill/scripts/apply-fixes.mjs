#!/usr/bin/env node
// 目的: ユーザーが承認した直しの記録の対ごとに、対象のスキルのフォルダの下のファイルの前の文を後の文に置き換えた全文を作り、中身が変わるファイルの全文を一時フォルダの 書く中身/ に書いて、書く中身のファイルと書く先のファイルの組の一覧を出す(対象のスキルのファイルは書かない。書くのは、step 4-6 で実行者がファイルを書くツールで行う)。「動きを変えない直しだけ直す」の承認のときは、変わる動きか step の変更が「なし」でない指摘を断った指摘の一覧に入れ、その指摘の対を除く。承認がないときは、書く中身を作らずに、上書きするファイルのパスを出す
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>" [--承認 すべて|動きを変えない直しだけ]
// 読むもの: <一時フォルダのパス>/仕分けの結果.json と 直しの記録.json、直しの記録にある対象のスキルのフォルダの下のファイル
// 書くもの: <一時フォルダのパス>/書く中身/<対象のスキルのフォルダからの相対パス>(中身が変わるファイルだけ。前の 書く中身/ は消してから書く)、<一時フォルダのパス>/承認した直しの記録.json と 断った指摘の一覧.json。標準出力に、書くファイルごとの「書くファイル: <書く中身のファイルの絶対パス> → <書く先の絶対パス>」の行と、件数の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書く中身を作った(書くファイルが 0 件のときも 0)。4 は --承認 がなく、上書きするファイルのパスを標準出力に出した。1 は中止(前の文が 1 か所だけにない、ファイルを読めない、書く中身を一時フォルダに書けない、ファイルのパスが対象のスキルのフォルダの外を指す)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath } from './read-markdown.mjs';

export const shown = (target, f) => `${String(target).replace(/\/+$/, '')}/${f}`;

// パスの区切りを / にそろえる(SKILL.md とコマンドに書くパスの区切り)
const slash = (p) => p.split(path.sep).join('/');

// ファイルごとの全文を <一時フォルダのパス>/<folder>/<相対パス> に書き、書く中身のファイルと書く先の組の一覧を返す。前の <folder> は消してから書く。
// 対象のスキルのファイルは書かない。書くのは実行者のファイルを書くツールで、hook(skill-guard と、Edit か Write で変えたファイルを見る hook)がその呼び出しを見る
export function writeContents(tmp, folder, target, texts) {
  const base = path.resolve(tmp, folder);
  const root = resolvePath(target);
  fs.rmSync(base, { recursive: true, force: true });
  const list = [];
  for (const [f, text] of texts) {
    const out = path.resolve(base, f);
    const dest = path.resolve(root, f);
    // 相対パスが .. で外に出るときは、一時フォルダの中身のフォルダとスキルのフォルダの外を指させない
    if (!out.startsWith(base + path.sep) || !dest.startsWith(root + path.sep)) return { bad: f };
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, text);
    } catch {
      return { failed: out };
    }
    list.push({ 書く中身: slash(out), 書く先: slash(dest) });
  }
  return { list };
}

export const listLine = (x) => `書くファイル: ${x.書く中身} → ${x.書く先}`;

// 対を順に当て、ファイルごとの新しい中身を作る。前の文がその時の中身の中で 1 か所だけにないときは、その対を返す
export function applyPairs(contents, pairs) {
  const next = new Map(contents);
  for (const p of pairs) {
    const text = next.get(p.ファイル);
    const at = text.indexOf(p.前の文);
    if (p.前の文 === '' || at === -1 || text.indexOf(p.前の文, at + 1) !== -1) return { bad: p };
    next.set(p.ファイル, text.slice(0, at) + p.後の文 + text.slice(at + p.前の文.length));
  }
  return { next };
}

function main(argv) {
  const pos = [];
  let approval = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--承認') approval = argv[++i] ?? '';
    else pos.push(argv[i]);
  }
  const [tmp, target] = pos;
  if (!tmp || !target || (approval !== null && !['すべて', '動きを変えない直しだけ'].includes(approval))) {
    process.stderr.write('呼び出しの誤り: node scripts/apply-fixes.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" [--承認 すべて|動きを変えない直しだけ] の形で実行してください。\n');
    return 2;
  }
  const read = (name) => { const p = path.join(tmp, name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(1, `${p} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); } };
  const sorted = read('仕分けの結果.json').指摘 ?? [];
  const pairs = read('直しの記録.json').直し ?? [];
  const files = [...new Set(pairs.map((p) => p.ファイル))];
  if (approval === null) {
    for (const f of files) process.stdout.write(`上書きするファイル: ${shown(target, f)}\n`);
    return 4;
  }
  const motionOf = (no) => (sorted.find((s) => String(s.番号) === String(no)) ?? {}).変わる動き ?? 'なし';
  const refused = approval === 'すべて' ? [] : [...new Set(pairs.filter((p) => motionOf(p.指摘の番号) !== 'なし' || (p['step の変更'] ?? 'なし') !== 'なし').map((p) => String(p.指摘の番号)))];
  const kept = pairs.filter((p) => !refused.includes(String(p.指摘の番号)));
  const root = resolvePath(target);
  const contents = new Map();
  const unread = [];
  for (const f of [...new Set(kept.map((p) => p.ファイル))]) {
    try { contents.set(f, fs.readFileSync(path.join(root, f), 'utf8')); } catch { unread.push(shown(target, f)); }
  }
  if (unread.length > 0) stop(1, `${unread.join('、')} を読めない。`, 'フォルダの権限を確かめてから、もう一度実行する。');
  const { next, bad } = applyPairs(contents, kept);
  if (bad) stop(1, `${shown(target, bad.ファイル)} の中に、指摘 ${bad.指摘の番号} の前の文が 1 か所だけにない。`, '直しの記録の前の文を確かめてから、もう一度実行する。');
  // 書く前に今の中身と比べ、中身が同じファイルは書く中身に入れない
  const changed = [];
  const same = [];
  for (const [f, text] of next) {
    if (text === contents.get(f)) same.push(shown(target, f));
    else changed.push([f, text]);
  }
  const res = writeContents(tmp, '書く中身', target, changed);
  if (res.bad) stop(1, `直しの記録のファイルのパス ${res.bad} が、対象のスキルのフォルダの外を指す。`, '直しの記録のファイルのパスを確かめてから、もう一度実行する。');
  if (res.failed) stop(1, `${res.failed} に書けない。`, '一時フォルダの権限と空きを確かめてから、もう一度実行する。');
  const written = changed.map(([f]) => shown(target, f));
  fs.writeFileSync(path.join(tmp, '承認した直しの記録.json'), JSON.stringify({ 承認: approval, 直し: kept, 書いたファイル: written, 変更なし: same }, null, 2) + '\n');
  fs.writeFileSync(path.join(tmp, '断った指摘の一覧.json'), JSON.stringify({ 断った指摘の一覧: refused }, null, 2) + '\n');
  for (const x of res.list) process.stdout.write(listLine(x) + '\n');
  process.stdout.write(`書く: ${written.length} 件、変更なし: ${same.length} 件、断った指摘: ${refused.length} 件\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
