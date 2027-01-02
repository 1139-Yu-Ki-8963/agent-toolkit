#!/usr/bin/env node
// 目的: テストが使う架空のアプリのリポジトリ(利用者 2 人とログインを持つ e2e/)を組む部品。node_modules は、環境変数 RSC_TEST_E2E_NODE_MODULES のフォルダへのリンクにする
// 引数: なし(import して makeKit(repo) を呼ぶ。戻り値は e2e のパスと、ID とパスワードの一覧)
// 読むもの: tests/sample-app/server.mjs
// 書くもの: <repo>/app/ と <repo>/e2e/
// 終了コード: 該当なし(import して使う部品)
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const E2E_SKIP = (() => {
  const nm = process.env.RSC_TEST_E2E_NODE_MODULES;
  return nm && fs.existsSync(path.join(nm, 'e2e', 'package.json')) ? false : '環境変数 RSC_TEST_E2E_NODE_MODULES に e2e のパッケージがない';
})();

// ID とパスワードは、テストのたびに作る。出力に混じらないことを確かめられるように、利用者の名前と別の文字列にする。
const secret = () => `zz${randomBytes(8).toString('hex')}`;
const config = (s) => `import { defineConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default defineConfig({
  projectId: 'rsc-test', tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],
  workers: 1, retries: 0, timeout: 60_000, reporters: ['list'], output: 'work/.e2e', trace: 'off', video: 'off', cache: 'off',
  credentials: { staff: { username: '${s.staffId}', password: '${s.staffPw}' }, boss: { username: '${s.bossId}', password: '${s.bossPw}' } },
  targets: [{ name: 'web', engine: web({ browser: 'chromium', locale: 'ja-JP' }),
    app: { url: 'http://127.0.0.1:0', readyUrl: 'http://127.0.0.1:{port}/login', environment: 'test',
      command: { executable: 'node', args: ['server.mjs'], cwd: '../app', env: { PORT: '{port}', RSC_VARIANT: process.env.RSC_VARIANT ?? 'a' }, startupTimeout: 30_000 } } }],
});
`;
const RUN = `import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'node_modules', 'e2e', 'package.json'), 'utf8'));
const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.e2e;
process.exit(spawnSync(process.execPath, [join(root, 'node_modules', 'e2e', bin), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, E2E_TELEMETRY_DISABLED: '1', XDG_CONFIG_HOME: join(root, '.config') } }).status ?? 1);
`;
const AUTH = `import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
for (const name of ['staff', 'boss']) {
  test.setup(name + ' でログインする', { sessions: [name] }, async ({ app, screen, session }) => {
    const user = credentials.user(name);
    await app.open('/login');
    await screen.getByLabel('ID').fill(user.username);
    await screen.getByLabel('パスワード').fill(user.password);
    await screen.getByRole('button', '入る').tap();
    await expect(screen.getByRole('heading', 'ホーム')).toBeVisible();
    await session.save(name);
  });
}
`;
const USERS = "export const users = [{ name: 'staff', role: '担当' }, { name: 'boss', role: '管理者' }];\n";

export function makeKit(repo) {
  const e2e = path.join(repo, 'e2e');
  const s = { staffId: `staff.${secret()}`, staffPw: secret(), bossId: `boss.${secret()}`, bossPw: secret() };
  fs.mkdirSync(path.join(repo, 'app'), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'sample-app', 'server.mjs'), path.join(repo, 'app', 'server.mjs'));
  for (const [f, text] of [['package.json', '{"name":"rsc-test","private":true,"type":"module"}\n'], ['e2e.config.ts', config(s)], ['lib/run-e2e.mjs', RUN], ['lib/auth.setup.e2e.ts', AUTH], ['lib/users.mjs', USERS]]) {
    fs.mkdirSync(path.dirname(path.join(e2e, f)), { recursive: true });
    fs.writeFileSync(path.join(e2e, f), text);
  }
  fs.symlinkSync(process.env.RSC_TEST_E2E_NODE_MODULES, path.join(e2e, 'node_modules'));
  return { e2e, secrets: Object.values(s) };
}
