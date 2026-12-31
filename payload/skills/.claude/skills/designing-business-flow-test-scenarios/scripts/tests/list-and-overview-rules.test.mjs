#!/usr/bin/env node
// 目的: 業務の指定があるときの表題の業務の名前、業務の塊と絞り込み、概要の画面の文、資料の場所、見出しの折り返し、結合の出典の区分の決まりを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../render-scenarios-html.js、./シナリオの確かめ.js、販売と在庫の見本、受注の見本、新しい欄の見本のシナリオの JSON
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-rules-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const fixture = (dir, stage) => read(path.join(here, dir, `シナリオ-${stage}.json`));
let count = 0;
const render = (json) => {
  const input = path.join(tmp, `${++count}.json`), out = path.join(tmp, `${count}.html`);
  fs.writeFileSync(input, JSON.stringify(json));
  const r = spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(scripts, '..', 'assets', 'シナリオの画面.json'), input, out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return fs.readFileSync(out, 'utf8');
};
// 画面は改行を含むので、次の閉じタグまでを、改行を含めて最短で取る
const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)[1];
const viewOf = (html, id) => html.match(new RegExp('<section class="view" id="' + id + '"[\\s\\S]*?</section>'))[0];

test('表題は、業務の指定の語、なければシナリオの業務の名前。4 つ以上は「ほか n 業務」', { skip: AJV_SKIP }, () => {
  const json = fixture('販売と在庫の見本', '結合');
  const html = render(json);
  assert.equal(titleOf(html), '受注 ほか 3 業務のシナリオ(結合)');
  assert.ok(html.includes('<b class="sb-name">受注 ほか 3 業務</b>') && html.includes('<h2 class="scope-name">受注 ほか 3 業務</h2>'));
  assert.equal(titleOf(render({ ...json, 業務の指定: ['受注', '返品'] })), '受注・返品のシナリオ(結合)');
});

test('業務が 1 つだけのときは、塊の見出しを隠し、業務の絞り込みを出さない。選べる値が 1 つの区分と出典の切り替えも出さない', { skip: AJV_SKIP }, () => {
  const json = fixture('受注の見本', '結合');
  json['シナリオ'] = json['シナリオ'].filter((x) => x['区分'] === '内部結合');
  json['数えた流れ'] = json['数えた流れ'].filter((f) => json['シナリオ'].some((x) => x['ID'] === f['シナリオ']));
  Object.assign(json['節']['今回の状態'], { 追加したシナリオ: [] });
  const html = render({ ...json, 節: { ...json['節'], 網羅: [] } });
  assert.ok(html.includes('<summary hidden><b>受注</b>') && html.includes('details.grp>summary[hidden]{display:none}'));
  assert.ok(!/<select class="fsel/.test(html) && !html.includes('class="kpills"') && !html.includes('<div class="filters"'));
  assert.ok(!html.includes('ごとの塊で並べている。</span>'));
  assert.ok(viewOf(html, 'scn').includes(`<span class="sub">${json['シナリオ'].length} 件</span>`));
});

test('同じ名前の業務が 2 つのドメインに出るときは、ドメインの段を出さず、業務の名前ごとに 1 つの塊にする', { skip: AJV_SKIP }, () => {
  const json = fixture('販売と在庫の見本', '結合');
  const moved = json['シナリオ'].find((x) => x['ドメイン'] === '在庫');
  moved['業務'] = '受注';
  moved['識別'] = createRequire(import.meta.url)('./シナリオの確かめ.js').identityOf('シナリオ', moved);
  const html = render(json);
  assert.ok(!html.includes('class="grp dgrp"') && !/<select class="fsel f-dom"/.test(html));
  assert.equal((viewOf(html, 'scn').match(/<b>受注<\/b>/g) || []).length, 1);
});

test('出典を選んでも業務の選択を書き換えず、ページを開いたときに 1 行目を開かない', { skip: AJV_SKIP }, () => {
  const html = render(fixture('新しい欄の見本', '結合'));
  assert.ok(html.includes("t.classList.contains('f-biz')?'.f-biz':'.f-src'"));
  assert.ok(!html.includes('setOpen(f,true)'));
});

test('概要の画面は決めた頭の文だけを持ち、流す人向けの文と回を出さない', { skip: AJV_SKIP }, () => {
  const html = render(fixture('受注の見本', '総合'));
  // 使う人が見る文だけを調べるため、スクリプトと CSS を先に除く
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  assert.ok(body.includes('<h1>概要</h1><p class="lead">シナリオの件数、網羅、確認が要る点の件数。</p>'));
  for (const w of ['今回の状態', 'もう一度流す', '回目', '前の回', 'スキルを流し直す', 'チャットで伝える', '終わりの条件', '<dt>回</dt>']) assert.ok(!body.includes(w), w);
  assert.ok(body.includes('<li>「概要」で、シナリオの件数と、確認が要る点の件数を見る。</li>'));
});

test('読んだ範囲の title 属性は、ファイル名だけ', { skip: AJV_SKIP }, () => {
  // 画面に短い名前で出すファイルの、元のパスを title の値から取る
  const titles = [...viewOf(render(fixture('受注の見本', '結合')), 'read').matchAll(/title="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(titles.length > 0 && titles.every((t) => !t.includes('/')), titles.join());
});

test('幅 761px 以上で、表の見出しのセルは折り返さない(資料から取った名前の列を除く)', { skip: AJV_SKIP }, () => {
  assert.ok(render(fixture('受注の見本', '総合')).includes('@media (min-width:761px){.mx thead th{white-space:nowrap}.mx thead th.wrapok{white-space:normal}'));
});

test('結合のシナリオは、出典の区分が必須で、区分に合う資料の出典を持つ', { skip: AJV_SKIP }, () => {
  const { validateObject } = createRequire(import.meta.url)('./シナリオの確かめ.js');
  const json = { ...fixture('受注の見本', '結合'), 詳細設計の資料: ['設計'] };
  const errorsWith = (change) => { const c = structuredClone(json); change(c['シナリオ'][0]); return validateObject(c).join('\n'); };
  const design = { ファイル: '設計/a.md', 見出し: 'x', 行の範囲: '1-2' };
  assert.deepEqual(validateObject(json), []);
  assert.match(errorsWith((s) => { delete s['出典の区分']; }), /出典の区分 が無い/);
  assert.match(errorsWith((s) => { s['出典の区分'] = '詳細設計'; }), /詳細設計の資料 のファイルと行の範囲がない/);
  assert.match(errorsWith((s) => { s['出典'] = [design]; }), /業務の資料のファイルがない/);
  assert.equal(errorsWith((s) => { s['出典の区分'] = '詳細設計'; s['出典'].push(design); }), '');
});

test('相対パスと絶対パスの書き方が違っても、同じファイルとして比べる', { skip: AJV_SKIP }, () => {
  const { validateObject } = createRequire(import.meta.url)('./シナリオの確かめ.js');
  const json = fixture('受注の見本', '結合');
  const root = path.join(scripts, '..');
  const absolute = (s) => s['出典'].map((o) => ({ ...o, ファイル: path.join(root, o['ファイル']) }));
  const asBusiness = structuredClone(json);
  asBusiness['シナリオ'][0]['出典'] = absolute(asBusiness['シナリオ'][0]);
  assert.deepEqual(validateObject(asBusiness, { root }), []);
  const asDetail = structuredClone(asBusiness);
  asDetail['シナリオ'][0]['出典の区分'] = '詳細設計';
  assert.match(validateObject(asDetail, { root }).join('\n'), /詳細設計の資料 のファイルと行の範囲がない/);
});

test('確定した置き場の種類が詳細設計のファイルは、業務の資料に入れず、詳細設計の資料に入れる', { skip: AJV_SKIP }, () => {
  const part = read(path.join(here, '受注の見本', '部分-結合.json'));
  const detail = 'scripts/tests/新しい欄の見本/詳細設計/受注の承認の定義.md';
  part['確定した置き場'].push({ 情報: '各段で登録・更新・表示されるデータ', 種類: '詳細設計', ファイル: detail, 見出し: '', 行の範囲: '1-5' });
  const sc = part['シナリオ'][0];
  sc['出典の区分'] = '詳細設計';
  sc['出典'].push({ ファイル: detail, 見出し: '承認の経路', 行の範囲: '3-5' });
  const input = path.join(tmp, 'detail-part.json'), out = path.join(tmp, 'detail-out.json');
  fs.writeFileSync(input, JSON.stringify(part));
  const r = spawnSync(process.execPath, [path.join(scripts, 'write-scenarios-json.js'), out, '結合', input, '--root', path.join(scripts, '..')], { encoding: 'utf8', cwd: tmp });
  assert.equal(r.status, 0, r.stderr);
  const json = read(out);
  assert.ok(!json['業務の資料'].includes(detail) && json['業務の資料'].length > 0);
  assert.deepEqual(json['詳細設計の資料'], [detail]);
});

test('「詳細設計」の出典に行の範囲がないと、外れになる', { skip: AJV_SKIP }, () => {
  const { validateObject } = createRequire(import.meta.url)('./シナリオの確かめ.js');
  const json = { ...fixture('受注の見本', '結合'), 詳細設計の資料: ['設計'] };
  const sc = json['シナリオ'][0];
  sc['出典の区分'] = '詳細設計';
  for (const source of [{ ファイル: '設計/a.md', 見出し: 'x' }, { ファイル: '設計/a.md', 見出し: 'x', 行の範囲: '' }]) {
    const c = structuredClone(json);
    c['シナリオ'][0]['出典'].push(source);
    assert.match(validateObject(c).join('\n'), /行の範囲/);
  }
});
