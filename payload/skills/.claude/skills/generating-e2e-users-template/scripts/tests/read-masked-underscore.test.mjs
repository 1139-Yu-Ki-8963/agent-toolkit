#!/usr/bin/env node
// 目的: read-masked.mjs の 2 周目が、架空のパスワード blue7 と同じ字を _ でつないで持つ ID team_blue7 を伏せず、パスワードのセルは伏せることと、check-collected-accounts.mjs が id か権限に <パスワードの字> を持つ結果と、根拠の引用に <パスワードの字> を持つ結果で 1 になり、ファイルと行の番号を標準エラーに出すことと、build-outputs.mjs が作る HTML が <パスワードの字> の字を持たないことを確かめる。
// 引数: なし
// 読むもの: 1 つ上の read-masked.mjs、check-collected-accounts.mjs、merge-accounts.mjs、build-outputs.mjs と、スキルのフォルダの assets/既存のアカウント.html
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のアプリのリポジトリ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskLines, MASK } from '../read-masked.mjs';
import { checkCollected } from '../check-collected-accounts.mjs';
import { mergeAccounts } from '../merge-accounts.mjs';
import { htmlOf } from '../build-outputs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-masked-underscore-test-'));
const repo = path.join(tmp, 'app');
const doc = path.join(repo, 'docs', 'accounts.md');
// 架空のパスワードの字。テストの中で、出力にこの字が出ないかを確かめる
const secret = ['blue', '7'].join('');
try {
  fs.mkdirSync(path.dirname(doc), { recursive: true });
  fs.writeFileSync(doc, `| ID | パスワード | 権限 |\n|---|---|---|\n| team_${secret} | ${secret} | team_${secret}_lead |\n| other-user | ${secret} | viewer |\n`);
  const { lines } = maskLines(fs.readFileSync(doc, 'utf8'));
  assert.ok(lines[2].includes(`| team_${secret} |`), '2 周目は、_ でつないだ ID の一部を伏せない');
  assert.ok(lines[2].includes(`| team_${secret}_lead |`), '2 周目は、_ でつないだ権限の一部を伏せない');
  assert.ok(lines[2].includes(`| ${MASK} |`), 'パスワードのセルは伏せる');
  assert.ok(lines[3].includes(`| other-user | ${MASK} | viewer |`), 'ほかの行のパスワードのセルも伏せる');
  const cli = spawnSync(process.execPath, [path.join(here, '..', 'read-masked.mjs'), doc], { encoding: 'utf8' });
  assert.equal(cli.status, 0, 'read-masked.mjs は 0 で終わる');
  assert.ok(cli.stdout.includes(`team_${secret}`), 'コマンドの出力でも ID を伏せない');
  assert.ok(!cli.stdout.split('\n').some((l) => new RegExp(`(^|[^_A-Za-z0-9])${secret}([^_A-Za-z0-9]|$)`).test(l)), 'コマンドの出力に、パスワードのセルの字が出ない');

  // id か権限が <パスワードの字> を持つ結果は、「決まらない」として 1 で止め、ファイルと行の番号を出す
  const good = { id: `team_${secret}`, permission: `team_${secret}_lead`, belong: null, assignments: [], status: null, active: '有効', evidence: [{ path: 'docs/accounts.md', line: 3, quote: `| team_${secret} |` }, { path: 'docs/accounts.md', line: 3, quote: `| team_${secret}_lead |` }] };
  assert.deepEqual(checkCollected({ accounts: [good], db: null }, repo), [], 'ID と権限の欄のセルだけを引いた結果は、確かめに合う');
  const masked = { ...good, id: `team_${MASK}` };
  const f = path.join(tmp, 'masked.json');
  fs.writeFileSync(f, JSON.stringify({ accounts: [masked], db: null }));
  const r = spawnSync(process.execPath, [path.join(here, '..', 'check-collected-accounts.mjs'), f, repo], { encoding: 'utf8' });
  assert.equal(r.status, 1, 'id が <パスワードの字> を持つ結果は 1');
  assert.ok(r.stderr.includes('docs/accounts.md:3') && r.stderr.includes('決まらない'), '標準エラーに、ファイルと行の番号と「決まらない」を出す');
  assert.ok(checkCollected({ accounts: [{ ...good, permission: MASK }], db: null }, repo).some((m) => m.includes('決まらない')), '権限が <パスワードの字> を持つ結果は指摘がある');
  const quoted = { ...good, evidence: [{ path: 'docs/accounts.md', line: 3, quote: `| team_${secret} | ${MASK} |` }] };
  assert.ok(checkCollected({ accounts: [quoted], db: null }, repo).some((m) => m.includes('引用が')), '根拠の引用がパスワードのセルを持つ結果は指摘がある');

  // HTML は、<パスワードの字> の字を持たない(伏せた字を持つ引用が一覧に残っていても出さない)
  const template = fs.readFileSync(path.join(here, '..', '..', 'assets', '既存のアカウント.html'), 'utf8');
  const { list } = mergeAccounts({ accounts: [quoted], db: null }, null, '2026-01-01 09:00');
  const html = htmlOf(list, template);
  assert.ok(!html.includes(MASK) && !html.includes('&lt;パスワードの字&gt;'), 'HTML は <パスワードの字> の字を持たない');
  assert.ok(html.includes('docs/accounts.md:3'), 'HTML の根拠の列は、パスと行の番号を持つ');
  assert.ok(!html.includes(`| ${secret} |`), 'HTML は、パスワードのセルの字を持たない');
  console.log('read-masked-underscore.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
