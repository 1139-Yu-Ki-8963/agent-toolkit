#!/usr/bin/env node
// 目的: スクリプトの間で受け渡す JSON の形のファイル(references/ の、選んだ指摘、直す前の文、選んだ指摘の中身、直しの組、直しの案、残った箇所、元のファイルの一覧、手順の進め方の値、直さないと決めた箇所の一覧の記録)が、合う JSON を通し、欄の抜け、空の値、決まった値の外、形にない欄を、場所を指す行で止めることと、決まり/e2eを動かす.json の行 select-findings が書く 3 つの JSON が形に合うことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 確かめる.mjs の形、決まり/表の受け渡し.sql、決まり/e2eを動かす.json の行 select-findings と、sarif-fixture.js と、references/ の上の 9 個の形のファイルと、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { openSqlite, register, runShape as checkShape } from '../../../共通/scripts/shared/確かめる.mjs';

const { toSarif, legacyItem } = createRequire(import.meta.url)('../../../共通/scripts/tests/sarif-fixture.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const base = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'intermediate-schemas-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const file = path.join(base, '確かめる.json');
const check = (schema, value) => { fs.writeFileSync(file, JSON.stringify(value)); return checkShape(path.join(HERE, '..', '..', 'references', `${schema}.schema.json`), file); };
// 決まり/表の受け渡し.sql の動作「形」を、表の手順と同じ入れ方で動かし、外れの行を返す
const misfits = (target, schema) => {
  const db = openSqlite(':memory:');
  register(db, process.cwd());
  try {
    db.exec('CREATE TABLE 値(名前 TEXT PRIMARY KEY, 中身 TEXT)');
    for (const [k, x] of Object.entries({ 動作: '形', パス: target, 形: schema, スキル: path.join(HERE, '..', '..') })) db.prepare('INSERT INTO 値 VALUES(?, ?)').run(k, JSON.stringify(x));
    db.exec(fs.readFileSync(path.join(HERE, '..', '..', '..', '共通', 'scripts', '決まり/表の受け渡し.sql'), 'utf8'));
    return JSON.parse(db.prepare("SELECT 値 FROM 出力 WHERE 名前 = '受け'").get().値).止める?.行 ?? [];
  } finally { db.close(); }
};
// 例の値の 1 か所を変えた写しを作る。値が undefined のときは、欄を消す
const change = (value, keys, v) => {
  const copy = structuredClone(value);
  let at = copy;
  for (const k of keys.slice(0, -1)) at = at[k];
  if (v === undefined) delete at[keys.at(-1)]; else at[keys.at(-1)] = v;
  return copy;
};

const FINDING = {
  number: 1, weight: '直す', file: 'a.css', line: 2, line_end: 2, quote: 'color: red;', occurrence: 1, rule_id: 'Colors-01', rule_viewpoint: 'Colors-01: 規則', rule_quote: '規則', rule_line: 3, problem: '問題',
  fix_before: 'color: red;', fix_after: ['color: blue;', ''], fix_reason: '理由', decision_needed: true, kind: 'replace', other_changes: [[], [{ file: 'b.css', before: 'x', occurrence: 1, after: '' }]], after_look: '', split: false, insert_after: '',
  fingerprint: `fileQuote/v1:${'0'.repeat(32)}`, status: '', needs_value: null, limit_basis: [{ file: 'a.sql', line: 1, quote: 'VARCHAR(40)' }],
};
const PLAN = {
  folder: '/r', project: '/p',
  files: [{ path: '/p/a.css', file: 'a.css', guessed: false, status: '書く', edits: '/t/直しの組-1.json', fixes: [{ number: 1, line: 2, change: '色を変えた' }] }],
  unresolved: [{ number: 2, url: '', width: [], where: 'a.css:9', guessed_file: 'なし', reason: 'file が空' }],
  looks: { 1: '文字が青い' }, skip: [3], no_recommended: [], skip_rows: [{ number: 3, rule: 'Colors-01', reason: '理由' }],
};
const REPLACE = { numbers: [1], quote: 'a', occurrence: 1, before: 'a', after: '' };
const INSERT = { numbers: [2], kind: 'insert', insert_after: '', after: '.a {}' };
const SHA = 'a'.repeat(64);

// 形の名前ごとの、合う例の並びと、外れる例([変える場所, 値, 外れの行の場所] の並び。1 つ目の合う例を変える)
const CASES = {
  選んだ指摘: {
    ok: [{ fix: [1], skip: [{ number: 2, reason: '' }], plans: { 1: 2 }, no_recommended: [], value_needed: [4], manual_needed: [5], places: { 1: { line: 0, line_end: 3, before: 'a' } }, changes: { 1: [{ file: 'b.css', before: 'x', occurrence: 1, after: '' }] }, looks: { 1: '青い' } }, { fix: [], skip: [], plans: {} }],
    ng: [[['plans'], undefined, '/plans'], [['fix', 0], 0, '/fix/0'], [['plans', '1'], '2', '/plans/1'], [['plans', 'x'], 1, '/plans/x'], [['looks', '1'], '', '/looks/1'], [['changes', '1', 0, 'before'], '', '/changes/1/0/before'], [['places', '1', 'line_end'], undefined, '/places/1/line_end'], [['ほか'], 1, '/ほか']],
  },
  直す前の文: { ok: [{ 1: { line: 0, before: 'a' } }, {}], ng: [[['1', 'before'], undefined, '/1/before'], [['1', 'before'], '', '/1/before'], [['1', 'line'], -1, '/1/line'], [['x'], { line: 1, before: 'a' }, '/x']] },
  選んだ指摘の中身: {
    ok: [[FINDING], [{ ...FINDING, fix_after: '', user_value: 80, needs_value: '値', url: 'http://localhost/', width: [375], file_guessed: true, photo_area: '右下', related_rules: [{ rule_id: 'Colors-02', rule_line: 0, rule_viewpoint: 'Colors-02: ', rule_quote: '', weight: '' }] }]],
    ng: [[[0, 'number'], undefined, '/0/number'], [[0, 'problem'], '', '/0/problem'], [[0, 'weight'], '重い', '/0/weight'], [[0, 'kind'], 'delete', '/0/kind'], [[0, 'needs_value'], '上限', '/0/needs_value'], [[0, 'rule_id'], 'Colors', '/0/rule_id'], [[0, 'fingerprint'], 'x', '/0/fingerprint'], [[0, 'ほか'], 1, '/0/ほか']],
  },
  直しの組: {
    ok: [[REPLACE, INSERT], [{ ...REPLACE, kind: 'replace' }]],
    ng: [[[0, 'numbers'], [], '/0/numbers'], [[0, 'before'], '', '/0/before'], [[0, 'occurrence'], 0, '/0/occurrence'], [[0, 'quote'], undefined, '/0/quote'], [[0, 'kind'], 'delete', '/0/kind'], [[1, 'insert_after'], undefined, '/1/insert_after'], [[1, 'after'], ' ', '/1/after'], [[1, 'quote'], 'a', '/1/quote'], [[0, 'ほか'], 1, '/0/ほか']],
  },
  直しの案: {
    ok: [PLAN, { folder: '/r', project: '/p', files: [], unresolved: [] }],
    ng: [[['files'], undefined, '/files'], [['folder'], ' ', '/folder'], [['files', 0, 'status'], '書いた', '/files/0/status'], [['files', 0, 'fixes'], [], '/files/0/fixes'], [['files', 0, 'fixes', 0, 'change'], '', '/files/0/fixes/0/change'], [['files', 0, 'guessed'], undefined, '/files/0/guessed'], [['unresolved', 0, 'reason'], 'わからない', '/unresolved/0/reason'], [['looks', '1'], '', '/looks/1'], [['skip_rows', 0, 'rule'], '', '/skip_rows/0/rule'], [['ほか'], 1, '/ほか']],
  },
  残った箇所: { ok: [[{ number: 1, file: 'a.css', line: 2, line_end: 6, rest: [5] }], []], ng: [[[0, 'rest'], [], '/0/rest'], [[0, 'line_end'], undefined, '/0/line_end'], [[0, 'number'], '1', '/0/number'], [[0, 'ほか'], 1, '/0/ほか']] },
  元のファイルの一覧: { ok: [[{ path: '/p/a.css', backup: '/t/1' }]], ng: [[[0, 'backup'], undefined, '/0/backup'], [[0, 'path'], '', '/0/path'], [[0, 'ほか'], 1, '/0/ほか']] },
  手順の進め方の値: { ok: [{ 直した画面のファイルのパスの一覧: ['/p/a.css'] }, {}], ng: [[['直した画面のファイルのパスの一覧'], '/p/a.css', '/直した画面のファイルのパスの一覧'], [['直した画面のファイルのパスの一覧', 0], '', '/直した画面のファイルのパスの一覧/0'], [['ほか'], 1, '/ほか']] },
  直さないと決めた箇所の一覧の記録: { ok: [{ 鍵: SHA }], ng: [[['鍵'], undefined, '/鍵'], [['鍵'], '', '/鍵'], [['ほか'], 1, '/ほか']] },
};

for (const [schema, { ok, ng }] of Object.entries(CASES)) {
  test(`${schema}: 合う例を通し、外れる例を、場所を指す行で止める`, { skip: AJV_SKIP }, () => {
    for (const v of ok) assert.deepEqual(check(schema, v), { code: 0, lines: [] });
    for (const [keys, v, where] of ng) {
      const r = check(schema, change(ok[0], keys, v));
      assert.equal(r.code, 1, `${where} を変えた例が通る`);
      assert.ok(r.lines.some((l) => l.startsWith(`${where}: `)), `${where}: ${r.lines.join(' / ')}`);
    }
  });
}

test('直しの組の外れは、欄を指す行だけを 1 回ずつ持つ', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(file, JSON.stringify([{ ...INSERT, ほか: 1, insert_after: undefined }, { ...REPLACE, before: undefined }]));
  const lines = misfits(file, '直しの組');
  assert.ok(lines.includes('/1/before: 必須の欄がない。直し方: 欄を足す'), lines.join('\n'));
  assert.equal(new Set(lines).size, lines.length);
  assert.ok(!lines.some((l) => l.includes('schema"')), lines.join('\n'));
});

test('決まり/e2eを動かす.json の行 select-findings が書く 3 つの JSON は、返事の形と指摘の種類によらず、形に合う', { skip: AJV_SKIP }, () => {
  const items = [
    legacyItem(1, '直す', { line: 3, line_end: 6, after_look: '文字が濃い', split: true }),
    legacyItem(2, 'できれば直す', { decision_needed: true, fix_after: ['x', ''], after_look: ['案 1 の見た目', '案 2 の見た目'], other_changes: [[], [{ file: 'b.css', before: 'y', occurrence: 1, after: '' }]] }),
    legacyItem(3, '直す', { kind: 'insert', insert_after: '', fix_before: '', fix_after: '.a {}', url: 'http://localhost/', width: [375], selector: '.a' }),
    legacyItem(4, '直す', { file: '', line: 0, quote: '', fix_before: '', url: 'http://localhost/', width: [375, 768], photo_area: '右下', file_guessed: true }),
    legacyItem(5, '直す', { status: '直さないと決めた' }),
    legacyItem(6, '直す', { fix_after: 'maxlength={値}' }),
    legacyItem(7, '直す', { file: 'src/b.css', line: 0, url: 'http://localhost/', width: [375], file_guessed: true }),
  ];
  const sarif = toSarif(items);
  sarif.runs[0].results[0].properties.related_rules = ['Colors-01', 'Layout-30'];
  sarif.runs[0].results[0].properties['上限の根拠'] = [{ file: 'a.sql', line: 1, quote: 'VARCHAR(40)' }];
  sarif.runs[0].results[5].properties['値が要る'] = '値';
  const json = path.join(base, '指摘の一覧.json'), reply = path.join(base, '返事.txt'), out = path.join(base, '選んだ指摘.json');
  fs.writeFileSync(json, JSON.stringify(sarif));
  for (const text of ['全部直して', '1、3 を直して。2 は案 2。4 は直さない。5 は直さない(理由)。6 は 80 で直して', '全部直して。決めてもらう指摘は、勧める案で']) {
    fs.writeFileSync(reply, text);
    const r = spawnSync(process.execPath, [path.join(HERE, '..', '../../共通/scripts/shared', 'e2eを動かす.mjs'), 'select-findings', json, reply, out], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    for (const name of ['選んだ指摘', '直す前の文', '選んだ指摘の中身']) assert.deepEqual(misfits(path.join(base, `${name}.json`), name), [], `${text}: ${name}`);
  }
});
