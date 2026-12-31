#!/usr/bin/env node
// 目的: 架空の値を 直しを書く.mjs に渡して、直しの報告の見本と、直さないと決めた崩れの一覧の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"
// 読むもの: なし(直しを書く.mjs を子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/直しの報告.txt と 直さないと決めた崩れの一覧.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は 直しを書く.mjs が失敗した。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const out = process.argv[2];
if (!out || process.argv.length !== 3) { console.error(止まる文('make-sample.mjs の引数が、見本のフォルダ 1 つでない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。')); process.exit(2); }
const PROJECT = '/work/my-app', PRINT = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const human = [
  { number: 3, name: '直すところ 3', problem: '役職が隣の行と重なる', reason: '直し方の案が DESIGN.md の決まりと両立しない(決まり: 「一覧の役職の行の高さは、26px に固定する。」。高さを最小の高さに変えると、固定でなくなる)', candidates: '直し方の案: 役職の行の高さを、最小の高さにする' },
  { number: 5, name: '決めてほしいこと 1', problem: '役職がない会員に「null」と出る', reason: '見せ方の候補が選ばれていない', candidates: '役職の行を省く、「未登録」と出す。勧める候補: 役職の行を省く。' },
];
const skip = { number: 4, reason: '名前は 1 行で切る決まりのため', fingerprint: PRINT, kind: '切れる', problem: '会員の名前の後ろが切れる' };
const values = {
  選んだ指摘: { list: `${PROJECT}/e2e/reports/会員の一覧.崩れの指摘の一覧.json`, project: PROJECT, part: '会員の一覧', design: `${PROJECT}/DESIGN.md`, fix: [1, 2, 3], skip: [skip], human: [human[1]], left: [], embedded: [] },
  人が決める件: human,
  直しの案: { folder: `${PROJECT}/e2e/reports`, project: PROJECT, unresolved: [], skip: [4], looks: { 1: '会社名の全文が出る', 2: '頭文字が 1 文字で出る' }, files: [{ path: `${PROJECT}/src/members.css`, file: 'src/members.css', guessed: false, status: '書く', edits: '/tmp/直しの組-1.json', fixes: [{ number: 1, line: 24, change: '会社名を折り返す' }] }, { path: `${PROJECT}/src/avatar.js`, file: 'src/avatar.js', guessed: false, status: '書く', edits: '/tmp/直しの組-2.json', fixes: [{ number: 2, line: 8, change: '頭文字を、見た目の 1 文字で切り出す' }] }] },
  写真の一覧: { 確かめる: true, 理由: null, 画面のパス: ['/members'], 反映の方法: null, 証跡のフォルダ: `${PROJECT}/e2e/reports/作業の前後/2026-12-26-1030`, 画面: [{ 画面のパス: '/members', 幅: 1280, 利用者: 'staff', 前の写真: '/work/前.png', 後の写真: '/work/後.png', 画面の結果: '変わらない', 幅の結果: '変わらない', 比べられない理由: null }], 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: `${PROJECT}/e2e/reports/作業の前後/2026-12-26-1030/作業の前後.html`, 戻したあとの記録: null },
  写真の判定: { 判定: [{ 画面のパス: '/members', 幅: 1280, 比べた所: '会員の一覧の行の高さと、頭文字の位置', 判定: '直したあとの見た目のとおり', 理由: 'ふだんの会員の行が、直す前と同じ位置と大きさで出ている', 指摘の番号: [1, 2] }] },
};
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-breakage-sample-'));
try {
  for (const [name, v] of Object.entries(values)) fs.writeFileSync(path.join(tmp, `${name}.json`), JSON.stringify(v));
  const r = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), '../../共通/scripts/直しを書く.mjs'), '崩れ', '報告', tmp, '--checks', JSON.stringify([{ command: 'npm run build', code: 0 }])], { encoding: 'utf8' });
  if (r.status !== 0) { process.stderr.write(r.stderr); process.exitCode = 1; } else {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, '直しの報告.txt'), r.stdout);
    // 決めた日は、見本を作り直しても同じ中身になるように、決まった日付にする
    fs.writeFileSync(path.join(out, '直さないと決めた崩れの一覧.txt'), JSON.stringify({ 記録: [{ 部品の名前: '会員の一覧', 種類: skip.kind, 問題: skip.problem, 理由: skip.reason, 指紋: PRINT, 決めた日: '2026-12-26' }] }, null, 2) + '\n');
  }
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
