#!/usr/bin/env node
// 目的: テストが、SKILL.md の決める step と同じコマンドの形で 確かめる.mjs を実行し、終了コードと、外れの行と理由の行の字を返す部品
// 引数: なし(関数 decide を import して使う)
// 読むもの: references の決まりと形、渡された JSON、あれば 手順の進め方の値.json
// 書くもの: なし
// 終了コード: なし(import して使う)
// このスキルのテストで使うスクリプト
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SCHEMAS = { running: '起動済みの環境の使い方の答え', find: '利用者の確かめ方', add: '追加する利用者とデータの決定', rows: 'ログインが書く表の決定', prep: '準備のファイルの決定', move: '前の版の data.ts の移し方', browsers: 'ブラウザの置き場', trial: '実行の方法の確認の決定', status: '準備の確かめの結果の決定' };

export function decide(kind, repo, jsonPath, draft) {
  const args = [path.join(SKILL, '../共通/scripts/shared/確かめる.mjs'), path.join(SKILL, `references/決めた結果/まとめ.sql/${kind}.sql`), '--形', `結果=${path.join(SKILL, 'references', `${SCHEMAS[kind]}.schema.json`)}`, `リポジトリ:=${repo}`, `結果=${jsonPath}`];
  if (draft) args.push(`下書き=${draft}`);
  if (kind === 'rows') {
    const values = path.join(path.dirname(jsonPath), '手順の進め方の値.json');
    if (fs.existsSync(values)) args.push(`値=${values}`);
  }
  if (kind === 'find' || kind === 'add') args.push('利用者を調べる:=はい', `スキルのフォルダ:=${SKILL}`);
  args.push('--読めない終了', '2', '--BOMを残す');
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  let out = null;
  try { out = JSON.parse(r.stdout); } catch { return { status: r.status, stderr: r.stderr }; }
  const lines = [...(out.問題 ?? []).map((p) => `${p.場所}: ${p.理由}(直し方: ${p.直し方})`), ...(out.知らせ ?? [])];
  return { status: r.status, stderr: lines.map((l) => `${l}\n`).join('') + r.stderr };
}
