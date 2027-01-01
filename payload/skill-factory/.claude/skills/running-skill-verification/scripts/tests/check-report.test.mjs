#!/usr/bin/env node
// 目的: check-report.mjs が、書いた報告と同じときに合格し、報告がないときと中身が違うときに止まるかを確かめる
// 引数: なし
// 読むもの: ../../assets/ の、試すスクリプトが読む型と CSS と JS、../../references/ の、試すスクリプトが読む形のファイルとつながりの一覧と指示文
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AJV_SKIP } from './ajv-skip.mjs';
import { PROMPT, fixed, passed, setup } from './fixture.mjs';

test('check-report.mjs の終了コード', { skip: AJV_SKIP }, () => {
  const p = setup('check-report');
  try {
    fixed(p);
    passed(p);
    const report = path.join(p.verification, '検証の報告.html');
    assert.equal(p.run('check-report', p.tmp).status, 1, '報告がないときは止まる');
    p.ok('make-prompt', p.tmp, '--diff');
    p.write('プロンプトの結果.json', PROMPT);
    p.ok('make-report', p.tmp);
    assert.equal(JSON.parse(p.ok('check-report', p.tmp)).最後の回の番号, 2);
    fs.appendFileSync(report, 'x');
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('check-report', p.tmp).stderr, /中身が、検証の状態と違う/);
    p.ok('make-report', p.tmp);
    // 文の全体でなく、決め手の語があるかだけを見る
    assert.match(p.run('check-report', p.tmp, '--cleaned').stderr, /片付けの記録が題材と違う/, '片付けの前は止まる');
    p.ok('cleanup', p.tmp);
    p.ok('check-report', p.tmp, '--cleaned');
    const kept = path.join(p.verification, '直したコピー', 'sample-listing', 'SKILL.md');
    const text = fs.readFileSync(kept, 'utf8');
    fs.appendFileSync(kept, 'x');
    assert.equal(p.run('check-report', p.tmp, '--cleaned').status, 1, '直しの記録にない違いを持つ直したコピーは止める');
    fs.writeFileSync(kept, text);
    fs.mkdirSync(p.copy, { recursive: true });
    assert.equal(p.run('check-report', p.tmp, '--cleaned').status, 1, '報告にないコピーが残っていれば止まる');
    assert.equal(p.run('check-report', p.root).status, 2);
  } finally {
    p.remove();
  }
});
