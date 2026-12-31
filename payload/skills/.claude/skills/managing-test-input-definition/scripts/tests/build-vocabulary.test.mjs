#!/usr/bin/env node
// 目的: 言葉の一覧が、シナリオのスキルの値と同じかと、元の JSON を新しい置き場、前の置き場の順に読み、どちらにも無いときに止まるかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets のファイル、references の形のファイルと言葉の一覧.つながり.json、.tools/node_modules の Ajv、シナリオのスキルの assets と references の JSON と、scripts のファイル(環境変数 SCENARIO_SKILL があるときは、そのフォルダ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { F } from '../definition.mjs';
import { staleNote } from '../run.mjs';
import { checkLinks } from '../../../共通/scripts/shared/確かめる.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

const DEFAULT_SCENARIO = path.join(SKILL, '..', 'designing-business-flow-test-scenarios');
const hasScenario = fs.existsSync(DEFAULT_SCENARIO);
const scenarioDir = process.env.SCENARIO_SKILL ?? DEFAULT_SCENARIO;
const found = hasScenario || Boolean(process.env.SCENARIO_SKILL);
const linkErrors = (vocabulary, dir) => checkLinks(JSON.parse(read(path.join(SKILL, 'references', '言葉の一覧.つながり.json'))), vocabulary, path.dirname(path.resolve(dir)));
// 決まりは、スキルのフォルダに書くので、作るテストは、スキルの写しで動かす
const command = (skill, dir, ...args) => spawnSync('node', [path.join(SKILL, '..', '共通', 'scripts', 'shared', '書き出す.mjs'), '決まり/言葉の一覧.sql', `シナリオ:=${dir}`, ...args, '--スキル', skill], { encoding: 'utf8' });
function skillCopy(root) {
  const dir = path.join(root, '写し');
  for (const name of ['assets', 'references', 'scripts', '.tools']) if (fs.existsSync(path.join(SKILL, name))) fs.cpSync(path.join(SKILL, name), path.join(dir, name), { recursive: true });
  // 本体が、写しを 1 つのスキルと分かるように
  fs.copyFileSync(path.join(SKILL, 'SKILL.md'), path.join(dir, 'SKILL.md'));
  return dir;
}
const temp = (t, name) => { const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), name)); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

test('言葉の一覧と 2 つの形のファイルが、シナリオのスキルの値と同じ', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  const r = command(SKILL, scenarioDir, 'すること:=比べる');
  assert.equal(r.status, 0, r.stderr);
});

test('表示の名前が無い項目は、名前を知らせる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, (t) => {
  const skill = skillCopy(temp(t, 'names-'));
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  delete labels['求める情報']['担い手'];
  fs.writeFileSync(path.join(skill, 'assets', '表示の名前.json'), JSON.stringify(labels));
  const r = command(skill, scenarioDir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^理由: .*: 担い手\n/);
  assert.deepEqual(JSON.parse(read(path.join(skill, 'assets', '言葉の一覧.json'))), voc, '何も書かない');
});

test('形のファイルがないか壊れているときは、同じと言わず、何も書かずに 1 で終わる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, (t) => {
  const skill = skillCopy(temp(t, 'shapes-'));
  const file = path.join(skill, 'references', '直し.schema.json');
  for (const broken of [null, '{', 'null']) {
    if (broken === null) fs.rmSync(file); else fs.writeFileSync(file, broken);
    for (const args of [['すること:=比べる'], []]) {
      const r = command(skill, scenarioDir, ...args);
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, /直し\.schema\.json がないか/);
    }
    assert.equal(fs.existsSync(file) ? read(file) : null, broken);
  }
});

// 条件 6 と、欄の名前の一致。シナリオのスキルに、欄の名前を持つ読む部品ができるまでは飛ばす
const scripts = found ? path.join(scenarioDir, 'scripts') : null;
// 拡張子が .js か .mjs のファイルだけを、読む相手として集める
const readers = scripts ? fs.readdirSync(scripts).filter((n) => /\.m?js$/.test(n) && read(path.join(scripts, n)).includes(F.mapping)) : [];
test('シナリオのスキルの読む部品が、欄の名前を同じ名前で持つ', { skip: readers.length ? false : 'シナリオのスキルに、入力の定義を読む部品がまだ無い(未確認)' }, () => {
  const source = readers.map((n) => read(path.join(scripts, n))).join('\n');
  for (const name of Object.values(F)) assert.ok(source.includes(name), name);
});

test('使いみちの文は、元のファイルのその行にあり、行がずれると外れになる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  assert.deepEqual(linkErrors(voc, scenarioDir), []);
  const moved = structuredClone(voc);
  moved['使いみちの文'][0]['行'] += 1;
  assert.equal(linkErrors(moved, scenarioDir).length, 1);
});

// 元の 2 つの JSON を、指定した置き場に持つ、シナリオのスキルの写しを作る。置き場が無いときは、フォルダだけを作る
function scenarioCopy(root, place) {
  const dir = path.join(root, path.basename(DEFAULT_SCENARIO));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, place ?? '.'), { recursive: true });
  for (const name of place ? ['シナリオに要る情報の項目.json', 'テストの決めごと.json'] : []) {
    const from = ['assets', 'references'].map((d) => スキル.part(path.join(scenarioDir, d, name))).find((p) => fs.existsSync(p));
    fs.copyFileSync(from, path.join(dir, place, name));
  }
  return dir;
}

test('元の JSON は、assets に無ければ前の置き場の references から読み、どちらにも無ければ理由と次にすることを出して止まる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scenario-'));
  const skill = skillCopy(root);
  try {
    for (const place of ['assets', 'references']) {
      const dir = scenarioCopy(root, place);
      const made = command(skill, dir);
      assert.equal(made.status, 0, made.stderr);
      const vocabulary = JSON.parse(read(path.join(skill, 'assets', '言葉の一覧.json')));
      assert.equal(vocabulary['使いみちの文'][0]['ファイル'], `designing-business-flow-test-scenarios/${place}/シナリオに要る情報の項目.json`);
      assert.equal(vocabulary['決めごとの取得元'], 'テストの決めごと.json');
      assert.deepEqual(linkErrors(vocabulary, dir), []);
      assert.deepEqual(staleNote(dir), [], `${place} にあるときは、置き場の違いを食い違いと言わない`);
    }
    // 両方にあるときは、新しい置き場の値を使う
    const both = scenarioCopy(root, 'references');
    fs.mkdirSync(path.join(both, 'assets'));
    fs.renameSync(path.join(both, 'references', 'シナリオに要る情報の項目.json'), path.join(both, 'assets', 'シナリオに要る情報の項目.json'));
    fs.writeFileSync(path.join(both, 'references', 'シナリオに要る情報の項目.json'), '{}');
    assert.deepEqual(staleNote(both), []);
    // 言葉が変わったときは、作り直すことを知らせ、作り直すと同じになる
    const items = path.join(both, 'assets', 'シナリオに要る情報の項目.json');
    const changed = JSON.parse(read(items));
    changed['結合']['項目'].splice(1, 1);
    fs.writeFileSync(items, JSON.stringify(changed, null, 2));
    assert.match(staleNote(both).join(), /食い違う/);
    assert.equal(command(skill, both, 'すること:=比べる').status, 1);
    assert.equal(command(skill, both).status, 0);
    assert.equal(command(skill, both, 'すること:=比べる').status, 0);
    const none = scenarioCopy(root, null);
    const r = command(SKILL, none, 'すること:=比べる');
    assert.equal(r.status, 2);
    // 1 行目が、探した 2 つの置き場を挙げた理由で、次の行がユーザーのすることかを見る
    assert.match(r.stderr, /^理由: .*assets\/ にも references\/ にも無い\nユーザーが次にすること: /);
    assert.equal(staleNote(none).length, 1, '比べられないことを知らせる');
    assert.deepEqual(staleNote(path.join(root, 'ない')), [], 'シナリオのスキルを入れていない人には知らせない');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
