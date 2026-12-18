// ログインの setup。利用者ごとにログインし、利用者の名前でログインの状態を保存する。
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { loginUsers } from './users.mjs';

for (const u of loginUsers) {
  test.setup(`${u.name} でログインする`, { sessions: [u.name] }, async ({ app, screen, session }) => {
    const user = credentials.user(u.name);
    await app.open('/login');
    await screen.getByLabel('ユーザー名').fill(user.username);
    await screen.getByLabel('パスワード').fill(user.password);
    await screen.getByRole('button', 'ログインする').tap();
    await expect(screen.getByRole('heading', '注文の検索')).toBeVisible();
    await session.save(u.name);
  });
}
