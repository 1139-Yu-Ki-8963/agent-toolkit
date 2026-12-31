#!/usr/bin/env node
// 目的: 実際のブラウザで、基準の作成(安定しない画面の検出、隠す箇所の確かめ、承認、書き込み)から、同じ版との比べ(差なし)、見た目を変えた版との比べ(差の検出、差の画像、報告の書き込み)までを、スクリプトの順に通しで流して確かめる
// 引数: なし
// 読むもの: 環境変数 VRT_TEST_E2E_NODE_MODULES(e2e の道具を持つ node_modules のパス。ないときは飛ぶ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AJV_SKIP } from '../../../共通/scripts/tests/ajv-skip.mjs';
import { E2E_SKIP, makeKit } from './make-kit.mjs';
import { screenId, writeJson } from '../見た目の差.mjs';
import { checkMasks } from './check-masks-run.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = (script, args, env = {}) => spawnSync(process.execPath, [...(script.includes('shared/') ? [path.join(dir, script)] : [path.join(dir, '見た目の差.mjs'), script.replace(/\.mjs$/, '')]), ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 600000 });
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const html = (def, work, input, out) => node('../../共通/scripts/shared/HTMLを作る.mjs', [path.join(dir, '..', 'assets', def), path.join(work, input), path.join(work, out), '--yes']);

test('基準の作成から差の検出までが、スクリプトの順に通る', { skip: E2E_SKIP || AJV_SKIP, timeout: 1800000 }, () => {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'pipeline-'));
  try {
    const repo = path.join(tmp, 'repo');
    const e2e = makeKit(repo, ['/', '/clock', '/jitter']);
    // 依頼を確定した状態から、計画、撮影、比べまでを流す。戻り値は、作業フォルダと、比べの終了コード。
    const flow = (name, mode, variant, screens = ['/', '/clock', '/jitter']) => {
      const work = path.join(tmp, name);
      fs.mkdirSync(work, { recursive: true });
      writeJson(path.join(work, 'confirmed-request.json'), { repo, screens, mode, widths: [800], schemes: ['light'], user: 'なし' });
      return { work, ...again(work, variant) };
    };
    // 同じ作業フォルダで、計画から比べまでをもう一度流す(隠す箇所を足したあと)。
    const again = (work, variant) => {
      for (const [script, env] of [['../../共通/scripts/shared/書き出す.mjs', {}], ['run-capture.mjs', { VRT_VARIANT: variant }]]) {
        const r = node(script, script.includes('shared/') ? ['決まり/撮影の計画.sql', `一時:=${work}`] : ['--tmp', work], env);
        assert.equal(r.status, 0, `${script}: ${r.stderr}${r.stdout}`);
      }
      const cmp = node('compare-shots.mjs', ['--tmp', work]);
      assert.ok([0, 1].includes(cmp.status), cmp.stderr);
      return { code: cmp.status, result: read(path.join(work, 'result', '結果.json')) };
    };
    const status = (result) => Object.fromEntries(result.items.map((i) => [i.url, i.status]));

    // 1. 基準を作る。読み込みのたびに値が変わる画面は、安定しないとなり、基準にできない。
    const make = flow('make', '基準を作る', 'a');
    assert.deepEqual(status(make.result), { '/': '基準なし', '/clock': '基準なし', '/jitter': '安定しない' });
    assert.equal(node('../../共通/scripts/shared/書き出す.mjs', ['決まり/基準の一覧.sql', `一時:=${make.work}`]).status, 1);

    // 2. 隠す箇所を、根拠つきで足して確かめ、撮り直す。
    const lines = fs.readFileSync(path.join(repo, 'app', 'server.mjs'), 'utf8').split('\n');
    const line = lines.findIndex((l) => l.includes('++counter')) + 1;
    writeJson(path.join(make.work, 'masks-answer.json'), { answers: [{ url: '/jitter', answer: 'はい' }], masks: [{ url: '/jitter', selector: '#j', file: 'app/server.mjs', line, quote: '++counter' }] });
    const cm = checkMasks(make.work, repo);
    assert.equal(cm.status, 0, cm.stdout + cm.stderr);
    const second = again(make.work, 'a');
    assert.deepEqual(status(second.result), { '/': '基準なし', '/clock': '基準なし', '/jitter': '基準なし' }, '隠すと、安定する');

    // 3. 承認を得て基準を書く。
    let r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/基準の一覧.sql', `一時:=${make.work}`]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(html('基準の確認.json', make.work, 'baseline-set.json', 'baseline-preview.html').status, 0);
    const answer = path.join(tmp, 'answer.txt');
    fs.writeFileSync(answer, '書く');
    r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/基準を書く.sql', `一時:=${make.work}`, `答え:=${answer}`]);
    assert.equal(r.status, 0, r.stderr);
    const manifest = read(path.join(e2e, 'screens', screenId('/jitter'), 'vrt', '基準.json'));
    assert.deepEqual(manifest.masks.map((m) => m.selector), ['#j']);
    assert.equal(manifest.approvals.length, 1);

    // 4. 同じ版と比べると、すべて同じ。
    const same = flow('same', '比べる', 'a');
    assert.equal(same.code, 0, JSON.stringify(status(same.result)));
    assert.deepEqual(status(same.result), { '/': '同じ', '/clock': '同じ', '/jitter': '同じ' });

    // 5. 見た目を変えた版と比べると、トップだけに差が出て、差の画像と報告が書かれる。
    const diff = flow('diff', '比べる', 'b');
    assert.equal(diff.code, 1);
    assert.deepEqual(status(diff.result), { '/': '差あり', '/clock': '同じ', '/jitter': '同じ' });
    const top = diff.result.items.find((i) => i.url === '/');
    assert.ok(top.diffPixels > 0 && top.box);
    assert.ok(fs.existsSync(path.join(diff.work, 'result', top.diffFile)));
    assert.equal(html('見た目の差のレポート.json', diff.work, 'result/結果.json', 'result/見た目の差のレポート.html').status, 0);
    r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/結果を書く.sql', '--形', '計画=../references/撮影の計画.schema.json:2:2', `一時:=${diff.work}`, `e2e:=${e2e}`, `計画=${path.join(diff.work, 'plan.json')}`]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(e2e, 'reports', '見た目の差', '見た目の差のレポート.html')));
    r = node('../../共通/scripts/shared/書き出す.mjs', ['決まり/show-results.sql', '--形', '結果=../references/比べた結果.schema.json:2', `結果=${path.join(diff.work, 'result', '結果.json')}`]);
    assert.match(r.stdout, /差あり 1 件/);
    assert.ok(!fs.existsSync(path.join(e2e, 'cases')), '一時のテストと cases/ が残らない');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
