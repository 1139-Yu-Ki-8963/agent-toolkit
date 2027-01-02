#!/usr/bin/env node
// 目的: 対象のスキルを、スキル管理 DB に登録するコマンドに通し、DB が断った理由を、指摘の一覧の雛形の表の行にして一時フォルダに書く。続く step が使う、対象のファイルの一覧とスキルの中身のハッシュ値も書く
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"。テストケースのコマンドのように、"<対象のスキルのフォルダ>" だけを渡すと、ファイルを書かずに、断った理由を標準出力に出す。環境変数 SKILL_DB_TOOL に、登録のコマンドのパスを渡せる(ないときは、ホームの直下のフォルダの tools/cloud/register-db.mjs)
// 読むもの: 対象のスキルのフォルダの下のファイル
// 書くもの: <一時フォルダのパス>/DB の指摘.md、<一時フォルダのパス>/対象のスキル.json
// 終了コード: 0 は確かめた(2 つの引数のときは、断られたときも 0)。1 は、1 つの引数のときに、DB が断った。2 は引数の誤りか、対象のスキルを読めないか、登録のコマンドが動かない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contentHash } from './content-hash.mjs';
import { listTargetFiles } from './list-target-files.mjs';

const stop = (why, next) => { console.error(`理由: ${why}\nユーザーが次にすること: ${next}`); process.exit(2); };
const args = process.argv.slice(2);
if (args.length < 1 || args.length > 2) stop('引数が、一時フォルダと対象のスキルのフォルダの 2 つか、対象のスキルのフォルダの 1 つでない。', 'パスを渡して、もう一度実行する。');
const [skill, temp] = args.reverse();
if (!fs.existsSync(path.join(skill, 'SKILL.md'))) stop(`${skill}/SKILL.md を読めない。`, '対象のスキルのフォルダのパスを確かめてから、もう一度実行する。');
const tool = process.env.SKILL_DB_TOOL || fs.readdirSync(os.homedir()).map((d) => path.join(os.homedir(), d, 'tools/cloud/register-db.mjs')).find((f) => fs.existsSync(f));
if (!tool || !fs.existsSync(tool)) stop('スキル管理 DB に登録するコマンド(tools/cloud/register-db.mjs)が見つからない。', '登録のコマンドを持つリポジトリをホームの直下に置いてから、もう一度実行する。');

// リンクの先へたどると、隣の 共通 のフォルダが見えなくなるので、渡されたパスのまま絶対パスにする
const real = path.resolve(skill);
const r = spawnSync(process.execPath, ['--no-warnings', tool, real], { encoding: 'utf8', maxBuffer: 1 << 28 });
const lines = (r.stdout ?? '').split('\n');
if (!lines.some((l) => l.startsWith('登録できた: ') || l.startsWith('断られた: '))) stop(`スキル管理 DB に登録するコマンドが動かない(${(r.stderr ?? '').trim().split('\n')[0]})。`, '登録のコマンドの準備(tools/cloud/setup.mjs)を流してから、もう一度実行する。');
const cell = (s) => s.replace(/\|/g, '\\|').trim();
if (!temp) { process.stdout.write(r.stdout); process.exit(r.status === 0 ? 0 : 1); }
// 断った理由の 1 行は「決まり | スキル | 内容」の並び。縦線のない行は、全部を内容とする
const rows = lines.filter((l) => l.startsWith('  ')).map((l) => {
  const parts = l.trim().split(' | ');
  const text = parts.length > 2 ? parts.slice(2).join(' / ') : l.trim();
  const at = /([^\s:/]+(?:\/[^\s:/]+)+\.\w+)/.exec(text)?.[1]?.replace(/^[^/]+\//, (m) => (m === `${path.basename(real)}/` ? '' : m));
  return `| スキル管理 DB | ${cell(parts.length > 2 ? parts[0] : 'DB の決まり')} | ${path.join(skill, at && fs.existsSync(path.join(real, at)) ? at : 'SKILL.md')} | ${cell(text)} |`;
});
const now = new Date(); const two = (n) => String(n).padStart(2, '0');
fs.writeFileSync(path.join(temp, 'DB の指摘.md'), rows.map((l) => `${l}\n`).join(''));
fs.writeFileSync(path.join(temp, '対象のスキル.json'), `${JSON.stringify({
  対象のスキルのフォルダ: path.resolve(skill), 対象のファイルの一覧: listTargetFiles(path.resolve(skill)),
  突き合わせを始めた日時: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`, スキルの中身のハッシュ値: contentHash(real),
}, null, 1)}\n`);
console.log(`DB が断った理由: ${rows.length} 件`);
