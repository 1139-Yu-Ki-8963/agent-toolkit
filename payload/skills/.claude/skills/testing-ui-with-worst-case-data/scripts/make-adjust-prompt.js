#!/usr/bin/env node
// 目的: 調べて合わせるサブエージェントに渡す委任の指示文を、リファレンス references/調べて合わせる.md の「委任の指示文」の章か「測る前の委任の指示文」の章のコードブロックの空欄に値を書き込んで作り、標準出力に出す。
// 引数: --tmp <一時フォルダ> と、測る前の段から呼んだときは --called <測る前に呼んだ step> --stopped <測る前に止まった理由>、測る段から呼んだときは --failure <測るテストの失敗の 1 行目>。ユーザーが続け方を決めたときだけ --user-way <ユーザーが決めた続け方>、使う人が step 6-8 の答えで利用者を変えたときだけ、答えの文を --named <回答の文> で渡す(かぎかっこの中の字が役割の呼び名と全部同じときに、その役割を画面を開く利用者として一時フォルダの screen-user.json に書く)
// 読むもの: ../references/調べて合わせる.md、<一時フォルダ> の target.json、target-scan.json、db-run.json、failure.json、adjust-rounds.json と、failure.json、probe.json、adjust.json、adapter-notes.json の有無
// 書くもの: 標準出力の指示文。<一時フォルダ> の adjust-rounds.json(使った pendingTell を消す)。--named が役割に当たるときは <一時フォルダ> の screen-user.json
// 終了コード: 0 は指示文を出した、5 は --named の回答の文に、役割の呼び名と全部同じ字をかぎかっこに入れた利用者がない(標準出力に「聞く: 画面を開く利用者」と「理由: <理由>」の 2 行。指示文は出さず、step 6-8 の質問をもう一度出す)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行)
'use strict';
const fs = require('fs');
const path = require('path');

const SKILL = path.resolve(__dirname, '..');
const screenUser = require('./screen-user.js');
const posix = p => String(p).split(path.sep).join('/');
const NEXT_CHECK = '標準エラーの理由を確かめてから、もう一度実行する。';
// 測る前の段の step の番号。SKILL.md の step の番号を振り直したときは、ここも同じ番号に直す。
const STAGE_READ_TARGET = '3-2', STAGE_DB_TESTS = '4-2', STAGE_NORMAL_ROW = '4-4', STAGE_PLAN = '4-9';

class NoRole extends Error {}
class Stop extends Error { constructor(reason, next) { super(reason); this.next = next; } }
const stop = (reason, next) => { throw new Stop(reason, next || NEXT_CHECK); };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { stop(path.basename(f) + ' を読めない(' + e.message.split('\n')[0] + ')', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); } };

// 章の見出しの下の最初の text のコードブロックの中身を返す。指示文は、この中身とその空欄の値だけで作る。
function chapterBlock(md, title) {
  const lines = md.split('\n');
  const h = lines.indexOf('## ' + title);
  if (h < 0) stop('references/調べて合わせる.md に「' + title + '」の章がない', 'スキルを入れ直してから、もう一度実行する。');
  const open = lines.findIndex((l, i) => i > h && l === '```text');
  const close = lines.findIndex((l, i) => i > open && l === '```');
  if (open < 0 || close < 0) stop('references/調べて合わせる.md の「' + title + '」の章にコードブロックがない', 'スキルを入れ直してから、もう一度実行する。');
  return lines.slice(open + 1, close).join('\n');
}
function fill(text, values) {
  // 空欄は「状況:」の行から次の空行までの山かっこの名前。adapter-notes.json の形の例の山かっこは、受け手が埋める欄なので残す。
  // 値を入れた文の中の山かっこを、もう一度置き換えないように、1 行に 1 回の置き換えで入れる。
  const lines = text.split('\n');
  const s = lines.indexOf('状況:');
  for (let i = s + 1; s >= 0 && i < lines.length && lines[i].trim() !== ''; i++) {
    lines[i] = lines[i].replace(/<([^<>\n]+)>/g, (m, name) => (Object.hasOwn(values, name) ? values[name] : m));
  }
  return lines.join('\n');
}
const has = (tmp, f) => (fs.existsSync(path.join(tmp, f)) ? 'ある' : 'ない');

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--tmp', '--called', '--stopped', '--failure', '--user-way', '--named'].includes(argv[i]) || argv[i + 1] === undefined) stop('make-adjust-prompt.js の呼び出しの形が違う(' + argv[i] + ')', 'SKILL.md の step のコマンドの形で実行し直す。');
    opt[argv[i].slice(2)] = argv[i + 1];
  }
  if (!opt.tmp) stop('make-adjust-prompt.js に --tmp がない', 'SKILL.md の step のコマンドの形で実行し直す。');
  const tmp = path.resolve(opt.tmp), T = posix(tmp);
  const called = opt.called ? opt.called.replace(/^step\s*/, '') : null;
  if (called && opt.stopped === undefined) stop('--called には --stopped が要る', 'SKILL.md の step のコマンドの形で実行し直す。');
  if (!called && opt.failure === undefined) stop('測る段から呼ぶときは --failure が要る', 'SKILL.md の step のコマンドの形で実行し直す。');
  const md = fs.readFileSync(path.join(SKILL, 'references', '調べて合わせる.md'), 'utf8');
  const statePath = path.join(tmp, 'adjust-rounds.json');
  const state = fs.existsSync(statePath) ? readJson(statePath) : { rounds: [], notesMissed: false, pendingTell: null };

  // 準備の一式のフォルダと形。read-target.js --decide の前(測る前の段の最初の step)は target.json がないので、target-scan.json から取る。
  let kitDir, layout;
  if (called === STAGE_READ_TARGET) {
    const scan = readJson(path.join(tmp, 'target-scan.json'));
    const items = scan.kit && scan.kit.items;
    kitDir = items && items.dir ? posix(path.resolve(items.dir)) : 'なし';
    layout = items ? items.layout : null;
  } else {
    const target = readJson(path.join(tmp, 'target.json'));
    kitDir = target.kitDir ? posix(path.resolve(String(target.kitDir))) : 'なし';
    layout = target.kitLayout;
  }

  // 使う人が利用者を名指ししたときは、その役割を screen-user.json に書く。当たる役割がないときは、指示文を出さずに聞き直す。
  if (opt.named !== undefined && (kitDir === 'なし' || !screenUser.applyNamed(path.resolve(kitDir), tmp, opt.named))) {
    const roles = kitDir === 'なし' ? [] : screenUser.rolesOf(path.resolve(kitDir));
    throw new NoRole('回答の文に、役割の呼び名と全部同じ字をかぎかっこに入れた利用者がない(選べる役割: ' + (roles.join('、') || 'なし') + ')');
  }

  // 親の AI から伝えること。ユーザーが決めた続け方、記録の外れ(check-adjust-reply.js が残した pendingTell)、親の確かめで外れたことの順に選ぶ。
  let tell = 'なし';
  if (opt['user-way'] !== undefined) tell = 'ユーザーが決めた続け方: ' + opt['user-way'];
  else if (state.pendingTell) tell = state.pendingTell;
  else if (called) {
    const last = [...state.rounds].reverse().find(r => r.called === called);
    if (last && last.result === '合格') tell = '親の確かめで外れた: ' + opt.stopped;
  }
  if (layout === '前の形') {
    const old = chapterBlock(md, '古い方法');
    tell = tell === 'なし' ? old : tell + ' ' + old;
  }
  state.pendingTell = null;
  // 調べ役が答え無しに利用者を変えたかを、check-adjust-reply.js が確かめるための、呼ぶ前の kit.json の利用者の控え(最初の 1 回だけ書く)。
  if (state.kitUser === undefined) { try { const k = JSON.parse(fs.readFileSync(path.join(tmp, 'kit.json'), 'utf8')); state.kitUser = k && k.authState && k.authState.value !== undefined ? k.authState.value : null; } catch (e) { state.kitUser = null; } }
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');

  // 準備の一式の外のアプリのファイルを、パスワードの値を伏せて読むコマンド。状況の行「伏せて読むコマンド」を埋める。準備の一式のフォルダがないときは、--secrets を付けない。
  const maskedCmd = (kit) => 'node "' + posix(SKILL) + '/scripts/read-masked.mjs" ' + (kit && kit !== 'なし' ? '--secrets "' + kit + '" ' : '') + '<ファイル>...';
  const node = (script, args) => 'node "' + posix(SKILL) + '/scripts/' + script + '" ' + args;
  let text;
  if (called) {
    const work = posix(process.cwd());
    const build = node('make-db-tests.js', '--tmp "' + T + '" --kit "' + kitDir + '"');
    const normal = () => { const run = readJson(path.join(tmp, 'db-run.json')); return run.cwd + ' で ' + run.normalRow; };
    const commands = {
      [STAGE_READ_TARGET]: () => ['作業フォルダで ' + node('read-target.js', '--decide --tmp "' + T + '"')],
      [STAGE_DB_TESTS]: () => ['作業フォルダで ' + build],
      [STAGE_NORMAL_ROW]: () => ['作業フォルダで ' + build, normal()],
      [STAGE_PLAN]: () => ['作業フォルダで ' + build, normal(), '作業フォルダで ' + node('make-db-tests.js', '--plan-only --tmp "' + T + '" --kit "' + kitDir + '"')],
    }[called];
    if (!commands) stop('測る前に呼んだ step が ' + [STAGE_READ_TARGET, STAGE_DB_TESTS, STAGE_NORMAL_ROW, STAGE_PLAN].join('、') + ' のどれでもない(' + called + ')');
    text = fill(chapterBlock(md, '測る前の委任の指示文'), {
      '一時フォルダのパス': T, '作業フォルダのパス': work, '準備の一式のフォルダのパス': kitDir, '呼んだ step': called,
      '伏せて読むコマンド': maskedCmd(kitDir), '止まった理由': opt.stopped, '確かめるコマンド': commands().join('、'), 'adapter-notes.json の有無': has(tmp, 'adapter-notes.json'), '親の AI から伝えること': tell,
    });
  } else {
    const run = readJson(path.join(tmp, 'db-run.json'));
    const failureFile = path.join(tmp, 'failure.json');
    const failure = fs.existsSync(failureFile) ? 'ある(失敗の種類 ' + readJson(failureFile).tag + ')' : 'ない';
    text = fill(chapterBlock(md, '委任の指示文'), {
      '一時フォルダのパス': T, '準備の一式のフォルダのパス': kitDir, '伏せて読むコマンド': maskedCmd(kitDir), 'コマンドを実行するフォルダ': run.cwd, '測るテストのコマンド': run.measure, '調べるテストのコマンド': run.probe,
      '雛形と同じかを確かめるコマンド': node('make-db-tests.js', '--verify --tmp "' + T + '" --kit "' + kitDir + '"'),
      '合わせたあとの結果を確かめるコマンド': node('adjust.js', '--check-result --tmp "' + T + '"'),
      '測るテストの失敗の 1 行目': opt.failure, 'failure.json の有無': failure, 'probe.json の有無': has(tmp, 'probe.json'),
      'adjust.json の有無': has(tmp, 'adjust.json'), 'adapter-notes.json の有無': has(tmp, 'adapter-notes.json'), '親の AI から伝えること': tell,
    });
  }
  process.stdout.write(text + '\n');
  return 0;
}

if (require.main === module) {
  let code;
  try { code = main(process.argv.slice(2)); } catch (e) {
    if (e instanceof NoRole) { process.stdout.write('聞く: 画面を開く利用者\n理由: ' + e.message + '\n'); process.exit(5); }
    const next = e instanceof Stop ? e.next : NEXT_CHECK;
    process.stderr.write('理由: ' + (e instanceof Stop ? e.message : '調べて合わせる委任の指示文を作れない(' + String(e.message).split('\n')[0] + ')') + '\nユーザーが次にすること: ' + next + '\n');
    code = 2;
  }
  process.exit(code);
}
module.exports = { chapterBlock, fill };
