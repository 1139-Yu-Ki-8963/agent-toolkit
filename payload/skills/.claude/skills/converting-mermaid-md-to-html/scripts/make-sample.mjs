#!/usr/bin/env node
// 目的: 架空の md(サンプル商店の注文の流れ)から、変換のフォルダのうち、設定ファイル 6 本と md のコピーを見本として作る。Relearn の取得と hugo の実行は行わない
// 引数: "<見本のフォルダ>"
// 読むもの: assets/ の hugo.toml と theme-sekkei.css と start.html と custom-header.html、<見本のフォルダ>/注文の流れ.md(先に書く)
// 書くもの: <見本のフォルダ>/注文の流れ.md と、<見本のフォルダ>/注文の流れ-html/ の下の設定ファイル 6 本と content/_index.md
// 終了コード: 0 は書いた。2 は引数の誤り。5 は <見本のフォルダ>/注文の流れ-html がすでにある。6 はフォルダか見本の md を書けない。8 は設定ファイルを書けない。9 は md のコピーの失敗
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyMarkdown, createFolders, writeSettings } from './build-site.mjs';
import { StopError, reportStop, resolveInput } from './resolve-input.mjs';

export const SAMPLE_MD = `# 注文の流れ

サンプル商店が、注文を受けてから品物を送るまでの流れです。

\`\`\`mermaid
flowchart LR
  A[注文を受ける] --> B{在庫があるか}
  B -->|ある| C[品物を送る]
  B -->|ない| D[取り寄せる]
  D --> C
\`\`\`
`;

export function makeSample(dir) {
  const md = path.join(dir, '注文の流れ.md');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(md, SAMPLE_MD);
  } catch (e) {
    throw new StopError(6, `見本の md を書けない。${e.message}。`, `${dir} に書けるかを確かめてから、もう一度実行する。`);
  }
  const input = resolveInput(md, path.join(dir, '注文の流れ-html'));
  createFolders(input['出力先のフォルダ']);
  writeSettings(input['出力先のフォルダ'], input.題名);
  copyMarkdown(input['md ファイルのパス'], input['出力先のフォルダ']);
}

function main(argv) {
  try {
    if (argv.length !== 1 || argv[0] === '') throw new StopError(2, '引数の数か形が違う。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形にしてから、もう一度実行する。');
    makeSample(argv[0]);
    return 0;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
