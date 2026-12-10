// 点検用の行をテスト用の DB に入れ、直すところごとに、崩れた要素へ赤い枠を重ねた画面写真を撮る。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONDITIONS, KIT, OUT, PHOTOS_FILE, SESSION, SKILL, counts, dbOf, insertState, leftover, newMark, read, removeMarked, show } from './worst-case-lib.ts';

test('直すところに赤い枠を重ねて撮る', { session: SESSION }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'draft.json')) || !existsSync(join(OUT, 'kit-rows.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダの draft.json と kit-rows.json がない(スキルの実行の間だけ実行する)');
  test.setTimeout(3_600_000);
  const req = createRequire(import.meta.url);
  const M = req(join(SKILL, 'scripts', 'measure-breaks.js'));
  const P = req(join(SKILL, 'scripts', 'take-photos.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json'), DRAFT = read('draft.json'), ROWS = read('kit-rows.json'), NORMAL = { child: ROWS.child.row, parent: ROWS.parent ? ROWS.parent.row : null };
  const svc = dbOf(services);
  await app.open(KIT.screen);
  await leftover(svc);
  const mark = newMark();
  const before = await counts(svc);
  const parentIds: unknown[] = [];
  let current = '';
  let C: any = null;
  let shots: Record<string, { path: string; w: number; h: number }> = {};
  // 切り出す場所が画面の右の外か下の外にあるときは、画面の幅を変えずにスクロールしてから撮り、スクロールした分だけ切り出す場所をずらす。
  // E2E の道具の引数に undefined を入れない。
  const page = {
    evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)),
    screenshot: async (o: any) => {
      const s: number[] = await browser.evaluate((c: any) => { window.scrollTo(Math.max(0, c.x + c.width - window.innerWidth), Math.max(0, c.y + c.height - window.innerHeight)); return [window.scrollX, window.scrollY]; }, o.clip);
      const k = s.join('-');
      const cssW: number = await browser.evaluate(() => window.innerWidth);
      if (!shots[k]) {
        const path: string = await app.screenshot('worst-case-' + k);
        const png = readFileSync(path);
        shots[k] = { path, w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
      }
      const shot = shots[k];
      // 写真の画素の幅を CSS の幅で割った比で、切り出す場所を写真の画素に合わせる。
      const ratio = shot.w / cssW;
      const vw = shot.w / ratio, vh = shot.h / ratio;
      // 切り出す場所は、左上も含めて写真の中に収める。
      const x = Math.min(Math.max(0, o.clip.x - s[0]), vw - 1), y = Math.min(Math.max(0, o.clip.y - s[1]), vh - 1);
      const clip = { x, y, width: Math.max(1, Math.min(o.clip.width, vw - x)), height: Math.max(1, Math.min(o.clip.height, vh - y)) };
      // take-photos.js の shoot は、写真を返す関数として呼び、そろった写真を自分で書く。切り出した写真は、撮った写真の隣に書いて、中身を返す。
      const cut: string = shot.path.replace(/\.png$/, '') + '-cut.png';
      await C.crop(shot.path, cut, clip, ratio);
      return readFileSync(cut);
    },
  };
  const visit = async (cond: string, state: string, fn: any) => {
    if (state !== current) {
      await removeMarked(svc, mark, parentIds);
      await insertState(svc, NORMAL, VALUES.sets[state], mark, parentIds);
      current = state;
    }
    const o = M.contextOptions(CONFIG, cond);
    await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    await show(app, browser, mark, VALUES.sets[state]);
    await M.prepare(page, cond);
    // 画面の高さをページの高さ(2400px まで)に合わせてから枠を重ね、画面の全体を撮り、スキルのツールのフォルダのブラウザで、枠のまわりを切り出す。
    const size: number[] = await browser.evaluate(() => [window.innerWidth, document.documentElement.scrollHeight]);
    await browser.setViewport({ width: size[0], height: Math.min(Math.max(1, size[1]), 2400) });
    shots = {};
    return fn(page);
  };
  try {
    C = await P.cropper(CONFIG.tools);
    // 写真の一覧 out の fixes.<番号> は、sample、worst と、描いた赤い枠の数 frames(下書きの photo.frames が空のときは 0)を持つ。そのまま書く。
    const out = await P.photosWith(CONFIG, DRAFT, visit);
    writeFileSync(join(OUT, PHOTOS_FILE), JSON.stringify(out, null, 2) + '\n');
  } finally {
    // 行を消してから、切り出しのブラウザを閉じる。行を消すのが落ちても、ブラウザは閉じる。
    try {
      await removeMarked(svc, mark, parentIds);
    } finally {
      if (C) await C.close();
    }
    const diff = M.countDiff(before, await counts(svc));
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
