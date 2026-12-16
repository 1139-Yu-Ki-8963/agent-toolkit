#!/usr/bin/env node
// 目的: 画面を開ける役割の根拠の候補の行を、AI の読みでなくスクリプトで出す。画面のサーバー側のスクリプト(target.json の serverScripts)と、--menu で渡すメニューの定義のファイルを、パスワードを伏せて読むスクリプト read-masked.mjs を通して読み、役割の判定に関わる行を、ファイルと行と引用の組で出す。AI は、出た組から、役割ごとの答え(はい、いいえ、決まらない)と根拠を選ぶ。
// 引数: --tmp <一時フォルダ> [--menu <メニューの定義のファイル>]...(0 個以上) [--root <作業フォルダ(既定は今のフォルダ)>] [--kit <準備の一式のフォルダ(既定は target.json の kitDir)>]
// 読むもの: <一時フォルダ>/target.json の serverScripts(作業フォルダからの相対パスの一覧)と kitDir、--menu のファイル、<準備の一式のフォルダ>/info/準備情報.json の役割の名前(screen-user.js の rolesOf)。ファイルは、read-masked.mjs を --secrets <準備の一式のフォルダ> で呼んで読む。名前が .env で始まるファイルと secrets/ の下のファイルは、読まない
// 書くもの: <一時フォルダ>/role-evidence.json と標準出力に、同じ JSON { base, files, candidates: [{ file, line, quote, evidenceFile, reason }] }(base は作業フォルダの絶対パス、files は読んだファイルの base からの相対パス、evidenceFile は根拠の欄 file に書くパス)
// 終了コード: 0 は書いた(候補が 0 件のこともある)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 使い方: node find-role-evidence.js --tmp <一時フォルダ> [--menu <ファイル>]... [--root <作業フォルダ>] [--kit <準備の一式のフォルダ>]
// 候補にする行: (1) 条件の行で権限の語(role、permission、admin、権限 など)を持つ行、(2) 準備情報の役割の名前を字のまま持つ行、(3) 権限の語と確かめの語を 1 つの名前に持つ行(requireLogin、hasRole など)
// 候補にしない行: コメント、読み込みの行、定義の行、伏せた字(<パスワードの字>)かパスワードの語を持つ行、4 文字に足りない行
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { rolesOf } = require('./screen-user.js');

const USAGE = '使い方: node find-role-evidence.js --tmp <一時フォルダ> [--menu <メニューの定義のファイル>]... [--root <作業フォルダ>] [--kit <準備の一式のフォルダ>]\n';
const OUT_FILE = 'role-evidence.json';
const MASK = '<パスワードの字>';
const SECRET_FILE = /(^|\/)secrets\/|(^|\/)\.env[^/]*$|\.env$|\.pgpass$/;
const posix = p => p.split(path.sep).join('/');
const READ_MASKED = path.join(__dirname, 'read-masked.mjs');

class Stop extends Error { constructor(reason, next) { super(reason); this.next = next; } }

// 語の集まり。識別子と字を、camelCase と _ と - と . で語に分け、小文字にして比べる。
const PERM_WORDS = new Set(['role', 'roles', 'permission', 'permissions', 'perm', 'perms', 'authority', 'authorities', 'privilege', 'privileges', 'admin', 'administrator', 'staff', 'superuser', 'acl', 'kind', 'usertype', 'grant', 'grants', 'scope', 'scopes', 'rbac']);
// 名前に入れる権限の語(確かめの語と 1 つの名前になるもの)。
const NAME_PERM = new Set(['login', 'logged', 'auth', 'authenticated', 'authentication', 'authorized', 'authorization', 'role', 'roles', 'permission', 'permissions', 'perm', 'admin', 'staff', 'superuser', 'privilege', 'access', 'owner', 'acl', 'rbac']);
const CHECK_WORDS = new Set(['require', 'requires', 'required', 'has', 'have', 'is', 'can', 'check', 'assert', 'ensure', 'authorize', 'verify', 'allow', 'allowed', 'guard', 'must', 'need', 'only', 'user']);
const JA_PERM = /権限|役割|ロール|管理者|認可/;
const CONDITION = /(?:^|[^A-Za-z0-9_$.])(?:if|elif|elsif|else\s+if|unless|when|case|switch|while|assert|where|match)\b|[=!]==?|<>|&&|\|\||\?[^.?]|\b(?:and|or|not|in)\b|\.(?:includes|has|some|every|indexOf|contains|equals|equalsIgnoreCase)\s*\(/;
const COMMENT = /^(?:\/\/|\/\*|\*|#(?!\[)|--|<!--|;|'''|"""|\{#|%\*|REM\b)/;
const IMPORT = /^(?:import\b|from\s+\S+\s+import\b|(?:const|let|var)\s+[^=]*=\s*require\s*\(|require\s*\(|using\s|#include\b|use\s+[A-Za-z\\]|package\s|export\s+(?:\*|\{[^}]*\})\s+from\b)/;
const DEFINITION = /^(?:(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b|(?:async\s+)?def\s|class\s|(?:export\s+)?(?:abstract\s+)?(?:class|interface|enum|type)\s|(?:public|private|protected|static|final)\s+[\w<>\[\],\s]+\s+\w+\s*\([^)]*\)\s*(?:throws\s+\w+\s*)?\{?\s*$|fn\s|func\s|(?:export\s+)?(?:const|let|var)\s+\w+\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|\w+\s*=>))/;

function words(text) {
  return text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_\-.$]/g, ' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}
const identifiers = text => text.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || [];

// 行が候補になる理由の一覧。ならないときは空。roles は準備情報の役割の名前。
function reasonsOf(quote, roles) {
  const out = [];
  if (CONDITION.test(quote) && (words(quote).some(w => PERM_WORDS.has(w)) || JA_PERM.test(quote))) out.push('条件の行に権限の語がある');
  const hit = roles.find(r => r.length >= 2 && quote.includes(r));
  if (hit) out.push('準備情報の役割の名前「' + hit + '」を字のまま持つ');
  for (const id of identifiers(quote)) {
    const ws = words(id);
    if (ws.length >= 2 && ws.some(w => NAME_PERM.has(w)) && ws.some(w => CHECK_WORDS.has(w) && !(w === 'user' && ws.length === 2 && ws.every(x => x === 'user')))) { out.push('権限の語と確かめの語を 1 つの名前に持つ(' + id + ')'); break; }
  }
  return out;
}
const excluded = quote => quote.length < 4 || COMMENT.test(quote) || IMPORT.test(quote) || DEFINITION.test(quote) || quote.includes(MASK) || /パスワード|passw(?:or)?d|passwd|pwd/i.test(quote);

// read-masked.mjs の出力から、ファイルごとの { line, text } の配列を取り出す。
function parseMasked(stdout) {
  const byFile = new Map();
  let cur = null;
  for (const raw of stdout.split('\n')) {
    const h = /^==> (.*) <==$/.exec(raw);
    if (h) { cur = h[1]; if (!byFile.has(cur)) byFile.set(cur, []); continue; }
    const m = /^\s*(\d+)\t(.*)$/.exec(raw.replace(/\r$/, ''));
    if (m && cur) byFile.get(cur).push({ line: Number(m[1]), text: m[2] });
  }
  return byFile;
}

// base の下の files を、パスワードを伏せて読み、候補を選ぶ。files は base からの相対パス。読めないファイルと秘密のファイルは飛ばす。
function selectCandidates({ base, files, roles = [], kitDir = null }) {
  const readable = [...new Set(files)].sort().filter(rel => !SECRET_FILE.test(posix(rel)) && fs.existsSync(path.resolve(base, rel)) && fs.statSync(path.resolve(base, rel)).isFile());
  if (!readable.length) return { files: readable, candidates: [] };
  const args = [READ_MASKED];
  if (kitDir) args.push('--secrets', kitDir);
  const r = spawnSync(process.execPath, args.concat(readable), { cwd: base, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 && r.status !== 1) throw new Stop('パスワードを伏せて読むスクリプト(read-masked.mjs)が終了コード ' + r.status + ' で止まった(' + String(r.stderr || r.stdout).split('\n').find(l => l.startsWith('理由:')) + ')', '標準エラーの理由を確かめてから、もう一度実行する。');
  const byFile = parseMasked(r.stdout);
  const candidates = [];
  for (const rel of readable) {
    for (const { line, text } of byFile.get(rel) || []) {
      const quote = text.trim();
      if (excluded(quote)) continue;
      const why = reasonsOf(quote, roles);
      if (why.length) candidates.push({ file: posix(rel), line, quote, evidenceFile: posix(rel), reason: why.join('、') });
    }
  }
  return { files: readable, candidates };
}

function main(argv) {
  const opt = { menu: [] };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    if (!['--tmp', '--root', '--kit', '--menu'].includes(k) || argv[i + 1] === undefined || (k !== '--menu' && opt[k] !== undefined)) { process.stderr.write(USAGE + '理由: find-role-evidence.js の呼び出しの形が違う\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
    if (k === '--menu') opt.menu.push(argv[i + 1]); else opt[k] = argv[i + 1];
  }
  if (!opt['--tmp']) { process.stderr.write(USAGE + '理由: find-role-evidence.js に --tmp がない\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
  const tmp = path.resolve(opt['--tmp']), base = path.resolve(opt['--root'] || process.cwd());
  try {
    let target;
    try { target = JSON.parse(fs.readFileSync(path.join(tmp, 'target.json'), 'utf8')); } catch (e) { throw new Stop('target.json を読めない(' + path.join(tmp, 'target.json') + ')', '一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
    const kitDir = opt['--kit'] || (typeof target.kitDir === 'string' && target.kitDir !== 'なし' ? target.kitDir : null);
    const kitAbs = kitDir ? path.resolve(base, kitDir) : null;
    const given = (Array.isArray(target.serverScripts) ? target.serverScripts : []).concat(opt.menu);
    const files = given.map(f => posix(path.relative(base, path.resolve(base, f))));
    const roles = kitAbs ? rolesOf(kitAbs) : [];
    const found = selectCandidates({ base, files, roles, kitDir: kitAbs });
    const out = { base: posix(base), files: found.files, candidates: found.candidates };
    const text = JSON.stringify(out, null, 2) + '\n';
    try { fs.writeFileSync(path.join(tmp, OUT_FILE), text); } catch (e) { throw new Stop(OUT_FILE + ' を書けない(' + String(e.message).split('\n')[0] + ')', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する。'); }
    process.stdout.write(text);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write('理由: ' + e.message + '\nユーザーが次にすること: ' + e.next + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { OUT_FILE, selectCandidates, reasonsOf, excluded, parseMasked, main };
