#!/usr/bin/env node
// 目的: make-report.mjs の終了コードと書く中身を確かめる
// 引数: なし
// 読むもの: ../../assets/skill-output-theme.js
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROMPT, fixed, passed, setup } from './fixture.mjs';
const p = setup('make-report');
try {
  fixed(p);
  passed(p);
  p.write('プロンプトの結果.json', PROMPT);
  const r = p.run('make-report', p.tmp);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('元のスキルを直すプロンプト'));
  const html = fs.readFileSync(path.join(p.verification, '検証の報告.html'), 'utf8');
  assert.match(html, /<h2>結論<\/h2><p><span class="badge ok">合格/);
  // 外のファイルを読まない。script は、head の中の切り替えの JS の 1 つだけ
  assert.ok(!html.includes('<link') && !html.includes('<script src'));
  const themeJs = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'assets', 'skill-output-theme.js'), 'utf8');
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.ok(html.includes('<script>\n' + themeJs + '\n</script></head>'), '切り替えの JS が head の中に入る');
  assert.match(p.run('make-report', p.tmp).stdout, /変更なし/);
  p.write('プロンプトの結果.json', { 理由: [], 決まりの直しの案: [] });
  assert.equal(p.run('make-report', p.tmp).status, 1);
  console.log('make-report.test.mjs: すべて合格');
} finally {
  p.remove();
}
