#!/usr/bin/env node
// 目的: report-broken-links.mjs が、壊れたリンクだけを文書のパスと行の番号と理由とともに出し、引数の誤りで 2、調べられないときに 5 で終わるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'report-broken-links.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'report-broken-links-'));
const run = (cwd, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
let made = 0;
// 名前と中身の組から、場面ごとのフォルダを作る
const folder = (files) => {
  const dir = path.join(tmp, `場面${made += 1}`);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
};
// 文書 1 つの場面で、壊れたリンクの「行の番号 リンク先 理由」の一覧と、4 つの数を返す
const check = (files, place = '.') => {
  const result = run(folder(files), place);
  assert.equal(result.status, 0, result.stderr);
  // 一覧の全文から、4 つの数と、塊ごとの値だけを取り出して比べる
  const counts = [...result.stdout.matchAll(/^- (?:調べた|壊れた|調べなかった)[^:]*: (\d+) 件/gm)].map((m) => Number(m[1]));
  const broken = [...result.stdout.matchAll(/^\*\*\d+\. (.*) の (\d+) 行目\*\*\n- リンク: (.*)\n- リンク先: (.*)\n- 壊れた理由: (.*)$/gm)].map((m) => m.slice(1));
  return { out: result.stdout, counts, broken };
};
const reasons = (text, others = {}) => check({ 'a.md': text, ...others }, 'a.md').broken.map(([, line, , target, reason]) => `${line} ${target} ${reason}`);
const NO_FILE = 'リンク先のファイルがない';
const NO_HEADING = 'リンク先の見出しがない';

try {
  // 一覧の全文: 見出し、4 つの数、壊れたリンクごとの塊
  const sample = {
    'docs/手順.md': '# 手順\n\n[設定](設定.md)と[古い設定](古い設定.md)。\n[保存先](設定.md#保存先)と[通知](設定.md#通知)。\n[用語](https://example.com/words)\n',
    'docs/設定.md': '# 設定\n\n## 保存先\n\n[手順](手順.md)\n',
    'docs/メモ.txt': '[なし](なし.md)\n',
  };
  const whole = check(sample, 'docs/');
  assert.equal(whole.out, [
    '**壊れたリンクの一覧**', '- 調べた文書: 2 件', '- 調べたリンク: 5 件', '- 壊れたリンク: 2 件',
    '- 調べなかったリンク: 1 件(Web のアドレス、メールの宛先、/ で始まるパス)', '',
    '**1. docs/手順.md の 3 行目**', '- リンク: `[古い設定](古い設定.md)`', '- リンク先: `docs/古い設定.md`', `- 壊れた理由: ${NO_FILE}`, '',
    '**2. docs/手順.md の 4 行目**', '- リンク: `[通知](設定.md#通知)`', '- リンク先: `docs/設定.md#通知`', `- 壊れた理由: ${NO_HEADING}`, '',
  ].join('\n'), '一覧の全文が決まった形になる');
  assert.match(check(sample, 'docs/設定.md').out, /- 壊れたリンク: 0 件\n.*\n\n壊れたリンクはありません。\n$/, '0 件のときは文だけを出す');

  // 読むだけで、2 回流しても同じ一覧になる
  const twice = folder(sample);
  const before = fs.readFileSync(path.join(twice, 'docs/手順.md'));
  assert.equal(run(twice, 'docs').stdout, run(twice, 'docs').stdout, '同じ文書から同じ一覧ができる');
  assert.deepEqual(fs.readFileSync(path.join(twice, 'docs/手順.md')), before, '文書の中身が変わらない');

  // 集める文書: 下の階層と .markdown を含め、. で始まるフォルダと node_modules を除く
  const many = check({ 'b.md': '', 'a/c.markdown': '[x](no.md)', 'a/d.MD': '', '.git/e.md': '[x](no.md)', 'node_modules/f/g.md': '[x](no.md)' });
  assert.deepEqual([many.counts[0], many.broken.map((b) => b[0])], [3, ['a/c.markdown']], '集める文書の範囲');

  // リンクの形ごとに、壊れているものを見つける
  assert.deepEqual(reasons([
    '![図](no.png)', '[参照][ref]', '[ref][]', '[ref]', '<a href="no.html">x</a>', "<img alt='a > b' src='no.jpg'>",
    '[![図](no2.png)](no2.md)', '[題](no3.md "題の文")', '[空白](<no 4.md>)', '[括弧](no(5).md)', '[空]()', '[a\\]b](no6.md)', '', '[ref]: no-ref.md "題"',
  ].join('\n')), [
    `1 \`no.png\` ${NO_FILE}`, `2 \`no-ref.md\` ${NO_FILE}`, `3 \`no-ref.md\` ${NO_FILE}`, `4 \`no-ref.md\` ${NO_FILE}`, `5 \`no.html\` ${NO_FILE}`, `6 \`no.jpg\` ${NO_FILE}`,
    `7 \`no2.md\` ${NO_FILE}`, `7 \`no2.png\` ${NO_FILE}`, `8 \`no3.md\` ${NO_FILE}`, `9 \`no 4.md\` ${NO_FILE}`, `10 \`no(5).md\` ${NO_FILE}`, `11 なし ${NO_FILE}(リンク先が空)`, `12 \`no6.md\` ${NO_FILE}`,
  ], 'リンクの形');
  assert.deepEqual(reasons('[`設定` の書き方][`k`]\n\n[`k`]:\n  no.md\n'), [`1 \`no.md\` ${NO_FILE}`], '名前にコードを含む参照と、次の行のリンク先');

  // リンクとして数えない場所
  assert.deepEqual(check({ 'a.md': [
    '---', 'title: "[x](no.md)"', '---', '', '```md', '[x](no.md)', '```', '~~~~', '[x](no.md)', '~~~', '~~~~', '',
    '    [x](no.md)', '', '`[x](no.md)` と `` ` [x](no.md) ``', '<!-- [x](no.md)', '[x](no.md) -->', '\\[x](no.md) と [x] と [^1] と [未定義][y]', '', '- 項目', '', '  ```', '  [x](no.md)', '  ```',
  ].join('\n') }).counts, [1, 0, 0, 0], 'コード、コメント、設定の欄、定義のない名前は数えない');
  assert.deepEqual(reasons('- 閉じない ` の記号\n- `コード` と [x](no.md)\n\n- 項目\n\n    [y](no2.md)\n'), [`2 \`no.md\` ${NO_FILE}`, `6 \`no2.md\` ${NO_FILE}`], '閉じない記号と、箇条書きの続きの字下げ');

  // 調べないリンク
  assert.deepEqual(check({ 'a.md': '[a](https://example.com/a) [b](mailto:user) [c](/docs/a.md) [d](//example.com) ![e](data:image/png;base64,AA) [f](#a)\n# a\n' }).counts, [1, 1, 0, 5], '文書の外を指すリンク');

  // リンク先のファイルとフォルダ
  assert.deepEqual(reasons('[a](設定%20表.md) [b](sub/) [c](./sub/../a.md) [d](図.png#x) [e](Sub/b.md) [f](a.md?plain=1#L10) [g](100%25.md) [h](sub/b.md/c.md)', {
    '設定 表.md': '', 'sub/b.md': '', '図.png': '', '100%.md': '',
  }), [`1 \`Sub/b.md\` ${NO_FILE}`, `1 \`sub/b.md/c.md\` ${NO_FILE}`], '符号の文字、フォルダ、上の階層、大文字と小文字の違い');
  assert.deepEqual(reasons('[a](ガイド.md)'.normalize('NFC'), { [`${'ガイド'.normalize('NFD')}.md`]: '' }), [], '濁点の持ち方の違う名前');

  // 見出しの名前
  const headings = [
    '# Hello, World!', '## `code` の **強調** と [リンク](https://example.com/a)', '## 同じ', '## 同じ', '## snake_case と _斜体_ ##', '下線の', '見出し', '====', '', '> ## 引用の中', '',
    '- 箇条書き', '---', '', '<a id="目印"></a>', '<a name=\'名札\'></a>', '```', '# コードの中', '```', '## A  B', '## f(): P<A | B>', '## 1. 準備(任意)', '## ![図](図.png) 絵', '本文', '***', '# <!-- 注 -->終わり',
  ].join('\n');
  const names = ['', 'top', 'hello-world', 'code-の-強調-と-リンク', '同じ', '同じ-1', 'snake_case-と-斜体', '下線の見出し', '引用の中', '目印', '名札', 'a--b', 'f-pa--b', '1-準備任意', '絵', '終わり'];
  assert.deepEqual(reasons(`${names.map((n) => `[x](h.md#${n})`).join('\n')}\n[y](h.md#${encodeURIComponent('同じ')})`, { 'h.md': headings }), [], '見出しの名前');
  assert.deepEqual(reasons('[x](h.md#同じ-2)\n[x](h.md#コードの中)\n[x](h.md#Hello-World)\n[x](h.md#箇条書き)\n[x](#ない)', { 'h.md': headings }), [
    `1 \`h.md#同じ-2\` ${NO_HEADING}`, `2 \`h.md#コードの中\` ${NO_HEADING}`, `3 \`h.md#Hello-World\` ${NO_HEADING}`, `4 \`h.md#箇条書き\` ${NO_HEADING}`, `5 \`a.md#ない\` ${NO_HEADING}`,
  ], '見出しの名前と違うとき');

  // BOM と CRLF の文書、` を含むリンク、行をまたぐリンク
  assert.deepEqual(reasons('\uFEFF# 題\r\n\r\n[x](#題)\r\n[y](no.md)\r\n'), [`4 \`no.md\` ${NO_FILE}`], 'BOM と CRLF');
  assert.deepEqual(check({ 'a.md': '前の行\n[`a`\nb](no.md)\n' }).broken[0].slice(1, 3), ['2', '`` [`a` b](no.md) ``'], '行をまたぐリンクと ` を含むリンク');

  // 調べられないとき
  const empty = folder({ 'メモ.txt': 'x' });
  for (const [args, status, reason] of [
    [['ない'], 5, '理由: 調べる場所 ない がない。'], [['メモ.txt'], 5, '理由: 調べる場所 メモ.txt は、拡張子が .md か .markdown の文書でない。'],
    [['.'], 5, '理由: 調べる場所 . に、拡張子が .md か .markdown の文書がない。'], [[], 2, '理由: '], [['a', 'b'], 2, '理由: '], [[' '], 2, '理由: '],
  ]) {
    const result = run(empty, ...args);
    assert.equal(result.status, status, `引数 ${JSON.stringify(args)} の終了コード`);
    assert.equal(result.stdout, '', `引数 ${JSON.stringify(args)} では一覧を出さない`);
    assert.ok(result.stderr.startsWith(reason) && result.stderr.includes('\nユーザーが次にすること: '), result.stderr);
  }
  console.log('report-broken-links.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
