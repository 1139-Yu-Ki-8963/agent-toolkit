#!/usr/bin/env node
// 目的: テストが使う部品。作業フォルダと一時フォルダと、偽の textlint と偽の kuromojin を持つツールのフォルダを作り、リンクを通したパスでスクリプトを実行する
// 引数: なし(import して makeStage() を呼ぶ)
// 読むもの: scripts/ のテストの対象のスクリプト
// 書くもの: OS の一時フォルダの下の、テストのフォルダ。テストの終わりに、部品が登録した後始末が消す
// 終了コード: 該当なし(import して使う部品)
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const REQUEST = { 種別: '追加', 語: '概ね', 使い方: '「概ね」のあとに「正しい」が続く', 当てる例文: ['概ね正しい。'], 当てない例文: ['概ね三割だ。'], 言い換え: '割合や件数' };
export const DECIDED = { usage: '「概ね」のあとに「正しい」が続く', flagged: ['概ね正しい。'], allowed: ['概ね三割だ。'], message: '割合で書く。', tokens: [{ surface_form: '概ね' }, { surface_form: '正しい' }] };
export const ENTRY = { word: '概ね', usage: DECIDED.usage, flagged: DECIDED.flagged, allowed: DECIDED.allowed, replacement: '割合や件数', message: DECIDED.message, tokens: DECIDED.tokens };
export const change = (more = {}) => ({ 版: '1', 設定のフォルダ: 'linter', 'settings.json のパス': '.claude/settings.json', 追加と変更: [], 削除: [], ...more });
export const decided = (groups, 決まらない = []) => ({
  版: '1',
  項目の組: groups.map(({ 変更の番号, 項目 }) => ({ 変更の番号, 項目 })),
  置き換え: groups.flatMap((g) => g.置き換える項目.map((n) => ({ 変更の番号: g.変更の番号, 今の項目の番号: n }))),
  決まらない,
});

// 偽の textlint は、辞書の項目の surface_form をつないだ文字列を持つ行を指摘し、辞書の broken が true のときは終了コード 2 で終わる
const FAKE_TEXTLINT = `const fs=require('fs'),path=require('path');const a=process.argv.slice(2);const c=a[a.indexOf('--config')+1];
const d=JSON.parse(fs.readFileSync(path.join(path.dirname(c),'ai-words-dict.json'),'utf8'));if(d.broken){console.error('設定を読めない');process.exit(2)}
const f=a[a.length-1];const m=fs.readFileSync(f,'utf8').split('\\n').flatMap((l,i)=>d.entries.some(e=>l.includes(e.tokens.map(t=>t.surface_form).join('')))?[{line:i+1}]:[]);
console.log(JSON.stringify([{messages:m}]));process.exit(m.length?1:0)`;
const FAKE_KUROMOJIN = `exports.tokenize=async(s)=>[...s].map(c=>({surface_form:c,pos:'字',pos_detail_1:'*',basic_form:c}))`;

export function makeStage() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'managing-textlint-test-')));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (name, data) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
    return file;
  };
  put('skill/.tools/node_modules/textlint/bin/textlint.js', FAKE_TEXTLINT);
  put('skill/.tools/node_modules/kuromojin/index.js', FAKE_KUROMOJIN);
  fs.mkdirSync(path.join(root, 'work'));
  fs.mkdirSync(path.join(root, 'tmp'));
  // リンクを通したパスで実行しても動くかを、すべてのテストで確かめる
  // スキルのフォルダへのリンクから ../../共通 をたどると、字の計算でリンクの隣になるので、スキルの置き場ごとリンクする
  fs.symlinkSync(path.join(SKILL, '..'), path.join(root, 'link'), 'junction');
  const link = path.join(root, 'link', 'managing-textlint-banned-words');
  // NODE_PATH を引き継ぐと、偽の kuromojin を消しても、PC に入っている kuromojin が読まれるので、空にする
  const call = (script, args) => spawnSync(process.execPath, [path.join(link, 'scripts', `${script}.mjs`), ...args], { cwd: path.join(root, 'work'), encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } });
  const rule = (...args) => call('shared/書き出す', [...args, `一時:=${path.join(root, 'tmp')}`, `ツール:=${path.join(root, 'skill', '.tools')}`]);
  return {
    root, put, call,
    // パッケージを動かす決まり(決まり/まとめ.sql/分ける.sql、決まり/まとめ.sql/試験する.sql、決まり/まとめ.sql/書いたあと.sql)
    run: (action) => rule(`決まり/まとめ.sql/${action}.sql`, '--事実', '形態素解析と検査を動かす.mjs', `動作:=${action}`),
    current: () => rule('決まり/まとめ.sql/read-current.sql'),
    confirm: () => rule('決まり/まとめ.sql/compose-confirmation.sql'),
    propose: () => rule('決まり/まとめ.sql/案.sql'),
    list: () => rule('決まり/まとめ.sql/show-list.sql'),
    read: (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')),
    exists: (name) => fs.existsSync(path.join(root, name)),
  };
}
