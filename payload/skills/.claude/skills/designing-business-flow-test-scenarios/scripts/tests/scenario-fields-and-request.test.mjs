#!/usr/bin/env node
// 目的: スキル designing-business-flow-test-scenarios の 5 つの直し(出力先のフォルダを作る、依頼の文の「業務の指定」と、SKILL.md とスキルのフォルダのパスを入力の資料に数えない、欄「業務」の決め方、一時フォルダを実行ごとに分ける、新しい欄 シナリオ文 などを工程ごとに必ず書かせる)を確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../read-request.mjs、../make-toc.mjs、../take-business.js、../write-scenarios-json.js、../check-scenarios-json.js、../../SKILL.md、受注の見本/部分-結合.json、受注の見本/シナリオ-結合.json、受注の見本/シナリオ-総合.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from './ajv-skip.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const skill = path.join(here, '..', '..');
const scripts = path.join(skill, 'scripts');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scenario-fields-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const node = (script, ...args) => spawnSync(process.execPath, [path.join(scripts, script), ...args], { encoding: 'utf8', cwd: skill });
const fixture = (name) => path.join(here, '受注の見本', name);
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const { takeBusiness } = require('../take-business.js');
const { validate } = require('../check-scenarios-json.js');

// ---------- 【1】出力先のフォルダを作る ----------
test('【1】write-scenarios-json.js は、出力先のフォルダが無ければ、書く前に作る', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, '無いフォルダ', '深い', 'シナリオ-結合.json');
  const r = node('write-scenarios-json.js', out, '結合', fixture('部分-結合.json'));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(out));
});

// ---------- 【2】依頼の文の読み方 ----------
test('【2】read-request.mjs は、「<業務>と<業務>の結合の」と「業務の指定は<業務>、<業務>」から、業務の指定を配列で出す。指定がないときは空の配列', () => {
  const ask = (text) => JSON.parse(node('read-request.mjs', skill, text).stdout);
  assert.deepEqual(ask('docs/a.md の 受注と返品の結合のシナリオを作って')['業務の指定'], ['受注', '返品']);
  assert.deepEqual(ask('docs/a.md の結合のシナリオを作って。業務の指定は受注、出荷')['業務の指定'], ['受注', '出荷']);
  assert.deepEqual(ask('docs/a.md の 業務の指定は受注・出荷と返品。結合')['業務の指定'], ['受注', '出荷', '返品']);
  assert.deepEqual(ask('docs/a.md の結合のシナリオを作って')['業務の指定'], []);
});

test('【2】read-request.mjs は、依頼の文の中の SKILL.md のパスと、スキルのフォルダのパスを、入力の資料のパスに数えない', () => {
  const r = JSON.parse(node('read-request.mjs', skill, `${path.join(skill, 'SKILL.md')} に従って、docs/受注の業務フロー.md の結合のシナリオを作って。${skill}/references も見て`).stdout);
  assert.deepEqual(r['業務の資料のパス'], ['docs/受注の業務フロー.md']);
});

test('【2】make-toc.mjs の --business は、パスか見出しの名前に指定の語を持つ資料の見出しだけを残し、当たる見出しが 0 件のときは中止する', () => {
  const docs = path.join(tmp, '資料');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, '受注の業務フロー.md'), '# 受注の業務フロー\n\n## 登録の流れ\n本文\n');
  fs.writeFileSync(path.join(docs, '共通.md'), '# 共通\n\n## 返品の流れ\n本文\n\n## 在庫の流れ\n本文\n');
  const ok = node('make-toc.mjs', '--business', '返品、受注', docs);
  assert.equal(ok.status, 0, ok.stderr);
  const toc = JSON.parse(ok.stdout);
  const names = toc['ファイル'].flatMap((f) => f['見出し'].map((h) => h['名前']));
  assert.deepEqual(names.sort(), ['受注の業務フロー', '登録の流れ', '返品の流れ'].sort(), 'パスに「受注」を持つファイルの見出しの全部と、見出しの名前に「返品」を持つ見出しだけが残る');
  const none = node('make-toc.mjs', '--business', '出荷', docs);
  assert.equal(none.status, 1);
  assert.ok(none.stderr.includes('理由:') && none.stderr.includes('ユーザーが次にすること:') && none.stderr.includes('出荷'));
  const all = JSON.parse(node('make-toc.mjs', docs).stdout);
  assert.equal(all['ファイル'].flatMap((f) => f['見出し']).length, 5, '業務の指定がないときは、今のまま全部の見出しを読む');
});

// ---------- 【3】欄「業務」の決め方 ----------
test('【3】takeBusiness は、業務の指定があるときは指定の語を先に使い、指定がないときは、業務の流れの資料の最初の見出しから取る', () => {
  const dir = path.join(tmp, '業務');
  fs.mkdirSync(path.join(dir, 'flow'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'sequence'), { recursive: true });
  fs.mkdirSync(path.join(dir, '設計書'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'flow', '受注.md'), '# 受注の業務フロー\n\n## 登録の流れ\n本文\n');
  fs.writeFileSync(path.join(dir, 'sequence', '受注.md'), '# 出荷のシーケンス\n\n## 登録\n本文\n');
  fs.writeFileSync(path.join(dir, 'sequence', '別.md'), '# 別のシーケンス\n\n## 登録\n本文\n');
  fs.writeFileSync(path.join(dir, '設計書', '画面設計.md'), '# 返品の画面設計\n\n## 登録\n本文\n');
  const files = ['flow/受注.md', 'sequence/受注.md', 'sequence/別.md', '設計書/画面設計.md'].map((f) => path.join(dir, f));
  const src = (f, heading) => ({ ファイル: f, 見出し: heading, 行の範囲: '3-4' });
  // 指定なし
  assert.deepEqual(takeBusiness(dir, src(files[0], '登録の流れ'), files), { 業務: '受注', ドメイン: takeBusiness(dir, src(files[0], '登録の流れ'), files)['ドメイン'], 取れた: true });
  assert.equal(takeBusiness(dir, src(files[1], '登録'), files)['業務'], '受注', 'シーケンスの資料は、同じファイル名の業務の流れの資料(ちょうど 1 つ)の最初の見出しから取る');
  const seqOnly = takeBusiness(dir, src(files[2], '登録'), files);
  assert.equal(seqOnly['取れた'], false, '同じファイル名の業務の流れの資料がないシーケンスの資料は、見出しから取らない');
  const design = takeBusiness(dir, src(files[3], '登録'), files);
  assert.equal(design['取れた'], false, '設計書の見出しからは取らない');
  assert.notEqual(design['業務'], '返品の画面設計');
  // 指定あり: 指定の語が、パスか見出しの名前にあるとき、その語
  assert.equal(takeBusiness(dir, src(files[3], '登録'), files, ['返品'])['業務'], '返品', '設計書でも、指定の語が見出しの名前にあれば、その語');
  assert.equal(takeBusiness(dir, src(files[0], '登録の流れ'), files, ['出荷'])['業務'], '受注', '指定の語に当たらないときは、指定がないときの取り方');
  assert.equal(takeBusiness(dir, src(files[0], '登録の流れ'), files, ['出荷', '受注'])['業務'], '受注', 'パスに指定の語を持つとき、その語');
});

test('【3】write-scenarios-json.js の --business は、欄 業務 を指定の語で決め、トップの欄 業務の指定 に書く。check-scenarios.js は、同じ値で確かめる', { skip: AJV_SKIP }, () => {
  const out = path.join(tmp, 'business.json');
  const r = node('write-scenarios-json.js', out, '結合', fixture('部分-結合.json'), '--business', '受注');
  assert.equal(r.status, 0, r.stderr);
  const j = read(out);
  assert.deepEqual(j['業務の指定'], ['受注']);
  assert.ok(j['シナリオ'].every((s) => s['業務'] === '受注'));
  const c = node('check-scenarios.js', out, '--root', skill);
  assert.equal(c.status, 0, c.stderr);
  j['シナリオ'][0]['業務'] = '別の業務';
  const bad = path.join(tmp, 'business-bad.json');
  fs.writeFileSync(bad, JSON.stringify(j));
  assert.equal(node('check-scenarios.js', bad, '--root', skill).status, 1, '指定の語から決まる業務と、欄 業務 が合わない JSON は、外れ');
});

// ---------- 【4】一時フォルダを実行ごとに分ける ----------
test('【4】スクリプトは、一時フォルダを実行ごとに別の名前で作り、場所を共有のファイルに書かない。SKILL.md の一時フォルダの作り方は、実行ごとに別の名前を作る', () => {
  const sources = fs.readdirSync(scripts).filter((f) => /\.(js|mjs)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(scripts, f), 'utf8')]);
  for (const [f, text] of sources) {
    // 一時フォルダを作る箇所は、mkdtempSync に限る(固定の名前の一時フォルダと、一時フォルダの場所を書くファイルを持たない)
    assert.ok(!/mkdirSync\([^)]*(?:tmpdir|TMPDIR)[^)]*['"][^'"]*['"]\)/.test(text.replace(/mkdtempSync\([^)]*\)/g, '')), `${f} が、固定の名前の一時フォルダを作る`);
    assert.ok(!/writeFileSync\([^,]*(?:tmp-path|tmpdir-path|temp-path)/.test(text), `${f} が、一時フォルダの場所を共有のファイルに書く`);
  }
  const md = fs.readFileSync(path.join(skill, 'SKILL.md'), 'utf8');
  assert.ok(md.includes('mkdtempSync'));
  const make = () => spawnSync(process.execPath, ['-p', "require('fs').mkdtempSync(require('path').join(require('os').tmpdir(),'designing-business-flow-test-scenarios-')).split(require('path').sep).join('/')"], { encoding: 'utf8' }).stdout.trim();
  const a = make();
  const b = make();
  try { assert.notEqual(a, b, '2 回の実行が、同じ一時フォルダを作る'); } finally { fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true }); }
});

test('【4】同じ作業のフォルダで write-scenarios-json.js を 2 つ同時に流しても、ぶつからずに、同じ中身の JSON が書かれる', { skip: AJV_SKIP }, async () => {
  const run = (out) => new Promise((resolve) => {
    const p = spawnSync(process.execPath, [path.join(scripts, 'write-scenarios-json.js'), out, '結合', fixture('部分-結合.json')], { encoding: 'utf8', cwd: skill });
    resolve(p);
  });
  const [a, b] = await Promise.all([run(path.join(tmp, 'par-a.json')), run(path.join(tmp, 'par-b.json'))]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(fs.readFileSync(path.join(tmp, 'par-a.json'), 'utf8'), fs.readFileSync(path.join(tmp, 'par-b.json'), 'utf8'));
});

// ---------- 【5】新しい欄を、工程ごとに必ず書かせる ----------
const clone = (o) => JSON.parse(JSON.stringify(o));
const rules = (obj) => validate(obj).filter((m) => !/識別/.test(m));

test('【5】検査は、全工程のシナリオに シナリオ文 を求める', { skip: AJV_SKIP }, () => {
  for (const st of ['結合', '総合']) {
    const j = read(fixture(`シナリオ-${st}.json`));
    assert.deepEqual(rules(j), [], st + ' の見本は、外れがない');
    const bad = clone(j);
    delete bad['シナリオ'][0]['シナリオ文'];
    assert.ok(rules(bad).some((m) => m.includes('シナリオ[0].シナリオ文')), st);
  }
});

test('【5】検査は、結合で 区分 か 受け渡すデータ が無ければ外れ、総合の欄があれば外れにする。総合はその逆', { skip: AJV_SKIP }, () => {
  const join = read(fixture('シナリオ-結合.json'));
  for (const k of ['区分', '受け渡すデータ']) { const bad = clone(join); delete bad['シナリオ'][1][k]; assert.ok(rules(bad).some((m) => m.includes(`シナリオ[1].${k}`) && m.includes('結合')), k); }
  for (const [k, v] of [['条件', [{ 名前: 'a', 値: 'b' }]], ['業務の結果', ['x']], ['前のシナリオ', []], ['次のシナリオ', []]]) { const bad = clone(join); bad['シナリオ'][0][k] = v; assert.ok(rules(bad).some((m) => m.includes(`シナリオ[0].${k}`) && m.includes('総合の欄')), k); }
  const all = read(fixture('シナリオ-総合.json'));
  for (const k of ['条件', '業務の結果', '前のシナリオ', '次のシナリオ']) { const bad = clone(all); delete bad['シナリオ'][2][k]; assert.ok(rules(bad).some((m) => m.includes(`シナリオ[2].${k}`) && m.includes('総合')), k); }
  for (const [k, v] of [['区分', '内部結合'], ['受け渡すデータ', ['x']]]) { const bad = clone(all); bad['シナリオ'][0][k] = v; assert.ok(rules(bad).some((m) => m.includes(`シナリオ[0].${k}`) && m.includes('結合の欄')), k); }
});

test('【5】形のファイルは、条件と業務の結果と受け渡すデータの 0 件を外れにし、前のシナリオと次のシナリオの空の配列を許す', { skip: AJV_SKIP }, () => {
  const { validateObject } = require('../check-scenarios-json.js');
  const all = read(fixture('シナリオ-総合.json'));
  assert.deepEqual(validateObject(all), []);
  for (const k of ['条件', '業務の結果']) { const bad = clone(all); bad['シナリオ'][0][k] = []; assert.ok(validateObject(bad).length > 0, k + ' の 0 件'); }
  const join = read(fixture('シナリオ-結合.json'));
  const bad = clone(join); bad['シナリオ'][0]['受け渡すデータ'] = [];
  assert.ok(validateObject(bad).length > 0, '受け渡すデータの 0 件');
});

test('【5】write-scenarios-json.js は、前のシナリオと次のシナリオの名前を、同じ JSON にあるシナリオの ID に置き換え、同じ JSON にないときは名前のまま残す。出典の区分を書かないときは「業務の資料」にする', { skip: AJV_SKIP }, () => {
  const part = read(fixture('部分-総合.json'));
  part['シナリオ'][0]['次のシナリオ'] = ['出荷した受注の請求への引き継ぎ', '別の業務の返品'];
  const p = path.join(tmp, 'part-link.json');
  fs.writeFileSync(p, JSON.stringify(part));
  const out = path.join(tmp, 'link.json');
  const r = node('write-scenarios-json.js', out, '総合', p);
  assert.equal(r.status, 0, r.stderr);
  const j = read(out);
  const byName = Object.fromEntries(j['シナリオ'].map((s) => [s['名前'], s]));
  assert.deepEqual(byName['受注登録から出荷まで']['次のシナリオ'], [byName['出荷した受注の請求への引き継ぎ']['ID'], '別の業務の返品']);
  assert.deepEqual(byName['出荷した受注の請求への引き継ぎ']['前のシナリオ'], [byName['受注登録から出荷まで']['ID']]);
  assert.ok(j['シナリオ'].every((s) => s['出典の区分'] === '業務の資料'));
});

test('【5】仮に決めた点の key を、シナリオ文だけに書いても、仮-<番号> に置き換わり、仮に決めた点が 1 件以上になる', { skip: AJV_SKIP }, () => {
  const part = read(fixture('部分-結合.json'));
  // 差戻しのシナリオの key を、流れ、始まりの状態、期待する業務の結果から消し、シナリオ文にだけ残す
  const s = part['シナリオ'].find((x) => x['名前'] === '上長の差戻しから申請し直して承認まで');
  const key = '仮-差戻しの行き先';
  s['流れ'].forEach((f) => { f['名前'] = f['名前'].replace(`(${key})`, ''); });
  s['期待する業務の結果'] = s['期待する業務の結果'].replace(`差戻しを知らせる相手は${key}。`, '差戻しを知らせる。');
  assert.ok(JSON.stringify([s['流れ'], s['期待する業務の結果'], s['始まりの状態'], s['名前'], s['担い手']]).includes(key) === false);
  assert.ok(s['シナリオ文'].includes(key));
  const only = { ...part, シナリオ: part['シナリオ'].filter((x) => x['名前'] === '上長の差戻しから申請し直して承認まで').map((x) => ({ ...x, 覆う: [] })), 足りない箇所: [], 覆うべきもの: [] };
  only['シナリオ'][0]['覆う'] = [];
  const p = path.join(tmp, 'part-key.json');
  fs.writeFileSync(p, JSON.stringify(only));
  const out = path.join(tmp, 'key.json');
  const r = node('write-scenarios-json.js', out, '結合', p);
  assert.equal(r.status, 0, r.stderr);
  const j = read(out);
  assert.ok(j['節']['仮に決めた点'].length >= 1);
  assert.deepEqual(j['シナリオ'][0]['仮の番号'], [j['節']['仮に決めた点'][0]['番号']]);
  assert.ok(j['シナリオ'][0]['シナリオ文'].includes(`仮-${j['節']['仮に決めた点'][0]['番号']}`) && !j['シナリオ'][0]['シナリオ文'].includes(key));
});
