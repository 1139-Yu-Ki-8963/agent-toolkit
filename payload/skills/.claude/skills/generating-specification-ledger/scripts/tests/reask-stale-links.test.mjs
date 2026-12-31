#!/usr/bin/env node
// 目的: 前の回の spec.db があり、「同じ仕様か」の承認で番号を引き継いだあとに、中身が変わった承認済みのつながりが、聞き直しの候補に出て、承認すると今の指紋に書き換わり、却下すると表から外れて承認の記録に残り、今は決めないと答えると前の指紋のまま残って要確認として出ることと、聞き直しの答えのないつながりが残るときは、書き出しが外れとして止まることを確かめる
// 引数: なし
// 読むもの: ../ のスクリプトと、./pipeline-helper.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contentHash, openLedger } from '../../../共通/scripts/台帳の部品.mjs';
import { decideMarks } from '../../../共通/scripts/台帳の部品.mjs';
import { answerAll, inputArgs, runScript } from './pipeline-helper.mjs';
import { put, tmpDir } from './ledger-fixture.mjs';
import { test } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

test('reask-stale-links の確かめ', { skip: AJV_SKIP }, async () => {
const tmp = tmpDir('reask-stale-links-');
const must = (r, what) => { assert.equal(r.status, 0, `${what}: ${r.stdout}${r.stderr}`); return r; };
const q = (work, sql, ...a) => { const d = openLedger(path.join(work, 'spec.db')); const rows = d.prepare(sql).all(...a); d.close(); return rows; };
// 候補ごとに答えの語を決めて書き、反映する(聞き方がユーザー確認か番号付きの一覧のときだけ)。候補の一覧を返す
const answerBy = (work, wordOf) => {
  const list = JSON.parse(must(runScript('decide-ask-mode.mjs', [work]), 'decide-ask-mode').stdout);
  const dir = path.join(work, '答え');
  fs.mkdirSync(dir, { recursive: true });
  // 人が書く答えの文と同じ形にするため、答えの語に「する」を付ける。「今は決めない」は、それだけで文なので、付けた「する」を外す
  if (list.聞き方 === 'ユーザー確認') for (const c of list.候補) fs.writeFileSync(path.join(dir, `候補${c.候補の番号}.txt`), `${wordOf(c)}する`.replace('今は決めないする', '今は決めない'));
  // 番号が 1 件もない答えの語は、読めない答えになるので、答えの文から除く(番号のない語の文は、空白で終わる)
  else if (list.聞き方 === '番号付きの一覧') fs.writeFileSync(path.join(dir, '全件.txt'), ['承認', '却下', '今は決めない'].map((w) => `${w} ${list.候補.filter((c) => wordOf(c) === w).map((c) => c.候補の番号).join(',')}`).filter((t) => !t.endsWith(' ')).join(' '));
  else throw new Error(`聞き方 ${list.聞き方} は、この確かめでは扱わない`);
  must(runScript('apply-answers.mjs', [work]), 'apply-answers');
  return list.候補;
};
try {
  // 小さい見本: 要件、基本設計、詳細設計が 1 件ずつ(文書の番号を持たない箇条書き)。コードとテストは、フォルダだけ
  const root = path.join(tmp, 'p');
  const REQ = put(root, 'docs/要件/貸出.md', '# 貸出\n\n- 会員は、本を借りられる\n');
  const BD = put(root, 'docs/基本設計/貸出.md', '# 貸出の設計\n\n- 貸出の画面で、会員証と本のバーコードを読み取る\n');
  const DD = put(root, 'docs/詳細設計/貸出.md', '# 貸出の処理\n\n- 会員証の番号から会員を引き、借りている冊数を確かめる\n');
  put(root, 'src/placeholder.txt', 'x\n');
  put(root, 'tests/placeholder.txt', 'x\n');
  const run1 = path.join(tmp, 'run1');
  for (const [name, args] of [['parse-sources.mjs', [run1, ...inputArgs(root)]], ['assign-spec-numbers.mjs', [run1]], ['link-by-number.mjs', [run1]]]) must(runScript(name, args), name);
  // 人が承認した 2 つのつながり(要件と基本設計、基本設計と詳細設計)を、承認したときの両端の指紋と一緒に書く
  {
    const d = openLedger(path.join(run1, 'spec.db'));
    const fp = (t, no) => d.prepare(`SELECT fp FROM ${t} WHERE spec_no = ?`).get(no).fp;
    const approve = (up, upFp, down, downFp) => Number(d.prepare("INSERT INTO approval(kind, approved_by, approved_at, answer_text, content_hash, subject) VALUES('つながり', 'テストの承認者', '2026-01-01', '承認する', ?, ?)").run(contentHash('つながり', up, upFp, down, downFp), `${up} ${down}`).lastInsertRowid);
    const [r, b, dd] = [fp('requirement', 'REQ-0001'), fp('basic_design', 'BD-0001'), fp('detailed_design', 'DD-00001')];
    d.prepare("INSERT INTO req_basic_link(req, bd, req_fp, bd_fp, origin, approval_id) VALUES('REQ-0001', 'BD-0001', ?, ?, '承認', ?)").run(r, b, approve('REQ-0001', r, 'BD-0001', b));
    d.prepare("INSERT INTO basic_detail_link(bd, dd, bd_fp, dd_fp, origin, approval_id) VALUES('BD-0001', 'DD-00001', ?, ?, '承認', ?)").run(b, dd, approve('BD-0001', b, 'DD-00001', dd));
    d.close();
  }
  answerAll(run1);
  const out = path.join(tmp, '仕様管理');
  must(runScript('write-ledger.mjs', [run1, out]), 'write-ledger(前の回)');

  // 前の回を作ったあと、基本設計の 1 行と詳細設計の 1 行の文を少し変える
  fs.writeFileSync(BD, fs.readFileSync(BD, 'utf8').replace('バーコードを読み取る', 'バーコードを読み取って確かめる'));
  // 詳細設計の文を 1 か所書き換え、承認したときの指紋と違う文にする
  fs.writeFileSync(DD, fs.readFileSync(DD, 'utf8').replace('冊数を確かめる', '冊数を確かめて記録する'));
  const rerun = (name) => {
    const w = path.join(tmp, name);
    for (const [script, args] of [['parse-sources.mjs', [w, ...inputArgs(root), '--prev', path.join(out, 'spec.db')]], ['assign-spec-numbers.mjs', [w]], ['link-by-number.mjs', [w]]]) must(runScript(script, args), script);
    return w;
  };
  // 聞き直しの答えごとに、結果を確かめる
  const scenario = (name, wordForReask) => {
    const w = rerun(name);
    // 1 回目の候補: 文が少し変わった 2 つの記載の「同じ仕様か」(番号を引き継ぐ)と、変わった記載の指紋で聞き直す、上流なしか下流なしの候補
    const first = answerBy(w, (c) => (c.種類 === '同じ仕様か' ? '承認' : '却下'));
    assert.equal(first.filter((c) => c.種類 === '同じ仕様か').length, 2, '同じ仕様かの問い合わせが 2 件');
    // 期待の並びと比べるため、番号の順に並べる
    assert.deepEqual(q(w, 'SELECT spec_no, status FROM basic_design ORDER BY spec_no').map((x) => `${x.spec_no}:${x.status}`), ['BD-0001:有効'], '番号を引き継ぐ');
    // 引き継いだあとの中身で、承認したときの両端の指紋が今と違う承認済みのつながりが、聞き直しの候補になる
    assert.equal(q(w, "SELECT COUNT(*) AS n FROM req_basic_link WHERE req_fp <> (SELECT fp FROM requirement WHERE spec_no = 'REQ-0001') OR bd_fp <> (SELECT fp FROM basic_design WHERE spec_no = 'BD-0001')")[0].n, 1, '承認の指紋は、まだ前の指紋のまま');
    // 聞き直しの答えがないままでは、書き出しが外れとして止まる
    const blocked = runScript('write-ledger.mjs', [w, path.join(tmp, `${name}-out`), '--overwrite']);
    assert.equal(blocked.status, 1);
    assert.ok(blocked.stderr.includes('聞き直しの答えも、今は決めないの答えもない承認(つながり、上流なし、下流なし)が 2 件ある'), blocked.stderr);
    assert.ok(!fs.existsSync(path.join(tmp, `${name}-out`)), '外れたときは、何も書かない');
    // 聞き直しを聞く(候補が 0 件になるまで、聞いて反映することをくり返す)
    const second = answerBy(w, (c) => (c.種類 === '聞き直し' ? wordForReask(c) : '却下'));
    const reasks = second.filter((c) => c.種類 === '聞き直し');
    assert.equal(reasks.length, 2, '承認済みのつながり 2 件が、聞き直しの候補になる');
    assert.ok(reasks.every((c) => c.質問の文.includes('承認したあとに記載が変わりました')));
    return w;
  };

  // 承認する: 両端の指紋が今の指紋に書き換わり、承認の記録に今の指紋で行が増える
  const wYes = scenario('yes', () => '承認');
  assert.equal(JSON.parse(must(runScript('decide-ask-mode.mjs', [wYes]), 'もう一度').stdout).聞き方, 'なし');
  const dYes = openLedger(path.join(wYes, 'spec.db'));
  assert.equal(dYes.prepare("SELECT COUNT(*) AS n FROM req_basic_link l JOIN requirement r ON r.spec_no = l.req JOIN basic_design b ON b.spec_no = l.bd WHERE l.req_fp = r.fp AND l.bd_fp = b.fp AND l.state = '有効'").get().n, 1);
  assert.equal(dYes.prepare("SELECT COUNT(*) AS n FROM basic_detail_link l JOIN basic_design b ON b.spec_no = l.bd JOIN detailed_design d ON d.spec_no = l.dd WHERE l.bd_fp = b.fp AND l.dd_fp = d.fp").get().n, 1);
  // 期待の並びと比べるため、承認を書いた順に並べる
  const reaskRows = dYes.prepare("SELECT kind, content_hash, subject FROM approval WHERE kind = '聞き直し承認' ORDER BY approval_id").all();
  assert.equal(reaskRows.length, 2);
  const fpNow = (t, no) => dYes.prepare(`SELECT fp FROM ${t} WHERE spec_no = ?`).get(no).fp;
  assert.equal(reaskRows[0].content_hash, contentHash('つながり', 'REQ-0001', fpNow('requirement', 'REQ-0001'), 'BD-0001', fpNow('basic_design', 'BD-0001')), '承認の記録は、今の指紋で行を追記する');
  assert.equal(reaskRows[1].content_hash, contentHash('つながり', 'BD-0001', fpNow('basic_design', 'BD-0001'), 'DD-00001', fpNow('detailed_design', 'DD-00001')));
  dYes.close();
  answerAll(wYes);
  must(runScript('write-ledger.mjs', [wYes, path.join(tmp, 'yes-out')]), '承認したあとの書き出し');
  const fin = openLedger(path.join(tmp, 'yes-out', 'spec.db'));
  assert.equal(decideMarks(fin).get('REQ-0001')[0], 1, '基本設計の欄は疎通あり');
  assert.equal(decideMarks(fin).get('REQ-0001')[1], 1, '詳細設計の欄は疎通あり');
  fin.close();

  // 却下する: つながりが表から外れ、却下の行が承認の記録に残る
  const wNo = scenario('no', () => '却下');
  assert.equal(q(wNo, 'SELECT COUNT(*) AS n FROM req_basic_link')[0].n, 0);
  assert.equal(q(wNo, 'SELECT COUNT(*) AS n FROM basic_detail_link')[0].n, 0);
  assert.equal(q(wNo, "SELECT COUNT(*) AS n FROM approval WHERE kind = '聞き直し却下'")[0].n, 2);

  // 今は決めない: 前の指紋のまま残り、書き出しは通り、仕様管理票で要確認(承認のあとの変更)として出る
  const wLater = scenario('later', () => '今は決めない');
  assert.equal(q(wLater, 'SELECT COUNT(*) AS n FROM req_basic_link')[0].n, 1);
  assert.equal(q(wLater, "SELECT COUNT(*) AS n FROM approval WHERE kind LIKE '聞き直し%'")[0].n, 0);
  assert.equal(JSON.parse(must(runScript('decide-ask-mode.mjs', [wLater]), 'もう一度').stdout).聞き方, 'なし', '今の回では、決めなかった聞き直しを、もう一度聞かない');
  answerAll(wLater);
  must(runScript('write-ledger.mjs', [wLater, path.join(tmp, 'later-out')]), '決めなかったときの書き出し');
  const dl = openLedger(path.join(tmp, 'later-out', 'spec.db'));
  assert.equal(decideMarks(dl).get('REQ-0001')[0], 3, '承認のあとの変更として、要確認');
  dl.close();
  console.log('reask-stale-links.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
});
