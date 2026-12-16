#!/usr/bin/env node
// 目的: テストの架空の入力(架空のスキル summarizing-logs と、ユーザーの依頼の一覧から作った仕分けの結果と直しの記録)で apply-fixes.mjs を流し、書く中身を見本のスキルのファイルに写して(スキルの step 4-6 でファイルを書くツールが行う書き込みの代わり)、最終出力の見本(直したスキルのファイル)を書く。guide.html の章「skill出力の見本」に使う
// 引数: "<見本のフォルダ>"
// 読むもの: なし(架空の入力は、このスクリプトの中に持つ)。apply-fixes.mjs が一時フォルダに書いた書く中身のファイル
// 書くもの: <見本のフォルダ>/skills/summarizing-logs/SKILL.md と references/ログの要約の決まり.md。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書いた。1 は apply-fixes.mjs が 0 でない終了コードで終わった。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [out] = process.argv.slice(2);
if (!out) {
  process.stderr.write('呼び出しの誤り: node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。\n');
  process.exit(2);
}
const skill = path.join(out, 'skills', 'summarizing-logs');
fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
fs.writeFileSync(path.join(skill, 'SKILL.md'), [
  '---', 'name: summarizing-logs', 'description: ログファイルを読み、エラーと警告を抜き出して、要約をチャットに表示する。発動する場面は、ログファイル 1 本の中身をその場で調べるとき。', '---', '',
  '# ログの要約', '', '## できないこと', '', '- 扱わない依頼: ログファイルを書き換える依頼', '- 扱えない入力: なし', '',
].join('\n'));
fs.writeFileSync(path.join(skill, 'references', 'ログの要約の決まり.md'), ['# ログの要約の決まり', '', '## 数える行', '', '実行者は、ERROR を含む行を数える。', ''].join('\n'));

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fixing-skill-sample-'));
try {
  fs.writeFileSync(path.join(tmp, '仕分けの結果.json'), JSON.stringify({
    出どころの種類: 'ユーザーの依頼の一覧',
    指摘: [
      { 番号: '1', 合否: 'なし', 種類: 'ユーザーの依頼', 起きたこと: '扱わない依頼が、1 件だけで、2 本以上のログの依頼を挙げていない', 直す理由: '2 本以上のログファイルをまとめて要約する依頼を、扱わない依頼に追加する', 変わる動き: 'なし', 添える値: 'なし' },
      { 番号: '2', 合否: 'なし', 種類: 'ユーザーの依頼', 起きたこと: '警告の行を数えていない', 直す理由: 'WARN を含む行も数える', 変わる動き: '5 チャットに出す表示の中身', 添える値: 'なし' },
    ],
  }, null, 2));
  fs.writeFileSync(path.join(tmp, '直しの記録.json'), JSON.stringify({
    直し: [
      { 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '- 扱わない依頼: ログファイルを書き換える依頼', 後の文: '- 扱わない依頼: ログファイルを書き換える依頼、2 本以上のログファイルをまとめて要約する依頼', '直した step の番号': '2-1', 'step の変更': 'なし' },
      { 指摘の番号: '2', ファイル: 'references/ログの要約の決まり.md', 前の文: '実行者は、ERROR を含む行を数える。', 後の文: '実行者は、ERROR を含む行と WARN を含む行を数える。', '直した step の番号': '3-1', 'step の変更': 'なし' },
    ],
  }, null, 2));
  const r = spawnSync(process.execPath, [path.join(here, 'apply-fixes.mjs'), tmp, skill, '--承認', 'すべて'], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(r.stderr);
    process.exitCode = 1;
  } else {
    // 見本のフォルダは守る対象のファイルでないので、step 4-6 の書き込みの代わりに、書く中身をこのスクリプトが写す
    for (const m of r.stdout.matchAll(/^書くファイル: (.+) → (.+)$/gm)) fs.copyFileSync(m[1], m[2]);
    process.stdout.write(`書いた: ${skill}\n`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
