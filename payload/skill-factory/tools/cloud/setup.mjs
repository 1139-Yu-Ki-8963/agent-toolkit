#!/usr/bin/env node
// 目的: 配る skill-factory の中で、スキル管理 DB に登録するスクリプトが使う node と部品を入れる。場所の値は、form.mjs と register-db.mjs も読む。何度実行してもよい。
// 使い方: node tools/cloud/setup.mjs(install-tools.mjs が呼ぶ)
// 書くもの: ~/.cache/skill-factory-tools/(環境変数 SKILL_FACTORY_TOOLS で替えられる)。今ある node は変えない
// 終了コード: 0 は成功、1 は準備できない(理由を出す)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOME_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = process.env.SKILL_FACTORY_TOOLS || path.join(os.homedir(), '.cache/skill-factory-tools');
export const DB_TOOLS = path.join(CACHE, 'skill-tools');
export const TEXTLINT_BIN = path.join(DB_TOOLS, 'node_modules/textlint/bin/textlint.js');
export const FORBIDDEN = path.join(HOME_REPO, 'tools/cloud/書いてはいけない値.json');
export const PUBLIC_SKILLS = '.claude/skills';
export const SHIPPED = path.join(HOME_REPO, 'docs/design/skills/配ったときのスキル');
export const TEST_SAMPLES = path.join(HOME_REPO, 'docs/design/skills/共通のテストの見本');
export const KEEP_IN_DB = true;
// DB の決まりのビューは、この版の node の SQLite だけで読める。値は nodejs.org の SHASUMS256.txt と同じ
const VERSION = '22.23.2';
const SUMS = {
  'darwin-arm64': '61130f394c1630d211dd50aecc4353d379480f36d3ac913cd85dbba1aed585c6',
  'darwin-x64': '58e99022c2ff89395576cc7fd4d98cea24bb68081475d5f88b801ee8729fb026',
  'linux-arm64': '013b59cfd2819703a6f4a14ab891fc46fc2a4e3f5bcd92de3fb4929b43e35b30',
  'linux-x64': 'b294a556e639d64338823920e5866c21c02741742d2e1529ee1a225c1ec9252a',
};
const TYPESCRIPT = '5.9.3';
const KIND = `${process.platform}-${process.arch}`;
const NAME = `node-v${VERSION}-${KIND}`;
export const DB_NODE = process.version === `v${VERSION}` ? process.execPath : path.join(CACHE, NAME, 'bin/node');

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} が失敗した: ${(r.stderr || String(r.error)).trim()}`);
}

// 途中で止まったときに、半端な物を使わないように、確かめてから置く
function installNode() {
  if (fs.existsSync(DB_NODE)) return;
  if (!SUMS[KIND]) throw new Error(`この機械(${KIND})に合う node ${VERSION} を、自動では入れられない。node ${VERSION} を入れて、その node でこのコマンドを動かす`);
  fs.mkdirSync(CACHE, { recursive: true });
  const temp = fs.mkdtempSync(path.join(CACHE, '作りかけ-'));
  try {
    const file = path.join(temp, 'node.tar.gz');
    run('curl', ['-fsSL', '-m', '300', '--retry', '3', '-o', file, `https://nodejs.org/dist/v${VERSION}/${NAME}.tar.gz`]);
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== SUMS[KIND]) throw new Error(`取ってきた node ${VERSION} の中身が、決めた物と違う`);
    run('tar', ['-xzf', file, '-C', temp]);
    fs.rmSync(path.join(CACHE, NAME), { recursive: true, force: true });
    fs.renameSync(path.join(temp, NAME), path.join(CACHE, NAME));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

function installParts() {
  const from = path.join(HOME_REPO, 'tools/cloud/skill-tools');
  const lock = fs.readFileSync(path.join(from, 'package-lock.json'), 'utf8') + TYPESCRIPT;
  const mark = path.join(DB_TOOLS, '入れた版.txt');
  if (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === lock) return;
  fs.mkdirSync(DB_TOOLS, { recursive: true });
  for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(from, f), path.join(DB_TOOLS, f));
  run('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error'], DB_TOOLS);
  run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', '--loglevel=error', `typescript@${TYPESCRIPT}`], DB_TOOLS);
  fs.writeFileSync(mark, lock);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { installNode(); installParts(); console.log(`スキル管理 DB に登録するスクリプトを準備できた: ${CACHE}`); }
  catch (e) { console.error(`停止した: ${e.message}`); process.exitCode = 1; }
}
