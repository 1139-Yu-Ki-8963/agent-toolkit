// 画面に出る子の表の行のうち主キーが最小の行と、その行が結ぶ親の行を読み(行がないときは列の一覧から作り)、kit-rows.json に書く。スキル testing-ui-with-worst-case-data が書いたテスト。
import { test } from '@e2e-dev/web';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, OUT, SESSION, assertScreenUsable, columnsOf, dbOf, flatRow, leftover, markCandidates, normalRow } from './worst-case-lib.ts';

test('ふだんの 1 行を読む', { session: SESSION }, async ({ app, browser, services }) => {
  test.skip(!OUT, '環境変数 WORST_CASE_OUT がない(スキルの実行の間だけ実行する)');
  // 初めに、画面を開く利用者で画面を開けるかを確かめる(開けないときは、調べて合わせずに、利用者を聞く)。
  await app.open(KIT.screen);
  await assertScreenUsable(browser);
  const svc = dbOf(services);
  await leftover(svc);
  const n = await normalRow(svc);
  const doc = {
    built: n.built === true,
    child: { table: KIT.child.table, row: n.child },
    parent: n.parent && KIT.parent ? { table: KIT.parent.table, row: n.parent } : null,
    row: flatRow(n),
    columns: await columnsOf(svc),
    marks: await markCandidates(svc),
  };
  writeFileSync(join(OUT, 'kit-rows.json'), JSON.stringify(doc, null, 2) + '\n');
});
