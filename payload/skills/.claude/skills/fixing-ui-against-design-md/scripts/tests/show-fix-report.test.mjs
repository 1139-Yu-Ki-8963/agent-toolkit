#!/usr/bin/env node
// 目的: 直しを書く.mjs(報告) が、直しの案の JSON と確かめのコマンドの結果から直しの報告の行を決まった順に出し、調べ直しを頼む 4 行を直したファイルが 0 件のときも出すことと、写真を撮った画面の行、元に戻した番号を出さない行、直しで崩れるか壊れる指摘の文面を出すことと、読めない残った箇所.json と、結果のフォルダの直下に決まった名前でないものがあると終了コード 5 になることと、引数と JSON の誤りで終了コード 2 になり、標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行を出すことを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の 直しを書く.mjs(報告) と、.tools/node_modules の Ajv 一式(ajv-skip.mjs が、あるかを見る)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test, after } from 'node:test';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '../../共通/scripts/直しを書く.mjs');
const base = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'show-fix-report-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [script, '指摘', '報告', ...a], { encoding: 'utf8' });
// 止まるときの 2 行が、理由、次にすることの順に続くことを見る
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

test('直した指摘、勧める案がない指摘、変更なしのファイル、確かめのコマンド、調べ直しの 4 行、決められない指摘を出す', { skip: AJV_SKIP }, () => {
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

test('結果のフォルダの直下は、2 つのスキルが書く名前だけなら終了コード 0、ほかの名前があると、報告を出したあとに終了コード 5 と 2 行', { skip: AJV_SKIP }, () => {
  const folder = fs.mkdtempSync(path.join(base, 'results-'));
  for (const n of ['.gitignore', '指摘の一覧.json', '指摘の一覧.html', '直した行.json', '直す指摘の選択.json', '.DS_Store']) fs.writeFileSync(path.join(folder, n), 'x');
  for (const n of ['直しの写真', '調べ直し-2', '調べ直し-10']) fs.mkdirSync(path.join(folder, n));
  const tmp = make({ ...PLAN, folder });
  assert.equal(run(tmp, '--checks', '[]').status, 0);
  fs.writeFileSync(path.join(folder, '直しの案.json'), '{}');
  fs.mkdirSync(path.join(folder, '調べ直し-控え'));
  const r = run(tmp, '--checks', '[]');
  assert.equal(r.status, 5);
  twoLines(r);
  assert.ok(r.stderr.includes('(直しの案.json、調べ直し-控え)'), r.stderr);
  assert.ok(r.stdout.startsWith('1、3、9、11 を直しました'), r.stdout);
});

test('直した指摘が 0 件のときも、1 行目を「直した指摘は 0 件です。」にし、調べ直しの 4 行を出す', { skip: AJV_SKIP }, () => {
  const r = run(make({ folder: '/r', project: '/p', files: [], unresolved: [], skip: [], no_recommended: [] }), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n'), ['直した指摘は 0 件です。', '変更なし(直し済み)のファイル: なし', '確かめのコマンド: なし', '直さないと決めた箇所の一覧に入れた指摘: なし', '調べ直すときは、次の文で頼んでください。', '/r を調べ直して。', 'プロジェクトのフォルダ: /p', '直したファイル: なし']);
});

test('直す前の文がない指摘は、画面のファイルを決められない指摘と分けて出す', { skip: AJV_SKIP }, () => {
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

test('引数の誤り、JSON がない、形が違うときは、終了コード 2 と 2 行', { skip: AJV_SKIP }, () => {
  for (const args of [[], [path.join(base, 'ない'), '--checks', '[]'], [make(PLAN), '--checks', '{'], [make({ files: [] }), '--checks', '[]']]) {
    const r = run(...args);
    assert.equal(r.status, 2);
    twoLines(r);
  }
});

// 写真の確かめの状態を、一時フォルダに書く
const shot = (screen, 幅 = 1280, more = {}) => ({ 画面のパス: screen, 幅, 利用者: 'staff', 前の写真: `/ev/前の写真/${幅}.png`, 後の写真: `/ev/後-1/後の写真/${幅}.png`, 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null, ...more });
const photoList = (画面, more = {}) => ({ 確かめる: true, 理由: null, 画面のパス: [...new Set(画面.map((s) => s.画面のパス))], 反映の方法: null, 証跡のフォルダ: '/ev', 画面, 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: '/ev/後-1/作業の前後のレポート.html', 戻したあとの記録: null, ...more });
const withPhotos = (plan, list, judged) => {
  const tmp = make(plan);
  fs.writeFileSync(path.join(tmp, '写真の一覧.json'), JSON.stringify(photoList([shot('/a')], list)));
  if (judged) fs.writeFileSync(path.join(tmp, '写真の判定.json'), JSON.stringify({ 判定: judged }));
  return tmp;
};
const J = (kind, reason = '見出しが中央にある') => ({ 画面のパス: '/a', 幅: 1280, 比べた所: '見出しの寄せ', 判定: kind, 理由: reason, 指摘の番号: [1, 3] });
const PHOTO_PLAN = { folder: '/r', project: '/p', files: [{ path: '/p/a.css', file: 'a.css', guessed: false, status: '書く', edits: 'x', fixes: [{ number: 1, line: 2, change: '色を変えた' }, { number: 3, line: 4, change: '角を変えた' }] }], unresolved: [], skip: [], no_recommended: [] };

test('写真で確かめたときは、1 行目に「写真で確かめていない」を付けず、確かめた画面と写真の置き場を出す', { skip: AJV_SKIP }, () => {
  const r = run(withPhotos(PHOTO_PLAN, {}, [J('直したあとの見た目のとおり')]), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました。');
  assert.ok(lines.includes('写真で確かめた画面(直したあとの見た目のとおり): /a(幅 1280)'));
  assert.ok(lines.includes('直す前と直したあとのレポート: /ev/後-1/作業の前後のレポート.html'));
  assert.ok(lines.includes('写真の置き場: /ev'));
  assert.ok(!r.stdout.includes('写真で確かめていない'));
});

test('写真で崩れていて元に戻したときは、戻した指摘と理由と写真を出し、直したファイルから外す', { skip: AJV_SKIP }, () => {
  const r = run(withPhotos(PHOTO_PLAN, { 元に戻した番号: [1, 3], 元に戻したファイル: ['/p/a.css'] }, [J('崩れている', '見出しが左端に寄った')]), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '直した指摘は 0 件です。');
  assert.ok(lines.includes('写真で崩れていたため、元に戻した指摘: 1、3。戻したファイル: /p/a.css'));
  assert.ok(lines.includes('崩れている: /a(幅 1280。見出しの寄せ)。理由: 見出しが左端に寄った。写真: /ev/前の写真/1280.png、/ev/後-1/後の写真/1280.png'));
  assert.ok(lines.includes('直したファイル: なし'));
});

test('写真で決まらなかったときは、写真を出して人に確かめてもらう', { skip: AJV_SKIP }, () => {
  const r = run(withPhotos(PHOTO_PLAN, {}, [J('決まらない', '白紙の写真')]), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました(写真で決まらなかった画面がある)。');
  assert.ok(lines.some((l) => l.startsWith('写真で決まらなかった画面(人に確かめてもらう): /a(幅 1280。見出しの寄せ)。理由: 白紙の写真。写真: ')));
});

test('見た目のとおりの画面と決まらない画面があるときは、1 行目に決まらなかった画面があることを出す', { skip: AJV_SKIP }, () => {
  const judged = [J('直したあとの見た目のとおり'), { ...J('決まらない', '白紙の写真'), 画面のパス: '/b' }];
  const r = run(withPhotos(PHOTO_PLAN, { 画面のパス: ['/a', '/b'], 画面: [shot('/a'), shot('/b')] }, judged), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.split('\n')[0], '1、3 を直しました(写真で決まらなかった画面がある)。');
});

test('写真の確かめをしなかったときは、1 行目に「写真で確かめていない」を付け、理由を出す', { skip: AJV_SKIP }, () => {
  const r = run(withPhotos(PHOTO_PLAN, { 確かめる: false, 理由: 'e2e/ の仕組みがない', 画面: [] }), '--checks', '[]');
  const lines = r.stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました(写真で確かめていない)。');
  assert.ok(lines.includes('直しは書いたが、画面の写真で確かめていない(完了ではない)。理由: e2e/ の仕組みがない'));
});

test('写真の確かめをしたときは、写真を撮った画面を、重ねずに 1 行で、写真の確かめの行の先頭に出す', { skip: AJV_SKIP }, () => {
  const r = run(withPhotos(PHOTO_PLAN, { 画面のパス: ['/a', '/b'], 画面: [shot('/a', 1280), shot('/a', 375), shot('/b', 1280)] }, [J('直したあとの見た目のとおり')]), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  const at = lines.indexOf('写真を撮った画面: /a(幅 1280、375)、/b(幅 1280)。ほかの画面の写真は撮っていない。');
  assert.ok(at > 0, r.stdout);
  assert.equal(lines[at + 1], '写真で確かめた画面(直したあとの見た目のとおり): /a(幅 1280)');
  const none = run(withPhotos(PHOTO_PLAN, { 確かめる: false, 理由: 'e2e/ の仕組みがない', 画面: [] }), '--checks', '[]');
  assert.ok(!none.stdout.includes('写真を撮った画面'));
});

test('直す前に開けなかった画面があるときは、1 行目に「写真で確かめていない画面がある」を付け、画面と理由と、その画面だけに当たる指摘を出す', { skip: AJV_SKIP }, () => {
  const list = { 開けなかった画面: [{ 画面のパス: '/z', 理由: '直す前に開けなかった(404)' }], 写真で確かめない番号: [3] };
  const lines = run(withPhotos(PHOTO_PLAN, list, [{ ...J('直したあとの見た目のとおり'), 指摘の番号: [1] }]), '--checks', '[]').stdout.trim().split('\n');
  assert.equal(lines[0], '1、3 を直しました(写真で確かめていない画面がある)。');
  assert.ok(lines.includes('写真で確かめていない画面: /z。理由: 直す前に開けなかった(404)'));
  assert.ok(lines.includes('写真で確かめていない指摘: 3'));
});

test('直したあとに開けなかった画面は「崩れている」と前の写真で出し、元に戻したあとの記録の結果と、反映されていない疑いを出す', { skip: AJV_SKIP }, () => {
  const closed = { 画面: [shot('/a', 1280, { 後の写真: null, 画面の結果: '比べられない', 幅の結果: '比べられない', 比べられない理由: '開けない' })], 直したあとに開けなかった画面: [{ 画面のパス: '/a', 理由: '直したあとに開けなかった(500)' }], 元に戻した番号: [1, 3], 元に戻したファイル: ['/p/a.css'] };
  const lines = (list) => run(withPhotos(PHOTO_PLAN, { ...closed, ...list }), '--checks', '[]').stdout.trim().split('\n');
  const back = lines({ 戻したあとの記録: { レポート: '/ev/後-2/作業の前後のレポート.html', 理由: null, 開けない画面: [{ 画面のパス: '/a', 理由: '元に戻したあとに開けなかった(500)' }] } });
  assert.ok(back.includes('崩れている: /a。理由: 直したあとに開けなかった(500)。写真: /ev/前の写真/1280.png'));
  assert.ok(back.includes('元に戻したあとも開けない画面(人に確かめてもらう): /a。理由: 元に戻したあとに開けなかった(500)'));
  assert.ok(back.includes('元に戻したあとのレポート: /ev/後-2/作業の前後のレポート.html'));
  assert.ok(lines({ 戻したあとの記録: { レポート: null, 理由: 'ポートを開けない', 開けない画面: [] } }).includes('元に戻したあとの画面を記録できなかった。理由: ポートを開けない'));
  assert.ok(run(withPhotos(PHOTO_PLAN, { 反映されていない疑い: true }, [J('決まらない', '疑い')]), '--checks', '[]').stdout.includes('直しが画面に反映されていない疑いがある。反映の方法: 未記入\n'));
});

const LEFT = [{ number: 1, file: 'a.css', line: 2, line_end: 6, rest: [5] }, { number: 5, file: 'b.css', line: 1, line_end: 9, rest: [7, 8] }];
const TWO_FILES = { ...PHOTO_PLAN, files: [...PHOTO_PLAN.files, { path: '/p/b.css', file: 'b.css', guessed: false, status: '書く', edits: 'y', fixes: [{ number: 5, line: 1, change: '余白を変えた' }] }], no_recommended: [1, 5] };

test('「1 か所だけを直しました」と「案 1 で直した指摘」の行は、直した番号だけを出し、元に戻した番号と直していない番号を出さない', { skip: AJV_SKIP }, () => {
  const one = (n, range, file, rest) => `指摘 ${n} は 1 か所だけを直しました。範囲(直す前の ${range} 行目)の ${file} の ${rest} 行目(直す前の行の番号)に同じ文が残っています。直すかどうかを決めてください。`;
  const report = (tmp) => { fs.writeFileSync(path.join(tmp, '残った箇所.json'), JSON.stringify(LEFT)); const r = run(tmp, '--checks', '[]'); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };
  const all = report(withPhotos(TWO_FILES, {}, [J('直したあとの見た目のとおり')]));
  assert.ok(all.includes(one(1, '2〜6', 'a.css', '5')) && all.includes(one(5, '1〜9', 'b.css', '7、8')), all.join('\n'));
  assert.ok(all.includes('勧める案が指摘の一覧にないため案 1 で直した指摘: 1、5'));
  const back = report(withPhotos(TWO_FILES, { 元に戻した番号: [1, 3], 元に戻したファイル: ['/p/a.css'] }, [J('崩れている')]));
  assert.ok(back.includes(one(5, '1〜9', 'b.css', '7、8')), back.join('\n'));
  assert.ok(!back.some((l) => l.startsWith('指摘 1 は 1 か所だけ')));
  assert.ok(back.includes('勧める案が指摘の一覧にないため案 1 で直した指摘: 5'));
  const none = report(withPhotos(TWO_FILES, { 元に戻した番号: [1, 3, 5], 元に戻したファイル: ['/p/a.css', '/p/b.css'] }, [J('崩れている')]));
  // 元に戻した番号の 2 種類の行が、どちらも出ないことを見る
  assert.ok(!none.some((l) => /1 か所だけを直しました|案 1 で直した指摘/.test(l)));
  const unresolved = report(make({ ...TWO_FILES, files: PHOTO_PLAN.files, unresolved: [{ number: 5, url: '', width: [], where: 'b.css:1', guessed_file: 'なし', reason: '査読で見つかった問題を直せない' }] }));
  assert.ok(unresolved.includes('勧める案が指摘の一覧にないため案 1 で直した指摘: 1'));
});

test('直すと崩れるか壊れる指摘は、「画面のファイルを決められない」の文面に入れず、専用の文面で出す', { skip: AJV_SKIP }, () => {
  const u = (number, where, reason) => ({ number, url: '', width: [], where, guessed_file: 'なし', reason });
  const r = run(make({ ...PLAN, unresolved: [u(8, 'src/b.html:4', '査読で見つかった問題を直せない'), u(6, 'src/a.html:7', '直した後の文がつり合いを崩す'), ...PLAN.unresolved] }), '--checks', '[]');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').slice(-7), [
    '案のとおりに書くと崩れるか壊れるため、直していない指摘があります。',
    '8. src/b.html:4。理由: 査読で見つかった問題を直せない',
    '6. src/a.html:7。理由: 直した後の文がつり合いを崩す',
    '直すときは、直し方を決めて、画面のファイルを手で直してください。直さないときは、「6 は直さない(理由)」の形で、番号と理由を返事に書いてください。',
    '画面のファイルを決められず、直していない指摘があります。',
    '12. http://localhost:3000/login(幅 375)の 上から 2 つ目のカードの右下のボタン。推し量ったファイル: なし。理由: file が空',
    '直すときは、画面のファイルを決めて直してください。直さないときは、「12 は直さない(理由)」の形で、番号と理由を返事に書いてください。',
  ]);
  const only = run(make({ ...PLAN, unresolved: [u(8, 'src/b.html:4', '査読で見つかった問題を直せない')] }), '--checks', '[]');
  assert.ok(!only.stdout.includes('画面のファイルを決められず'));
});

test('残った箇所.json があるのに、JSON の配列として読めないときは、終了コード 2 と 2 行で、報告を出さない', { skip: AJV_SKIP }, () => {
  for (const body of ['{', '{}', 'null', '']) {
    const tmp = make(PLAN);
    fs.writeFileSync(path.join(tmp, '残った箇所.json'), body);
    const r = run(tmp, '--checks', '[]');
    assert.equal(r.status, 2, body);
    assert.equal(r.stdout, '');
    twoLines(r);
  }
  const tmp = make(PLAN);
  fs.mkdirSync(path.join(tmp, '残った箇所.json'));
  assert.equal(run(tmp, '--checks', '[]').status, 2, 'ファイルとして読めない');
});
