import { writeFileSync } from 'node:fs';
import { test } from '@e2e-dev/web';

// 検査のスクリプトとは別のプロセスで動くので、利用者の名前と画面の URL と書く先を、環境変数で受け取る
const { AXE_LOGIN_USER, AXE_LOGIN_SCREEN, AXE_LOGIN_OUT } = process.env as Record<string, string>;

test('ログインの状態を取り出す', { session: AXE_LOGIN_USER }, async ({ app, browser }) => {
  await app.open(AXE_LOGIN_SCREEN);
  const origin = await browser.evaluate(() => ({ origin: location.origin, localStorage: Object.keys(localStorage).map((name) => ({ name, value: localStorage.getItem(name) })) }));
  writeFileSync(AXE_LOGIN_OUT, JSON.stringify({ cookies: await browser.cookies(), origins: [origin] }), { mode: 0o600 });
});
