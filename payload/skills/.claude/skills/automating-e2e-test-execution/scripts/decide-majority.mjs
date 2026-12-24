#!/usr/bin/env node
// 目的: 判定者ごとの返り値の表から、件(URL の判定はテストのファイル、アプリの不具合の判定は行の ID)ごとに「はい」と「いいえ」を数えて多数の答えを決め、同数の件の扱い(判定者を 1 人追加するか、判定が割れたままか)と、「決まらない」を返した判定者を出す(step 3-19、5-6)
// 引数: <url か bug> "<判定者 1 の返り値のファイル>" "<判定者 2 の返り値のファイル>" ["<判定者 3 の返り値のファイル>" …](引数の順を判定者の番号とする)
// 読むもの: 判定者の返り値のファイル(リファレンス references/判定の委任の指示文.md の「URL の判定者が返す書式」(url)か「サブエージェントが返す書式」(bug)の表。表の前後の文は読まない)
// 書くもの: なし(標準出力に、件ごとの「<件>: 多数 <答え>(はいの数/人数 <値>)。判定者 <番号>: <答え>(<根拠>)、…」の行と、「多数が「はい」: …」「同数: …」「「決まらない」を返した判定者: …」の 3 行を出す。根拠は read-masked.mjs の決まりで伏せる。呼び出しの誤りと返り値の形の誤りは標準エラーに出す。終了コード 2 と 5 のときは、標準エラーに、中止の表示に写す「理由: <起きたこと>」と「ユーザーが次にすること: <すること>」の 2 行を出す。2 行の文は url と bug で違う)
// 終了コード: 0 はすべての件の多数が「はい」か「いいえ」に決まり、「決まらない」の答えがない、1 は同数の件がある(「決まらない」の答えはない)、2 は呼び出しの誤りか、返り値が決めた形でないか、判定者の間で件が食い違う、5 は「決まらない」を返した判定者がいる(同数の件があっても 5)
// 数え方: 答えが「はい」と「いいえ」の字のとおりの答えだけを数える(人数は数えた答えの数)。「決まらない」は数えず、別に出す。ほかの答え(「判定できない」、空)は「数えない」とする。
// 多数: はいの数が人数の半分より多いと「はい」、少ないと「いいえ」。はいの数の 2 倍が人数か、人数が 2 より少ない件は同数とし、判定者が 2 人のときは「判定者を 1 人追加する」、3 人以上のときは「判定が割れたまま」とする。
import fs from 'node:fs';
import { maskText } from './read-masked.mjs';

const KEY = { url: 'ファイル', bug: 'ID' };
const [mode, ...files] = process.argv.slice(2);
// 中止するときに、中止の表示に写す理由と、ユーザーが次にすることの 2 行を標準エラーに出して終える。
const abort = (code, reason, next) => { console.error(maskText(`理由: ${reason}\nユーザーが次にすること: ${next}`)); process.exit(code); };
// 終了コード 2 の理由は、url と bug で違う。1 つ目の引数が url でも bug でもないときは、どちらにも当たる文にする。
const SHAPE = {
  url: 'URL の判定者の返り値が決めた形と違うか、判定者の間でテストのファイルが食い違う',
  bug: '判定者の返り値が決めた形と違うか、判定者の間で行の ID が食い違う',
};
const stop = (m, fix) => {
  console.error(`${maskText(m)}。直し方: ${fix}`);
  abort(2, `${SHAPE[mode] ?? '判定者の返り値を数えるスクリプトの呼び出しが誤っている'}(${m})。`, 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度依頼する。');
};
if (!(mode in KEY) || files.length < 2) stop('呼び出しの誤り: 引数が <url か bug> と 2 つ以上の判定者の返り値のファイルでない', 'node "<SKILL.md があるフォルダ>/scripts/decide-majority.mjs" <url か bug> "<判定者 1 の返り値のファイル>" "<判定者 2 の返り値のファイル>" の形で実行する');
const keyCol = KEY[mode];
// 文の中の列の名前。英字の ID の前後には空白を置く。
const keyWord = mode === 'bug' ? ' ID ' : 'ファイル';
const format = mode === 'url' ? '「URL の判定者が返す書式」' : '「サブエージェントが返す書式」';

// 行を、エスケープしていない | で区切る。
const cells = (line) => line.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
// 返り値から、列が <件の列>、答え、根拠の 3 列の最初の表を探す。表の前後に文があっても、表だけを読むため。
function tableOf(text) {
  // 返り値を改行の種類によらず行に分け、表を探すため
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    // 表の始まりを、次の行が区切りの行(縦棒、横棒、コロンだけの行)であることで見分けるため。
    if (!lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const cols = cells(lines[i]);
    if (cols.join('|') !== [keyCol, '答え', '根拠'].join('|')) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(cells(lines[j]));
    return rows;
  }
  return null;
}

const judges = files.map((f, k) => {
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { stop(`判定者 ${k + 1} の返り値のファイル ${f} を読めない`, '判定者の最終の報告の文をファイルに書いてから、そのパスを渡す'); }
  const rows = tableOf(text);
  if (!rows) stop(`判定者 ${k + 1} の返り値 ${f} に、列が ${keyCol}、答え、根拠の 3 列の表がない`, `リファレンス references/判定の委任の指示文.md の${format}の章の形かを確かめる`);
  const map = new Map();
  for (const r of rows) {
    const key = r[0] ?? '';
    if (key === '' || map.has(key)) stop(`判定者 ${k + 1} の返り値 ${f} の表に、${keyWord}が空か、同じ${keyWord}の行が 2 つ以上ある(${key})`, `リファレンス references/判定の委任の指示文.md の${format}の章のとおり、件ごとに 1 行かを確かめる`);
    map.set(key, { answer: r[1] ?? '', why: r[2] ?? '' });
  }
  return map;
});
// 件の並びは判定者 1 の表の順とし、どの判定者も同じ件のすべてを 1 行ずつ持つことを確かめる。
const keys = [...judges[0].keys()];
judges.forEach((m, k) => {
  const missing = keys.filter((x) => !m.has(x));
  const more = [...m.keys()].filter((x) => !judges[0].has(x));
  if (missing.length || more.length) stop(`判定者 ${k + 1} の返り値の${keyWord}が、判定者 1 と食い違う(ない: ${missing.join('、') || 'なし'}。多い: ${more.join('、') || 'なし'})`, '判定者に同じ委任の指示文を渡したかと、返り値がすべての件の行を持つかを確かめる');
});

const added = judges.length >= 3;
const yesKeys = [];
const tieKeys = [];
const undecided = [];
for (const key of keys) {
  let yes = 0;
  let counted = 0;
  const parts = judges.map((m, k) => {
    const { answer, why } = m.get(key);
    const w = why ? `(${maskText(why)})` : '';
    if (answer === 'はい' || answer === 'いいえ') { counted++; if (answer === 'はい') yes++; return `判定者 ${k + 1}: ${answer}${w}`; }
    if (answer === '決まらない') { undecided.push({ judge: k + 1, key }); return `判定者 ${k + 1}: 決まらない${w}`; }
    return `判定者 ${k + 1}: 数えない`;
  });
  // 同数は、はいの数の 2 倍が人数か、数えた答えが 2 つより少ない件とする(1 つの判定で多数を決めないため)。
  const tie = counted < 2 || yes * 2 === counted;
  const result = tie ? (added ? '判定が割れたまま' : '判定者を 1 人追加する') : yes * 2 > counted ? 'はい' : 'いいえ';
  if (tie) tieKeys.push(key);
  else if (result === 'はい') yesKeys.push(key);
  console.log(maskText(`${key}: 多数 ${result}(はいの数/人数 ${yes}/${counted})。${parts.join('、')}`));
}
console.log(maskText(`多数が「はい」: ${yesKeys.join('、') || 'なし'}`));
console.log(maskText(`同数: ${tieKeys.join('、') || 'なし'}`));
// 「決まらない」を返した判定者を、判定者の番号ごとに、その件を添えて出す。
const byJudge = new Map();
for (const { judge, key } of undecided) byJudge.set(judge, [...(byJudge.get(judge) ?? []), key]);
const undecidedList = [...byJudge].map(([j, ks]) => `判定者 ${j}(${ks.join('、')})`).join('、');
console.log(maskText(`「決まらない」を返した判定者: ${undecidedList || 'なし'}`));
// 「決まらない」を返した判定者がいるときは、その判定者と件の一覧で、中止の表示の 2 行を埋める。同数の件だけのとき(終了コード 1)は中止しない。
if (undecided.length) {
  if (mode === 'url') abort(5, `URL の判定者が、答え「決まらない」を返した(${undecidedList})。`, '判定者の根拠が指すテストのファイルと `lib/` の部品の行を見て、画面を開く呼び出しが開く URL を、ファイルから読み取れる形に直してから、もう一度依頼する。');
  abort(5, `判定者が、答え「決まらない」を返した(${undecidedList})。`, '判定者の根拠が指すテストベースとアプリのコードを見て、テストケースの期待結果を designing-black-box-test-cases で直すか、アプリの担当者に確かめてから、もう一度依頼する。');
}
process.exit(tieKeys.length ? 1 : 0);
