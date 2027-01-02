#!/usr/bin/env node
// 目的: compose-findings-list.mjs が、2 体以上が指した行だけを残し、DB の指摘を加え、件数と結果の JSON を出し、形の違う返り値と書けない書き先で止まるかを確かめる
// 引数: なし
// 読むもの: なし(架空の返り値とスキルのフォルダを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'compose-findings-list.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'test-compose-findings-list-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const RULE = '## 規約の突き合わせ\n| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |\n|---|---|---|---|\n';
try {
  const skill = path.join(tmp, 'trying-fixture');
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  for (const f of ['SKILL.md', 'references/全スキル共通の決まり.md', '構成の案.md']) fs.writeFileSync(path.join(skill, f), 'x\n');
  const work = path.join(tmp, 'work');
  fs.mkdirSync(work);
  const w = (name, body) => fs.writeFileSync(path.join(work, name), body);
  w('対象のスキル.json', JSON.stringify({ 対象のスキルのフォルダ: skill, 対象のファイルの一覧: [path.join(skill, 'SKILL.md'), path.join(skill, 'a.md')], 突き合わせを始めた日時: '2026-12-09-1030', スキルの中身のハッシュ値: '0123456789ab' }));
  w('DB の指摘.md', '| スキル管理 DB | 決まり | skills/x/SKILL.md | 中身 |\n');
  w('検証者の返り値-1.md', `${RULE}| 規則「結果の形」 | skills/x/SKILL.md:20-22 | 形を持たない | 追加する |\n| 規則「1 体だけ」 | SKILL.md:20 | x | y |\n`);
  w('検証者の返り値-2.md', `${RULE}| 規則「別の観点」 | SKILL.md:20 | x | y |\n`);
  w('検証者の返り値-3.md', `${RULE}| 規約集 skill-template-rule の規則「結果の形」 | SKILL.md:25 | 形を持たない | 追加する |\n`);
  const r = run(work, 'なし');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith('# 指摘の一覧\n'));
  assert.ok(r.stdout.includes('| スキル管理 DB | 決まり |'), 'DB の指摘を雛形の突き合わせの表に入れる');
  assert.ok(r.stdout.includes('| 規則「結果の形」 | skills/x/SKILL.md:20-22 |'), '範囲と 3 行差の箇所を、同じ観点で同じ箇所とみなす');
  assert.ok(!r.stdout.includes('1 体だけ') && !r.stdout.includes('別の観点'), '1 体だけが指した行は残らない');
  assert.ok(r.stdout.includes('比べたファイル: 2 件\n雛形の違反: 1 件\n規約の違反: 1 件'), r.stdout);

  const file = path.join(tmp, '結果.json');
  assert.equal(run(work, file).status, 0);
  const ng = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([ng.スキル, ng.日時, ng.スキルの中身のハッシュ値, ng.合否, ng.件数.不合格], ['trying-fixture', '2026-12-09-1030', '0123456789ab', '不合格', 2]);
  assert.equal(run(work, file).status, 2, '同じファイルがあるときは書かずに 2');
  assert.equal(run(work, path.join(skill, '結果.json')).status, 2, '対象のスキルの中には書かない');

  w('DB の指摘.md', '');
  for (const k of [1, 2, 3]) w(`検証者の返り値-${k}.md`, '違反なし\n');
  const pass = path.join(tmp, '合格.json');
  assert.ok(run(work, pass).stdout.includes('雛形の違反: 0 件\n規約の違反: 0 件'));
  assert.equal(JSON.parse(fs.readFileSync(pass, 'utf8')).合否, '合格');

  w('検証者の返り値-2.md', '決めた形でない返り値\n');
  assert.match(run(work, 'なし').stderr, /^理由: .*\nユーザーが次にすること: /);
  fs.rmSync(path.join(work, '検証者の返り値-3.md'));
  assert.equal(run(work, 'なし').status, 2, '返り値を読めないときは 2');
  assert.equal(run(work).status, 2, '引数の数が違うときは 2');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
