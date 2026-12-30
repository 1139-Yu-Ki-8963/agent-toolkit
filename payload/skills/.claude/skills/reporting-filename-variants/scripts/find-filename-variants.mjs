#!/usr/bin/env node
// 目的: 調べるフォルダの下のファイルの名前を集め、大文字と小文字、全角と半角、区切り文字、濁点の文字の持ち方、語の末尾の長音だけが違う名前と語を組にし、推奨の表記を決めて、表記ゆれの報告を標準出力に出す
// 引数: "<調べるフォルダ>"(先頭の ~ は、ホームのフォルダに置き換える)
// 読むもの: <調べるフォルダ>の下のファイルとフォルダの名前(ファイルの中身は読まない)
// 書くもの: なし(標準出力に、text のコードブロックで囲んだ表記ゆれの報告。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は報告を出した(表記ゆれが 0 組のときも 0)。2 は引数の誤り。5 は調べるフォルダがないか、フォルダでないか、名前を読めない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const args = process.argv.slice(2);
if (args.length !== 1 || args[0] === '') {
  stop(2, 'find-filename-variants.mjs の引数が、調べるフォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-filename-variants.mjs" "<調べるフォルダ>" の形で、もう一度実行する。');
}
// 二重引用符で囲んだ引数の ~ はシェルが展開しないので、ここでホームのフォルダに置き換える
const root = args[0].replace(/^~(?=$|[\\/])/, os.homedir());

let isFolder = false;
try { isFolder = fs.statSync(root).isDirectory(); } catch (e) {
  stop(5, `調べるフォルダ ${args[0]} を読めない(${e.code ?? e.message})。`, 'フォルダのパスを確かめて、もう一度頼む。');
}
if (!isFolder) stop(5, `${args[0]} は、フォルダでない。`, '調べるフォルダのパスを書いて、もう一度頼む。');

// UTF-16 の順でなく、文字コードの順で並べる(JavaScript の既定の並びは、絵文字のような文字で順が変わる)
const byCode = (a, b) => {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const d = x[i].codePointAt(0) - y[i].codePointAt(0);
    if (d !== 0) return d;
  }
  return x.length - y.length;
};

const SKIP_FOLDERS = new Set(['.git', 'node_modules']);
const files = [];
const queue = [''];
while (queue.length > 0) {
  const rel = queue.pop();
  let entries;
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (e) {
    stop(5, `フォルダ ${path.join(args[0], rel)} の中の名前を読めない(${e.code ?? e.message})。`, 'フォルダの権限を確かめて、もう一度頼む。');
  }
  for (const e of entries) {
    const p = rel === '' ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) { if (!SKIP_FOLDERS.has(e.name)) queue.push(p); }
    else if (e.isFile() && !e.name.startsWith('.')) files.push({ name: e.name, path: p });
  }
}
files.sort((a, b) => byCode(a.path, b.path));

// ゆれの種類ごとに、書き方の違いをそろえる。長音は、区切り文字を消す前に見ないと、語の末尾が分からなくなる
const FOLDS = [
  // 名前の全体に NFKC を当てると「①」と「1」まで同じになるので、半角カタカナの続きだけに当てる
  ['全角と半角', (s) => s
    .replace(/[\uFF61-\uFF9F]+/g, (t) => t.normalize('NFKC'))
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCodePoint(c.codePointAt(0) - 0xFEE0))
    .replace(/\u3000/g, ' ')],
  ['濁点の文字の持ち方', (s) => s.normalize('NFC')],
  ['大文字と小文字', (s) => s.toLowerCase()],
  // 「コード」の「コ」の後ろのような、語の途中の長音を残すために、前がカタカナで、後ろにカタカナが続かない長音だけを消す
  ['語の末尾の長音', (s) => s.replace(/(?<=[ァ-ヺｦ-ｯｱ-ﾟ\u3099\u309A])[ーｰ](?![ァ-ヺーｦ-ﾟ])/g, '')],
  ['区切り文字', (s) => s.replace(/[ \u3000_＿\-－]/g, '')],
];
const KINDS = ['大文字と小文字', '全角と半角', '区切り文字', '濁点の文字の持ち方', '語の末尾の長音'];
const fold = (s, without = []) => FOLDS.reduce((t, [kind, f]) => (without.includes(kind) ? t : f(t)), s);
// 区切り文字がない側の名前では語の末尾が分からないので、長音をそろえない形でも比べる
const VOWEL = '語の末尾の長音';
const keysOf = (s) => [fold(s), fold(s, [VOWEL])];

// ある種類だけをそろえないと形が違うときに、その種類のゆれがあると決める。長音をそろえなくても同じ形になる表記の組では、長音を種類に入れないように、先に外す
const kindsOf = (a, b) => {
  const base = fold(a, [VOWEL]) === fold(b, [VOWEL]) ? [VOWEL] : [];
  if (base.length === 0 && fold(a) !== fold(b)) return [];
  const differs = (without) => fold(a, [...base, ...without]) !== fold(b, [...base, ...without]);
  // 全角と半角の区切り文字は、区切り文字をそろえると両方とも消えて違いが見えなくなるので、区切り文字を残した形でも全角と半角の違いを見る
  const widthOfSeparator = !differs(['区切り文字']) && differs(['区切り文字', '全角と半角']);
  return KINDS.filter((k) => !base.includes(k) && (differs([k]) || (k === '全角と半角' && widthOfSeparator)));
};

// 書き方をそろえた形が 1 つでも同じ表記を、同じ組にまとめる
const group = (spellings) => {
  const parent = new Map(spellings.map((s) => [s, s]));
  const find = (s) => { let r = s; while (parent.get(r) !== r) r = parent.get(r); return r; };
  const seen = new Map();
  for (const s of spellings) {
    keysOf(s).forEach((k, i) => {
      const id = `${i}:${k}`;
      if (seen.has(id)) parent.set(find(s), find(seen.get(id)));
      else seen.set(id, s);
    });
  }
  const groups = new Map();
  for (const s of spellings) {
    const r = find(s);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(s);
  }
  return [...groups.values()].filter((g) => g.length > 1);
};

// 名前を、文字の種類の変わり目で語に分ける。濁点、長音、結合文字は、語が途中で切れないように、前の文字と同じ種類として先に見る
const classOf = (c, prev) => {
  if (/[\u3099\u309A\uFF9E\uFF9Fーｰ]/.test(c) && ['ひらがな', 'カタカナ'].includes(prev)) return prev;
  if (/[\p{Script=Han}々〆]/u.test(c)) return '漢字';
  if (/\p{Script=Hiragana}/u.test(c)) return 'ひらがな';
  if (/[\p{Script=Katakana}ーｰ]/u.test(c)) return 'カタカナ';
  if (/\p{Nd}/u.test(c)) return '数字';
  if (/\p{L}/u.test(c)) return '英字';
  if (/\p{M}/u.test(c)) return prev;
  return null;
};
const wordsOf = (name) => {
  const words = [];
  let prev = null;
  for (const c of name) {
    const now = classOf(c, prev);
    if (now !== null) {
      if (now === prev) words[words.length - 1] += c;
      else words.push(c);
    }
    prev = now;
  }
  return new Set(words);
};

const collect = (pick) => {
  const map = new Map();
  for (const f of files) {
    for (const s of pick(f.name)) {
      if (!map.has(s)) map.set(s, []);
      map.get(s).push(f);
    }
  }
  return map;
};
const report = (scope, uses, spellings) => {
  // 先頭が推奨の表記になる。同じ件数でも毎回同じ表記になるように、文字コードの順で決める
  const order = [...spellings].sort((a, b) => uses.get(b).length - uses.get(a).length || byCode(a, b));
  const kinds = new Set();
  for (let i = 0; i < order.length; i += 1) for (let j = i + 1; j < order.length; j += 1) kindsOf(order[i], order[j]).forEach((k) => kinds.add(k));
  return { scope, best: order[0], kinds: KINDS.filter((k) => kinds.has(k)), spellings: order.map((s) => ({ text: s, paths: uses.get(s).map((f) => f.path) })) };
};

const names = collect((n) => [n]);
const nameGroups = group([...names.keys()].sort(byCode));
const groupOfName = new Map(nameGroups.flatMap((g, i) => g.map((n) => [n, i])));
const words = collect(wordsOf);
const wordGroups = group([...words.keys()].sort(byCode)).filter((g) => {
  // 名前の全体の組にすべて入っているファイルだけの語は、同じゆれを 2 回出すことになるので除く
  const ids = new Set(g.flatMap((w) => words.get(w).map((f) => groupOfName.get(f.name) ?? `組なし ${f.path}`)));
  return ids.size > 1 || typeof [...ids][0] === 'string';
});
// 同じフォルダなら、組の番号と並びが毎回同じになるようにする
const byBest = (a, b) => byCode(a.best, b.best);
const all = [
  ...nameGroups.map((g) => report('ファイル名の全体', names, g)).sort(byBest),
  ...wordGroups.map((g) => report('名前の中の語', words, g)).sort(byBest),
];

// 改行のような見えない文字が名前にあっても、報告の行が分かれないようにする
const show = (s) => s.replace(/[\u0000-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
// 濁点の文字の持ち方だけが違う表記は、見た目が同じになるので、分けて持つ側に印を付ける
const note = (s) => (/[\u3099\u309A]/.test(s) ? '(濁点か半濁点を別の文字で持つ)' : '');

const lines = ['ファイル名の表記ゆれ', `- 調べたファイル: ${files.length} 件`, `- 表記ゆれ: ${all.length} 組`];
if (all.length === 0) lines.push('', '表記ゆれは見つかりませんでした。');
all.forEach((g, i) => {
  lines.push('', `${i + 1} 組目(${g.scope})`, `- 推奨の表記: 「${show(g.best)}」${note(g.best)}`, `- ゆれの種類: ${g.kinds.join('、')}`, '- 表記ごとのパス:');
  for (const s of g.spellings) {
    lines.push(`  - 「${show(s.text)}」${note(s.text)} ${s.paths.length} 件`);
    for (const p of s.paths) lines.push(`    - ${show(p)}`);
  }
});
const body = lines.join('\n');
// 名前に逆引用符が続いていても、コードブロックが途中で閉じないように、囲みを名前の中の並びより長くする
const fence = '`'.repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1)));
console.log(`${fence}text\n${body}\n${fence}`);
