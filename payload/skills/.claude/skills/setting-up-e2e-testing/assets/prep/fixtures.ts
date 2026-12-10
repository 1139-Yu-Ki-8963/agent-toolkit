// テストデータの fixture。作る中身と消す中身は lib/services/app-data.ts にあり、サービスの関数として呼ぶ。
import { test as base } from '@e2e-dev/web';
import type config from '../e2e.config.ts';
import { newTestId, type <データの型> } from './services/app-data.ts';

export const test = base.extend<{ <fixture の名前>: <データの型> }, {}, typeof config>({
  /** <計画の「作るデータ」の 1 文>。テストのあとに消す。 */
  <fixture の名前>: async ({ services }, use) => {
    const id = newTestId('<工程と ID の短い語>');
    const data = await services.<サービスの名前>.create<データ>(id);
    try {
      await use(data);
    } finally {
      await services.<サービスの名前>.remove<データ>(id);
    }
  },
});
