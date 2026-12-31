#!/usr/bin/env node
// 目的: 見本を作るコマンド。架空の語を 2 つ持つ変更の内容を、決まり/まとめ.sql/案.sql と 決まり/まとめ.sql/show-list.sql に渡して、禁止語の辞書、textlint の設定、hooks の登録、禁止語の一覧の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: 決まり/まとめ.sql/案.sql、決まり/まとめ.sql/show-list.sql と、それが読む assets/ と references/(架空の語は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/ の linter/ai-words-dict.json、linter/.textlintrc.json、.claude/settings.json、禁止語の一覧.txt。途中の JSON は一時フォルダに書き、終わる前に消す
// 終了コード: 0 は書いた。2 は引数の誤りか、決まりが止めた。5 は見本のフォルダに書けない
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const ITEMS = [
  { 語: '概ね', 言い換え: '割合や件数', 項目: { usage: '「概ね」のあとに「正しい」が続く', flagged: ['概ね正しい。'], allowed: ['概ね三割だ。'], message: '「概ね正しい」は、合う割合や件数で書く。', tokens: [{ surface_form: '概ね' }, { basic_form: '正しい' }] } },
  { 語: '照らす', 言い換え: '比べる、突き合わせる', 項目: { usage: '「に」「と」の後に続けて、比べる動作を書く', flagged: ['規約に照らして確かめる。'], allowed: ['月が照らす夜道を歩く。'], message: '比べる動作は、「比べる」「突き合わせる」と書く。', tokens: [{ surface_form: ['に', 'と'], pos: '助詞' }, { basic_form: '照らす' }] } },
];
const PLACES = { 'ai-words-dict.json': 'linter', '.textlintrc.json': 'linter', 'settings.json': '.claude' };
const stop = (code, reason, next) => { console.error(止まる文(reason, next)); process.exit(code); };
const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length) stop(2, '引数が 1 つでない', 'node make-sample.mjs "<見本のフォルダ>" の形で実行する');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'managing-textlint-sample-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const json = (data) => `${JSON.stringify(data, null, 2)}\n`;
// 見本がこの PC のパスを持たないように、案は、架空のフォルダのパスで作る
function rule(name, folder) {
  write(path.join(tmp, '変更の内容.json'), json({ 版: '1', 設定のフォルダ: folder, 'settings.json のパス': 'ユーザーのチャット入力にない', 削除: [],
    追加と変更: ITEMS.map(({ 語, 言い換え, 項目 }) => ({ 種別: '追加', 語, 使い方: 項目.usage, 当てる例文: 項目.flagged, 当てない例文: 項目.allowed, 言い換え })) }));
  write(path.join(tmp, '語の項目.json'), json({ 版: '1', 項目の組: ITEMS.map(({ 項目 }, i) => ({ 変更の番号: i + 1, 項目: [項目] })), 置き換え: [], 決まらない: [] }));
  const r = judgeSync({ rules: path.join(import.meta.dirname, name), inputs: { 一時: { 値: tmp }, ツール: { 値: '/example/skills/managing-textlint-banned-words/.tools' }, スキルのフォルダ: { 値: path.dirname(import.meta.dirname) } } });
  if (r.問題.length) stop(2, r.問題[0].理由, r.問題[0].直し方);
  return r.出す物;
}
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
try {
  for (const w of rule('決まり/まとめ.sql/案.sql', '/example/project/linter').書く) write(path.join(out, PLACES[path.basename(w.先)], path.basename(w.先)), json(w.json));
  write(path.join(out, '禁止語の一覧.txt'), `${rule('決まり/まとめ.sql/show-list.sql', path.resolve(out, 'linter')).表示[0]}\n`);
} catch (e) { stop(5, `見本を書けない(${e.message})`, 'フォルダに書けるかを確かめてから、もう一度実行する'); }
