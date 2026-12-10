// 点検用の設定。スキル testing-ui-with-worst-case-data が書いた。準備の一式の設定を読み込み、テストの場所と出力の置き場だけをこのフォルダの中にする。
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import base from '../../e2e.config.ts';

const KIT = fileURLToPath(new URL('../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
// 準備の一式の設定の cwd は、一式のフォルダからの相対なので、このフォルダからの相対に直す。
const cwd = (p?: string) => relative(HERE, resolve(KIT, p ?? '.')) || '.';
const targets: any[] = (base as any).targets ?? [];
if (targets.length !== 1) throw new Error('準備の一式の設定の targets が 1 つに決まらない(' + targets.length + ' 個)');

export default {
  ...base,
  tests: ['*.e2e.ts'],
  output: 'out',
  reporters: ['list'],
  targets: targets.map((t) => {
    const c = t.app?.command;
    if (!c) return t;
    return { ...t, app: { ...t.app, command: { ...c, cwd: cwd(c.cwd), ...(c.log ? { log: 'logs/app.log' } : {}) } } };
  }),
};
