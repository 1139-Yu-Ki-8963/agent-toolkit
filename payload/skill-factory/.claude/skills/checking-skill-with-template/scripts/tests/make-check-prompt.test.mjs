#!/usr/bin/env node
// 目的: make-check-prompt.mjs が、空欄を埋めて返す書式を続けた指示文を書き、引数の誤りと読めない入力で止まるかを確かめる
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
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const w = (name, body) => fs.writeFileSync(path.join(tmp, name), body);
try {
  w('対象のスキル.json', JSON.stringify({ 対象のファイルの一覧: ['/srv/skills/x/SKILL.md', '/srv/skills/x/references/a.md'] }));
  const r = run(tmp, '| 規則「結果の形」 | /srv/skills/x/SKILL.md:20 | 誤検知 |\n');
  assert.equal(r.status, 0, r.stderr);
  const out = fs.readFileSync(path.join(tmp, '委任の指示文.md'), 'utf8');
  assert.ok(out.startsWith('検証者は、'), '指示文のコードブロックの中身から始まる');
  assert.ok(out.includes('\n   /srv/skills/x/SKILL.md\n   /srv/skills/x/references/a.md\n'), '対象のファイルのパスを、空欄の字下げで 1 行に 1 つ書き込む');
  assert.ok(out.includes('\n   | 規則「結果の形」 | /srv/skills/x/SKILL.md:20 | 誤検知 |\n'), '前の回の保留の一覧を書き込む');
  for (const n of ['skill-writing-rule', 'skill-template-rule']) assert.match(out, new RegExp(`\n   /.*/rules/skill-writing/${n}/${n}\\.md\n`), `規約集 ${n} のパスを書き込む`);
  assert.ok(!out.includes('<規約集のファイルのパスの一覧>'), '規約集の空欄が残らない');
  assert.ok(!out.includes('<対象のファイルのパスの一覧>') && !out.includes('<前の回の保留の一覧>'), '空欄が残らない');
  assert.ok(out.includes('\n### サブエージェントが返す書式\n') && out.trimEnd().endsWith('規約集なし\n```'), '返す書式の終わりまで続ける');
  assert.equal(run(tmp).status, 2, '引数の数が違うときは 2');
  fs.rmSync(path.join(tmp, '対象のスキル.json'));
  const none = run(tmp, 'なし');
  assert.equal(none.status, 1, '対象のスキルの JSON がないときは 1');
  assert.match(none.stderr, /^理由: .*\nユーザーが次にすること: /);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
