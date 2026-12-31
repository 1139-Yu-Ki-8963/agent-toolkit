#!/usr/bin/env node
// 目的: テストが、SKILL.md の step 4-1 と同じ引数で 決まり/まとめ.sql/隠す箇所の確かめ.sql を動かす
// 引数: なし(import して checkMasks(一時フォルダ, アプリのリポジトリ) を呼ぶ)
// 読むもの: ../決まり/まとめ.sql/隠す箇所の確かめ.sql、../shared/確かめる.mjs、../../references/ の形のファイル
// 書くもの: 一時フォルダの masks.json と masks-rounds.json(合うときだけ)
// 終了コード: 該当なし(import して使う部品)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const shape = (k, n) => ['--形', `${k}=${path.join(S, '..', 'references', `${n}.schema.json`)}`];

export const checkMasks = (tmp, repo) => spawnSync(process.execPath, [path.join(S, '../../共通/scripts/shared', '確かめる.mjs'), path.join(S, '決まり/まとめ.sql/隠す箇所の確かめ.sql'), '--基準', repo,
  '--任意', '記入', '--任意', '結果', '--任意', '回数', ...shape('記入', '隠す箇所の記入'), ...shape('結果', '比べた結果'), ...shape('回数', '隠す箇所の決めの回数'), '--終了', '結果=2,2', '--終了', '回数=2,2',
  `記入=${path.join(tmp, 'masks-answer.json')}`, `結果=${path.join(tmp, 'result', '結果.json')}`, `回数=${path.join(tmp, 'masks-rounds.json')}`,
  '--出す', `masks=${path.join(tmp, 'masks.json')}`, '--出す', `rounds=${path.join(tmp, 'masks-rounds.json')}`], { encoding: 'utf8' });
