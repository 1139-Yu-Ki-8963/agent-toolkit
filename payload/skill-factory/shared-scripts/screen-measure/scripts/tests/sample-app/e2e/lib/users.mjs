// e2e の利用者を、secrets/users.env から引く部品(試験用の小さな版)。値(ID とパスワード)は、このファイルだけが読み、出力に出さない。
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const FILE = new URL('../secrets/users.env', import.meta.url);
const nameOf = (key) => key.toLowerCase().replaceAll('_', '-');
const env = existsSync(FILE) ? parseEnv(readFileSync(FILE, 'utf8')) : {};
// 利用者の数を決め打ちにしないため、ID の変数の名前から取り出し、環境変数の並びによらず同じ順で試すため、並べる
const keys = Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Z0-9_]+)_ID$/)?.[1]).filter(Boolean).sort();
const all = keys.map((key) => ({ name: nameOf(key), role: env[`E2E_USER_${key}_ROLE`] ?? '', username: env[`E2E_USER_${key}_ID`], password: env[`E2E_USER_${key}_PASSWORD`] ?? '' }));

export const users = all.map(({ name, role }) => ({ name, role }));
export const loginUsers = users;
export function credentialsFromSecrets() {
  return Object.fromEntries(all.map((u) => [u.name, { username: u.username, password: u.password }]));
}
