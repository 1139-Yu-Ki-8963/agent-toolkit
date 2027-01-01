#!/usr/bin/env node
// 目的: references/テストケースの JSON の形.md が挙げる欄の名前と、references/テストケースの JSON の形.schema.json の properties の名前が、トップとテストケース 1 件の両方で一致することを確かめる。
// 引数: なし
// 読むもの: このテストの 2 つ上の references/テストケースの JSON の形.md と references/テストケースの JSON の形.schema.json
// 書くもの: なし
// 終了コード: 0 は全件合格。1 は不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const refs = path.join(here, '..', '..', 'references');
const md = fs.readFileSync(スキル.part(path.join(refs, 'テストケースの JSON の形.md')), 'utf8');
const schema = JSON.parse(fs.readFileSync(スキル.part(path.join(refs, 'テストケースの JSON の形.schema.json')), 'utf8'));

// 見出しの下の、字下げのない箇条書きの行の最初のコード片を欄の名前として集める
function fieldsUnder(heading) {
  const start = md.indexOf(`\n## ${heading}\n`);
  assert.ok(start >= 0, `${heading} の節がない`);
  const rest = md.slice(start + 1);
  const end = rest.indexOf('\n## ', 3);
  const body = end < 0 ? rest : rest.slice(0, end);
  return body.split('\n').map((l) => /^- `([^`]+)`/.exec(l)?.[1]).filter(Boolean);
}

test('トップの欄の一覧が、スキーマの properties と一致する', () => {
  // 文書と形のファイルで、欄の並びの違いを外れにしないため
  assert.deepEqual(fieldsUnder('トップの欄').sort(), Object.keys(schema.properties).sort());
});

test('テストケース 1 件の欄の一覧が、スキーマの properties と一致する', () => {
  const props = Object.keys(schema.properties['テストケース'].items.properties);
  // 文書と形のファイルで、欄の並びの違いを外れにしないため
  assert.deepEqual(fieldsUnder('テストケース 1 件の欄').sort(), props.sort());
});

test('必須の欄は、スキーマの properties の部分集合で、任意の欄は md が「(任意)」と書く', () => {
  const optional = (heading, props, required) => {
    for (const k of props) {
      // 文書の欄の行の「(任意)」を、形のファイルの必須の欄と比べるため
      const marked = new RegExp(`^- \`${k}\`\\(任意\\)`, 'm').test(md.slice(md.indexOf(`## ${heading}`)));
      assert.equal(marked, !required.includes(k), `${heading} の ${k} の任意の書き方が、required と食い違う`);
    }
  };
  optional('トップの欄', Object.keys(schema.properties), schema.required);
  const items = schema.properties['テストケース'].items;
  optional('テストケース 1 件の欄', Object.keys(items.properties), items.required);
});
