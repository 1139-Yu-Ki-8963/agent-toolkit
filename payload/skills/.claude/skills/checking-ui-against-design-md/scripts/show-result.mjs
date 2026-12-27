#!/usr/bin/env node
// 目的: 調べ終わりの文(最初の突き合わせの指摘が 1 件以上のとき、0 件のとき、調べ直しのとき)を作って標準出力に出す。表示の行の決まりは assets/手順の進め方/調べ終わりの文の表示.md
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json と 画面の権限.json(あるとき)、最初の突き合わせでは <結果のフォルダ>/指摘の一覧.json、調べ直しでは <書く先のフォルダ>/調べ直しの結果.json
// 書くもの: なし(標準出力に調べ終わりの文。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は文を出した。1 は一覧のファイルを読めない。2 は呼び出しの誤りか、確定した入力を読めないか、想定外の誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEW_FIXED, NEW_OTHER, OTHER, SELECTABLE_LABELS, listView } from './list-sarif.mjs';
import { inline } from './list-report.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Stop(1, `${file} を読めない。`, 'step 8-1 から 8-5 で一覧のファイルを書いたかを確かめてから、もう一度依頼する。');
  }
};
const join = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');

// 決めてもらう指摘(選べる表示で、直し方の案が 2 つ以上ある指摘)の、通し番号、案の一覧、勧める案と理由を、一覧の JSON から読む。
export function decisions(list) {
  return list.filter((f) => f.decision_needed === true && SELECTABLE_LABELS.has(f.display)).map((f) => ({
    number: f.number,
    // 案の中の改行で、1 件 1 行の表示が崩れないように、改行を空白にする
    options: (Array.isArray(f.fix_after) ? f.fix_after : [f.fix_after]).map((o, i) => [i + 1, inline(String(o).replace(/\s*\r?\n\s*/g, ' ').trim())]),
    recommended: f.recommended ?? null,
    reason: (f.recommend_reason ?? '').trim(),
  }));
}

const place = (f) => (f.file ? `${f.file}:${f.line}` : `${f.url || ''}`);

export function render(input, list, props, unsure = []) {
  // 利用者を決められなかった画面は、順に開いた利用者の写真で調べたので、人が確かめられるように画面のパスを出す。
  const unsureLine = unsure.length > 0 ? [`利用者を決められず、ログインできる利用者を順に開いた画面: ${unsure.join('、')}`] : [];
  // 一覧のファイルは、人が読んで直す指摘を選べる HTML とする。
  const htmlPath = input.調べ直しか === '調べ直し' ? path.posix.join(input.書く先のフォルダ, '調べ直しの結果.html') : path.posix.join(input.結果のフォルダ, '指摘の一覧.html');
  const noCode = props.直し方の案を出せなかった箇所.length;
  const shape = props['DESIGN.md の形に合わない点'].length;
  const ask = '直すときは、指摘の一覧の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」のように書いてください。';
  if (input.調べ直しか === '調べ直し') {
    const nums = (label) => list.filter((f) => f.display === label).map((f) => f.number);
    const added = list.filter((f) => f.display === NEW_FIXED || f.display === NEW_OTHER);
    const rest = list.filter((f) => f.display === '残っている');
    // 新しく出た指摘は、直しで書き換えた行(表示が「${NEW_FIXED}」)を先に、書き換えていない行をあとに、2 種類の行で出す。
    const addedLines = (label, xs) => (xs.length > 0 ? xs.map((f) => `${label}: ${f.number}. ${place(f)} ${f.problem}`) : [`${label}: なし`]);
    return [
      `調べ直しました。結果の HTML: ${htmlPath}`,
      `直った: ${join(nums('直った'))}`,
      `直ったに入れなかった: 範囲の外 ${join(nums('範囲の外'))}、直さないと決めた ${join(nums('直さないと決めた'))}、規則が消えた ${join(nums('規則が消えた'))}`,
      `${OTHER}: ${join(nums(OTHER))}`,
      ...addedLines(NEW_FIXED, added.filter((f) => f.display === NEW_FIXED)),
      ...addedLines(NEW_OTHER, added.filter((f) => f.display === NEW_OTHER)),
      `残り: ${rest.length + added.length} 件`,
      ...unsureLine,
      '続けて直すときは、調べ直しの結果の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」でできた文をチャットに貼るか、番号を書いてください。',
    ].join('\n');
  }
  const items = list.filter((f) => SELECTABLE_LABELS.has(f.display));
  if (items.length === 0) {
    return [
      `調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。一覧のファイル: ${htmlPath}`,
      `直し方の案を出せなかった箇所: ${noCode} 件`,
      `DESIGN.md の形に合わない点: ${shape} 件`,
      ...unsureLine,
    ].join('\n');
  }
  const out = [`調べ終わりました。指摘は ${items.length} 件です。一覧のファイル: ${htmlPath}`];
  for (const w of ['直す', 'できれば直す']) {
    const xs = items.filter((f) => f.weight === w);
    out.push(`${w}(${xs.length} 件)`);
    for (const f of xs) out.push(`${f.number}. ${place(f)} ${f.problem}`);
  }
  out.push('決めてもらうこと');
  for (const d of decisions(list)) {
    const opts = d.options.map(([n, t]) => `案 ${n}: ${t}。`).join('');
    out.push(`${d.number}. ${opts}おすすめ: 案 ${d.recommended ?? 'なし'}(${d.reason})`);
  }
  out.push(`画面で確かめていない規則: ${props.画面で確かめていない規則.length} 件`);
  out.push(`直し方の案を出せなかった箇所: ${noCode} 件`);
  out.push(`DESIGN.md の形に合わない点: ${shape} 件`);
  out.push(...unsureLine);
  out.push(ask);
  return out.join('\n');
}

function main(argv) {
  try {
    const [tmp, ...rest] = argv;
    if (!tmp || rest.length > 0) throw new Stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    let input;
    try {
      input = JSON.parse(fs.readFileSync(path.join(tmp, '確定した入力.json'), 'utf8'));
    } catch {
      throw new Stop(2, `${tmp}/確定した入力.json を読めない。`, 'step 2-4 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。');
    }
    const re = input.調べ直しか === '調べ直し';
    const dir = re ? input.書く先のフォルダ : input.結果のフォルダ;
    const sarif = readJson(path.join(dir, re ? '調べ直しの結果.json' : '指摘の一覧.json'));
    const run = sarif?.runs?.[0];
    if (!run || !Array.isArray(run.results) || !run.properties) throw new Stop(1, `${dir} の一覧の JSON が SARIF の形(runs[0].results と runs[0].properties)でない。`, 'step 8-1 で一覧の JSON を書いたかを確かめてから、もう一度依頼する。');
    // 画面の権限のファイルは、画面のパスがある依頼だけが持つ。
    const access = path.join(tmp, '画面の権限.json');
    const unsure = fs.existsSync(access) ? (readJson(access).決まらない画面 ?? []).map((s) => s.画面のパス) : [];
    process.stdout.write(render(input, listView(sarif), run.properties, unsure) + '\n');
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) e = new Stop(2, `show-result.mjs で想定外の誤りが起きた(${e?.message ?? e})。`, '一覧の JSON と確定した入力.json の中身を確かめてから、もう一度実行する。');
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
