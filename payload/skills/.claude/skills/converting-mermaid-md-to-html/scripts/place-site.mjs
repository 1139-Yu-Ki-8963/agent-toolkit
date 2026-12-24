#!/usr/bin/env node
// 目的: 変換の下書きのうち、設定ファイル 6 本と Hugo のビルドのロックのほかのすべてを、中身が同じファイルを飛ばして出力先のフォルダに写す。中身が違うファイルが既にあれば、--yes があるときだけ上書きする
// 引数: "<変換の下書きのフォルダ>" "<出力先のフォルダ>" [--yes](上書きしてよいときだけ付ける)
// 読むもの: <変換の下書きのフォルダ> の下のすべてのファイルと、<出力先のフォルダ> の下の同じパスのファイル
// 書くもの: <出力先のフォルダ> の下の content/、themes/、public/ と、assets/ と layouts/ のフォルダ(終了コード 4 のときは、どこにも書かず、上書きするパスの一覧を標準出力に出す)
// 終了コード: 0 は写した。2 は引数の誤り。3 は写すファイルがすべて同じ中身で、1 つも写さなかった。4 は --yes がなく、上書きするファイルがある。5 は書けない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listEntries, sameFile, writtenByTool } from './compare-site.mjs';
import { StopError, reportStop, shownPath } from './resolve-input.mjs';

// 写したファイルの数と、上書きの許可がないために止めたパスの一覧を返す。一覧が空でないときは、何も書いていない。
export function placeSite(draft, out, overwrite) {
  try {
    // ファイルを書くツールで書くものは写さない。書き損じは、あとの確かめが見つける。
    const written = writtenByTool(draft);
    const entries = listEntries(draft).filter((e) => !written.includes(e.rel));
    const differ = entries.filter((e) => !e.folder && fs.existsSync(path.join(out, e.rel)) && !sameFile(path.join(draft, e.rel), path.join(out, e.rel))).map((e) => e.rel);
    if (differ.length > 0 && !overwrite) return { copied: 0, blocked: differ.map((rel) => shownPath(path.join(out, rel))) };
    let copied = 0;
    for (const { rel, folder } of entries) {
      const [from, to] = [path.join(draft, rel), path.join(out, rel)];
      if (folder) fs.mkdirSync(to, { recursive: true });
      else if (!fs.existsSync(to) || differ.includes(rel)) {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        copied += 1;
      }
    }
    return { copied, blocked: [] };
  } catch (e) {
    throw new StopError(5, `${out} に変換のフォルダの中身を書けない。${e.message}。`, `${out} の権限を確かめてから、もう一度実行する。`);
  }
}

function main(argv) {
  try {
    const [draft, out, flag] = argv;
    if (!draft || !out || argv.length > 3 || (argv.length === 3 && flag !== '--yes')) throw new StopError(2, '引数の数か形が違う。', 'node scripts/place-site.mjs "<変換の下書きのフォルダ>" "<出力先のフォルダ>" [--yes] の形にしてから、もう一度実行する。');
    const { copied, blocked } = placeSite(draft, out, flag === '--yes');
    for (const p of blocked) console.log(p);
    if (blocked.length > 0) return 4;
    return copied > 0 ? 0 : 3;
  } catch (e) {
    return reportStop(e);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
