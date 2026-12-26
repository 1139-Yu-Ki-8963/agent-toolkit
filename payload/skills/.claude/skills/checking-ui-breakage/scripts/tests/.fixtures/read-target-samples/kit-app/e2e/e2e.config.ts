import { defineConfig } from 'e2e';
import { credentialsFromSecrets } from './lib/users.mjs';
export default defineConfig({
  tests: ['lib/**/*.e2e.ts', 'cases/**/*.e2e.ts'],
  output: 'work/.e2e',
  log: 'work/logs/app.log',
  credentials: credentialsFromSecrets(),
  targets: [],
});
