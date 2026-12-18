#!/usr/bin/env node
// 目的: このスキルが designing-black-box-test-cases と同じ字で持つファイル(check-test-cases-json.js、render-html.js、read-masked.mjs、assets/skill-output.css、references/テストケースの JSON の形.md、references/テスト観点表.md、references/工程ごとの責務の境界.md の章「工程ごとの責務の境界」)が、1 字も違わないことを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: このスキルのフォルダのファイルと、隣のフォルダの designing-black-box-test-cases の同じ名前のファイル
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const mine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const other = path.join(mine, '..', 'designing-black-box-test-cases');
// 隣のフォルダに写しの元があるときだけ比べるのは、スキルを 1 つだけ入れた環境でもテストを動かすため。
const skip = !fs.existsSync(other) && '隣のフォルダに designing-black-box-test-cases がない';
const same = ['scripts/check-test-cases-json.js', 'scripts/render-html.js', 'scripts/read-masked.mjs', 'assets/skill-output.css', 'references/テストケースの JSON の形.md', 'references/テスト観点表.md'];
for (const rel of same) {
  test(`${rel} は、designing-black-box-test-cases の同じ名前のファイルと 1 字も違わない`, { skip }, () => {
    assert.ok(fs.readFileSync(path.join(mine, rel)).equals(fs.readFileSync(path.join(other, rel))), `${rel} の中身が違う。designing-black-box-test-cases のファイルを、このスキルに写し直す`);
  });
}

// 章は、行の全体が「## <章の名前>」である行から、次の「## 」で始まる行の前の行まで(最後の章はファイルの最後の行まで)とする。
const chapter = (text, name) => {
  const lines = text.split('\n');
  const a = lines.indexOf(`## ${name}`);
  if (a < 0) return null;
  let b = lines.length;
  for (let i = a + 1; i < lines.length; i++) if (lines[i].startsWith('## ')) { b = i; break; }
  return lines.slice(a, b).join('\n').trimEnd();
};
test('references/工程ごとの責務の境界.md の章「工程ごとの責務の境界」は、designing-black-box-test-cases の references/テストケースの作り方.md の同じ名前の章と 1 字も違わない', { skip }, () => {
  const theirs = chapter(fs.readFileSync(path.join(other, 'references', 'テストケースの作り方.md'), 'utf8'), '工程ごとの責務の境界');
  const ours = chapter(fs.readFileSync(path.join(mine, 'references', '工程ごとの責務の境界.md'), 'utf8'), '工程ごとの責務の境界');
  assert.ok(theirs && ours, '章がない');
  assert.equal(ours, theirs);
});
