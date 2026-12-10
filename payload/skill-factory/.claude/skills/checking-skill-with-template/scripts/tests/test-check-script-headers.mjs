#!/usr/bin/env node
// 目的: check-script-headers.mjs が、決まりに合うスクリプトと呼び方で 0 を、頭の説明、シェバン、実行の権限、テスト、一時フォルダを消すコード、使用するスクリプトの章と使う step、呼び方の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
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

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-script-headers.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-script-headers-'));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const rows = (r) => r.stdout.trim().split('\n').filter(Boolean);
const HEAD = '#!/usr/bin/env node\n// 目的: 数える。\n// 引数: なし\n// 読むもの: なし\n// 書くもの: なし\n// 終了コード: 0 は数えた\n';
const put = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); fs.chmodSync(p, 0o755); };
const TBL = '\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n';
const STEPS = '### step 3-1 数える\n\n#### 手順\n\n数える。\n\n#### ── step 3-1 の情報 ──\n\n- 種別: 固定の手順\n\n### step 3-2 決める\n\n#### 手順\n\n決める。\n\n#### ── step 3-2 の情報 ──\n\n- 種別: AI による推論\n';
try {
  // 頭の説明、シェバン、実行の権限、テスト
  const d = path.join(tmp, 'skill');
  put(path.join(d, 'SKILL.md'), '# 架空\n' + TBL);
  put(path.join(d, 'scripts', 'a.mjs'), HEAD + 'console.log(1);\n');
  put(path.join(d, 'scripts', 'tests', 'test-a.mjs'), HEAD);
  put(path.join(d, 'scripts', 'tests', '見本のアプリ', 'app.js'), 'console.log("頭の説明のないテストの見本");\n');
  assert.equal(run(path.join(d, 'SKILL.md')).status, 0, '決まりに合えば 0(テストの見本のフォルダは見ない)');

  put(path.join(d, 'scripts', 'tests', 'test-b.mjs'), '#!/usr/bin/env node\n// b を確かめる。\n');
  put(path.join(d, 'scripts', 'b.mjs'), HEAD.replace('// 引数: なし\n// 読むもの: なし\n', '// 読むもの: なし\n// 引数: なし\n'));
  put(path.join(d, 'scripts', 'c.mjs'), HEAD.replace('#!/usr/bin/env node\n', '// シェバンがない\n'));
  fs.chmodSync(path.join(d, 'scripts', 'c.mjs'), 0o644);
  const r = run(path.join(d, 'SKILL.md'));
  assert.equal(r.status, 1, '外れがあれば 1');
  for (const w of ['test-b.mjs:2 | 「// 目的: <値>」の行がない', 'b.mjs:3 | 「// 引数: <値>」の行がない', 'c.mjs:1 | 1 行目にシェバンがない', 'c.mjs | 実行の権限がない', '名前に「c」を持つテストがない']) assert.ok(r.stdout.includes(w), `外れ「${w}」を出す: ${r.stdout}`);
  // test-b は頭の 5 行がない。b は 2 行の外れ。c はシェバン、権限、テストの外れ。
  assert.equal(rows(r).length, process.platform === 'win32' ? 9 : 10, `外れの数: ${r.stdout}`);

  // 使用するスクリプトの表の使う step
  const t = path.join(tmp, 'table');
  put(path.join(t, 'scripts', 'a.mjs'), HEAD);
  put(path.join(t, 'scripts', 'tests', 'test-a.mjs'), HEAD);
  const table = (v) => `# 架空\n\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n${v.map((x) => `| \`scripts/a.mjs\` | 数える | ${x} |`).join('\n')}\n\n## phase 3 数える\n\n${STEPS}`;
  put(path.join(t, 'SKILL.md'), table(['3-1', 'なし(見本を作るコマンド)', '3-1(--check)、3-1(--write)']));
  assert.equal(run(path.join(t, 'SKILL.md')).status, 0, '1 つの固定の手順の step、見本を作るコマンド、step ごとの引数の形は 0');
  put(path.join(t, 'SKILL.md'), table(['3-2', '3-1、3-3', '3-9']));
  const r2 = run(path.join(t, 'SKILL.md'));
  assert.equal(rows(r2).length, 3, `AI による推論の step、引数のない 2 つの step、ない step は外れ: ${r2.stdout}`);

  // 呼び方
  const e = path.join(tmp, 'calls');
  put(path.join(e, 'scripts', 'a.mjs'), HEAD);
  put(path.join(e, 'scripts', 'tests', 'test-a.mjs'), HEAD);
  const good = [
    '`node "<SKILL.md があるフォルダ>/scripts/a.mjs" "<x>"` を実行する。',
    '`node "<SKILL.md があるフォルダ>/scripts/<確かめるスクリプトの名前>" "<y>"` を実行する。',
    '`node --test "<SKILL.md があるフォルダ>/scripts/tests/*.mjs"` を実行する。',
    '`node -p "require(\'fs\').realpathSync(process.argv[1])" "<z>"` を実行する。',
    '見本を作るコマンド: `node scripts/a.mjs "<見本のフォルダ>"`',
    '`node scripts/sync-payload.mjs` を配布リポジトリで実行する。',
    '形は「node scripts/<名前>」とする。',
  ];
  put(path.join(e, 'SKILL.md'), ['# 架空', ...good].join('\n') + '\n' + TBL);
  const r3 = run(path.join(e, 'SKILL.md'));
  assert.equal(r3.status, 0, `決まった形、山かっこの名前、node のほかの引数、見本の行、同梱していないスクリプト、かぎ括弧の中の説明は 0: ${r3.stdout}`);
  const bad = [
    '`node \'<SKILL.md があるフォルダ>/scripts/a.mjs\'` を実行する。',
    '`node "/opt/example/skills/x/scripts/a.mjs"` を実行する。',
    '`node "./scripts/a.mjs"` を実行する。',
    '`node "<SKILL.md があるフォルダ>"/scripts/a.mjs` を実行する。',
    '`node  "<SKILL.md があるフォルダ>/scripts/a.mjs"` を実行する。',
    '`node "<SKILL.md があるフォルダ>\\scripts\\a.mjs"` を実行する。',
    'node scripts/a.mjs、を実行する。',
    '`node <SKILL.md があるフォルダ>/scripts/a.mjs` を実行する。',
    '`node "scripts/a.mjs"` を実行する。',
    '```bash\nnode scripts/a.mjs x\n```',
    '`node scripts/<確かめるスクリプトの名前> "<y>"` を実行する。',
  ];
  put(path.join(e, 'SKILL.md'), ['# 架空', ...bad].join('\n') + '\n' + TBL);
  const r4 = run(path.join(e, 'SKILL.md'));
  assert.equal(r4.status, 1, '外れた呼び方は 1');
  const lines = rows(r4).map((x) => Number(x.match(/SKILL\.md:(\d+) \|/)[1]));
  // 1 行目は題名。コードブロックの外枠の 2 行(11 行目と 13 行目)は数えない。
  assert.deepEqual(lines, [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14], `外れた行: ${r4.stdout}`);

  // 章「## 使用するスクリプト」と、一時フォルダを消すコード
  const g = path.join(tmp, 'section');
  put(path.join(g, 'SKILL.md'), '# 架空\n\n## 使用するスクリプト\n\nなし\n');
  assert.equal(run(path.join(g, 'SKILL.md')).status, 0, 'scripts/ のないスキルの「なし」は 0');
  put(path.join(g, 'scripts', 'a.mjs'), HEAD);
  put(path.join(g, 'scripts', 'tests', 'test-a.mjs'), HEAD + 'fs.mkdtempSync(x);\n');
  const r5 = run(path.join(g, 'SKILL.md'));
  assert.ok(r5.stdout.includes('スクリプトの表がない') && r5.stdout.includes('消すコードがない'), `表がない章と、消すコードのないテストは外れ: ${r5.stdout}`);
  assert.equal(rows(r5).length, 2);

  assert.equal(run().status, 2, '引数がないときは 2');
  console.log('test-check-script-headers.mjs: すべて合格');
} catch (err) {
  console.error(`test-check-script-headers.mjs: 不合格(${err.message})`);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
