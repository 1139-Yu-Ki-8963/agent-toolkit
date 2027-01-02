// 確かめる.mjs 前提ツール: 共有の置き場がある PC では Nix の案内だけを出し、ない PC では npm のコマンドを出す
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runner, tmp } from './部品.mjs';

const BROWSER = '@playwright/browser-chromium';
const 前提ツール = [['parse5', '8.1.1', 'dist/index.js'], [BROWSER, '1.65.1', 'install.js']];
const 作る = (t, names) => {
  const d = fs.realpathSync(tmp(t)), skill = path.join(d, 'skill'), shared = path.join(d, 'shared');
  fs.mkdirSync(path.join(shared, 'node_modules'), { recursive: true });
  fs.mkdirSync(skill);
  const rows = 前提ツール.filter(([n]) => names.includes(n)).map(([n, v, f]) => `| ${n} | スキルごとのツール | ${v} | ${f} | 2-1 |`);
  fs.writeFileSync(path.join(skill, 'SKILL.md'), ['# 見本', '', '## 前提ツール', '', '| ツール | 区分 | 版 | 有無を見るファイル | そのツールのコマンドを実行する step |', '|---|---|---|---|---|', ...rows, ''].join('\n'));
  return { skill, shared, modules: path.join(skill, '.tools', 'node_modules') };
};
const 流す = ({ skill, shared }, ある, ...mode) => spawnSync(process.execPath, ['--no-warnings', runner, '前提ツール', skill, ...mode], { encoding: 'utf8', env: { ...process.env, SKILL_TOOLS_SHARED: ある ? shared : path.join(shared, 'ない') } });
const 置く = (modules, version) => {
  fs.mkdirSync(path.join(modules, 'parse5', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(modules, 'parse5', 'package.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(modules, 'parse5', 'dist', 'index.js'), '');
};

for (const [名, 前の版] of [['ない', null], ['版が違う', '7.0.0']]) {
  test(`共有の置き場があり、ツールが${名}: 聞く step へ進む 1。--prepare は Nix の案内だけを出し、適用のあとは 0`, (t) => {
    const p = 作る(t, ['parse5']);
    if (前の版) 置く(path.join(p.shared, 'node_modules'), 前の版);
    const look = 流す(p, true);
    assert.equal(look.status, 1, look.stderr);
    assert.match(look.stdout, /不足しているツール: parse5\n質問に追加する文: この PC では、npm では入れません。/);
    const prepare = 流す(p, true, '--prepare');
    assert.equal(prepare.status, 0, prepare.stderr);
    assert.match(prepare.stdout, /^足りないツール: parse5\(版: 8\.1\.1\)\n/);
    assert.match(prepare.stdout, /Nix の flake の宣言に、この名前と版を加えて適用し、同じ確かめを実行し直して続ける/);
    assert.match(prepare.stdout, /適用のコマンドだけをユーザーに 1 回だけ渡し/);
    assert.doesNotMatch(prepare.stdout, /npm install|消す/);
    assert.equal(fs.readlinkSync(p.modules), `${p.shared}/node_modules`);
    const not = 流す(p, true, '--installed');
    assert.equal(not.status, 1);
    assert.match(not.stderr, /Nix の適用のコマンドの出力が示す原因/);
    置く(path.join(p.shared, 'node_modules'), '8.1.1');
    assert.equal(流す(p, true, '--installed').status, 0);
  });
}

test('共有の置き場があり、npm で入れたフォルダが残る: 消すことを質問と案内に出し、スクリプトは消さない', (t) => {
  const p = 作る(t, ['parse5']);
  置く(p.modules, '7.0.0');
  assert.match(流す(p, true).stdout, /npm で入れた .*node_modules は消します/);
  assert.match(流す(p, true, '--prepare').stdout, /リンクでない .*node_modules は、AI が、確かめを実行し直す前に消す/);
  assert.equal(fs.lstatSync(p.modules).isDirectory(), true);
});

test('共有の置き場がないと、--prepare は npm のコマンドを出す', (t) => {
  const p = 作る(t, ['parse5']);
  const look = 流す(p, false);
  assert.equal(look.status, 1, look.stderr);
  assert.match(look.stdout, /質問に追加する文: なし/);
  const prepare = 流す(p, false, '--prepare');
  assert.equal(prepare.status, 0, prepare.stderr);
  assert.match(prepare.stdout, /^1\. npm install --prefix ".*" parse5@8\.1\.1/);
  assert.doesNotMatch(prepare.stdout, /Nix/);
  const not = 流す(p, false, '--installed');
  assert.equal(not.status, 1);
  assert.match(not.stderr, /インストールのコマンドの出力が示す原因/);
});

test('ブラウザの install script の承認は、共有の置き場がないときだけ頼む', (t) => {
  const p = 作る(t, [BROWSER]);
  const on = 流す(p, true, '--installed');
  assert.equal(on.status, 1, on.stderr);
  assert.doesNotMatch(on.stdout, /npm/);
  fs.unlinkSync(p.modules);
  const off = 流す(p, false, '--installed');
  assert.equal(off.status, 3, off.stderr);
  assert.match(off.stdout, /npm rebuild/);
});
