#!/usr/bin/env node
// 目的: テストが、シナリオの JSON の決まり(決まり/まとめ.sql/シナリオの確かめ.sql)を、値を直接渡して流し、外れの行の配列を受け取る
// 引数: なし(ほかのテストが読む)
// 読むもの: 決まり/まとめ.sql の シナリオの確かめ.sql と 形だけ.sql、形のファイル(シナリオの JSON の形.schema.json)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: なし(ほかのテストが読む)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { judgeSync, identityOf, assignIdentities } = require('../../../共通/scripts/shared/確かめる.mjs');

const scripts = path.join(__dirname, '..');
const rules = (f) => path.join(scripts, '決まり', f);
const semantic = (obj, shape, { root, stageRules } = {}) => judgeSync({ rules: rules('まとめ.sql/シナリオの確かめ.sql'), inputs: {
  元: { 中身: obj }, 元の外れ: { 中身: shape }, スキルのフォルダ: { 値: path.dirname(scripts) },
  ...(root === undefined ? {} : { 作業: { 値: root } }), ...(stageRules === false ? { 工程の欄: { 値: '0' } } : {}),
} }).出す物.行;
// 形で書けない決まりだけ
const validate = (obj, opts) => semantic(obj, [], opts);
// 形のファイルの確かめのあとに、形で書けない決まり
function validateObject(obj, opts) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'scenarios-json-'));
  try {
    const p = path.join(dir, 'シナリオ.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    const shape = judgeSync({ rules: rules('まとめ.sql/形だけ.sql'), schemas: { 中身: path.join(scripts, '..', 'references', 'シナリオの JSON の形.schema.json') }, inputs: { 中身: { パス: p } } }).問題;
    return semantic(JSON.parse(fs.readFileSync(p, 'utf8')), shape.map((x) => `${x.場所}: ${x.理由}`), opts);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const SCHEMA = '元=../references/シナリオの JSON の形.schema.json:決まり/まとめ.sql/形だけ.sql';
// SKILL.md の step 5-3 の 1 つ目のコマンドの引数
const command = (json, root) => [path.join(scripts, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/シナリオの確かめ.sql', '--確かめ', SCHEMA, ...(json === undefined ? [] : [`元=${json}`]), ...(root === undefined ? [] : [`作業:=${root}`])];
module.exports = { validate, validateObject, identityOf, assignIdentities, command };
