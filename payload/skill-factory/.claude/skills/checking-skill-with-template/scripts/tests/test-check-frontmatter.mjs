#!/usr/bin/env node
// 目的: check-frontmatter.mjs が、決まりに合うフロントマターで 0 を、name、description、キー、字下げ、山かっこ、compatibility、metadata の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
// 引数: なし
// 読むもの: なし(架空のスキルを一時フォルダに書いて使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-frontmatter.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-frontmatter-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const DESC = 'ログのファイルを要約して表にする。発動する場面は、ログを要約したいとき。発動しない場面は、ログを消すこと。';
const put = (folder, front) => {
  const p = path.join(tmp, folder, 'SKILL.md');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${front}\n# 架空\n`);
  return p;
};
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
try {
  const ok = put('summarizing-logs', `---\nname: summarizing-logs\ndescription: ${DESC}\ncompatibility: node 20 以上\nmetadata:\n  version: "1.2.3"\n  author: 架空の書き手\n---`);
  const r0 = run(ok);
  assert.equal(r0.status, 0, `決まりに合えば 0: ${r0.stdout}`);
  const folded = put('reading-notes', `---\nname: reading-notes\ndescription: >\n  メモを読んで要点を出す。\n  発動する場面は、メモの要点を知りたいとき。\n---`);
  assert.equal(run(folded).status, 0, '「>」で折り返した description も読む');

  const cases = [
    ['no-front', '# 架空', 'フロントマターがない'],
    ['Bad--Name', `---\nname: Bad--Name\ndescription: ${DESC}\n---`, 'ハイフンを 2 つ続けない'],
    ['other-name', `---\nname: summarizing-logs\ndescription: ${DESC}\n---`, 'フォルダの名前「other-name」と違う'],
    ['claude-notes', `---\nname: claude-notes\ndescription: ${DESC}\n---`, '語「anthropic」か「claude」を含む'],
    ['checking-helper', `---\nname: checking-helper\ndescription: ${DESC}\n---`, '最初の語のあとに'],
    ['short-desc', '---\nname: short-desc\ndescription: 短い。\n---', '20 字より短い'],
    ['no-trigger', '---\nname: no-trigger\ndescription: ログを要約して表にするスキルで、架空の例を使う。\n---', '「発動する場面は」で始まる文を持たない'],
    ['you-word', `---\nname: you-word\ndescription: あなたの${DESC}\n---`, '語「あなた」を持つ'],
    ['long-file', `---\nname: long-file\ndescription: ${'ファイルを読む。'.repeat(14)}発動する場面は、読みたいとき。\n---`, '「発動しない場面は」で始まる文を持たない'],
    ['tag-desc', `---\nname: tag-desc\ndescription: <スキルのフォルダ> を読む。${DESC}\n---`, '山かっこの語句'],
    ['dup-key', `---\nname: dup-key\nname: dup-key\ndescription: ${DESC}\n---`, 'キー「name」が 2 つある'],
    ['globs-key', `---\nname: globs-key\ndescription: ${DESC}\nglobs: x\n---`, 'キー「globs」がある'],
    ['tab-indent', `---\nname: tab-indent\ndescription: ${DESC}\nmetadata:\n\tversion: "1.0.0"\n---`, '字下げにタブがある'],
    ['bad-version', `---\nname: bad-version\ndescription: ${DESC}\nmetadata:\n  version: 1.0\n---`, 'metadata.version の値'],
    ['long-compat', `---\nname: long-compat\ndescription: ${DESC}\ncompatibility: ${'x'.repeat(501)}\n---`, 'compatibility の値'],
  ];
  for (const [folder, front, want] of cases) {
    const r = run(put(folder, front));
    assert.equal(r.status, 1, `${folder} は 1`);
    assert.ok(r.stdout.includes(want), `${folder} は「${want}」を出す: ${r.stdout}`);
  }
  assert.equal(rows(run(path.join(tmp, 'no-trigger', 'SKILL.md'))).length, 1, '外れた行だけを出す');
  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-frontmatter.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-frontmatter.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
