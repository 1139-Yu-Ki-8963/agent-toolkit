#!/usr/bin/env node
// 目的: テストが使う架空の一式を一時フォルダに作る部品
// 引数: なし(import して makeKit() を呼ぶ。引数は make-sample.mjs の種類)
// 読むもの: ../make-sample.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(呼んだテストが消す)
// 終了コード: 該当なし(import して使う部品)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const run = (name, args, env = {}) => spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 90000 });

// スキルのフォルダをリンクで置いたときと同じように、scripts/ へのリンクを通して実行する。Windows では、権限の要らない junction を使う
export function runByLink(name, args, env = {}) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-link-'));
  try {
    fs.symlinkSync(fs.realpathSync(SCRIPTS), path.join(tmp, 'scripts'), 'junction');
    return spawnSync(process.execPath, [path.join(tmp, 'scripts', name), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 90000 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// 一式のフォルダの名前は、日本語と空白を含める
export function makeKit(type) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-test-'));
  const dir = path.join(tmp, '渡す 一式');
  const made = run('make-sample.mjs', type ? [dir, type] : [dir]);
  if (made.status !== 0) throw new Error(made.stderr);
  const configPath = path.join(dir, '一式の設定.json');
  const original = fs.readFileSync(configPath, 'utf8');
  fs.rmSync(path.join(dir, 'これだけお読みください.html'));
  // テストは、書き換えた設定を一式の外に置くので、一式の中の設定は、載っていないファイルになる前に消す
  fs.rmSync(configPath);
  // 設定を書き換えて、そのパスを返す。引数がなければ元の設定
  const config = (change) => {
    const value = JSON.parse(original);
    change?.(value);
    const file = path.join(tmp, '設定.json');
    fs.writeFileSync(file, JSON.stringify(value));
    return file;
  };
  return { tmp, dir, config, remove: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}
