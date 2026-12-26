#!/usr/bin/env node
// 目的: 見本を作るコマンド。架空の語を 2 つ持つ禁止語の辞書、textlint の設定、hooks の登録、禁止語の一覧の見本を書く
// 引数: "<見本のフォルダ>"
// 読むもの: assets/textlintrc.json、assets/hooks の項目.json(架空の語は、このスクリプトの中に持つ)
// 書くもの: <見本のフォルダ>/ の linter/ai-words-dict.json、linter/.textlintrc.json、.claude/settings.json、禁止語の一覧.txt
// 終了コード: 0 は書いた。2 は引数の誤り。5 は見本のフォルダに書けない。9 は想定外の失敗
import path from 'node:path';
import { runWhenDirect, stop, writeText } from './guard-shape.mjs';
import { buildDictionary, buildSettings, commandPaths, readAsset } from './registration.mjs';
import { listText } from './show-list.mjs';

const CHANGE = {
  追加と変更: [
    { 語: '概ね', 言い換え: '割合や件数' },
    { 語: '照らす', 言い換え: '比べる、突き合わせる' },
  ],
  削除: [],
};
const GROUPS = [
  { 変更の番号: 1, 置き換える項目: [], 項目: [{ usage: '「概ね」のあとに「正しい」が続く', flagged: ['概ね正しい。'], allowed: ['概ね三割だ。'], message: '「概ね正しい」は、合う割合や件数で書く。', tokens: [{ surface_form: '概ね' }, { basic_form: '正しい' }] }] },
  { 変更の番号: 2, 置き換える項目: [], 項目: [{ usage: '「に」「と」の後に続けて、比べる動作を書く', flagged: ['規約に照らして確かめる。'], allowed: ['月が照らす夜道を歩く。'], message: '比べる動作は、「比べる」「突き合わせる」と書く。', tokens: [{ surface_form: ['に', 'と'], pos: '助詞' }, { basic_form: '照らす' }] }] },
];

runWhenDirect(import.meta.url, (argv) => {
  if (argv.length !== 1 || !argv[0]) stop(2, '引数が 1 つでない', 'node make-sample.mjs "<見本のフォルダ>" の形で実行する');
  const json = (data) => `${JSON.stringify(data, null, 2)}\n`;
  const dictionary = buildDictionary(null, CHANGE, GROUPS, []);
  // 見本がこの PC のパスを持たないように、架空のフォルダのパスを使う
  const paths = commandPaths('/example/project/linter', '/example/skills/managing-textlint-banned-words/.tools');
  const files = {
    'linter/ai-words-dict.json': json(dictionary),
    'linter/.textlintrc.json': json(readAsset('textlintrc.json')),
    '.claude/settings.json': json(buildSettings(null, paths)),
    '禁止語の一覧.txt': `${listText(dictionary.entries)}\n`,
  };
  for (const [name, text] of Object.entries(files)) writeText(path.join(argv[0], name), text);
});
