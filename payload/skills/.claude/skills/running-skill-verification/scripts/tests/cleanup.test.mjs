#!/usr/bin/env node
// 目的: cleanup.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixed, passed, setup } from './fixture.mjs';
const p = setup('cleanup');
try {
  fixed(p);
  assert.equal(p.run('cleanup', p.tmp).status, 0);
  assert.ok(!fs.existsSync(p.copy));
  assert.ok(!fs.existsSync(path.join(p.subject, 'list.md')));
  assert.match(fs.readFileSync(path.join(p.verification, '直したコピー', 'sample-listing', 'SKILL.md'), 'utf8'), /item の行/);
  assert.ok(fs.existsSync(path.join(p.origin, 'SKILL.md')));
  assert.equal(p.run('cleanup', p.root).status, 2);
  assert.equal(p.state().完了, true);
  assert.match(fs.readFileSync(path.join(p.verification, '検証の報告.html'), 'utf8'), /片付けで残ったもの<\/h2><p>なし/);

  // コピーを削除できないときは、残して題材を戻し、残ったパスを表示と報告に出す
  // 管理者は権限の設定に関係なく削除できるので、削除できない状況を作れない
  if (process.getuid?.() === 0) console.log('cleanup.test.mjs: 削除できない場合は、管理者では確かめない');
  else {
  const locked = setup('cleanup-denied');
  const parent = path.dirname(locked.copy);
  try {
    fixed(locked);
    passed(locked);
    fs.chmodSync(locked.copy, 0o555);
    fs.chmodSync(parent, 0o555);
    const r = locked.run('cleanup', locked.tmp);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith('片付けで残ったもの\n'));
    assert.ok(r.stdout.includes(locked.copy));
    assert.ok(fs.existsSync(path.join(locked.copy, 'SKILL.md')), '消せないコピーは残る');
    assert.ok(!fs.existsSync(path.join(locked.subject, 'list.md')), '題材は戻る');
    assert.ok(fs.readFileSync(path.join(locked.verification, '検証の報告.html'), 'utf8').includes('消せなかったコピーしたskill ' + locked.copy));
    assert.equal(locked.state().完了, true);
  } finally {
    fs.chmodSync(parent, 0o755);
    fs.chmodSync(locked.copy, 0o755);
    locked.remove();
  }
  }
  console.log('cleanup.test.mjs: すべて合格');
} finally {
  p.remove();
}
