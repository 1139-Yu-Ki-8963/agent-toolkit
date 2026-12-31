// 書き出す.mjs: 決まりの「書く」を実行し、問題があれば何も書かず、宣言のないファイルは消さない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { node, put, tmp, writer } from './部品.mjs';

const 決まり = `CREATE TABLE 要る入力(名前 TEXT);
CREATE VIEW 問題(場所, 理由, 直し方, 終了) AS SELECT '値', 'だめな値', '値を直す', 1 FROM 値 WHERE 名前 = 'v' AND 値 = 'bad';
CREATE VIEW 出す物(名前, 中身) AS SELECT '書く', json_array(json_object('先', (SELECT 値 FROM 値 WHERE 名前 = '先'), 'json', json_object('v', (SELECT 値 FROM 値 WHERE 名前 = 'v'))))
  UNION ALL SELECT '表示', json_array('書いた')
  UNION ALL SELECT '消す', iif((SELECT 値 FROM 値 WHERE 名前 = 'v') = 'del', json_array((SELECT 値 FROM 値 WHERE 名前 = '先') || '.old'), '[]');
`;

function skill(t) {
  const d = tmp(t);
  put(d, 'SKILL.md', '# x');
  return { d, rules: put(d, 'scripts/r.sql', 決まり), out: path.join(d, 'o', 'a.json') };
}

test('決まりの「書く」のとおりにファイルを書き、表示を出して 0', (t) => {
  const s = skill(t);
  const r = node([writer, s.rules, 'v:=x', `先:=${s.out}`]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '書いた\n');
  assert.deepEqual(JSON.parse(fs.readFileSync(s.out, 'utf8')), { v: 'x' });
});

test('問題があるときは、理由を出してその終了コードで終わり、何も書かない', (t) => {
  const s = skill(t);
  const r = node([writer, s.rules, 'v:=bad', `先:=${s.out}`]);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '理由: だめな値\nユーザーが次にすること: 値を直す\n');
  assert.equal(fs.existsSync(s.out), false);
});

test('消してよいフォルダの宣言がない決まりは、ファイルを消さず 2', (t) => {
  const s = skill(t);
  const old = put(s.d, 'o/a.json.old', 'keep');
  const r = node([writer, s.rules, 'v:=del', `先:=${s.out}`]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /消してよいフォルダの宣言がない/);
  assert.equal(fs.readFileSync(old, 'utf8'), 'keep');
});

test('決まりの「-- 案内:」の行が、ない、読めない、形の外れの入力の「次にすること」になる', (t) => {
  const s = skill(t);
  put(s.d, 'references/s.schema.json', JSON.stringify({ type: 'object', additionalProperties: false, required: ['v'], properties: { v: { type: 'string', minLength: 1 } } }));
  const rules = put(s.d, 'scripts/g.sql', `-- 案内: {"名": ["元"], "ない": "前の step を行う。", "読めない": "書き直す。", "形": "外れを直す。"}\n${決まり}`);
  const f = (道) => node([writer, rules, '--形', '元=../references/s.schema.json', 'v:=x', `先:=${s.out}`, `元=${道}`]);
  const 次 = (r) => [r.status === 0, r.stderr.split('ユーザーが次にすること: ')[1]?.trim()];
  assert.deepEqual(次(f(path.join(s.d, 'ない.json'))), [false, '前の step を行う。']);
  assert.deepEqual(次(f(put(s.d, 'bad.json', '{'))), [false, '書き直す。']);
  assert.deepEqual(次(f(put(s.d, 'none.json', '{}'))), [false, '外れを直す。']);
  assert.equal(f(put(s.d, 'ok.json', '{"v":"x"}')).status, 0);
});
