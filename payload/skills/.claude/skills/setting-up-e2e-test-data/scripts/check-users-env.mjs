#!/usr/bin/env node
// 目的: secrets/users.env と secrets/generated.env が、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行をそろえて持つかと、テストケースの JSON の呼び名ごとに利用者がいるかを確かめ、JSON 1 つで出す
// 引数: "<e2e のフォルダ>" ["<テストケースの JSON>"]。追加した利用者のファイルだけを確かめ直すときは "<e2e のフォルダ>" --generated-only
// 読むもの: <e2e のフォルダ>/secrets/users.env、secrets/generated.env(値は出さない)、テストケースの JSON
// 書くもの: なし(<名前>、呼び名、ファイルの名前、数、除いた利用者の行だけを JSON で標準出力に出し、除いた利用者の行を標準エラーにも出す)
// 終了コード: 0 はどの状態でも(止めない)。2 は呼び出しの誤り
// --generated-only のときは、generatedFile、generated と、generated.env の行の problems だけを出す(ユーザーが追加した利用者のファイルを書いたあとに確かめ直すため)。
// テストケースの JSON を渡したときは、前提条件の「だれ:」の呼び名ごとに、_ROLE が呼び名と同じ利用者がいるかも見る。
// users.env の利用者のうち、ID、ROLE、PASSWORD の 3 行がそろわない(行がないか、値が空の)利用者は、使わないので除く。除いた利用者ごとに、「除いた利用者: <名前>。足りない行: <E2E_USER_<名前>_ID などを読点で並べたもの>」の行を出す。
// 出力の roles は、users.env の _ROLE の値の一覧(重ねない)とする。
// 出力に出すのは、<名前>、役割、呼び名、ファイルの名前、数、除いた利用者の行だけとする。ID とパスワードの値は出さない。
// check-e2e-setup.mjs は、関数 readSecrets、inspectSecrets、rolesOf を import して使う。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readJsonFile, casesTable } from './test-cases-json.mjs';
import { loadRoleMap, rolesForName, splitNameByKa, NO_ROLE_MAP_REASON, roleMapLine } from './test-cases.mjs';

// users.env を先に読む順を 1 か所で決め、check-e2e-setup.mjs も同じ名前を使うため
export const SECRET_FILES = ['users.env', 'generated.env'];
// 変数の名前から <名前> と行の種類(ID、ROLE、PASSWORD)を取り出すため
const VAR = /^E2E_USER_([A-Za-z0-9_]+)_(ID|ROLE|PASSWORD)$/;

// <名前> を英小文字にし、_ を - にした字(利用者の名前。ログインの状態の名前)。
export const userName = (key) => key.toLowerCase().replaceAll('_', '-');

// secrets の 2 つのファイルを読み、利用者ごとの { file, key, name, role, id, password } の配列と、ファイルごとの読み取りの結果を返す。値を持つので、出力に出さない。
// 利用者は、users.env が先で、ファイルの中は <名前> の順。ファイルがないときは、そのファイルの利用者を 0 人とする。
// users.env の利用者のうち 3 行がそろわないものは、users に入れず、excluded に { key, name, missing(足りない変数の名前の配列) } で入れる。
export function readSecrets(e2eDir) {
  const users = [];
  const excluded = [];
  const files = {};
  for (const file of SECRET_FILES) {
    const p = path.join(e2eDir, 'secrets', file);
    if (!fs.existsSync(p)) { files[file] = { exists: false, other: 0 }; continue; }
    const env = parseEnv(fs.readFileSync(p, 'utf8'));
    const byKey = new Map();
    let other = 0;
    for (const [k, v] of Object.entries(env)) {
      const m = k.match(VAR);
      if (!m) { other++; continue; }
      if (!byKey.has(m[1])) byKey.set(m[1], {});
      byKey.get(m[1])[m[2]] = v;
    }
    files[file] = { exists: true, other };
    // 利用者の順を、ファイルの中の <名前> の順に決めるため
    for (const key of [...byKey.keys()].sort()) {
      const x = byKey.get(key);
      const missing = ['ID', 'ROLE', 'PASSWORD'].filter((k) => (x[k] ?? '') === '').map((k) => `E2E_USER_${key}_${k}`);
      // 既存の利用者(users.env)の 3 行がそろわない利用者を使わないため
      if (file === 'users.env' && missing.length > 0) { excluded.push({ key, name: userName(key), missing }); continue; }
      users.push({ file, key, name: userName(key), id: x.ID, role: x.ROLE, password: x.PASSWORD });
    }
  }
  return { users, files, excluded };
}

// 除いた利用者 1 人の、出力の行。
export const excludedLine = (x) => `除いた利用者: ${x.key}。足りない行: ${x.missing.join('、')}`;

// 括弧(半角と全角)と鉤括弧の外の字で区切る。
function splitOutside(s, sep) {
  const out = [''];
  let depth = 0;
  for (const c of s) {
    // 「店員(北店、南店)」の中の「、」で呼び名を分けないように、括弧と鉤括弧の深さを数えるため
    if ('(（「'.includes(c)) depth++;
    else if (')）」'.includes(c) && depth > 0) depth--;
    if (c === sep && depth === 0) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim());
}

// 前提条件の「だれ:」の語を、括弧と鉤括弧の外の「、」で分けた呼び名の配列(空の語と「ログインしていない」を除く)。
export function rolesOf(pre) {
  // 前提条件の「だれ: 〜。」の語から呼び名を取り出し、check-e2e-setup.mjs も同じ分け方を使うため
  return splitOutside(pre.match(/だれ: ([^。]+)。/)?.[1] ?? '', '、').filter((s) => s && s !== 'ログインしていない');
}

// テストケースの JSON の、すべてのテストケースの実施する利用者の呼び名を集める(前提条件の 1 文にして、rolesOf で分ける)。
function namesInCases(file) {
  const names = new Set();
  for (const r of casesTable(readJsonFile(file)).rows) rolesOf(r[5] ?? '').forEach((n) => names.add(n));
  return [...names];
}

// secrets の 2 つのファイルの形と、テストケースの JSON を渡したときは呼び名ごとの利用者を調べる。戻り値は、出力の JSON の中身(値を持たない)。
export function inspectSecrets(e2eDir, casesPath) {
  const { users, files, excluded } = readSecrets(e2eDir);
  const problems = [];
  for (const file of SECRET_FILES) if (files[file].other > 0) problems.push(`${file}: E2E_USER_<名前>_ID、_ROLE、_PASSWORD の形でない変数が ${files[file].other} 個`);
  for (const u of users) {
    const where = `${u.file} の ${u.key}`;
    // 利用者の名前とログインの状態の名前を決まった字にするため
    if (!/^[A-Z0-9_]+$/.test(u.key)) problems.push(`${where}: 名前が英大文字と数字と _ だけの字でない`);
    for (const [k, v] of [['ID', u.id], ['ROLE', u.role], ['PASSWORD', u.password]]) if (v === undefined) problems.push(`${where}: _${k} の行がない`); else if (v === '') problems.push(`${where}: _${k} の値が空`);
    // 短いパスワードを使わないため
    if (u.password && u.password.length < 6) problems.push(`${where}: パスワードが 6 字より短い`);
    if (u.file === 'generated.env' && !u.key.startsWith('E2E_')) problems.push(`${where}: 名前が E2E_ で始まらない`);
    if (u.file === 'generated.env' && u.id && !u.id.startsWith('e2e-')) problems.push(`${where}: ID が e2e- で始まらない`);
  }
  const inUsers = new Set(users.filter((u) => u.file === 'users.env').map((u) => u.key));
  for (const u of users) if (u.file === 'generated.env' && inUsers.has(u.key)) problems.push(`${u.key}: users.env と generated.env の両方にある`);
  const out = {
    usersFile: files['users.env'].exists ? 'ある' : 'ない',
    generatedFile: files['generated.env'].exists ? 'ある' : 'ない',
    users: users.filter((u) => u.file === 'users.env').map((u) => u.key),
    // users.env の _ROLE の値の一覧(重ねず、users の順に最初に出た順)。準備情報の アカウント.roles の行は、この順に並ぶ。
    roles: [...new Set(users.filter((u) => u.file === 'users.env' && u.role).map((u) => u.role))],
    generated: users.filter((u) => u.file === 'generated.env').map((u) => u.key),
    excluded: excluded.map(excludedLine),
    problems,
  };
  if (casesPath === undefined) return out;
  const roleUsers = {};
  const missingByName = {};
  const missingRoles = [];
  const undecidedRoles = [];
  const unmappedNames = [];
  // プロジェクトが持つ利用者の呼び名の対応(e2e/info/利用者の呼び名.json。無くてもよい)。形の外れは problems に出す。
  const { map: roleMap, errors: roleMapErrors } = loadRoleMap(e2eDir);
  problems.push(...roleMapErrors);
  // 括弧の全角と半角だけが違う _ROLE の利用者がいる役割は、利用者を追加せずに知らせるため、missingRoles と分ける
  const half = (s) => s.replaceAll('（', '(').replaceAll('）', ')');
  const widthByRole = {};
  for (const name of namesInCases(casesPath)) {
    // 仮-<番号> を持つ、決めていない呼び名に利用者を追加しないため
    if (/仮-\d+/.test(name)) { undecidedRoles.push(name); continue; }
    // 利用者を引く順は、(1) 役割の名前が呼び名と一字も違わない利用者、(2) 対応のファイルで引いた役割の利用者、(3)「A か B」の呼び名を分けた役割(rolesForName)。
    const got = rolesForName(name, users, roleMap);
    roleUsers[name] = [...new Set(got.roles.flatMap((x) => x.users.map((u) => u.key)))];
    // どの順でも当たらない呼び名は、全体が括弧の幅だけ違うときは分けない(分けると、同じ利用者がいるのに役割ごとに追加してしまう)。
    // 幅だけが違う利用者がいないときは、「A か B」を括弧の外の「か」で分けた役割ごとに見る。
    const whole = users.some((u) => u.role && half(u.role) === half(name));
    const lacking = got.mapped ? got.roles.filter((x) => x.users.length === 0).map((x) => x.role) : (whole ? [name] : splitNameByKa(name));
    if (lacking.length > 0) missingByName[name] = lacking;
    if (!got.mapped && !whole) unmappedNames.push(name);
    for (const p of lacking) {
      const near = users.filter((u) => u.role && half(u.role) === half(p)).map((u) => `${u.file} の ${u.key}`);
      if (near.length > 0) widthByRole[p] = near;
      else if (!missingRoles.includes(p)) missingRoles.push(p);
    }
  }
  // 対応のファイルにも、字の同じ役割にもなく、利用者のいない呼び名ごとの、対応のファイルに足す行(保留の理由は「呼び名の対応が無い」)
  const roleMapLines = unmappedNames.map((n) => `${NO_ROLE_MAP_REASON}: ${n}。追加する行: ${roleMapLine(n)}`);
  return { ...out, roleUsers, missingRoles, missingByName, undecidedRoles, widthByRole, unmappedNames, roleMapLines };
}

function main(args) {
  const [dir, second, ...extra] = args;
  const generatedOnly = second === '--generated-only';
  const casesPath = generatedOnly ? undefined : second;
  const stop = (m, fix) => { console.error(`理由: 呼び出しの誤り: ${m}。`); console.error(`ユーザーが次にすること: ${fix}。`); process.exit(2); };
  if (!dir || extra.length > 0) stop('引数の数が違う', 'node check-users-env.mjs "<e2e のフォルダ>" ["<テストケースの JSON>" か --generated-only] の形で実行し直す');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) stop(`e2e のフォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す');
  if (casesPath !== undefined && !fs.existsSync(casesPath)) stop(`テストケースの JSON がない: ${casesPath}`, 'テストケースの JSON のパスを直して実行し直す。JSON を渡さないときは、引数を付けない');
  try {
    const found = inspectSecrets(dir, casesPath);
    if (generatedOnly) {
      console.log(JSON.stringify({ generatedFile: found.generatedFile, generated: found.generated, problems: found.problems.filter((p) => p.includes('generated.env')) }, null, 2));
    } else {
      console.log(JSON.stringify(found, null, 2));
      for (const l of found.excluded) console.error(l);
    }
  } catch (e) {
    stop(`secrets/ のファイルを読めない(${e.code ?? 'ファイルの形が .env の形でない'})`, '使う人が secrets/users.env と secrets/generated.env の権限と形(E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行)を直してから実行し直す');
  }
  process.exit(0);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
