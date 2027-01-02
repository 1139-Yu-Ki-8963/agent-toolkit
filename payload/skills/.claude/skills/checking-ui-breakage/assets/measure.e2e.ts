// 点検用の行をテスト用の DB に入れ、5 つの条件と 6 つのデータの状態で、画面の要素ごとの数を測る。スキル checking-ui-breakage が書いたテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONDITIONS, FACTS_FILE, KIT, OUT, SESSION, SKILL, allRejectedError, canNarrow, counts, dbOf, failureOf, insertState, leftover, markColumnOf, newMark, read, removeMarked, rowProbes, show, shownCount } from './worst-case-lib.ts';

test('点検用の行を入れて画面を測る', { session: SESSION }, async ({ app, browser, services }) => {
  test.skip(!SKILL || !OUT || !existsSync(join(OUT, 'measure.json')) || !existsSync(join(OUT, 'kit-rows.json')), '環境変数 WORST_CASE_SKILL と WORST_CASE_OUT か、点検の一時フォルダの measure.json と kit-rows.json がない(スキルの実行の間だけ実行する)');
  test.setTimeout(3_600_000);
  // 前の実行の failure.json を消す。手順が、前の実行の失敗の種類で分かれないようにするため。
  rmSync(join(OUT, 'failure.json'), { force: true });
  const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
  const VALUES = read('values.json'), CONFIG = read('measure.json'), ROWS = read('kit-rows.json'), NORMAL = { child: ROWS.child.row, parent: ROWS.parent ? ROWS.parent.row : null };
  const svc = dbOf(services);
  await app.open(KIT.screen);
  await leftover(svc);
  const mark = newMark();
  const before = await counts(svc);
  // 画面に出る子の表の行(KIT.login があるときは、その人の行)の数。表の全部の件数ではなく、この数で、0 件と 1 件の状態を作れるかを決める。
  const shown = await shownCount(svc);
  const parentIds: unknown[] = [];
  const rejected: unknown[] = [];
  let current = '', narrowed = true;
  await browser.addInitScript(() => {
    (window as any).__worstCaseErrors = [];
    addEventListener('error', (e) => (window as any).__worstCaseErrors.push(String(e.message)));
    addEventListener('unhandledrejection', (e) => (window as any).__worstCaseErrors.push(String(e.reason)));
  });
  // E2E のパッケージの引数に undefined を入れない。
  const page = { evaluate: (fn: any, arg?: any) => (arg === undefined ? browser.evaluate(fn) : browser.evaluate(fn, arg)) };
  // 絞り込みの欄がない画面と、点検用の行が絞り込みの欄が探す列に識別用の文字を持たない画面(識別用の文字を入れる列がなく、その列が項目の列)は、識別用の文字を持つ行だけを画面に出せない。画面に出る子の表の行がほかにあるときは、識別用の文字を持つ行だけが画面に要る 0 件と 1 件の状態を、測らずに「作れない」として rejected に置く。
  await markColumnOf(svc);
  const unmakeable = !canNarrow() && shown > 0 ? ['empty', 'one'] : [];
  const visit = async (cond: string, state: string, fn: any) => {
    if (unmakeable.includes(state)) return null;
    if (state !== current) {
      await removeMarked(svc, mark, parentIds);
      const bad = await insertState(svc, NORMAL, VALUES.sets[state], mark, parentIds);
      for (const x of bad) rejected.push(...M.rejectedFor(VALUES, state, x.index, x.reason));
      current = state;
      const all = allRejectedError(state, VALUES.sets[state].length, bad);
      if (all) throw all;
    }
    const o = M.contextOptions(CONFIG, cond);
    await browser.setViewport(o.viewport);
    await browser.emulateMedia({ colorScheme: o.colorScheme, reducedMotion: 'reduce' });
    if (!(await show(app, browser, mark, VALUES.sets[state]))) narrowed = false;
    await M.prepare(page, cond);
    return fn(page, await browser.evaluate(() => (window as any).__worstCaseErrors || []));
  };
  try {
    const runs = (await M.measureWith(CONFIG, visit, { conditions: CONDITIONS, rows: rowProbes(VALUES, NORMAL), rejected })).filter((r: unknown) => r !== null);
    // 作れない理由は、レポートの答えにそのまま出るので、使う人が読む文で書く。
    for (const st of unmakeable) rejected.push(...M.unmakeableFor(VALUES, st, KIT.filter ? 'この画面の絞り込む欄は、点検用の行だけを選び出せない(欄が探す列が項目の列で、点検用の識別用の文字を入れられない)ので、テスト用の DB にあるほかの行が一緒に出て、0 件と 1 件の状態は作れない' : KIT.login ? 'この画面は、ログインした人に結ぶ行をすべて出し、絞り込む欄もないので、テスト用の DB にあるほかの行が一緒に出て、0 件と 1 件の状態は作れない' : 'この画面は、表の行をすべて出し、絞り込む欄もないので、テスト用の DB にあるほかの行が一緒に出て、0 件と 1 件の状態は作れない'));
    if (canNarrow() && !narrowed && shown > 0) for (const st of ['empty', 'one']) rejected.push(...M.unmakeableFor(VALUES, st, '絞り込む欄で点検用の行だけに絞り込めず、テスト用の DB にあるほかの行が一緒に出たので、0 件と 1 件の状態は作れない'));
    writeFileSync(join(OUT, FACTS_FILE), JSON.stringify({ runs, rejected, db: true }) + '\n');
  } catch (e) {
    // 3 つの種類の失敗のときだけ、種類と中身を failure.json に書いてから失敗する。
    const f = failureOf(e);
    if (f) writeFileSync(join(OUT, 'failure.json'), JSON.stringify(f, null, 2) + '\n');
    throw e;
  } finally {
    await removeMarked(svc, mark, parentIds);
    const diff = M.countDiff(before, await counts(svc));
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
