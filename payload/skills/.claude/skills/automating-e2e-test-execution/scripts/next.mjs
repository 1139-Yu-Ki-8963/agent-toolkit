#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、assets/手順の進め方/流れ.md の step(スクリプトを実行して終了コードで次へ進むだけの step)を、渡された番号の step から順に実行し、SKILL.md にある step か中止で止まって、次の step の番号と、変わった値と、実行したコマンドと、チャットに出す行を JSON で出す
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 AUTOMATING_E2E_TEST_EXECUTION_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトの出力
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない。標準エラーに、足りない値の名前と渡し方)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const skillDir = () => process.env.AUTOMATING_E2E_TEST_EXECUTION_SKILL_DIR || path.resolve(HERE, '..');
const VALUES_FILE = '手順の進め方の値.json';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 6 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 18;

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
// このスキルのスクリプトは、標準出力の最後の行に要約の JSON を出す
const lastJson = (s) => tryJson(lines(s).at(-1));

function makeCtx(tmp, values) {
  const ctx = {
    tmp,
    values,
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    // このスキルのスクリプトは、<e2e のフォルダ> をカレントのフォルダにして、<工程> を引数に受ける
    e2e() { return path.resolve(ctx.need('e2e のフォルダ')); },
    stage() { return ctx.need('工程'); },
    changed: {},
    display: [],
    set(name, v) {
      if (v === null || v === '') delete values[name]; else values[name] = v;
      ctx.changed[name] = v === '' ? null : v;
    },
    show(text) { ctx.display.push(...lines(text)); },
  };
  return ctx;
}

const s = (name) => path.join(skillDir(), 'scripts', name);

// ---- step の定義(assets/手順の進め方/流れ.md の 6 個) ----
// script: 実行するスクリプト。args: 引数。read: 標準出力から値を決める。next: 終了コードごとの次の step か、(ctx, 結果, 最後の行の JSON) から次の step を返す関数(undefined は中止)

export const STEPS = {
  '3-12': {
    script: 'rerun-fixed-tests.mjs',
    // 準備の検査の結果は step 7-5 の表示が使うので、最初の呼び出しで渡されているかを、ここで確かめる
    args: (c) => { c.need('準備の検査の結果'); return [c.stage(), '--prep']; },
    read: (c, r, j) => c.set('実行し直しの結果', j ?? null),
    // 終了コード 1 は、準備の検査 4 か 5 が合格でないことで、step 3-13 が「不合格」を書く
    next: { 0: '3-13', 1: '3-13' },
  },
  '3-14': {
    script: 'check-test-files.mjs',
    args: (c) => { c.need('準備の検査の結果'); return [c.stage()]; },
    read: (c, r) => c.set('静的な確かめの違反の一覧', r.status === 1 ? lines(r.stdout) : []),
    next: { 0: '3-15', 1: '3-15' },
  },
  '4-1': {
    script: 'run-e2e-tests.mjs',
    args: (c) => [c.stage()],
    read: (c, r, j) => c.set('実行の結果の要約', j ?? null),
    // 落ちたテストのうち、仕分けでアプリの不具合か保留に分かれていないもの(欄 remaining)があるときだけ、仕分けと直しへ進む
    next: (c, r, j) => {
      if (r.status === 0) return '6-1';
      if (r.status !== 1 || !j || !Array.isArray(j.remaining)) return undefined;
      return j.remaining.length > 0 ? '5-1' : '6-1';
    },
  },
  '6-1': {
    script: 'build-results-json.mjs',
    args: (c) => [c.stage()],
    read: (c, r) => c.set('結果の JSON のパス', firstLine(r.stdout)),
    next: { 0: '6-2' },
  },
  '6-2': {
    script: 'render-test-spec.mjs',
    args: (c) => [c.stage(), c.need('結果の JSON のパス')],
    read: (c, r) => c.set('テスト仕様書のパス', firstLine(r.stdout)),
    next: { 0: '7-1' },
  },
  '7-1': {
    script: 'check-end-conditions.mjs',
    args: (c) => [c.stage()],
    read: (c, r) => c.set('終わりの条件のコマンドの結果', lines(r.stdout)),
    next: { 0: '7-2' },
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

// 空白や記号を持つ引数だけを引用符で囲み、表示したコマンドをそのまま実行できるようにするため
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
      // 値が [ か { で始まるときは、JSON として読むため
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-11 で作った一時フォルダのパスを渡す。']);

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
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} の、step ${step} が読む値を確かめてから、もう一度実行する。`]);
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let args;
    let cwd;
    try {
      args = [s(def.script), ...def.args(ctx)];
      cwd = ctx.e2e();
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    const name = def.script;
    // e2e の実行の出力は、Node の既定の 1 MB を超えうるので、上限を広げる。スクリプトは、e2e のフォルダをカレントのフォルダにして実行する
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd, maxBuffer: 256 * 1024 * 1024 });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, フォルダ: cwd, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const json = lastJson(res.stdout);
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
  return finish(1, [`理由: 手順の進め方のスクリプトが 1 回の呼び出しで ${MAX_STEPS} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
