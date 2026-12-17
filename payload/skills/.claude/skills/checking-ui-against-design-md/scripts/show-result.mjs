#!/usr/bin/env node
// 目的: 調べ終わりの文(最初の照合の指摘が 1 件以上のとき、0 件のとき、調べ直しのとき)を作って標準出力に出す。表示の行の決まりは assets/進め役/調べ終わりの文の表示.md
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/確定した入力.json、書いたあとの確かめ.json、最初の照合では <結果のフォルダ>/指摘の一覧.json と 指摘の一覧.md、調べ直しでは <書く先のフォルダ>/調べ直しの結果.json と 調べ直しの結果.md
// 書くもの: なし(標準出力に調べ終わりの文。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は文を出した。1 は一覧のファイルを読めない。2 は呼び出しの誤りか、確定した入力を読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NEW_FIXED, NEW_OTHER, OTHER, SELECTABLE_LABELS, listView } from './list-sarif.mjs';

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

// 一覧の Markdown の「## <章>」の下の「- 」の行を返す。章の下が「なし」だけなら 0 件とする。
export function chapterItems(md, name) {
  const lines = md.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at < 0) return [];
  const out = [];
  for (let i = at + 1; i < lines.length && !lines[i].startsWith('## '); i++) if (lines[i].startsWith('- ')) out.push(lines[i]);
  return out;
}

// 章「決めてもらうこと」の 1 件ごとに、通し番号、案の一覧、勧める案と理由を読む。
export function decisions(md) {
  const lines = md.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === '## 決めてもらうこと');
  const out = [];
  let cur = null;
  for (let i = at + 1; at >= 0 && i < lines.length && !lines[i].startsWith('## '); i++) {
    const l = lines[i];
    const h = l.match(/^\*\*(\d+)\. /);
    if (h) { cur = { number: h[1], options: [], recommended: null, reason: '' }; out.push(cur); continue; }
    if (!cur) continue;
    const o = l.match(/^- 案 (\d+): (.*)$/);
    if (o) cur.options.push([o[1], o[2]]);
    const r = l.match(/^- 勧める案と理由: 案 (\d+)。(.*)$/);
    if (r) { cur.recommended = r[1]; cur.reason = r[2].trim(); }
  }
  return out;
}

const place = (f) => (f.file ? `${f.file}:${f.line}` : `${f.url || ''}`);

export function render(input, list, md, check = null) {
  // 一覧のファイルは、人が読んで直す指摘を選べる HTML とする。
  const htmlPath = input.調べ直しか === '調べ直し' ? path.posix.join(input.書く先のフォルダ, '調べ直しの結果.html') : path.posix.join(input.結果のフォルダ, '指摘の一覧.html');
  const noCode = chapterItems(md, '直し方の案を出せなかった箇所').length;
  const shape = chapterItems(md, 'DESIGN.md の形に合わない点').length;
  // 禁止語の確かめを飛ばしたときは、飛ばしたことと理由の行を、結果の表示に出す
  const skipped = check && check.禁止語の確かめ === '飛ばした' ? [`禁止語の確かめ: 飛ばした(${check.理由})`] : [];
  const ask = '直すときは、指摘の一覧の HTML の「直す指摘を選ぶ」で選び、「選んだ結果を保存」で同じフォルダに保存してから「直して」と頼むか、「全部直して」「1、3 を直して。9 は案 2」「4 は直さない(理由)」のように書いてください。';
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
      ...skipped,
      '続けて直すときは、調べ直しの結果の HTML の「直す指摘を選ぶ」で選んで保存してから「直して」と頼むか、番号を書いてください。',
    ].join('\n');
  }
  const items = list.filter((f) => SELECTABLE_LABELS.has(f.display));
  if (items.length === 0) {
    return [
      `調べ終わりました。範囲の中に、DESIGN.md の規則に合わない箇所はありませんでした。一覧のファイル: ${htmlPath}`,
      `直し方の案を出せなかった箇所: ${noCode} 件`,
      `DESIGN.md の形に合わない点: ${shape} 件`,
      ...skipped,
    ].join('\n');
  }
  const out = [`調べ終わりました。指摘は ${items.length} 件です。一覧のファイル: ${htmlPath}`];
  for (const w of ['直す', 'できれば直す']) {
    const xs = items.filter((f) => f.weight === w);
    out.push(`${w}(${xs.length} 件)`);
    for (const f of xs) out.push(`${f.number}. ${place(f)} ${f.problem}`);
  }
  out.push('決めてもらうこと');
  for (const d of decisions(md)) {
    const opts = d.options.map(([n, t]) => `案 ${n}: ${t}。`).join('');
    out.push(`${d.number}. ${opts}おすすめ: 案 ${d.recommended ?? 'なし'}(${d.reason})`);
  }
  out.push(`画面で確かめていない規則: ${chapterItems(md, '画面で確かめていない規則').length} 件`);
  out.push(`直し方の案を出せなかった箇所: ${noCode} 件`);
  out.push(`DESIGN.md の形に合わない点: ${shape} 件`);
  out.push(...skipped);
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
      throw new Stop(2, `${tmp}/確定した入力.json を読めない。`, 'step 2-3 で確定した入力を書いた一時フォルダのパスを渡して、もう一度実行する。');
    }
    const re = input.調べ直しか === '調べ直し';
    const dir = re ? input.書く先のフォルダ : input.結果のフォルダ;
    const list = listView(readJson(path.join(dir, re ? '調べ直しの結果.json' : '指摘の一覧.json')));
    let md;
    try {
      md = fs.readFileSync(path.join(dir, re ? '調べ直しの結果.md' : '指摘の一覧.md'), 'utf8');
    } catch {
      throw new Stop(1, `${dir} の一覧の Markdown を読めない。`, 'step 8-4 で一覧の Markdown を書いたかを確かめてから、もう一度依頼する。');
    }
    const checkFile = path.join(tmp, '書いたあとの確かめ.json');
    const check = fs.existsSync(checkFile) ? readJson(checkFile) : null;
    process.stdout.write(render(input, list, md, check) + '\n');
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
