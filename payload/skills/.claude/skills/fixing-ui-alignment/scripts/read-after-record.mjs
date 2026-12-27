#!/usr/bin/env node
// 目的: 直したあとの画面の記録を link-screen-record.mjs の「後の結果」で読み取り、ファイルを元に戻したあとの記録だったかを、別の終了コードで知らせる
// 引数: "<一時フォルダのパス>" [--stopped "<中止の理由>"]
// 読むもの: <一時フォルダのパス>/写真の一覧.json と、部品の link-screen-record.mjs(子のプロセスで実行する)が読むファイル
// 書くもの: <一時フォルダのパス>/写真の一覧.json(link-screen-record.mjs が書く)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0、2、5、6、7 は link-screen-record.mjs の「後の結果」と同じ。8 は、ファイルを元に戻したあとの記録を読んだ(写真の判定に戻らない)
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { onUnexpected, readChecked, stop } from './checked-json.js';

onUnexpected('read-after-record.mjs');
const [tmp, ...rest] = process.argv.slice(2);
if (!tmp || (rest.length !== 0 && (rest.length !== 2 || rest[0] !== '--stopped' || !rest[1]))) stop(2, 'read-after-record.mjs の引数の形が違う。', 'node "<SKILL.md があるフォルダ>/scripts/read-after-record.mjs" "<一時フォルダのパス>" [--stopped "<中止の理由>"] の形で、もう一度実行する。');
const reverted = readChecked(path.join(tmp, '写真の一覧.json'), '写真の一覧', { next: 'もう一度依頼する。' }).元に戻したファイル.length > 0;
const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'link-screen-record.mjs'), '後の結果', tmp, ...rest], { encoding: 'utf8' });
process.stdout.write(r.stdout ?? '');
process.stderr.write(r.stderr ?? '');
if (r.status === 0 && reverted) stop(8, '元に戻したあとの画面の記録を読んだ。', '直しの報告に進むので、することはない。');
process.exit(r.status ?? 2);
