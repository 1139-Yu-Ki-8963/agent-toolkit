// テストデータの計画の行ごとに、fixture でデータを作って消し、前とあとの件数が同じかを確かめる。
import { describe, expect } from 'e2e';
import { test } from '../../lib/fixtures.ts';
import { userFor } from '../../lib/users.mjs';

describe('[準備] <工程>-<ID>', { tags: ['prep'] }, () => {
  let before: Record<string, number> = {};
  test.beforeAll(async ({ services }) => {
    before = await services.<サービスの名前>.countRows();
  });
  test('作ったデータを読める', { session: userFor('<呼び名>') }, async ({ services, <fixture の名前> }) => {
    expect(await services.<サービスの名前>.read<データ>(<fixture の名前>.id)).toBeTruthy();
  });
  test('手順の最初の画面に対象のデータが出る', { session: userFor('<呼び名>') }, async ({ app, screen, <fixture の名前> }) => {
    await app.open('<前提条件の「画面:」の URL>');
    await expect(screen.getByText(<fixture の名前>.<画面に出る値>)).toBeVisible();
  });
  test.afterAll(async ({ services }) => {
    expect(await services.<サービスの名前>.countRows()).toEqual(before);
  });
});
