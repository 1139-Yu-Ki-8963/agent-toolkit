#!/usr/bin/env node
// 目的: project-parts.mjs が、プロジェクトの adapter.ts を上書きせず、雛形が新しいときだけ差分と直す提案を出し、info/準備情報.json の欄「プロジェクトが持つ部品」の 1 件を追加するか直すかと、record-preview が書かずに同じか違うかだけを出すか、識別と番号を補うか、前の版の形を補うだけの違いで「違う」にしないかを確かめる。
// 引数: なし(node --test で実行する)
// 読むもの: scripts/project-parts.mjs、assets/adapter.ts
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TEMPLATE, headerOf, lineDiff } from '../project-parts.mjs';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'project-parts.mjs');
const run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });

function kit() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'project-parts-'));
  fs.mkdirSync(path.join(dir, 'info'));
  fs.writeFileSync(path.join(dir, 'info', '準備情報.json'), JSON.stringify({ meta: { x: 1 } }));
  return dir;
}

test('雛形は頭に名前と版と持ち主の行を持つ', () => {
  const t = fs.readFileSync(TEMPLATE, 'utf8');
  assert.deepEqual(headerOf(t).version, '1.0.0');
  assert.equal(t.split('\n')[1], '// プロジェクトが持つ。スキルは上書きしない');
});

test('compare: ファイルがないときと版が同じときは 0、古い版か頭の行がないときは 1 で差分を出し、ファイルを変えない', () => {
  const dir = kit();
  try {
    assert.equal(run('compare', '--kit', dir, '--screen', '会員').status, 0);
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, fs.readFileSync(TEMPLATE, 'utf8'));
    assert.equal(run('compare', '--kit', dir, '--screen', '会員').status, 0);
    // 雛形の版を 0.9.0 に下げ、プロジェクトが追加した行を持つ古い写しを作るため。
    const old = fs.readFileSync(TEMPLATE, 'utf8').replace(/ 1\.0\.0\n/, ' 0.9.0\n') + '// プロジェクトが追加した行\n';
    fs.writeFileSync(f, old);
    const r = run('compare', '--kit', dir, '--screen', '会員');
    assert.equal(r.status, 1);
    // 写しの版と雛形の版の両方を挙げて、雛形が新しいと伝えることを見るため。
    assert.match(r.stdout, /雛形が新しい: .* 0\.9\.0、雛形は 1\.0\.0/);
    // 差分の行頭に、プロジェクトが追加した行が消える行として出ることを見るため。
    assert.match(r.stdout, /^-\/\/ プロジェクトが追加した行$/m);
    assert.equal(fs.readFileSync(f, 'utf8'), old);
    fs.writeFileSync(f, 'export {};\n');
    assert.equal(run('compare', '--kit', dir, '--screen', '会員').status, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('compare と record: 頭の行と準備情報の欄 template に、改名の前のスキルの名前が残っていても、版が同じなら雛形と同じとみなし、1 件のまま記録する', { skip: AJV_SKIP }, () => {
  const dir = kit();
  try {
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    // このスキルは、改名の前に「testing-ui-with-worst-case-data」という名前で、使う人のプロジェクトに adapter.ts を書いた。
    const old = fs.readFileSync(TEMPLATE, 'utf8').replace(headerOf(fs.readFileSync(TEMPLATE, 'utf8')).template, 'testing-ui-with-worst-case-data/adapter.ts');
    fs.writeFileSync(f, old);
    const r = run('compare', '--kit', dir, '--screen', '会員');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^同じか新しい: /);
    for (const check of ['未確認', '合格']) assert.equal(run('record', '--kit', dir, '--screen', '会員', '--wrote', '前の名前の雛形から作った', '--check', check).status, 0);
    const parts = JSON.parse(fs.readFileSync(path.join(dir, 'info', '準備情報.json'), 'utf8'))['プロジェクトが持つ部品'];
    assert.deepEqual(parts.map((x) => [x.template, x.lastCheck]), [['testing-ui-with-worst-case-data/adapter.ts', '合格']]);
    assert.equal(fs.readFileSync(f, 'utf8'), old);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('record: 1 件を追加し、同じファイルの件は番号を保って直し、ほかの値を変えない。形の誤りは 2', { skip: AJV_SKIP }, () => {
  const dir = kit();
  try {
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, fs.readFileSync(TEMPLATE, 'utf8'));
    assert.equal(run('record', '--kit', dir, '--screen', '会員', '--wrote', '雛形から作った', '--check', '未確認').status, 0);
    assert.equal(run('record', '--kit', dir, '--screen', '会員', '--wrote', 'afterOpen に待ちを書いた', '--check', '合格').status, 0);
    const info = JSON.parse(fs.readFileSync(path.join(dir, 'info', '準備情報.json'), 'utf8'));
    assert.deepEqual(info.meta, { x: 1 });
    const parts = info['プロジェクトが持つ部品'];
    assert.match(parts[0].識別, /^[0-9a-f]{12}$/);
    assert.deepEqual(parts, [{ file: 'screens/会員/adapter.ts', template: 'checking-ui-breakage/adapter.ts', version: '1.0.0', wrote: 'afterOpen に待ちを書いた', lastCheck: '合格', 識別: parts[0].識別, 番号: 'B001' }]);
    assert.equal(run('record', '--kit', dir, '--screen', '会員', '--wrote', 'x', '--check', 'たぶん').status, 2);
    assert.equal(run('compare').status, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('record: 前の形の一式は直下の 準備情報.json に記録し、どちらもないときは「記録しない: 前の形」で 0', { skip: AJV_SKIP }, () => {
  const dir = kit();
  try {
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, fs.readFileSync(TEMPLATE, 'utf8'));
    // 前の形に直す: info/ を消し、直下に 準備情報.json を置く。
    fs.rmSync(path.join(dir, 'info'), { recursive: true });
    fs.writeFileSync(path.join(dir, '準備情報.json'), JSON.stringify({ meta: { y: 2 } }));
    const r = run('record', '--kit', dir, '--screen', '会員', '--wrote', '雛形から作った', '--check', '未確認');
    assert.equal(r.status, 0);
    const info = JSON.parse(fs.readFileSync(path.join(dir, '準備情報.json'), 'utf8'));
    assert.deepEqual(info.meta, { y: 2 });
    assert.equal(info['プロジェクトが持つ部品'][0].file, 'screens/会員/adapter.ts');
    assert.equal(fs.existsSync(path.join(dir, 'info')), false);
    fs.rmSync(path.join(dir, '準備情報.json'));
    const r2 = run('record', '--kit', dir, '--screen', '会員', '--wrote', '雛形から作った', '--check', '未確認');
    assert.equal(r2.status, 0);
    assert.match(r2.stdout, /記録しない: 前の形/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('record: アダプタの 1 行目に雛形の行がないときは、版を「なし」として記録し、0', { skip: AJV_SKIP }, () => {
  const dir = kit();
  try {
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'export {};\n');
    assert.equal(run('record', '--kit', dir, '--screen', '会員', '--wrote', '前の版の雛形から作った', '--check', '未確認').status, 0);
    const info = JSON.parse(fs.readFileSync(path.join(dir, 'info', '準備情報.json'), 'utf8'));
    assert.equal(info['プロジェクトが持つ部品'][0].version, 'なし');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('record-preview: 書く中身が今の準備情報と違うときは「違う:」、record のあとは「同じ:」を出し、ファイルを書かない。版は --adapter のファイルから取り、準備情報がないときは「記録しない: 前の形」', { skip: AJV_SKIP }, () => {
  const dir = kit();
  try {
    const work = path.join(dir, 'work', 'worst-case', 'adapter.ts');
    fs.mkdirSync(path.dirname(work), { recursive: true });
    fs.writeFileSync(work, fs.readFileSync(TEMPLATE, 'utf8'));
    const info = path.join(dir, 'info', '準備情報.json');
    const before = fs.readFileSync(info, 'utf8');
    const args = ['--kit', dir, '--screen', '会員', '--wrote', '雛形の何もしない形から作った', '--check', '合格'];
    // 初回は screens/会員/adapter.ts がないので、版を --adapter のファイルから取る。
    const r = run('record-preview', ...args, '--adapter', work);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, `違う: ${info}\n`);
    assert.equal(fs.readFileSync(info, 'utf8'), before);
    const f = path.join(dir, 'screens', '会員', 'adapter.ts');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.copyFileSync(work, f);
    assert.equal(run('record', ...args).status, 0);
    assert.equal(run('record-preview', ...args, '--adapter', work).stdout, `同じ: ${info}\n`);
    assert.equal(run('record-preview', ...args).stdout, `同じ: ${info}\n`);
    assert.equal(run('record-preview', '--kit', dir, '--screen', '会員', '--wrote', 'x', '--check', 'たぶん').status, 2);
    fs.rmSync(path.join(dir, 'info'), { recursive: true });
    assert.match(run('record-preview', ...args, '--adapter', work).stdout, /記録しない: 前の形/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 前の版の準備情報(識別と番号がなく、空の字と、版「なし」を持つ)を持つ一式と、その件と同じアダプタを作る
function oldKit() {
  const dir = kit();
  const f = path.join(dir, 'screens', '会員', 'adapter.ts');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, 'export {};\n');
  const info = path.join(dir, 'info', '準備情報.json');
  const old = {
    meta: { title: '' },
    categories: {
      ログイン: { facts: [{ id: 'a', name: '見分け方', value: '' }], elements: [], urls: { loginUrl: { value: '' }, homeUrl: { value: '' } } },
      環境: { shape: { shape: { value: '立てて止める' }, runningUrl: { value: '' } } },
      データ: { counting: { dbFile: { value: '' } } },
    },
    プロジェクトが持つ部品: [
      { file: 'lib/orders.ts', template: 'なし', version: 'なし', wrote: '注文を作る', lastCheck: '未確認' },
      { file: 'screens/会員/adapter.ts', template: 'checking-ui-breakage/adapter.ts', version: 'なし', wrote: '前の版の雛形から作った', lastCheck: '合格' },
    ],
  };
  fs.writeFileSync(info, JSON.stringify(old, null, 2) + '\n');
  return { dir, info, args: ['--kit', dir, '--screen', '会員', '--wrote', '前の版の雛形から作った', '--check', '合格'] };
}

test('前の版の準備情報(識別と番号がなく、空の字と版「なし」を持つ)でも止まらず、補うだけの違いは「同じ:」にし、書き戻すと補って、「なし」を入れた欄を「警告: 」の行に出す', { skip: AJV_SKIP }, () => {
  const { dir, info, args } = oldKit();
  try {
    assert.equal(run('record-preview', ...args).stdout, `同じ: ${info}\n`);
    const r = run('record', ...args);
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(fs.readFileSync(info, 'utf8'));
    // 件の並びと番号が、前の版の並びのままであることを見るため。
    assert.deepEqual(got['プロジェクトが持つ部品'].map((x) => [x.file, x.番号]), [['lib/orders.ts', 'B001'], ['screens/会員/adapter.ts', 'B002']]);
    assert.equal(got.categories.ログイン.facts[0].番号, 'J001');
    assert.equal(got.categories.環境.shape.runningUrl.value, 'なし');
    assert.match(r.stdout, /^警告: 空の字の欄に「なし」を入れた: \$\.categories\.環境\.shape\.runningUrl\.value。理由: /mu);
    // 値がないのが正しいと決められない欄(消す DB のパス、ログインの URL)は、文で埋めず、空のまま書き戻す。
    assert.equal(got.categories.データ.counting.dbFile.value, '');
    assert.equal(got.categories.ログイン.urls.loginUrl.value, '');
    assert.equal(run('record-preview', ...args).stdout, `同じ: ${info}\n`);
    const again = run('record', ...args);
    assert.doesNotMatch(again.stdout, /警告/u, '補い終わったあとは、警告を出さない');
    // 欄の値が違うときは、補いのほかに違いがあるので「違う:」にする。
    assert.equal(run('record-preview', '--kit', dir, '--screen', '会員', '--wrote', '待ちを書いた', '--check', '合格').stdout, `違う: ${info}\n`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('record: 準備情報が JSON でないときと、部品の記録の形が違うときは、書かずに 2 と、原因ごとの直し方を出す', { skip: AJV_SKIP }, () => {
  const { dir, info, args } = oldKit();
  try {
    const old = JSON.parse(fs.readFileSync(info, 'utf8'));
    old['プロジェクトが持つ部品'][0].lastCheck = 'たぶん合格';
    const text = JSON.stringify(old);
    fs.writeFileSync(info, text);
    for (const c of ['record-preview', 'record']) {
      const r = run(c, ...args);
      assert.equal(r.status, 2);
      assert.match(r.stderr, /^失敗: .*記録が、準備情報の形に合わない.*lastCheck.*\nユーザーが次にすること: .*理由の行の直し方のとおりに直して/u);
      assert.equal(fs.readFileSync(info, 'utf8'), text);
    }
    fs.writeFileSync(info, '{');
    assert.match(run('record', ...args).stderr, /^失敗: .*JSON として読めない.*\nユーザーが次にすること: .*JSON の形に直してから/u);
    // Ajv 一式がない環境では、入れ方を直し方に出す。
    fs.writeFileSync(info, JSON.stringify({ meta: {} }));
    const none = spawnSync(process.execPath, [script, 'record', ...args], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: path.join(dir, 'ない') } });
    assert.equal(none.status, 2);
    assert.match(none.stderr, /Ajv を入れていない.*\nユーザーが次にすること: 中止せずに、AI が、step 1-2 の道具の確かめをもう一度行う。足りないツールがあるときは、step 1-3 で入れてよいかを 1 回だけ聞き、入れるなら step 1-4 で AI が入れて、止まったコマンドを実行し直して続ける。/u);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('リンクを通ったパスで実行しても、何もせずに終わらない(project-parts、make-sample)', () => {
  const dir = kit();
  try {
    const link = path.join(dir, 'リンク');
    fs.symlinkSync(path.join(path.dirname(script), '..'), link);
    for (const f of ['project-parts.mjs', 'make-sample.mjs']) {
      const r = spawnSync(process.execPath, [path.join(link, 'scripts', f)], { encoding: 'utf8' });
      assert.equal(r.status, 2, f);
      assert.notEqual(r.stderr, '', f);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('lineDiff は、消す行に - を、追加する行に + を付ける', () => {
  assert.deepEqual(lineDiff('a\nb\nc', 'a\nx\nc'), ['-b', '+x']);
});
