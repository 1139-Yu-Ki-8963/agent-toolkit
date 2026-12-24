#!/usr/bin/env node
// 目的: 直したコピーを検証用のフォルダに写してから、コピーしたskillを題材から消し、題材を戻して控えと突き合わせ、消せなかったコピーを検証の報告に書いて表示する。直したコピーの .md のリンク先と禁止語も調べて報告に書く。消すのは、題材の .claude/skills/ の下の対象のskillごとのフォルダだけで、消せないフォルダは残して続ける
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/計画.json、コピーしたskill、控えの一覧、題材、<検証用のフォルダ>/状態.json と runs/ の下の 採点.json と 出力の一覧.json、assets/ の 検証の報告の型.html と skill-output.css と skill-output-theme.js、references/ の、読み書きする JSON の形のファイルと 状態.つながり.json、写した .md のリンク先のファイルの有無、環境変数 TEXTLINT_JS と TEXTLINT_DIR が指す textlint と禁止語の辞書(あるときだけ)
// 書くもの: <検証用のフォルダ>/直したコピー/ と 状態.json と 検証の報告.html。コピーしたskillのフォルダを消し、戻すコマンドで題材を戻す。標準出力に、消せなかったコピーの行と、検証の報告と状態と直したコピーの「書いたファイル」か「変更なし」の行を出す
// 終了コード: 0 は片付けた(消せないコピーが残ったときを含む)。1 は中止(直したコピーの写しがコピーしたskillと違うか、戻すコマンドが失敗したか、戻したあとの題材が控えと一致しない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { checkCopies } from './documents.mjs';
import { assertPlain, compareBaseline, copiedDir, copyTree, fillArgs, hashFile, itemList, listFiles, loadState, note, runCommand, runRecords, savedLines, saveState, stop, work, writeIfChanged } from './plan.mjs';
import { skipped } from './prompt.mjs';
import { readCss, renderReport } from './report.mjs';

const { plan } = work(process.argv[2]);
const todo = '章 5 の戻すコマンドと控えの一覧を確かめ、題材を初めの状態に戻してください。';
const targets = plan.skills.map((s) => ({ 名前: s.名前, dir: assertPlain(plan.題材, copiedDir(plan, s.名前)) }));
const left = [];
const copies = [];
// 権限や実行環境の保護で削除できないときのエラーの種類。これ以外のエラーは中止にする
const denied = ['EPERM', 'EACCES', 'EROFS', 'EBUSY', 'ENOTEMPTY'];
for (const t of targets) {
  if (!fs.existsSync(t.dir)) continue;
  let to = path.join(plan.検証用のフォルダ, '直したコピー', t.名前);
  for (let n = 2; fs.existsSync(to); n++) to = path.join(plan.検証用のフォルダ, '直したコピー', t.名前 + '-' + n);
  fs.mkdirSync(to, { recursive: true });
  copyTree(t.dir, to);
  note(to + '/', true);
  copies.push(to);
  // 消す前に、写しがコピーしたskillのファイルと同じ中身かを確かめる
  const lost = listFiles(t.dir).filter((rel) => !fs.existsSync(path.join(to, rel)) || hashFile(path.join(to, rel)) !== hashFile(path.join(t.dir, rel)));
  if (lost.length > 0) stop('直したコピーの写しが、コピーしたskillと違う(' + lost.slice(0, 5).join('、') + ')。', '検証用のフォルダに書けることを確かめてから、もう一度依頼する。');
  try {
    fs.rmSync(t.dir, { recursive: true, force: true });
  } catch (e) {
    if (!denied.includes(e.code)) throw e;
    left.push(t.dir);
  }
}
// 検証の報告は片付けの前に書いてあるので、残ったものを入れて書き直す。戻しが失敗しても残るように、戻す前に書く
const state = { ...loadState(plan), 残ったコピー: itemList('パス', left), 直したコピーの確かめ: checkCopies(copies.flatMap((to) => listFiles(to, skipped).map((rel) => ({ 写し: path.join(to, rel), 調べる場所: path.join(to, rel) })))) };
saveState(plan, state);
const report = path.join(plan.検証用のフォルダ, '検証の報告.html');
writeIfChanged(report, renderReport(plan, state, readCss(), runRecords(plan, state)));
const r = runCommand(fillArgs(plan.戻すコマンド, { 題材: plan.題材, 検証用のフォルダ: plan.検証用のフォルダ }), plan.題材);
const remains = left.length > 0 ? '消せなかったコピーしたskill: ' + left.join('、') + '。' : '';
if (r.status !== 0) stop('戻すコマンドが失敗した(終了コード ' + r.status + ')。' + remains, todo);
const diffs = compareBaseline(plan);
if (diffs.length > 0) stop('戻したあとの題材が、初めの状態の控えと一致しない(' + diffs.slice(0, 5).join('、') + ')。' + remains, todo);
// 片付けまで終えた検証の状態は、次の依頼で数えない
saveState(plan, { ...state, 完了: true });
if (left.length > 0) process.stdout.write(['片付けで残ったもの', ...left.map((dir) => '- 消せなかったコピーしたskill: ' + dir), '- 残した理由: 実行環境が削除を許可しなかった', ''].join('\n'));
process.stdout.write(savedLines());
