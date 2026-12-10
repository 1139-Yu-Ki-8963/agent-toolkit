#!/usr/bin/env node
// 目的: SKILL.md の step 9-1 が雛形の 1 文だけを持ち、step 8-21 が決める道ごとの最終出力の見分け方の値を、全スキル共通の決まりの「5. 最終出力の確認とユーザーへの完了の報告」の章のコマンドの形に入れた check-final-outputs.mjs が、DB の道とそれ以外の道の e2e/ で終了コード 0 になり、作らない最終出力の「なし」が確かめを空にしないことを確かめる。
// 引数: なし
// 読むもの: ../../SKILL.md の step 8-21 と step 9-1、../../references/全スキル共通の決まり.md の 5 章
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
const section = (from, to) => md.slice(md.indexOf(from), md.indexOf(to));
const decide = section('### step 8-21 ', '### step 8-22 ');
const check = section('### step 9-1 ', '### step 9-2 ');
const common = fs.readFileSync(path.join(skillDir, 'references', '全スキル共通の決まり.md'), 'utf8');

// 全スキル共通の決まりの 5 章のコマンドから、二重引用符で囲んだ引数を取り出し、最後の「<山かっこの名前>=<値>」の形の引数を除いた 3 つを返す。
function commandHead() {
  const ch = common.slice(common.indexOf('## 5. '));
  const body = ch.match(/`(node "<SKILL\.md があるフォルダ>\/scripts\/check-final-outputs\.mjs"[^`]+)`/)[1];
  const args = [...body.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  assert.equal(args.at(-1), '<山かっこの名前>=<値>', '5 章のコマンドの最後の引数が「<山かっこの名前>=<値>」である');
  return args.slice(0, -1);
}

// step 8-21 の「- 点検の道が「<道>」のとき: `<名前>=<値>`、…」の行から、道ごとの「名前=値」の組を取り出す。
function pairsOf(route) {
  const line = decide.split('\n').find((l) => l.startsWith(`- 点検の道が「${route}」のとき: `));
  assert.ok(line, `step 8-21 に道「${route}」の行がある`);
  // バッククォートで囲んだ「名前=値」の組を、最初の = で名前と値に分けるため。
  return [...line.matchAll(/`([^`=]+)=([^`]*)`/g)].map((m) => [m[1], m[2]]);
}

// 山かっこの名前を、一時のフォルダの値で埋めて実行し、終了コードと標準エラーを返す。
function run(route, values) {
  const fill = (s) => s.replace(/<([^<>]+)>/g, (m, name) => {
    if (name === 'SKILL.md があるフォルダ') return skillDir;
    if (name === '作業フォルダ') return values.work;
    assert.ok(name in values, `山かっこ <${name}> の値を、このテストが持つ`);
    return values[name];
  });
  const args = commandHead().map(fill).concat(pairsOf(route).map(([n, v]) => `${n}=${fill(v)}`));
  assert.ok(args[0].endsWith('/scripts/check-final-outputs.mjs'), 'コマンドが check-final-outputs.mjs を呼ぶ');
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

test('step 9-1 の手順は、雛形の 1 文だけを持つ', () => {
  const steps = check.slice(check.indexOf('#### 手順'), check.indexOf('#### ── step 9-1 の情報 ──')).split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.deepEqual(steps, ['リファレンス `references/全スキル共通の決まり.md` の「5. 最終出力の確認とユーザーへの完了の報告」の章を行う。']);
  assert.ok(check.includes('最終出力の見分け方の値を step 8-21 から'), 'step 9-1 が最終出力の見分け方の値を step 8-21 から受け取る');
});

test('step 8-21 の値を入れたコマンドが、道ごとの e2e/ で終了コード 0 になる', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'step-9-1-'));
  try {
    const toolDir = path.join(root, 'skill');
    const base = { 'SKILL.md があるフォルダの実体': toolDir, レポートの置き場: 'e2e/reports', 部品の名前: '会員の一覧' };

    // DB の道: 点検用のデータと切り替えの組み込みは作らず、レポートとアダプタと記録と準備情報を持つ。
    const dbFiles = ['e2e/reports/会員の一覧.崩れのレポート.html', 'e2e/screens/会員の一覧/adapter.ts', 'e2e/screens/会員の一覧/adapter-notes.json', 'e2e/screens/会員の一覧/adjust.json', 'e2e/info/準備情報.json'];
    const dbWork = makeWork(root, { toolDir, files: dbFiles });
    const dbRun = run('DB', { ...base, work: dbWork, 準備の一式のフォルダ: 'e2e' });
    assert.equal(dbRun.status, 0, `DB の道: ${dbRun.stderr}`);

    // ブラウザ側の道: 点検用のデータと切り替えの組み込みとレポートを持ち、アダプタと記録は作らない。
    const bwWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js', 'e2e/reports/会員の一覧.崩れのレポート.html'] });
    const bw = { ...base, work: bwWork, 書く先のパス: 'src', ふだんのデータのファイルの名前: 'members', 拡張子: 'js' };
    const bwRun = run('ブラウザ側', bw);
    assert.equal(bwRun.status, 0, `ブラウザ側の道: ${bwRun.stderr}`);

    // API の道: レポートだけを持つ。
    const apiWork = makeWork(root, { toolDir, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    const apiRun = run('API', { ...base, work: apiWork });
    assert.equal(apiRun.status, 0, `API の道: ${apiRun.stderr}`);

    // 作る範囲が「点検用のデータと切り替えだけ」のときは、確定した入力のレポートの置き場が「なし」で、レポートがなくても 0 になる。
    const shortWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js'] });
    const shortRun = run('ブラウザ側', { ...bw, work: shortWork, レポートの置き場: 'なし' });
    assert.equal(shortRun.status, 0, `作る範囲が点検用のデータと切り替えだけ: ${shortRun.stderr}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('「なし」を入れても、作る行の確かめは空にならない', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'step-9-1-'));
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

test('step 8-21 の 3 つの道の行が、最終出力の表の山かっこの名前のすべてに値を決める', () => {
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
    const given = new Set(pairsOf(route).map(([n]) => n));
    for (const n of names) assert.ok(given.has(n), `道「${route}」の行が「${n}」の値を決める`);
  }
});
