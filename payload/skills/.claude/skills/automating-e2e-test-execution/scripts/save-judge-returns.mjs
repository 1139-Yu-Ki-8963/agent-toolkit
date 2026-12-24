#!/usr/bin/env node
// 目的: 判定者の返り値を受け取るファイル 判定-<url か bug>-受け取り.md を返り値ごとに分け、判定者の番号を振ったファイル 判定-<url か bug>-<番号>.md に書く(step 3-18、5-5)
// 引数: <url か bug> "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/判定-<url か bug>-受け取り.md(リファレンス references/判定の委任の指示文.md の「返り値を受け取るファイルの形」の章の形)と、一時フォルダのファイルの名前
// 書くもの: <一時フォルダのパス>/判定-<url か bug>-<番号>.md(<番号> は、一時フォルダにある 判定-<url か bug>-<番号>.md の最も大きい番号の次から。ないときは 1 から)。書き終えたら受け取りのファイルを消す。標準出力に、書いたファイルのパスを判定者の番号の順に 1 行に 1 つ出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 はすべての返り値を書けた。1 は受け取りのファイルがないか、返り値を持たないか、書けない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [kind, tmp, ...extra] = process.argv.slice(2);
if (!['url', 'bug'].includes(kind) || !tmp || extra.length > 0) {
  stop(2, '判定者の返り値をファイルに書くスクリプトの呼び出しが誤っている(引数が <url か bug> と "<一時フォルダのパス>" の 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/save-judge-returns.mjs" <url か bug> "<一時フォルダのパス>" の形で、もう一度実行する。');
}
const MARK = '=== 返り値 ===';
const receipt = path.join(tmp, `判定-${kind}-受け取り.md`);
const noReturns = () => stop(1, `判定者の返り値を受け取るファイル ${receipt} がないか、返り値を持たない。`, '判定者の返り値を、リファレンス references/判定の委任の指示文.md の「返り値を受け取るファイルの形」の章の形で書いてから、もう一度実行する。');
let text;
try { text = fs.readFileSync(receipt, 'utf8'); } catch { noReturns(); }

// 行「=== 返り値 ===」から次の同じ行の前までを 1 人の返り値とする。最初の行の前の文は、返り値に入れない。
const returns = [];
// 入力を改行の種類によらず行に分け、区切りの行を探すため
for (const line of text.split(/\r?\n/)) {
  if (line.trim() === MARK) returns.push([]);
  else if (returns.length > 0) returns.at(-1).push(line);
}
// 返り値の頭の空の行と末尾の空白を除き、本文だけにするため
const bodies = returns.map((lines) => lines.join('\n').replace(/^(\s*\n)+/, '').trimEnd());
// 中身が空の返り値が 1 つでもあると、判定者の番号がずれて多数の数え方が変わるので、0 件と同じに断る。
if (bodies.length === 0 || bodies.some((b) => b.trim() === '')) noReturns();

// 前の回に書いた同じ種類の返り値の番号の続きから振り、前の判定者のファイルを上書きしないため。
const NAME = new RegExp(`^判定-${kind}-(\\d+)\\.md$`);
let names = [];
try { names = fs.readdirSync(tmp); } catch { noReturns(); }
const last = Math.max(0, ...names.map((n) => NAME.exec(n)).filter(Boolean).map((m) => Number(m[1])));
const written = [];
// 一部だけを書いたまま残すと、次の実行で同じ返り値が別の番号でもう一度書かれるので、この回に書いたファイルを消してから止まる。
const fail = (file) => {
  for (const f of written) { try { fs.rmSync(f, { force: true }); } catch { /* 消せないときも、書けない理由で止まるために続ける */ } }
  stop(1, `${file} に書けない。`, `${tmp} に書けるかを確かめてから、もう一度実行する。`);
};
for (const [k, body] of bodies.entries()) {
  const file = path.join(tmp, `判定-${kind}-${last + k + 1}.md`);
  try { fs.writeFileSync(file, `${body}\n`, { flag: 'wx' }); written.push(file); } catch { fail(file); }
}
try { fs.rmSync(receipt); } catch { fail(receipt); }
for (const f of written) console.log(f);
process.exit(0);
