#!/usr/bin/env node
// 目的: SKILL.md の step 8-1 に書いた、道ごとの check-final-outputs.mjs のコマンドが、DB の道とそれ以外の道の e2e/ で終了コード 0 になり、作らない最終出力の「なし」が確かめを空にしないことを確かめる。
// 引数: なし
// 読むもの: ../../SKILL.md の step 8-1
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skillDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const md = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
const section = md.slice(md.indexOf('### step 8-1 '), md.indexOf('### step 8-2 '));

// step 8-1 の「- 点検の道が「<道>」のとき: `<コマンド>`」の行から、道ごとのコマンドを取り出し、二重引用符で囲んだ引数に分ける。
function commandOf(route) {
  const line = section.split('\n').find((l) => l.startsWith(`- 点検の道が「${route}」のとき: `));
  assert.ok(line, `step 8-1 に道「${route}」のコマンドの行がある`);
  const body = line.match(/`(node [^`]+)`/)[1];
  const args = [...body.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  assert.ok(args[0].endsWith('/scripts/check-final-outputs.mjs'), 'コマンドが check-final-outputs.mjs を呼ぶ');
  return args;
}

// 山かっこの名前を、一時のフォルダの値で埋めて実行し、終了コードと標準エラーを返す。
function run(route, values, { scopeShort = false } = {}) {
  const args = commandOf(route).map((a) => {
    let s = a.replace('<SKILL.md があるフォルダ>', skillDir).replace('<作業フォルダ>', values.work);
    if (scopeShort) s = s.replace(/^レポートの置き場=<レポートの置き場>$/, 'レポートの置き場=なし');
    return s.replace(/<([^<>]+)>/g, (m, name) => {
      assert.ok(name in values, `山かっこ <${name}> の値を、このテストが持つ`);
      return values[name];
    });
  });
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { status: r.status, stderr: r.stderr };
}

// 道ごとに、その道が作る最終出力だけを持つ作業フォルダを作る。
function makeWork(root, { toolDir, files }) {
  const work = fs.mkdtempSync(path.join(root, 'work-'));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true });
    fs.writeFileSync(path.join(work, f), 'x\n');
  }
  if (toolDir) {
    fs.mkdirSync(path.join(toolDir, '.tools', 'node_modules'), { recursive: true });
    for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(toolDir, '.tools', f), 'x\n');
  }
  return work;
}

test('step 8-1 のコマンドが、道ごとの e2e/ で終了コード 0 になる', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'step-8-1-'));
  try {
    const toolDir = path.join(root, 'skill');
    const base = { 'SKILL.md があるフォルダの実体': toolDir, レポートの置き場: 'e2e/reports', 部品の名前: '会員の一覧' };

    // DB の道: 点検用のデータと切り替えの組み込みは作らず、レポートとアダプタと記録と準備情報を持つ。
    const dbFiles = ['e2e/reports/会員の一覧.崩れのレポート.html', 'e2e/screens/会員の一覧/adapter.ts', 'e2e/screens/会員の一覧/adapter-notes.json', 'e2e/screens/会員の一覧/adjust.json', 'e2e/info/準備情報.json'];
    const dbWork = makeWork(root, { toolDir, files: dbFiles });
    const db = { ...base, work: dbWork, 準備の一式のフォルダ: 'e2e' };
    const dbRun = run('DB', db);
    assert.equal(dbRun.status, 0, `DB の道: ${dbRun.stderr}`);

    // ブラウザ側の道: 点検用のデータと切り替えの組み込みとレポートを持ち、アダプタと記録は作らない。
    const bwWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js', 'e2e/reports/会員の一覧.崩れのレポート.html'] });
    const bw = { ...base, work: bwWork, 書く先のパス: 'src', ふだんのデータのファイルの名前: 'members', 拡張子: 'js', 準備の一式のフォルダ: 'e2e' };
    const bwRun = run('ブラウザ側', bw);
    assert.equal(bwRun.status, 0, `ブラウザ側の道: ${bwRun.stderr}`);

    // API の道: レポートだけを持つ。
    const apiWork = makeWork(root, { toolDir, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    const apiRun = run('API', { ...base, work: apiWork });
    assert.equal(apiRun.status, 0, `API の道: ${apiRun.stderr}`);

    // 作る範囲が「点検用のデータと切り替えだけ」のときは、レポートがなくても 0 になる。
    const shortWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js'] });
    const shortRun = run('ブラウザ側', { ...bw, work: shortWork }, { scopeShort: true });
    assert.equal(shortRun.status, 0, `作る範囲が点検用のデータと切り替えだけ: ${shortRun.stderr}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('「なし」を渡しても、作る行の確かめは空にならない', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'step-8-1-'));
  try {
    const toolDir = path.join(root, 'skill');
    const base = { 'SKILL.md があるフォルダの実体': toolDir, レポートの置き場: 'e2e/reports', 部品の名前: '会員の一覧', 準備の一式のフォルダ: 'e2e' };
    // ツールのフォルダがない(0 件でもよいか「いいえ」の行)と、DB の道でも 1 で外れる。
    const noTool = makeWork(root, { toolDir: null, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    assert.equal(run('DB', { ...base, work: noTool }).status, 1, 'ツールのフォルダがないとき');
    // ツールのフォルダの直下に、表にないファイルがあるときも 1 で外れる。
    const extra = makeWork(root, { toolDir, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    fs.writeFileSync(path.join(toolDir, '.tools', '余分.txt'), 'x\n');
    assert.equal(run('DB', { ...base, work: extra }).status, 1, 'ツールのフォルダの直下に表にないファイルがあるとき');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('step 8-1 の 3 つのコマンドが、最終出力の表の山かっこの名前のすべてに値を渡す', () => {
  const table = md.slice(md.indexOf('### 最終出力'), md.indexOf('### 流れ'));
  const names = new Set();
  for (const l of table.split('\n')) {
    const cells = l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
    if (cells.length === 4 && (cells[1] === 'ファイル' || cells[1] === 'フォルダ')) {
      const tick = cells[2].match(/`([^`]+)`/);
      for (const m of tick[1].matchAll(/<([^<>]+)>/g)) names.add(m[1]);
    }
  }
  assert.ok(names.size >= 6, '最終出力の表の山かっこの名前を取れる');
  for (const route of ['ブラウザ側', 'API', 'DB']) {
    const given = new Set(commandOf(route).slice(3).map((a) => a.slice(0, a.indexOf('='))));
    for (const n of names) assert.ok(given.has(n), `道「${route}」のコマンドが「${n}」の値を渡す`);
  }
});
