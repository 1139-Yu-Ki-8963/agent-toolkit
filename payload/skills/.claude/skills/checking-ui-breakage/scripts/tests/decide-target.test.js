#!/usr/bin/env node
// 目的: 決まり/順に動かす.json の行 decide-target のテスト。read-target.js --collect で問いを作った架空の見本に答えを書き、合格の 0 と target.json の中身、直せる外れの 1、調べて合わせるへの回しの 4、決まらないの 3、中止と引数の誤りの 2 と、標準エラーの「理由: 」「ユーザーが次にすること: 」の行を確かめる。
// 引数: なし(node で直接実行する)
// 読むもの: scripts/ の shared/順に動かす.mjs と 決まり/順に動かす.json と read-target.js と、scripts/tests/.fixtures/read-target-samples/ の架空の見本
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格、1 は不合格あり
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '../../共通/scripts/shared', '順に動かす.mjs');
const READ_TARGET = path.join(__dirname, '..', 'read-target.js');
const SAMPLES = path.join(__dirname, '.fixtures', 'read-target-samples');
const roots = [];
let failed = 0;
function t(name, fn) { try { fn(); process.stdout.write('合格: ' + name + '\n'); } catch (e) { failed++; process.stdout.write('不合格: ' + name + '(' + e.message + ')\n'); } }

// 見本を一時フォルダに写し、作業場の頭に .git を置いて、作業場より上のフォルダを探さないようにする。
function sandbox(sample) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir() || '/tmp', 'decide-target-test-'));
  roots.push(root);
  fs.cpSync(path.join(SAMPLES, sample), path.join(root, sample), { recursive: true });
  fs.mkdirSync(path.join(root, '.git'));
  const tmp = path.join(root, '.tmp-work');
  fs.mkdirSync(tmp);
  return { root, tmp };
}
function collect(sb, target, extra) {
  const req = Object.assign({ target, writeTo: 'ない', devUrl: 'ない', scope: 'ない', normalWidth: 'ない', wideWidth: 'ない', range: 'すべての流れ' }, extra || {});
  fs.writeFileSync(path.join(sb.tmp, 'confirmed-request.json'), JSON.stringify(req));
  const r = spawnSync(process.execPath, [READ_TARGET, '--collect', path.join(sb.tmp, 'confirmed-request.json'), '--tmp', sb.tmp, '--root', sb.root], { encoding: 'utf8', cwd: sb.root });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
}
function lineWith(sb, file, sub) {
  const lines = fs.readFileSync(path.join(sb.root, file), 'utf8').split('\n');
  const i = lines.findIndex((l) => l.includes(sub));
  return { file, line: i + 1, quote: lines[i].trim() };
}
// 答えを書く。fn(q) は 'はい'、'いいえ'、'決まらない' か [答え, 根拠]。q1 のはいで根拠がないときは、問いの行の文字を根拠にする。
function answer(sb, fn) {
  const qs = JSON.parse(fs.readFileSync(path.join(sb.tmp, 'target-questions.json'), 'utf8')).questions;
  const answers = qs.map((q) => {
    const r = fn(q);
    const [a, ev] = Array.isArray(r) ? r : [r, undefined];
    const o = { id: q.id, answer: a };
    if (ev) o.evidence = ev;
    else if (a === 'はい' && q.kind === 'q1') o.evidence = lineWith(sb, q.file, fs.readFileSync(path.join(sb.root, q.file), 'utf8').split('\n')[q.line - 1].trim());
    return o;
  });
  fs.writeFileSync(path.join(sb.tmp, 'target-answers.json'), JSON.stringify({ answers }));
}
const run = (sb, args) => spawnSync(process.execPath, [SCRIPT, 'decide-target'].concat(args || ['--tmp', sb.tmp, '--root', sb.root]), { encoding: 'utf8', cwd: sb ? sb.root : undefined });
const kitAnswers = (sb) => answer(sb, (q) => {
  if (q.kind === 'q2') return ['はい', lineWith(sb, 'kit-app/public/members.html', '<%= row.name %>')];
  if (q.kind === 'q3') return ['はい', lineWith(sb, 'kit-app/public/members.html', 'rows.forEach')];
  return 'いいえ';
});

try {
  t('答えが確かめに合うときは、終了コード 0 で、標準出力に target.json の中身を出す', () => {
    const sb = sandbox('react-like');
    collect(sb, 'react-like/src/pages/MemberList.jsx', { range: '点検用のデータと切り替えだけ' });
    answer(sb, (q) => (q.kind === 'q1' && q.name === 'members' ? 'はい' : 'いいえ'));
    const r = run(sb);
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.strictEqual(r.stdout, fs.readFileSync(path.join(sb.tmp, 'target.json'), 'utf8'));
  });
  t('答えのファイルがないときは、直せる外れとして終了コード 1 と「外れ:」の行を出す', () => {
    const sb = sandbox('react-like');
    collect(sb, 'react-like/src/pages/MemberList.jsx');
    const r = run(sb);
    assert.strictEqual(r.status, 1);
    assert.match(r.stdout, /^外れ: target-answers.json: ファイルがない$/m);
  });
  t('サーバー側のスクリプトを見つけられないときは、終了コード 7 と「回す: 調べて合わせる」「理由:」の行を出す', () => {
    const sb = sandbox('kit-app');
    fs.rmSync(path.join(sb.root, 'kit-app/server/members.py'));
    collect(sb, 'kit-app/public/members.html');
    kitAnswers(sb);
    const r = run(sb);
    assert.strictEqual(r.status, 7, r.stdout + r.stderr);
    const lines = r.stdout.trim().split('\n');
    assert.strictEqual(lines[0], '回す: 調べて合わせる');
    assert.ok(lines[1].startsWith('理由: '), lines[1]);
  });
  t('「決まらない」の答えがあるときは、終了コード 6 で、標準エラーに「理由: 決まらない:」と「ユーザーが次にすること:」の行を出す', () => {
    const sb = sandbox('react-like');
    collect(sb, 'react-like/src/pages/MemberList.jsx');
    answer(sb, (q) => (q.kind === 'q3' ? '決まらない' : 'いいえ'));
    const r = run(sb);
    assert.strictEqual(r.status, 6, r.stdout + r.stderr);
    assert.match(r.stderr, /^理由: 決まらない: /m);
    assert.match(r.stderr, /^ユーザーが次にすること: その行が挙げた答えを/m);
  });
  t('read-target.js が中止したときは、終了コード 2 で、標準エラーの「理由: 」「ユーザーが次にすること: 」の 2 行を写す', () => {
    const sb = sandbox('react-like');
    collect(sb, 'react-like/src/pages/MemberList.jsx');
    answer(sb, (q) => (q.kind === 'q1' && q.name === 'members' ? 'はい' : 'いいえ'));
    const r = run(sb);
    assert.strictEqual(r.status, 2, r.stdout + r.stderr);
    const lines = r.stderr.trim().split('\n');
    assert.ok(lines[0].startsWith('理由: '), lines[0]);
    assert.ok(lines[1].startsWith('ユーザーが次にすること: 開発サーバーを起動して'), lines[1]);
  });
  t('引数の誤りは、終了コード 2 で、標準エラーに「理由: 」の行を出す', () => {
    const r = run(null, []);
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^理由: /m);
  });
} finally {
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
