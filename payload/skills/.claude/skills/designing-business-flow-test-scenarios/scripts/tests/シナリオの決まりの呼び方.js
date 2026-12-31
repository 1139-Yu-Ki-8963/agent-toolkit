#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/シナリオの決まり.sql を、持っている値のまま呼ぶ(validateScenarios、takeBusiness)か、コマンドで呼ぶ(run)
// 引数: なし(ほかのテストが読む)
// 読むもの: 決まり/まとめ.sql/シナリオの決まり.sql と、run に渡された JSON のファイル
// 書くもの: なし
// 終了コード: なし(ほかのテストが読む)
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const { judgeSync } = require('../../../共通/scripts/shared/確かめる.mjs');

const scripts = path.join(__dirname, '..');
const judge = (obj, root) => judgeSync({ rules: path.join(scripts, '決まり', 'まとめ.sql/シナリオの決まり.sql'), inputs: { 対象: { 中身: obj }, 根: { 値: root } } }).出す物;
const validateScenarios = (obj, root) => judge(obj, root).外れ;
const takeBusiness = (root, source, allFiles, designated = []) => {
  const { 業務, ドメイン, 取れた } = judge({ シナリオ: [{ 出典: [source] }], 業務の資料: allFiles, 業務の指定: designated }, root).欄[0];
  return { 業務, ドメイン, 取れた };
};
// 引数は <JSON> [--root <フォルダ>] の並び
const run = (args, opts = {}) => {
  const [json, flag, root] = args;
  const values = json === undefined ? [] : [`対象=${json}`, ...(flag === '--root' ? [`根:=${root}`] : [])];
  return spawnSync(process.execPath, [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/シナリオの決まり.sql', ...values], { encoding: 'utf8', ...opts });
};

module.exports = { validateScenarios, takeBusiness, run };
