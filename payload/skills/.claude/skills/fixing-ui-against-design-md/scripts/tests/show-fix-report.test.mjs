#!/usr/bin/env node
// 目的: show-fix-report.mjs が、直しの案の JSON と確かめのコマンドの結果から直しの報告の行を決まった順に出し、調べ直しを頼む 4 行を直したファイルが 0 件のときも出すことと、引数と JSON の誤りで終了コード 2 になり、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の show-fix-report.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'show-fix-report.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-fix-report-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const twoLines = (r) => assert.match(r.stderr, /^理由: .+\nユーザーが次にすること: .+/m);
const make = (plan) => { const tmp = fs.mkdtempSync(path.join(base, 'case-')); fs.writeFileSync(path.join(tmp, '直しの案.json'), JSON.stringify(plan)); return tmp; };
const PLAN = {
  folder: '/r/my-app/2026-12-04-1030',
  project: '/p/my-app',
  files: [
    { path: '/p/my-app/src/pages/login.tsx', file: 'src/pages/login.tsx', guessed: false, status: '書く', edits: 'x', fixes: [{ number: 1, line: 42, change: '本文の文字の色を colors.text の #1A1A1C にした' }, { number: 3, line: 58, change: 'ボタンの角の丸みを rounded.md の 8px にした' }] },
    { path: '/p/my-app/src/components/Card.tsx', file: 'src/components/Card.tsx', guessed: true, status: '書く', edits: 'y', fixes: [{ number: 9, line: 12, change: '案 2 のとおり、カードの余白を spacing の 16px にした' }] },
    { path: '/p/my-app/src/a.css', file: 'src/a.css', guessed: false, status: '変更なし', edits: 'z', fixes: [{ number: 11, line: 3, change: '直し済み' }] },
  ],
  unresolved: [{ number: 12, url: 'http://localhost:3000/login', width: [375], where: '上から 2 つ目のカードの右下のボタン', guessed_file: 'なし', reason: 'file が空' }],
  skip: [4],
  no_recommended: [9],
};

test('直した指摘、勧める案がない指摘、変更なしのファイル、確かめのコマンド、調べ直しの 4 行、決められない指摘を出す', () => {
  const r = run(make(PLAN), '--checks', JSON.stringify([{ command: 'npm --prefix "/p/my-app" run build', code: 0 }]));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), [
    '1、3、9、11 を直しました(写真で確かめていない)。',
    '1. src/pages/login.tsx:42 本文の文字の色を colors.text の #1A1A1C にした',
    '3. src/pages/login.tsx:58 ボタンの角の丸みを rounded.md の 8px にした',
    '9. src/components/Card.tsx:12 案 2 のとおり、カードの余白を spacing の 16px にした(推し量ったファイル)',
    '11. src/a.css:3 直し済み',
    '直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: 写真の確かめの準備をしていない',
    '勧める案が指摘の一覧にないため案 1 で直した指摘: 9',
    '変更なし(直し済み)のファイル: /p/my-app/src/a.css',
    '確かめのコマンド: `npm --prefix "/p/my-app" run build`(終了コード 0)',
    '直さないと決めた箇所の一覧に入れた指摘: 4',
    '調べ直すときは、次の文で頼んでください。',
    '/r/my-app/2026-12-04-1030 を調べ直して。',
    'プロジェクトのフォルダ: /p/my-app',
    '直したファイル: /p/my-app/src/pages/login.tsx、/p/my-app/src/components/Card.tsx',
    '画面のファイルを決められず、直していない指摘があります。',
    '12. http://localhost:3000/login(幅 375)の 上から 2 つ目のカードの右下のボタン。推し量ったファイル: なし。理由: file が空',
    '直すときは、画面のファイルを決めて直してください。直さないときは、「12 は直さない(理由)」の形で、番号と理由を返事に書いてください。',
  ]);
});

test('直した指摘が 0 件のときも、1 行目を「直した指摘は 0 件です。」にし、調べ直しの 4 行を出す', () => {
  const r = run(make({ folder: '/r', project: '/p', files: [], unresolved: [], skip: [], no_recommended: [] }), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['直した指摘は 0 件です。', '変更なし(直し済み)のファイル: なし', '確かめのコマンド: なし', '直さないと決めた箇所の一覧に入れた指摘: なし', '調べ直すときは、次の文で頼んでください。', '/r を調べ直して。', 'プロジェクトのフォルダ: /p', '直したファイル: なし']);
});

test('直す前の文がない指摘は、画面のファイルを決められない指摘と分けて出す', () => {
  const unresolved = [{ number: 5, url: '', width: [], where: 'src/a.html:7', guessed_file: 'なし', reason: '直す前の文も直した後の文もファイルにない' }, ...PLAN.unresolved];
  const r = run(make({ ...PLAN, unresolved }), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').slice(-6), [
    '直す前の文がファイルに見つからず、直していない指摘があります。',
    '5. src/a.html:7。理由: 直す前の文も直した後の文もファイルにない',
    '直すときは、上の文で調べ直してから、調べ直しの結果の番号で返事をしてください。直さないときは、「5 は直さない(理由)」の形で、番号と理由を返事に書いてください。',
    '画面のファイルを決められず、直していない指摘があります。',
    '12. http://localhost:3000/login(幅 375)の 上から 2 つ目のカードの右下のボタン。推し量ったファイル: なし。理由: file が空',
    '直すときは、画面のファイルを決めて直してください。直さないときは、「12 は直さない(理由)」の形で、番号と理由を返事に書いてください。',
  ]);
});

test('引数の誤り、JSON がない、形が違うときは、終了コード 2 と 2 行', () => {
  for (const args of [[], [path.join(base, 'ない'), '--checks', '[]'], [make(PLAN), '--checks', '{'], [make({ files: [] }), '--checks', '[]']]) {
    const r = run(...args);
    assert.equal(r.status, 2);
    twoLines(r);
  }
});

// 写真の確かめの状態を、一時フォルダに書く
const withPhotos = (plan, list, judged) => {
  const tmp = make(plan);
  fs.writeFileSync(path.join(tmp, '写真の一覧.json'), JSON.stringify({ 確かめる: true, 理由: null, e2e: '/p/e2e', 画面のパス: ['/a'], 画面: [{ 画面のパス: '/a', 利用者: 'staff', 権限のグループ: '店員', 前の写真: '写真/前-001.png', 後の写真: '写真/後-001.png' }], 開けなかった画面: [], 元に戻した番号: [], 元に戻したファイル: [], 写真の保存先: '/r/直しの写真/20261218-102030', ...list }));
  if (judged) fs.writeFileSync(path.join(tmp, '写真の判定.json'), JSON.stringify({ 判定: judged }));
  return tmp;
};
const J = (kind, reason = '見出しが中央にある') => ({ 画面のパス: '/a', 比べた所: '見出しの寄せ', 判定: kind, 理由: reason, 指摘の番号: [1, 3] });
const PHOTO_PLAN = { folder: '/r', project: '/p', files: [{ path: '/p/a.css', file: 'a.css', guessed: false, status: '書く', edits: 'x', fixes: [{ number: 1, line: 2, change: '色を変えた' }, { number: 3, line: 4, change: '角を変えた' }] }], unresolved: [], skip: [], no_recommended: [] };

test('写真で確かめたときは、1 行目に「写真で確かめていない」を付けず、確かめた画面と写真の置き場を出す', () => {
  const r = run(withPhotos(PHOTO_PLAN, {}, [J('直したあとの見た目のとおり')]), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました。');
  assert.ok(lines.includes('写真で確かめた画面(直したあとの見た目のとおり): /a'));
  assert.ok(lines.includes('写真の置き場: /r/直しの写真/20261218-102030'));
  assert.ok(!r.stdout.includes('写真で確かめていない'));
});

test('写真で崩れていて元に戻したときは、戻した指摘と理由と写真を出し、直したファイルから外す', () => {
  const r = run(withPhotos(PHOTO_PLAN, { 元に戻した番号: [1, 3], 元に戻したファイル: ['/p/a.css'] }, [J('崩れている', '見出しが左端に寄った')]), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '直した指摘は 0 件です。');
  assert.ok(lines.includes('写真で崩れていたため、元に戻した指摘: 1、3。戻したファイル: /p/a.css'));
  assert.ok(lines.includes('崩れている: /a(見出しの寄せ)。理由: 見出しが左端に寄った。写真: /r/直しの写真/20261218-102030/前-001.png と /r/直しの写真/20261218-102030/後-001.png'));
  assert.ok(lines.includes('直したファイル: なし'));
});

test('写真で決まらなかったときは、写真を出して人に確かめてもらう', () => {
  const r = run(withPhotos(PHOTO_PLAN, {}, [J('決まらない', '白紙の写真')]), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました。');
  assert.ok(lines.some((l) => l.startsWith('写真で決まらなかった画面(人に確かめてもらう): /a(見出しの寄せ)。理由: 白紙の写真。写真: ')));
});

test('写真の確かめをしなかったときは、1 行目に「写真で確かめていない」を付け、理由を出す', () => {
  const r = run(withPhotos(PHOTO_PLAN, { 確かめる: false, 理由: 'e2e/ の仕組みがない', 画面: [] }), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました(写真で確かめていない)。');
  assert.ok(lines.includes('直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: e2e/ の仕組みがない'));
});
