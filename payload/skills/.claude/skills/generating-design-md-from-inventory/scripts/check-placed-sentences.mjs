#!/usr/bin/env node
// 目的: 人が規則に振り分けたすべての文が、DESIGN.md の下書きの「- 出典:」か「- 採らなかった決まり:」の引用か、入れなかった決まりの「- 決まりの引用:」に、ちょうど 1 回あるかを確かめる。同じ文がルールの文書に 2 つ以上あるときは、その数だけあることを求める。入れなかった決まりに振り分けた文も、入れなかった決まりの「- 決まりの引用:」に、その数だけあることを求める(kind は「入れなかった決まり」)。run-checks.mjs が読み込んで使う
// 引数: "<結果のフォルダ>" "<DESIGN.md の下書きのパス>" ["<DESIGN.mdに入れなかった決まり.md のパス>"]
// 読むもの: <結果のフォルダ>/決定の候補.json と 決定の選択.json、引数の下書きと入れなかった決まり
// 書くもの: 標準出力に JSON の 1 行({"unplaced": [{file, line, text, found(引用にある回数)}]})。呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 はすべてちょうど 1 回ある。1 はない文か 2 回以上ある文がある。2 は呼び出しの誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANDIDATES_NAME, SELECTION_NAME } from './choices.mjs';
import ruleDocument from './read-rule-document.js';

const { plain, quoteText } = ruleDocument;
// 文と引用を同じ形にして比べる。文の全体を囲む「」は、写し方で有無が揺れるので外す。
const key = (s) => plain(quoteText(s)).replace(/^「([^「」]*)」$/, '$1');

// 下書きと入れなかった決まりの引用の一覧。
function quotedIn(draft, excluded) {
  const out = [];
  for (const line of draft.split(/\r?\n/)) {
    const m = line.match(/^- 出典: (?:S\d+ (?:[^「]*? )?)?「(.*)」\s*$/) ?? line.match(/^- 採らなかった決まり: (?:S\d+ (?:[^「]*? )?)?「(.*)」[(（]採らなかった理由/);
    if (m) out.push(m[1]);
  }
  out.push(...quotedInExcluded(excluded, false));
  return out.map(key);
}

// 入れなかった決まりの「- 決まりの引用:」の行の引用の一覧。引用の頭の出典(「S1 parts/a.md 」)は、read-rule-document.js と同じく外す。1 行に「」の引用が 2 つ以上あるときは、引用ごとに 1 つと数える。
function quotedInExcluded(excluded, withKey = true) {
  return excluded.split(/\r?\n/).flatMap((line) => {
    const m = line.match(/^- 決まりの引用: (.+?)\s*$/);
    if (!m) return [];
    const body = m[1].replace(/^S\d+ (?:\S+ )?(?=「)/, '');
    const each = [...body.matchAll(/「([^「」]*)」/g)].map((q) => q[1]);
    const list = each.length > 0 && body.replace(/「[^「」]*」/g, '').trim() === '' ? each : [body.replace(/^「(.*)」$/, '$1')];
    return withKey ? list.map(key) : list;
  });
}

export function unplaced(candidates, sel, draft, excluded) {
  const quotes = quotedIn(draft, excluded);
  const excludedQuotes = quotedInExcluded(excluded);
  const texts = new Map();
  for (const s of candidates.sentences ?? []) {
    const kind = sel['文']?.[s.key];
    if (kind !== '規則' && kind !== '入れなかった決まり') continue;
    const k = key(s.text);
    const x = texts.get(k) ?? { rules: [], excluded: 0, first: null };
    if (kind === '規則') x.rules.push(s);
    else { x.excluded += 1; x.first ??= s; }
    texts.set(k, x);
  }
  const out = [];
  for (const [k, x] of texts) {
    if (x.rules.length > 0) {
      const found = quotes.filter((q) => q === k).length;
      if (found < x.rules.length || found > x.rules.length + x.excluded) out.push({ file: x.rules[0].file, line: x.rules[0].line, text: x.rules[0].quote ?? x.rules[0].text, found });
    }
    // 入れなかった決まりに振り分けた文は、入れなかった決まりの引用に、その数だけある。
    if (x.excluded > 0) {
      const found = excludedQuotes.filter((q) => q === k).length;
      if (found !== x.excluded) out.push({ file: x.first.file, line: x.first.line, text: x.first.quote ?? x.first.text, found, kind: '入れなかった決まり' });
    }
  }
  return out;
}

// 結果のフォルダの決定の候補と選択を読んで確かめる。この確かめを呼ぶ step の前に 2 つは必ず書かれているので、ないときは例外を投げる。
export function unplacedIn(result, draft, excluded) {
  const [candidates, sel] = [CANDIDATES_NAME, SELECTION_NAME].map((f) => JSON.parse(fs.readFileSync(path.join(result, f), 'utf8')));
  return unplaced(candidates, sel, draft, excluded);
}

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  if (argv.length < 2 || argv.length > 3) return stop('check-placed-sentences.mjs の引数の数が違う。', 'node "<SKILL.md があるフォルダ>/scripts/check-placed-sentences.mjs" "<結果のフォルダ>" "<下書きのパス>" ["<入れなかった決まりのパス>"] の形で、もう一度実行する。');
  let list;
  try {
    const excluded = argv[2] && fs.existsSync(argv[2]) ? fs.readFileSync(argv[2], 'utf8') : '';
    list = unplacedIn(argv[0], fs.readFileSync(argv[1], 'utf8'), excluded);
  } catch (e) {
    return stop(`下書きか決定の候補か選択を読めない(${e.code ?? 'JSON の形でない'})。`, 'ファイルのパスを確かめてから、もう一度実行する。');
  }
  process.stdout.write(JSON.stringify({ unplaced: list }) + '\n');
  return list.length === 0 ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
