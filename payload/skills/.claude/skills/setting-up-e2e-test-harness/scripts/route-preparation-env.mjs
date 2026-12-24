#!/usr/bin/env node
// 目的: 準備情報の下書きと secrets の利用者から、次に進む step を決める。login は、ログインの前とあとの件数を、一時のテスト専用の利用者で数えるか、既にある利用者で数えるか、数えないかを決める。stop は、この実行でテスト用の環境を立てたか(止める step へ進むか)を決める。ask は、追加できない利用者とデータを、ユーザーに追加してもらうかを決める。
// 引数: <login か stop> "<準備情報の下書きの JSON>" "<e2e のフォルダ>" か、ask "<追加する利用者とデータの決定の JSON>" "<ユーザーの回答か「なし」>"
// 読むもの: <準備情報の下書きの JSON> の アカウント.addMethod と 環境.shape.shape、login のときは check-users-env.mjs が読む secrets の 2 つのファイル(値は出さない)。ask のときは、追加する利用者とデータの決定の JSON の 追加するもの の 手段
// 書くもの: なし(決めた行き先の語を標準出力に 1 行出す)
// 終了コード: login は、0 が一時のテスト専用の利用者で数える(addMethod が「追加できない: 」で始まらない)、5 が既にある利用者で数える(users が 1 人以上)、6 が数えない。stop は、0 が「実行のたびに立てて止める」、5 が「起動済みのテスト専用の環境を使う」。ask は、0 が追加できない件があり、まだ聞いていない、5 が追加できない件がないか、もう聞いた。2 は呼び出しの誤りか、読めない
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
const [kind, draft, e2e, ...extra] = process.argv.slice(2);
if (!['login', 'stop', 'ask'].includes(kind) || !draft || !e2e || extra.length > 0) {
  stop('route-preparation-env.mjs の引数が違う', 'node route-preparation-env.mjs <login か stop> "<準備情報の下書きの JSON>" "<e2e のフォルダ>" か、node route-preparation-env.mjs ask "<追加する利用者とデータの決定の JSON>" "<ユーザーの回答か「なし」>" の形で実行し直す。');
}
let data;
try {
  data = JSON.parse(fs.readFileSync(draft, 'utf8'));
} catch (e) {
  stop(`${kind === 'ask' ? '追加する利用者とデータの決定' : '準備情報の下書き'} ${draft} を読めない(${e.message})。`, `${draft} を書いた step から、もう一度実行する。`);
}
if (kind === 'ask') {
  // 3 つ目の引数は、ask のときだけ ユーザーの回答を受ける
  const cannot = (data['追加するもの'] ?? []).filter((x) => x?.手段 === '追加できない');
  const ask = cannot.length > 0 && e2e !== '追加した';
  console.log(ask ? '聞く' : '聞かない');
  process.exit(ask ? 0 : 5);
}
const c = data.categories ?? {};
if (kind === 'stop') {
  const shape = c['環境']?.shape?.shape?.value;
  console.log(shape === '実行のたびに立てて止める' ? '止める' : '止めない');
  process.exit(shape === '実行のたびに立てて止める' ? 0 : 5);
}
// 前の版が書いた準備情報の字(「足せない: 」「e2e の seed で足す」)も受け付ける。
const addMethod = (c['アカウント']?.addMethod?.value ?? '').replace(/^足せない: /, '追加できない: ').replace(/^e2e の seed で足す/, 'e2e の seed で追加する');
if (!addMethod.startsWith('追加できない: ')) { console.log('一時のテスト専用の利用者'); process.exit(0); }
const r = spawnSync(process.execPath, [path.join(here, 'check-users-env.mjs'), e2e], { encoding: 'utf8' });
if (r.status !== 0) {
  const first = (r.stderr || '').split('\n').find((l) => l !== '') ?? '出力なし';
  stop(`利用者の定義のファイルを確かめられない(${first})。`, `${e2e}/ を読めるかを確かめてから、もう一度依頼する。`);
}
const users = JSON.parse(r.stdout).users ?? [];
console.log(users.length > 0 ? '既にある利用者' : '数えない');
process.exit(users.length > 0 ? 5 : 6);
