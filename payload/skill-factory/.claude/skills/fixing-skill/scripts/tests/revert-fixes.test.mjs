#!/usr/bin/env node
// 目的: revert-fixes.mjs が、2 体とも「戻す」の差分の対を前の文に戻した全文を一時フォルダの戻す中身に作り、2 体の判定が違う差分を判定が割れた差分にし、直しの記録にない差分を戻し、返り値の形が違うときと戻す文が見つからないときに中止し、どの場合も対象のスキルのファイルを書かないかを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の revert-fixes.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'revert-fixes.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'revert-fixes-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const pairs = [{ 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '# メモ', 後の文: '# メモの要約' }, { 指摘の番号: '2', ファイル: 'SKILL.md', 前の文: 'B', 後の文: 'C' }];
const setup = (rest = []) => {
  const root = path.join(tmp, `c${++n}`);
  const skill = path.join(root, 'skill');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '# メモの要約\nA\nC\nD2\n');
  const w = path.join(root, 'w');
  fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, '承認した直しの記録.json'), JSON.stringify({ 直し: pairs }));
  fs.writeFileSync(path.join(w, '差分の分け方.json'), JSON.stringify({
    判定する差分の一覧: [{ 番号: 1, ファイル: 'SKILL.md', 消えた行: ['# メモ'], 追加した行: ['# メモの要約'], 直しの番号: 0 }, { 番号: 2, ファイル: 'SKILL.md', 消えた行: ['B'], 追加した行: ['C'], 直しの番号: 1 }],
    直しの記録にない差分: rest,
  }));
  return { skill, w };
};
const verdict = (a, b) => `| ファイルのパス | 差分の番号 | 判定 | 理由 |\n|---|---|---|---|\n| SKILL.md | 1 | ${a} | 5 |\n| SKILL.md | 2 | ${b} | なし |\n`;
const run = (c) => spawnSync(process.execPath, [script, c.w, c.skill], { encoding: 'utf8' });

test('2 体とも戻すなら戻し、割れたら割れた差分にし、直しの記録にない差分も戻した全文を戻す中身に作り、スキルのファイルは書かない', () => {
  const c = setup([{ ファイル: 'SKILL.md', 消えた行: ['D1'], 追加した行: ['D2'] }]);
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-1.md'), verdict('戻す', '戻す'));
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-2.md'), verdict('戻す', '残す'));
  const r = run(c);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(c.skill, 'SKILL.md'), 'utf8'), '# メモの要約\nA\nC\nD2\n');
  assert.equal(fs.readFileSync(path.join(c.w, '戻す中身', 'SKILL.md'), 'utf8'), '# メモ\nA\nC\nD1\n');
  assert.deepEqual(r.stdout.split('\n').filter((l) => l.startsWith('書くファイル: ')), [`書くファイル: ${path.join(c.w, '戻す中身', 'SKILL.md')} → ${path.join(c.skill, 'SKILL.md')}`]);
  const j = JSON.parse(fs.readFileSync(path.join(c.w, '戻した結果.json'), 'utf8'));
  assert.deepEqual(j.戻す直しの一覧.map((x) => x.戻す理由), ['5', '直しの記録にない']);
  assert.deepEqual(j.判定が割れた差分, [{ ファイル: 'SKILL.md', 追加した行: ['C'], 直しの番号: 1 }]);
});

test('返り値の形が違うときと、戻す文が見つからないときは中止する', () => {
  const c = setup();
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-1.md'), verdict('戻す', '戻す'));
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-2.md'), '判定できなかった\n');
  const r = run(c);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: 戻す直しの判定者の返り値が決めた形と違う\(判定できなかった\)。\nユーザーが次にすること: .*SKILL.md を、版の記録\(git など\)で元に戻してから、もう一度実行する。/);
  const d = setup([{ ファイル: 'SKILL.md', 消えた行: ['X'], 追加した行: ['ない行'] }]);
  fs.writeFileSync(path.join(d.w, '戻す直しの判定者の返り値-1.md'), verdict('残す', '残す'));
  fs.writeFileSync(path.join(d.w, '戻す直しの判定者の返り値-2.md'), verdict('残す', '残す'));
  const r2 = run(d);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /戻す直しの後の文が見つからず、戻せない。/);
  assert.equal(fs.readFileSync(path.join(d.skill, 'SKILL.md'), 'utf8'), '# メモの要約\nA\nC\nD2\n');
});

test('戻す直しが 0 件のときは、戻す中身を作らずに終了コード 0', () => {
  const c = setup();
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-1.md'), verdict('残す', '残す'));
  fs.writeFileSync(path.join(c.w, '戻す直しの判定者の返り値-2.md'), verdict('残す', '残す'));
  const r = run(c);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /^書くファイル: /m);
  assert.equal(fs.existsSync(path.join(c.w, '戻す中身', 'SKILL.md')), false);
});
