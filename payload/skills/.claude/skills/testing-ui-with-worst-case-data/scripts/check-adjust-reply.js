#!/usr/bin/env node
// 目的: 調べて合わせるサブエージェントの返り値の形と、それが書いた記録 adapter-notes.json を adjust.js --check-notes で確かめ、同じ失敗が続いた回数と返り値の結果から、次に進む道と、続け方を聞くときの判断の材料を JSON で返す。
// 引数: --tmp <一時フォルダ> [--called <測る前に呼んだ step>]
// 読むもの: <一時フォルダ> の adjust-reply.txt(実行者が書いた返り値の全文)、adapter-notes.json、adjust-rounds.json、kit.json の authState.value、screen-user.json。実行する adjust.js --check-notes の出力
// 書くもの: 標準出力に 1 行の JSON({ "result": "記録の外れ" か "合格" か "点検の道を決め直す" か "点検のテストを書き直す" か "続け方を聞く" か "やり直す", "count", "failure", "stopped", "happening", "tried", "found", "roles"(「続け方を聞く」で、準備情報に役割があるときだけ。役割の呼び名の一覧) })。<一時フォルダ> の adjust-rounds.json(呼んだ回の結果、記録の外れ、次の指示文で伝えること)
// 終了コード: 0 は次に進む道を JSON で出した、2 は中止か呼び出しの誤り(標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行)
// 利用者の扱い: 返り値が「変えたい利用者:」の行を持つときと、調べ役が答え無しに kit.json の authState.value を変えたときは、同じ失敗が続いた回数によらず「続け方を聞く」を返す。使う人が step 6-8 の答えで名指しした利用者(make-adjust-prompt.js --named が screen-user.json に書く)に変わった直後は「点検のテストを書き直す」を返す。
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const screenUser = require('./screen-user.js');

const NEXT_CHECK = '標準エラーの理由を確かめてから、もう一度実行する。';
// 測る前の段の、止まった段の phase の最初の step で、点検の道から決め直す段。SKILL.md の step の番号を振り直したときは、ここも同じ番号に直す。
const STAGE_READ_TARGET = '3-2';
const STAGES = ['3-2', '4-2', '4-4', '4-9'];

class Stop extends Error { constructor(reason, next) { super(reason); this.next = next; } }
const stop = (reason, next) => { throw new Stop(reason, next || NEXT_CHECK); };

// 返り値が、リファレンスの「サブエージェントが返す書式」か「測る前に呼ばれたときに返す書式」の形かを確かめ、行の値を返す。
function parseReply(text, called) {
  const lines = String(text).split('\n').map(l => l.trim()).filter(Boolean);
  const get = head => { const l = lines.find(x => x.startsWith(head)); return l === undefined ? undefined : l.slice(head.length).trim(); };
  const result = lines[0] === '結果: 合格' ? '合格' : lines[0] === '結果: 不合格' ? '不合格' : null;
  const changed = get(called ? '書き直した記入:' : '変えた差し込み口:');
  const studied = get('調べたこと:');
  const lastLine = get(called ? '止まった理由:' : '測るテストの失敗の 1 行目:');
  if (!result || changed === undefined || studied === undefined || (result === '不合格' && !lastLine)) {
    stop('調べて合わせるサブエージェントの返り値が決めた形と違う(' + (lines[0] || '空') + ')', 'サブエージェントを起動するツールが最終の報告を返すかを確かめてから、もう一度実行する。');
  }
  const want = get('変えたい利用者:');
  return { result, lastLine, wantUser: want && want !== 'なし' ? want : null };
}

const list = a => (a.length ? a.join('、') : 'なし');
// 続け方を聞くときの判断の材料。試したことは書き直した記入と差し込み口、分かったことは調べた結果と書き直した理由。
function material(notes) {
  const fills = Array.isArray(notes.fills) ? notes.fills : [], hooks = Array.isArray(notes.hooks) ? notes.hooks : [], checks = Array.isArray(notes.checks) ? notes.checks : [];
  return {
    tried: list(fills.map(f => f.file + ' の ' + f.path + ': ' + f.what).concat(hooks.map(h => h.name + ': ' + h.what))),
    found: list(checks.map(c => c.found).concat(fills.map(f => f.why))),
  };
}

// 続け方を聞くときに、使う人が選べる役割の呼び名の一覧。準備の一式のフォルダ(target.json の kitDir)がないか、新しい形でないときは空。
function rolesOf(readJson) {
  const t = readJson('target.json');
  const roles = t && t.kitDir ? screenUser.rolesOf(path.resolve(String(t.kitDir))) : [];
  return roles.length ? { roles } : {};
}

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--tmp', '--called'].includes(argv[i]) || argv[i + 1] === undefined) stop('check-adjust-reply.js の呼び出しの形が違う(' + argv[i] + ')', 'SKILL.md の step のコマンドの形で実行し直す。');
    opt[argv[i].slice(2)] = argv[i + 1];
  }
  if (!opt.tmp) stop('check-adjust-reply.js に --tmp がない', 'SKILL.md の step のコマンドの形で実行し直す。');
  const tmp = path.resolve(opt.tmp);
  const called = opt.called ? opt.called.replace(/^step\s*/, '') : null;
  if (called && !STAGES.includes(called)) stop('測る前に呼んだ step が ' + STAGES.join('、') + ' のどれでもない(' + called + ')');
  let replyText;
  try { replyText = fs.readFileSync(path.join(tmp, 'adjust-reply.txt'), 'utf8'); } catch (e) { stop(path.join(tmp, 'adjust-reply.txt') + ' を読めない', '調べて合わせた返り値を一時フォルダの adjust-reply.txt に書いてから、もう一度実行する。'); }
  const reply = parseReply(replyText, called);

  const statePath = path.join(tmp, 'adjust-rounds.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { rounds: [], notesMissed: false, pendingTell: null };
  const save = () => fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');

  const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'adjust.js'), '--check-notes', '--tmp', tmp], { encoding: 'utf8' });
  const out = r.stdout || '';
  if (r.status !== 0 && r.status !== 1) stop('調べて合わせた記録を確かめられない(' + ((r.stderr || '').split('\n')[0] || '終了コード ' + r.status) + ')');
  if (r.status === 1) {
    const misses = out.split('\n').filter(l => l.startsWith('外れ:'));
    // 記録が 2 回続けて外れたときは、同じ指示文で直らないので止める。
    if (state.notesMissed) stop('調べて合わせた記録が 2 回続けて確かめに外れた(' + (misses[0] || '外れの行がない') + ')', '外れの行が挙げた欄を確かめてから、もう一度実行する。');
    state.notesMissed = true;
    state.pendingTell = '記録の外れ: ' + misses.join('、');
    state.rounds.push({ called, result: '記録の外れ' });
    save();
    return { result: '記録の外れ' };
  }
  state.notesMissed = false;
  state.rounds.push({ called, result: reply.result });
  save();
  const m = out.match(/同じ失敗が続いた回数: (\d+)/);
  const count = m ? Number(m[1]) : 0;
  // 利用者の扱い。調べ役が利用者を勝手に変えないように、変えたい利用者と、答え無しの変更は、使う人に聞く。
  const readJson = f => { try { return JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8')); } catch (e) { return null; } };
  const kit = readJson('kit.json'), su = readJson('screen-user.json');
  const kitUser = kit && kit.authState && kit.authState.value !== undefined ? kit.authState.value : null;
  const changedAlone = state.kitUser !== undefined && state.kitUser !== kitUser;
  state.kitUser = kitUser;
  if (reply.wantUser || changedAlone) {
    save();
    let notes = {};
    try { notes = JSON.parse(fs.readFileSync(path.join(tmp, 'adapter-notes.json'), 'utf8')); } catch (e) { /* 記録がないときは空 */ }
    const happening = reply.lastLine || (reply.wantUser ? '調べ役が、画面を開く利用者を「' + reply.wantUser + '」に変えたいと返した' : '調べ役が、答え無しに、画面を開く利用者を変えた(kit.json の authState.value)');
    return Object.assign({ result: '続け方を聞く', count, happening }, rolesOf(readJson), called ? { stopped: happening } : { failure: happening }, material(notes));
  }
  if (su && su.source === 'ユーザーの指定' && su.role !== state.appliedUser) {
    state.appliedUser = su.role;
    save();
    return { result: '点検のテストを書き直す', count };
  }
  save();
  if (reply.result === '合格') {
    if (!called) return { result: '合格', count };
    return { result: called === STAGE_READ_TARGET ? '点検の道を決め直す' : '点検のテストを書き直す', count };
  }
  const notes = JSON.parse(fs.readFileSync(path.join(tmp, 'adapter-notes.json'), 'utf8'));
  const base = Object.assign({ count, happening: reply.lastLine }, called ? { stopped: reply.lastLine } : { failure: reply.lastLine }, material(notes));
  return Object.assign({ result: count >= 3 ? '続け方を聞く' : 'やり直す' }, base, count >= 3 ? rolesOf(readJson) : {});
}

if (require.main === module) {
  let code = 0;
  try { process.stdout.write(JSON.stringify(main(process.argv.slice(2))) + '\n'); } catch (e) {
    process.stderr.write('理由: ' + (e instanceof Stop ? e.message : '調べて合わせた返り値を確かめられない(' + String(e.message).split('\n')[0] + ')') + '\nユーザーが次にすること: ' + (e instanceof Stop ? e.next : NEXT_CHECK) + '\n');
    code = 2;
  }
  process.exit(code);
}
module.exports = { parseReply, material };
