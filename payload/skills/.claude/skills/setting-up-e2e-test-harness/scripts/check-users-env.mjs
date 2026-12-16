#!/usr/bin/env node
// 目的: secrets/users.env と secrets/generated.env が、利用者ごとに E2E_USER_<名前>_ID、_ROLE、_PASSWORD の 3 行をそろえて持つかと、テストケースの md の呼び名ごとに利用者がいるかを確かめ、JSON 1 つで出す
// 引数: "<e2e のフォルダ>" ["<テストケースの md>" [--alias "<呼び名>=<役割>"...]]。足した利用者のファイルだけを確かめ直すときは "<e2e のフォルダ>" --generated-only
// 読むもの: <e2e のフォルダ>/secrets/users.env、secrets/generated.env(値は出さない)、テストケースの md
// 書くもの: なし(<名前>、呼び名、ファイルの名前、数、除いた利用者の行だけを JSON で標準出力に出し、除いた利用者の行を標準エラーにも出す)
// 終了コード: 0 はどの状態でも(止めない)。2 は呼び出しの誤り
// --alias は、ユーザーが「呼び名は、この _ROLE の利用者を使う」と選んだ組を渡す。その役割の利用者がいるときだけ、その呼び名を missingRoles と missingByName に入れず、出力の aliased に { 呼び名: 役割 } で出す。
// --generated-only のときは、generatedFile、generated と、generated.env の行の problems だけを出す(ユーザーが足した利用者のファイルを書いたあとに確かめ直すため)。
// テストケースの md を渡したときは、前提条件の「だれ:」の呼び名ごとに、_ROLE が呼び名と同じ利用者がいるかも見る。
// users.env の利用者のうち、ID、ROLE、PASSWORD の 3 行がそろわない(行がないか、値が空の)利用者は、使わないので除く。除いた利用者ごとに、「除いた利用者: <名前>。足りない行: <E2E_USER_<名前>_ID などを読点で並べたもの>」の行を出す。
// 出力の roles は、users.env の _ROLE の値の一覧(重ねない)とする。
// 出力に出すのは、<名前>、役割、呼び名、ファイルの名前、数、除いた利用者の行だけとする。ID とパスワードの値は出さない。
// check-e2e-setup.mjs は、関数 readSecrets、inspectSecrets、rolesOf を import して使う。
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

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

// md の最初の表の列「前提条件」の、すべての行の呼び名を集める。
function namesInMd(text) {
  const lines = text.split('\n');
  // 両端の | を除き、逆斜線で逃がした \| では分けずにセルにするため
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    // ``` か ~~~ のコードの囲みの中の表を読まないため
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    // 次の行が区切りの行の、表の見出しの行だけで止まるため
    if (fence || !lines[i].trim().startsWith('|') || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) continue;
    const pc = cells(lines[i]).indexOf('前提条件');
    const names = new Set();
    // 見出しの行と区切りの行を飛ばし、テストケースの表の全行の呼び名を集めるため
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) if (pc >= 0) rolesOf(cells(lines[j])[pc] ?? '').forEach((n) => names.add(n));
    return [...names];
  }
  return [];
}

// secrets の 2 つのファイルの形と、md を渡したときは呼び名ごとの利用者を調べる。戻り値は、出力の JSON の中身(値を持たない)。
export function inspectSecrets(e2eDir, mdPath, aliases = {}) {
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
  if (mdPath === undefined) return out;
  const roleUsers = {};
  const missingByName = {};
  const missingRoles = [];
  const undecidedRoles = [];
  const aliased = {};
  const keysFor = (role) => users.filter((u) => u.role === role).map((u) => u.key);
  // 括弧の全角と半角だけが違う _ROLE の利用者がいる役割は、利用者を足さずに知らせるため、missingRoles と分ける
  const half = (s) => s.replaceAll('（', '(').replaceAll('）', ')');
  const widthByRole = {};
  for (const name of namesInMd(fs.readFileSync(mdPath, 'utf8'))) {
    // 仮-<番号> を持つ、決めていない呼び名に利用者を足さないため
    if (/仮-\d+/.test(name)) { undecidedRoles.push(name); continue; }
    // ユーザーが選んだ役割の利用者がいる呼び名は、利用者を足さないため、その役割の利用者を呼び名の利用者にする
    if (Object.hasOwn(aliases, name) && keysFor(name).length === 0 && keysFor(aliases[name]).length > 0) { roleUsers[name] = keysFor(aliases[name]); aliased[name] = aliases[name]; continue; }
    // 呼び名のままの _ROLE の利用者がいないときは、「A か B」の呼び名を、括弧の外の「か」で分けた役割ごとに見る。
    // 呼び名の全体が括弧の幅だけ違うときは、分けない。分けると、同じ利用者がいるのに役割ごとに足してしまう。
    const whole = keysFor(name).length > 0 || users.some((u) => u.role && half(u.role) === half(name));
    const parts = whole ? [name] : splitOutside(name, 'か').filter(Boolean);
    roleUsers[name] = [...new Set(parts.flatMap(keysFor))];
    const lacking = parts.filter((p) => keysFor(p).length === 0);
    if (lacking.length > 0) missingByName[name] = lacking;
    for (const p of lacking) {
      const near = users.filter((u) => u.role && half(u.role) === half(p)).map((u) => `${u.file} の ${u.key}`);
      if (near.length > 0) widthByRole[p] = near;
      else if (!missingRoles.includes(p)) missingRoles.push(p);
    }
  }
  return { ...out, roleUsers, missingRoles, missingByName, undecidedRoles, widthByRole, aliased };
}

function main(args) {
  const [dir, second, ...rest] = args;
  const generatedOnly = second === '--generated-only';
  const md = generatedOnly ? undefined : second;
  // --alias "<呼び名>=<役割>" の組を取り出し、残りを引数の数の確かめに回すため
  const aliases = {};
  const extra = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--alias' && rest[i + 1]?.includes('=')) { const [k, ...v] = rest[++i].split('='); aliases[k] = v.join('='); } else extra.push(rest[i]);
  }
  const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
  if (!dir || extra.length > 0) stop('引数の数が違う', 'node check-users-env.mjs "<e2e のフォルダ>" ["<テストケースの md>" か --generated-only] の形で実行し直す');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) stop(`e2e のフォルダがない: ${dir}`, 'アプリのリポジトリの e2e/ のパスを渡して実行し直す');
  if (md !== undefined && !fs.existsSync(md)) stop(`テストケースの md がない: ${md}`, 'テストケースの md のパスを直して実行し直す。md を渡さないときは、引数を付けない');
  try {
    const found = inspectSecrets(dir, md, aliases);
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

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
