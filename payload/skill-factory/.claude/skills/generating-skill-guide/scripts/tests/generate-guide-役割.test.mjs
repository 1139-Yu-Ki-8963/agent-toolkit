#!/usr/bin/env node
// 目的: generate-guide.mjs が、表「使用するスクリプト」の行の役割を、ファイルの種類とパスの書き方ごとの決まりで読むことと、見本を作るコマンドの形を見分けることと、e2e フォルダの使用箇所を出すことを確かめる。
// 引数: なし
// 読むもの: scripts/generate-guide.mjs、assets/
// 書くもの: 一時フォルダに、見本のスキルを作り、終わりに消す
// 終了コード: 0 はすべて合格。1 は不合格がある
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { findSampleCommand, generate } from '../generate-guide.mjs';

// 一時フォルダに、スキル 1 本と隣の 共通/ を作り、表の行とファイルから案内を作る
function make(rows, files) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'guide-role-'));
  try {
    const put = (p, body) => { const f = path.join(root, 'skill', p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
    put('SKILL.md', '---\nname: sample\ndescription: 見本\n---\n# 見本\n');
    put('assets/guide/構成.md', `# 構成\n\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n${rows.map((r) => `| ${r[0]} | ${r[1]} | 1-1 |`).join('\n')}\n`);
    for (const [p, body] of Object.entries(files)) put(p, body);
    const html = generate(path.join(root, 'skill'));
    return [...html.matchAll(/<tr><td><code>(.*?)<\/code><\/td><td>(.*?)<\/td><td>1-1<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
const stops = (rows, files, name) => assert.throws(() => make(rows, files), (e) => e.message.includes('の行がない') && e.message.includes(name));

test('「// 目的:」の行を、役割の列より先に読む', () => {
  assert.deepEqual(make([['`scripts/a.mjs`', '表の役割']], { 'scripts/a.mjs': '#!/usr/bin/env node\n// 目的: 頭の役割\n' }), [['a.mjs', '頭の役割']]);
});
test('「#!」の行がないファイルは、1 行目の「// 目的:」を読む', () => {
  assert.deepEqual(make([['`scripts/a.mjs`', '表の役割']], { 'scripts/a.mjs': '// 目的: 1 行目の役割\n// 引数: なし\n' }), [['a.mjs', '1 行目の役割']]);
});
test('.sql は「-- 目的:」の行、なければ先頭の「-- 」の行、どちらもなければ役割の列を読む', () => {
  assert.deepEqual(make([['`scripts/a.sql`', '表 a'], ['`scripts/b.sql`', '表 b'], ['`scripts/c.sql`', '表 c'], ['`scripts/d.sql`', '表 d']], {
    'scripts/a.sql': '-- 前置き\n-- 目的: 目的の文\nSELECT 1;\n', 'scripts/b.sql': '\r\n-- 先頭の文\r\n-- 次の文\r\nSELECT 1;\r\n',
    'scripts/c.sql': 'SELECT 1;\n-- 目的: 途中の文\n', 'scripts/d.sql': '--\n-- 二行目\nSELECT 1;\n',
  }), [['a.sql', '目的の文'], ['b.sql', '先頭の文'], ['c.sql', '表 c'], ['d.sql', '二行目']]);
  const box = { 'scripts/まとめ.sql': '-- 頭の行\n\n-- ■ a.sql\n-- 目的: a の文\nSELECT 1;\n\n-- ■ b.sql\n-- b の文\nSELECT 2;\n' };
  assert.deepEqual(make([['`scripts/まとめ.sql/a.sql`', '表 a'], ['`scripts/まとめ.sql/b.sql`', '表 b']], box), [['a.sql', 'a の文'], ['b.sql', 'b の文']]);
  stops([['`scripts/まとめ.sql/no.sql`', '表 a']], box, 'scripts/まとめ.sql/no.sql');
});
test('.json、.html、.css は、役割の列を読む', () => {
  assert.deepEqual(make([['`scripts/a.json`', '表 a'], ['`assets/b.html`', '表 b'], ['`assets/c.css`', '表 c']], { 'scripts/a.json': '{}', 'assets/b.html': '<p></p>', 'assets/c.css': 'p{}' }), [['a.json', '表 a'], ['b.html', '表 b'], ['c.css', '表 c']]);
});
test('../共通/ の行は、スキルの隣の 共通/ のファイルを読み、ないときは止まる', () => {
  const rows = [['`../共通/scripts/shared/x.mjs`', '表 x'], ['`../共通/scripts/y.sql`', '表 y']];
  assert.deepEqual(make(rows, { '../共通/scripts/shared/x.mjs': '#!/usr/bin/env node\n// 目的: 共通の役割\n', '../共通/scripts/y.sql': '-- 共通の決まり\n' }), [['x.mjs', '共通の役割'], ['y.sql', '共通の決まり']]);
  stops(rows, { '../共通/scripts/y.sql': '-- 共通の決まり\n' }, '../共通/scripts/shared/x.mjs');
});
test('ファイルが 1 つに決まらない行は、役割の列を読み、パスごとに前のフォルダを除いて出す', () => {
  assert.deepEqual(make([['`scripts/決まり/`', '役割 1'], ['`scripts/決まり/<結果の種類>.sql`', '役割 2'], ['`scripts/a.mjs` の check', '役割 3'], ['`scripts/a.mjs`、`scripts/b.sql`', '役割 4'], ['`scripts/b*.sql`', '役割 5']], {
    'scripts/決まり/x.sql': '-- x\n', 'scripts/a.mjs': '#!/usr/bin/env node\n// 目的: a\n', 'scripts/b.sql': '-- b\n',
  }), [['決まり/', '役割 1'], ['&lt;結果の種類&gt;.sql', '役割 2'], ['a.mjs の check', '役割 3'], ['a.mjs、b.sql', '役割 4'], ['b*.sql', '役割 5']]);
});
test('役割が読めないときは止まる', () => {
  stops([['`scripts/a.mjs`', '表の役割']], { 'scripts/a.mjs': 'console.log(1);\n' }, 'scripts/a.mjs');
  stops([['`scripts/no.sql`', '表の役割']], {}, 'scripts/no.sql');
  for (const role of ['', 'なし', '役割なし']) { stops([['`scripts/a.json`', role]], { 'scripts/a.json': '{}' }, 'scripts/a.json'); stops([['`scripts/決まり/`', role]], { 'scripts/決まり/x.sql': '-- x\n' }, 'scripts/決まり/'); }
});
test('見本を作るコマンドは、日本語のファイル名を通し、空白と記号を持つパスとほかのコマンドを断る', () => {
  const find = (cmd) => findSampleCommand(`見本を作るコマンド: \`${cmd}\`\n`);
  for (const p of ['scripts/make-sample.mjs', 'scripts/見た目の差.mjs', 'scripts/画面の記録.mjs', 'scripts/レポート.mjs', 'scripts/レポート.mjs'.normalize('NFD')]) {
    assert.deepEqual(find(`node ${p} make-sample "<見本のフォルダ>"`), { ok: true, line: 1, args: [p, 'make-sample', '<見本のフォルダ>'] });
  }
  for (const p of ['scripts/見本.mjs;ls', 'scripts/見本.mjs&&ls', 'scripts/見本.mjs|ls', 'scripts/$(ls).mjs', 'scripts/見本.mjs>x', '"scripts/見 本.mjs"', 'scripts/見本;ls.mjs', '画面/見本.mjs', '--eval']) {
    assert.equal(find(`node ${p} "<見本のフォルダ>"`).ok, false, p);
  }
  // 引用符のない空白は、半角も全角も引数の区切りになる。node に渡す引数が増えるだけで、ほかのコマンドは動かない
  for (const gap of [' ', '\u3000']) assert.deepEqual(find(`node scripts/見${gap}本.mjs "<見本のフォルダ>"`).args, ['scripts/見', '本.mjs', '<見本のフォルダ>']);
  assert.equal(find('sh scripts/見本.mjs "<見本のフォルダ>"').ok, false);
});
test('e2e フォルダの使用箇所は、スキルの assets/ か隣の 共通/assets/ の定義から出し、扱う置き場がないスキルでは出さない', () => {
  const tree = (at, name) => {
    const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'guide-e2e-'));
    try {
      const put = (p, body) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
      put('skill/SKILL.md', `---\nname: ${name}\ndescription: 見本\n---\n# 見本\n`);
      if (at) put(`${at}/assets/e2e-layout.json`, JSON.stringify({ places: [{ path: 'cases/', what: 'ケースの置き場', create: ['sample'], read: ['sample'], rewrite: [], delete: [] }] }));
      const html = generate(path.join(root, 'skill'));
      return [html.includes('e2e フォルダの使用箇所'), html.includes('<li><code>└── cases/</code><strong>読む、書く</strong><span>ケースの置き場</span></li>')];
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  };
  assert.deepEqual(tree('skill', 'sample'), [true, true]);
  assert.deepEqual(tree('共通', 'sample'), [true, true]);
  assert.deepEqual(tree('共通', 'other'), [false, false]);
  assert.deepEqual(tree('', 'sample'), [false, false]);
});
