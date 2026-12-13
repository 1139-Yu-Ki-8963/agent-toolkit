#!/usr/bin/env node
// 目的: テストの架空の入力(scripts/tests/sample/ のルールの文書 2 つと、DESIGN.md の下書きと入れなかった決まり)で read-rule-document.js を流し、強さの語を持つ行がすべて引用にあることを確かめてから、結果のフォルダと DESIGN.md の見本を書く(見本を作るコマンド)。日時と乱数を持たない
// 引数: "<見本のフォルダ>"
// 読むもの: scripts/tests/sample/ の button.md、color.md、DESIGN.mdの下書き.md、DESIGN.mdに入れなかった決まり.md、read-rule-document.js の出力(子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/design-md-results/2026-12-04-1030/ の .gitignore、DESIGN.mdの下書き.md、DESIGN.mdに入れなかった決まり.md と、<見本のフォルダ>/DESIGN.md。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は見本を書いた。1 は見本の下書きが、ルールの文書の強さの語を持つ行を引用に持たない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = path.join(HERE, 'tests', 'sample');
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const out = process.argv[2];
if (!out || process.argv.length > 3) stop(2, '見本のフォルダが渡されていない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。');
const draft = path.join(SAMPLE, 'DESIGN.mdの下書き.md');
const excluded = path.join(SAMPLE, 'DESIGN.mdに入れなかった決まり.md');
const r = spawnSync(process.execPath, [path.join(HERE, 'read-rule-document.js'), path.join(SAMPLE, 'button.md'), path.join(SAMPLE, 'color.md'), '--fallback', '見本', '--draft', draft, '--excluded', excluded], { encoding: 'utf8' });
if (r.status !== 0) stop(1, `見本の下書きが、ルールの文書の強さの語を持つ行を引用に持たない(${(r.stdout || r.stderr).split('\n')[0]})。`, 'scripts/tests/sample/ の下書きの出典の引用を直してから、もう一度実行する。');
const result = path.join(out, 'design-md-results', '2026-12-04-1030');
fs.mkdirSync(result, { recursive: true });
fs.writeFileSync(path.join(result, '.gitignore'), '*\n');
fs.copyFileSync(draft, path.join(result, 'DESIGN.mdの下書き.md'));
fs.copyFileSync(excluded, path.join(result, 'DESIGN.mdに入れなかった決まり.md'));
// 承認を得た下書きを、そのままプロジェクトの直下に書くので、DESIGN.md は下書きと同じ中身にする。
fs.copyFileSync(draft, path.join(out, 'DESIGN.md'));
