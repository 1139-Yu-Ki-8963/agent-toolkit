#!/usr/bin/env node
// 目的: 手順の進め方のスクリプトとして、`assets/手順の進め方/流れ.md` の step を、渡された番号の step から順に実行し、`SKILL.md` にある step で止まる
// 引数: "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]...(値が [ か { で始まるときは JSON として読む。値が空のときは、その値を捨てる)。テストのときだけ、環境変数 FIXING_TEST_PLAN_SKILL_DIR で、スクリプトを読むスキルのフォルダを差し替える
// 読むもの: <一時フォルダのパス>/手順の進め方の値.json、各 step のスクリプトの出力。形の確かめのための references/手順の進め方の値.schema.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: <一時フォルダのパス>/手順の進め方の値.json(書いた直後に形を確かめる)、各 step のスクリプトが書くもの。標準出力に JSON({"次の step", "値", "実行したコマンド", "表示"})。中止のときと呼び出しの誤りのときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は SKILL.md の step で止まった。1 は中止した。2 は呼び出しの誤り(SKILL.md の step の番号か、流れ.md にない番号を渡した、値が足りない、--set の値か値のファイルが形に合わない。標準エラーに、足りない値の名前と渡し方の行と、2 行)か、形の確かめを実行できない(Ajv 一式がない)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FILES, misfits } from './lib-plan.mjs';

// スキルのフォルダは、実行者が渡した next.mjs のパス(シンボリックリンクを解かない)から決める
const skillDir = () => process.env.FIXING_TEST_PLAN_SKILL_DIR || path.resolve(path.dirname(path.resolve(process.argv[1])), '..');
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 6 個なので、その 3 倍を超えたら、行き先が輪になっていると見て止める
const MAX_STEPS = 18;

// 値が足りないときに、終了コード 2 で止めるための誤り
class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);

const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
const firstLine = (s) => lines(s)[0] ?? '出力なし';

function makeCtx(tmp, values) {
  const ctx = {
    tmp,
    values,
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    // 一時フォルダの中のファイルのパス
    file(name) { return path.join(tmp, name); },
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
// script: 実行するスクリプト。args: 引数。read: 標準出力と終了コードから値を決める。next: 終了コードごとの次の step(ない終了コードは中止)

export const STEPS = {
  '2-4': {
    script: 'read-judgment-record.mjs',
    // 実行者が --set で渡す 3 つの値(step 2-2 の「確定した依頼」の値)は、この step だけが使う
    args: (c) => [c.tmp, c.need('判定の記録のパス'), c.need('直すケースの番号'), c.need('テスト計画書のパス')],
    read: (c, r) => {
      const v = JSON.parse(r.stdout);
      c.set('テスト計画書のパス', v['テスト計画書のパス']);
      c.set('テスト計画書の絶対パス', v['テスト計画書の絶対パス']);
      c.set('テスト対象のスキルのフォルダの絶対パス', v['テスト対象のスキルのフォルダの絶対パス']);
      c.set('読むファイルの一覧', v['読むファイルの一覧']);
    },
    next: { 0: '2-5' },
  },
  '2-5': {
    script: 'read-test-plan.mjs',
    args: (c) => [c.tmp],
    next: { 0: '2-6' },
  },
  '2-6': {
    script: 'read-run-records.mjs',
    args: (c) => [c.tmp],
    next: { 0: '2-7' },
  },
  '3-2': {
    script: 'show-plan.mjs',
    args: (c) => [c.tmp],
    read: (c, r) => c.show(r.stdout),
    next: { 0: '3-3' },
  },
  '3-3': {
    script: 'write-test-plan.mjs',
    args: (c) => [c.tmp],
    // 書く一覧(終了コード 3 のときは 0 件)は、step 4-1 で実行者がファイルを書くツールで書く組の一覧にする
    read: (c, r) => {
      const v = JSON.parse(r.stdout);
      c.set('書き換えの有無', v['書き換えの有無']);
      c.set('書く一覧', v['書く一覧']);
    },
    next: { 3: '5-1', 4: '3-4' },
  },
  '4-2': {
    script: 'check-written-files.mjs',
    args: (c) => [c.file(FILES.list)],
    next: { 0: '5-1' },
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

// 空白や記号を持つ引数だけを、写して実行できるように引用符で囲む
const quote = (a) => (/^[\w./=-]+$/u.test(a) ? a : `"${a}"`);

function main(argv) {
  const out = { '次の step': null, 値: {}, 実行したコマンド: [], 表示: [] };
  const usage = 'node "<SKILL.md があるフォルダ>/scripts/next.mjs" "<一時フォルダのパス>" <step の番号> [--set <値の名前>=<値>]... の形で実行し直す。';
  // 「何が足りないか」と「渡し方」の行のあとに、同じ中身を、中止の表示に写せる 2 行でも出す。渡し方の語より前は 1 行目と同じ中身なので、次にすることの行から除く
  const twoLines = (msgs) => [...msgs, `理由: ${msgs[0]}`, `ユーザーが次にすること: ${(msgs.find((m) => m.includes('渡し方: ')) ?? `渡し方: ${usage}`).replace(/^.*渡し方: /, '')}`];
  const fail2 = (msgs) => { process.stderr.write(twoLines(msgs).join('\n') + '\n'); return 2; };
  const pos = [];
  const sets = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--set') {
      const kv = argv[++i];
      const at = kv === undefined ? -1 : kv.indexOf('=');
      if (at <= 0) return fail2([`呼び出しの誤り: --set のあとが「<値の名前>=<値>」の形でない(${kv ?? 'なし'})。`, `渡し方: ${usage}`]);
      const name = kv.slice(0, at);
      let v = kv.slice(at + 1);
      // 値が [ か { で始まるときだけ、JSON の配列かオブジェクトとして読む
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2(['呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。', `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, '渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。']);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, '渡し方: step 2-3 で作った一時フォルダのパスを渡す。']);

  const valuesFile = path.join(tmp, FILES.values);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    const how = `渡し方: ${valuesFile} を形のファイル 手順の進め方の値.schema.json に合う JSON に直すか消してから、--set で値を渡し直す。`;
    try { values = JSON.parse(fs.readFileSync(valuesFile, 'utf8')); } catch { return fail2([`読めないファイル: ${valuesFile}。`, how]); }
    const bad = misfits(tmp, FILES.values);
    if (bad.length > 0) return fail2([`形に合わないファイル: ${valuesFile}(${bad[0]})。`, ...bad, how]);
  }
  const ctx = makeCtx(tmp, values);
  for (const [k, v] of sets) ctx.set(k, v);
  const save = () => { fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n'); return misfits(tmp, FILES.values); };
  // 形に合わない値を渡されたときに、step のスクリプトを実行する前に止め、渡される前の値のファイルに戻す
  if (sets.length > 0) {
    const old = fs.existsSync(valuesFile) ? fs.readFileSync(valuesFile) : null;
    const bad = save();
    if (bad.length > 0) {
      if (old === null) fs.rmSync(valuesFile, { force: true }); else fs.writeFileSync(valuesFile, old);
      return fail2([`呼び出しの誤り: --set で渡した値が、形に合わない(${bad[0]})。`, ...bad, `渡し方: 値の名前と値を、形のファイル 手順の進め方の値.schema.json に合わせて、${usage}`]);
    }
  }
  const finish = (code, err) => {
    const bad = save();
    // 次の呼び出しが読む前に、書いた値の外れで止める
    if (bad.length > 0 && code === 0) {
      out['次の step'] = '中止';
      return finish(1, [...bad, `理由: ${valuesFile} に書いた値が、形に合わない(${bad[0]})。`, 'ユーザーが次にすること: 標準エラーの行が指す値の元の、判定の記録とテスト計画書のパスを確かめてから、もう一度実行する。']);
    }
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
    try {
      args = [s(def.script), ...def.args(ctx)];
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, twoLines(e.lines));
    }
    const name = def.script;
    const cwd = process.cwd();
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', cwd });
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, フォルダ: cwd, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    const next = def.next[status];
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, res, name));
    }
    // 値は、行き先が決まったときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res);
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

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
