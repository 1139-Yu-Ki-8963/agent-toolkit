#!/usr/bin/env node
// 目的: 進め役として、assets/進め役/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 TESTING_UI_WITH_WORST_CASE_DATA_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/進め役の値.json、<一時フォルダのパス>/confirmed-input.json(点検の道で行き先を分ける step 4-1 だけ)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/進め役の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.TESTING_UI_WITH_WORST_CASE_DATA_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '進め役の値.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 19 個なので、その約 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 60;
// 測る前の段から調べて合わせるに回したときの 2 つの値。止まった step が次に終了コード 0 で終わったときに捨てる
const CALLED = '測る前に呼んだ step';
const STOPPED = '測る前に止まった理由';

// 値が足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const tryJson = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
};
const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';
// 標準出力の「<頭の語>: <値>」の行の値の一覧
const valuesOf = (stdout, head) => lines(stdout).filter((l) => l.startsWith(`${head}: `)).map((l) => l.slice(head.length + 2));

function makeCtx(tmp, values) {
  const tmpFile = (name) => path.join(tmp, name);
  const ctx = {
    tmp,
    values,
    tmpFile,
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    // 点検の道は、step 3-4 か 3-6 が書いた確定した入力から読む
    route() {
      const v = readJson(tmpFile('confirmed-input.json'))['点検の道'];
      if (!['ブラウザ側', 'DB', 'API'].includes(v)) throw new Error(`confirmed-input.json の点検の道が、ブラウザ側、DB、API のどれでもない(${v})`);
      return v;
    },
    changed: {},
    display: [],
    set(name, v) {
      if (v === null || v === '') delete values[name]; else values[name] = v;
      ctx.changed[name] = v === '' ? null : v;
    },
    show(text) { ctx.display.push(...lines(text)); },
    // 止まった step が終了コード 0 で終わったときに、その step の番号を持つ「測る前に呼んだ step」と「測る前に止まった理由」を捨てる
    dropCalled(step) {
      if (values[CALLED] === step) { ctx.set(CALLED, null); ctx.set(STOPPED, null); }
    },
    // 測る前の段から調べて合わせるに回すときに、step の番号と、標準出力の「理由:」の行の値を持つ
    callAdjust(step, stdout) {
      ctx.set(CALLED, step);
      ctx.set(STOPPED, valuesOf(stdout, '理由')[0] ?? firstLine(stdout));
    },
  };
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);
const T = (c) => ['--tmp', c.tmp];

// 準備の一式(target.json の kitDir)の準備情報の役割の呼び名を、読点で並べた 1 行にする。ないときは「なし」
const rolesOfKit = (c) => {
  try {
    const kit = readJson(c.tmpFile('target.json')).kitDir;
    const roles = createRequire(import.meta.url)(path.join(HERE, 'screen-user.js')).rolesOf(path.resolve(String(kit)));
    return roles.length ? roles.join('、') : 'なし';
  } catch { return 'なし'; }
};

// ---- step の定義(assets/進め役/流れ.md の 19 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step か、(ctx, 結果, JSON) から次の step を返す関数(undefined は中止)

export const STEPS = {
  '3-1': {
    script: 'read-target.js',
    args: (c) => ['--collect', c.tmpFile('confirmed-request.json'), ...T(c)],
    next: { 0: '3-2' },
  },
  '3-4': {
    script: 'confirm-write-to.js',
    args: (c) => ['--question', ...T(c)],
    read: (c, r, j) => {
      if (r.status === 0) c.set('確定した入力', j ?? r.stdout);
      if (r.status === 5) c.set('書く先のパスの質問の文', r.stdout.replace(/\n+$/, ''));
    },
    next: { 0: '4-1', 5: '3-5' },
  },
  '4-1': {
    script: 'prepare-items-route.js',
    args: (c) => [...T(c)],
    read: (c, r) => c.show(r.stdout),
    next: (c, r) => (r.status === 0 ? (c.route() === 'DB' ? '4-2' : '4-5') : undefined),
  },
  '4-4': {
    script: 'read-normal-row.js',
    args: (c) => [...T(c)],
    read: (c, r) => {
      if (r.status === 0) c.dropCalled('4-4');
      if (r.status === 4) c.callAdjust('4-4', r.stdout);
      // 画面を開く利用者で画面を開けないときは、調べて合わせずに利用者を聞く(step 6-8)。理由の行を「測る前に止まった理由」にし、選べる役割の一覧を値に持つ
      if (r.status === 5) { c.callAdjust('4-4', r.stdout); c.set('選べる役割の一覧', rolesOfKit(c)); }
    },
    next: { 0: '4-5', 4: '6-4', 5: '6-8' },
  },
  '4-5': {
    script: 'make-items.js',
    args: (c) => ['--keys', ...T(c)],
    read: (c, r) => c.set('項目の候補の一覧', valuesOf(r.stdout, '項目の候補')),
    next: { 0: '4-6' },
  },
  '4-9': {
    script: 'check-db-kit.js',
    args: (c) => [...T(c), '--plan'],
    read: (c, r) => {
      if (r.status === 0) { c.show(r.stdout); c.dropCalled('4-9'); }
      if (r.status === 1) c.set('記入の外れの一覧', lines(r.stdout).filter((l) => /^(外れ|進展なし): /.test(l)));
      if (r.status === 4) c.callAdjust('4-9', r.stdout);
    },
    next: { 0: '4-11', 1: '4-10', 4: '6-4' },
  },
  '5-1': {
    script: 'read-route.js',
    args: (c) => [...T(c)],
    next: (c, r) => (r.status !== 0 ? undefined : { ブラウザ側: '5-2', DB: '6-1', API: '6-1' }[r.stdout.trim()]),
  },
  '5-4': {
    script: 'write-switch-files.js',
    args: (c) => [...T(c)],
    read: (c, r) => { if (r.status === 5) c.show(r.stdout); },
    next: { 0: '6-1', 5: '5-5' },
  },
  '5-6': {
    script: 'write-switch-files.js',
    args: (c) => [...T(c), '--overwrite'],
    next: { 0: '6-1' },
  },
  '6-1': {
    script: 'measure-screen.js',
    args: (c) => [...T(c), '--from', 'start'],
    read: (c, r, j) => {
      if (!j) throw new Error('measure-screen.js の標準出力が JSON でない');
      c.set('測るテストの失敗の 1 行目', j.failure ?? null);
      c.set('項目にない見出しの一覧', j.headings ?? null);
    },
    next: (c, r, j) => (r.status !== 0 || !j ? undefined : { 測った: '7-1', 見出し: '6-2', 合わせる: '6-4', 作る範囲の外: '8-6' }[j.result]),
  },
  '6-7': {
    script: 'measure-screen.js',
    args: (c) => [...T(c), '--from', 'adapted'],
    read: (c, r, j) => {
      if (!j) throw new Error('measure-screen.js の標準出力が JSON でない');
      c.set('測るテストの失敗の 1 行目', j.failure ?? null);
      c.set('項目にない見出しの一覧', j.headings ?? null);
    },
    next: (c, r, j) => (r.status !== 0 || !j ? undefined : { 測った: '7-1', 見出し: '6-2', 合わせる: '6-4' }[j.result]),
  },
  '7-1': {
    script: 'read-route.js',
    args: (c) => [...T(c)],
    next: (c, r) => (r.status !== 0 ? undefined : { ブラウザ側: '7-2', API: '7-2', DB: '7-3' }[r.stdout.trim()]),
  },
  '7-2': {
    script: 'take-photos.js',
    args: (c) => [c.tmpFile('measure.json')],
    next: { 0: '8-1' },
  },
  '7-3': {
    script: 'take-db-photos.js',
    args: (c) => [...T(c)],
    next: { 0: '8-1' },
  },
  '8-3': {
    script: 'write-report.js',
    args: (c) => [...T(c)],
    read: (c, r) => { if (r.status === 3) c.set('上書きする崩れのレポートのパス', valuesOf(r.stdout, '上書きするファイル')[0] ?? null); },
    next: { 0: '8-6', 3: '8-4' },
  },
  '8-5': {
    script: 'write-report.js',
    args: (c) => [...T(c), '--answer', 'overwrite'],
    next: { 0: '8-6' },
  },
  '8-6': {
    script: 'save-adapter.mjs',
    args: (c) => [...T(c)],
    read: (c, r) => { if (r.status === 3) c.set('上書きするアダプタと記録と準備情報の一覧', r.stdout.replace(/\n+$/, '')); },
    next: { 0: '8-10', 3: '8-7' },
  },
  '8-9': {
    script: 'save-adapter.mjs',
    args: (c) => {
      const a = c.need('アダプタの上書きの答え');
      if (!['overwrite', 'keep', 'unasked'].includes(a)) throw new Missing([`値の誤り: アダプタの上書きの答え が overwrite、keep、unasked のどれでもない(${a})。渡し方: --set アダプタの上書きの答え=<overwrite か keep か unasked> を付けて、もう一度実行する。`]);
      return [...T(c), '--answer', a];
    },
    next: { 0: '8-10' },
  },
  '8-10': {
    script: 'final-output-values.js',
    args: (c) => [...T(c), '--tools-dir', c.need('ツールのフォルダのパス')],
    read: (c, r) => c.set('最終出力の見分け方の値', lines(r.stdout)),
    next: { 0: '8-11' },
  },
};

// ---- 中止の文 ----

function stopText(step, r, name) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr === '' ? r.stdout : r.stderr)})。`,
    `ユーザーが次にすること: ${name} の標準エラーを確かめてから、もう一度実行する。`,
  ];
}

// ---- 呼び出し ----

const quote = (a) => (/^[\w./=-]+$/u.test(a) ? a : `"${a}"`);

function main(argv) {
  const out = { '次の step': null, 値: {}, 実行したコマンド: [], 表示: [] };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/next.mjs" "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]... の形で実行し直す。';
  const fail2 = (msgs) => { process.stderr.write(msgs.join('\n') + '\n'); return 2; };
  const pos = [];
  const sets = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--set') {
      const kv = argv[++i];
      const at = kv === undefined ? -1 : kv.indexOf('=');
      if (at <= 0) return fail2([`呼び出しの誤り: --set のあとが「<値の名前>=<値>」の形でない(${kv ?? 'なし'})。`, `渡し方: ${usage}`]);
      const name = kv.slice(0, at);
      let v = kv.slice(at + 1);
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、進め役が行う step(assets/進め役/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-3 で作った一時フォルダのパスを渡す。']);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readJson(valuesFile); } catch { return fail2([`読めないファイル: ${valuesFile}。`, `渡し方: ${valuesFile} を JSON の形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  for (const [k, v] of sets) ctx.set(k, v);
  const save = () => fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n');
  const finish = (code, err) => {
    save();
    out.値 = ctx.changed;
    out.表示 = ctx.display;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    if (err) process.stderr.write(err.join('\n') + '\n');
    return code;
  };

  let step = start;
  // 決めていない誤り(スクリプトの出力の形が違うときなど)も、中止の 2 行で止める
  const unexpected = (e) => {
    out['次の step'] = '中止';
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} の、step ${step} が読む JSON のファイルを確かめてから、もう一度実行する。`]);
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let args;
    try {
      args = [s(def.script), ...def.args(ctx)];
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    const name = def.script;
    // スクリプトの標準出力は、表示の行や JSON で、Node の既定の 1 MB を超えうるので、上限を広げる。作業フォルダは、next.mjs を実行したフォルダのまま渡す
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const json = tryJson(res.stdout);
    let next;
    try {
      next = typeof def.next === 'function' ? def.next(ctx, res, json) : def.next[status];
    } catch (e) {
      return unexpected(e);
    }
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, res, name));
    }
    // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res, json);
    } catch (e) {
      return unexpected(e);
    }
    if (!STEPS[next]) {
      out['次の step'] = next;
      return finish(0);
    }
    step = next;
  }
  out['次の step'] = step;
  return finish(1, [`理由: 進め役が 1 回の呼び出しで ${MAX_STEPS} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
