#!/usr/bin/env node
// 目的: check-copies.mjs の終了コードが、写しが同じときと 0 本のときに 0、違う写しか写しがないときに 1、対象のスキル.json を読めないときに 2 になるかを確かめる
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-copies.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-copies-'));
const run = (dir) => spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_DIR: dir } });
const put = (root, rel, text) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
try {
  const canon = path.join(tmp, '正本');
  const skill = path.join(tmp, 'スキル');
  const names = ['check-shape', 'check-links', 'fingerprint', 'load-ajv'];
  const files = [...names.flatMap((n) => [`scripts/${n}.mjs`, `scripts/tests/${n}.test.mjs`]), 'scripts/tests/ajv-skip.mjs'];
  for (const f of files) put(canon, f, `// ${f}\n`);
  const list = (skills) => put(canon, '対象のスキル.json', JSON.stringify({ 説明: '試験', スキル: skills }));
  list([]);
  assert.equal(run(canon).status, 0, '0 本のとき');
  list([{ 名前: 'sample-skill', 正本: skill }]);
  assert.equal(run(canon).status, 1, '写しがないとき');
  for (const f of files) put(skill, f, `// ${f}\n`);
  assert.equal(run(canon).status, 0, 'すべて同じとき');
  put(skill, 'scripts/fingerprint.mjs', '// ${f}\n ');
  const r = run(canon);
  assert.equal(r.status, 1, '1 字違うとき');
  assert.ok(r.stdout.includes('sample-skill') && r.stdout.includes('scripts/fingerprint.mjs'), r.stdout);
  list([{ 名前: 'sample-skill', 正本: skill, 写すファイル: ['scripts/check-shape.mjs'] }]);
  assert.equal(run(canon).status, 0, '写すファイルを絞ったとき');
  fs.rmSync(path.join(canon, '対象のスキル.json'));
  const e = run(canon);
  assert.equal(e.status, 2, '対象のスキル.json がないとき');
  assert.ok(e.stderr.includes('直し方'), '標準エラーの文');
  console.log('check-copies.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
