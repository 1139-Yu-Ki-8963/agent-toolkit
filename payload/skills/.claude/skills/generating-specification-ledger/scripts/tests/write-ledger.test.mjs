#!/usr/bin/env node
// 目的: write-ledger.mjs が、作業中の spec.db から spec.db(回を追加)、spec.sql(.dump と同じ文字)、仕様管理票.html を最終の置き場に直接書き、中身が同じファイルを書かず、すべて同じときは終了コード 3 になり、違うファイルがあって --overwrite がないときに書かずに終了コード 4 で上書きするパスを出し、途中の表を最終の spec.db に入れず、前の回の行を残すことと、検査の指摘の記録の表 finding_record を持つ前の回の spec.db を渡しても、最後まで書き出して、その行と索引を残すことを確かめる
// 引数: なし
// 読むもの: ../write-ledger.mjs と、見本の準備と結果の確かめに使う ../dump-ledger-sql.mjs、../parse-sources.mjs、../assign-spec-numbers.mjs、../link-by-number.mjs、../check-inputs.mjs、../find-unlinked-groups.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { currentRunId, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { dumpLedgerSql } from '../../../共通/scripts/台帳の部品.mjs';
import { answerAll, inputArgs, prepare, runScript } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('write-ledger の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('write-ledger-');
try {
  const root = path.join(tmp, 'p');
  const work = path.join(tmp, 'work');
  prepare(root, work, 'link');
  const out = path.join(tmp, '仕様管理');
  const names = ['spec.db', 'spec.sql', '仕様管理票.html'];
  // 人の答えがない項目(上流か下流のつながりがなく、答えもない記載)が残るときは、何も書かずに、終了コード 1 で止まる
  const early = runScript('write-ledger.mjs', [work, out]);
  assert.equal(early.status, 1);
  assert.ok(early.stderr.includes('人の答えがまだない項目がある') && early.stderr.includes('上流か下流のつながりがなく'), early.stderr);
  assert.ok(!fs.existsSync(out), '外れたときは、何も書かない');
  answerAll(work);
  // 初回: 3 つのファイルを書く
  const r1 = runScript('write-ledger.mjs', [work, out]);
  assert.equal(r1.status, 0, r1.stderr);
  const j1 = JSON.parse(r1.stdout);
  assert.deepEqual(j1.書いたファイルの一覧.map((p) => path.basename(p)), names);
  assert.deepEqual(j1.変更なしの一覧, []);
  for (const n of names) assert.ok(fs.existsSync(path.join(out, n)), n);
  // spec.sql は、spec.db の .dump と同じ文字。途中の表は、最終の spec.db に入らない
  const db = openLedger(path.join(out, 'spec.db'));
  assert.equal(fs.readFileSync(path.join(out, 'spec.sql'), 'utf8'), dumpLedgerSql(db));
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((x) => x.name);
  assert.ok(!tables.includes('entry_now') && !tables.includes('proposal_group'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM requirement').get().n, 7);
  db.close();
  const html = fs.readFileSync(path.join(out, '仕様管理票.html'), 'utf8');
  assert.ok(html.includes('<p class="so-sub" id="meta">要確認 7 件(仕様 7 件)</p>'));
  // 同じ中身を書き直しても、書かない(全件が変更なし)
  const r2 = runScript('write-ledger.mjs', [work, out]);
  assert.equal(r2.status, 3, r2.stderr);
  assert.deepEqual(JSON.parse(r2.stdout), { 書いたファイルの一覧: [], 変更なしの一覧: j1.書いたファイルの一覧 });
  // 受入条件 13 と同じ入力で同じ中身: 別の作業フォルダから流しても、同じ HTML と spec.sql
  const work2 = path.join(tmp, 'work2');
  prepare(path.join(tmp, 'p2'), work2, 'link');
  answerAll(work2);
  const out2 = path.join(tmp, '仕様管理2');
  assert.equal(runScript('write-ledger.mjs', [work2, out2]).status, 0);
  for (const n of names.slice(1)) assert.equal(fs.readFileSync(path.join(out2, n), 'utf8'), fs.readFileSync(path.join(out, n), 'utf8'), n);
  // 前の回があり、中身が変わるとき: --overwrite がなければ書かず、終了コード 4 で、上書きするパスを 1 行ずつ出す
  fs.writeFileSync(path.join(root, 'docs', '要件', '追加.md'), '# 追加\n\n追加した要件です。\n');
  const work3 = path.join(tmp, 'work3');
  assert.equal(runScript('parse-sources.mjs', [work3, ...inputArgs(root), '--prev', path.join(out, 'spec.db')]).status, 0);
  assert.equal(runScript('assign-spec-numbers.mjs', [work3]).status, 0);
  assert.equal(runScript('link-by-number.mjs', [work3]).status, 0);
  answerAll(work3);
  const before = names.map((n) => fs.readFileSync(path.join(out, n)));
  const r3 = runScript('write-ledger.mjs', [work3, out]);
  assert.equal(r3.status, 4);
  assert.deepEqual(r3.stdout.trim().split('\n').map((p) => path.basename(p)), names);
  names.forEach((n, i) => assert.ok(fs.readFileSync(path.join(out, n)).equals(before[i]), `${n} は、書かれていない`));
  const r4 = runScript('write-ledger.mjs', [work3, out, '--overwrite']);
  assert.equal(r4.status, 0, r4.stderr);
  const fin = openLedger(path.join(out, 'spec.db'));
  assert.equal(fin.prepare('SELECT COUNT(*) AS n FROM run').get().n, 2, '前の回の行を残して、回を追加する');
  assert.equal(fin.prepare('SELECT COUNT(*) AS n FROM requirement').get().n, 8);
  assert.equal(fin.prepare("SELECT COUNT(*) AS n FROM entry_version WHERE spec_no = 'REQ-0001'").get().n, 2);
  fin.close();
  // 仕様管理票を検査するスキル(reconciling-specification-layers)が、表 finding_record と索引を足した spec.db を、前の回として渡しても、解析から書き出しと確かめまで終わり、前の回の指摘の行が残る
  const checked = openLedger(path.join(out, 'spec.db'));
  const lastRun = currentRunId(checked);
  checked.exec('CREATE TABLE finding_record(run_id INTEGER NOT NULL, no TEXT NOT NULL, target_fp TEXT NOT NULL, quote_fp TEXT NOT NULL, target TEXT NOT NULL, rule TEXT NOT NULL, file TEXT, line INTEGER, quote TEXT, message TEXT NOT NULL)');
  checked.exec('CREATE INDEX i_finding_record_run ON finding_record(run_id)');
  const putFinding = checked.prepare('INSERT INTO finding_record(run_id, no, target_fp, quote_fp, target, rule, file, line, quote, message) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  putFinding.run(lastRun, 'F001', '0123456789abcdef', 'fileQuote/v1:0123', 'REQ-0001', 'spec-gap', '要件/貸出.md', 3, "引用の'文", '下流がない');
  putFinding.run(lastRun, 'F002', 'fedcba9876543210', 'fileQuote/v1:4567', 'BD-0004', 'spec-orphan', null, null, null, '上流がない');
  checked.close();
  const findings = (file) => {
    const d = openLedger(file);
    // 書き出す前と後の行を比べるため、書いた順に並べる
    const rows = d.prepare('SELECT * FROM finding_record ORDER BY rowid').all().map((x) => ({ ...x }));
    d.close();
    return rows;
  };
  const kept = findings(path.join(out, 'spec.db'));
  const work4 = path.join(tmp, 'work4');
  for (const [name, args] of [['check-inputs.mjs', [...inputArgs(root), '--ledger', out]], ['parse-sources.mjs', [work4, ...inputArgs(root), '--prev', path.join(out, 'spec.db')]], ['assign-spec-numbers.mjs', [work4]], ['link-by-number.mjs', [work4]], ['find-unlinked-groups.mjs', [work4]]]) {
    const r = runScript(name, args);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
  }
  answerAll(work4);
  const r6 = runScript('write-ledger.mjs', [work4, out, '--overwrite']);
  assert.equal(r6.status, 0, r6.stderr);
  assert.equal(kept.length, 2);
  assert.deepEqual(findings(path.join(out, 'spec.db')), kept, '前の回の指摘の行が残る');
  const sql6 = fs.readFileSync(path.join(out, 'spec.sql'), 'utf8');
  assert.ok(sql6.includes("INSERT INTO finding_record VALUES(2,'F001','0123456789abcdef','fileQuote/v1:0123','REQ-0001','spec-gap','要件/貸出.md',3,'引用の''文','下流がない');"), 'spec.sql にも、指摘の行が出る');
  assert.ok(sql6.includes('CREATE INDEX i_finding_record_run ON finding_record(run_id);'));
  const verified = runScript('write-ledger.mjs', ['--verify', out]);
  assert.equal(verified.status, 0, verified.stderr);
  // 書き出し先に書けないとき
  const blocked = path.join(tmp, 'file');
  fs.writeFileSync(blocked, 'x');
  const r5 = runScript('write-ledger.mjs', [work3, path.join(blocked, '仕様管理'), '--overwrite']);
  assert.equal(r5.status, 1);
  // 一時フォルダのパスは実行のたびに変わるので、理由の語と外れの内容の間を .* とする
  assert.match(r5.stderr, /理由: .*に書けない/);
  assert.equal(runScript('write-ledger.mjs', [path.join(tmp, 'ない'), out]).status, 1);
  assert.equal(runScript('write-ledger.mjs', [work]).status, 2);
  assert.equal(runScript('write-ledger.mjs', [work, out], { SPEC_LEDGER_NO_SQLITE: '1' }).status, 5, 'node:sqlite を使えない版');
  assert.equal(runScript('write-ledger.mjs', [work, out, '--ほか']).status, 2);
  console.log('write-ledger.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
