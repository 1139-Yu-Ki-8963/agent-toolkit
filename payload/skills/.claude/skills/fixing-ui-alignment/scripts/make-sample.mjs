#!/usr/bin/env node
// 目的: 架空の値を 直しを書く.mjs に渡して、直しの報告の見本と、直さないと決めたずれの一覧の見本を書く(見本を作るコマンド)
// 引数: "<見本のフォルダ>"
// 読むもの: 決まり/まとめ.sql/見本の子の終了.sql(直しを書く.mjs は子のプロセスで実行する)
// 書くもの: <見本のフォルダ>/直しの報告.txt、直しの報告-写真なし.txt、直しの報告-0件.txt、直しの報告-元に戻した.txt、直しの報告-写真で決まらない.txt、直しの報告-一部だけ確かめた.txt、直さないと決めたずれの一覧.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は 直しを書く.mjs が失敗した。2 は引数の誤り
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const out = process.argv[2];
if (!out || process.argv.length !== 3) { console.error(止まる文('make-sample.mjs の引数が、見本のフォルダ 1 つでない。', 'node scripts/make-sample.mjs "<見本のフォルダ>" の形で、もう一度実行する。')); process.exit(2); }
const PROJECT = '/work/my-app', SCREEN = '/orders', CSS = 'src/orders.css', RECORD = `${PROJECT}/e2e/reports/作業の前後/2026-12-26-1030`;
const PRINT = 'a1b2c3d4e5f60718'.repeat(4);
const human = [{ number: 2, name: '「状態」の上下の中心(帯)', problem: '「状態」の上下の中心が、線から下へ 4px ずれている', reason: '文字の大きさを変えないと、上下の中心がそろわない', candidates: '文字の大きさを 14px にする、今のまま残す' }];
const skip = { number: 4, reason: '見出しの下げは意図したもの', fingerprint: PRINT, name: '「メニュー」の左端(行の始まり)' };
const item = (number, name, group, line) => ({ number, name, problem: `${name}が、線からずれている`, kind: line ? '決めてほしい線' : 'ずれ', weight: line ? '決める' : '見て分かる', how: '余白をほかの項目と同じ値にする', element: '.item', container: '.toolbar', group, opened: null, expected: '項目が同じ線に乗る', line, places: [], url: SCREEN });
const base = {
  選んだ指摘: { list: `${PROJECT}/e2e/reports/orders.整列の指摘の一覧.json`, project: PROJECT, screen: SCREEN, design: null, fix: [1, 2, 5], skip: [skip], human: [], left: [] },
  選んだ指摘の中身: [item(1, '「新しい受注」の上下の中心(帯)', '帯', null), item(5, '「金額」の右端(3 列目)', '3 列目', { plan: 2, label: '容器の右端から 12px' })],
  人が決める件: human,
  直しの案: { folder: `${PROJECT}/e2e/reports`, project: PROJECT, unresolved: [], skip: [4], same_look: false, looks: { 1: '「新しい受注」が、ほかのボタンと同じ高さに並ぶ', 5: '3 列目の右端が、容器の右端から 12px の線に乗る' }, files: [{ path: `${PROJECT}/${CSS}`, file: CSS, guessed: false, status: '書く', edits: '/tmp/直しの組-1.json', fixes: [{ number: 1, line: 24, change: 'top の指定を消した' }, { number: 5, line: 41, change: '右の余白を 16px から 12px にした' }] }] },
};
const list = { 確かめる: true, 理由: null, 画面のパス: [SCREEN], 反映の方法: null, 証跡のフォルダ: RECORD, 画面: [{ 画面のパス: SCREEN, 幅: 1440, 利用者: 'staff', 前の写真: '/work/前.png', 後の写真: '/work/後.png', 画面の結果: '変わった', 幅の結果: '変わった', 比べられない理由: null }], 開けなかった画面: [], 直したあとに開けなかった画面: [], 反映されていない疑い: false, 後を頼んだ回数: 1, 頼む前の後の番号: 0, 写真で確かめない番号: [], 元に戻した番号: [], 元に戻したファイル: [], レポート: `${RECORD}/後-1/作業の前後のレポート.html`, 戻したあとの記録: null };
const seen = { 判定: [{ 画面のパス: SCREEN, 幅: 1440, 比べた所: 'ボタンの並びと、一覧の 3 列目', 判定: '直したあとの見た目のとおり', 理由: 'ボタンが同じ高さに並び、ほかの項目は前と同じ位置にある', 指摘の番号: [1, 5] }] };
const reports = {
  '直しの報告.txt': { ...base, 写真の一覧: list, 写真の判定: seen },
  '直しの報告-写真なし.txt': { ...base, 写真の一覧: { ...list, 確かめる: false, 理由: `${PROJECT}/e2e に lib/run-e2e.mjs か e2e.config.ts がない(e2e/ の仕組みがない)`, 証跡のフォルダ: null, 画面: [], 後を頼んだ回数: 0, レポート: null } },
  '直しの報告-0件.txt': { ...base, 直しの案: { ...base.直しの案, files: [], looks: {} } },
  '直しの報告-写真で決まらない.txt': { ...base, 写真の一覧: list, 写真の判定: { 判定: [{ ...seen.判定[0], 判定: '決まらない', 理由: '読み込み中の表示が残り、一覧の 3 列目が見えない' }] } },
  '直しの報告-一部だけ確かめた.txt': { ...base, 写真の一覧: { ...list, 開けなかった画面: [{ 画面のパス: '/orders/new', 理由: '直す前に開けなかった(ログインの画面に移った)' }] }, 写真の判定: seen },
  '直しの報告-元に戻した.txt': { ...base, 写真の一覧: { ...list, 元に戻した番号: [1, 5], 元に戻したファイル: [CSS], 戻したあとの記録: { レポート: `${RECORD}/後-2/作業の前後のレポート.html`, 理由: null, 開けない画面: [] } }, 写真の判定: { 判定: [{ ...seen.判定[0], 判定: '崩れている', 理由: '頼まれていない「絞り込み」の欄が、下へ 8px 動いた' }] } },
};
const HERE = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(out, { recursive: true });
for (const [name, values] of Object.entries(reports)) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-ui-alignment-sample-'));
  try {
    for (const [k, v] of Object.entries(values)) fs.writeFileSync(path.join(tmp, `${k}.json`), JSON.stringify(v));
    const r = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/直しを書く.mjs'), '整列', '報告', tmp, '--checks', JSON.stringify([{ command: 'npm run build', code: 0 }])], { encoding: 'utf8' });
    // 見本を書くかと終了コードは、決まり/まとめ.sql/見本の子の終了.sql が決める
    const a = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/見本の子の終了.sql'), inputs: { 終了コード: { 値: String(r.status) } } }).出す物.答え;
    if (a.書く) fs.writeFileSync(path.join(out, name), r.stdout); else { process.stderr.write(r.stderr); process.exitCode = a.終了; }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// 決めた日は、見本を作り直しても同じ中身になるように、決まった日付にする
fs.writeFileSync(path.join(out, '直さないと決めたずれの一覧.txt'), `${JSON.stringify({ 記録: [{ 番号: 'A001', 識別: crypto.createHash('sha256').update(`${SCREEN}\n${PRINT}`).digest('hex'), 画面のパス: SCREEN, 指紋: PRINT, 呼び名: skip.name, 理由: skip.reason, 決めた日: '2026-12-26' }] }, null, 2)}\n`);
