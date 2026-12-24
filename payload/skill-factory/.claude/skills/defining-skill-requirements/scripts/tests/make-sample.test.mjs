#!/usr/bin/env node
// 目的: make-sample.mjs が、見本のフォルダに要件定義書と聞き取りの記録の見本の 2 つだけを書き、2 回流しても同じ中身になるかと、要件定義書の見本が雛形のすべての見出しと表の列を持つかと、隣に designing-skill-structure があるときにその読み取りのスクリプトが見本を受け付けるかと、引数がないと終了コード 2 になるかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このテストの 1 つ上の make-sample.mjs、スキルのフォルダの references/要件定義書の雛形と判定の基準.md と samples/要件定義書.txt、隣のスキルの designing-skill-structure/scripts/read-requirements.mjs と read-interview-record.mjs(あるときだけ)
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

test('見本のフォルダに要件定義書.md と聞き取りの記録.md だけを書き、2 回流しても同じ中身になる', () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    const r1 = spawnSync(process.execPath, [script, tmp], { encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ['聞き取りの記録.md', '要件定義書.md'].sort());
    const doc = fs.readFileSync(path.join(tmp, '要件定義書.md'), 'utf8');
    const record = fs.readFileSync(path.join(tmp, '聞き取りの記録.md'), 'utf8');
    assert.match(doc, /^# 請求書の金額の確認と経理への送付のスキルの要件定義書\n/);
    assert.match(doc, /## 6\. 値の出どころ/);
    assert.match(record, /^# 聞き取りの記録\n/);
    assert.match(record, /## 進んだ段階\n\n事実確認まで/);
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    assert.equal(fs.readFileSync(path.join(tmp, '要件定義書.md'), 'utf8'), doc);
    assert.equal(fs.readFileSync(path.join(tmp, '聞き取りの記録.md'), 'utf8'), record);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const root = path.join(path.dirname(script), '..');
const withSample = (check) => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
  try {
    assert.equal(spawnSync(process.execPath, [script, tmp]).status, 0);
    check(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

test('要件定義書の見本が、雛形のすべての見出しと表の見出しの行を持ち、samples/ の見本と同じ中身である', () => {
  withSample((tmp) => {
    const doc = fs.readFileSync(path.join(tmp, '要件定義書.md'), 'utf8').split('\n');
    const ref = fs.readFileSync(path.join(root, 'references', '要件定義書の雛形と判定の基準.md'), 'utf8').split('\n');
    const open = ref.indexOf('````markdown');
    const form = ref.slice(open + 1, ref.indexOf('````', open + 1));
    // 表の見出しの行は、次の行が区切りの行(|---|)である行として見分ける。値の行は、依頼ごとに変わるので比べない
    const fixed = form.filter((l, i) => /^#{2,3} /.test(l) || (form[i + 1] ?? '').startsWith('|---'));
    assert.ok(fixed.length > 20);
    for (const l of fixed) assert.ok(doc.includes(l), `見本にない行: ${l}`);
    assert.equal(fs.readFileSync(path.join(root, 'samples', '要件定義書.txt'), 'utf8'), doc.join('\n'));
  });
});

const next = path.join(root, '..', 'designing-skill-structure', 'scripts');
test('designing-skill-structure の読み取りのスクリプトが、2 つの見本を受け付ける', { skip: fs.existsSync(next) ? false : '隣に designing-skill-structure がない' }, () => {
  withSample((tmp) => {
    for (const [reader, file] of [['read-requirements.mjs', '要件定義書.md'], ['read-interview-record.mjs', '聞き取りの記録.md']]) {
      const r = spawnSync(process.execPath, [path.join(next, reader), path.join(tmp, file)], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    }
  });
});

test('引数がないと終了コード 2', () => {
  assert.equal(spawnSync(process.execPath, [script]).status, 2);
});
