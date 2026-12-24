#!/usr/bin/env node
// 目的: 言葉の一覧が、シナリオのスキルの値と同じかと、元の JSON を新しい置き場、前の置き場の順に読み、どちらにも無いときに止まるかと、形の合わないつながりの一覧を読まずに止まるかを確かめる
// 引数: なし
// 読むもの: テスト対象のスクリプト、assets のファイル、references の形のファイルと言葉の一覧.つながり.json、.tools/node_modules の Ajv、シナリオのスキルの assets と references の JSON と、scripts のファイル(環境変数 SCENARIO_SKILL があるときは、そのフォルダ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, DEFAULT_SCENARIO, linkErrors, readLinkList } from '../build-vocabulary.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { F } from '../field-names.mjs';
import { staleNote } from '../run.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(p, 'utf8');
const voc = JSON.parse(read(path.join(SKILL, 'assets', '言葉の一覧.json')));

const hasScenario = fs.existsSync(DEFAULT_SCENARIO);
const scenarioDir = process.env.SCENARIO_SKILL ?? DEFAULT_SCENARIO;
const found = hasScenario || Boolean(process.env.SCENARIO_SKILL);

test('言葉の一覧が、シナリオのスキルの値と同じ', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  const { vocabulary, missing } = build(scenarioDir, labels);
  assert.deepEqual(missing, []);
  assert.deepEqual(vocabulary, voc);
});

test('表示の名前が無い項目は、名前を知らせる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  delete labels['求める情報']['担い手'];
  assert.deepEqual(build(scenarioDir, labels).missing, ['担い手']);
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

test('つながりの一覧は、形に合うときだけ読め、合わないときは外れの場所を言う', { skip: AJV_SKIP }, () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'links-'));
  try {
    const good = readLinkList();
    const file = path.join(dir, 'つながり.json');
    for (const bad of [{}, [], { 'つながり': [{}] }, { 'つながり': [{ ...good['つながり'][0], '余分': 'x' }] }, { ...good, 'メモ': 1 }]) {
      fs.writeFileSync(file, JSON.stringify(bad));
      // 外れの文が、ファイルの名前と、場所と、直し方を持つかを見る
      assert.throws(() => readLinkList(file), /つながり\.json が形に合わない: \/.*直し方: /, JSON.stringify(bad));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 元の 2 つの JSON を、指定した置き場に持つ、シナリオのスキルの写しを作る。置き場が無いときは、フォルダだけを作る
function scenarioCopy(root, place) {
  const dir = path.join(root, path.basename(DEFAULT_SCENARIO));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, place ?? '.'), { recursive: true });
  for (const name of place ? ['シナリオに要る情報の項目.json', 'テストの決めごと.json'] : []) {
    const from = ['assets', 'references'].map((d) => path.join(scenarioDir, d, name)).find((p) => fs.existsSync(p));
    fs.copyFileSync(from, path.join(dir, place, name));
  }
  return dir;
}

test('元の JSON は、assets に無ければ前の置き場の references から読み、どちらにも無ければ理由と次にすることを出して止まる', { skip: found ? AJV_SKIP : 'シナリオのスキルが隣に無い' }, () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scenario-'));
  const labels = JSON.parse(read(path.join(SKILL, 'assets', '表示の名前.json')));
  const command = (dir) => spawnSync('node', [path.join(SKILL, 'scripts', 'build-vocabulary.mjs'), '--check', '--scenario-skill', dir], { encoding: 'utf8' });
  try {
    for (const place of ['assets', 'references']) {
      const dir = scenarioCopy(root, place);
      const { vocabulary } = build(dir, labels);
      assert.equal(vocabulary['使いみちの文'][0]['ファイル'], `designing-business-flow-test-scenarios/${place}/シナリオに要る情報の項目.json`);
      assert.equal(vocabulary['決めごとの取得元'], 'テストの決めごと.json');
      assert.deepEqual(linkErrors(vocabulary, dir), []);
      assert.deepEqual(staleNote(voc, labels, dir), [], `${place} にあるときは、置き場の違いを食い違いと言わない`);
    }
    // 両方にあるときは、新しい置き場の値を使う
    const both = scenarioCopy(root, 'references');
    fs.mkdirSync(path.join(both, 'assets'));
    fs.renameSync(path.join(both, 'references', 'シナリオに要る情報の項目.json'), path.join(both, 'assets', 'シナリオに要る情報の項目.json'));
    fs.writeFileSync(path.join(both, 'references', 'シナリオに要る情報の項目.json'), '{}');
    assert.deepEqual(staleNote(voc, labels, both), []);
    const none = scenarioCopy(root, null);
    const r = command(none);
    assert.equal(r.status, 2);
    // 1 行目が、探した 2 つの置き場を挙げた理由で、次の行がユーザーのすることかを見る
    assert.match(r.stderr, /^理由: .*assets\/ にも references\/ にも無い\nユーザーが次にすること: /);
    assert.equal(staleNote(voc, labels, none).length, 1, '比べられないことを知らせる');
    assert.deepEqual(staleNote(voc, labels, path.join(root, 'ない')), [], 'シナリオのスキルを入れていない人には知らせない');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
