#!/usr/bin/env node
// 目的: check-users-env.mjs で secrets の 2 つのファイルの利用者を確かめ、準備情報の下書きの 環境.shape.shape でテスト用の環境の形を見分け、起動済みのテスト専用の環境のときは 環境.shape.runningUrl の応答を確かめて、結果を JSON で出す。
// 引数: "<e2e のフォルダ>" "<準備情報の下書きの JSON>" ["<元のテストケースの md>"](setting-up-e2e-test-harness は md を渡さない)
// 読むもの: <準備情報の下書きの JSON>、check-users-env.mjs が読む secrets/users.env と secrets/generated.env(値は出さない)、<元のテストケースの md>
// 書くもの: なし(標準出力に {"users": <check-users-env.mjs の出力の JSON に、欄 roleCandidates(md の呼び名のうち、どの _ROLE とも同じ字でなく、その呼び名を含む _ROLE がある呼び名ごとの { 呼び名, 候補の役割 })を追加したもの>, "shape": <形>, "running": {"url", "exitCode"} か null} の JSON を出す)
// 終了コード: 0 は「実行のたびに立てて止める」の形。3 は「起動済みのテスト専用の環境を使う」の形で、応答を確かめた(応答がないときも 3 で、running.exitCode が 1)。2 は呼び出しの誤りか、利用者の定義のファイルか下書きを確かめられない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const stop = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};

const [e2e, draft, md, ...extra] = process.argv.slice(2);
if (!e2e || !draft || extra.length > 0) {
  stop('check-preparation-users-and-env.mjs の引数の数が違う', 'node check-preparation-users-and-env.mjs "<e2e のフォルダ>" "<準備情報の下書きの JSON>" ["<元のテストケースの md>"] の形で実行し直す。');
}
const r = spawnSync(process.execPath, [path.join(here, 'check-users-env.mjs'), e2e, ...(md ? [md] : [])], { encoding: 'utf8' });
if (r.status !== 0) {
  const first = (r.stderr || '').split('\n').find((l) => l !== '') ?? r.error?.message ?? '出力なし';
  stop(`利用者の定義のファイルを確かめられない(${first})。`, `スキルのフォルダに scripts/check-users-env.mjs があるかと、${e2e}/ を読めるかを確かめてから、もう一度依頼する。`);
}
const users = JSON.parse(r.stdout);
// テストケースの「だれ:」の呼び名が users.env のどの _ROLE とも同じ字でないときに、呼び名を含む _ROLE の値を候補として出す(選ぶのは、step 5-21 の使う人)。候補が 1 つでも、スクリプトは決めない
users.roleCandidates = (users.missingRoles ?? [])
  .map((name) => ({ 呼び名: name, 候補の役割: (users.roles ?? []).filter((role) => role.includes(name)) }))
  .filter((x) => x.候補の役割.length > 0);
let shape;
let runningUrl;
try {
  const data = JSON.parse(fs.readFileSync(draft, 'utf8'));
  shape = data.categories['環境'].shape.shape.value;
  runningUrl = data.categories['環境'].shape.runningUrl?.value;
} catch (e) {
  stop(`準備情報の下書き ${draft} の 環境.shape を読めない(${e.message})。`, `${draft} を書いた step から、もう一度実行する。`);
}
if (shape === '実行のたびに立てて止める') {
  console.log(JSON.stringify({ users, shape, running: null }, null, 2));
  process.exit(0);
}
// 応答がないときも止めずに、終了コードを結果に入れる(手で立てた結果を見る step が判断する)
let exitCode = 1;
try {
  // 待ちの上限 10 秒: 起動済みの環境の応答の確かめは 1 回の GET なので、これを超えて返らないときは、応答しない環境として扱う
  const res = await fetch(runningUrl, { signal: AbortSignal.timeout(10000) });
  exitCode = res.ok ? 0 : 1;
} catch {
  exitCode = 1;
}
console.log(JSON.stringify({ users, shape, running: { url: runningUrl, exitCode } }, null, 2));
process.exit(3);
