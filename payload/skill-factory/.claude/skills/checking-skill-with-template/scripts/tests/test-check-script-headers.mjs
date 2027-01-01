#!/usr/bin/env node
// 目的: check-script-headers.mjs が、決まりに合うスクリプトと呼び方(使用するスクリプトの章を assets/guide/構成.md に置き、assets/手順の進め方/流れ.md の step を持つ形を含む)で 0 を、頭の説明、シェバン、実行の権限、テスト、一時フォルダを消すコード、使用するスクリプトの章と使う step、呼び方の外れで 1 を、引数の誤りで 2 を返すかを確かめる。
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
const STEPS = '### step 3-1 数える [固定]\n\n数える。\n\n### step 3-2 決める [AI]\n\n決める。\n\n### step 3-4 結果を決める [AI]\n\n決めた結果を書き、`node "<SKILL.md があるフォルダ>/scripts/a.mjs" "<結果>"` を実行する。\n';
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
  put(path.join(t, 'SKILL.md'), table(['3-1', 'なし(見本を作るコマンド)', '3-1(--check)、3-1(--write)', '3-4']));
  const r1 = run(path.join(t, 'SKILL.md'));
  assert.equal(r1.status, 0, `1 つの [固定] の step、見本を作るコマンド、step ごとの引数の形、そのスクリプトを実行する [AI] の step は 0: ${r1.stdout}`);
  put(path.join(t, 'SKILL.md'), table(['3-2', '3-1、3-3', '3-9', 'SKILL.md にない番号の step のすべて']));
  const r2 = run(path.join(t, 'SKILL.md'));
  assert.equal(rows(r2).length, 4, `スクリプトを実行しない [AI] の step、引数のない 2 つの step、ない step、next.mjs でない行の「SKILL.md にない番号の step のすべて」は外れ: ${r2.stdout}`);

  // 使用するスクリプトの章を assets/guide/構成.md に置き、手順の進め方 next.mjs と assets/手順の進め方/流れ.md の step を持つ形
  const v = path.join(tmp, 'moved');
  for (const n of ['a', 'next']) { put(path.join(v, 'scripts', `${n}.mjs`), HEAD); put(path.join(v, 'scripts', 'tests', `test-${n}.mjs`), HEAD); }
  const FLOW = '# 手順の進め方\n\n## 目次\n\n- step 3-3 書く [固定]\n\n### step 3-3 書く [固定]\n\n`node "<SKILL.md があるフォルダ>/scripts/a.mjs" "<x>"` を実行する。\n終了コード 0 → step 3-4、ほか → 中止。\n';
  const layout = (rowsL) => `# guide.html の元のデータ\n\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n${rowsL.join('\n')}\n`;
  put(path.join(v, 'SKILL.md'), `# 架空\n\n## phase 3 数える\n\n${STEPS}`);
  put(path.join(v, 'assets', '手順の進め方', '流れ.md'), FLOW);
  put(path.join(v, 'assets', 'guide', '構成.md'), layout(['| `scripts/a.mjs` | 数える | 3-3 |', '| `scripts/next.mjs` | 手順の進め方 | SKILL.md にない番号の step のすべて |']));
  const r7 = run(path.join(v, 'SKILL.md'));
  assert.equal(r7.status, 0, `構成.md の表と、流れ.md の [固定] の step と、next.mjs の行は 0: ${r7.stdout}`);
  put(path.join(v, 'assets', '手順の進め方', '流れ.md'), FLOW.replace('`node "<SKILL.md があるフォルダ>/scripts/a.mjs"', '`node scripts/a.mjs'));
  const r8 = run(path.join(v, 'SKILL.md'));
  assert.ok(rows(r8).length === 1 && r8.stdout.includes('流れ.md:9 |'), `流れ.md の外れた呼び方は外れ: ${r8.stdout}`);
  put(path.join(v, 'assets', '手順の進め方', '流れ.md'), FLOW);
  put(path.join(v, 'SKILL.md'), `# 架空\n\n## 使用するスクリプト\n\nなし\n\n## phase 3 数える\n\n${STEPS}`);
  const r9 = run(path.join(v, 'SKILL.md'));
  assert.ok(r9.stdout.includes('両方にある'), `章が SKILL.md と構成.md の両方にあれば外れ: ${r9.stdout}`);

  // ほかのスクリプトが読む部品
  const k = path.join(tmp, 'parts');
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "import { x } from './lib.mjs';\n");
  put(path.join(k, 'scripts', 'lib.mjs'), HEAD + 'export const x = 1;\n');
  put(path.join(k, 'scripts', 'free.mjs'), HEAD);
  for (const n of ['a', 'lib', 'free']) put(path.join(k, 'scripts', 'tests', `test-${n}.mjs`), HEAD);
  const parts = (rows2) => `# 架空\n\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n${rows2.join('\n')}\n\n## phase 3 数える\n\n${STEPS}`;
  put(path.join(k, 'SKILL.md'), parts(['| `scripts/a.mjs` | 数える | 3-1 |', '| `scripts/lib.mjs` | 部品 | なし(ほかのスクリプトが読む) |']));
  assert.equal(run(path.join(k, 'SKILL.md')).status, 0, 'ほかのスクリプトが import する部品の「なし(ほかのスクリプトが読む)」は 0');
  put(path.join(k, 'SKILL.md'), parts(['| `scripts/a.mjs` | 数える | 3-1 |', '| `scripts/free.mjs` | 部品 | なし(ほかのスクリプトが読む) |']));
  const r6 = run(path.join(k, 'SKILL.md'));
  assert.ok(rows(r6).length === 1 && r6.stdout.includes('import しない'), `どのスクリプトも import しない部品は外れ: ${r6.stdout}`);
  // 動的な import(new URL('./<名前>', import.meta.url).href) で読む部品は 0、子のプロセスで実行するだけの部品は外れ。
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "const { y } = await import(new URL('./free.mjs', import.meta.url).href);\n");
  put(path.join(k, 'SKILL.md'), parts(['| `scripts/a.mjs` | 数える | 3-1 |', '| `scripts/free.mjs` | 部品 | なし(ほかのスクリプトが読む) |']));
  assert.equal(run(path.join(k, 'SKILL.md')).status, 0, '動的な import で読む部品は 0');
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "const { y } = require('./free.mjs');\n");
  assert.equal(run(path.join(k, 'SKILL.md')).status, 0, 'CommonJS の require で読む部品は 0');
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "spawnSync(process.execPath, [path.join(here, 'free.mjs')]);\n");
  assert.equal(run(path.join(k, 'SKILL.md')).status, 1, '子のプロセスで実行するだけの部品は外れ');
  // 子のプロセスで実行する部品の「なし(ほかのスクリプトが実行する)」は、ファイルの名前だけの文字列で実行するときだけ 0。
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "import { spawnSync } from 'node:child_process';\nspawnSync(process.execPath, [path.join(here, 'free.mjs')]);\n");
  put(path.join(k, 'SKILL.md'), parts(['| `scripts/a.mjs` | 数える | 3-1 |', '| `scripts/free.mjs` | 部品 | なし(ほかのスクリプトが実行する) |']));
  assert.equal(run(path.join(k, 'SKILL.md')).status, 0, '子のプロセスで実行する部品の「なし(ほかのスクリプトが実行する)」は 0');
  put(path.join(k, 'scripts', 'a.mjs'), HEAD + "import { spawnSync } from 'node:child_process';\n// free.mjs を呼ぶ\nconsole.error('scripts/free.mjs があるかを確かめる');\n");
  const r10 = run(path.join(k, 'SKILL.md'));
  assert.ok(rows(r10).length === 1 && r10.stdout.includes('子のプロセスで実行しない'), `コメントと長い文字列の中にだけ名前がある部品は外れ: ${r10.stdout}`);

  // 全体の決まりが使うスクリプトと、ユーザーに実行してもらうスクリプト
  const q = path.join(tmp, 'overview');
  for (const n of ['a', 'u']) { put(path.join(q, 'scripts', `${n}.mjs`), HEAD); put(path.join(q, 'scripts', 'tests', `test-${n}.mjs`), HEAD); }
  const USER = '### step 3-5 ユーザーに書いてもらう [ユーザー確認]\n\n```bash\nnode "<SKILL.md があるフォルダ>/scripts/u.mjs" "<x>"\n```\n';
  const ov = (rule, rowsQ) => `# 架空\n\n## 全体像\n\n${rule}\n\n## 使用するスクリプト\n\n| パス | 役割 | 使う step |\n|---|---|---|\n${rowsQ.join('\n')}\n\n## phase 3 数える\n\n${STEPS}\n${USER}`;
  put(path.join(q, 'SKILL.md'), ov('- 読むときは、`node "<SKILL.md があるフォルダ>/scripts/a.mjs" "<x>"` を実行する。', ['| `scripts/a.mjs` | 読む | なし(全体の決まりが使う) |', '| `scripts/u.mjs` | 書く | 3-5 |']));
  const r11 = run(path.join(q, 'SKILL.md'));
  assert.equal(r11.status, 0, `全体像が書くスクリプトの「なし(全体の決まりが使う)」と、コマンドを見せる [ユーザー確認] の step は 0: ${r11.stdout}`);
  put(path.join(q, 'SKILL.md'), ov('- 読むときは、ファイルを読むツールで読む。', ['| `scripts/a.mjs` | 読む | なし(全体の決まりが使う) |', '| `scripts/u.mjs` | 書く | 3-5(ユーザーが実行する) |']));
  const r12 = run(path.join(q, 'SKILL.md'));
  assert.ok(rows(r12).length === 2 && r12.stdout.includes('全体像が「scripts/a.mjs」を書かない') && r12.stdout.includes('使う step「3-5(ユーザーが実行する)」'), `全体像が書かないスクリプトの「なし(全体の決まりが使う)」と、括弧の添え書きを 1 つだけ持つ step は外れ: ${r12.stdout}`);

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
