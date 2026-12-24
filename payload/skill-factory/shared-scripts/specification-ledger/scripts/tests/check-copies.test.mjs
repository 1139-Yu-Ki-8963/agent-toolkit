#!/usr/bin/env node
// 目的: check-copies.mjs の終了コードが、写しが同じときと 0 本のときに 0、違う写しか写しがないときに 1、対象のスキル.json を読めないときと、~ で始まるパスか絶対パスがあるときと、リポジトリの根が見つからないときに 2 になるか、リポジトリを別の場所に写しても同じ結果になるかを確かめる
// 引数: なし
// 読むもの: ../check-copies.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'check-copies.mjs');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-copies-'));
const names = ['ledger-db', 'parse-sources', 'decide-marks', 'render-ledger-html', 'dump-ledger-sql', 'match-entries'];
const files = [...names.flatMap((n) => [`scripts/${n}.mjs`, `scripts/tests/${n}.test.mjs`]), 'scripts/tests/ledger-fixture.mjs', 'assets/ledger-template.html'];
const SKILL = 'payload/skills/.claude/skills/sample-skill';
const put = (root, rel, text) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
// リポジトリ 1 つ分(.git、正本のフォルダ、check-copies.mjs の写し、スキル 1 本の写し)を、root の下に作る。環境変数は渡さず、リポジトリの中の check-copies.mjs を流す
function makeRepo(root, skills) {
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  const canon = path.join(root, 'shared-scripts', 'specification-ledger');
  put(canon, 'scripts/check-copies.mjs', fs.readFileSync(source, 'utf8'));
  for (const f of files) put(canon, f, `// ${f}\n`);
  put(canon, '対象のスキル.json', JSON.stringify({ 説明: '試験', スキル: skills }));
  return canon;
}
const runIn = (canon) => spawnSync(process.execPath, [path.join(canon, 'scripts', 'check-copies.mjs')], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_DIR: '', SPEC_LEDGER_ROOT: '' } });
const copySkill = (root) => { for (const f of files) put(root, `${SKILL}/${f}`, `// ${f}\n`); };
try {
  // 0 本のとき
  const a = path.join(tmp, 'a');
  assert.equal(runIn(makeRepo(a, [])).status, 0, '0 本のとき');
  // 写しがないとき、すべて同じとき
  const b = path.join(tmp, 'b');
  const bCanon = makeRepo(b, [{ 名前: 'sample-skill', 正本: SKILL }]);
  const none = runIn(bCanon);
  assert.equal(none.status, 1, '写しがないとき');
  assert.ok(none.stdout.includes('sample-skill'), none.stdout);
  copySkill(b);
  assert.equal(runIn(bCanon).status, 0, 'すべて同じとき');

  // 例 1: リポジトリを一時フォルダの別の場所に写して流しても、写しが正本と同じなら終了コード 0
  const moved = path.join(tmp, 'ほかの場所', '深い', 'repo-copy');
  fs.mkdirSync(path.dirname(moved), { recursive: true });
  fs.cpSync(b, moved, { recursive: true });
  const r1 = runIn(path.join(moved, 'shared-scripts', 'specification-ledger'));
  assert.equal(r1.status, 0, r1.stdout + r1.stderr);
  assert.ok(r1.stdout.includes('1 本の写しは、すべて同じ'), r1.stdout);

  // リポジトリのフォルダがリンクを通っていても(例: /var と /private/var)、本体が動いて、すべて同じなら 0、違う写しがあれば 1 になる
  const link = path.join(tmp, 'link');
  fs.symlinkSync(moved, link);
  const viaLink = runIn(path.join(link, 'shared-scripts', 'specification-ledger'));
  assert.equal(viaLink.status, 0, viaLink.stdout + viaLink.stderr);
  assert.ok(viaLink.stdout.includes('本の写しは、すべて同じ'), 'リンクを通しても本体が動く: ' + viaLink.stdout);

  // 例 2: 写しの 1 つを 1 字だけ変えると、そのスキルとファイルを出して終了コード 1
  put(moved, `${SKILL}/scripts/parse-sources.mjs`, '// scripts/parse-sources.mjs\n ');
  const r2 = runIn(path.join(moved, 'shared-scripts', 'specification-ledger'));
  assert.equal(r2.status, 1, '1 字違うとき');
  assert.ok(r2.stdout.includes('sample-skill') && r2.stdout.includes('scripts/parse-sources.mjs'), r2.stdout);

  // 例 3: 対象のスキル.json に ~ で始まるパスか絶対パスがあると、終了コード 2 で、どの行かを標準エラーに出す
  for (const bad of ['~/example-home/payload/skills/.claude/skills/sample-skill', path.join(tmp, 'b', SKILL)]) {
    const c = path.join(tmp, 'c' + (bad.startsWith('~') ? '1' : '2'));
    const cCanon = makeRepo(c, [{ 名前: 'sample-skill', 正本: SKILL }, { 名前: 'bad-skill', 正本: bad }]);
    const r3 = runIn(cCanon);
    assert.equal(r3.status, 2, bad);
    assert.ok(r3.stderr.includes('bad-skill') && r3.stderr.includes(bad), r3.stderr);
    assert.ok(!r3.stderr.includes('sample-skill:'), '相対のパスの行は出さない');
  }

  // skill-home の下にスキルがある根(skill-factory の形)でも、同じ相対の場所で見つかる
  const d = path.join(tmp, 'd');
  const dCanon = makeRepo(d, [{ 名前: 'sample-skill', 正本: SKILL }]);
  fs.mkdirSync(path.join(d, 'skill-home'), { recursive: true });
  put(d, 'shared-files.local.json', JSON.stringify({ bases: ['skill-home'] }));
  copySkill(path.join(d, 'skill-home'));
  assert.equal(runIn(dCanon).status, 0, 'skill-home の下のスキル');

  // 根の skill-home のリンクが切れているときは、終了コード 1 で、リンクが切れていることを原因の候補として出す
  const g = path.join(tmp, 'g');
  const gCanon = makeRepo(g, [{ 名前: 'sample-skill', 正本: SKILL }]);
  fs.symlinkSync(path.join(tmp, 'ない-skill-home'), path.join(g, 'skill-home'));
  put(g, 'shared-files.local.json', JSON.stringify({ bases: ['skill-home'] }));
  const broken = runIn(gCanon);
  assert.equal(broken.status, 1, 'リンクが切れているとき');
  assert.ok(broken.stdout.includes('skill-home のリンクが切れている'), broken.stdout);

  // 環境変数 SPEC_LEDGER_DIR で正本のフォルダを、SPEC_LEDGER_ROOT で根を替えられる
  const e = path.join(tmp, 'e');
  const eCanon = path.join(tmp, '正本だけ');
  for (const f of files) put(eCanon, f, `// ${f}\n`);
  put(eCanon, '対象のスキル.json', JSON.stringify({ 説明: '試験', スキル: [{ 名前: 'sample-skill', 正本: SKILL }] }));
  copySkill(e);
  const viaEnv = spawnSync(process.execPath, [source], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_DIR: eCanon, SPEC_LEDGER_ROOT: e } });
  assert.equal(viaEnv.status, 0, viaEnv.stdout + viaEnv.stderr);

  // リポジトリの根が見つからないとき(.git がなく、環境変数もないとき)は終了コード 2
  const noGit = path.join(tmp, 'noGit');
  const nCanon = makeRepo(noGit, []);
  fs.rmSync(path.join(noGit, '.git'), { recursive: true });
  const outside = spawnSync(process.execPath, [path.join(nCanon, 'scripts', 'check-copies.mjs')], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_DIR: '', SPEC_LEDGER_ROOT: '' } });
  // 一時フォルダの上に .git がある環境では、この例を確かめない
  const hasGitAbove = (() => { let x = tmp; for (;;) { if (fs.existsSync(path.join(x, '.git'))) return true; const u = path.dirname(x); if (u === x) return false; x = u; } })();
  if (!hasGitAbove) {
    assert.equal(outside.status, 2, '根が見つからないとき');
    assert.ok(outside.stderr.includes('SPEC_LEDGER_ROOT'), outside.stderr);
  }

  // 項目「追加で写すファイル」があるスキルは、その一覧のファイルも確かめる。写しがないと 1、あって同じなら 0
  const x = path.join(tmp, 'x');
  const xCanon = makeRepo(x, [{ 名前: 'sample-skill', 正本: SKILL, 追加で写すファイル: ['references/形.schema.json'] }]);
  put(xCanon, 'references/形.schema.json', '{}\n');
  copySkill(x);
  const noExtra = runIn(xCanon);
  assert.equal(noExtra.status, 1, '追加で写すファイルの写しがないとき');
  assert.ok(noExtra.stdout.includes('references/形.schema.json の写しがない'), noExtra.stdout);
  put(x, `${SKILL}/references/形.schema.json`, '{}\n');
  assert.equal(runIn(xCanon).status, 0, '追加で写すファイルの写しが同じとき');

  // 対象のスキル.json がないときは終了コード 2
  fs.rmSync(path.join(bCanon, '対象のスキル.json'));
  const missing = runIn(bCanon);
  assert.equal(missing.status, 2, '対象のスキル.json がないとき');
  assert.ok(missing.stderr.includes('直し方'), '標準エラーの文');
  // 2 本のスキルで、写すファイルのどれか 1 つを 1 字変えると、そのスキルの名前とファイルを出して終了コード 1 になる
  // 実際の一覧の 2 本と同じ形の固定のデータ(一覧のファイルは、このリポジトリの外にある)
  const real = ['generating-specification-ledger', 'reconciling-specification-layers'].map((n) => ({ 名前: n, 正本: `payload/skills/.claude/skills/${n}`, 追加で写すファイル: ['references/形.schema.json'] }));
  // 一覧の並びによらずに比べるため、名前の順にそろえる
  assert.deepEqual(real.map((s) => s.名前).sort(), ['generating-specification-ledger', 'reconciling-specification-layers']);
  const h = path.join(tmp, 'h');
  const hCanon = makeRepo(h, real);
  for (const s of real) for (const f of s.追加で写すファイル ?? []) put(hCanon, f, `// ${f}\n`);
  const filesOf = (s) => [...files, ...(s.追加で写すファイル ?? [])];
  for (const s of real) for (const f of filesOf(s)) put(h, `${s.正本}/${f}`, `// ${f}\n`);
  assert.equal(runIn(hCanon).status, 0, '2 本の写しがすべて同じとき');
  for (const s of real) {
    for (const f of filesOf(s)) {
      put(h, `${s.正本}/${f}`, `// ${f}\n。`);
      const r = runIn(hCanon);
      assert.equal(r.status, 1, `${s.名前} の ${f} を 1 字変えたとき`);
      assert.ok(r.stdout.includes(s.名前) && r.stdout.includes(f), r.stdout);
      assert.equal(r.stdout.trim().split('\n').length, 1, '変えた 1 つだけを出す');
      put(h, `${s.正本}/${f}`, `// ${f}\n`);
    }
  }
  console.log('check-copies.test.mjs: すべて合格');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
