// ログインの setup。テストの前にいる利用者(loginUsers)ごとにログインし、利用者の名前でログインの状態を保存する。テストは session: userFor('<呼び名>') で戻す。
import { test } from '@e2e-dev/web';
// credentials は、e2e 0.26.1 が test の引数でなく、パッケージ e2e から export するので、import で受ける。
import { credentials, expect } from 'e2e';
import { loginUsers } from './users.mjs';

for (const u of loginUsers) {
  test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async ({ app, screen, session }) => {
    const user = credentials.user(u.name);
    await app.open('<ログインの画面の URL>');
    await screen.getByLabel('<ユーザー名の欄のラベル>').fill(user.username);
    await screen.getByLabel('<パスワードの欄のラベル>').fill(user.password);
    await screen.getByRole('button', '<ログインのボタンの文言>').tap();
    // session.save はログインの成否を確かめないので、ログインのあとの画面にだけある部品を確かめてから保存する。
    await expect(screen.getByRole('<ログインのあとの部品の役割>', '<名前>')).toBeVisible();
    await session.save(u.name);
  });

  // このファイルだけを実行したときに setup が実行されるように、保存した状態を戻すテストを置く。
  test(`${u.name} のログインの状態を戻すと最初の画面が出る`, { session: u.name }, async ({ app, screen }) => {
    await app.open('<ログインのあとの最初の画面の URL>');
    await expect(screen.getByRole('<ログインのあとの部品の役割>', '<名前>')).toBeVisible();
  });
}
