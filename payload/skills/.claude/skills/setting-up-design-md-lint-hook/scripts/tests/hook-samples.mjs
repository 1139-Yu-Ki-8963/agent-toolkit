#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/verify-hook.sql を、SKILL.md と同じ引数で動かす部品と、見本だけを決めさせる部品(テストだけが使う)
// 引数: なし(部品)
// 読むもの: scripts/決まり/まとめ.sql/verify-hook.sql、references/ の形のファイル
// 書くもの: なし
// 終了コード: なし
// このスキルのテストで使うスクリプト
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../../共通/scripts/shared/確かめる.mjs';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const args = (project, values, out) => [path.join(SCRIPTS, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/verify-hook.sql', '--形', 'runner=../references/runner.schema.json', '--形', '値=../references/値.schema.json', '--事実', '見本でhookを動かす.mjs', `プロジェクト:=${project}`, `runner=${path.join(project, '.design-md-lint', 'runner.json')}`, `値=${values}`, `出力:=${out}`];
export const plan = (runner, values, made) => judgeSync({ rules: path.join(SCRIPTS, '決まり/まとめ.sql/verify-hook.sql'), inputs: { プロジェクト: { 値: 'p' }, 出力: { 値: 'v.json' }, runner: { 中身: runner }, 値: { 中身: values } }, made });
