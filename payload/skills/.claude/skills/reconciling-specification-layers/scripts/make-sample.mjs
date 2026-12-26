#!/usr/bin/env node
// 目的: 見本を作るコマンドが実行する。架空の貸出業務の文書、コード、テスト(7 機能)を一時のフォルダに書き、前の回の spec.db(番号を振り、番号でつないだもの。要件 REQ-0001 と基本設計 BD-0001 のつながりと、要件 1 件の「基本設計に書かない」は人が承認したもの)を作ってから、承認した基本設計の文を 1 つ変え、要件を 1 つ消した今の文書、コード、テストを、このスキルのスクリプト(読み直し、疎通、抜け、ずれを決める、書き出し、確かめ)で検査し、見本の仕様管理票と検査の指摘を <見本のフォルダ>/仕様管理/ に、総合テストをまだ書いていないプロジェクトの仕様管理票.html を <見本のフォルダ>/総合テストが対象外/ に、チャットへの表示の見本を <見本のフォルダ>/検査の結果の表示.txt に書く。日時は決まった値にし、何度流しても同じ中身にする
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの scripts/ のスクリプトと、scripts/tests/sample-project.mjs と scripts/tests/pipeline-helper.mjs が書く架空の見本
// 書くもの: <見本のフォルダ>/仕様管理/spec.db、spec.sql、仕様管理票.html、検査の指摘.sarif.json、<見本のフォルダ>/総合テストが対象外/仕様管理票.html、<見本のフォルダ>/検査の結果の表示.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書き、確かめに合った。1 は見本が確かめに合わない。2 は引数の誤り、見本のフォルダに 仕様管理/ が既にある(何も消さずに止まる)。5 は見本を書けないか、見本を作る途中のスクリプトが止まった
import fs from 'node:fs';
import path from 'node:path';
import { approveLink, buildBaseline, reconcile } from './tests/pipeline-helper.mjs';
import { put, tmpDir } from './tests/ledger-fixture.mjs';
import { NOT_WRITTEN, writeSampleProject } from './tests/sample-project.mjs';
import { openLedger } from './ledger-db.mjs';
import { resultLines } from './show-result.mjs';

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
const edit = (root, rel, from, to) => { const f = path.join(root, rel); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to)); };
// 前の回のあとに文書から消す要件。仕様の番号の順が変わらないように、最後の要件の表の末尾に足す
const REMOVED_ROW = '| R-602 | 会員は、本の表紙の画像を見られる | なし |\n';
// 前の回で「基本設計に書かない」と人が承認した状態にする
function approveNotWritten(db, docNo) {
  const ledger = openLedger(db);
  const r = ledger.prepare('SELECT spec_no, fp FROM requirement WHERE doc_no = ?').get(docNo);
  ledger.prepare("INSERT INTO no_downstream(no, layer, fp_at_approval, approved_by, approved_at, approval_id) VALUES(?, '基本設計', ?, '鈴木', '2026-12-01', NULL)").run(r.spec_no, r.fp);
  ledger.close();
}
// 架空のプロジェクト 1 つの前の回を作り、今の文書に変えて、検査する。失敗したら終了コードを返す
function check(root, dest, options) {
  writeSampleProject(root, options);
  const last = 'docs/要件/7_蔵書の検索.md';
  fs.appendFileSync(path.join(root, last), REMOVED_ROW);
  const db = buildBaseline(root, dest);
  approveLink(db, 'req_basic_link', 'REQ-0001', 'BD-0001');
  approveNotWritten(db, NOT_WRITTEN);
  // 今の文書が前の回と違う見本にするために、人が承認した基本設計の文を 1 つ別の文に置き換え、要件を 1 つ消す
  edit(root, 'docs/基本設計/1_貸出.md', '冊数を確かめる', '冊数と延滞を確かめる');
  edit(root, last, REMOVED_ROW, '');
  for (const [name, x] of Object.entries(reconcile(root, dest))) {
    if (x.status !== 0) return stop(name === 'check-outputs.mjs' ? 1 : 5, `見本を作る途中の ${name} が終了コード ${x.status} で終わった(${(x.stderr || x.stdout).trim()})`, '見本のもとのスクリプトと scripts/tests/ のテストを確かめてから、もう一度実行する');
  }
  return 0;
}
function make(tmp) {
  const base = path.resolve(out);
  const dest = path.join(base, '仕様管理');
  if (fs.existsSync(dest)) return stop(2, `${dest} が既にある`, '見本のフォルダを、仕様管理/ を持たない別のフォルダにして、もう一度実行する');
  const code = check(path.join(tmp, 'project'), dest, {});
  if (code) return code;
  // 総合テストをまだ書いていないプロジェクトは、仕様管理票.html だけを見本にする
  const other = path.join(tmp, 'other-out');
  const otherCode = check(path.join(tmp, 'other'), other, { withE2e: false });
  if (otherCode) return otherCode;
  put(base, '総合テストが対象外/仕様管理票.html', fs.readFileSync(path.join(other, '仕様管理票.html'), 'utf8'));
  const [, needs, total] = /要確認 ([0-9]+) 件\(仕様 ([0-9]+) 件\)/.exec(fs.readFileSync(path.join(dest, '仕様管理票.html'), 'utf8'));
  put(base, '検査の結果の表示.txt', resultLines('<作業フォルダ>/仕様管理', Number(needs), Number(total)).join('\n') + '\n');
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
