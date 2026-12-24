#!/usr/bin/env node
// 目的: 見本を作るコマンドが実行する。架空の小さな貸出業務の文書、コード、テストを一時のフォルダに書き、前の回の spec.db(番号を振り、番号でつないだもの。要件 REQ-0001 と基本設計 BD-0001 のつながりは人が承認したもの)を作ってから、基本設計の文を 1 つ変え、要件を 1 つ消した今の文書、コード、テストを、このスキルのスクリプト(読み直し、疎通、抜け、ずれを決める、書き出し、確かめ)で検査し、見本の仕様管理票と検査の指摘を <見本のフォルダ>/仕様管理/ に書く。日時は決まった値にし、何度流しても同じ中身にする
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの scripts/ のスクリプトと、scripts/tests/ledger-fixture.mjs と scripts/tests/pipeline-helper.mjs が書く架空の見本
// 書くもの: <見本のフォルダ>/仕様管理/spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書き、確かめに合った。1 は見本が確かめに合わない。2 は引数の誤り、見本のフォルダに 仕様管理/ が既にある(何も消さずに止まる)。5 は見本を書けないか、見本を作る途中のスクリプトが止まった
import fs from 'node:fs';
import path from 'node:path';
import { approveLink, buildBaseline, reconcile } from './tests/pipeline-helper.mjs';
import { tmpDir, writeLoanSample } from './tests/ledger-fixture.mjs';

const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length > 0) {
  console.error('理由: 引数が <見本のフォルダ> の 1 個でない');
  console.error('ユーザーが次にすること: node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する');
  process.exit(2);
}
// 理由と次にすることを出して、終了コードを返す(呼ぶ側が一時フォルダを消してから終わる)
const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  return code;
};
function make(tmp) {
  const root = path.join(tmp, 'project');
  writeLoanSample(root);
  const dest = path.join(path.resolve(out), '仕様管理');
  if (fs.existsSync(dest)) return stop(2, `${dest} が既にある`, '見本のフォルダを、仕様管理/ を持たない別のフォルダにして、もう一度実行する');
  const db = buildBaseline(root, dest);
  approveLink(db, 'req_basic_link', 'REQ-0001', 'BD-0001');
  // 今の文書が前の回と違う見本にするために、前の回のあとに、基本設計の文を 1 つ別の文に置き換え、要件を 1 つ空の文字に置き換えて消す
  const edit = (rel, from, to) => { const f = path.join(root, rel); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to)); };
  edit('docs/基本設計/貸出.md', '会員証と本のバーコードを読み取る', '会員証と本のバーコードを読み取って確かめる');
  edit('docs/要件/貸出業務.md', '| R-04 | 貸出の履歴を、会員が自分で見られる | 画面は別に決める |\n', '');
  for (const [name, x] of Object.entries(reconcile(root, dest))) {
    if (x.status !== 0) return stop(name === 'check-outputs.mjs' ? 1 : 5, `見本を作る途中の ${name} が終了コード ${x.status} で終わった(${(x.stderr || x.stdout).trim()})`, '見本のもとのスクリプトと scripts/tests/ のテストを確かめてから、もう一度実行する');
  }
  console.log(`見本を ${dest} に書いた`);
  return 0;
}
const tmp = tmpDir('make-sample-');
try {
  process.exitCode = make(tmp);
} catch (e) {
  process.exitCode = stop(5, `見本を ${path.resolve(out)} に書けない(${String(e.message).split('\n')[0]})`, '見本のフォルダの権限と空き容量を確かめ、途中まで書いた 仕様管理/ があれば消してから、もう一度実行する');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
