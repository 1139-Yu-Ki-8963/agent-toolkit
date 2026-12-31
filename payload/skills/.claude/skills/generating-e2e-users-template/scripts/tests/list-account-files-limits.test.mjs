#!/usr/bin/env node
// 目的: 大きなリポジトリで、list-account-files.mjs が、型定義とカバレッジとビルドの結果と生成したコードを除き、アカウントの行らしさの点数の高いファイル(Markdown の表、利用者の表への INSERT)を、読む件数と大きさの上限の中で選び、--out で全文の一覧を一時フォルダに書いて標準出力に要約だけを出すことを、架空のリポジトリで確かめる。
// 引数: なし
// 読むもの: 1 つ上の list-account-files.mjs と、確かめる.mjs が読む Ajv 一式
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(架空のリポジトリ。終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { MAX_READ_BYTES, MAX_READ_FILES, scoreFile } from '../list-account-files.mjs';

// Ajv を使うスクリプトを通るので、Ajv 一式がそろわないときは飛ばす
test('list-account-files.mjs の上限の動き', { skip: AJV_SKIP }, () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'list-account-files.mjs');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'list-account-files-limits-test-'));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const app = path.join(tmp, 'app');
  const put = (rel, text) => { const f = path.join(app, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  try {
    // アカウントを持つファイル 2 つ
    put('docs/アカウント.md', '# 試験のアカウント\n\n| ログイン名 | パスワード | 権限 |\n|---|---|---|\n| ten-a | 架空の値 | viewer |\n');
    put('db/seed.sql', "INSERT INTO app_users (login_id, role) VALUES ('kita-clerk', 'clerk');\n");
    // 語 user を持つが、アカウントの行でない業務の SQL を、上限を超える数と大きさで置く
    const filler = `-- user の集計\nSELECT user_id, count(*) FROM orders GROUP BY user_id;\n${'-- 埋め草の行\n'.repeat(1200)}`;
    for (let i = 0; i < MAX_READ_FILES + 10; i += 1) put(`sql/report-${String(i).padStart(2, '0')}.sql`, filler);
    // 除くファイルとフォルダ(型定義、カバレッジ、ビルドの結果、生成したコード、圧縮したコード)
    put('types/user.d.ts', 'export type User = { role: string };\n');
    put('coverage/user.json', '{"user": 1}\n');
    put('dist/user.js', 'const role = 1;\n');
    put('src/user.generated.ts', 'export const role = 1;\n');
    put('public/app.min.js', 'var user=1;\n');

    assert.ok(scoreFile('docs/アカウント.md', fs.readFileSync(path.join(app, 'docs/アカウント.md'), 'utf8')) >= 3, 'Markdown の表の見出しに ID とパスワードと権限を持つファイルは、点数が 3 以上');
    assert.ok(scoreFile('db/seed.sql', fs.readFileSync(path.join(app, 'db/seed.sql'), 'utf8')) >= 3, '利用者の表への INSERT を持つ seed は、点数が 3 以上');
    assert.ok(scoreFile('sql/report-00.sql', filler) < 3, '語 user を持つだけの業務の SQL は、点数が 3 より小さい');

    const r = run(app, path.join(app, 'e2e'), '--out', tmp);
    assert.equal(r.status, 0, `--out のときも 0 で終わる(${r.stderr})`);
    const sum = JSON.parse(r.stdout);
    assert.deepEqual(sum.files, ['db/seed.sql', 'docs/アカウント.md'], '上限を超えるときは、点数が 3 以上のファイルだけを、パスの順に選ぶ');
    assert.equal(sum.count.found, MAX_READ_FILES + 12, '除くファイルを数えずに、当たるファイルを数える');
    assert.equal(sum.count.notSelected, MAX_READ_FILES + 10, '選ばなかったファイルを数える');
    assert.deepEqual(sum.notSelectedByFolder, { 'sql/': MAX_READ_FILES + 10 }, '選ばなかったファイルを、フォルダごとに数える');
    assert.ok(sum.bytes <= MAX_READ_BYTES, '読むファイルの大きさの合計は、上限の中');
    assert.ok(!('notSelected' in sum), '標準出力は要約だけで、選ばなかったファイルの一覧を持たない');
    assert.ok(r.stdout.length < 2000, '標準出力の要約は短い');
    const full = JSON.parse(fs.readFileSync(path.join(tmp, '読むファイルの一覧.json'), 'utf8'));
    assert.deepEqual(full.files, sum.files, '一時フォルダの全文の一覧の files は、要約と同じ');
    assert.equal(full.notSelected.length, MAX_READ_FILES + 10, '全文の一覧は、選ばなかったファイルを、点数と理由と一緒に持つ');
    assert.ok(full.notSelected.every((f) => f.reason && typeof f.score === 'number' && typeof f.bytes === 'number'), '選ばなかったファイルごとに、点数と大きさと理由を持つ');
    assert.equal(sum.fullList, path.join(tmp, '読むファイルの一覧.json').split(path.sep).join('/'), '要約は、全文の一覧のパスを持つ');
    assert.equal(run(app, path.join(app, 'e2e'), '--out', path.join(tmp, 'none')).status, 2, '--out のフォルダがないときは 2');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
