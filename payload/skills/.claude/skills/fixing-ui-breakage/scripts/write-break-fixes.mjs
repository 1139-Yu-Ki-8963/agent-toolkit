#!/usr/bin/env node
// 目的: 承認を得た直しだけを、画面のファイルに書く。承認のあとにファイルか直しの組が変わっていれば、1 つも書かない。書く前のファイルを、崩れたときに元に戻せるように一時フォルダに写す
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json、承認する直し.json、直しの組-<連番>.json、直すファイル。部品の apply-fixes.js(子のプロセスで実行する)
// 書くもの: 直しの案の「書く」のファイル、<一時フォルダのパス>/元のファイル/ と 元のファイルの一覧.json。標準出力に「書いた: <パス>」の行
// 終了コード: 0 はすべて書いた(0 件を含む)。1 は承認のあとに中身が変わったか、書けないファイルがある。2 は引数か読む JSON の誤りか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shaOf } from './build-fix-plan.mjs';
import { onUnexpected, readChecked, stop, writeBytes, writeChecked } from './checked-json.js';

onUnexpected('write-break-fixes.mjs');
const tmp = process.argv[2];
if (!tmp || process.argv.length !== 3) stop(2, 'write-break-fixes.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/write-break-fixes.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
const AGAIN = { next: '直す番号を書いて、もう一度依頼する。' };
const draft = readChecked(path.join(tmp, '直しの案.json'), '直しの案', AGAIN);
const approved = new Map(readChecked(path.join(tmp, '承認する直し.json'), '承認する直し', AGAIN).map((x) => [x.path, x]));
const targets = draft.files.filter((f) => f.status === '書く');
for (const f of targets) {
  const a = approved.get(f.path);
  if (!a || !fs.existsSync(f.path) || shaOf(f.path) !== a.before || shaOf(f.edits) !== a.edits) stop(1, `承認のあとに、${f.path} か、その直しの中身が変わった(それまでに書いたファイル: なし)。`, AGAIN.next);
}
const backups = targets.map((f, i) => ({ path: f.path, backup: path.join(tmp, '元のファイル', String(i + 1)) }));
if (backups.length) {
  fs.mkdirSync(path.join(tmp, '元のファイル'), { recursive: true });
  for (const b of backups) writeBytes(b.backup, fs.readFileSync(b.path));
  writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
}
const written = [];
for (const f of targets) {
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'apply-fixes.js'), f.path, f.edits, '--write'], { encoding: 'utf8' });
  if (r.status !== 0) stop(1, `${f.path} を書けない(それまでに書いたファイル: ${written.join('、') || 'なし'})。`, 'ファイルの権限を確かめてから、もう一度依頼する。', r.stderr.split('\n').filter(Boolean));
  written.push(f.path);
  // 元に戻す処理が、あとで人が直した中身を消さないように、書いた直後の中身のハッシュを残す
  backups.find((b) => b.path === f.path).written = shaOf(f.path);
  writeChecked(path.join(tmp, '元のファイルの一覧.json'), backups, '元のファイルの一覧');
  console.log(`書いた: ${f.path}`);
}
