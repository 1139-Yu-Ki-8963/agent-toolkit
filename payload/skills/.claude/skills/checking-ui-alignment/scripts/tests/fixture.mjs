#!/usr/bin/env node
// 目的: テストが使う、見本のプロジェクトと一時フォルダを作って、終わりに消す部品
// 引数: なし(import して sampleRoot、runScript、write を使う)
// 読むもの: ../make-sample.mjs が読む sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(テストの終わりに消す)
// 終了コード: なし(import して使う部品)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ui-alignment-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
export async function sampleRoot(t) {
  const { prepare } = await import('../make-sample.mjs');
  return prepare(tempDir(t));
}
export const runScript = (name, ...args) => { const r = spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
export const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
