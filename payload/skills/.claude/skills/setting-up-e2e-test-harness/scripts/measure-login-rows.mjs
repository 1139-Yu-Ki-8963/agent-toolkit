#!/usr/bin/env node
// 目的: 立てたテスト用の環境に、ログインの手段.json の利用者で 1 回ログインし、ログインの前とあとの表ごとの件数を出す。一時の利用者は、乱数のパスワードでこの実行の中だけに作って消す。ID とパスワードの字は出さない
// 引数: --check "<ログインの手段.json>" か、"<準備情報の下書きの JSON>" "<ログインの手段.json>" "<e2e のフォルダ>"
// 読むもの: 準備情報の下書き(データ.db)、ログインの手段.json、references/ログインの手段.schema.json、既にある利用者のときは <e2e のフォルダ>/secrets/users.env(値は出さない)、テスト用の DB
// 書くもの: --check のときはなし。ほかのときは、標準出力に JSON({"利用者", "状態", "形", "ログイン", "前", "あと", "増えた表", "理由"})。一時の利用者は、アプリに追加し、終わる前に消す
// 終了コード: --check は、0 は合う、1 は形に合わないか「決まらない」を持つ。ほかは、0 はログインできて件数を数えた、2 は呼び出しの誤りか、件数を数えられないか、コマンドを起動できない(「理由: 」と「ユーザーが次にすること: 」の 2 行)、5 はログインできなかったか、一時の利用者を追加できないか消せなかった(JSON の「理由」)
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readSecrets } from './check-users-env.mjs';
import { formErrors } from './form-errors.mjs';
import { loginOnce } from './login-with-existing-user.mjs';
import { openTrialDb } from './open-trial-db.mjs';

const TEMP = '一時の利用者';
const UNDECIDED = '決まらない';

// ログインの手段の外れの行を返す。形に合うときだけ、欄の間の食い違いを見る
export function checkWay(way) {
  const errors = formErrors('ログインの手段', way);
  if (errors.length > 0) return errors;
  for (const [k, v] of Object.entries(way)) if (v === UNDECIDED) errors.push(`/${k}: 値が「${UNDECIDED}」で、決めていない。直し方: アプリのログインのコードと文書を追加で調べて決める`);
  const temp = way.利用者 === TEMP;
  if (temp !== (way.名前 === 'なし')) errors.push(`/名前: 利用者が「${way.利用者}」なのに、名前が「${way.名前}」。直し方: 一時の利用者のときは「なし」、既にある利用者のときは secrets/users.env の利用者の <名前> にする`);
  for (const [k, names] of [['追加するコマンド', ['E2E_TEMP_ID', 'E2E_TEMP_PASSWORD']], ['消すコマンド', ['E2E_TEMP_ID']]]) {
    if (temp !== way[k].length > 0) errors.push(`/${k}: 利用者が「${way.利用者}」なのに、コマンドが${way[k].length > 0 ? 'ある' : 'ない'}。直し方: 一時の利用者のときだけ、コマンドと引数を書く`);
    // コマンドが別の名前の利用者を作ると、消し残るので、環境変数で受けていることを確かめる。コマンドがスクリプトのファイルのときは、その中で受けてよい
    else if (temp && way[k].some((a) => /-(?:c|e)$/u.test(a)) && !names.every((n) => way[k].some((a) => a.includes(n)))) errors.push(`/${k}: コマンドの中に、環境変数 ${names.join(' と ')} がない。直し方: 利用者の値を、環境変数で受ける形にする`);
  }
  return errors;
}

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };

// 表ごとの件数を数える関数を返す。DB が 4 つの種類のときは DB の操作で、project のときは、ログインの手段のコマンドで数える
function counter(db, way) {
  if (db) return () => Object.fromEntries(Object.keys(db.ops.listColumns(db.conn)).map((t) => [t, db.ops.countWhere(db.conn, t)]));
  const cmds = Object.entries(way.件数を数えるコマンド);
  if (cmds.length === 0) throw new Error('データ.db.kind が project なのに、ログインの手段の「件数を数えるコマンド」が空');
  return () => Object.fromEntries(cmds.map(([t, argv]) => {
    const r = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8' });
    // 見出しや単位の付いた出力を、件数と読み違えないように、数だけの出力に限る
    if (r.status !== 0 || !/^\d+$/u.test(r.stdout.trim())) throw new Error(`表 ${t} の件数を数えるコマンドが、数だけを出して終了コード 0 で終わらない(終了コード ${r.status ?? r.error?.code})`);
    return [t, Number(r.stdout.trim())];
  }));
}

async function main([infoFile, wayFile, e2e]) {
  let info; let way;
  try { info = JSON.parse(fs.readFileSync(infoFile, 'utf8')); way = JSON.parse(fs.readFileSync(wayFile, 'utf8')); } catch (e) { stop(`準備情報の下書きか、ログインの手段を読めない(${e.message})。`, '2 つの JSON のパスと書き方を確かめてから、もう一度依頼する。'); }
  const bad = checkWay(way);
  if (bad.length > 0) stop(`ログインの手段が、決めた形に合わない(${bad.join('、')})。`, 'アプリのログインの作り(API の URL、欄の名前)を文書に書いてから、もう一度依頼する。');
  const temp = way.利用者 === TEMP;
  const user = temp ? { id: `e2e-${randomBytes(4).toString('hex')}`, password: `Aa1-${randomBytes(18).toString('hex')}` } : null;
  let real = user;
  if (!temp) {
    try { const u = readSecrets(e2e).users.find((x) => x.file === 'users.env' && x.key === way.名前); real = u && { id: u.id, password: u.password }; } catch { real = undefined; }
    if (!real) stop(`secrets/users.env から、利用者 ${way.名前} を読めない。`, `secrets/users.env に、E2E_USER_${way.名前}_ID、E2E_USER_${way.名前}_ROLE、E2E_USER_${way.名前}_PASSWORD の 3 行を置いてから、もう一度依頼する。`);
  }
  const env = temp ? { ...process.env, E2E_TEMP_ID: user.id, E2E_TEMP_PASSWORD: user.password } : process.env;
  const runWay = (k) => {
    const r = spawnSync(way[k][0], way[k].slice(1), { encoding: 'utf8', env });
    return { started: !r.error, status: r.status, why: `${k}の終了コードが ${r.status ?? r.error?.code} だった` };
  };
  const out = { 利用者: way.利用者, 状態: '応答なし', 形: 'なし', ログイン: 'できなかった', 前: {}, あと: {}, 増えた表: {}, 理由: 'なし' };
  const reasons = [];
  let db = null;
  let failed = null;
  let added = false;
  try {
    db = await openTrialDb(info, e2e);
    const count = counter(db, way);
    if (temp) {
      const r = runWay('追加するコマンド');
      if (!r.started) throw new Error(r.why);
      added = true;
      if (r.status !== 0) reasons.push(`一時の利用者を追加できない(${r.why})`);
    }
    if (reasons.length === 0) {
      // 一時の利用者の追加で増えた行を、ログインが書いた行と取り違えないように、追加したあとに前の件数を数える
      out.前 = count();
      const got = await loginOnce({ url: way['ログインの API の URL'], userField: way['ID の欄'], passField: way['パスワードの欄'], loginPage: way.ログインの画面, id: real.id, password: real.password });
      out.状態 = got.status; out.形 = got.shape;
      if (got.ok) {
        out.ログイン = 'できた';
        out.あと = count();
        out.増えた表 = Object.fromEntries(Object.entries(out.あと).filter(([t, n]) => n > (out.前[t] ?? 0)).map(([t, n]) => [t, n - (out.前[t] ?? 0)]));
      } else reasons.push(`ログインできなかった(状態 ${got.status}、形 ${got.shape})`);
    }
  } catch (e) { failed = e; }
  // 途中で止まっても、作った利用者を環境に残さないため
  if (added) { const r = runWay('消すコマンド'); if (r.status !== 0) reasons.push(`一時の利用者を消せない(${r.why})`); }
  db?.close();
  if (failed) stop(`ログインの前とあとの件数を数えられない(${String(failed.message).split('\n')[0]})。`, '準備情報の データ.db の接続と、ログインの手段のコマンドが、このマシンで実行できるかを確かめてから、もう一度依頼する。');
  if (reasons.length > 0) out.理由 = reasons.join('、');
  console.log(JSON.stringify(out, null, 2));
  process.exitCode = reasons.length > 0 ? 5 : 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--check' && args.length === 2) {
    let way;
    try { way = JSON.parse(fs.readFileSync(args[1], 'utf8')); } catch (e) { console.error(`${args[1]} を JSON として読めない(${e.message})。直し方: JSON の書き方を直す`); process.exit(1); }
    const bad = checkWay(way);
    for (const m of bad) console.error(m);
    process.exit(bad.length > 0 ? 1 : 0);
  }
  if (args.length !== 3 || args.some((a) => a.startsWith('--'))) stop('measure-login-rows.mjs の引数の形が違う。', 'node measure-login-rows.mjs "<準備情報の下書きの JSON>" "<ログインの手段.json>" "<e2e のフォルダ>" の形で実行し直す。');
  await main(args);
}
