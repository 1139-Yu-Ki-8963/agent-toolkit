#!/usr/bin/env node
// 目的: 100 万行規模(要件 2,687 件、コード 1,159,292 行以上)の文書、コード、テストを一時のフォルダへ作り、前の回の spec.db を作ったあとに、文書の文とコードの関数を変えた今の文書、コード、テストを、読み直し、疎通の記号を決める固定の SQL、spec.sql と仕様管理票.html と検査の指摘.sarif.json の書き出し、書いたあとの確かめまでが、上限の時間(5 分)以内に終わることを、実際に流して確かめる。2 回目(前の回の検査の結果あり)でも、仕様の番号が変わらず、上限の時間以内に終わることを確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、make-large-fixture.mjs が作る見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す。作った文書、コード、テストは、スキルのフォルダに置かない)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { TARGET, makeLargeFixture } from './make-large-fixture.mjs';
import { buildBaseline, inputArgs, runScript } from './pipeline-helper.mjs';
import { tmpDir } from './ledger-fixture.mjs';
import test from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

// Ajv を使う処理を通るので、.tools/ に Ajv 一式がそろわないときは飛ばす
test('large-reconcile', { skip: AJV_SKIP }, async () => {
// 読み直しからクエリと HTML の作成までの上限の時間(要件定義書の章 4 の「かけてよい時間」)
const LIMIT_MS = 5 * 60 * 1000;
const tmp = tmpDir('large-reconcile-');
try {
  const root = path.join(tmp, 'project');
  const fx = makeLargeFixture(root);
  assert.equal(fx.要件, TARGET.要件);
  assert.ok(fx.コードの行 >= TARGET.コードの行, `コードの行 ${fx.コードの行}`);
  const spec = path.join(tmp, '仕様管理');
  buildBaseline(root, spec);
  const db0 = openLedger(path.join(spec, 'spec.db'));
  // 検査のあとの番号の一覧とそのまま比べられるように、番号の順に並べる
  const specNos = db0.prepare('SELECT spec_no FROM requirement ORDER BY spec_no').all().map((x) => x.spec_no);
  const bdCount = db0.prepare('SELECT COUNT(*) AS n FROM basic_design').get().n;
  db0.close();
  assert.equal(specNos.length, TARGET.要件);
  // 前の回のあとに、要件の文を 1 つ(文書の番号が同じ)、基本設計の文を 1 つ変え、要件を 1 つ消し、関数を 1 つ消す
  // ファイルの並びは OS で変わり得るので、名前の順に並べて、毎回同じ 1 つ目を選ぶ
  const first = fs.readdirSync(path.join(root, 'docs', '要件')).sort()[0];
  const reqFile = path.join(root, 'docs', '要件', first);
  const reqText = fs.readFileSync(reqFile, 'utf8').split('\n');
  // 要件の表のうち、見出しの行と区切りの行を除き、文書の番号(R-<数字>)で始まる要件の行だけを、行の位置と一緒に選ぶ
  const rows = reqText.map((l, i) => [l, i]).filter(([l]) => /^\| R-[0-9]+ \|/.test(l));
  reqText[rows[0][1]] = `${rows[0][0]}(文を変えた)`;
  reqText.splice(rows[1][1], 1);
  fs.writeFileSync(reqFile, reqText.join('\n'));
  // フォルダとファイルの並びは OS で変わり得るので、名前の順に並べて、毎回同じ 1 つ目を選ぶ
  const code = path.join(root, 'src', fs.readdirSync(path.join(root, 'src')).sort()[0]);
  const codeFile = path.join(code, fs.readdirSync(code).sort()[0]);
  // 関数が消えたつながりを作るために、ファイルの最初の関数を、先頭の行から閉じる波括弧の行まで空の文字に置き換える
  fs.writeFileSync(codeFile, fs.readFileSync(codeFile, 'utf8').replace(/export function fn\d+\(a: number\): number \{[\s\S]*?\n\}\n/, ''));
  const flow = () => {
    const t0 = Date.now();
    const outs = {};
    for (const [name, args, script = name] of [['check-inputs.mjs', [spec, ...inputArgs(root)]], ['read-current-entries.mjs', [spec, ...inputArgs(root), '--overwrite']], ['check-layers.mjs', [spec]], ['write-results.mjs', [spec, '--overwrite']], ['verify', ['--verify', spec, ...inputArgs(root)], 'write-results.mjs']]) {
      const r = runScript(script, args);
      assert.ok([0, 3].includes(r.status), `${name}: ${r.stderr}`);
      outs[name] = r.stdout;
    }
    return { ms: Date.now() - t0, outs };
  };
  const one = flow();
  const read1 = JSON.parse(one.outs['read-current-entries.mjs']).今の回;
  assert.equal(read1.回の番号, 2);
  assert.equal(read1.工程ごとの読んだ件数.要件, TARGET.要件 - 1, '消した要件の分、今の要件が減る');
  assert.equal(read1.工程ごとの読んだ件数.基本設計, bdCount);
  assert.equal(read1.読めなかった資料の件数, 0);
  const res1 = JSON.parse(one.outs['check-layers.mjs']).検査の結果;
  assert.equal(res1.仕様の件数, TARGET.要件, '消えた仕様も、仕様の件数に残る');
  assert.ok(res1.要確認の件数 > 0 && res1.要確認の件数 < res1.仕様の件数);
  assert.ok(res1.抜けの件数 > 0);
  assert.ok(one.ms <= LIMIT_MS, `読み直しから確かめまで ${one.ms} ms が、上限 ${LIMIT_MS} ms を超えた`);
  const sarif1 = JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results;
  assert.equal(sarif1.length, res1.抜けの件数 + res1.ずれの件数, '受入条件 14: results の件数が、抜けとずれの合計');
  assert.ok(sarif1.some((r) => r.ruleId === 'spec-orphan'), '消した要件は孤立');
  const html = fs.statSync(path.join(spec, '仕様管理票.html')).size;
  assert.ok(html > 1_000_000, `HTML ${html} バイト`);
  const db1 = openLedger(path.join(spec, 'spec.db'));
  // 前の回の番号の一覧とそのまま比べられるように、番号の順に並べる
  assert.deepEqual(db1.prepare('SELECT spec_no FROM requirement ORDER BY spec_no').all().map((x) => x.spec_no), specNos, '新しい番号を振らない');
  assert.equal(db1.prepare('SELECT COUNT(*) AS n FROM run').get().n, 2);
  const lines = db1.prepare("SELECT SUM(lines) AS n FROM source_file WHERE layer = 'コード'").get().n;
  assert.ok(lines >= TARGET.コードの行 - 200, `解析したコードの行 ${lines}`);
  db1.close();
  // 2 回目: 同じ入力。番号は同じで、前の回と同じ指摘は unchanged
  const two = flow();
  assert.equal(JSON.parse(two.outs['read-current-entries.mjs']).今の回.回の番号, 3);
  assert.deepEqual(JSON.parse(two.outs['check-layers.mjs']).検査の結果, res1, '同じ入力なら同じ件数');
  const sarif2 = JSON.parse(fs.readFileSync(path.join(spec, '検査の指摘.sarif.json'), 'utf8')).runs[0].results;
  assert.ok(sarif2.length === sarif1.length && sarif2.every((r) => r.baselineState === 'unchanged'));
  assert.ok(two.ms <= LIMIT_MS, `2 回目 ${two.ms} ms が、上限を超えた`);
  console.log(`large-reconcile.test.mjs: すべて合格(要件 ${fx.要件} 件、基本設計 ${fx.基本設計} 件、詳細設計 ${fx.詳細設計} 件、コード ${lines} 行、関数 ${fx.関数} 件、テストケース ${fx.テストケース} 件、HTML ${html} バイト、指摘 ${sarif1.length} 件、1 回目 ${(one.ms / 1000).toFixed(1)} 秒、2 回目 ${(two.ms / 1000).toFixed(1)} 秒、上限 ${LIMIT_MS / 1000} 秒)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
