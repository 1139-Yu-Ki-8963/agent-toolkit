#!/usr/bin/env node
// 目的: cleanup.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../assets/ の、試すスクリプトが読む型と CSS と JS、../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixed, passed, setup } from './fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';

test('cleanup.mjs の終了コードと書く中身', { skip: AJV_SKIP }, () => {
  const p = setup('cleanup');
  const broken = setup('cleanup-broken');
  try {
    fixed(broken);
    fs.writeFileSync(path.join(broken.verification, 'commands', 'restore.mjs'), 'process.exit(1);\n');
    const failedRun = broken.run('cleanup', broken.tmp);
    assert.equal(failedRun.status, 1, '戻すコマンドの失敗は中止');
    assert.ok(failedRun.stdout.includes('書いたファイル: ' + path.join(broken.verification, '検証の報告.html')), '中止のときも、書いたパスを出す');
    fixed(p);
    const report = path.join(p.verification, '検証の報告.html');
    p.write('プロンプトの結果.json', { 理由: [] });
    p.ok('make-report', p.tmp);
    const cleaned = p.run('cleanup', p.tmp);
    assert.equal(cleaned.status, 0, cleaned.stderr);
    assert.equal(cleaned.stdout, ['書いたファイル: ' + path.join(p.verification, '直したコピー', 'sample-listing') + '/', '書いたファイル: ' + path.join(p.verification, '状態.json'), '書いたファイル: ' + report, ''].join('\n'), 'ファイルごとに、書いたか変更がないかを出す');
    assert.ok(!fs.existsSync(p.copy));
    assert.ok(!fs.existsSync(path.join(p.subject, 'list.md')));
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(fs.readFileSync(path.join(p.verification, '直したコピー', 'sample-listing', 'SKILL.md'), 'utf8'), /item の行/);
    assert.ok(fs.existsSync(path.join(p.origin, 'SKILL.md')));
    assert.equal(p.run('cleanup', p.root).status, 2);
    assert.equal(p.state().完了, true);
    // 文の全体でなく、決め手の語があるかだけを見る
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
      assert.equal(locked.run('check-report', locked.tmp, '--cleaned').status, 0, '残ったコピーは、報告にあれば通る');
    } finally {
      fs.chmodSync(parent, 0o755);
      fs.chmodSync(locked.copy, 0o755);
      locked.remove();
    }
    }
  } finally {
    p.remove();
    broken.remove();
  }
});
