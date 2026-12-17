#!/usr/bin/env node
// 目的: make-check-prompt.mjs が、標準入力の前の回の保留の一覧をファイルに書き、対象のファイルの一覧と前の回の保留の一覧を空欄に書き込み、返す書式の章を続けた指示文を出して 0 で終わるかと、値のファイルがないか形が違うときと、前の回の保留の一覧のファイルを書けないときに 1、引数の誤りで 2 で終わるかを確かめる
// 引数: なし
// 読むもの: 1 つ上の make-check-prompt.mjs と、2 つ上の references/検証の指示文.md
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-check-prompt.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-check-prompt-')));
const run = (input, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', input });
const w = (name, body) => fs.writeFileSync(path.join(tmp, name), body);
try {
  w('手順の進め方の値.json', JSON.stringify({ 対象のファイルの一覧: ['/srv/skills/x/SKILL.md', '/srv/skills/x/references/全スキル共通の決まり.md'] }));
  const heldRow = '| 規則「結果の形」 | /srv/skills/x/SKILL.md:20 | 誤検知 |\n';
  const r = run(heldRow, tmp);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout;
  assert.ok(out.startsWith('検証者は、これから渡すスキルを初めて読みます。'), '指示文のコードブロックの中身から始まる');
  assert.ok(out.includes('\n   /srv/skills/x/SKILL.md\n   /srv/skills/x/references/全スキル共通の決まり.md\n'), '対象のファイルのパスを、空欄の字下げで 1 行に 1 つ書き込む');
  assert.ok(out.includes('\n   | 規則「結果の形」 | /srv/skills/x/SKILL.md:20 | 誤検知 |\n'), '前の回の保留の一覧を書き込む');
  assert.equal(fs.readFileSync(path.join(tmp, '前の回の保留の一覧.md'), 'utf8'), heldRow, '標準入力の前の回の保留の一覧を、そのままファイルに書く');
  assert.ok(!out.includes('<対象のファイルのパスの一覧(1 行に 1 つ)>') && !out.includes('<前の回の保留の一覧>'), '空欄が残らない');
  assert.ok(out.includes('\n## サブエージェントが返す書式\n'), '返す書式の章を後ろに続ける');
  assert.ok(out.trimEnd().endsWith('規約集なし\n```'), '返す書式の章の終わりまで続ける');

  assert.ok(run('なし\n', tmp).stdout.includes('\n   なし\n'), '保留がないときは「なし」を書き込む');
  assert.ok(run('', tmp).stdout.includes('\n   なし\n'), '標準入力が空のときは「なし」を書き込む');

  w('手順の進め方の値.json', JSON.stringify({ 対象のファイルの一覧: [] }));
  const empty = run('なし\n', tmp);
  assert.equal(empty.status, 1, '対象のファイルの一覧が 0 件のときは 1');
  assert.match(empty.stderr, /^理由: .*\nユーザーが次にすること: /);
  w('手順の進め方の値.json', JSON.stringify({ 対象のファイルの一覧: ['/srv/skills/x/SKILL.md'] }));
  fs.rmSync(path.join(tmp, '前の回の保留の一覧.md'));
  fs.mkdirSync(path.join(tmp, '前の回の保留の一覧.md'));
  const unwritable = run('なし\n', tmp);
  assert.equal(unwritable.status, 1, '前の回の保留の一覧のファイルを書けないときは 1');
  assert.match(unwritable.stderr, /^理由: .*前の回の保留の一覧\.md に書けない。\nユーザーが次にすること: /);
  assert.equal(run('').status, 2, '引数がないときは 2');
  console.log('make-check-prompt.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
