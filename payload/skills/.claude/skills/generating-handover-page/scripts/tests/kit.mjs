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
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const run = (name, args, env = {}) => spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 90000 });

// SKILL.md の step 3-3 と同じ、説明の HTML を作るコマンドの引数(args は、一式の設定、一式のフォルダ、書く HTML の順。足りない分は渡さない)
export const RENDER = '../../共通/scripts/shared/書き出す.mjs';
// SKILL.md の step 3-2 と 3-4 のコマンド(引数は、設定か HTML、一式のフォルダ、--user の順)
export const validate = (args, env) => run(RENDER, ['決まり/まとめ.sql/一式の設定.sql', ...args.map((v, i) => `${['設定', '一式'][i]}:=${v}`)], env);
export const checkPage = (args, env) => run(RENDER, ['決まり/まとめ.sql/説明の確かめ.sql', '--事実', '幅を測る.mjs', ...args.map((v, i) => `${['ページ', '一式', '自分で'][i]}:=${v}`)], env);
// ブラウザを使わない確かめの、不合格の項目と文(ブラウザは起動しない)
export function staticFailures(html, dir) {
  const file = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-static-')), 'page.html');
  fs.writeFileSync(file, html);
  const input = { ページ: { 値: file }, 一式: { 値: dir } };
  try { return judgeSync({ rules: path.join(SCRIPTS, '決まり/まとめ.sql/説明の確かめ.sql'), inputs: input }).出す物.表示[0].split('\n').filter((l) => !l.endsWith(': 合格')).map((l) => l.slice(2)); } finally { fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
}
export const renderArgs = (args) => ['決まり/まとめ.sql/render-page.sql', ...args.map((v, i) => `${['設定', '一式', '出力'][i]}:=${v}`)];

// スキルのフォルダをリンクで置いたときと同じように、リンクを通して実行する。Windows では、権限の要らない junction を使う
export function runByLink(name, args, env = {}) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'handover-link-'));
  try {
    // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
    fs.symlinkSync(path.join(fs.realpathSync(SCRIPTS), '..', '..'), path.join(tmp, 'スキル'), 'junction');
    return spawnSync(process.execPath, [path.join(tmp, 'スキル', 'generating-handover-page', 'scripts', name), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 90000 });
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
