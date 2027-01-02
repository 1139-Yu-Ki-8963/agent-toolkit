#!/usr/bin/env node
// 目的: テストが使う、アプリのリポジトリの e2e/ の準備(設定、実行のスクリプト、準備情報、利用者なし)を、一時フォルダに組む部品。node_modules は、環境変数 VRT_TEST_E2E_NODE_MODULES のフォルダへのリンクにする
// 引数: なし(import して makeKit(repo) を呼ぶ)
// 読むもの: tests/sample-app/server.mjs
// 書くもの: <repo>/app/server.mjs、<repo>/e2e/ の下の設定とスクリプトと準備情報、<repo>/e2e/node_modules(リンク)
// 終了コード: 該当なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// e2e のパッケージ(e2e と @e2e-dev/web と chromium)がそろうときは false、そろわないときは理由。node:test の { skip: E2E_SKIP } に渡せる。
export const E2E_SKIP = (() => {
  const nm = process.env.VRT_TEST_E2E_NODE_MODULES;
  if (!nm) return '環境変数 VRT_TEST_E2E_NODE_MODULES がない(e2e のパッケージがない)';
  return fs.existsSync(path.join(nm, 'e2e', 'package.json')) && fs.existsSync(path.join(nm, '@e2e-dev', 'web', 'package.json')) ? false : 'VRT_TEST_E2E_NODE_MODULES に e2e か @e2e-dev/web がない';
})();

const CONFIG = `import { defineConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default defineConfig({
  projectId: 'vrt-test-e2e',
  tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],
  workers: 1, retries: 0, timeout: 120_000, assertionTimeout: 10_000,
  reporters: ['list'], output: 'work/.e2e', trace: 'off', video: 'off', cache: 'off',
  targets: [{
    name: 'web',
    engine: web({ browser: 'chromium', locale: 'ja-JP' }),
    app: {
      url: 'http://127.0.0.1:0',
      readyUrl: 'http://127.0.0.1:{port}/',
      environment: 'test',
      command: { executable: 'node', args: ['server.mjs'], cwd: '../app', env: { PORT: '{port}', VRT_VARIANT: process.env.VRT_VARIANT ?? 'a' }, startupTimeout: 60_000, log: 'work/logs/app.log' },
    },
  }],
});
`;

const RUN = `import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'node_modules', 'e2e', 'package.json'), 'utf8'));
const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.e2e;
const env = { ...process.env, E2E_TELEMETRY_DISABLED: '1', XDG_CONFIG_HOME: join(root, '.config') };
process.exit(spawnSync(process.execPath, [join(root, 'node_modules', 'e2e', bin), ...process.argv.slice(2)], { stdio: 'inherit', env }).status ?? 1);
`;

export function makeKit(repo, screens = ['/', '/clock']) {
  const e2e = path.join(repo, 'e2e');
  fs.mkdirSync(path.join(repo, 'app'), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'sample-app', 'server.mjs'), path.join(repo, 'app', 'server.mjs'));
  for (const [f, text] of [['package.json', '{"name":"vrt-test-e2e","private":true,"type":"module"}\n'], ['e2e.config.ts', CONFIG], ['lib/run-e2e.mjs', RUN], ['info/準備情報.json', JSON.stringify({ categories: { 画面: { screens: screens.map((url) => ({ url })) } } })]]) {
    fs.mkdirSync(path.dirname(path.join(e2e, f)), { recursive: true });
    fs.writeFileSync(path.join(e2e, f), text);
  }
  fs.symlinkSync(process.env.VRT_TEST_E2E_NODE_MODULES, path.join(e2e, 'node_modules'));
  return e2e;
}
