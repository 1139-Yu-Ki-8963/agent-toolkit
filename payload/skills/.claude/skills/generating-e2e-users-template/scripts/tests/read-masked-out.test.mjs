#!/usr/bin/env node
// 目的: read-masked.mjs の --out が、伏せた行を 1 つ 40 KB 以下で 1000 行以下の複数のファイルに分けて書き、標準出力には書いたファイルのパスの一覧だけを出し、分けたファイルを合わせた中身が --out なしの標準出力と同じ行(続きの見出しを除く)を持つことと、splitParts が行を途中で切らず、2 つ目からの部分の頭に続きの見出しを置くことを、架空の値で確かめる。
// 引数: なし
// 読むもの: 1 つ上の read-masked.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitParts, PART_BYTES, PART_LINES, PART_PREFIX } from '../../../共通/scripts/read-masked.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', '../../共通/scripts/read-masked.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'read-masked-out-test-'));
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
try {
  // 1. splitParts の分け方
  const lines = ['==> a.txt <==', ...Array.from({ length: 2500 }, (_, i) => `${String(i + 1).padStart(6)}\t行 ${i + 1}`), '伏せた行: a.txt: なし'];
  const parts = splitParts(lines);
  assert.ok(parts.length >= 3, '2500 行は 1000 行ずつの 3 つ以上に分ける');
  for (const p of parts) {
    assert.ok(p.length <= PART_LINES, '1 つの部分は 1000 行以下');
    assert.ok(Buffer.byteLength(p.join('\n') + '\n', 'utf8') <= PART_BYTES, '1 つの部分は 40 KB 以下');
  }
  assert.equal(parts[1][0], '==> a.txt <==(続き)', '2 つ目の部分の頭に、続きの見出しを置く');
  assert.deepEqual(parts.flat().filter((l) => !l.endsWith('<==(続き)')), lines, '続きの見出しを除くと、元の行と同じ並び');
  const long = `     1\t${'あ'.repeat(30000)}`;
  const longParts = splitParts(['==> b.txt <==', long, '伏せた行: a.txt: ' + '1(値 1)、'.repeat(3000), '伏せた行: b.txt: なし']);
  for (const p of longParts) assert.ok(Buffer.byteLength(p.join('\n') + '\n', 'utf8') <= PART_BYTES, '20 KB を超える 1 行は、字の境目で切って 40 KB 以下にする');
  const flat = longParts.flat();
  assert.ok(flat.some((l) => l.startsWith('(b.txt の 1 行目の続き)')), '切った行の続きの断片は、どの行の続きかを頭に持つ');
  // 続きの断片の頭の字は、分けたときに加えたものなので、元の行と比べる前に外す
  assert.equal(flat.slice(1, flat.findIndex((l) => l.startsWith('伏せた行: '))).filter((l) => !l.endsWith('<==(続き)')).map((l) => l.replace(/^\(b\.txt の 1 行目の続き\)/, '')).join(''), long, '続きの字を外してつなぐと元の行になる');
  assert.ok(!flat.slice(flat.findIndex((l) => l.startsWith('伏せた行: '))).some((l) => l.startsWith('==> ')), '「伏せた行:」のまとめの行のあとに、ファイルの見出しを置かない');

  // 2. --out のときの CLI
  const app = path.join(tmp, 'app');
  fs.mkdirSync(app);
  const files = [];
  for (let f = 0; f < 3; f += 1) {
    const file = path.join(app, `seed${f}.sql`);
    // 1 つのファイルが 20 KB ほどの行を持つ、架空の seed のファイル
    fs.writeFileSync(file, Array.from({ length: 400 }, (_, i) => `INSERT INTO users (login_id, role) VALUES ('user-${f}-${i}', 'clerk'); -- 架空の行 ${'x'.repeat(20)}`).join('\n') + '\n');
    files.push(file);
  }
  const plain = run(files);
  assert.equal(plain.status, 0, '--out なしは 0');
  const outDir = path.join(tmp, 'out');
  fs.mkdirSync(outDir);
  const r = run(['--out', outDir, ...files]);
  assert.equal(r.status, 0, `--out は 0(${r.stderr})`);
  const paths = r.stdout.trim().split('\n');
  assert.ok(paths.length >= 2, '大きい出力は 2 つ以上のファイルに分ける');
  paths.forEach((p, i) => {
    assert.equal(path.basename(p), `${PART_PREFIX}${String(i + 1).padStart(3, '0')}.txt`, '標準出力の行は、分けたファイルのパスだけ');
    assert.ok(fs.statSync(p).size <= PART_BYTES, '分けたファイルは 40 KB 以下');
  });
  // ファイルの末尾の改行を残したまま分けると、空の行が 1 つ増えて比べられないので、先に外す(次の標準出力も同じ)
  const joined = paths.flatMap((p) => fs.readFileSync(p, 'utf8').replace(/\n$/, '').split('\n')).filter((l) => !l.endsWith('<==(続き)'));
  assert.deepEqual(joined, plain.stdout.replace(/\n$/, '').split('\n'), '分けたファイルを合わせると、--out なしの標準出力と同じ行');
  assert.equal(run(['--out', path.join(tmp, 'ない'), files[0]]).status, 2, '--out のフォルダがないときは 2');
  const again = run(['--out', outDir, files[0]]);
  assert.equal(again.status, 0, '同じフォルダにもう一度書くと 0');
  assert.deepEqual(fs.readdirSync(outDir).filter((f) => f.startsWith(PART_PREFIX)).length, again.stdout.trim().split('\n').length, '前の回の分けたファイルを残さない');
  console.log('read-masked-out.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
