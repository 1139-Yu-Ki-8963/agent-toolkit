#!/usr/bin/env node
// 目的: compose-findings-list.mjs が、2 体以上が同じ箇所と同じ項目か規則で指した行だけを残し、写しとスクリプトの指摘を加え、件数を数えた指摘の一覧を出して 0 を、返り値の形の違いと引数の誤りで 2 を返すかを確かめる。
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
const TPL = '## 雛形の照合\n| 項目 | 雛形の該当行 | 対象の箇所 | 違い |\n|---|---|---|---|\n';
const RULE = '## 規約の照合\n| 規則 | ファイル:行 | 違反の内容 | 直し方の案 |\n|---|---|---|---|\n';
try {
  const skill = path.join(tmp, 'trying-fixture');
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  for (const f of ['SKILL.md', 'references/全スキル共通の決まり.md', '構成の案.md']) fs.writeFileSync(path.join(skill, f), 'x\n');
  const work = path.join(tmp, 'work');
  fs.mkdirSync(work);
  const w = (name, body) => fs.writeFileSync(path.join(work, name), body);
  // 1 体目と 2 体目は、雛形の同じ行(括弧書きだけ違う)を 2 行差の箇所で指す。3 体目だけが指す行は残らない。
  w('検証者の返り値-1.md', `${TPL}| 雛形の本文 | 届いた最終の報告の文を返り値とする。 | skills/x/SKILL.md:10 | 文が違う |\n| 雛形の本文 | 1 体だけの行 | skills/x/SKILL.md:50 | 違う |\n\n${RULE}| 規則「結果の形」 | skills/x/SKILL.md:20-22 | 形がない | 追加する |\n`);
  w('検証者の返り値-2.md', `${TPL}| 雛形の本文 | 届いた最終の報告の文を返り値とする。(委任の step) | /abs/skills/x/SKILL.md:12 | 文が雛形と違う |\n| 雛形の本文 | 返り値を次の step へ渡す。 | skills/x/SKILL.md:80 | 違う |\n\n${RULE}`);
  // 3 体目は、2 体目と同じ行を、末尾に言い添えを追加した文で指す。
  const r3extra = '| 雛形の本文 | 返り値を次の step へ渡す。step 3-7 の最後の段落 | skills/x/SKILL.md:81 | 違う |\n';
  w('検証者の返り値-3.md', `${TPL}${r3extra}\n${RULE}| 規約集 skill-template-rule の規則「結果の形」 | SKILL.md:25 | 形を持たない | 追加する |\n| 規則「別の観点」 | SKILL.md:20 | x | y |\n`);
  w('写しの指摘.md', '| 全スキル共通の決まり | 章のコードブロックの中身 | references/全スキル共通の決まり.md:3 | 雛形の章と一字一句同じでない |\n');
  w('スクリプトの指摘.md', '');
  const r = run(work, skill);
  assert.equal(r.status, 0, `出せたときは 0: ${r.stderr}`);
  const out = r.stdout;
  assert.ok(out.startsWith('# 指摘の一覧\n'), '見出し「指摘の一覧」で始まる');
  assert.ok(out.includes('| 雛形の本文 | 届いた最終の報告の文を返り値とする。 | skills/x/SKILL.md:10 | 文が違う |'), '2 体が指した行は、起動した順で最初の 1 体の行で残る');
  assert.ok(!out.includes('1 体だけの行'), '1 体だけが指した行は残らない');
  assert.ok(out.includes('| 雛形の本文 | 返り値を次の step へ渡す。 | skills/x/SKILL.md:80 | 違う |'), '言い添えだけが違う行は、同じ項目として 1 行にまとめる');
  assert.ok(out.includes('| 規則「結果の形」 | skills/x/SKILL.md:20-22 |'), '範囲と 3 行差の箇所を、同じ観点で同じ箇所とみなす');
  assert.ok(!out.includes('別の観点'), '観点が違う行はまとめない');
  assert.ok(out.includes('| 全スキル共通の決まり | 章のコードブロックの中身 |'), '写しの指摘を雛形の照合の表に加える');
  assert.ok(out.includes('比べたファイル: 2 件\n雛形の違反: 3 件\n規約の違反: 1 件'), `件数を数える(作業のフォルダの成果物は比べたファイルに入れない): ${out}`);

  for (const n of [1, 2, 3]) w(`検証者の返り値-${n}.md`, '違反なし\n');
  w('写しの指摘.md', '');
  const r0 = run(work, skill);
  assert.equal(r0.status, 0, '3 体とも違反なしのときも 0');
  assert.ok(r0.stdout.includes('雛形の違反: 0 件\n規約の違反: 0 件'), '違反なしのときは 0 件');

  w('検証者の返り値-2.md', '決めた形でない返り値\n');
  assert.equal(run(work, skill).status, 2, '返り値が決めた形でないときは 2');
  assert.match(run(work, skill).stderr, /^理由: 指摘の一覧の文を作れない\(.*\)。\nユーザーが次にすること: step 3-7 の返り値の形を確かめてから、もう一度実行する。\n$/, '止まるときは、理由とユーザーが次にすることの 2 行を出す');
  fs.rmSync(path.join(work, '検証者の返り値-3.md'));
  assert.equal(run(work, skill).status, 2, '返り値のファイルがないときは 2');
  assert.equal(run(work).status, 2, '引数が足りないときは 2');

  // 結果の JSON は、始めたときの日時とハッシュ値を、手順の進め方の値.json から写す
  for (const n of [1, 2, 3]) w(`検証者の返り値-${n}.md`, '違反なし\n');
  const file = path.join(tmp, '結果.json');
  assert.equal(run(work, skill, '--result', file).status, 2, '始めたときの値がないときは 2');
  w('手順の進め方の値.json', JSON.stringify({ 照合を始めた日時: '2026-12-09-1030', スキルの中身のハッシュ値: '0123456789ab' }));
  assert.equal(run(work, skill, '--result', file).status, 0);
  const pass = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(pass, { 種類: '突き合わせ', スキル: 'trying-fixture', 日時: '2026-12-09-1030', スキルの中身のハッシュ値: '0123456789ab', 合否: '合格', 件数: { 合格: 0, 不合格: 0, 判定できない: 0, 未実施: 0 }, 指摘: [] });
  assert.equal(run(work, skill, '--result', file).status, 2, '同じファイルがあるときは書かずに 2');
  assert.equal(run(work, skill, '--result', path.join(skill, '結果.json')).status, 2, '対象のスキルの中には書かない');
  w('写しの指摘.md', '| 全スキル共通の決まり | 章の中身 | a.md:3 | 違う |\n');
  assert.equal(run(work, skill, '--result', path.join(tmp, '結果2.json')).status, 0);
  const ng = JSON.parse(fs.readFileSync(path.join(tmp, '結果2.json'), 'utf8'));
  assert.deepEqual([ng.合否, ng.件数.不合格, ng.指摘], ['不合格', 1, [{ 結果: '指摘', 理由: 'a.md:3: 章の中身: 違う' }]], '指摘があるときは不合格にし、指摘を持つ');
  console.log('test-compose-findings-list.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
