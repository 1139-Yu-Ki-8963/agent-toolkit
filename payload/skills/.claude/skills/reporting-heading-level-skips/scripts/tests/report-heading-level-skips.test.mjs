#!/usr/bin/env node
// 目的: report-heading-level-skips.mjs の終了コードと出力を確かめる
// 引数: なし
// 読むもの: テストが作る一時フォルダ
// 書くもの: 一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../report-heading-level-skips.mjs', import.meta.url));
const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'report-heading-level-skips-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const write = (name, text) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
// 1 つの文書を書いて流し、見出しの数と、飛びの「行: 前のレベル>レベル」の並びを読む
const check = (label, text, count, skips) => {
  write('一件/文書.md', text);
  const r = run('一件/文書.md');
  assert.equal(r.status, 0, `${label}: ${r.stderr}`);
  assert.match(r.stdout, new RegExp(`- 調べた見出し: ${count} 件\n`), `${label}: 見出しの数\n${r.stdout}`);
  const found = [...r.stdout.matchAll(/の (\d+) 行目\*\*\n.*\n.*\n- 飛んだレベル: レベル (\d) の次がレベル (\d)/g)].map((m) => `${m[1]}: ${m[2]}>${m[3]}`);
  assert.deepEqual(found, skips, `${label}: 飛び\n${r.stdout}`);
};

// 正常な入力: フォルダの全文
write('手順書/手順.md', '# 作業の手順\n\n## 準備\n\n#### 道具をそろえる\n\n道具を並べる。\n\n## 実行\n\n~~~text\n###### 例の中の文字\n~~~\n');
write('手順書/下/設定.markdown', '# 設定\n\n## 保存先\n\n### 名前\n\n## 通知\n');
write('手順書/.隠し/a.md', '# a\n\n#### b\n');
write('手順書/node_modules/a.md', '# a\n\n#### b\n');
write('手順書/メモ.txt', '# a\n\n#### b\n');
const before = fs.readFileSync(path.join(dir, '手順書/手順.md'), 'utf8');
const all = run('手順書/');
assert.equal(all.status, 0, all.stderr);
assert.equal(all.stdout, '**見出しの階層の飛びの一覧**\n- 調べた文書: 2 件\n- 調べた見出し: 8 件\n- 見出しの階層の飛び: 1 件\n\n**1. 手順書/手順.md の 5 行目**\n- 見出し: `道具をそろえる`\n- 前の見出し: `準備`(3 行目)\n- 飛んだレベル: レベル 2 の次がレベル 4\n- 抜けているレベル: 3\n');
assert.equal(run('手順書/').stdout, all.stdout, '2 回流して同じ');
assert.equal(fs.readFileSync(path.join(dir, '手順書/手順.md'), 'utf8'), before, '文書が変わらない');
assert.match(run('手順書/下').stdout, /- 見出しの階層の飛び: 0 件\n\n見出しの階層の飛びはありません。\n$/);

// 数える見出しと、数えない見出し
check('空の文書', '', 0, []);
check('先頭の見出しは比べない', '#### 先頭\n\n# 次\n', 2, []);
check('浅くなる見出しは飛びでない', '# a\n## b\n### c\n#### d\n# e\n', 5, []);
check('2 つ以上の飛び', '# a\n### b\n###### c\n', 3, ['2: 1>3', '3: 3>6']);
check('# の後ろに空白がない', '# a\n####b\n#タグ\n', 1, []);
check('# が 7 つ', '# a\n####### b\n', 1, []);
check('文字のない見出し', '# a\n###\n', 2, ['2: 1>3']);
check('字下げ 3 つまで', '# a\n   ### b\n', 2, ['2: 1>3']);
check('逆斜線を付けた #', '# a\n\\### b\n', 1, []);
check('改行が CRLF で BOM がある', '\uFEFF# a\r\n\r\n### b\r\n', 2, ['3: 1>3']);
check('下線の見出し', '題\n===\n\n節\n---\n\n#### c\n', 3, ['7: 2>4']);
check('2 行の下線の見出しは、最初の行を指す', '### a\n\n一行目\n二行目\n===\n\n### c\n', 3, ['7: 1>3']);
check('区切りの線', '# a\n\n---\n\n### b\n', 2, ['5: 1>3']);
check('引用の外の線は下線でない', '# a\n\n> 文\n---\n\n### b\n', 2, ['6: 1>3']);
check('表の下の線は下線でない', '# a\n\n| 列 |\n|---|\n| 値 |\n---\n', 1, []);
check('リンク先の定義の下の線は下線でない', '# a\n\n[名]: https://example.com\n---\n', 1, []);
check('引用の中の見出し', '# a\n\n> ### b\n', 2, ['3: 1>3']);
check('箇条書きの中の見出し', '# a\n\n- ### b\n- 文\n\n  ##### c\n1. ## d\n', 4, ['3: 1>3', '6: 3>5']);
check('引用の中の箇条書きの見出し', '# a\n\n> - ### b\n', 2, ['3: 1>3']);
check('HTML のタグの見出し', '# a\n\n<h4>b</h4>\n', 1, []);
check('``` のコードブロック', '# a\n\n```sh\n### b\n~~~\n### c\n```\n\n## d\n', 2, []);
check('長い記号のコードブロック', '# a\n\n````md\n```\n### b\n```\n````\n', 1, []);
check('閉じていないコードブロック', '# a\n\n```\n### b\n', 1, []);
check('1 行で閉じるコード', '# a\n\n```文```\n### b\n', 2, ['4: 1>3']);
check('字下げのコードブロック', '# a\n\n    ### b\n\n\t### c\n', 1, []);
check('箇条書きの中のコードブロック', '# a\n\n- 文\n\n  ```\n### 外\n  ```\n', 2, ['6: 1>3']);
check('箇条書きの中の字下げのコードブロック', '# a\n\n- 文\n\n      ### b\n', 1, []);
check('引用の中のコードブロック', '# a\n\n> ```\n> ### b\n> ```\n\n### c\n', 2, ['7: 1>3']);
check('HTML のコメント', '# a\n\n<!--\n### b\n-->\n\n文 <!-- 途中\n### c\n-->\n\n<!-- 1 行 -->\n## d\n', 2, []);
check('コードに書いたコメントの始まり', '# a\n\n`<!--` と書く。\n\n### b\n', 2, ['5: 1>3']);
check('先頭の設定', '---\n# 設定の注\ntitle: 例\n---\n\n## a\n\n#### b\n', 2, ['8: 2>4']);
check('先頭の区切りの線', '---\n\n# a\n\n---\n\n### b\n', 2, ['7: 1>3']);
check('見出しの終わりの # と中の `', '# `a` の文 ##\n\n### b ###\n', 2, ['3: 1>3']);
assert.match(run('一件/文書.md').stdout, /- 見出し: `b`\n- 前の見出し: `` `a` の文 ``\(1 行目\)/);

// 調べられない入力: 理由と次にすることの 2 行を出して終わる
const stops = (label, r, reason) => {
  assert.equal(r.status, 1, label);
  assert.equal(r.stdout, '', `${label}: 標準出力は空`);
  assert.match(r.stderr, new RegExp(`^理由: .*${reason}.*。\nユーザーが次にすること: .+。\n$`), label);
};
stops('引数がない', run(), '引数が');
stops('引数が 2 つ', run('a', 'b'), '引数が');
stops('場所がない', run('ない/'), '調べる場所 ない/ がない');
stops('文書でない', run('手順書/メモ.txt'), '文書でない');
fs.mkdirSync(path.join(dir, '空'));
write('空/メモ.txt', 'x');
stops('文書が 0 件', run('空'), '文書がない');
// 管理者の権限でも読めない文書を作るために、自分自身を指すリンクを置く
fs.mkdirSync(path.join(dir, '読めない'));
fs.symlinkSync('a.md', path.join(dir, '読めない/a.md'));
stops('読めない文書', run('読めない'), 'を読めない');
console.log('report-heading-level-skips.test.mjs: すべて合格');
