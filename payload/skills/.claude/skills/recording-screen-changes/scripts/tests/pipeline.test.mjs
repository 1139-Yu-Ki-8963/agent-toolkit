#!/usr/bin/env node
// 目的: 架空のアプリと実際のブラウザで、作業の前と後の撮影、比べ、利用者の切り替え、隠す箇所、証跡の残し方、レポートの幅 1360 と 390 の表示を通しで確かめる
// 引数: なし
// 読むもの: 環境変数 RSC_TEST_E2E_NODE_MODULES(e2e のパッケージを持つ node_modules のパス。ないときは飛ぶ)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(環境変数 RSC_TEST_KEEP があるときは残す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { E2E_SKIP, makeKit } from './make-kit.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const files = (root) => fs.readdirSync(root, { recursive: true }).filter((f) => fs.statSync(path.join(root, f)).isFile()).sort();
const snapshot = (root) => Object.fromEntries(files(root).map((f) => [f, fs.readFileSync(path.join(root, f)).toString('base64')]));

test('作業の前と後の撮影からレポートまで', { skip: E2E_SKIP, timeout: 900000 }, async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rsc-pipe-')));
  const repo = path.join(tmp, 'repo');
  const { e2e, secrets } = makeKit(repo);
  const clean = (textOrBytes, where) => { for (const v of secrets) assert.ok(!textOrBytes.includes(v), `${where} に ID かパスワードがある`); };
  fs.mkdirSync(path.join(e2e, 'info'), { recursive: true });
  const settingsFile = path.join(e2e, 'info', '作業の前後の設定.json');
  let n = 0;
  const run = (request, variant = 'a') => {
    const work = path.join(tmp, `work-${++n}`);
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, '依頼.json'), JSON.stringify(request));
    const r = spawnSync(process.execPath, [path.join(dir, '画面の記録.mjs'), 'record-screens', '--request', path.join(work, '依頼.json'), '--tmp', work, '--repo', repo], { encoding: 'utf8', env: { ...process.env, RSC_VARIANT: variant }, timeout: 600000 });
    clean(r.stdout + r.stderr, '標準出力か標準エラー');
    if (r.status !== 0) return { ...r, out: null };
    clean(fs.readFileSync(path.join(work, '出力.json'), 'utf8'), '出力.json');
    const written = spawnSync(process.execPath, [path.join(dir, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/check-written.sql', `一時:=${work}`], { encoding: 'utf8' });
    assert.equal(written.status, 0, written.stderr);
    const shown = spawnSync(process.execPath, [path.join(dir, '../../共通/scripts/shared', '書き出す.mjs'), '決まり/まとめ.sql/show-lines.sql', `フォルダ:=${work}`], { encoding: 'utf8' });
    assert.equal(shown.stdout, r.stdout, '表示の行が同じ');
    return { ...r, out: read(path.join(work, '出力.json')) };
  };
  const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r; };
  const byPath = (result) => Object.fromEntries(result.画面.map((s) => [s.パス, s]));
  const screens = ['/', '/tall', '/same', '/parts'].map((p) => ({ パス: p }));

  // 前。設定のファイルは、ないときに初めの値で作り、あるときは書き換えない。
  fs.writeFileSync(settingsFile, JSON.stringify({ 反映の方法: '未記入', 撮る幅: [1280, 375], 隠す箇所: [] }));
  const settingsBefore = fs.readFileSync(settingsFile, 'utf8');
  const before = ok(run({ 動作: '前', アプリのリポジトリ: repo, 画面: [...screens, { パス: '/jitter' }, { パス: '/moved' }, { パス: '/admin', 名前: '管理の画面' }, { パス: '/nothing' }] }));
  assert.equal(fs.readFileSync(settingsFile, 'utf8'), settingsBefore);
  assert.match(before.stdout, /^証跡のフォルダ: \//);
  assert.match(before.stdout, /反映の方法: 未記入/);
  const evidence = before.out.証跡のフォルダ;
  const record = read(path.join(evidence, '前の記録.json'));
  const states = Object.fromEntries(record.画面.map((s) => [s.パス, [s.状態, s.利用者]]));
  assert.deepEqual(states['/'], ['撮れた', 'staff']);
  assert.deepEqual(states['/admin'], ['撮れた', 'boss'], '1 人目で開けない画面は 2 人目で開く');
  assert.equal(states['/jitter'][0], '安定しない');
  assert.equal(states['/nothing'][0], '開けない');
  assert.equal(states['/moved'][0], '開けない', '転送した先が 404 の画面は開けない');
  assert.match(record.画面.find((s) => s.パス === '/moved').理由, /404/);
  assert.equal(record.画面.at(-1).写真[0].ファイル, null);
  assert.equal(fs.readFileSync(path.join(repo, 'e2e', 'reports', '作業の前後', '.gitignore'), 'utf8'), '*\n');
  assert.ok(!fs.existsSync(path.join(e2e, 'cases')), '一時のテストが残らない');

  // 画面を変えずに後を撮る。
  const frozen = snapshot(evidence);
  const same = ok(run({ 動作: '後', 証跡のフォルダ: evidence }));
  assert.match(same.stdout, /^レポート: .*後-1.*\n結果: .*後-1/);
  assert.match(same.stdout, /反映されていない疑い: /);
  const r1 = read(path.join(same.out.後のフォルダ, '結果.json'));
  for (const p of ['/', '/tall', '/same', '/admin']) assert.equal(byPath(r1)[p].結果, '変わらない', p);
  assert.equal(byPath(r1)['/jitter'].結果, '比べられない');
  assert.equal(byPath(r1)['/admin'].利用者, 'boss');
  assert.equal(r1.画面[0].修正, null);
  assert.equal(r1.反映されていない疑い, true);

  // 色と高さを変えて撮る。証跡のフォルダを言わないときは、いちばん新しい証跡を使う。
  const fixes = Array.from({ length: 12 }, (_, i) => `直し ${i + 1}`);
  const frozen2 = snapshot(evidence);
  const changed = ok(run({ 動作: '後', 修正の一覧: [{ パス: '/', 修正: fixes }] }, 'b'));
  assert.ok(changed.out.後のフォルダ.endsWith('後-2'));
  const r2 = read(path.join(changed.out.後のフォルダ, '結果.json'));
  assert.equal(byPath(r2)['/'].結果, '変わった');
  assert.equal(byPath(r2)['/tall'].結果, '変わった');
  assert.match(byPath(r2)['/tall'].幅ごと[0].理由, /高さ/);
  assert.equal(byPath(r2)['/same'].結果, '変わらない');
  assert.ok(byPath(r2)['/'].幅ごと[0].違う所);
  assert.deepEqual(byPath(r2)['/tall'].修正, []);
  assert.equal(r2.反映されていない疑い, false);
  // 変わった部品、消えた部品、増えた部品を、値と一緒に出す。同じ変更は 1 つにまとめる。
  const parts = byPath(r2)['/parts'].幅ごと[0].変更点;
  const rows = Object.fromEntries(parts.一覧.map((c) => [c.部品, [c.種類, c.場所.length, c.変更.map((x) => `${x.項目} ${x.前} → ${x.後}`).join('、')]]));
  assert.deepEqual(rows, {
    '切り替え「未発送だけ」': ['変わった', 1, '状態 オフ → オン'],
    '囲み「佐藤商店」': ['変わった', 3, rows['囲み「佐藤商店」'][2]],
    'リンク「並べ替え」': ['消えた', 1, ''],
    'ボタン「一括で発送する」': ['変わった', 1, '幅 160 → 320'],
    '文字「3 件を表示中」': ['増えた', 1, ''],
  });
  assert.match(rows['囲み「佐藤商店」'][2], /角丸 4 → 12、内側の余白 12 → 16/);
  assert.ok(parts.つられて変わった部品.includes('文字「奥付」'));
  assert.deepEqual(byPath(r2)['/tall'].幅ごと[0].変更点.一覧.map((c) => [c.種類, c.部品, c.場所.length]), [['増えた', '文字「注文 31」', 10]]);
  assert.equal(byPath(r2)['/same'].幅ごと[0].変更点, null);
  assert.match(fs.readFileSync(path.join(evidence, '前の部品', '画面04-1280.json'), 'utf8'), /ログイン中: \(伏せた\)/);
  const now = snapshot(evidence);
  for (const [f, v] of Object.entries(frozen2)) assert.equal(now[f], v, `前からある ${f} が変わった`);
  for (const f of Object.keys(frozen)) assert.equal(now[f], frozen[f]);
  assert.ok(!fs.existsSync(path.join(e2e, 'cases')));

  // 番号とファイルが付いた修正と、撮っていない画面の修正と、画面が決まらない修正を渡す。
  const listed = ok(run({ 動作: '後', 証跡のフォルダ: evidence, 呼び出し元: 'fixing-ui-breakage', 修正の一覧: [{ パス: '/', 修正: [{ 番号: 4, 文: '見出しを折り返した', ファイル: ['src/home.tsx'] }] }, { パス: '/not-shot', 修正: ['撮っていない画面の直し'] }], 画面が決まらない修正: [{ 番号: 7, 文: '共通のボタンの色を直した', ファイル: ['src/button.css'] }] }, 'b'));
  const r3 = read(path.join(listed.out.後のフォルダ, '結果.json'));
  assert.deepEqual(byPath(r3)['/'].修正, [{ 番号: 4, 文: '見出しを折り返した', ファイル: ['src/home.tsx'] }]);
  assert.deepEqual(r3.撮った画面にない修正.map((g) => [g.パス, g.修正.length]), [['/not-shot', 1], [null, 1]]);
  assert.equal('撮った画面にない修正' in r2, false, '今の形の依頼の結果は、欄が増えない');

  // 後で開けなくなった画面は、比べられない。
  const closed = ok(run({ 動作: '後', 証跡のフォルダ: evidence }, 'c'));
  const admin = byPath(read(path.join(closed.out.後のフォルダ, '結果.json')))['/admin'];
  assert.equal(admin.結果, '比べられない');
  assert.equal(admin.後の状態, '開けない');

  // 毎回変わる所を、設定の隠す箇所に入れると比べられる。
  fs.writeFileSync(settingsFile, JSON.stringify({ 反映の方法: '未記入', 撮る幅: [800], 隠す箇所: [{ パス: '/jitter', セレクタ: '#j' }] }));
  const masked = ok(run({ 動作: '前', アプリのリポジトリ: repo, 画面: [{ パス: '/jitter' }] }));
  const r4 = ok(run({ 動作: '後', 証跡のフォルダ: masked.out.証跡のフォルダ, 修正の一覧: [] }));
  const jitter = read(path.join(r4.out.後のフォルダ, '結果.json'));
  assert.equal(jitter.画面[0].結果, '変わらない');
  assert.equal(jitter.反映されていない疑い, false, '修正が 1 件もないときは疑いを出さない');

  // 1 つも開けない前は、証跡を残さない。
  const count = fs.readdirSync(path.join(e2e, 'reports', '作業の前後')).length;
  const none = run({ 動作: '前', アプリのリポジトリ: repo, 画面: [{ パス: '/nothing' }] });
  assert.equal(none.status, 5);
  assert.match(none.stderr, /理由: 1 つの画面も開けなかった/);
  assert.equal(fs.readdirSync(path.join(e2e, 'reports', '作業の前後')).length, count);

  // 証跡のどのファイルも、ID とパスワードを持たない。
  const reports = path.join(repo, 'e2e', 'reports');
  for (const f of files(reports)) clean(fs.readFileSync(path.join(reports, f)), f);

  // アプリのリポジトリを持たない前の依頼は、--repo のフォルダを使う。
  const noRepo = ok(run({ 動作: '前', 画面: [{ パス: '/' }] }));
  assert.equal(noRepo.out.アプリのリポジトリ, repo);

  // レポートを、通信なしで、幅 1360 と 390 で開く。
  const req = createRequire(path.join(process.env.RSC_TEST_E2E_NODE_MODULES, 'loader.cjs'));
  const pw = await import(pathToFileURL(req.resolve('playwright-core')).href);
  const browser = await (pw.chromium ?? pw.default.chromium).launch();
  try {
    for (const width of [1360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const requests = [];
      page.on('request', (q) => { if (!/^(file|data):/.test(q.url())) requests.push(q.url()); });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(pathToFileURL(path.join(changed.out.後のフォルダ, '作業の前後のレポート.html')).href);
      // 配色を切り替えるボタンは画面に固定なので、先頭に戻してから重なりを測る。
      const layout = () => page.evaluate(() => {
        scrollTo(0, 0);
        const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const boxes = [...document.querySelectorAll('header h1,header .times,header .counts,nav h2,nav button,main h2,main .path,main .tools button,main .seg button,main .legend,main h3,main .shot,main .marked,main .items button,main .changes>button,main li,main .fixes>button,.so-theme-toggle')].map((e) => [e, e.getBoundingClientRect()]);
        const overlap = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const [a, x] = boxes[i];
          const [b, y] = boxes[j];
          if (a.contains(b) || b.contains(a)) continue;
          if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) overlap.push(`${a.textContent.slice(0, 20)} / ${b.textContent.slice(0, 20)}`);
        }
        return { wide, overlap };
      });
      assert.deepEqual(await layout(), { wide: 0, overlap: [] }, `幅 ${width}`);
      assert.equal(await page.locator('main .path').count(), 0, '名前がパスと同じなら、パスを出さない');
      assert.equal(await page.locator('main li').count(), 5);
      await page.getByRole('button', { name: '残り 7 件を開く' }).click();
      assert.equal(await page.locator('main li').count(), 12);
      await page.getByRole('button', { name: '違うところに色を付ける' }).click();
      assert.equal(await page.locator('main .shot img.over').count(), 1);
      assert.deepEqual(await layout(), { wide: 0, overlap: [] }, `幅 ${width}(開いたあと)`);
      if (process.env.RSC_TEST_KEEP) await page.screenshot({ path: path.join(tmp, `report-${width}.png`), fullPage: true });
      // 一覧の行を押すと、変更点の詳細が開き、閉じると、絵の同じ番号だけが強調されている。
      await page.locator('nav button', { hasText: '/parts' }).click();
      assert.equal(await page.locator('main .items button').count(), 5);
      await page.locator('main .items button', { hasText: '一括で発送する' }).click();
      assert.equal(await page.locator('#detail[open] h2').textContent(), 'ボタン「一括で発送する」の幅が変わった');
      assert.equal(await page.locator('#detail .cropbox').count(), 2);
      assert.equal(await page.locator('#detail tbody tr').count(), 1);
      assert.equal(await page.evaluate(() => { const d = document.getElementById('detail'); return d.scrollWidth - d.clientWidth; }), 0, `幅 ${width}(詳細)`);
      if (process.env.RSC_TEST_KEEP) await page.screenshot({ path: path.join(tmp, `detail-${width}.png`) });
      await page.getByRole('button', { name: '次の変更点を見る' }).click();
      assert.match(await page.locator('#detail .dfoot').textContent(), /5 件のうち \d 件目/);
      await page.getByRole('button', { name: '前の変更点を見る' }).click();
      await page.getByRole('button', { name: '閉じる' }).click();
      assert.equal(await page.locator('#detail[open]').count(), 0);
      assert.equal(await page.locator('main .mark.on').count(), 1);
      assert.equal(await page.locator('main .size b').textContent(), '幅 +160');
      await page.getByRole('button', { name: '幅 375px' }).click();
      await page.locator('main .items button', { hasText: '佐藤商店' }).click();
      assert.match(await page.locator('#detail[open]').textContent(), /同じ変更の数3 か所/);
      await page.getByRole('button', { name: '閉じる' }).click();
      assert.equal(await page.locator('main .mark.on').count(), 3);
      // 種類で絞り込むと、その種類の行だけが残る。
      await page.getByRole('button', { name: '消えた 1' }).click();
      assert.equal(await page.locator('main .items button').count(), 1);
      await page.getByRole('button', { name: 'すべて 5' }).click();
      await page.locator('main .follow').click();
      assert.deepEqual(await layout(), { wide: 0, overlap: [] }, `幅 ${width}(変更点)`);
      if (process.env.RSC_TEST_KEEP) await page.screenshot({ path: path.join(tmp, `parts-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: '幅 1280px' }).click();
      if (process.env.RSC_TEST_KEEP) await page.screenshot({ path: path.join(tmp, `parts-wide-${width}.png`), fullPage: true });
      // 作業の前の写真に入れ替えて、元の大きさで開く。
      await page.getByRole('button', { name: '作業の前', exact: true }).click();
      assert.equal(await page.locator('main .shot img').count(), 1);
      await page.locator('main .shot').first().click();
      assert.equal(await page.locator('dialog[open] img').count(), 1);
      await page.getByRole('button', { name: '閉じる' }).click();
      await page.getByRole('button', { name: /変わらない画面 .* 件を開く/ }).click();
      await page.locator('nav button', { hasText: '/same' }).click();
      assert.equal(await page.getByRole('button', { name: '違うところに色を付ける' }).count(), 0);
      await page.locator('nav button', { hasText: '/nothing' }).click();
      assert.match(await page.locator('main').textContent(), /開けなかった/);
      assert.deepEqual({ requests, errors }, { requests: [], errors: [] });
      await page.close();
    }
    for (const width of [1360, 390]) {
      const view = await browser.newPage({ viewport: { width, height: 900 } });
      await view.goto(pathToFileURL(path.join(listed.out.後のフォルダ, '作業の前後のレポート.html')).href);
      assert.equal(await view.locator('main .fixes li').textContent(), '番号 4 見出しを折り返したsrc/home.tsx');
      assert.match(await view.locator('.unplaced').innerText(), /撮った画面にない修正 2 件[\s\S]*\/not-shot[\s\S]*撮っていない画面の直し[\s\S]*番号 7 共通のボタンの色を直した[\s\S]*src\/button\.css/);
      assert.equal(await view.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `幅 ${width}(撮った画面にない修正)`);
      if (process.env.RSC_TEST_KEEP) await view.screenshot({ path: path.join(tmp, `listed-${width}.png`) });
      await view.close();
    }
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(same.out.後のフォルダ, '作業の前後のレポート.html')).href);
    assert.match(await page.locator('.warn').textContent(), /反映されていない疑い/);
    assert.match(await page.locator('main').textContent(), /修正の記録なし/);
  } finally {
    await browser.close();
  }
  if (process.env.RSC_TEST_KEEP) console.log(`残した: ${tmp}`); else fs.rmSync(tmp, { recursive: true, force: true });
});
