#!/usr/bin/env node
// 目的: save-adapter.mjs のテスト。点検の道が「DB」でないときは何もしない、「DB」で作る範囲が短いときは work/worst-case/ を消すだけ、初回はアダプタを写して記録の違いで 3 を返し、--answer overwrite で写して記録を書き、--answer keep で何も写さずに消すだけ、中身が同じときは聞かずに消すだけ、--answer unasked で何も写さずに足す方法の塊を adapter-unasked.txt に書くこと、入力を読めないときは標準エラーの「理由: 」「ユーザーが次にすること: 」の 2 行と終了コード 2 になることを、架空の準備の一式で確かめる。
// 引数: なし
// 読むもの: ../save-adapter.mjs、../../assets/adapter.ts(雛形)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, '..', 'save-adapter.mjs');
const TEMPLATE = path.join(here, '..', '..', 'assets', 'adapter.ts');

// 作業フォルダの下に、新しい形の準備の一式 e2e/ と、合格したあとの work/worst-case/adapter.ts と、一時フォルダを作る。
function setup(input) {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'save-adapter-test-'));
  const work = path.join(root, 'work');
  const tmp = path.join(root, 'tmp');
  const kit = path.join(work, 'e2e');
  fs.mkdirSync(path.join(kit, 'info'), { recursive: true });
  fs.mkdirSync(path.join(kit, 'work', 'worst-case'), { recursive: true });
  fs.mkdirSync(tmp);
  fs.writeFileSync(path.join(kit, 'info', '準備情報.json'), JSON.stringify({ meta: { x: 1 } }));
  fs.writeFileSync(path.join(kit, 'work', 'worst-case', 'adapter.ts'), fs.readFileSync(TEMPLATE, 'utf8'));
  fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify({ '点検の道': 'DB', '作る範囲': 'すべての流れ', '準備の一式のフォルダ': 'e2e', '部品の名前': '会員の一覧', ...input }));
  return { root, work, tmp, kit, screens: path.join(kit, 'screens', '会員の一覧') };
}
const run = (s, ...extra) => spawnSync(process.execPath, [SCRIPT, '--tmp', s.tmp, ...extra], { cwd: s.work, encoding: 'utf8' });
const info = (s) => JSON.parse(fs.readFileSync(path.join(s.kit, 'info', '準備情報.json'), 'utf8'));

test('点検の道が「DB」でないときは何もせず、作る範囲が短いときは work/worst-case/ を消すだけ', () => {
  const s = setup({ '点検の道': 'ブラウザ側' });
  try {
    const r = run(s);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '対象外: 点検の道が「DB」でない\n');
    assert.ok(fs.existsSync(path.join(s.kit, 'work', 'worst-case')), 'DB でないときは消さない');
    fs.writeFileSync(path.join(s.tmp, 'confirmed-input.json'), JSON.stringify({ '点検の道': 'DB', '作る範囲': '点検用のデータと切り替えだけ', '準備の一式のフォルダ': 'e2e', '部品の名前': '会員の一覧' }));
    const short = run(s);
    assert.equal(short.status, 0, short.stderr);
    assert.match(short.stdout, /^消した: /);
    assert.ok(!fs.existsSync(path.join(s.kit, 'work', 'worst-case')), 'work/worst-case/ を消す');
    assert.ok(!fs.existsSync(s.screens), 'アダプタを写さない');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});

test('初回は、準備情報の記録の違いで 3 を返して何も書かず、--answer overwrite でアダプタと記録と合わせ方を写して記録を書き、work/worst-case/ を消す', () => {
  const s = setup({});
  try {
    fs.writeFileSync(path.join(s.tmp, 'adapter-notes.json'), JSON.stringify({ hooks: [{ name: 'afterOpen', what: '開いたあと 1.5 秒待つ' }] }));
    fs.writeFileSync(path.join(s.tmp, 'adjust.json'), JSON.stringify({ narrow: { tries: 2 } }));
    const ask = run(s);
    assert.equal(ask.status, 3, ask.stderr);
    assert.equal(ask.stdout, '**上書きするアダプタと記録と準備情報**\n- e2e/info/準備情報.json: 欄「プロジェクトが持つ部品」の screens/会員の一覧/adapter.ts の件を足すか直す\n');
    assert.ok(!fs.existsSync(s.screens), '3 のときは書かない');
    assert.ok(fs.existsSync(path.join(s.kit, 'work', 'worst-case')), '3 のときは消さない');

    const over = run(s, '--answer', 'overwrite');
    assert.equal(over.status, 0, over.stderr);
    for (const f of ['adapter.ts', 'adapter-notes.json', 'adjust.json']) assert.ok(fs.existsSync(path.join(s.screens, f)), `${f} を写す`);
    assert.equal(fs.readFileSync(path.join(s.screens, 'adjust.json'), 'utf8'), JSON.stringify({ narrow: { tries: 2 } }));
    const parts = info(s)['プロジェクトが持つ部品'];
    assert.equal(parts.length, 1);
    assert.equal(parts[0].wrote, 'afterOpen: 開いたあと 1.5 秒待つ');
    assert.equal(parts[0].lastCheck, '合格');
    assert.match(over.stdout, /写した: e2e\/screens\/会員の一覧\/adapter\.ts\n/);
    assert.match(over.stdout, /記録した: /);
    assert.ok(!fs.existsSync(path.join(s.kit, 'work', 'worst-case')), 'work/worst-case/ を消す');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});

test('中身の違うアダプタがあるときは 3 で一覧を出し、--answer keep は何も写さず記録も書かずに work/worst-case/ を消す。違うものがないときは、聞かずにないファイルだけを写す', () => {
  const s = setup({});
  try {
    fs.mkdirSync(s.screens, { recursive: true });
    fs.writeFileSync(path.join(s.screens, 'adapter-notes.json'), '{"前":1}');
    fs.writeFileSync(path.join(s.tmp, 'adapter-notes.json'), JSON.stringify({ hooks: [] }));
    const ask = run(s);
    assert.equal(ask.status, 3, ask.stderr);
    assert.match(ask.stdout, /^\*\*上書きするアダプタと記録と準備情報\*\*\n- e2e\/screens\/会員の一覧\/adapter-notes\.json: 中身が違う\n/);
    const keep = run(s, '--answer', 'keep');
    assert.equal(keep.status, 0, keep.stderr);
    assert.equal(fs.readFileSync(path.join(s.screens, 'adapter-notes.json'), 'utf8'), '{"前":1}', 'keep は上書きしない');
    assert.ok(!fs.existsSync(path.join(s.screens, 'adapter.ts')), 'keep はないファイルも写さない');
    assert.equal(info(s)['プロジェクトが持つ部品'], undefined, 'keep は記録しない');
    assert.ok(!fs.existsSync(path.join(s.kit, 'work', 'worst-case')), 'keep でも work/worst-case/ を消す');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
  const t = setup({});
  try {
    // 記録が今の中身と同じになるように、前の実行と同じアダプタと記録を置く。
    fs.mkdirSync(t.screens, { recursive: true });
    fs.copyFileSync(TEMPLATE, path.join(t.screens, 'adapter.ts'));
    const first = run(t, '--answer', 'overwrite');
    assert.equal(first.status, 0, first.stderr);
    fs.mkdirSync(path.join(t.kit, 'work', 'worst-case'), { recursive: true });
    fs.copyFileSync(TEMPLATE, path.join(t.kit, 'work', 'worst-case', 'adapter.ts'));
    fs.writeFileSync(path.join(t.tmp, 'adjust.json'), '{}');
    const again = run(t);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /^写した: e2e\/screens\/会員の一覧\/adjust\.json\n消した: /);
  } finally {
    fs.rmSync(t.root, { recursive: true, force: true });
  }
});

test('--answer unasked(使う人に聞けなかったとき)は、keep と同じく何も写さず記録も書かずに work/worst-case/ を消し、足さなかったものと足す方法の塊を一時フォルダの adapter-unasked.txt に書く', () => {
  const s = setup({});
  try {
    fs.writeFileSync(path.join(s.tmp, 'adapter-notes.json'), JSON.stringify({ hooks: [{ name: 'afterOpen', what: '開いたあと 1.5 秒待つ' }] }));
    const r = run(s, '--answer', 'unasked');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(s.screens), 'unasked はアダプタを写さない');
    assert.equal(info(s)['プロジェクトが持つ部品'], undefined, 'unasked は記録しない');
    assert.ok(!fs.existsSync(path.join(s.kit, 'work', 'worst-case')), 'unasked でも work/worst-case/ を消す');
    assert.match(r.stdout, /^書いた: .*adapter-unasked\.txt\n消した: /);
    assert.equal(fs.readFileSync(path.join(s.tmp, 'adapter-unasked.txt'), 'utf8'), '**準備情報にアダプタの記録を足す方法**\n- 足さなかったもの: e2e/screens/会員の一覧/adapter.ts、e2e/screens/会員の一覧/adapter-notes.json、e2e/info/準備情報.json の欄「プロジェクトが持つ部品」の screens/会員の一覧/adapter.ts の件\n- 足す方法: 依頼の文に「既にあるアダプタと記録と準備情報を上書きする」と書いて、同じ依頼をもう一度実行する\n');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});
test('一時フォルダの confirmed-input.json を読めないときと、引数の誤りは、標準エラーの 2 行と終了コード 2 になる', () => {
  const s = setup({});
  try {
    fs.rmSync(path.join(s.tmp, 'confirmed-input.json'));
    const r = run(s);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^理由: .*confirmed-input\.json を読めない\(.*\)。\nユーザーが次にすること: OS の一時フォルダを読めるかを確かめてから、もう一度実行する。\n$/);
    const bad = run(s, '--answer', 'yes');
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^理由: --answer の値/);
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});

test('開く役割.json は、画面を開く利用者が役割の名前のときだけ一時フォルダに作り、ほかのファイルと同じく比べてから写す(違うときは 3 で一覧に出し、keep は写さず、最初の利用者のときは作らない)', () => {
  const s = setup({});
  try {
    fs.mkdirSync(path.join(s.kit, 'info'), { recursive: true });
    fs.writeFileSync(path.join(s.kit, 'info', '準備情報.json'), JSON.stringify({ categories: { 'アカウント': { roles: [{ name: '店長' }, { name: '店員' }] } } }));
    fs.writeFileSync(path.join(s.tmp, 'target.json'), JSON.stringify({ componentName: '会員の一覧' }));
    fs.writeFileSync(path.join(s.tmp, 'kit.json'), JSON.stringify({ authState: { value: '店長', roleAnswers: [{ role: '店長', answer: 'はい', evidence: { file: 'server/a.js', line: 3, quote: 'if (user.role === "STAFF")' } }] } }));
    const restore = () => { fs.mkdirSync(path.join(s.kit, 'work', 'worst-case'), { recursive: true }); fs.writeFileSync(path.join(s.kit, 'work', 'worst-case', 'adapter.ts'), fs.readFileSync(TEMPLATE, 'utf8')); };
    const roleFile = path.join(s.screens, '開く役割.json');
    const ask = run(s);
    assert.equal(ask.status, 3, ask.stderr);
    assert.ok(!fs.existsSync(roleFile), '聞く前は写さない');
    const over = run(s, '--answer', 'overwrite');
    assert.equal(over.status, 0, over.stderr);
    assert.match(over.stdout, /写した: .*開く役割\.json/);
    assert.deepEqual(JSON.parse(fs.readFileSync(roleFile, 'utf8')), { screen: '会員の一覧', role: '店長', evidence: { file: 'server/a.js', line: 3, quote: 'if (user.role === "STAFF")' } });
    restore();
    const same = run(s);
    assert.equal(same.status, 0, same.stderr);
    assert.ok(!/写した: .*開く役割/.test(same.stdout), '同じ中身は写さない');
    fs.writeFileSync(path.join(s.tmp, 'kit.json'), JSON.stringify({ authState: { value: '店員', roleAnswers: [{ role: '店長', answer: 'いいえ', evidence: { file: 'server/a.js', line: 3, quote: 'if (user.role === "STAFF")' } }, { role: '店員', answer: 'はい', evidence: { file: 'server/a.js', line: 4, quote: 'if (user.role === "CLERK")' } }] } }));
    restore();
    const diff = run(s);
    assert.equal(diff.status, 3, diff.stderr);
    assert.match(diff.stdout, /開く役割\.json: 中身が違う/);
    const keep = run(s, '--answer', 'keep');
    assert.equal(keep.status, 0, keep.stderr);
    assert.equal(JSON.parse(fs.readFileSync(roleFile, 'utf8')).role, '店長');
    fs.writeFileSync(path.join(s.tmp, 'kit.json'), JSON.stringify({ authState: { value: '最初の利用者', evidence: { file: 'lib/users.mjs', line: 1, quote: 'export const users' } } }));
    restore();
    const first = run(s, '--answer', 'overwrite');
    assert.equal(first.status, 0, first.stderr);
    assert.ok(!fs.existsSync(path.join(s.tmp, '開く役割.json')), '最初の利用者のときは一時フォルダに作らない');
  } finally {
    fs.rmSync(s.root, { recursive: true, force: true });
  }
});
