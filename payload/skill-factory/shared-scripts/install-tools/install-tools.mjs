#!/usr/bin/env node
// 目的: スキルが使う検査用の部品を、最初に 1 回でまとめて入れる。Claude Code のサンドボックスは .claude/skills/ の下への書き込みを止めるので、人がターミナルで実行する
// 引数: なし
// 読むもの: .claude/skills/*/SKILL.md の前提ツールの表の、区分が「スキルごとのツール」の行の名前と版
// 書くもの: 部品を使うスキルごとの .tools/(git の対象外)。スキル管理 スキル管理 DB に登録するコマンド tools/cloud/setup.mjs があるとき(配った skill-factory)は、そのコマンドが使う node と部品(~/.cache/skill-factory-tools/)
// 終了コード: 0 はすべて入った。1 は、入らなかったスキルか、準備できなかった スキル管理 DB に登録するコマンドがある
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skills = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.claude/skills');
let failed = 0;
for (const name of fs.readdirSync(skills).sort()) {
  const doc = path.join(skills, name, 'SKILL.md');
  if (!fs.existsSync(doc)) continue;
  const parts = [...fs.readFileSync(doc, 'utf8').matchAll(/^\| *([a-z0-9-]+) *\| *スキルごとのツール *\| *([0-9.]+) *\|/gm)].map((m) => `${m[1]}@${m[2]}`);
  if (!parts.length) continue;
  const tools = path.join(skills, name, '.tools');
  fs.mkdirSync(tools, { recursive: true });
  fs.writeFileSync(path.join(tools, '.gitignore'), '*\n');
  // Windows の npm は npm.cmd なので、シェルを通す
  const r = spawnSync('npm', ['install', '--silent', '--prefix', '.', ...parts], { cwd: tools, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, npm_config_prefix: undefined } });
  // 上のフォルダの package.json に入れてしまわないように、入った場所で確かめる
  const ok = r.status === 0 && parts.every((p) => fs.existsSync(path.join(tools, 'node_modules', p.split('@')[0])));
  if (!ok) { failed += 1; console.error(`入らなかった: ${name}\n${r.stderr || r.error || ''}`); } else console.log(`入った: ${name}(${parts.join('、')})`);
}
// スキルは DB に登録して作るので、スキル管理 DB に登録するコマンドも、ここで準備する
const db = path.join(skills, '../../tools/cloud/setup.mjs');
if (fs.existsSync(db) && spawnSync(process.execPath, [db], { stdio: 'inherit' }).status !== 0) failed += 1;
process.exit(failed ? 1 : 0);
