#!/usr/bin/env node
// 目的: 集めたアカウントの一覧から、users.env.template と fill-users-env.mjs と既存のアカウント.html(伏せた字を持つ根拠の引用は出さず、DB を読まなかったときはその理由を読んだ範囲に出す)を一時フォルダに作り、雛形がアカウントごとに ID、ROLE、空の PASSWORD の 3 行を持つかを確かめる。
// 引数: "<集めたアカウントの一覧の JSON のパス>" "<書く先のフォルダ>"
// 読むもの: <集めたアカウントの一覧の JSON のパス>、このスクリプトの 1 つ上の assets/fill-users-env.mjs と assets/既存のアカウント.html
// 書くもの: <書く先のフォルダ>/users.env.template、<書く先のフォルダ>/fill-users-env.mjs、<書く先のフォルダ>/info/既存のアカウント.html
// 終了コード: 0 は作った。1 は作った雛形が 3 行の形に合わない。2 は呼び出しの誤りか、一覧か型のファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MASK } from './read-masked.mjs';

const assets = path.join(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), '..', 'assets');
export const FILES = ['users.env.template', 'fill-users-env.mjs', 'info/既存のアカウント.html'];

// 空白、#、引用符、\、$ を持たない値は、引用符なしで書いても fill-users-env.mjs の parseEnvText が同じ値に読み戻す(fill-users-env.mjs と同じ決まり)
export function envValue(v) {
  if (/^[^\s#'"`\\$]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"') && !v.includes('\\')) return `"${v}"`;
  return `\`${v}\``;
}

export function templateOf(list) {
  const lines = [
    '# スキル generating-e2e-users-template が書いた E2E 用の利用者のファイルの雛形。',
    '# このファイルにパスワードを書かない。パスワードは、node fill-users-env.mjs --same で secrets/users.env に入れる。',
    '',
  ];
  for (const a of list.accounts) {
    lines.push(`E2E_USER_${a.name}_ID=${envValue(a.id)}`, `E2E_USER_${a.name}_ROLE=${envValue(a.role)}`, `E2E_USER_${a.name}_PASSWORD=`, '');
  }
  return lines.join('\n');
}

// 雛形が、アカウントごとに ID、ROLE、値が空の PASSWORD の 3 行を持つかを確かめる
export function checkTemplate(text, list) {
  const errors = [];
  const lines = text.split('\n');
  for (const a of list.accounts) {
    for (const key of ['ID', 'ROLE', 'PASSWORD']) {
      const head = `E2E_USER_${a.name}_${key}=`;
      const hit = lines.filter((l) => l.startsWith(head));
      if (hit.length !== 1) errors.push(`${head} の行が ${hit.length} 行ある。1 行にしてください。`);
      else if (key === 'PASSWORD' && hit[0] !== head) errors.push(`${head} の値が空でない。PASSWORD の値を空にしてください。`);
    }
  }
  return errors;
}

// HTML で意味を持つ & < > " を文字参照に置き換える。ID と根拠の引用を、HTML の要素や属性として読ませずに字のまま出すため。& を最初に置き換えて、置き換えた後の & を二重に置き換えない
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 根拠の引用が伏せた字を持つときは、パスワードの位置を HTML に残さないように、引用を出さずにパスと行の番号だけを出す。merge-accounts.mjs が ROLE に区分を足した根拠(note)は、その文を出す
// DB の行の根拠は、問い合わせの全文を「読んだ範囲」に 1 回だけ出すので、「DB の <何回目> 回目の結果の <行の番号> 行目」の短い形にする
export const evidenceText = (e) => (e.note ? e.note : e.query ? `DB の ${e.part || 1} 回目の結果の ${e.row} 行目` : String(e.quote).includes(MASK) ? `${e.path}:${e.line}` : `${e.path}:${e.line}「${e.quote}」`);

export function htmlOf(list, template) {
  const rows = list.accounts.map((a) => `<tr><td class="id"><code>${esc(a.id)}</code></td><td>${esc(a.role)}</td><td>${esc(a.belong || 'なし')}</td><td>${esc(a.assignments.length > 0 ? a.assignments.join('、') : 'なし')}</td><td>${a.evidence.map((e) => `<code>${esc(evidenceText(e))}</code>`).join('<br>')}</td></tr>`);
  const notRead = list.scope.dbNotRead ? [`DB: 読まなかった(${list.scope.dbNotRead.reason})`] : [];
  const scope = [...list.scope.files, ...(list.scope.query ? [`DB: ${list.scope.query}`] : []), ...notRead];
  const values = { 集めた日時: esc(list.collectedAt), 読んだ範囲: esc(scope.length > 0 ? scope.join('、') : 'なし'), 件数: String(list.accounts.length), 行: rows.join('\n') };
  // 型の {{名前}} を値に置き換える。値の中の {{ }} は置き換えない
  return template.replace(/\{\{(集めた日時|読んだ範囲|件数|行)\}\}/g, (m, k) => values[k]);
}

function main(args) {
  const [listPath, outDir, ...extra] = args;
  if (!listPath || !outDir || extra.length > 0) {
    console.error('理由: 引数が、node scripts/build-outputs.mjs "<集めたアカウントの一覧の JSON のパス>" "<書く先のフォルダ>" の形でない。');
    console.error('ユーザーが次にすること: 2 つのパスを渡して、もう一度実行する。');
    process.exit(2);
  }
  let list;
  let fill;
  let html;
  try {
    list = JSON.parse(fs.readFileSync(listPath, 'utf8'));
    fill = fs.readFileSync(path.join(assets, 'fill-users-env.mjs'), 'utf8');
    html = fs.readFileSync(path.join(assets, '既存のアカウント.html'), 'utf8');
  } catch (e) {
    console.error(`理由: 一覧か型のファイルを読めない(${e.message})。`);
    console.error('ユーザーが次にすること: 一覧のパスと、スキルの assets/ の 2 つのファイルを確かめてから、もう一度実行する。');
    process.exit(2);
  }
  if (!Array.isArray(list.accounts) || list.accounts.length === 0) {
    console.error(`理由: ${listPath} に accounts がない。`);
    console.error('ユーザーが次にすること: merge-accounts.mjs で一覧を作り直してから、もう一度実行する。');
    process.exit(2);
  }
  const template = templateOf(list);
  const errors = checkTemplate(template, list);
  for (const m of errors) console.error(m);
  if (errors.length > 0) {
    console.error(`理由: 書いた雛形が、アカウントごとの ID、ROLE、空の PASSWORD の 3 行を持たない(${errors.length} か所。上の行)。`);
    console.error('ユーザーが次にすること: 上の行が指す利用者の ID と ROLE を、集めたアカウントの一覧で確かめてから、もう一度実行する。');
    process.exit(1);
  }
  fs.mkdirSync(path.join(outDir, 'info'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'users.env.template'), template);
  fs.writeFileSync(path.join(outDir, 'fill-users-env.mjs'), fill, { mode: 0o755 });
  fs.writeFileSync(path.join(outDir, 'info', '既存のアカウント.html'), htmlOf(list, html));
  console.log(`書く中身: ${FILES.join('、')}(${list.accounts.length} 件)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main(process.argv.slice(2));
