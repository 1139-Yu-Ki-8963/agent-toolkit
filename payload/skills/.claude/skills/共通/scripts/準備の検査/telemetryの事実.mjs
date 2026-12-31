// 目的: 準備の検査/まとめ.sql/telemetry.sql に、e2e の telemetry を動かした終了コードと、標準出力の字を渡す
// 引数: なし
// 読むもの: カレントの e2e のフォルダの .config/e2e/telemetry.json、lib/run-e2e.mjs
// 書くもの: なし
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

export default () => {
  // 設定を読めないことは、決まりが知らせる
  try { JSON.parse(fs.readFileSync('.config/e2e/telemetry.json', 'utf8')); } catch { return {}; }
  const r = spawnSync(process.execPath, ['lib/run-e2e.mjs', 'telemetry'], { encoding: 'utf8' });
  return { 実行: { 終了: r.status, 出力: (r.stdout ?? '').replaceAll('\0', '\uFFFD') } };
};
