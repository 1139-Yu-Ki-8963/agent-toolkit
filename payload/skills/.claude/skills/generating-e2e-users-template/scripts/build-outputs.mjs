#!/usr/bin/env node
// 目的: 集めたアカウントの一覧から、users.env.template と fill-users-env.mjs と既存のアカウント.html(伏せた字を持つ根拠と宣言の行の引用は出さず、DB を読まなかったときはその理由を読んだ範囲に出し、step 4-1 の表示と同じ条件で、アカウントごとのファイルにだけある権限と DB に権限がないことを表の欄に、DB の行の数と利用者の数が合わないことと、削除のフラグと有効期間を見ていない列と、ファイルにだけある権限を持つ利用者の数と、宣言したファイルと、アカウントの行でないとした ID を持つ行(noAccountFiles の idLines)を表の前に、宣言したファイルの外にある ID の一覧と、宣言したファイルの ID の、ほかのファイルの行を表の後ろに出す)を一時フォルダに作り、雛形がアカウントごとに ID、ROLE、空の PASSWORD の 3 行を持つかを確かめる。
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

// アカウントごとの「ファイルにだけある権限」の欄。step 4-1 の塊と同じ条件で、DB に権限がないことと、ファイルにだけある権限を出す
const fileOnlyCell = (a) => {
  const lines = [
    ...(a.noDbPermission ? ['DB に権限がない(DB に行があるが、権限が 1 つもない。ファイルの権限をすべてここに置いた)'] : []),
    ...((a.fileOnlyPermissions || []).length > 0 ? [(a.fileOnlyPermissions || []).join('、')] : []),
  ];
  return lines.length > 0 ? lines.map(esc).join('<br>') : 'なし';
};

// step 4-1 の前置きの行のうち、HTML の「読んだ範囲」と表に出さない行(DB の行の数と利用者の数が合わないこと、削除のフラグと有効期間を見ていない列、宣言したファイル)を、step 4-1 と同じ条件と字で作る
// (雛形の ROLE がファイルの記載より少ない理由と、雛形に入らなかった ID を、あとで HTML を見た人が知るため)
export function htmlNotes(list) {
  const notes = [];
  if (list.dbCount && list.dbCount.rows !== list.dbCount.people) notes.push(`DB の行の数と利用者の数が合わない: 行 ${list.dbCount.rows}、利用者 ${list.dbCount.people} 人(利用者の表に、同じ利用者の行が 2 つ以上ある。有効期間ごとの行など)`);
  if (list.notChecked && list.notChecked.length > 0) notes.push(`削除のフラグと有効期間を見ていない: 列 ${list.notChecked.join('、')}(この列の値で無効の利用者を除いていない)`);
  const fileOnly = list.accounts.filter((a) => (a.fileOnlyPermissions || []).length > 0).length;
  if (fileOnly > 0) notes.push(`ファイルにだけある権限を持つ利用者の数: ${fileOnly} 人(ファイルの権限が、DB のその利用者の権限にないので、ROLE に並べていない)`);
  const d = list.scope.declared;
  // 宣言の行の引用が伏せた字を持つときは、根拠の引用と同じく、引用を出さずにパスと行の番号だけを出す
  if (d) notes.push(`宣言したファイル: ${d.path}:${d.line}${String(d.quote).includes(MASK) ? '' : `「${d.quote}」`}`);
  if (list.notAccountIdLines && list.notAccountIdLines.length > 0) notes.push(`アカウントの行でないとした、ID を持つ行: ${list.notAccountIdLines.join('、')}(この行のアカウントは、雛形に入れていない)`);
  return notes;
}

// 宣言したファイルがあるときの、宣言したファイルの外にある ID の一覧と、宣言したファイルの ID の、ほかのファイルの行(step 4-1 と同じ見出しと 1 行の形)
export function htmlOutside(list) {
  if (!list.scope.declared) return '';
  const byIdOf = (rows) => [...(rows || []).reduce((m, o) => m.set(o.id, [...(m.get(o.id) || []), o]), new Map())];
  const items = (rows) => {
    const li = byIdOf(rows).map(([id, rs]) => `<li><code>${esc(id)}</code>: ${esc(rs.map((o) => `${o.source}(${o.active}、権限: ${o.permission || 'なし'}、所属: ${o.belong || 'なし'}、区分: ${o.title || 'なし'})`).join('、'))}</li>`);
    return `<ul>\n${li.length > 0 ? li.join('\n') : '<li>なし</li>'}\n</ul>`;
  };
  return [
    '<h2>宣言したファイルの外にある ID の一覧</h2>',
    items(list.outsideDeclared),
    '<h2>宣言したファイルの ID の、ほかのファイルの行(ROLE と区分に入れていない)</h2>',
    items(list.otherRowsOfDeclared),
  ].join('\n');
}

export function htmlOf(list, template) {
  const rows = list.accounts.map((a) => `<tr><td class="id"><code>${esc(a.id)}</code></td><td>${esc(a.role)}</td><td>${esc(a.belong || 'なし')}</td><td>${esc(a.assignments.length > 0 ? a.assignments.join('、') : 'なし')}</td><td>${fileOnlyCell(a)}</td><td>${a.evidence.map((e) => `<code>${esc(evidenceText(e))}</code>`).join('<br>')}</td></tr>`);
  const notRead = list.scope.dbNotRead ? [`DB: 読まなかった(${list.scope.dbNotRead.reason})`] : [];
  const scope = [...list.scope.files, ...(list.scope.query ? [`DB: ${list.scope.query}`] : []), ...notRead];
  const values = {
    集めた日時: esc(list.collectedAt),
    読んだ範囲: esc(scope.length > 0 ? scope.join('、') : 'なし'),
    件数: String(list.accounts.length),
    注記: htmlNotes(list).map((n) => `<p>${esc(n)}</p>`).join('\n'),
    行: rows.join('\n'),
    宣言したファイルの外: htmlOutside(list),
  };
  // 型の {{名前}} を値に置き換える。値の中の {{ }} は置き換えない
  return template.replace(/\{\{(集めた日時|読んだ範囲|件数|注記|行|宣言したファイルの外)\}\}/g, (m, k) => values[k]);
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
