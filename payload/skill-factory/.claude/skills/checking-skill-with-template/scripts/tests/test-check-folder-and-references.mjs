#!/usr/bin/env node
// 目的: check-folder-and-references.mjs が、決まりに合うスキルで 0 を、フォルダとリファレンスと assets の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-folder-and-references.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-folder-and-references-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const many = (n) => Array.from({ length: n }, (_, i) => `行 ${i + 1}`).join('\n') + '\n';
const skill = (name, refsTable, files, steps = '') => {
  const d = path.join(tmp, name);
  const all = {
    'SKILL.md': `---\nname: ${name}\n---\n\n# 架空\n\n## 使用するリファレンス\n\n| パス | 章 | 章の種類 | 外に出す理由 | 内容 | 使う step |\n|---|---|---|---|---|---|\n${refsTable}\n\n## phase 1 読み込み\n\n${steps}\n`,
    'guide.html': '<!doctype html>\n',
    'references/全スキル共通の決まり.md': '# 全スキル共通の決まり\n',
    ...files,
  };
  for (const [rel, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true });
    fs.writeFileSync(path.join(d, rel), text);
  }
  return path.join(d, 'SKILL.md');
};
const common = '| `references/全スキル共通の決まり.md` | なし(ファイル全体) | 全スキル共通の決まり | 全スキル共通の決まり | 決まり | すべて |';
try {
  const ok = skill('ok', `${common}\n| \`references/見本.md\` | 見本 | 完成例 | 真似る完成例 | 見本 | 3-1 |`, { 'references/見本.md': many(100), 'assets/型.html': '<p></p>\n', 'assets/guide/用語.html': '<p></p>\n', '.tools/x': '', 'LICENSE': 'MIT\n', 'tests/テスト計画書.md': '#\n' });
  const r0 = run(ok);
  assert.equal(r0.status, 0, `決まりに合うスキルは 0: ${r0.stdout}`);

  const bad = skill('bad', `${common}\n| \`references/短い.md\` | 短い | 判定の基準 | 読まない実行がある資料 | 短い | 3-1 |\n| \`references/理由なし.md\` | 理由なし | 判定の基準 | 便利だから | x | 3-1 |\n| \`references/読まれない.md\` | 読まれない | 判定の基準 | 真似る完成例 | x | なし |`,
    { 'references/短い.md': many(10), 'references/理由なし.md': many(100), 'references/読まれない.md': many(100), 'references/表にない.md': '#\n', 'references/図.html': '<p></p>\n', 'README.md': '#\n' },
    '`assets/型.html` を、ファイルを読むツールで全文読む。');
  const r1 = run(bad);
  assert.equal(r1.status, 1, '外れがあれば 1');
  for (const want of ['行の数が 100 より少ない(10 行)', '4 つの値のどれでもない(便利だから)', 'どの step からも読まれていない', '表に、このファイルの行がない', '.md でないファイル', 'README.md', 'assets/ のファイルを読ませている']) {
    assert.ok(r1.stdout.includes(want), `外れ「${want}」を出す`);
  }
  assert.equal(r1.stdout.trim().split('\n').length, 7, '外れは 7 行');

  const files = (name, extra) => skill(name, common, {}, '') && fs.appendFileSync(path.join(tmp, name, 'SKILL.md'), `\n### 最終出力\n\n| 名前 | 出力の種類 | 見分け方 | 0 件でもよいか |\n|---|---|---|---|\n| 報告書 | ファイル | \`<出力先>/報告書.md\` | いいえ |\n${extra}`);
  files('writes-no-sample', '');
  const r2 = run(path.join(tmp, 'writes-no-sample', 'SKILL.md'));
  assert.equal(r2.status, 1, 'ファイルを出すのに見本を作るコマンドがなければ 1');
  assert.ok(r2.stdout.includes('見本を作るコマンド'));
  files('writes-sample', '\n見本を作るコマンド: `node scripts/make-sample.mjs "<見本のフォルダ>"`\n');
  assert.equal(run(path.join(tmp, 'writes-sample', 'SKILL.md')).status, 0, '見本を作るコマンドが 1 行あれば 0');

  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-folder-and-references.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
