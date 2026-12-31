#!/usr/bin/env node
// 目的: read-asset.mjs が、assets/ の設定の JSON を形のファイルで確かめてから読み、形に合わないときと、前提ツールの Ajv を読めないときの両方で、理由とユーザーが次にすることを持つ誤りで止まることと、once が、最初に使うときに 1 回だけ作ることと、部品を import しただけでは止まらないことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: このスキルの scripts/、assets/、references/ のファイル
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import スキル from '../../../共通/scripts/スキル.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once, readAsset } from '../../../共通/scripts/read-asset.mjs';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-asset-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 形のファイルを持つ assets/ の設定の JSON の名前。
// 共通/assets/ にまとまった物もあるので、スキルが使う名前を並べる。並びにないスキルは、自分の assets/ から拾う
const USED = {
  'generating-design-decision-record': ['例文の作り方の表', '値の使いみちの表', '文の振り分けの表', '雛形の一覧'],
  'generating-design-md-and-system-html': ['標準のタグの名前', '画面のファイルの書き方', '雛形の一覧'],
  'reporting-measured-screen-appearance': ['値の使いみちの表', '部品の使いみちの表'],
  'reporting-repository-design-inventory': ['値の使いみちの表', '標準のタグの名前', '画面のファイルの書き方'],
};
const part = (d, f) => スキル.part(path.join(SKILL, d, f));
const NAMES = USED[path.basename(SKILL)] ?? fs.readdirSync(path.join(SKILL, 'assets')).filter((f) => f.endsWith('.json') && fs.existsSync(part('references', f.replace(/\.json$/, '.schema.json')))).map((f) => f.replace(/\.json$/, ''));

test('assets/ の設定の JSON は、どれも形のファイルに合い、同じ中身で読める', { skip: AJV_SKIP }, () => {
  assert.ok(NAMES.length > 0);
  for (const n of NAMES) assert.deepEqual(readAsset(n), JSON.parse(fs.readFileSync(part('assets', `${n}.json`), 'utf8')));
});

// 形に合わない設定の JSON を持つスキルの写しを作り、read-asset.mjs を、toolsDir を Ajv の置き場にして使う。
const [name] = NAMES;
const copy = path.join(tmp, 'skill');
for (const d of ['scripts', 'references', 'assets']) fs.mkdirSync(path.join(copy, d), { recursive: true });
fs.writeFileSync(path.join(copy, 'SKILL.md'), '');
fs.cpSync(fs.realpathSync(path.join(SKILL, '..', '共通')), path.join(tmp, '共通'), { recursive: true });
for (const f of ['read-asset.mjs', '../../共通/scripts/shared/確かめる.mjs']) fs.cpSync(path.join(SKILL, 'scripts', f), path.join(copy, 'scripts', f));
fs.copyFileSync(part('references', `${name}.schema.json`), path.join(copy, 'references', `${name}.schema.json`));
fs.writeFileSync(path.join(copy, 'assets', `${name}.json`), '{"余り": 1}');
const evaluate = (toolsDir, body) => spawnSync(process.execPath, ['-e', `import(${JSON.stringify(path.join(copy, 'scripts', '../../共通/scripts/read-asset.mjs'))}).then((m) => { ${body} })`], { encoding: 'utf8', env: { ...process.env, SKILL_DIR: copy, SKILL_DATA_CHECK_TOOLS: toolsDir } });
const read = `try { m.readAsset(${JSON.stringify(name)}); console.log('読めた'); } catch (e) { console.log(JSON.stringify([e.constructor.name, e.reason, e.next, e.message])); }`;

test('形に合わない JSON は、理由と直し方を持つ誤りで止まる', { skip: AJV_SKIP }, () => {
  // 写したフォルダは .tools を持たないので、このスキルの .tools を環境変数で渡す。
  const [kind, reason, next, message] = JSON.parse(evaluate(process.env.SKILL_DATA_CHECK_TOOLS || path.join(SKILL, '.tools'), read).stdout);
  assert.equal(kind, 'AssetError');
  assert.match(reason, /形のファイルに合わない/);
  assert.match(next, /入れ直して/);
  assert.match(message, /^理由: .+ ユーザーが次にすること: .+/);
});

test('Ajv を読めないときは、確かめを飛ばさずに、入れてよいかを 1 回だけ聞いて入れる案内を持つ誤りにする', () => {
  const [kind, reason, next] = JSON.parse(evaluate(path.join(tmp, 'ない'), read).stdout);
  assert.equal(kind, 'AssetError');
  assert.match(reason, /確かめられない\(.*Ajv/);
  assert.match(next, /^中止せずに、AI が、.*入れてよいかを 1 回だけ聞き、入れるなら .*AI が入れて、.*実行し直して続ける/);
});

test('Ajv がなくても、このスキルのスクリプトは、import しただけでは止まらない', () => {
  // 直接実行の入り口は、実行したファイルだけで動くので、import では処理を始めない。
  for (const f of fs.readdirSync(path.join(SKILL, 'scripts')).filter((x) => x.endsWith('.mjs') && fs.readFileSync(path.join(SKILL, 'scripts', x), 'utf8').includes('read-asset.mjs'))) {
    const r = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(path.join(SKILL, 'scripts', f))})`], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(tmp, 'ない') } });
    assert.equal(r.status, 0, `${f}: ${r.stderr}`);
  }
});

test('once は、最初に使うときに 1 回だけ作り、2 回目からは同じ値を返す', () => {
  let made = 0;
  const value = once(() => { made++; return { n: made }; });
  assert.equal(made, 0);
  assert.equal(value(), value());
  assert.equal(made, 1);
});
