#!/usr/bin/env node
// 目的: step 4-2 で実行者が書いた食い違う組の 食い違い.json を、形のファイル(references/食い違い.schema.json)とつながりの一覧(references/食い違い.つながり.json)で確かめ、組の 2 つの文が違う番号で、振り分けの表で規則になった文の中にあり、組が重ならず、理由が 1 行かを確かめ、答えが「決まらない」の組があれば止まる
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/振り分け-<番号>.json、食い違い.json、references/ の 食い違い.schema.json と 食い違い.つながり.json と 文の振り分け.schema.json(check-data.mjs 経由)
// 書くもの: なし(標準出力に JSON の 1 行(組の件数))。外れたときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合う。1 は 食い違い.json に外れた箇所がある。2 は呼び出しの誤りか、食い違い.json がないか、振り分けの JSON を読めない。5 は答えが「決まらない」の組がある
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFLICTS_NAME, readClasses, ruleKeys } from './choices.mjs';
import { FORMS, readChecked, sentenceLinkLines } from './check-data.mjs';

// data は、形のファイルで確かめ済みの JSON とする。
export function problems(data, classes) {
  const rules = ruleKeys(classes);
  const seen = new Set();
  const out = [];
  data.組.forEach((p, i) => {
    const at = `組 ${i + 1}`;
    if (p.文[0] === p.文[1]) { out.push(`${at} の「文」が、違う 2 つの番号でない`); return; }
    for (const key of p.文) if (!rules.has(key)) out.push(`${at} の文 ${key} が、表で規則になった文にない`);
    // 文の番号の書かれた順が違っても、同じ組を 1 つの文字列にする
    const pair = [...p.文].sort().join(' ');
    if (seen.has(pair)) out.push(`${at} が、前の組と同じ`);
    seen.add(pair);
    // 決定の記録の 1 行に書くので、改行を持たない。
    if (!p.理由.trim() || /\n/.test(p.理由.trim())) out.push(`${at} の「理由」が、空か改行を持つ`);
    else if (p.理由.includes('」(入れなかった理由')) out.push(`${at} の「理由」が、決定の記録の区切りの文字の並びを持つ`);
  });
  return out;
}

function main(argv) {
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (argv.length !== 1 || !argv[0]) return stop(2, 'check-conflicts.mjs の引数が 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-conflicts.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const file = path.join(argv[0], CONFLICTS_NAME);
  let data;
  let classes;
  if (!fs.existsSync(file)) return stop(2, `${file} がない。`, '食い違い.json を書いてから、もう一度実行する。');
  try { classes = readClasses(argv[0]); } catch (e) { return stop(2, `文の振り分けの JSON を読めない(${e.message})。`, '決定の記録を作るスキルをもう一度依頼する。'); }
  // 食い違い.json は実行者が書くので、読めないか形が違うときは、中止でなく書き方の誤り(終了コード 1)にする。
  try { data = readChecked(file, FORMS.conflicts); } catch (e) { return stop(1, `食い違う組が、決めた形と合わない(${e.message})。`, '食い違い.json を、標準エラーの直し方のとおりに直して、もう一度実行する。'); }
  const links = sentenceLinkLines(FORMS.conflictsLinks, data, argv[0]);
  const p = links.length ? links : problems(data, classes);
  if (p.length) return stop(1, `食い違う組が、決めた形と合わない(${p.join('。')})。`, '食い違い.json を直して、もう一度実行する。');
  // 答えが「決まらない」の組は、人がどちらかを採る組にできないので、その組の文を出して止まる。
  const open = data.組.filter((x) => x.答え === '決まらない');
  if (open.length) {
    const text = (k) => { const [n, m] = k.split(':').map(Number); return classes.get(n).find((c) => c['番号'] === m).text; };
    return stop(5, `食い違うかが「決まらない」の組が ${open.length} 件ある(${open.map((x) => `「${text(x.文[0])}」と「${text(x.文[1])}」: ${x.理由}`).join('。')})。`, 'ルールの文書の、挙がった組の文を、同じ対象の決まりかが分かる文に直してから、もう一度依頼する。');
  }
  process.stdout.write(JSON.stringify({ 組: data.組.length }) + '\n');
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
