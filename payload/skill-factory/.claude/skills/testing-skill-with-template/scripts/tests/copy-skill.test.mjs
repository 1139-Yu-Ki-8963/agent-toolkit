#!/usr/bin/env node
// 目的: copy-skill.mjs が、テスト対象のスキルを実行のフォルダの skills/ の下に写し、直下の作業のフォルダの成果物と名前が「.」で始まるものと写さないファイルのパスを除き、前提の状況として置いたファイルを上書きせず、空のフォルダを置くパスに空のフォルダを作るかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeWorkspace, runIn, prepare } from './fixture.mjs';

test('除くものを除いて写し、置いたファイルを残し、空のフォルダを作る', () => {
  const w = makeWorkspace({
    situations: [
      '### 置く回', '', '- 状態: ない: skills/memo/references/b.md', '- 状態: 読めない: skills/memo/references/c.md', '',
      '- パス: skills/memo/references/a.md', '- 中身:', '', '```', '# 置いた a', '```', '',
    ],
  });
  try {
    const run = prepare(w);
    assert.equal(runIn(w, 'place-preconditions.mjs', w.tmp).status, 0);
    const r = runIn(w, 'copy-skill.mjs', w.tmp);
    assert.equal(r.status, 0, r.stderr);
    for (const s of ['S1', 'S2']) {
      const d = path.join(w.root, run, s, 'skills/memo');
      assert.ok(fs.existsSync(path.join(d, 'SKILL.md')), `${s} に SKILL.md を写す`);
      assert.ok(fs.existsSync(path.join(d, 'scripts/tests/a.test.mjs')), `${s} に scripts/ を写す`);
      for (const n of ['tests', '構成の案.md', '.hidden']) assert.equal(fs.existsSync(path.join(d, n)), false, `${s} に ${n} を写さない`);
    }
    const s1 = path.join(w.root, run, 'S1/skills/memo/references');
    assert.equal(fs.readFileSync(path.join(s1, 'a.md'), 'utf8'), '# 置いた a\n', '前提の状況として置いたファイルを上書きしない');
    assert.equal(fs.existsSync(path.join(s1, 'b.md')), false, '写さないファイルのパスを写さない');
    assert.ok(fs.statSync(path.join(s1, 'c.md')).isDirectory(), '空のフォルダを置くパスに空のフォルダを作る');
    assert.equal(fs.readFileSync(path.join(w.root, run, 'S2/skills/memo/references/b.md'), 'utf8'), '# b\n', 'ほかの実行のフォルダには写す');
    assert.equal(runIn(w, 'copy-skill.mjs').status, 2, '引数の数が違うときは 2');
    fs.rmSync(path.join(w.root, 'skills/memo/references'), { recursive: true });
    // 権限で止める形は、管理者で動かす環境では止まらないので、写す先のフォルダの場所にファイルを置く
    fs.rmSync(path.join(w.root, run, 'S1/skills'), { recursive: true });
    fs.writeFileSync(path.join(w.root, run, 'S1/skills'), 'x');
    const stop = runIn(w, 'copy-skill.mjs', w.tmp);
    assert.equal(stop.status, 1, '写せないときは 1');
    assert.match(stop.stderr, /^理由: テスト対象のスキルを実行のフォルダに写せない\(/m);
  } finally {
    fs.rmSync(w.root, { recursive: true, force: true });
  }
});
