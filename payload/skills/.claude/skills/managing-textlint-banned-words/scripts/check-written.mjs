#!/usr/bin/env node
// 目的: 書いた辞書と設定と settings.json が案と同じ中身かを確かめ、登録した hook のスクリプトが、書いた設定で動くかを 1 回実行して確かめる
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json と 案/ のファイル、references/変更の内容.schema.json、書いた辞書と設定と settings.json、<ツールのフォルダのパス>/node_modules の textlint 一式
// 書くもの: <一時フォルダのパス>/hook の確かめ.md(中身は空の行だけ)
// 終了コード: 0 は、中身が同じで hook が動く。1 は、一時フォルダの JSON が形に合わない。2 は引数か Ajv 一式の不足。5 は、読めないか書けない。6 は、中身が案と違う。7 は、hook が動かない。9 は想定外の失敗
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { runWhenDirect, stop, writeText } from './guard-shape.mjs';
import { readProposal, readState, twoArgs } from './registration.mjs';

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'textlint-hook.js');

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'check-written.mjs');
  const state = readState(temp, tools);
  const wrong = readProposal(temp, state).filter((f) => f.案 !== null && !isDeepStrictEqual(f.案, f.今)).map((f) => f.パス);
  if (wrong.length) stop(6, `書いた中身が案と違う(${wrong.join('、')})`, 'ファイルの権限と、同じファイルを書くほかの道具がないかを確かめてから、もう一度実行する');
  const sample = path.join(path.resolve(temp), 'hook の確かめ.md');
  writeText(sample, '\n');
  const r = spawnSync(process.execPath, [HOOK, state.paths.設定, state.paths.本体], { input: JSON.stringify({ tool_input: { file_path: sample } }), encoding: 'utf8' });
  if (r.status !== 0) stop(7, `登録した hook のスクリプトが、書いた設定で動かない(${(r.stderr || '').split('\n').find((l) => l.trim()) ?? '標準エラーは空'})`, `${state.paths.設定} が使う規則が、ツールのフォルダに入っているかを確かめてから、もう一度実行する`);
});
