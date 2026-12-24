#!/usr/bin/env node
// 目的: リファレンス references/テストの実行の仕方.md の「実行役への指示文」か「判定者への指示文」の章の「指示」のコードブロックの空欄を埋め、その章の「サブエージェントが返す書式」のコードブロックを続けた委任の指示文を、一時フォルダに書く
// 引数: runner "<一時フォルダのパス>"(実行の一覧の 1 件ごとの実行役への指示文) | judge "<一時フォルダのパス>"(判定者 2 体への指示文) | third "<一時フォルダのパス>"(判定の結果.json の割れた組だけの、3 体目の判定者への指示文)
// 読むもの: このスクリプトのスキルの references/テストの実行の仕方.md、<一時フォルダのパス>/テスト計画書の内容.json と 実行の一覧.json(third は 判定の結果.json も)。judge と third は、同じスキルの list-judge-cases.mjs を子のプロセスで実行して、判定するケースと実行の組を得る
// 書くもの: runner は <一時フォルダのパス>/実行役への指示文/<シナリオの番号>-<何回目か>.md。judge は <一時フォルダのパス>/判定者への指示文.md(組が 0 件のときは、代わりに <一時フォルダのパス>/判定者の返り値-1.json と -2.json に「[]」)。third は <一時フォルダのパス>/3 体目の判定者への指示文.md。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。3 は runner で実行の一覧が 0 件か、judge で判定する組が 0 件(指示文は書かない)。1 は中止(リファレンスを読めない、組の一覧を作れない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sections } from './read-test-plan.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, '..', 'references', 'テストの実行の仕方.md');
const [mode, tmp] = process.argv.slice(2);
if (!['runner', 'judge', 'third'].includes(mode) || !tmp || !fs.existsSync(path.join(tmp, '実行の一覧.json'))) {
  process.stderr.write('呼び出しの誤り: node scripts/make-prompts.mjs <runner か judge か third> "<一時フォルダのパス>" の形で、実行の一覧.json がある一時フォルダを渡して実行してください。\n');
  process.exit(2);
}
const stop = (reason, todo) => {
  process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${todo}\n`);
  process.exit(1);
};
const read = (name) => JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8'));
const plan = read('テスト計画書の内容.json');
const list = read('実行の一覧.json');
// 作業フォルダが違うサブエージェントも相対パスを読めるように、指示文に絶対パスを書く
const base = { 基準のフォルダ: process.cwd(), 実行日時のフォルダ: path.resolve(list.実行日時のフォルダ) };

// 章の中の「<名前>:」の行の次のコードブロックの中身
function chapter(name) {
  let text;
  try {
    text = fs.readFileSync(REF, 'utf8');
  } catch {
    stop(`${REF} を読めない。`, `スキルのフォルダに ${REF} があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。`);
  }
  // 返す書式のコードブロックの中の「## 」の行を章の見出しと読まないように、囲みを見て章を分ける
  const body = (sections(text.split(/\r?\n/), 2).get(name) ?? []).join('\n');
  const block = (label) => {
    const m = new RegExp(`^${label}:\\s*\\n+(\`{3,})[^\\n]*\\n([\\s\\S]*?)\\n\\1\\s*$`, 'm').exec(body);
    if (!m) stop(`${REF} の「${name}」の章に「${label}:」のコードブロックがない。`, 'スキルを入れ直してから、もう一度実行する。');
    return m[2];
  };
  return { 指示: block('指示'), 書式: block('サブエージェントが返す書式') };
}
// 空欄の行の字下げで、2 行目からの行も字下げする
const fill = (text, values) => text.replace(/^([ \t]*)(.*?)<([^<>]+)>/gm, (all, indent, before, key) => {
  if (!Object.hasOwn(values, key)) return all;
  return indent + before + String(values[key]).split('\n').join(`\n${indent}`);
}).replace(/<([^<>\n]+)>/g, (all, key) => (Object.hasOwn(values, key) ? values[key] : all));
const compose = (c, values) => `${fill(c.指示, values)}\n\nサブエージェントが返す書式:\n\n\`\`\`text\n${c.書式}\n\`\`\`\n`;

// 回答の列から、その実行の回答の一覧を作る。「<n> 回目: <回答>。」の形は、何回目かと同じ回の回答だけを使う。
// 「答え方:」を持つ回答は 1 行のまま、ほかは読点で区切って 1 行に 1 つ並べる
function answers(column, nth) {
  let v = String(column ?? '').trim();
  const parts = [...v.matchAll(/(\d+) 回目: ([\s\S]*?)(?=。\s*\d+ 回目: |$)/g)];
  if (parts.length > 0) v = (parts.find((m) => Number(m[1]) === nth)?.[2] ?? 'なし').replace(/。$/, '').trim();
  if (v === '' || v === 'なし') return 'なし';
  return v.includes('答え方:') ? v : v.split('、').map((s) => s.trim()).filter(Boolean).join('\n');
}

function judgeLines(only) {
  const args = [path.join(HERE, 'list-judge-cases.mjs'), plan.テスト計画書のパス, list.実行日時のフォルダ, ...(only ? [only] : [])];
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  if (r.status !== 0) {
    const first = String(r.stderr || r.error?.message || '出力なし').split('\n')[0];
    stop(`${only ? '割れた組の一覧' : '判定するケースの一覧'}を作れない(${first})。`, 'テスト計画書のパスと実行日時のフォルダを確かめてから、もう一度実行する。');
  }
  return r.stdout.split('\n').filter(Boolean).join('\n');
}

if (mode === 'runner') {
  if (list.実行の一覧.length === 0) process.exit(3);
  const c = chapter('実行役への指示文');
  const dir = path.join(tmp, '実行役への指示文');
  fs.mkdirSync(dir, { recursive: true });
  for (const run of list.実行の一覧) {
    const row = plan.流す行.find((r) => r['シナリオの番号'] === run.シナリオ);
    fs.writeFileSync(path.join(dir, `${run.シナリオ}-${run.何回目}.md`), compose(c, {
      ...base,
      実行のフォルダ: run.実行のフォルダ,
      '写したスキルの SKILL.md のパス': `${run.実行のフォルダ}skills/${plan.テスト対象のスキルの名前}/SKILL.md`,
      依頼の文: row['依頼の文'],
      回答の一覧: answers(row['回答'], run.何回目),
    }));
  }
} else if (mode === 'judge') {
  const lines = judgeLines(null);
  if (lines === '') {
    // 判定する組がないときも、判定者の返り値のファイルを空の配列で残す
    for (const n of [1, 2]) fs.writeFileSync(path.join(tmp, `判定者の返り値-${n}.json`), '[]\n');
    process.exit(3);
  }
  fs.writeFileSync(path.join(tmp, '判定者への指示文.md'), compose(chapter('判定者への指示文'), { ...base, 判定するケースの一覧: lines }));
} else {
  const split = read('判定の結果.json').割れた組;
  fs.writeFileSync(path.join(tmp, '3 体目の判定者への指示文.md'), compose(chapter('判定者への指示文'), { ...base, 判定するケースの一覧: judgeLines(split.join('、')) }));
}
