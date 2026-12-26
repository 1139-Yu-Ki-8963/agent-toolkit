#!/usr/bin/env node
// 目的: 今の辞書と設定と settings.json に、変更の内容と語の項目と見送った項目を反映し、書く中身の案を一時フォルダの 案/ に作る
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"。作業フォルダで実行する
// 読むもの: <一時フォルダのパス>/変更の内容.json と、あるときだけ 語の項目.json と 見送った項目.json、references/ の同じ名前の .schema.json、今の辞書と設定と settings.json、assets/textlintrc.json、assets/hooks の項目.json
// 書くもの: <一時フォルダのパス>/案/ の ai-words-dict.json、.textlintrc.json、settings.json(hooks の登録を変えるときだけ)
// 終了コード: 0 は作った。1 は一時フォルダの JSON が形に合わない。2 は引数か Ajv 一式の不足。5 は、読めないか書けない。9 は想定外の失敗
import fs from 'node:fs';
import path from 'node:path';
import { readShaped, runWhenDirect, writeText } from './guard-shape.mjs';
import { buildDictionary, buildSettings, groupsOf, PROPOSAL, readAsset, readState, TEMP, twoArgs } from './registration.mjs';

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'make-proposal.mjs');
  const state = readState(temp, tools);
  const decided = readShaped('語の項目', path.join(temp, TEMP.語の項目));
  const dropped = readShaped('見送った項目', path.join(temp, TEMP.見送った項目))?.見送った項目 ?? [];
  const made = {
    'ai-words-dict.json': buildDictionary(state.dictionary, state.change, decided ? groupsOf(decided) : [], dropped),
    '.textlintrc.json': state.config ?? readAsset('textlintrc.json'),
    'settings.json': buildSettings(state.settings, state.paths),
  };
  // 前の回の案の settings.json を、書かない回に残さないように、フォルダごと作り直す
  fs.rmSync(path.join(temp, PROPOSAL), { recursive: true, force: true });
  for (const [name, data] of Object.entries(made)) if (data) writeText(path.join(temp, PROPOSAL, name), `${JSON.stringify(data, null, 2)}\n`);
});
