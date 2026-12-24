// e2e の利用者を、secrets/ の 2 つのファイルから引く部品と、このアプリで追加した利用者を追加する部品と消す部品。
// secrets/ のファイルは、このファイルだけが読む。値を出力に出さない。
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const FILES = ['../secrets/users.env', '../secrets/generated.env'].map((p) => new URL(p, import.meta.url));
// <名前> を英小文字にし、_ を - にした字が、利用者の名前(ログインの状態の名前)。
const nameOf = (key) => key.toLowerCase().replaceAll('_', '-');
// 既存の利用者(users.env)のうち、ID、ROLE、PASSWORD の 3 行がそろわない利用者は、使わないので除く。generated.env の利用者は、このスキルが 3 行そろえて書くので除かない。
function readUsers(file, dropIncomplete) {
  if (!existsSync(file)) return [];
  const env = parseEnv(readFileSync(file, 'utf8'));
  const whole = (k) => ['ID', 'ROLE', 'PASSWORD'].every((x) => (env[`E2E_USER_${k}_${x}`] ?? '') !== '');
  // ID の変数の名前から利用者の名前を取り出し、順がいつも同じになるように名前の順に並べる
  const keys = Object.keys(env).map((k) => k.match(/^E2E_USER_([A-Z0-9_]+)_ID$/)?.[1]).filter(Boolean).filter((k) => !dropIncomplete || whole(k)).sort();
  return keys.map((key) => ({ name: nameOf(key), role: env[`E2E_USER_${key}_ROLE`] ?? '', username: env[`E2E_USER_${key}_ID`], password: env[`E2E_USER_${key}_PASSWORD`] ?? '' }));
}
const [existing, added] = FILES.map((f, i) => readUsers(f, i === 0));

export const users = [...existing, ...added].map(({ name, role }) => ({ name, role }));

export function userFor(role) {
  const u = users.find((x) => x.role === role);
  if (!u) throw new Error(`利用者がいない: ${role}`);
  return u.name;
}

export function credentialsFromSecrets() {
  return Object.fromEntries([...existing, ...added].map((u) => [u.name, { username: u.username, password: u.password }]));
}

// 準備情報の アカウント.addMethod が「テストの中で作る」で始まるときは true にする。generated.env の利用者は、テストの中で作るので、テストの前にはいない。
const ADDED_IN_TEST = <true か false>;
// テストの前にいる利用者(ログインの setup を作る利用者)。ADDED_IN_TEST のときは、users.env の利用者だけ。
export const loginUsers = (ADDED_IN_TEST ? existing : [...existing, ...added]).map(({ name, role }) => ({ name, role }));

// generated.env の利用者の役割の一覧。サービスは、役割ごとに addUser を呼ぶ。
export const addedRoles = [...new Set(added.map((u) => u.role))];

// 役割が role の generated.env の利用者を、このアプリに追加し、{ id }(ログインのユーザー名)を返す。すでにあるときは、パスワードを入れ直す。
// db は、lib/data.ts の DB の操作に渡すのと同じ接続(サービスが作って渡す)。中身は、調べた追加の仕方(準備情報の アカウント.addMethod)で書く。
export async function addUser(role, db) {
  const u = added.find((x) => x.role === role);
  if (!u) throw new Error(`追加する利用者がいない: ${role}`);
  /* <このアプリで u.username と u.password の利用者を、u.role の役割で、db で追加する> */
  return { id: u.username };
}

// generated.env の利用者と、その利用者を指す行を、このアプリから消し、消した利用者の数を返す。users.env の利用者は消さない。db は addUser と同じ接続。
export async function removeUsers(db) {
  let removed = 0;
  for (const u of added) { /* <このアプリから u.username の利用者を、db で消し、消せたら removed に 1 を加える> */ }
  return removed;
}
