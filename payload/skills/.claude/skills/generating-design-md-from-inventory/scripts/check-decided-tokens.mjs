#!/usr/bin/env node
// 目的: DESIGN.md の下書きが、人が決めた値と部品の作りを持つかを確かめる。影を除く値は front matter の同じ名前のトークンが同じ値を持つこと、影の値は本文にあること、部品は番号の頭の語が Components の規則の見出しがまとまりの id を持ち、使う作りがすべて本文にあることを確かめる。run-checks.mjs が読み込んで使う
// 引数: "<DESIGN.md の下書きのパス>" "<決定.json のパス>"
// 読むもの: 引数の 2 つのファイル
// 書くもの: 標準出力に JSON の 1 行({"undecided": [足りない点の 1 文]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべて持つ。1 は足りない点がある。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { frontTokens } from './choices.mjs';

const same = (v) => String(v).toLowerCase().replace(/\s+/g, '');

export function undecided(draft, decisions) {
  const tokens = frontTokens(draft);
  const out = [];
  for (const d of decisions['値'] ?? []) {
    if (d.token.startsWith('elevation.')) {
      if (!draft.includes(d.value)) out.push(`${d.id}: 影の値 \`${d.value}\` が下書きの本文にない`);
    } else if (same(tokens.get(d.token) ?? '') !== same(d.value)) {
      out.push(`${d.id}: front matter の ${d.token} が \`${d.value}\` でない(今の値: ${tokens.get(d.token) ?? 'なし'})`);
    }
  }
  const headings = draft.split(/\r?\n/).filter((l) => /^### Components-\d{2,}: /.test(l));
  for (const p of decisions['部品'] ?? []) {
    if (!headings.some((h) => new RegExp(`(?<![A-Za-z0-9])${p.group}(?![0-9])`).test(h))) out.push(`${p.id}: 規則の文に ${p.group} を持つ Components の規則がない`);
    for (const b of p.builds) if (!draft.includes(`\`${b.build}\``)) out.push(`${p.id}: 作り \`${b.build}\` が下書きにない`);
  }
  return out;
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length !== 2) return stop('check-decided-tokens.mjs の引数が 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-decided-tokens.mjs" "<下書きのパス>" "<決定.json のパス>" の形で、もう一度実行する。');
  let list;
  try {
    list = undecided(fs.readFileSync(argv[0], 'utf8'), JSON.parse(fs.readFileSync(argv[1], 'utf8')));
  } catch (e) {
    return stop(`下書きか決定.json を読めない(${e.code ?? 'JSON の形でない'})。`, 'ファイルのパスを確かめてから、もう一度実行する。');
  }
  process.stdout.write(JSON.stringify({ undecided: list }) + '\n');
  return list.length === 0 ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
