#!/usr/bin/env node
// 目的: テストが使う、見本のプロジェクトと一時フォルダを作って、終わりに消す部品
// 引数: なし(import して sampleRoot、runScript、write を使う)
// 読むもの: ../make-sample.mjs が読む sample/ のテストの見本
// 書くもの: 環境変数 TMPDIR(なければ /tmp)の下の一時フォルダ(テストの終わりに消す)
// 終了コード: なし(import して使う部品)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ui-alignment-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
export async function sampleRoot(t) {
  const { prepare } = await import('../make-sample.mjs');
  return prepare(tempDir(t));
}
export const runScript = (name, ...args) => { const r = spawnSync(process.execPath, [path.join(SCRIPTS, name), ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
// SKILL.md の step 7-5、8-7、8-8 と同じ呼び方
export const runWritten = (tmp, record = '書いたファイルの記録') => runScript(path.join('../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/check-written.sql', `記録=${path.join(tmp, `${record}.json`)}`, `範囲=${path.join(tmp, '調べる範囲.json')}`);
export const runShowRecheck = (tmp) => runScript(path.join('../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/show-recheck.sql', ...(tmp ? [`記録=${path.join(tmp, '調べ直しの記録.json')}`] : []));
// 判定の確定の決まりを、SKILL.md の step と同じ呼び方で流す。extra は 'step:=指示文' のときだけ付ける
export const runSettle = (tmp, step) => {
  const list = ['--形', '候補=../references/ずれの候補の一覧.schema.json:2'];
  const checks = step ? [] : [1, 2, 3].flatMap((n) => ['--確かめ', `答${n}=../references/判定者の答え.schema.json:決まり/まとめ.sql/形だけ.sql`]);
  const inputs = step ? [`step:=${step}`] : [1, 2, 3].map((n) => `答${n}=${path.join(tmp, `判定者の答え-${n}.json`)}`);
  return runScript(path.join('../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/settle-judgement.sql', ...list, ...checks, '--事実', 'alignment-list.mjs', `tmp:=${tmp}`, `候補=${path.join(tmp, 'ずれの候補の一覧.json')}`, ...inputs);
};
export const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
