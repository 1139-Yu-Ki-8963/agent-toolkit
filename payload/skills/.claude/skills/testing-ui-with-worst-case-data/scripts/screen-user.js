#!/usr/bin/env node
// 目的: 画面を開く利用者(役割の呼び名)を、AI の読みでなくスクリプトで固定する。初めの値は、準備情報の役割の一覧を上から順に問うた答え(kit.json の authState.roleAnswers)で決め、変えるのは、使う人が step 6-8 でかぎかっこに入れて名指ししたときだけとする。すべての流れが合格したら、開けた役割と根拠を、一時フォルダの 開く役割.json に作り(--save。利用者が役割の名前のときだけ)、save-adapter.mjs が screens/<画面>/開く役割.json に写して、次の実行の初めの値にする。
// 引数: --kit <準備の一式のフォルダ> --tmp <一時フォルダ> [--named <使う人の回答の文>](利用者を決めて <一時フォルダ>/screen-user.json に書く) か、--save --kit <準備の一式のフォルダ> --tmp <一時フォルダ>(開く役割.json を一時フォルダに作る)
// 読むもの: <準備の一式のフォルダ>/info/準備情報.json の categories.アカウント.roles、<準備の一式のフォルダ>/screens/<画面>/開く役割.json、<一時フォルダ> の kit.json(authState)、target.json(componentName)
// 書くもの: <一時フォルダ>/screen-user.json({ "role", "source": "ユーザーの指定" か "前の実行" か "初めの値", "evidence"? })。--save は <一時フォルダ>/開く役割.json(利用者が「最初の利用者」のときは作らず、標準出力に「対象外: …」の行)
// 終了コード: 0 は決めた(標準出力に screen-user.json の中身)か書いた、2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 使い方: node screen-user.js --list --kit <e2e>(準備情報の役割を「役割: <呼び名>」の行で出す)
//         node screen-user.js --kit <e2e> --tmp <一時フォルダ> [--named "<回答の文>"]
//         node screen-user.js --save --kit <e2e> --tmp <一時フォルダ>
'use strict';
const fs = require('fs');
const path = require('path');
const { e2ePath } = require('./e2e-path.js');

const FIRST_USER = '最初の利用者';
const ROLE_FILE = 'screens/<画面>/開く役割.json';
const ROLE_NAME = '開く役割.json';
const ANSWERS = ['はい', 'いいえ', '決まらない'];
const USAGE = '使い方: node screen-user.js --kit <準備の一式のフォルダ> --tmp <一時フォルダ> [--named <回答の文>] か、node screen-user.js --save --kit <準備の一式のフォルダ> --tmp <一時フォルダ>\n';

class Stop extends Error { constructor(reason, next) { super(reason); this.reason = reason; this.next = next; } }
const stop = (reason, next) => { throw new Stop(reason, next); };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };

// 準備情報の役割の名前の一覧(新しい形の一式だけ。ないときは空)。
function rolesOf(kitDir) {
  const info = readJson(e2ePath(kitDir, 'info/準備情報.json'));
  const roles = info && info.categories && info.categories['アカウント'] && info.categories['アカウント'].roles;
  return Array.isArray(roles) ? roles.map(r => r && r.name).filter(n => typeof n === 'string' && n !== '') : [];
}

// 役割の一覧を上から順に問うた答えから、初めの値を決める。最初の「はい」の役割が初めの値で、それより下の答えは見ない。
// 戻り値: { kind: '役割', role, index }(はい)、{ kind: '最初の利用者' }(全部いいえか、役割の一覧が空)、{ kind: '外れ', index, reason }(答えの順か値が違う)、{ kind: '決まらない', index, role }(「はい」より前に「決まらない」がある)。
function decideInitial(roles, answers) {
  const list = Array.isArray(answers) ? answers : [];
  for (let i = 0; i < roles.length; i++) {
    const a = list[i];
    if (!a || typeof a !== 'object') return { kind: '外れ', index: i, reason: '役割「' + roles[i] + '」の答えがない(準備情報の役割の一覧の上から順に、最初の「はい」まで書く)' };
    if (a.role !== roles[i]) return { kind: '外れ', index: i, reason: '答えの役割「' + a.role + '」が、準備情報の ' + (i + 1) + ' 番目の役割「' + roles[i] + '」と違う(答えの順は、準備情報の役割の一覧の順)' };
    if (!ANSWERS.includes(a.answer)) return { kind: '外れ', index: i, reason: '答え「' + a.answer + '」が、はい、いいえ、決まらないのどれでもない' };
    if (a.answer === '決まらない') return { kind: '決まらない', index: i, role: roles[i] };
    if (a.answer === 'はい') return { kind: '役割', role: roles[i], index: i };
  }
  return { kind: FIRST_USER };
}
const valueOf = d => (d.kind === '役割' ? d.role : FIRST_USER);

// 使う人の回答の文の、かぎかっこの中の字が、役割の呼び名と全部同じものを返す(「店長」の中の「店」では当てない)。2 つ以上あるときは、文に出た順の最初。
function namedRole(text, roles) {
  for (const m of String(text || '').matchAll(/「([^「」]*)」/g)) if (roles.includes(m[1])) return m[1];
  return null;
}

const screenOf = tmp => { const t = readJson(path.join(tmp, 'target.json')); return t && typeof t.componentName === 'string' && t.componentName !== '' ? t.componentName : null; };
const roleFileOf = (kitDir, screen) => e2ePath(kitDir, ROLE_FILE, { 画面: screen });

// 前の実行が screens/<画面>/開く役割.json に残した役割。準備情報の役割の呼び名にあるか「最初の利用者」のときだけ返し、ないときは null。kit.json の authState は、これがあるときは、この役割を値にし、roleAnswers を書かない。
function previousRole(kitDir, tmp) {
  const screen = screenOf(tmp);
  const saved = screen ? readJson(roleFileOf(kitDir, screen)) : null;
  return saved && typeof saved.role === 'string' && (rolesOf(kitDir).includes(saved.role) || saved.role === FIRST_USER) ? saved.role : null;
}

// 画面を開く利用者を決める。優先は、使う人の名指し、前の実行で開けた役割、初めの値の順。
function decideUser({ kitDir, screen, authState, named }) {
  const roles = rolesOf(kitDir);
  const hit = namedRole(named, roles);
  if (hit) return { role: hit, source: 'ユーザーの指定' };
  const saved = screen ? readJson(roleFileOf(kitDir, screen)) : null;
  if (saved && typeof saved.role === 'string' && (roles.includes(saved.role) || saved.role === FIRST_USER)) return { role: saved.role, source: '前の実行', evidence: saved.evidence };
  return { role: authState && authState.value, source: '初めの値' };
}

// 一時フォルダの screen-user.json があれば、その役割。ないときは、決めた役割を screen-user.json に控えて返す。make-db-tests.js が、点検のテストに書く利用者を決めるために使う。
function fixedRole(tmp, kitDir, kit) {
  const f = readJson(path.join(tmp, 'screen-user.json'));
  if (f && typeof f.role === 'string') return f.role;
  // 最初に確かめを通った値を screen-user.json に控える。調べ役が kit.json の authState を書き直しても、変えてよいのは、使う人が名指しした利用者だけ(--named)。
  const d = decideUser({ kitDir, screen: screenOf(tmp), authState: kit && kit.authState, named: null });
  try { if (typeof d.role === "string") fs.writeFileSync(path.join(tmp, "screen-user.json"), JSON.stringify(Object.assign({ role: d.role, source: d.source }, d.evidence ? { evidence: d.evidence } : {}), null, 2) + '\n'); } catch (e) { /* 一時フォルダに書けないときは控えない */ }
  return d.role;
}

// 開く役割.json を、一時フォルダに作る(準備の一式へは、save-adapter.mjs が、ほかのファイルと同じく比べてから写す)。画面を開く利用者が役割の名前のときだけ作り、「最初の利用者」のときは作らない(null を返す)。
function save(kitDir, tmp) {
  const screen = screenOf(tmp);
  if (!screen) stop('target.json の componentName を読めない(' + tmp + ')', 'step 3-2 のあとの一時フォルダを確かめてから、もう一度実行する。');
  const kit = readJson(path.join(tmp, 'kit.json')), fixed = readJson(path.join(tmp, 'screen-user.json'));
  if (!kit || !kit.authState) stop('kit.json の authState を読めない(' + tmp + ')', 'step 4-2 のあとの一時フォルダを確かめてから、もう一度実行する。');
  const role = fixed && fixed.role ? fixed.role : kit.authState.value;
  if (role === FIRST_USER) return null;
  const A = kit.authState;
  const own = Array.isArray(A.roleAnswers) ? A.roleAnswers.find(a => a && a.role === role && a.answer === 'はい' && a.evidence) : null;
  const evidence = fixed && fixed.source === 'ユーザーの指定' ? { source: 'ユーザーが step 6-8 で指定した利用者' } : own ? own.evidence : (fixed && fixed.evidence) || A.evidence;
  const file = path.join(tmp, ROLE_NAME);
  fs.writeFileSync(file, JSON.stringify(Object.assign({ screen, role }, evidence ? { evidence } : {}), null, 2) + '\n');
  return file;
}

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--save') opt.save = true;
    else if (argv[i] === '--list') opt.list = true;
    else if (['--kit', '--tmp', '--named'].includes(argv[i]) && argv[i + 1] !== undefined && opt[argv[i]] === undefined) opt[argv[i]] = argv[++i];
    else { process.stderr.write(USAGE + '理由: screen-user.js の呼び出しの形が違う\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
  }
  if (opt.list && opt['--kit'] && !opt['--tmp'] && !opt.save && opt['--named'] === undefined) { process.stdout.write(rolesOf(path.resolve(opt['--kit'])).map(r => '役割: ' + r).join('\n') + '\n'); return 0; }
  if (!opt['--kit'] || !opt['--tmp'] || (opt.save && opt['--named'] !== undefined) || opt.list) { process.stderr.write(USAGE + '理由: screen-user.js の呼び出しの形が違う\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n'); return 2; }
  const kitDir = path.resolve(opt['--kit']), tmp = path.resolve(opt['--tmp']);
  try {
    if (opt.save) { const f = save(kitDir, tmp); process.stdout.write(f ? '書いた: ' + f.split(path.sep).join('/') + '\n' : '対象外: 画面を開く利用者が「' + FIRST_USER + '」\n'); return 0; }
    const kit = readJson(path.join(tmp, 'kit.json'));
    if (!kit || !kit.authState) stop('kit.json の authState を読めない(' + tmp + ')', 'step 4-2 のあとの一時フォルダを確かめてから、もう一度実行する。');
    const d = decideUser({ kitDir, screen: screenOf(tmp), authState: kit.authState, named: opt['--named'] });
    if (opt['--named'] !== undefined && d.source !== 'ユーザーの指定') stop('回答の文に、役割の呼び名と全部同じ字をかぎかっこに入れた利用者がない(' + rolesOf(kitDir).join('、') + ')', '利用者を「店長」のようにかぎかっこに入れて、もう一度答える。');
    const out = Object.assign({ role: d.role, source: d.source }, d.evidence ? { evidence: d.evidence } : {});
    fs.writeFileSync(path.join(tmp, 'screen-user.json'), JSON.stringify(out, null, 2) + '\n');
    process.stdout.write(JSON.stringify(out) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof Stop) { process.stderr.write('理由: ' + e.reason + '\nユーザーが次にすること: ' + e.next + '\n'); return 2; }
    process.stderr.write('理由: 画面を開く利用者を決められない(' + String(e.message).split('\n')[0] + ')\nユーザーが次にすること: 準備の一式と一時フォルダを確かめてから、もう一度実行する。\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { FIRST_USER, ROLE_FILE, ROLE_NAME, previousRole, rolesOf, decideInitial, valueOf, namedRole, decideUser, fixedRole, save };
