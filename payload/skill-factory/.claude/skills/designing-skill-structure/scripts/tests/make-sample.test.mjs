#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに分割設計書とテストの見本の議事録の 2 つだけを書き、2 回流しても同じ中身になるかと、隣に designing-skill-phases があるときに、分割設計書の見本がその step 2-3 と step 4-1 の読む章と行を持つかと、引数がないと終了コード 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs、隣のスキルの designing-skill-phases/SKILL.md(あるときだけ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'make-sample.mjs');

test('見本のフォルダに分割設計書.md とテストの見本/議事録.md だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const r1 = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ['テストの見本', '分割設計書.md'].sort());
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'テストの見本')), ['議事録.md']);
    const design = fs.readFileSync(path.join(tmp, '分割設計書.md'), 'utf8');
    const minutes = fs.readFileSync(path.join(tmp, 'テストの見本', '議事録.md'), 'utf8');
    assert.match(design, /^# 議事録の整理のスキルの分割設計書\n/);
    assert.match(design, /## 7\. 切り方の案の一覧/);
    assert.match(minutes, /^# 2026 年 12 月の定例会の議事録\n/);
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, '分割設計書.md'), 'utf8'), design);
    assert.equal(fs.readFileSync(path.join(tmp, 'テストの見本', '議事録.md'), 'utf8'), minutes);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const next = path.join(path.dirname(script), '..', '..', 'designing-skill-phases', 'SKILL.md');
test('分割設計書の見本が、designing-skill-phases の step 2-3 と step 4-1 が読む章と行を、作る順ごとに持つ', { skip: fs.existsSync(next) ? false : '隣に designing-skill-phases がない' }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    const lines = fs.readFileSync(path.join(tmp, '分割設計書.md'), 'utf8').split('\n');
    const skill = fs.readFileSync(next, 'utf8');
    const main = skill.slice(skill.indexOf('### step 2-3 '), skill.indexOf('### step 2-4 '));
    // 見出しの名指しは、step 2-3 が読むリファレンスの章にある
    const title = '分割設計書と要件定義書と聞き取りの記録を読む'; assert.ok(main.includes(`references/判断の基準.md\` の章「${title}」`), 'step 2-3 が読む章の名前が変わった');
    const step = main + fs.readFileSync(path.join(path.dirname(next), 'references', '判断の基準.md'), 'utf8').split(/^(?=## )/m).find((c) => c.startsWith(`## ${title}\n`));
    // 読む側の step が名指しする見出しを使い、読む側の見出しが変わったときに、このテストが不合格になるようにする
    const heads = [...step.matchAll(/見出し「(## \d+\. [^」]+)」/g)].map((m) => m[1]);
    assert.deepEqual(heads.map((h) => h.slice(3, 5)).sort(), ['2.', '3.', '4.']);
    const cells = (l) => l.split('|').slice(1, -1).map((c) => c.trim());
    const table = (no) => {
      const at = lines.indexOf(heads.find((h) => h.startsWith(`## ${no}.`)));
      assert.ok(at >= 0, `章 ${no} の見出しがない`);
      const from = lines.findIndex((l, i) => i > at && l.startsWith('|'));
      const to = lines.findIndex((l, i) => i > from && !l.startsWith('|'));
      const [head, , ...body] = lines.slice(from, to).map(cells);
      return body.map((r) => { assert.equal(r.length, head.length); return Object.fromEntries(head.map((h, i) => [h, r[i]])); });
    };
    const orders = table(3).map((r) => r['作る順']);
    assert.ok(orders.length > 0);
    for (const n of orders) {
      assert.ok(table(2).some((r) => r['受け持つスキル'] === n), `章 2 に作る順 ${n} の行がない`);
      assert.ok(table(4).some((r) => r['次のスキル'] === n || r['前のスキル'] === n), `章 4 に作る順 ${n} の行がない`);
    }
    assert.ok(lines.some((l) => /^要件定義書: \S/.test(l)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
