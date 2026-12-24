#!/usr/bin/env node
// 目的: check-users-env.mjs --generated-only で追加した利用者のファイルを確かめ、追加する利用者の一覧のすべての <名前> が generated にあり、problems が generated.env の行を持たないかを見る
// 引数: "<e2e のフォルダ>" [<追加する利用者の名前>...]
// 読むもの: check-users-env.mjs が読む <e2e のフォルダ>/secrets/generated.env(値は出さない)
// 書くもの: なし(標準出力に check-users-env.mjs の JSON に欄 missing(generated にない <名前> の一覧)を追加した JSON)
// 終了コード: 0 は追加する利用者がすべてあり、generated.env の問題がない(追加する利用者が 0 件のときも 0)。2 は呼び出しの誤りか、確かめられない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)。5 は足りない利用者か、generated.env の問題がある
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const checker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-users-env.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [dir, ...names] = process.argv.slice(2);
if (!dir) stop('check-generated-users.mjs の引数の形が違う', 'node check-generated-users.mjs "<e2e のフォルダ>" [<追加する利用者の名前>...] の形で実行し直す。');
const r = spawnSync(process.execPath, [checker, dir, '--generated-only'], { encoding: 'utf8' });
const first = `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
let found;
try { found = r.status === 0 ? JSON.parse(r.stdout) : null; } catch { found = null; }
if (!found) stop(`追加した利用者のファイルを確かめられない(${first})。`, `スキルのフォルダに scripts/check-users-env.mjs があるかと、${dir} を読めるかを確かめてから、もう一度依頼する。`);
const missing = names.filter((n) => !(found.generated ?? []).includes(n));
console.log(JSON.stringify({ ...found, missing }, null, 2));
process.exit(missing.length === 0 && (found.problems ?? []).length === 0 ? 0 : 5);
