#!/usr/bin/env node
// 目的: スキルの scripts/tests/見本/手順.json の順に、架空の入力を書き、スキルが使うスクリプトを動かして、最終出力の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"。スキルのフォルダで実行する。ほかの場所からは --スキル "<スキルのフォルダ>" を付ける
// 読むもの: <スキルのフォルダ>/scripts/tests/見本/手順.json と、手順が指すファイル
// 書くもの: 手順が指す、見本のフォルダの下のファイル。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は手順のスクリプトが失敗した。2 は引数の誤り
// 手順の 1 件は、次のどれか。道と引数の中の <見本>、<一時>、<スキル>、<共通> は、そのフォルダの道に替わる
//   { "書く": 道, "行": [文の並び] }  { "書く": 道, "値": JSON の値, "字下げ": true }  { "消す": [道の並び] }  { "作る": [フォルダの道の並び] }
//   { "写す": 道, "先": 道, "番号": true, "置き換え": { 前の字: 後の字 } }(番号は、準備情報の項目に識別と番号を補う。置き換えは、写す中身の中の字を替える)
//   { "動かす": [スクリプトの道と引数], "場所": 作業フォルダ, "出力": 標準出力を書く道 }
// 欄「確かめ」は、書いた見本が含む文の並びで、tests/見本を作る.test.mjs が使う
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import スキル from './スキル.js';
import { numberItems } from './number-preparation-items.mjs';
import { 止まる文 } from './shared/止まる文.mjs';

const [out, ...extra] = process.argv.slice(2);
if (!out || extra.length > 0) {
  console.error(止まる文('見本のフォルダを 1 つだけ渡していない。', 'スキルのフォルダで node ../共通/scripts/見本を作る.mjs "<見本のフォルダ>" の形で、もう一度実行する。'));
  process.exit(2);
}
const skill = process.env.SKILL_DIR = fs.existsSync('SKILL.md') ? process.cwd() : スキル.dir();
const { 手順 } = JSON.parse(fs.readFileSync(path.join(skill, 'scripts/tests/見本/手順.json'), 'utf8'));
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
const FOLDERS = { '<見本>': path.resolve(out), '<一時>': tmp, '<スキル>': skill, '<共通>': path.join(path.dirname(fileURLToPath(import.meta.url)), '..') };
const at = (text) => Object.entries(FOLDERS).reduce((t, [name, dir]) => t.replaceAll(name, dir), text);
const write = (file, text) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text); };
try {
  fs.mkdirSync(FOLDERS['<見本>'], { recursive: true });
  for (const step of 手順) {
    if (step.書く) write(step.書く, step.行 ? `${at(step.行.join('\n'))}\n` : `${JSON.stringify(step.値, null, step.字下げ ? 2 : 0)}\n`);
    else if (step.写す) write(step.先, step.番号 ? `${JSON.stringify(numberItems(JSON.parse(fs.readFileSync(at(step.写す), 'utf8'))), null, 2)}\n` : Object.entries(step.置き換え ?? {}).reduce((t, [from, to]) => t.replaceAll(from, to), fs.readFileSync(at(step.写す), step.置き換え ? 'utf8' : undefined)));
    else if (step.消す) step.消す.forEach((p) => fs.rmSync(at(p)));
    else if (step.作る) step.作る.forEach((p) => fs.mkdirSync(at(p), { recursive: true }));
    else {
      const cwd = step.場所 ? at(step.場所) : skill;
      fs.mkdirSync(cwd, { recursive: true });
      const r = spawnSync(process.execPath, step.動かす.map(at), { cwd, encoding: 'utf8' });
      if (r.status !== 0) {
        console.error(止まる文(`見本を作る途中の ${path.basename(step.動かす[0])} が、終了コード ${r.status} で終わった(${(r.stderr || r.stdout || String(r.error ?? '')).trim()})。`, 'そのスクリプトのテストを流して直してから、もう一度実行する。'));
        process.exitCode = 1;
        break;
      }
      if (step.出力) write(step.出力, r.stdout);
    }
  }
  if (!process.exitCode) console.log(`書いた: ${FOLDERS['<見本>']}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
