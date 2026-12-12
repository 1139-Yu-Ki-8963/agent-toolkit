#!/usr/bin/env node
// 目的: 進め役として、assets/進め役/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む)。テストのときだけ、環境変数 GENERATING_E2E_USERS_TEMPLATE_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/進め役の値.json、<一時フォルダのパス>/集めたアカウントの結果.json と 集めたアカウントの一覧.json(あるかだけを見る)、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/進め役の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値かファイルが足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.GENERATING_E2E_USERS_TEMPLATE_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '進め役の値.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 9 個なので、その約 3 倍を超えたら、終了コードの行き先が輪になっていると見て止める
const MAX_STEPS = 30;

// 値かファイルが足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);
const needFile = (file, step) => new Missing([`足りないファイル: ${file}。渡し方: step ${step} でこのファイルを書いてから、もう一度実行する。`]);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const tryJson = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { return null; }
};
const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';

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
    // 問い合わせの条件は、ないときは空の字を渡す(read-db-users.mjs の 6 つ目の引数は、空のときは条件なし)
    optional(name) {
      const v = values[name];
      return v === undefined || v === null ? '' : String(v);
    },
    file(name, step) {
      const p = tmpFile(name);
      if (!fs.existsSync(p)) throw needFile(p, step);
      return p;
    },
    changed: {},
    display: [],
    set(name, v) { values[name] = v; ctx.changed[name] = v; },
  };
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);

// ---- step の定義(assets/進め役/流れ.md の 9 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

export const STEPS = {
  '3-2': {
    script: 'list-account-files.mjs',
    args: (c) => [c.need('アプリのリポジトリのパス'), c.need('出力先のフォルダ'), c.need('DB の種類'), '--out', c.tmp],
    read: (c, r, j) => { if (j) { c.set('読むファイルの一覧', j.files ?? []); c.set('読むファイルの一覧の要約', j); } },
    next: { 0: '3-3', 3: '3-4' },
  },
  '3-4': {
    script: 'check-db-driver.mjs',
    args: (c) => [c.need('DB の種類'), c.need('ツールのフォルダのパス')],
    read: (c, r, j) => { if (j) c.set('DB のドライバの確かめの結果', j); },
    next: { 0: '3-7', 1: '3-5', 3: '3-8' },
  },
  '3-6': {
    script: 'check-db-driver.mjs',
    args: (c) => [c.need('DB の種類'), c.need('ツールのフォルダのパス'), '--install'],
    next: { 0: '3-7' },
  },
  '3-9': {
    script: 'read-db-users.mjs',
    args: (c) => [c.need('DB の種類'), c.need('環境変数の名前'), c.file('集めたアカウントの結果.json', '3-8'), c.need('ツールのフォルダのパス'), c.need('アプリのリポジトリのパス'), c.optional('問い合わせの条件')],
    next: { 0: '3-10' },
  },
  '3-10': {
    script: 'merge-accounts.mjs',
    args: (c) => { c.file('集めたアカウントの結果.json', '3-8'); return [c.tmp]; },
    read: (c, r, j) => { if (j) c.set('集めたアカウントの一覧の要約', j); },
    next: { 0: '4-1' },
  },
  '4-3': {
    script: 'merge-accounts.mjs',
    args: (c) => { c.file('集めたアカウントの結果.json', '4-2'); return [c.tmp]; },
    read: (c, r, j) => { if (j) c.set('集めたアカウントの一覧の要約', j); },
    next: { 0: '4-1' },
  },
  '5-1': {
    script: 'build-outputs.mjs',
    args: (c) => [c.file('集めたアカウントの一覧.json', '3-10'), c.tmpFile('out')],
    next: { 0: '5-2' },
  },
  '5-2': {
    script: 'place-outputs.mjs',
    args: (c) => [c.tmpFile('out'), c.need('出力先のフォルダ')],
    read: (c, r, j) => {
      if (!j) return;
      c.set('比べた結果', j);
      // 書かなかったときは、上書きするパスを、step 5-3 の質問の前に見せる行にする
      if (r.status === 1) c.display = (j.overwrite ?? []).map((p) => `上書きするパス: ${p}`);
    },
    next: { 0: '6-1', 1: '5-3' },
  },
  '5-4': {
    script: 'place-outputs.mjs',
    args: (c) => [c.tmpFile('out'), c.need('出力先のフォルダ'), '--overwrite'],
    read: (c, r, j) => { if (j) c.set('比べた結果', j); },
    next: { 0: '6-1' },
  },
};

// ---- 中止の文 ----

function stopText(step, def, ctx, r, name) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr)})。`,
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
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 3-1 で作った一時フォルダのパスを渡す。']);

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
    // スクリプトの標準出力は、一覧の要約の JSON で、Node の既定の 1 MB を超えうるので、上限を広げる
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const next = def.next[status];
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, def, ctx, res, name));
    }
    // 値は、終了コードが次の step を指すときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    ctx.display = [];
    try {
      if (def.read) def.read(ctx, res, tryJson(res.stdout));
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
