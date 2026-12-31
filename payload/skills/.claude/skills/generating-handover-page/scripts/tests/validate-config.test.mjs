#!/usr/bin/env node
// 目的: 一式の設定.sql が、合う設定を通し、外れ(ないパス、PC のパス、印の値、一式の外、差し込み、載っていないファイル、欄の不足)を全件出すかを確かめる
// 引数: なし
// 読むもの: ../決まり/一式の設定.sql、../決まり/PCのパス.sql
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test, { after } from 'node:test';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { makeKit, RENDER, runByLink, validate } from './kit.mjs';

// ホームを表す記号で始まるパスを直接書かないように、つないで作る
const HOME_FILE = ['~', '.pgpass'].join('/');
const RULES = fileURLToPath(new URL('../決まり/一式の設定.sql', import.meta.url));
// 字だけを持つ設定を確かめ、PC のパスの外れが出るかを見る
function hasPcPath(text) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'handover-path-')), 'c.json');
  fs.writeFileSync(file, JSON.stringify({ x: text }));
  try { return judgeSync({ rules: RULES, inputs: { 設定: { 値: file }, 一式: { 値: path.dirname(file) }, スキルのフォルダ: { 値: path.join(path.dirname(RULES), '../..') } } }).問題[0].理由.includes('/x: PC のパスがある'); } finally { fs.rmSync(path.dirname(file), { recursive: true }); }
}

// Ajv がないときは、架空の一式を作れないので、一式を使うテストを飛ばす
const kit = AJV_SKIP ? null : makeKit();
after(() => kit?.remove());
const check = (change) => validate([kit.config(change), kit.dir]);
const fails = (change, ...words) => {
  const r = check(change);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  for (const w of words) assert.ok(r.stderr.includes(w), `「${w}」が出る: ${r.stderr}`);
  // 外れの理由の次の行に、直し方が続くことを見る
  assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: /m);
  return r.stderr;
};

test('PC のパスの形を拾い、https の URL の中の文字は拾わない', { skip: AJV_SKIP }, () => {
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
  fails((c) => { c.見本.項目[0].パス = '見本/ない見本.md'; }, '/見本/項目/0/パス', '見本/ない見本.md');
});

test('合格の条件 3: PC の絶対パスがあると外れを出す', { skip: AJV_SKIP }, () => {
  fails((c) => { c.注意事項[1].箇条書き.push(`置き場は ${['', 'Users', 'x', 'kit'].join('/')}`); }, '/注意事項/1/箇条書き/2', 'PC のパス');
});

test('ホームを表す記号で始まるパスは通り、利用者の名前を含むホームのフォルダは外れのまま', { skip: AJV_SKIP }, () => {
  const ok = check((c) => { c.注意事項[1].箇条書き.push(`${HOME_FILE} を使う`); });
  assert.equal(ok.status, 0, ok.stderr);
  for (const root of ['Users', 'home']) fails((c) => { c.注意事項[1].箇条書き.push(['', root, 'x', '.pgpass'].join('/')); }, '/注意事項/1/箇条書き/2', 'PC のパス');
});

test('添える見本と渡すもののパスは、1 つずつ確かめる', { skip: AJV_SKIP }, () => {
  fails((c) => { c.注意事項[2].お願い[0].見本のパス[1] = '見本/ない.html'; }, '/注意事項/2/お願い/0/見本のパス/1');
  fails((c) => { c.注意事項[2].お願い[0].見本のパス = []; }, '/注意事項/2/お願い/0/見本のパス');
  fails((c) => { c.渡すもの.項目[0].パス = ['ない/']; }, '/渡すもの/項目/0/パス/0', 'ない/');
});

test('印の見た目が決まった 2 つの値でないと外れを出す', { skip: AJV_SKIP }, () => {
  fails((c) => { c.渡すもの.項目[0].印.見た目 = '自動'; }, '/渡すもの/項目/0/印/見た目', '自動');
});

test('外れは全件を出す', { skip: AJV_SKIP }, () => {
  fails((c) => {
    delete c.一式の説明;
    c.渡すもの.項目[0].印.見た目 = '自動';
    c.見本.項目[0].パス = '見本/テスト仕様書-返品-結合.md';
    c.連絡先 = 'x';
  }, '/一式の説明', '/渡すもの/項目/0/印/見た目', '/見本/項目/0/パス', '連絡先');
});

test('.. とシンボリックリンクで一式の外へ出るパスは外れ', { skip: AJV_SKIP }, () => {
  fs.writeFileSync(path.join(kit.tmp, '外.md'), 'x');
  fails((c) => { c.補足資料.項目[0].パス[0] = '../外.md'; }, '/補足資料/項目/0/パス/0', '外を指す');
  fs.symlinkSync(path.join(kit.tmp, '外.md'), path.join(kit.dir, 'リンク.md'));
  fails((c) => { c.補足資料.項目[0].パス[0] = 'リンク.md'; }, '外を指す');
  fs.rmSync(path.join(kit.dir, 'リンク.md'));
});

test('宣言のない差し込み、使わない宣言、<日本語>、閉じていない差し込みは外れ', { skip: AJV_SKIP }, () => {
  fails((c) => {
    c.使い始め方.手順[2].プロンプト = '{{置き先}} に <この一式のフォルダ> を置いて。{{工程';
    c.使い始め方.手順[4].プロンプト = '{{工程}}を流して。';
  }, '宣言のない差し込み {{置き先}}', '<この一式のフォルダ>', '閉じていない差し込み', 'どのプロンプトも使わない値「アプリのリポジトリのパス」');
});

test('見本の種類にない種類、重なる名前、列の欠けは外れ', { skip: AJV_SKIP }, () => {
  fails((c) => { c.見本.項目[0].種類 = '画面の写し'; }, '/見本/項目/0/種類', '画面の写し');
  fails((c) => { c.見本.種類.push({ 名前: 'シナリオ' }); }, '/見本/種類/4', '重なる');
  fails((c) => { c.見本.列.push('結合テスト'); }, '/見本/列/2', '重なる');
  fails((c) => { c.入力する値.push({ 名前: '工程' }); }, '/入力する値/2/名前', '重なる');
  fails((c) => { delete c.見本.項目[0].列; }, '/見本/項目/0/列');
  fails((c) => { c.見本.項目[0].列 = 'ほか'; }, '/見本/項目/0/列', '列の並びにない列');
  fails((c) => { delete c.見本.列; }, '/見本/項目/0/列');
});

test('注意事項の章の中身は、ちょうど 1 つ', { skip: AJV_SKIP }, () => {
  fails((c) => { delete c.注意事項[1].箇条書き; }, '/注意事項/1', '0 つ');
  fails((c) => { c.注意事項[0].箇条書き = ['x']; }, '/注意事項/0', '2 つ');
});

test('入力する値があるときは値を入れる手順が 1 つ、ないときは 0', { skip: AJV_SKIP }, () => {
  fails((c) => { delete c.使い始め方.手順[1].値を入れる; }, '/使い始め方/手順', '0 つ');
  fails((c) => { c.使い始め方.手順[0].値を入れる = true; }, '/使い始め方/手順', '2 つ');
  fails((c) => { delete c.入力する値; }, '値を入れる手順をなくす');
});

test('ツールの出典は 1 つ以上の https の URL', { skip: AJV_SKIP }, () => {
  fails((c) => { c.注意事項[0].ツール[0]['出典の URL'] = []; }, '/注意事項/0/ツール/0/出典の URL');
  fails((c) => { c.注意事項[0].ツール[0]['出典の URL'] = ['http://example.com/']; }, '/注意事項/0/ツール/0/出典の URL/0');
});

test('一式にあるのに載っていないファイルは外れで、載せないものに書くと通る', { skip: AJV_SKIP }, () => {
  const file = path.join(kit.dir, '手元のメモ.txt');
  fs.writeFileSync(file, 'x');
  try {
    fails(undefined, '/手元のメモ.txt', '載っていない');
    const ok = check((c) => { c.載せないもの = ['手元のメモ.txt']; });
    assert.equal(ok.status, 0, ok.stderr);
  } finally {
    fs.rmSync(file);
  }
});

test('載っているパスの上のフォルダは中を 1 つずつ見て、置いた説明の HTML と中の設定は除く', { skip: AJV_SKIP }, () => {
  const extra = path.join(kit.dir, '入力', '資料', '余り');
  fs.mkdirSync(extra);
  try {
    fails(undefined, '/入力/資料/余り/');
  } finally {
    fs.rmdirSync(extra);
  }
  const page = path.join(kit.dir, 'これだけお読みください.html');
  const inside = path.join(kit.dir, '一式の設定.json');
  fs.writeFileSync(page, 'x');
  fs.copyFileSync(kit.config(), inside);
  try {
    const r = validate([inside, kit.dir]);
    assert.equal(r.status, 0, r.stderr);
    // 下のフォルダに置いた設定と、リンクを通るパスも通る
    const sub = path.join(kit.dir, '設定の置き場');
    fs.mkdirSync(sub);
    fs.symlinkSync(path.join(kit.dir, '見本'), path.join(kit.dir, '近道'), 'junction');
    try {
      const nested = path.join(sub, '設定データ.json');
      const config = JSON.parse(fs.readFileSync(inside, 'utf8'));
      config.見本.項目[0].パス = `近道/${config.見本.項目[0].パス.slice('見本/'.length)}`;
      fs.writeFileSync(nested, JSON.stringify(config));
      fs.rmSync(inside);
      const deep = validate([nested, kit.dir]);
      assert.equal(deep.status, 0, deep.stderr);
      fs.copyFileSync(nested, inside);
    } finally {
      fs.rmSync(sub, { recursive: true });
      fs.rmSync(path.join(kit.dir, '近道'));
    }
  } finally {
    fs.rmSync(page);
    fs.rmSync(inside);
  }
});

test('secrets の中のファイルだけを載せると外れで、中は一覧しない', { skip: AJV_SKIP }, () => {
  const file = path.join(kit.dir, 'e2e', 'secrets', 'users.env');
  fs.writeFileSync(file, 'x');
  try {
    const ok = check();
    assert.equal(ok.status, 0, ok.stderr);
    const message = fails((c) => { c.補足資料.項目[3].パス = ['e2e/secrets/users.env']; }, '/e2e/secrets/', 'フォルダ e2e/secrets/ ごと');
    assert.ok(!message.includes('架空.txt'), message);
  } finally {
    fs.rmSync(file);
  }
});

test('引数が足りないときは 2', () => {
  assert.equal(validate([]).status, 2);
});

test('Ajv がないときは、理由と次にすることを 2 行で出し、設定の外れにしない', () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-noajv-'));
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{}');
    const script = fileURLToPath(new URL(`../${RENDER}`, import.meta.url));
    const r = spawnSync(process.execPath, [script, '決まり/一式の設定.sql', `設定:=${path.join(dir, 'config.json')}`, `一式:=${dir}`], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: dir } });
    assert.equal(r.status, 1);
    // 2 つの文が、別の行の頭から始まることを見る
    assert.match(r.stderr, /^理由: .*Ajv/m);
    assert.match(r.stderr, /^ユーザーが次にすること: /m);
    assert.doesNotMatch(r.stderr, /外れが/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('リンクを通して実行しても、引数を確かめる', () => {
  const r = runByLink(RENDER, ['決まり/一式の設定.sql']);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  // 前に別の文が出ても見つかるように、行の頭で探す
  assert.match(r.stderr, /^理由: /m);
});

test('一式のフォルダか設定を読めないときは、作り直しでなく、パスの直し方を案内する', { skip: AJV_SKIP }, () => {
  const file = kit.config();
  const missing = path.join(kit.tmp, 'ない');
  for (const [args, word] of [[[file, missing], 'がない'], [[file, file], 'がフォルダでない'], [[missing, kit.dir], 'を JSON として読めない']]) {
    const r = validate(args);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(word) && r.stderr.includes('「直し方:」のとおり') && !r.stderr.includes('作った AI'), r.stderr);
  }
});

test('出典の URL が https:// で始まらないものと、一式のフォルダそのものを指すパスは不合格', { skip: AJV_SKIP }, () => {
  fails((c) => { c.注意事項[0].ツール[0]['出典の URL'] = ['https:foo']; }, '出典の URL');
  fails((c) => { c.見本.項目[0].パス = '.'; }, '/見本/項目/0/パス', '一式のフォルダそのものを指す');
});
