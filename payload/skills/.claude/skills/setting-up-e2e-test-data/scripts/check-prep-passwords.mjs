#!/usr/bin/env node
// 目的: setup を実行する前に、e2e のフォルダで check-e2e-setup.mjs passwords info/準備情報.json を実行し、secrets の 2 つのファイルのパスワードの値が、準備情報と準備のファイルの値に含まれないかを確かめ、含まれる場所を、直せるもの(準備情報の欄、テストのファイル、generated.env の利用者)と、中止するもの(users.env の利用者)に分ける
// 引数: "<e2e のフォルダ>"
// 読むもの: <e2e のフォルダ>/info/準備情報.json、lib/ と cases/ の *.e2e.ts、secrets/users.env と secrets/generated.env(check-e2e-setup.mjs と check-users-env.mjs が読む。値は出さない)
// 書くもの: なし(直せる違反の行を標準出力に出す)
// 終了コード: 0 はパスワードの値がどこにも含まれない。1 は直せる違反がある(標準出力の行)。2 は呼び出しの誤りか、確かめを実行できない。4 は users.env の利用者のパスワードが含まれる。2 と 4 は、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const say = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [dir, ...extra] = process.argv.slice(2);
if (!dir || extra.length > 0) say(2, 'check-prep-passwords.mjs の引数の形が違う', 'node check-prep-passwords.mjs "<e2e のフォルダ>" の形で実行し直す。');
const next2 = `\`${path.join(dir, 'info', '準備情報.json')}\` があり、スキルのフォルダに scripts/check-e2e-setup.mjs があるかを確かめてから、もう一度依頼する。`;
const first = (r) => `${r.stderr || r.stdout}`.split('\n').find((l) => l.trim()) ?? '';
const r = spawnSync(process.execPath, [path.join(here, 'check-e2e-setup.mjs'), path.resolve(dir), 'passwords', 'info/準備情報.json'], { cwd: dir, encoding: 'utf8' });
if (r.status === 0) process.exit(0);
if (r.status !== 1) say(2, `パスワードの確かめを実行できない(${first(r)})。`, next2);
const u = spawnSync(process.execPath, [path.join(here, 'check-users-env.mjs'), path.resolve(dir)], { encoding: 'utf8' });
let usersKeys = [];
try { usersKeys = JSON.parse(u.stdout).users ?? []; } catch { say(2, `パスワードの確かめを実行できない(${first(u)})。`, next2); }
const lines = r.stderr.split('\n').filter((l) => l.startsWith('パスワードの変数 '));
// 既にある利用者のパスワードは、スキルが変えられないので、使う人に変えてもらう
const owners = lines.map((l) => l.match(/^パスワードの変数 E2E_USER_(.+?)_PASSWORD /)?.[1]).filter((k) => k && usersKeys.includes(k));
if (owners.length > 0) say(4, `users.env の利用者 ${[...new Set(owners)].join('、')} のパスワードが、準備情報か準備のファイルの値と同じ字を持つ。`, `その利用者のパスワードを、${path.join(dir, 'secrets', 'users.env')} とアプリの両方で変えてから、もう一度依頼する。`);
for (const l of lines) console.log(l);
process.exit(1);
