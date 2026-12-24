#!/usr/bin/env node
// 目的: 利用者の一覧から、<アプリのリポジトリのパス>/e2e/secrets/users.env を、ファイルがないときだけ、雛形 assets/users.env.template を埋めて書く(PASSWORD は空、権限は 600。書けないときは、別の方法で書かずに終了コード 2 で終わる。secrets/ のフォルダを作るときは権限 700)。既にあるときは開かず、書かず、追加する行を標準出力に出す。git のリポジトリの中で、まだ除外されていないときだけ、git の除外のファイルに、git のルートからの e2e/secrets/ のパスの 1 行を追加する。
// 引数: "<一時フォルダのパス>" "<アプリのリポジトリのパス>"
// 読むもの: <一時フォルダのパス>/利用者の一覧.json、このスクリプトの 1 つ上の assets/users.env.template、git の設定(git rev-parse と git check-ignore の結果)、git の除外のファイル(行を追加するとき)。形のファイル references/利用者の一覧.schema.json、references/書いた結果.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <アプリのリポジトリのパス>/e2e/secrets/users.env(ないときだけ)、git の除外のファイル(追加するときだけ 1 行)、<一時フォルダのパス>/書いた結果.json。標準出力に、書いたかと、追加する行(既にあるとき)と、git の除外の扱いを出す
// 終了コード: 0 は書いたか、既にあるので書かなかった。2 は呼び出しの誤りか、一覧か雛形か git の除外のファイルを読めないか、users.env か git の除外のファイルか書いた結果.json を書けない。一時フォルダの JSON が形に合わないか、形を確かめられないときも 2
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShaped, writeShaped, stopOnShapeError } from './shape-guard.mjs';
import { inspectTarget, USERS_ENV } from './inspect-target.mjs';
import { LIST_FILE } from './check-users.mjs';

export const WRITTEN_FILE = '書いた結果.json';
const TEMPLATE = path.join(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), '..', 'assets', 'users.env.template');

// 空白、#、引用符、\、$ を持たない値は、引用符なしで書く。ほかは、値が持たない引用符で囲む(.env の読み方で同じ値に読み戻すため)
export function envValue(v) {
  // 値の一部だけを見て引用符を省かないように、先頭から末尾まで、.env で特別な意味を持つ字がないかを見る
  if (/^[^\s#'"`\\$]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"') && !v.includes('\\')) return `"${v}"`;
  return `\`${v}\``;
}

// 利用者ごとの ID、ROLE、空の PASSWORD の 3 行(と空行)
export const linesOf = (u) => [`E2E_USER_${u.name}_ID=${envValue(u.id)}`, `E2E_USER_${u.name}_ROLE=${envValue(u.role)}`, `E2E_USER_${u.name}_PASSWORD=`];

// 雛形を埋めた中身と、利用者ごとの PASSWORD の行の番号を返す
export function fillTemplate(template, list) {
  // 利用者の組の間だけに空行を置き、末尾の空行を除く(雛形の {{利用者}} の後ろに改行があるため)
  const body = list.users.map((u) => [...linesOf(u), ''].join('\n')).join('\n').replace(/\n$/, '');
  // ID と呼び名の $ を、置き換えの記号として読ませないため、関数で渡す
  const text = template.replace('{{利用者}}', () => body);
  const passwordLines = {};
  // 値が空の PASSWORD の行だけを数える(ユーザーがパスワードを書く行の番号を、枠の表に出すため)。行の全体が一致するものに限り、# の説明の行を数えない
  text.split('\n').forEach((l, i) => { const m = /^E2E_USER_(.+)_PASSWORD=$/.exec(l); if (m) passwordLines[m[1]] = i + 1; });
  return { text, passwordLines };
}

export function writeUsersEnv(tmp, repo) {
  const list = readShaped(path.join(tmp, LIST_FILE));
  const target = inspectTarget(repo);
  const file = path.join(path.resolve(repo), USERS_ENV);
  const out = { usersEnv: target.usersEnv, written: false, passwordLines: [], inGit: target.inGit, excludeFile: target.excludeFile, excludeAdded: false };
  const report = [];
  if (target.usersEnvExists) {
    // 既にあるファイルは、パスワードを持ちうるので開かず、書かない
    report.push(`users.env は既にあるので、開かず、書かなかった: ${target.usersEnv}`, '追加する行(このファイルにない利用者の行だけを、ユーザーが追加する):', ...list.users.flatMap((u) => linesOf(u)));
  } else {
    const { text, passwordLines } = fillTemplate(fs.readFileSync(TEMPLATE, 'utf8'), list);
    // secrets/ のフォルダは、ほかの人が中を見られないように、権限 700 で作る(前からあるフォルダの権限は変えない)
    const secretsDir = path.dirname(file);
    const made = !fs.existsSync(secretsDir);
    fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
    if (made) fs.chmodSync(secretsDir, 0o700);
    // 調べたあとにほかの人が users.env を作っていても上書きしないように、ファイルがないときだけ書く指定(wx)にする
    fs.writeFileSync(file, text, { mode: 0o600, flag: 'wx' });
    fs.chmodSync(file, 0o600);
    out.written = true;
    out.passwordLines = Object.entries(passwordLines).map(([name, line]) => ({ name, line }));
    report.push(`users.env を書いた: ${target.usersEnv}(${list.users.length} 人、PASSWORD は空、権限は 600。secrets/ のフォルダを作ったときは権限 700)`);
  }
  if (!target.inGit) report.push('git のリポジトリの外なので、git の除外の行を追加しなかった。');
  else if (target.ignored) report.push('git の除外に e2e/secrets/ が既にあるので、追加しなかった。');
  else if (target.excludeFile) {
    const prev = fs.existsSync(target.excludeFile) ? fs.readFileSync(target.excludeFile, 'utf8') : '';
    fs.mkdirSync(path.dirname(target.excludeFile), { recursive: true });
    fs.appendFileSync(target.excludeFile, `${prev === '' || prev.endsWith('\n') ? '' : '\n'}${target.excludeLine}\n`);
    out.excludeAdded = true;
    report.push(`git の除外のファイルに ${target.excludeLine} の 1 行を追加した: ${target.excludeFile}`);
  }
  writeShaped(path.join(tmp, WRITTEN_FILE), out);
  return { out, report };
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tmp, repo, ...extra] = process.argv.slice(2);
  if (!tmp || !repo || extra.length > 0) {
    console.error('理由: 引数が、node scripts/write-users-env.mjs "<一時フォルダのパス>" "<アプリのリポジトリのパス>" の形でない。');
    console.error('ユーザーが次にすること: 2 つのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  let r;
  try { r = stopOnShapeError(() => writeUsersEnv(tmp, repo)); } catch (e) {
    console.error(`理由: 利用者の一覧か雛形か git の除外のファイルを読めないか、users.env か git の除外のファイルを書けない(${e.code || e.name}${e.path ? `: ${e.path}` : ''})。書けないときは、別の方法で書かずに止まる。`);
    console.error('ユーザーが次にすること: 一時フォルダに利用者の一覧があって書けるかと、アプリのリポジトリの e2e のフォルダと、git の除外のファイルに書けるか(Claude Code の設定やサンドボックスが、secrets/ への書き込みを禁じていないか)を確かめてから、もう一度依頼する。');
    process.exit(2);
  }
  console.log(r.report.join('\n'));
}
