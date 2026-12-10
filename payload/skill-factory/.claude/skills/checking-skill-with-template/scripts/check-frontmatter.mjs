#!/usr/bin/env node
// 目的: SKILL.md のフロントマターが、規約集 skill-writing-rule の規則「SKILL.md のフロントマターが持つ情報」の機械で決まる行と、規則「スキルの名前の最初の語のあとの語」に合うかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <SKILL.md のパス>
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に 1 件 1 行で出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';

const F = process.argv[2];
let text;
try {
  if (process.argv.length !== 3) throw new Error();
  text = fs.readFileSync(F, 'utf8');
} catch {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-frontmatter.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
let n = 0;
const FRONT = '規約集 skill-writing-rule の規則「SKILL.md のフロントマターが持つ情報」';
const NAMING = '規約集 skill-writing-rule の規則「スキルの名前の最初の語のあとの語」';
const row = (rule, line, what) => { console.log(`| フロントマター | ${rule} | ${F}:${line} | ${what} |`); n++; };

const lines = text.replace(/\r\n/g, '\n').split('\n');
// フロントマターは、ファイルの先頭のバイトから「---」の行で始まり、次の「---」の行で閉じる。
const end = text.startsWith('---\n') || text.startsWith('---\r\n') ? lines.indexOf('---', 1) : -1;
if (end === -1) {
  row(FRONT, 1, 'ファイルの先頭のバイトから「---」の行で始まり「---」の行で閉じるフロントマターがない');
  process.exit(1);
}
const keys = new Map();
let cur = null;
for (let i = 1; i < end; i++) {
  const l = lines[i];
  if (/^\t/.test(l) || /^ *\t/.test(l)) row(FRONT, i + 1, '字下げにタブがある(空白で書く)');
  const top = l.match(/^([^\s#:][^:]*):(.*)$/);
  if (top) {
    const k = top[1].trim();
    if (keys.has(k)) row(FRONT, i + 1, `キー「${k}」が 2 つある`);
    cur = { key: k, line: i + 1, value: top[2].trim(), children: [] };
    keys.set(k, cur);
  } else if (cur && /^\s+\S/.test(l)) {
    cur.children.push({ text: l.trim(), line: i + 1 });
  }
}
for (const k of ['alwaysApply', 'globs']) if (keys.has(k)) row(FRONT, keys.get(k).line, `キー「${k}」がある`);
// 値の引用符を外し、「>」「|」で始まる値は続く字下げの行をつないで 1 つの値にする。
const valueOf = (e) => {
  if (!e) return null;
  if (/^[>|][-+]?$/.test(e.value)) return e.children.map((c) => c.text).join(e.value.startsWith('>') ? ' ' : '\n');
  return e.value.replace(/^(["'])(.*)\1$/, '$2');
};
for (const e of keys.values()) {
  const v = [e.value, ...e.children.map((c) => c.text)].join('\n');
  // XML のタグの形(<名前> か </名前>)の語句は、フロントマターのどの値にも書かない。
  if (/<\/?[^<>\n]+>/.test(v)) row(FRONT, e.line, `キー「${e.key}」の値が、山かっこの語句(XML のタグの形)を持つ`);
}

const name = valueOf(keys.get('name'));
if (name === null) row(FRONT, 1, 'name がない');
else {
  const l = keys.get('name').line;
  const folder = path.basename(path.dirname(path.resolve(F)));
  if (name !== folder) row(FRONT, l, `name「${name}」がフォルダの名前「${folder}」と違う`);
  if (!/^[a-z][a-z0-9-]*$/.test(name) || name.length > 64 || name.endsWith('-') || name.includes('--')) row(FRONT, l, 'name が、英小文字で始まり英小文字と数字とハイフンで書いた 64 字以内の名前(ハイフンで終わらず、ハイフンを 2 つ続けない)でない');
  if (/anthropic|claude/.test(name)) row(FRONT, l, 'name が語「anthropic」か「claude」を含む');
  const words = name.split('-');
  const VAGUE = ['helper', 'utils', 'tools', 'data', 'files', 'documents'];
  if (words.length < 2 || !words.slice(1).some((w) => w && !VAGUE.includes(w))) row(NAMING, l, `name の最初の語のあとに、${VAGUE.join('、')} のほかの語がない`);
}

const desc = valueOf(keys.get('description'));
if (desc === null) row(FRONT, 1, 'description がない');
else {
  const l = keys.get('description').line;
  const len = [...desc].length;
  if (len > 1024) row(FRONT, l, `description が 1,024 字を超える(${len} 字)`);
  if ([...desc.trim()].length < 20) row(FRONT, l, 'description が、前後の空白を除いて 20 字より短い');
  if (!desc.includes('発動する場面は')) row(FRONT, l, 'description が、語「発動する場面は」で始まる文を持たない');
  for (const w of ['あなた', '私', 'いろいろ', '様々']) if (desc.includes(w)) row(FRONT, l, `description が語「${w}」を持つ`);
  if (len > 100 && /データ|ファイル|管理する|処理する/.test(desc) && !desc.includes('発動しない場面は')) row(FRONT, l, 'description が 100 字を超え、語「データ」「ファイル」「管理する」「処理する」のどれかを持つのに、「発動しない場面は」で始まる文を持たない');
}

const compat = valueOf(keys.get('compatibility'));
if (compat !== null && ([...compat].length < 1 || [...compat].length > 500)) row(FRONT, keys.get('compatibility').line, 'compatibility の値が 1 字以上 500 字以内でない');

const meta = keys.get('metadata');
if (meta) {
  if (meta.value) row(FRONT, meta.line, 'metadata が、キーと値の対応でない');
  for (const c of meta.children) {
    const m = c.text.match(/^([^:\s]+):\s*(.*)$/);
    if (!m || m[2] === '') { row(FRONT, c.line, 'metadata の行が、キーと文字列の値の対応でない'); continue; }
    if (m[1] === 'version' && !/^(["'])[0-9]+\.[0-9]+\.[0-9]+\1$/.test(m[2])) row(FRONT, c.line, 'metadata.version の値が、引用符で囲んだ「<整数>.<整数>.<整数>」の形でない');
  }
}
process.exit(n ? 1 : 0);
