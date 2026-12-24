#!/usr/bin/env node
// 目的: secrets の 2 つのファイルの利用者がテスト用の環境にあるかを、利用者の表を読むコマンドの出力で確かめる。add のときは、決めた追加するコマンドを 1 件ずつ実行する。ID とパスワードの字は出さない
// 引数: find "<利用者の確かめ方の JSON>" "<e2e のフォルダ>" か、add "<追加する利用者とデータの決定の JSON>" "<e2e のフォルダ>"
// 読むもの: 渡された JSON、<e2e のフォルダ>/secrets/users.env と secrets/generated.env(値は出さない)、コマンドの出力、add の欄「標準入力のファイル」が指すファイル
// 書くもの: add のときは、追加するコマンドがテスト用の環境に書く行。標準出力に、find は JSON({"ない利用者": [<名前>]})、add は JSON({"追加した結果": [{"名前", "手段", "コマンド", "終了コード", "出力"}], "追加できない利用者": [{"名前", "理由"}]})
// 終了コード: 0 は確かめたか、実行し終えた(追加するコマンドの終了コードが 0 でない件も、出力の欄「終了コード」に持つ)。2 は呼び出しの誤りか、読めないか、コマンドを起動できないか、利用者の表を読むコマンドが 0 で終わらない。標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行を出す
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSecrets } from './check-users-env.mjs';

const masker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'read-masked.mjs');
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
// maxBuffer(64 * 1024 * 1024): 利用者の表の出力は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
const MAX = 64 * 1024 * 1024;
// 記号を正規表現の字として扱わせず、ID をそのままの字で探すため
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
// ID「1」が「10」に、「tanaka」が「tanaka-2」に当たらないように、前後が名前の字でない所だけを数える
const has = (text, id) => new RegExp(`(?<![\\w@.+-])${escape(id)}(?![\\w@+-]|\\.\\w)`, 'u').test(text);

// read-masked.mjs の出力の、頭の行番号とタブを外した中身だけを取り出すため
const LINE = /^\s*\d+\t(.*)$/u;

const [mode, file, e2e, ...extra] = process.argv.slice(2);
if (!['find', 'add'].includes(mode) || !file || !e2e || extra.length > 0) stop('find-and-add-users.mjs の引数の形が違う。', 'node find-and-add-users.mjs <find か add> "<決めた結果の JSON>" "<e2e のフォルダ>" の形で実行し直す。');
let dataSpec;
try { dataSpec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`${file} を読めない(${e.message})。`, `${file} を書いた step から、もう一度実行する。`); }
const app = path.dirname(path.resolve(e2e));
let users;
try { users = readSecrets(e2e).users; } catch { stop(`${e2e}/secrets/ の利用者のファイルを読めない。`, `${e2e}/secrets/ の読み取りの権限を確かめてから、もう一度依頼する。`); }
const userOf = (name, source) => users.find((u) => u.key === name && (!source || u.file === source));
const launch = (argv, options = {}) => {
  const r = spawnSync(argv[0], argv.slice(1), { cwd: app, encoding: 'utf8', maxBuffer: MAX, ...options });
  if (r.error) stop(`コマンド ${argv[0]} を起動できない(${r.error.code ?? r.error.message})。`, `${argv[0]} をこのマシンで実行できるかを確かめてから、もう一度依頼する。`);
  return r;
};

if (mode === 'find') {
  const missing = [];
  if (dataSpec.確かめる利用者.length > 0) {
    const r = launch(dataSpec.読むコマンド);
    if (r.status !== 0) stop(`利用者の表を読むコマンド ${dataSpec.読むコマンド[0]} の終了コードが ${r.status} だった。`, 'テスト用の環境が立っているかと、データ.kinds の欄 read の手段がこのマシンで実行できるかを確かめてから、もう一度依頼する。');
    for (const name of dataSpec.確かめる利用者) {
      const id = userOf(name)?.id;
      if (!id) stop(`利用者 ${name} が、secrets の 2 つのファイルにない。`, `${e2e}/secrets/users.env に、${name} の 3 行があるかを確かめてから、もう一度依頼する。`);
      if (!has(r.stdout, id)) missing.push(name);
    }
  }
  console.log(JSON.stringify({ ない利用者: missing }, null, 2));
} else {
  const done = [];
  const cannot = [];
  for (const x of dataSpec.追加するもの) {
    if (x.手段 === '追加できない') { cannot.push({ 名前: x.中身, 理由: x.理由 }); continue; }
    // テスト専用の利用者の値は、コマンドの引数に出さず、環境変数で渡す
    const user = x.種類 === '追加した利用者' ? userOf(x.中身, 'generated.env') : null;
    const options = { env: user ? { ...process.env, E2E_TEMP_ID: user.id, E2E_TEMP_PASSWORD: user.password } : process.env };
    if (x.標準入力のファイル) {
      try { options.input = fs.readFileSync(path.resolve(app, x.標準入力のファイル)); } catch { stop(`標準入力のファイル ${x.標準入力のファイル} を読めない。`, `${x.標準入力のファイル} があるかを確かめてから、もう一度依頼する。`); }
    }
    const r = launch(x.コマンド, options);
    const m = spawnSync(process.execPath, [masker, '--stdin', '--secrets', e2e], { input: `${r.stdout ?? ''}${r.stderr ?? ''}`, encoding: 'utf8', maxBuffer: MAX });
    // 伏せる処理が失敗したときに、伏せていない出力を出さないため
    const out = m.status === 0 ? m.stdout.split('\n').map((l) => LINE.exec(l)?.[1]).filter((l) => l?.trim()).slice(-10).join('\n') : '出力を伏せられないので、出さない';
    done.push({ 名前: x.中身, 手段: x.手段, コマンド: x.コマンド.join(' '), 終了コード: r.status, 出力: out === '' ? 'なし' : out });
  }
  console.log(JSON.stringify({ 追加した結果: done, 追加できない利用者: cannot }, null, 2));
}
