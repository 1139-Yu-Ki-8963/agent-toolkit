#!/usr/bin/env node
// 目的: 画面を開ける役割の根拠の行を、AI の読みでなくスクリプトで出す。画面のサーバー側のスクリプト(target.json の serverCode)にある、権限の判定の行(例: if (user.kind === "STAFF"))を、ファイルと行と引用の組で出す。AI は、出た組から、役割ごとの答え(はい、いいえ、決まらない)と根拠を選ぶ。
// 引数: --tmp <一時フォルダ> [--root <作業フォルダ(既定は今のフォルダ)>]
// 読むもの: <一時フォルダ>/target.json の serverCode(作業フォルダからの相対パスの一覧)と、そのファイル。名前が .env で始まるファイルと secrets/ の下のファイルは、開かない
// 書くもの: <一時フォルダ>/auth-lines.json(組 { file, line, quote } の配列。ファイルの名前の順、行の順)。標準出力に「根拠の候補: <ファイル>:<行>: <引用>」の行
// 終了コード: 0 は書いた(組が 0 件のこともある)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 使い方: node find-auth-lines.js --tmp <一時フォルダ> [--root <作業フォルダ>]
'use strict';
const fs = require('fs');
const path = require('path');

const USAGE = '使い方: node find-auth-lines.js --tmp <一時フォルダ> [--root <作業フォルダ>]\n';
// 権限の判定の行の形。利用者の種類や役割を比べる式、役割や権限を確かめる関数の呼び出し、権限のデコレータ、権限がないときの応答。
const AUTH = [
  /\b(?:user|currentUser|current_user|session\.user|req\.user|ctx\.user|me|account|principal)\??\.(?:kind|role|roles|type|isAdmin|is_admin|isStaff|is_staff|is_superuser|permissions?|authority|authorities)\b/,
  /\b(?:hasRole|hasAnyRole|hasPermission|hasAuthority|requireRole|requireAdmin|requirePermission|authorize|isAllowed|can)\s*\(/,
  /@(?:login_required|permission_required|roles_required|PreAuthorize|Secured|RolesAllowed|RequireRole)\b/,
  /\b(?:403|Forbidden|Unauthorized|AccessDenied|PermissionDenied)\b/,
  /\b(?:role|kind)\s*(?:===?|!==?|in|==)\s*['"\[(]/,
];
// 秘密の値になりうる行は、出さない。
const SECRET_LINE = /(?:password|passwd|secret|token|api[_-]?key)\s*[:=]/i;
const SECRET_FILE = /(^|\/)secrets\/|(^|\/)\.env[^/]*$|\.env$|\.pgpass$/;
const posix = p => p.split(path.sep).join('/');

// ファイルの一覧から、権限の判定の行の組を返す。読めないファイルと秘密のファイルは飛ばす。
function authLines(root, files) {
  const out = [];
  for (const rel of [...new Set(files)].sort()) {
    if (SECRET_FILE.test(posix(rel))) continue;
    let text;
    try { text = fs.readFileSync(path.resolve(root, rel), 'utf8'); } catch (e) { continue; }
    text.split('\n').forEach((raw, i) => {
      const quote = raw.replace(/\r$/, '').trim();
      if (quote.length < 4 || quote.length > 200 || SECRET_LINE.test(quote)) return;
      if (AUTH.some(re => re.test(quote))) out.push({ file: posix(rel), line: i + 1, quote });
    });
  }
  return out;
}

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--tmp', '--root'].includes(argv[i]) || argv[i + 1] === undefined || opt[argv[i]] !== undefined) { process.stderr.write(USAGE + '理由: find-auth-lines.js の呼び出しの形が違う\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
    opt[argv[i]] = argv[i + 1];
  }
  if (!opt['--tmp']) { process.stderr.write(USAGE + '理由: find-auth-lines.js に --tmp がない\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
  const tmp = path.resolve(opt['--tmp']), root = path.resolve(opt['--root'] || process.cwd());
  let target;
  try { target = JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')); } catch (e) { process.stderr.write('理由: target.json を読めない(' + path.join(tmp, 'target.json') + ')\nユーザーが次にすること: 一時フォルダを読めるかを確かめてから、もう一度実行する。\n'); return 2; }
  const found = authLines(root, Array.isArray(target.serverCode) ? target.serverCode : []);
  try { fs.writeFileSync(path.join(tmp, 'auth-lines.json'), JSON.stringify(found, null, 2) + '\n'); } catch (e) { process.stderr.write('理由: auth-lines.json を書けない(' + e.message.split('\n')[0] + ')\nユーザーが次にすること: OS の一時フォルダに書けるかを確かめてから、もう一度実行する。\n'); return 2; }
  process.stdout.write(found.map(x => '根拠の候補: ' + x.file + ':' + x.line + ': ' + x.quote).join('\n') + (found.length ? '\n' : ''));
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { authLines, AUTH };
