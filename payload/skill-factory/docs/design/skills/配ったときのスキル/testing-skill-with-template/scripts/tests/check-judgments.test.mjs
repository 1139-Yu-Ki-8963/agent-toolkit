#!/usr/bin/env node
// 目的: check-judgments.mjs が、2 体の一致を合否にし、割れた組を出して終了コード 3 になり、3 体の多数で決め、引用がない答えと 3 つに割れた組と多数の「決まらない」で終了コード 1 になるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-judgments.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-judgments-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const ref = { パス: 'S1-1-実行の記録.md', 行: 2, 引用: '1-1、2-1' };
const answer = (v1, v2) => [
  { ケース: '1', シナリオ: 'S1', 何回目: 1, 合否: v1, 根拠: ref },
  { ケース: '2', シナリオ: 'S1', 何回目: 1, 合否: v2, 根拠: ref },
];
try {
  const planFile = path.join(tmp, 'テスト計画書.md');
  fs.writeFileSync(planFile, [
    '| 番号 | 確かめ方 | 期待する結果 | 期待の根拠 | 判定 |', '|---|---|---|---|---|',
    '| 1 | スキルを流して確かめる | 通った step を持つ | step 3-3 | AI が読んで判定する |',
    '| 2 | スキルを流して確かめる | 中止しない | step 4-1 | AI が読んで判定する |', '',
    '| シナリオの番号 | 含むケース | 実行の回数 |', '|---|---|---|',
    '| S1 | 1、2 | 1 |', '',
  ].join('\n'));
  const dir = path.join(tmp, 'run');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'S1-1-実行の記録.md'), '## 通った step\n1-1、2-1\n\n## 中止した step\nなし\n');
  const write = (name, value) => {
    const p = path.join(tmp, name);
    fs.writeFileSync(p, JSON.stringify(value));
    return p;
  };

  let r = run(planFile, dir, write('a.json', answer('合格', '合格')), write('b.json', answer('合格', '不合格')));
  assert.equal(r.status, 3, '2 体で割れた組があれば 3');
  let out = JSON.parse(r.stdout);
  assert.equal(out.判定.length, 1, '2 体が一致した組だけを判定にする');
  assert.deepEqual(out.割れた組, ['2:S1-1'], '割れた組を出す');

  r = run(planFile, dir, path.join(tmp, 'a.json'), path.join(tmp, 'b.json'), write('c.json', [answer('合格', '不合格')[1]]));
  out = JSON.parse(r.stdout);
  assert.equal(r.status, 0, '3 体の多数で決まれば 0');
  assert.equal(out.判定.find((j) => j.ケース === '2').合否, '不合格', '3 体の多数で決める');

  r = run(planFile, dir, path.join(tmp, 'a.json'), write('a2.json', answer('合格', '合格')));
  assert.equal(r.status, 0, '2 体の答えがすべて一致すれば 0');
  assert.deepEqual(JSON.parse(r.stdout).割れた組, [], '割れた組がない');

  r = run(planFile, dir, path.join(tmp, 'a.json'), path.join(tmp, 'b.json'), write('d.json', [{ ...answer('合格', '決まらない')[1] }]));
  assert.equal(r.status, 1, '3 つに割れたら 1');
  assert.match(r.stderr, /^理由: 3 体の答えが 3 つに割れたか/m, '3 体のときの理由の行を出す');
  assert.match(r.stderr, /^ユーザーが次にすること: fixing-test-plan で/m, 'ユーザーが次にすることの行を出す');

  const noQuote = answer('合格', '合格').map((a) => ({ ...a, 根拠: { ...ref, 引用: 'ない文' } }));
  r = run(planFile, dir, write('e.json', noQuote), write('f.json', noQuote));
  assert.equal(r.status, 1, '引用がその行にない答えは決まらないとし、多数が決まらないなら 1');
  assert.match(r.stderr, /^理由: 判定者の返り値の形が違うか、合否が決まらない組がある/m, '2 体のときの理由の行を出す');

  r = run(planFile, dir, write('g.json', [answer('合格', '合格')[0]]), path.join(tmp, 'a.json'));
  assert.equal(r.status, 1, '組が足りないときは 1');

  assert.equal(run(planFile, dir, path.join(tmp, 'a.json')).status, 2, '返り値が 1 つだけのときは 2');
  console.log('check-judgments.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
