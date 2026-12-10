// e2e の設定。AI の手順を使わないので、agents を書かない。
import { defineConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { <サービスの名前> } from './lib/services/<サービスのファイル>.ts';
// 利用者の ID とパスワードは、lib/users.mjs が secrets/ の 2 つのファイルから読む。この設定には、ID もパスワードも書かない。
import { credentialsFromSecrets } from './lib/users.mjs';

export default defineConfig({
  projectId: '<アプリの名前>-e2e',
  tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],
  workers: 1,
  retries: 0,
  timeout: 120_000,
  assertionTimeout: 10_000,
  reporters: ['list', 'junit', 'markdown'],
  output: 'work/.e2e',
  trace: 'retain-on-failure',
  video: 'off',
  cache: 'off',
  services: { <サービスの名前> },
  credentials: credentialsFromSecrets(),
  targets: [
    {
      name: 'web',
      engine: web({ browser: 'chromium', locale: '<info/準備情報.json の 画面.language.locale の値>' }),
      app: {
        url: 'http://127.0.0.1:0',
        // 起動の待ちの URL は、app の直下に書き、app.command の中に書かない。
        // 起動の待ちの URL のパスは、info/準備情報.json の ログイン.urls.loginUrl の値(公開パスの頭を含む)とする。
        readyUrl: 'http://127.0.0.1:{port}<info/準備情報.json の ログイン.urls.loginUrl の値。例: /login か /app/login>',
        environment: 'test',
        command: {
          executable: '<画面のサーバーを起動するコマンド>',
          args: ['<引数>', '{port}'],
          cwd: '<e2e/ からの相対のフォルダ。例: ..>',
          // サービスが yield した公開の値だけを渡す。秘密の値は渡さない。
          env: ({ services }) => ({ PORT: '{port}', '<アプリが API の URL を読む変数>': services.<サービスの名前>.url, '<アプリが公開の値を読む変数>': services.<サービスの名前>.<公開の値の名前> }),
          startupTimeout: 60_000,
          log: 'work/logs/app.log',
        },
      },
    },
  ],
});
