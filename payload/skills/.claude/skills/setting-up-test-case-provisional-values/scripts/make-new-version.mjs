#!/usr/bin/env node
// 目的: 決めた値の一覧の決めた値で、語「仮-<n>」を置き換え、前提条件の仮の番号を外し、節の決めた仮の行を書き換えた新しい版のテストケースの JSON を、一時フォルダの書く中身のフォルダに作る(step 7-1)
// 引数: "<テストケースの JSON>" "<一時フォルダ>" "<出力先のフォルダ>"
// 読むもの: <テストケースの JSON>、<一時フォルダ>/決めた値の一覧.json、<出力先のフォルダ> と <テストケースの JSON> があるフォルダの、テストケース-<工程>.json と テストケース-<工程>-<数字>.json のファイル名
// 書くもの: <一時フォルダ>/書く中身/テストケース-<工程>-<番号>.json。標準出力に新しい版のファイル名、書く先、書く一覧、置き換えた欄の件数を持つ JSON を 1 つ。止まるときは標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は新しい版を作った。1 は読めない、決めた仮が節にない、書けないのどれか。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};
const args = process.argv.slice(2);
if (args.length !== 3) stop(2, '引数が 3 個でない。', 'node "<SKILL.md があるフォルダ>/scripts/make-new-version.mjs" "<テストケースの JSON>" "<一時フォルダ>" "<出力先のフォルダ>" の形で、もう一度実行する。');
const [jsonPath, tmp, outDir] = args;
const readJson = (p, what) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return stop(1, `${what} ${p} を JSON として読めない(${e.code ?? e.message})。`, 'ファイルの場所と中身を確かめてから、もう一度実行する。');
  }
};
const data = readJson(jsonPath, 'テストケースの JSON');
const decided = readJson(path.join(tmp, '決めた値の一覧.json'), '決めた値の一覧')['決めた値'] ?? [];
const rows = data?.['節']?.['仮に決めた点'];
if (!Array.isArray(rows)) stop(1, 'テストケースの JSON に 節.仮に決めた点 がない。', 'テストケースの JSON の形を確かめてから、もう一度実行する。');

let replaced = 0;
const TAIL = '(テストのために決めた値)';
const wordOf = (n) => new RegExp(`仮-${n}(?!\\d)`, 'g');
const replaceWord = (text, d) => {
  if (typeof text !== 'string') return text;
  return text.replace(wordOf(d['仮の番号']), () => { replaced += 1; return `${d['決めた値']}${TAIL}`; });
};

for (const d of decided) {
  const row = rows.find((r) => r['番号'] === d['仮の番号']);
  if (!row) stop(1, `決めた値の仮の番号 ${d['仮の番号']} が、節.仮に決めた点 にない。`, '決めた値の一覧と、テストケースの JSON の節の仮の番号を確かめてから、もう一度実行する。');
}
for (const tc of data['テストケース'] ?? []) {
  for (const d of decided) {
    const n = d['仮の番号'];
    const pre = tc['前提条件'] ?? {};
    for (const key of Object.keys(pre)) {
      const part = pre[key];
      if (!part || typeof part !== 'object') continue;
      for (const f of Object.keys(part)) if (typeof part[f] === 'string') part[f] = replaceWord(part[f], d);
      if (Array.isArray(part['仮の番号']) && part['仮の番号'].includes(n)) {
        part['仮の番号'] = part['仮の番号'].filter((x) => x !== n);
        if (key === '開始する画面' && part['URL'] === '' && part['仮の番号'].length === 0) { part['URL'] = d['決めた値']; replaced += 1; }
      }
    }
    tc['準備'] = replaceWord(tc['準備'], d);
    for (const s of tc['手順'] ?? []) { s['手順'] = replaceWord(s['手順'], d); s['期待結果'] = replaceWord(s['期待結果'], d); }
  }
}
for (const d of decided) {
  const row = rows.find((r) => r['番号'] === d['仮の番号']);
  if (typeof row['仮に決めた中身'] === 'string' && row['仮に決めた中身'].startsWith('決めた: ')) continue;
  row['仮に決めた中身'] = `決めた: ${d['決めた値']}(決めた人: ${d['決めた人']}、決めた日: ${d['決めた日']}。テストのために決めた値)`;
}

// 新しい版の番号: 同じ工程の番号なしのファイルを 1 として数え、最大の番号の次にする。結果入りは数えない。
const stage = data['工程'];
const own = new RegExp(`^テストケース-${stage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-(\\d+))?\\.json$`);
let max = 0;
for (const dir of new Set([outDir, path.dirname(jsonPath)])) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { /* ないフォルダは数えない */ }
  for (const name of names) {
    const m = own.exec(name);
    if (m) max = Math.max(max, m[1] ? Number(m[1]) : 1);
  }
}
const name = `テストケース-${stage}-${max + 1}.json`;
const draft = path.join(tmp, '書く中身', name);
try {
  fs.mkdirSync(path.dirname(draft), { recursive: true });
  fs.writeFileSync(draft, `${JSON.stringify(data, null, 2)}\n`);
} catch (e) {
  stop(1, `${draft} を書けない(${e.code ?? e.message})。`, '一時フォルダの権限を確かめてから、もう一度実行する。');
}
const target = `${outDir.replace(/\/$/, '')}/${name}`;
console.log(JSON.stringify({ '新しい版のファイル名': name, '書く先': target, '書く一覧': [{ '書く先': target, '一時フォルダの中のパス': draft.split(path.sep).join('/') }], '置き換えた欄の件数': replaced }));
