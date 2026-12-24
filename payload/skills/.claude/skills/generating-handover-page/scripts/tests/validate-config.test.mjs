#!/usr/bin/env node
// 目的: validate-config.mjs が、合う設定を通し、外れ(ないパス、PC のパス、扱いの値、一式の外、差し込み、書かない語、欄の不足)を全件出すかを確かめる
// 引数: なし
// 読むもの: ../validate-config.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test, { after } from 'node:test';
import { hasPcPath } from '../validate-config.mjs';
import { AJV_SKIP } from './ajv-skip.mjs';
import { makeKit, run, runByLink } from './kit.mjs';

// ホームを表す記号で始まるパスを直接書かないように、つないで作る
const HOME_FILE = ['~', '.pgpass'].join('/');

// Ajv がないときは、架空の一式を作れないので、一式を使うテストを飛ばす
const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
const check = (change) => run('validate-config.mjs', [kit.config(change), kit.dir]);
const fails = (change, ...words) => {
  const r = check(change);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  for (const w of words) assert.ok(r.stderr.includes(w), `「${w}」が出る: ${r.stderr}`);
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: /m);
  return r.stderr;
};

test('PC のパスの形を拾い、https の URL の中の文字は拾わない', () => {
  // テストの文の中に、実在の形のパスを直接書かないように、つないで作る
  for (const p of [['', 'Users', 'x'], ['', 'home', 'x'], ['', 'tmp', 'x'], ['', 'private', 'tmp', 'x'], ['', 'var', 'folders', 'x'], ['', 'private', 'var', 'x']]) {
    assert.equal(hasPcPath(`置き場は ${p.join('/')} です`), true, p.join('/'));
  }
  assert.equal(hasPcPath(`~${'\\'}x`), true, '~ と \\');
  for (const p of ['.pgpass', 'projects/sample-shop', 'tmp/x', 'home/x', 'work/tmp/x']) assert.equal(hasPcPath(`${['~', p].join('/')} を使う`), false, p);
  for (const root of ['Users', 'home', 'tmp']) {
    for (const sep of ['と', '・', '→', '，']) assert.equal(hasPcPath(`${HOME_FILE}${sep}${['', root, 'x'].join('/')}`), true, `${HOME_FILE} の後ろの ${sep} に続く ${root}`);
  }
  assert.equal(hasPcPath(`C:${'\\'}work`), true, 'ドライブ文字');
  assert.equal(hasPcPath(`D:${'/'}work`), true, 'ドライブ文字と /');
  assert.equal(hasPcPath(`https://example.com/${'home'}/${'tmp'}/a`), false, 'URL');
  assert.equal(hasPcPath('docs/業務 の下'), false);
});

test('合格の条件 1 の前提: 合う設定は通る', { skip: AJV_SKIP }, () => {
  const r = check();
  assert.equal(r.status, 0, r.stderr);
});

test('合格の条件 2: ないパスを指すと、そのパスの外れを出す', { skip: AJV_SKIP }, () => {
  fails((c) => { c.見本[0].パス = '見本/ない見本.md'; }, '/見本/0/パス', '見本/ない見本.md');
});

test('合格の条件 3: PC の絶対パスがあると外れを出す', { skip: AJV_SKIP }, () => {
  fails((c) => { c.注意.push(`置き場は ${['', 'Users', 'x', 'kit'].join('/')}`); }, '/注意/2', 'PC のパス');
});

test('ホームを表す記号で始まるパスは通り、利用者の名前を含むホームのフォルダは外れのまま', { skip: AJV_SKIP }, () => {
  const ok = check((c) => { c.注意.push(`${HOME_FILE} を使う`); });
  assert.equal(ok.status, 0, ok.stderr);
  for (const root of ['Users', 'home']) fails((c) => { c.注意.push(['', root, 'x', '.pgpass'].join('/')); }, '/注意/2', 'PC のパス');
});

test('添える見本は、1 つずつパスを確かめる', { skip: AJV_SKIP }, () => {
  fails((c) => { c.資料へのお願い[0].見本のパス[1] = '見本/ない.html'; }, '/資料へのお願い/0/見本のパス/1');
  fails((c) => { c.資料へのお願い[0].見本のパス = []; }, '/資料へのお願い/0/見本のパス');
});

test('合格の条件 4: 扱いが 3 つの値のどれでもないと外れを出す', { skip: AJV_SKIP }, () => {
  fails((c) => { c.渡すスキル[0].扱い = '自動で流す'; }, '/渡すスキル/0/扱い', '自動で流す');
});

test('外れは全件を出す', { skip: AJV_SKIP }, () => {
  fails((c) => {
    delete c.確かめた日;
    c.渡すスキル[0].扱い = '自動で流す';
    c.見本[0].パス = '見本/ない.md';
    c.連絡先 = 'x';
  }, '/確かめた日', '/渡すスキル/0/扱い', '/見本/0/パス', '連絡先', '外れが 4 件');
});

test('.. とシンボリックリンクで一式の外へ出るパスは外れ', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(kit.tmp, '外.md'), 'x');
  fails((c) => { c.補足資料[0].パス[0] = '../外.md'; }, '/補足資料/0/パス/0', '外を指す');
  fs.symlinkSync(path.join(kit.tmp, '外.md'), path.join(kit.dir, 'リンク.md'));
  fails((c) => { c.補足資料[0].パス[0] = 'リンク.md'; }, '外を指す');
});

test('宣言のない差し込み、使わない宣言、<日本語> は外れ', { skip: AJV_SKIP }, () => {
  fails((c) => { c.プロンプト.設置 = '{{置き先}} に <この一式のフォルダ> を置いて。'; c.プロンプト.実行 = '{{工程}}を流して。'; }, '宣言のない差し込み {{置き先}}', '<この一式のフォルダ>', 'どのプロンプトも使わない値「アプリのリポジトリのパス」');
});

test('書かない語は、欄の場所を出す', { skip: AJV_SKIP }, () => {
  for (const word of ['まだ', '残って', '確かめていない', '作成中']) fails((c) => { c.注意[0] = `${word}の文`; }, '/注意/0', `「${word}」`);
});

test('頼み方は、実行のあとに使うときだけ要る', { skip: AJV_SKIP }, () => {
  fails((c) => { delete c.渡すスキル[3].頼み方; }, '/渡すスキル/3/頼み方');
  fails((c) => { c.渡すスキル[0].頼み方 = [{ 文: 'x' }]; }, '/渡すスキル/0/頼み方');
});

test('見本の種類にない種類と、重なる種類は外れ', { skip: AJV_SKIP }, () => {
  fails((c) => { c.見本[0].種類 = '画面の写し'; }, '/見本/0/種類', '画面の写し');
  fails((c) => { c.見本の種類.push({ 名前: 'シナリオ' }); }, '重なる');
});

test('フォルダの図は 2 つで、印の見た目は決まった値', { skip: AJV_SKIP }, () => {
  fails((c) => { c.フォルダの図.pop(); }, '/フォルダの図');
  fails((c) => { c.フォルダの図[0].行[0].印[0].見た目 = '赤'; }, '見た目');
});

test('用意するものの 3 行と、実在する日付が要る', { skip: AJV_SKIP }, () => {
  fails((c) => { c.用意するもの = c.用意するもの.filter((x) => x.名前 !== 'テスト用の DB'); c.確かめた日 = '2026-13-40'; }, '「テスト用の DB」の行がない', '/確かめた日');
});

test('設置のプロンプトが写さない補足資料は外れ', { skip: AJV_SKIP }, () => {
  fails((c) => { c.プロンプト.設置 = c.プロンプト.設置.replaceAll('入力/', 'ほか'); }, '/補足資料/0/パス/0', '写さない');
});

test('引数が足りないときは 2', () => {
  assert.equal(run('validate-config.mjs', []).status, 2);
});

test('Ajv がないときは、理由と次にすることを 2 行で出し、設定の外れにしない', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-noajv-'));
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    const script = fileURLToPath(new URL('../validate-config.mjs', import.meta.url));
    const r = spawnSync(process.execPath, [script, path.join(dir, 'config.json'), dir], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: dir } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^理由: .*Ajv/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
    assert.doesNotMatch(r.stderr, /外れが/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('リンクを通して実行しても、引数を確かめる', () => {
  const r = runByLink('validate-config.mjs', []);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /^理由: /m);
});
