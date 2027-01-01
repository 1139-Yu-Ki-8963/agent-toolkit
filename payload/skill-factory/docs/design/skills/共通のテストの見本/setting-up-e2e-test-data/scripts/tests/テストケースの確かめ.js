#!/usr/bin/env node
// 目的: テストが、テストケースの JSON の決まり(shared/まとめ.sql/テストケース.sql)を、値を直接渡して流し、外れの行の配列を受け取る(形のファイルの確かめはしない)
// 引数: なし(ほかのテストが読む)
// 読むもの: shared/まとめ.sql/テストケース.sql と、check に渡された JSON のファイル
// 書くもの: なし
// 終了コード: なし(ほかのテストが読む)
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const { judgeSync, assignIdentities } = require('../../../共通/scripts/shared/確かめる.mjs');
const shared = path.join(__dirname, '..', 'shared');
const validate = (obj) => judgeSync({ rules: path.join(shared, 'まとめ.sql/テストケース.sql'), inputs: { 元: { 中身: obj }, スキルのフォルダ: { 値: path.join(__dirname, '..', '..') } } }).出す物.行;
// SKILL.md のコマンドの形で流す。形のファイルの確かめも行う
const check = (json) => spawnSync(process.execPath, [path.join(shared, '書き出す.mjs'), 'shared/まとめ.sql/テストケース.sql', ...(json === undefined ? [] : [`元=${json}`])], { encoding: 'utf8' });
module.exports = { validate, assignIdentities, check };
