#!/usr/bin/env node
// 目的: 形のファイルに合う準備情報を持つ e2e/ のフォルダを、稼働中の URL だけを変えて、一時フォルダに作る部品
// 引数: なし(import して makeE2e を使う)
// 読むもの: ./preparation-sample/準備情報.json
// 書くもの: 引数で渡したフォルダの info/準備情報.json
// 終了コード: なし(import して使う部品)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'preparation-sample', '準備情報.json');

export function makeE2e(dir, runningUrl) {
  const info = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  info.categories.環境.shape.runningUrl.value = runningUrl;
  fs.mkdirSync(path.join(dir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'info', '準備情報.json'), JSON.stringify(info));
  return dir;
}
