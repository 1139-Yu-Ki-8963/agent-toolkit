#!/usr/bin/env node
// prepare-e2e-folder.mjs のテスト。一時ファイルは TMPDIR の下に作り、終わりに消す。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prepare-e2e-folder.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'prepare-test-'));
const failures = [];
const check = (name, ok) => { if (!ok) failures.push(name); };
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
try {
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  spawnSync('git', ['init', '-q', app]);
  const ex = path.join(app, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(ex), { recursive: true });
  fs.writeFileSync(ex, '# 元の行\ne2e/logs/');
  let r = run(app);
  const text = fs.readFileSync(ex, 'utf8');
  check('1 回目は終了コード 0', r.status === 0);
  check('元の行を残す', text.startsWith('# 元の行\ne2e/logs/\n'));
  check('ない 7 行を足す', /足した行の数: 7/.test(r.stdout) && text.split('\n').filter((l) => l.startsWith('e2e/')).length === 8);
  check('e2e/ を作り、写しのフォルダ e2e/テストケース/ を作らない', fs.existsSync(path.join(app, 'e2e')) && !fs.existsSync(path.join(app, 'e2e', 'テストケース')));
  r = run(app);
  check('2 回目は足さない', r.status === 0 && /足した行の数: 0/.test(r.stdout) && fs.readFileSync(ex, 'utf8') === text);
  r = run();
  check('引数がないと終了コード 2', r.status === 2);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of failures) console.log(`失敗: ${f}`);
console.log(failures.length > 0 ? `失敗の数: ${failures.length}` : '成功');
process.exit(failures.length > 0 ? 1 : 0);
