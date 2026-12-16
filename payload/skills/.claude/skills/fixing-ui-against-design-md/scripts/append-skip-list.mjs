#!/usr/bin/env node
// 目的: 直しの案の JSON の skip_rows のうち exists が false の行を、直さないと決めた箇所の一覧の表の末尾に追加する。一覧のファイルがないときは、雛形に行を入れたファイルを作る(step 3-5)
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json の project と skip_rows、<project>/ui-check-results/直さないと決めた箇所の一覧.md(あるとき)、このスクリプトの 1 つ上の references/直し方の決まりと書く形.md の「直さないと決めた箇所の一覧の雛形」の章の最初の markdown のコードブロック(一覧のファイルがないときだけ)
// 書くもの: 追加する行が 1 件以上のときだけ、<project>/ui-check-results/直さないと決めた箇所の一覧.md(フォルダがなければ作る)。標準出力に「書いた: <パス>」か「書かなかった: 追加する行が 0 件」の 1 行。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いたか、追加する行が 0 件。1 は既にある一覧が列「引用」「規則の観点」「理由」の表を持たないか、一覧を書けない。2 は呼び出しの誤りか、直しの案の JSON か雛形を読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'append-skip-list.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/append-skip-list.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const planPath = path.join(argv[0], '直しの案.json');
let plan;
try { plan = JSON.parse(fs.readFileSync(planPath, 'utf8')); } catch { stop(2, `${planPath} を読めないか、JSON として読めない。`, 'step 3-2 から、もう一度返事をする。'); }
if (typeof plan?.project !== 'string' || plan.project === '' || !Array.isArray(plan.skip_rows)) stop(2, `${planPath} が project と skip_rows を持たない。`, 'step 3-2 から、もう一度返事をする。');

const rows = plan.skip_rows.filter((r) => r && r.exists === false);
if (rows.length === 0) { console.log('書かなかった: 追加する行が 0 件'); process.exit(0); }
// 引用と規則の観点と理由は、表の 1 行に書くので、改行を 1 つの空白にする。引用は、checking-ui-against-design-md が表のセルとして読むので、縦棒を \| にしてバッククォートで囲む
const oneLine = (v) => String(v).replace(/\r?\n/g, ' ');
const line = (r) => `| \`${oneLine(r.quote).replace(/\|/g, '\\|')}\` | ${oneLine(r.viewpoint)} | ${oneLine(r.reason)} |`;
const target = path.join(plan.project, 'ui-check-results', '直さないと決めた箇所の一覧.md');
const isHead = (l) => /^\|\s*引用\s*\|\s*規則の観点\s*\|\s*理由\s*\|\s*$/.test(l.trim());

let body;
if (fs.existsSync(target)) {
  let text;
  try { text = fs.readFileSync(target, 'utf8'); } catch { stop(1, `${target} を読めない。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
  const lines = text.split('\n');
  const h = lines.findIndex(isHead);
  if (h < 0) stop(1, `${target} が、列「引用」「規則の観点」「理由」の表を持たない。`, `${target} の表を確かめてから、もう一度返事をする。`);
  // 表の末尾は、見出しの行から続く「|」で始まる行の最後の行とする
  let end = h;
  while (end + 1 < lines.length && lines[end + 1].trim().startsWith('|')) end++;
  lines.splice(end + 1, 0, ...rows.map(line));
  body = lines.join('\n');
} else {
  // 一覧の形は、リファレンスの雛形の章の 1 か所だけに置き、ここでは、その章のコードブロックから例の行を除いて使う
  const refPath = path.join(HERE, '..', 'references', '直し方の決まりと書く形.md');
  let ref;
  try { ref = fs.readFileSync(refPath, 'utf8'); } catch { stop(2, `${refPath} を読めない。`, 'スキルのフォルダにこのファイルがあるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。'); }
  const chapter = ref.split(/^## /m).find((c) => c.startsWith('直さないと決めた箇所の一覧の雛形'));
  const block = chapter && /```markdown\n([\s\S]*?)```/.exec(chapter);
  if (!block) stop(2, `${refPath} に「直さないと決めた箇所の一覧の雛形」の章の markdown のコードブロックがない。`, 'スキルを入れ直してから、もう一度実行する。');
  const head = block[1].split('\n').filter((l) => !/^\|\s*`<引用>`/.test(l)).join('\n').replace(/\n+$/, '\n');
  body = head + rows.map(line).join('\n') + '\n';
}
try { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, body); } catch { stop(1, `${target} を書けない。`, 'フォルダの権限を確かめてから、もう一度返事をする。'); }
console.log(`書いた: ${target}`);
