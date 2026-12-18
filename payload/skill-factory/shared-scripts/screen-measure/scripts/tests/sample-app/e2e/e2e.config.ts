// e2e の設定(試験用の小さな版)。ID もパスワードも書かず、lib/users.mjs が secrets/ から読む。
import { defineConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { credentialsFromSecrets } from './lib/users.mjs';

export default defineConfig({
  projectId: 'sample-orders-e2e',
  tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],
  workers: 1,
  retries: 0,
  timeout: 120_000,
  assertionTimeout: 10_000,
  reporters: ['list'],
  output: 'work/.e2e',
  trace: 'off',
  video: 'off',
  cache: 'off',
  credentials: credentialsFromSecrets(),
  targets: [
    {
      name: 'web',
      engine: web({ browser: 'chromium', locale: 'ja-JP' }),
      app: {
        url: 'http://127.0.0.1:0',
        readyUrl: 'http://127.0.0.1:{port}/login',
        environment: 'test',
        command: { executable: 'node', args: ['server.mjs'], cwd: '../app', env: { PORT: '{port}' }, startupTimeout: 60_000, log: 'work/logs/app.log' },
      },
    },
  ],
});
