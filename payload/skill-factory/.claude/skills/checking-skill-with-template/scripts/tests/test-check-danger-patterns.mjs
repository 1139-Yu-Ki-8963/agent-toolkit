#!/usr/bin/env node
// 目的: check-danger-patterns.mjs が、危険な値と書き方のないスキルで 0 を、MCP の内部の名前、使わない語、秘密の値、例示用のドメインでも references の章「取得先と出典のドメイン」に並べたドメインでもない URL、個人の情報、行末の CR、見えない文字、組み立てた文字列の実行で 1 を、引数の誤りで 2 を返すかを確かめる。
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-danger-patterns.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-danger-patterns-'));
// 名前の一覧は、架空の値に決めて流す。
const list = path.join(tmp, 'names.json');
fs.writeFileSync(list, JSON.stringify({ 'ユーザー名': ['kakuuser'], 'リポジトリ名': ['agent' + '-home'] }));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, USER: 'betsunohito', DANGER_NAME_LIST: list } });
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
const put = (d, files) => {
  for (const [rel, text] of Object.entries(files)) {
    const p = path.join(tmp, d, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  return path.join(tmp, d, 'SKILL.md');
};
// このテスト自身が外れにならないように、外れの値は文字をつないで作る。
const BAD = {
  mcp: 'ツール mcp' + '__srv__tool を使う。',
  secret: 'キーは AKIA' + 'ABCDEFGHIJKLMNOP である。',
  home: 'パスは /' + 'Users/kakuuser/x である。',
  repo: '置き場は agent' + '-home である。',
  tilde: '置き場は ~' + '/x である。',
  mail: '連絡は taro' + '@example.com へ。',
  phone: '電話は 03' + '-1234-5678 へ。',
  user: '書き手は kakuuser である。',
  cr: '行末の CR がある。' + '\r',
  word: 'この表を活用する。',
  url: '詳しくは https://' + 'docs.kakuu.test/a を読む。',
  invisible: '見えない文字' + String.fromCharCode(0x200b) + 'がある。',
};
try {
  const ok = put('ok', {
    'SKILL.md': '# 架空\n\n例は https://example.com とする。\n`npm install --prefix "<ツールのフォルダ>" <パッケージの名前>@<版>` を実行する。\n手順は 2026-01-01 に決めた。step 2-1 から 3-4 へ進む。\n',
    'references/決まり.md': '## 決まり\n\nnode_modules/@scope/x を読む。\n',
    'scripts/a.mjs': '#!/usr/bin/env node\nconst m = /x/.ex' + 'ec("x");\nconsole.log(m);\n',
  });
  const r0 = run(ok);
  assert.equal(r0.status, 0, `危険な値のないスキルは 0: ${r0.stdout}`);

  for (const [key, line] of Object.entries(BAD)) {
    const r = run(put(`bad-${key}`, { 'SKILL.md': `# 架空\n\n${line}\n` }));
    assert.equal(r.status, 1, `${key} は 1`);
    assert.equal(rows(r).length, key === 'home' ? 2 : 1, `${key} の外れの数: ${r.stdout}`);
  }
  const code = run(put('bad-code', {
    'SKILL.md': '# 架空\n',
    'scripts/a.mjs': ['#!/usr/bin/env node', 'ev' + 'al("1");', 'new ' + 'Function("x");', "spawnSync('ls', [], { shell: " + 'true });', 'ex' + 'ecSync("ls");', ''].join('\n'),
    'scripts/tests/test-a.mjs': '#!/usr/bin/env node\nconst k = "AKIA' + 'ABCDEFGHIJKLMNOP";\n',
  }));
  assert.equal(code.status, 1, '組み立てた文字列の実行と、テストの秘密の値は 1');
  assert.equal(rows(code).length, 5, `スクリプトの 4 行とテストの 1 行: ${code.stdout}`);
  // スクリプトの文字列のエスケープ(\n)の直後の @ と、URL の直後のエスケープは、外れにしない。
  const esc = run(put('escape', {
    'SKILL.md': '# 架空\n',
    'scripts/a.mjs': '#!/usr/bin/env node\nconst css = "a{}\\n@media (max-width:1px){}";\nconst env = "API_URL=http://localhost\\n";\n',
  }));
  assert.equal(esc.status, 0, `エスケープの直後の @ と、localhost の直後のエスケープは 0: ${esc.stdout}`);
  // 文書の中の関数の名前は、スクリプトの書き方の確かめに当てない。
  assert.equal(run(put('doc-words', { 'SKILL.md': '# 架空\n\n' + 'ev' + 'al( を使わない。\n' })).status, 0, '文書の中の関数の名前は外れにしない');
  // references の章「取得先と出典のドメイン」に並べたドメインの URL は、外れにしない。
  const host = 'docs.kakuu' + '.test';
  const web = 'https:' + '//' + host;
  const declared = run(put('declared', {
    'SKILL.md': `# 架空\n\n取得先は ${web}/a とする。\n`,
    'references/取得先.md': `## 取得先と出典のドメイン\n\n- \`${host}\`\n\n## ほかの章\n\n出典は ${web}/b である。\n`,
  }));
  assert.equal(declared.status, 0, `章に並べたドメインは 0: ${declared.stdout}`);
  // references の章の外に書いたドメインは、許すドメインに数えない。
  const outside = run(put('outside', {
    'SKILL.md': `# 架空\n\n取得先は ${web}/a とする。\n`,
    'references/取得先.md': `## ほかの章\n\n- \`${host}\`\n`,
  }));
  assert.equal(outside.status, 1, `references の章の外のドメインは 1: ${outside.stdout}`);
  // SKILL.md の中の同じ名前の章は、許すドメインに数えない。
  const inSkill = run(put('in-skill', {
    'SKILL.md': `# 架空\n\n## 取得先と出典のドメイン\n\n- \`${host}\`\n\n取得先は ${web}/a とする。\n`,
  }));
  assert.equal(inSkill.status, 1, `SKILL.md の章のドメインは 1: ${inSkill.stdout}`);

  assert.equal(run().status, 2, '引数がないときは 2');
  assert.equal(run(path.join(tmp, 'none', 'SKILL.md')).status, 2, 'SKILL.md がないときは 2');
  console.log('test-check-danger-patterns.mjs: すべて合格');
} catch (e) {
  console.error(`test-check-danger-patterns.mjs: 不合格(${e.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
