// 測るテストが失敗したときに、失敗の種類(failure.json の tag)ごとに原因を測り、probe.json に書く。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, OUT, SESSION, SKILL, counts, dbOf, insertState, leftover, newMark, probeHeadings, probeRejected, probeShown, read, removeMarked } from './worst-case-lib.ts';

test('失敗の原因を測る', { session: SESSION }, async ({ app, browser, services }) => {
  test.skip(process.env.WORST_CASE_PROBE !== '1' || !SKILL || !OUT || !existsSync(join(OUT, 'failure.json')), '環境変数 WORST_CASE_PROBE が 1 でないか、点検の一時フォルダに failure.json がない(測るテストが失敗したあとだけ実行する)');
  test.setTimeout(600_000);
  const M = createRequire(import.meta.url)(join(SKILL, 'scripts', 'measure-breaks.js'));
  const F = read('failure.json'), VALUES = read('values.json'), ROWS = read('kit-rows.json'), NORMAL = { child: ROWS.child.row, parent: ROWS.parent ? ROWS.parent.row : null };
  const svc = dbOf(services);
  await app.open(KIT.screen);
  const mark = newMark();
  const parentIds: unknown[] = [];
  // 初めに、頭が目印の行を消し、ほかに頭が WC の行が残っていれば止まる。
  await removeMarked(svc, mark, parentIds);
  await leftover(svc);
  const before = await counts(svc);
  const state = F.detail && typeof F.detail.state === 'string' ? F.detail.state : 'worst';
  const out: Record<string, unknown> = { tag: F.tag };
  try {
    if (F.tag === 'all-rejected') out.columns = await probeRejected(svc, NORMAL, VALUES.sets[state], mark);
    else if (F.tag === 'not-shown') {
      const rows = VALUES.sets[state].slice(0, 1);
      const bad = await insertState(svc, NORMAL, rows, mark, parentIds);
      out.rejected = bad.length > 0;
      out.tries = bad.length ? [] : await probeShown(app, browser, mark, rows);
    } else if (F.tag === 'unknown-headings') {
      const rows = VALUES.sets.sample.slice(0, 1);
      await insertState(svc, NORMAL, rows, mark, parentIds);
      out.columns = await probeHeadings(app, browser, mark, rows, ROWS.row, F.detail.scope);
    }
    writeFileSync(join(OUT, 'probe.json'), JSON.stringify(out, null, 2) + '\n');
  } finally {
    await removeMarked(svc, mark, parentIds);
    const diff = M.countDiff(before, await counts(svc));
    if (diff.length) throw new Error('入れる前とあとで件数が違う: ' + diff.join('、'));
  }
});
