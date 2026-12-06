#!/usr/bin/env node
// アプリのリポジトリに e2e/ と e2e/テストケース/ を作り、git の除外のファイルにない行だけを末尾に足す(step 3-3)。
// 使い方: node prepare-e2e-folder.mjs <アプリのリポジトリのパス>
// 終了コード: 0 は書けた、2 は呼び出しの誤りか、git のコマンドかファイルの書き込みが失敗した。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const LINES = ['e2e/.env.local', 'e2e/node_modules/', 'e2e/results/', 'e2e/logs/', 'e2e/.e2e/', 'e2e/.config/', 'e2e/.npm-cache/', 'e2e/.e2e-db/'];
const [appPath] = process.argv.slice(2);
const stop = (m) => { console.log(`呼び出しの誤り: ${m}`); process.exit(2); };
if (!appPath) stop('prepare-e2e-folder.mjs <アプリのリポジトリのパス>');
const git = spawnSync('git', ['-C', appPath, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' });
if (git.status !== 0) stop(`git の除外のファイルのパスを決められない: ${git.stderr.trim()}`);
const excludePath = path.resolve(appPath, git.stdout.trim());
try {
  fs.mkdirSync(path.join(appPath, 'e2e', 'テストケース'), { recursive: true });
  fs.mkdirSync(path.dirname(excludePath), { recursive: true });
  const now = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
  const have = new Set(now.split('\n').map((s) => s.trim()));
  const add = LINES.filter((l) => !have.has(l));
  if (add.length > 0) fs.appendFileSync(excludePath, (now === '' || now.endsWith('\n') ? '' : '\n') + add.join('\n') + '\n');
  console.log(`git の除外のファイル: ${excludePath}`);
  for (const l of add) console.log(`足した行: ${l}`);
  console.log(`足した行の数: ${add.length}`);
} catch (e) {
  stop(`書けない: ${e.message}`);
}
