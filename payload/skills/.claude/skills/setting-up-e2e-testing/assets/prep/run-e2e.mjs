#!/usr/bin/env node
// e2e を、利用データの送信を止める環境変数と、e2e/ の中の設定のフォルダを付けて起動する。
// package.json の scripts から呼ぶ。引数は、そのまま e2e に渡す。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'node_modules', 'e2e', 'package.json'), 'utf8'));
const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.e2e;
const env = { ...process.env, E2E_TELEMETRY_DISABLED: '1', XDG_CONFIG_HOME: join(root, '.config') };
// node_modules が環境に既に入っている e2e の node_modules へのリンクで、その隣にブラウザの置き場 ms-playwright があるときは、
// PLAYWRIGHT_BROWSERS_PATH が空のときだけ、その置き場を渡す(npm でブラウザを入れずに、環境のブラウザを使う)。
const browsers = join(realpathSync(join(root, 'node_modules')), '..', 'ms-playwright');
if (!env.PLAYWRIGHT_BROWSERS_PATH && existsSync(browsers)) env.PLAYWRIGHT_BROWSERS_PATH = browsers;
const r = spawnSync(process.execPath, [join(root, 'node_modules', 'e2e', bin), ...process.argv.slice(2)], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
