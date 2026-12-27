#!/usr/bin/env node
// 目的: 2 つの準備のスキル(setting-up-e2e-test-data と setting-up-e2e-test-harness)が同じ中身で使う、手順の進め方の実行、決定の結果の確かめ、前の形の一式の見分けの部品。2 つのスキルが同じ中身の写しを持つ
// 引数: なし(確かめのスクリプトが読む)
// 読むもの: 呼び出し元が渡す一時フォルダ、結果の JSON、e2e のフォルダのファイル
// 書くもの: 手順の進め方の値.json(runFlow が書く)
// 終了コード: なし(読み込むだけの部品)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { layout } from './e2e-layout.mjs';

// ── 手順の進め方の実行 ──
export const VALUES_FILE = '手順の進め方の値.json';
export const RESULTS = '書く先の比べた結果';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 29 個なので、その約 3 倍を超えたら、終了コードの行き先が輪になっていると見て止める
export const MAX_STEPS = 100;
// 比べた結果の状態。write-prep-templates.mjs は、プロジェクトが持つファイルに「(プロジェクトが持つ。書かない)」を添えて出し、step 7-20 がその添え書きで行き先を分けるので、添え書きつきの値もそのまま残す
export const STATES = ['同じ', '違う', 'ない'];
export const isState = (s) => typeof s === 'string' && STATES.some((x) => s === x || s.startsWith(`${x}(`));
// 値かファイルが足りないときに、終了コード 2 で止めるための誤り
export class Missing extends Error {
  constructor(lines) { super(lines.join('\n')); this.lines = lines; }
}
export const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);
export const needFile = (file, step) => new Missing([`足りないファイル: ${file}。渡し方: step ${step} でこのファイルを書いてから、もう一度実行する。`]);
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const tryJson = (text) => {
  const t = String(text ?? '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch { /* 1 行目だけの JSON を試す */ }
  try { return JSON.parse(t.split('\n')[0]); } catch { return null; }
};
export const lines = (s) => String(s ?? '').split('\n').filter((l) => l !== '');
export const firstLine = (s) => lines(s)[0] ?? '出力なし';
export const compareLines = (ctx, stdout) => {
  for (const l of lines(stdout)) {
    // 出力の「<比べた結果か書き方>: <パス>」の行を見分け、2 つに分けて取り出すため
    const m = /^(同じ|違う|ない|書いた|上書き|上書きするパス|上書きするファイル): (.+)$/.exec(l);
    if (m) ctx.merge(m[2], m[1] === '書いた' ? 'この実行で書いた' : m[1].startsWith('上書き') ? '違う' : m[1]);
  }
};
export const mergeObject = (ctx, json, stdout) => {
  if (!json) { compareLines(ctx, stdout); return; }
  for (const [p, st] of Object.entries(json?.compared ?? {})) ctx.merge(p, st);
  for (const p of json?.written ?? []) ctx.merge(p, 'この実行で書いた');
};

// 値を読む部品のうち、2 つの準備のスキルで同じもの。step の番号 prepStep は、準備情報.json を書く step
export function baseCtx(tmp, values, prepStep, infoName) {
  const tmpFile = (name) => path.join(tmp, name);
  const ctx = {
    tmp,
    values,
    tmpFile,
    get app() {
      const v = values['アプリのリポジトリのパス'];
      if (!v) throw needValue('アプリのリポジトリのパス');
      return v;
    },
    get e2e() { return values.e2e ?? path.join(ctx.app, 'e2e'); },
    need(name) {
      const v = values[name];
      if (v === undefined || v === null || v === '') throw needValue(name);
      return v;
    },
    file(name, step) {
      const p = tmpFile(name);
      if (!fs.existsSync(p)) throw needFile(p, step);
      return p;
    },
    get prepInfo() {
      const p = ctx.file(infoName, prepStep);
      try { return readJson(p).categories ?? {}; } catch { throw new Missing([`読めないファイル: ${p}。渡し方: step ${prepStep} で JSON の形で書き直してから、もう一度実行する。`]); }
    },
    get shape() {
      const v = ctx.prepInfo.環境?.shape?.shape?.value;
      if (!v) throw new Missing([`足りない値: 「準備情報の中身」の 環境.shape.shape。渡し方: step ${prepStep} で ${tmpFile(infoName)} に書いてから、もう一度実行する。`]);
      return v;
    },
    // 環境.facts の行「使う node のパスと版」の値から node のフォルダを取る。パスを持たない(既定の node)ときは、このスクリプトを実行している node のフォルダとする
    get nodeDir() {
      const facts = ctx.prepInfo.環境?.facts;
      const fact = Array.isArray(facts) ? facts.find((f) => f?.name === '使う node のパスと版') : undefined;
      if (!fact) throw new Missing([`足りない値: 「準備情報の中身」の 環境.facts の行「使う node のパスと版」。渡し方: step ${prepStep} で ${tmpFile(infoName)} に書いてから、もう一度実行する。`]);
      // 値の文の中から、区切りの字のあとにある / かドライブ名で始まる絶対パスを取り出すため
      const m = /(?:^|[\s:(（「])((?:\/|[A-Za-z]:[\\/])[^\s、。,()（）「」]+)/u.exec(String(fact.value ?? ''));
      if (!m) return path.dirname(process.execPath);
      const p = m[1];
      // 取り出したパスが node の実行ファイルそのものかを見分け、そのフォルダを返すため
      if (/^node(\.exe)?$/i.test(path.basename(p))) return path.dirname(p);
      try { if (fs.statSync(p).isDirectory()) return p; } catch { /* ないパスは、実行ファイルのパスとみなす */ }
      return path.dirname(p);
    },
    get browsersPath() {
      const v = String(values['ブラウザの入れ方'] ?? '');
      const head = '環境の置き場を使う: ';
      return v.startsWith(head) ? ['--browsers-path', v.slice(head.length)] : [];
    },
    // 書く先のパスを、<e2e> の中なら <e2e> からの / 区切りの相対パスに、外なら絶対パスにそろえる
    key(p) {
      const s = String(p);
      if (!path.isAbsolute(s)) return s.split(path.sep).join('/');
      const bases = [path.resolve(ctx.e2e)];
      try { bases.push(fs.realpathSync(ctx.e2e)); } catch { /* まだないフォルダ */ }
      for (const b of bases) {
        const rel = path.relative(b, path.resolve(s));
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
      }
      return path.resolve(s);
    },
    // 同じパスの「同じ」「違う」「ない」は置き換え、「この実行で書いた」の印は残す
    merge(p, state, wrote = false) {
      const all = values[RESULTS] && typeof values[RESULTS] === 'object' && !Array.isArray(values[RESULTS]) ? { ...values[RESULTS] } : {};
      const k = ctx.key(p);
      const now = { 結果: null, この実行で書いた: false, ...(all[k] ?? {}) };
      if (isState(state)) now.結果 = state;
      if (state === 'この実行で書いた' || wrote === true) now.この実行で書いた = true;
      all[k] = now;
      ctx.set(RESULTS, all);
    },
    writtenKeys() {
      const all = values[RESULTS] ?? {};
      return Object.entries(all).filter(([, x]) => x?.この実行で書いた === true).map(([k]) => k);
    },
    absOf(k) { return path.isAbsolute(k) ? k : path.join(ctx.e2e, k); },
    changed: {},
    display: [],
    set(name, v) { values[name] = v; ctx.changed[name] = v; },
    append(name, items) {
      const now = Array.isArray(values[name]) ? values[name] : [];
      ctx.set(name, [...now, ...items]);
    },
  };
  return ctx;
}

function stopText(step, def, ctx, r, name) {
  const reason = lines(r.stderr).find((l) => l.startsWith('理由: '));
  const todo = lines(r.stderr).find((l) => l.startsWith('ユーザーが次にすること: '));
  if (reason && todo) return [reason, todo];
  if (def.stopText) return def.stopText(ctx, r);
  return [
    `理由: step ${step} の ${name} が終了コード ${r.status} で終わった(${firstLine(r.stderr)})。`,
    `ユーザーが次にすること: ${name} の標準エラーを確かめてから、もう一度実行する。`,
  ];
}

// 空白や記号を持つ引数だけを引用符で囲み、表示したコマンドをそのまま実行できるようにするため
const quote = (a) => (/^[\w./=-]+$/u.test(a) ? a : `"${a}"`);

// step を順に実行する本体。STEPS、makeCtx、s(スクリプトのパス)、overwriteLines はスキルが渡す。
// badValues は値のファイルの中身が使えない形かを、outsideValues は --set のあとの値のうち形に合わない箇所を返す
export function runFlow(argv, { STEPS, makeCtx, s, overwriteLines, badValues, outsideValues = () => [] }) {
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
      // --set の値が [ か { で始まるかを見分け、JSON として読む値を選ぶため
      if (/^[[{]/.test(v)) {
        try { v = JSON.parse(v); } catch { return fail2([`呼び出しの誤り: --set ${name} の値が [ か { で始まるのに、JSON として読めない。`, `渡し方: --set ${name}=<JSON> の形で渡す。`]); }
      }
      sets.push([name, v]);
    } else pos.push(argv[i]);
  }
  const [tmp, start] = pos;
  if (!tmp || !start || pos.length > 2) return fail2([`呼び出しの誤り: 一時フォルダのパスと step の番号を 1 つずつ渡していない。`, `渡し方: ${usage}`]);
  if (!STEPS[start]) return fail2([`呼び出しの誤り: step ${start} は、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)にない。SKILL.md の step は、実行者が SKILL.md の文のとおりに行う。`, `渡し方: 次に行う step が SKILL.md にないときだけ、その番号を渡す。`]);
  if (!fs.existsSync(tmp)) return fail2([`足りないフォルダ: ${tmp}。`, `渡し方: step 2-3 で作った一時フォルダのパスを渡す。`]);

  const valuesFile = path.join(tmp, VALUES_FILE);
  let values = {};
  if (fs.existsSync(valuesFile)) {
    try { values = readJson(valuesFile); if (badValues(values)) throw new Error('形が違う'); } catch { return fail2([`読めないファイル: ${valuesFile}。`, `渡し方: ${valuesFile} を JSON の形に直すか消してから、--set で値を渡し直す。`]); }
  }
  const ctx = makeCtx(tmp, values);
  // 「書く先の比べた結果に加える」は、SKILL.md の step が実行したスクリプトの比べた結果({パス: 「同じ」「違う」「ない」「この実行で書いた」})で、置き換えずに追加する
  for (const [k, v] of sets) {
    if (k === '書く先の比べた結果に加える' && v && typeof v === 'object') for (const [pth, st] of Object.entries(v)) ctx.merge(pth, st);
    else ctx.set(k, v);
  }
  // 一覧にない名前の値を受けて、使われないまま先へ進むのを防ぐため
  const outside = outsideValues(values);
  if (outside.length > 0) return fail2([`呼び出しの誤り: --set の値が、手順の進め方の値の形に合わない(${outside.join('、')})。`, '渡し方: 値の名前を、references/手順の進め方の値.schema.json の properties の名前と型に合わせて渡す。']);
  let tmpRemoved = false;
  const save = () => { if (!tmpRemoved) fs.writeFileSync(valuesFile, JSON.stringify(values, null, 2) + '\n'); };
  const finish = (code, err) => {
    save();
    out.値 = ctx.changed;
    out.表示 = ctx.display;
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    if (err) process.stderr.write(err.join('\n') + '\n');
    return code;
  };

  let step = start;
  // 一時フォルダの JSON を読めないときのような、決めていない誤りも、中止の 2 行で止める
  const unexpected = (e) => {
    out['次の step'] = '中止';
    return finish(1, [`理由: step ${step} の値かファイルを読めない(${String(e?.message ?? e).split('\n')[0]})。`, `ユーザーが次にすること: ${tmp} の、step ${step} が読む JSON のファイルを確かめてから、もう一度実行する。`]);
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let args;
    try {
      args = def.script ? [s(def.script), ...def.args(ctx)] : def.command(ctx);
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    const name = def.script ?? 'node -e';
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } /* step のスクリプトは、伏せた report.json や trace.md の全文を標準出力に出し、Node の既定の 1 MB を超えうる。上限は、step のスクリプトがそれぞれの子のプロセスに使う 64 MB にそろえる */);
    const status = r.status ?? (r.error ? -1 : 1);
    const res = { status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') };
    out.実行したコマンド.push({ step, コマンド: ['node', ...args].map(quote).join(' '), 終了コード: status });
    if (def.removesTmp && status === 0) tmpRemoved = true;
    const json = tryJson(res.stdout);
    const next = def.next[status];
    if (!next) {
      out['次の step'] = '中止';
      return finish(1, stopText(step, def, ctx, res, name));
    }
    // 値は、終了コードが次の step を指すときだけ読む(中止のときは、標準エラーの 2 行だけを使う)
    try {
      if (def.read) def.read(ctx, res, json);
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(2, e.lines);
    }
    ctx.display = overwriteLines(res.stdout, json);
    if (!STEPS[next]) {
      out['次の step'] = next;
      return finish(0);
    }
    step = next;
  }
  out['次の step'] = step;
  return finish(1, [`理由: 手順の進め方のスクリプトが 1 回の呼び出しで ${MAX_STEPS} 個の step を実行しても、SKILL.md の step に止まらなかった(最後の step ${step})。`, 'ユーザーが次にすること: 標準出力の「実行したコマンド」の繰り返しを確かめてから、もう一度実行する。']);
}

// ── 決定の結果の確かめ ──
// 呼び出しの誤りも、中止の表示に写せるように「理由: 」「ユーザーが次にすること: 」の 2 行で出す
export const decisionUsage = (m, fix) => { console.error(`理由: 呼び出しの誤り: ${m}。`); console.error(`ユーザーが次にすること: ${fix}。`); process.exit(2); };

// 決める step が、値を決められないときに書く語。結果がこの語を 1 つでも持つと、確かめる step が中止する
export const UNDECIDED = '決まらない';
// 起動済みの環境の使い方の答えの形
export const RUNNING_SHAPE = { 答え: ['使う', '使わない', '聞く', '聞けない', UNDECIDED], 引用の要る答え: ['使う', '使わない'] };
// ログインの setup と準備の確かめの report.json の、e2e/ からのパス。status が、決めた合否をこの 2 つの report.json と比べる
export const REPORTS = { setup: 'work/results/setup/report.json', prep: 'work/results/prep/report.json' };
export const PASSWORD_MARK = '<パスワードの字>';
export const exists = (p) => fs.existsSync(p);
// 外れた箇所の 1 行を追加する。where は直す箇所(結果の JSON の欄か行)、what は外れた中身、fix は直し方
export const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
// 根拠 { file, line, quote } の行が、quote の文字を持つかを確かめる。伏せた字を含む引用は、伏せた字で分けた部分がすべて行にあればよい
export function checkEvidence(ev, baseDir, where, errors) {
  if (!ev || typeof ev !== 'object' || !ev.file || !Number.isInteger(ev.line) || !ev.quote) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = path.resolve(baseDir, ev.file);
  if (!exists(full)) { ng(errors, where, `根拠のファイル ${ev.file} がない`, `file を、${baseDir} からのパスで、あるファイルにする`); return; }
  // 改行を LF と CRLF の両方で区切り、根拠の行の番号が指す 1 行を取り出すため
  const text = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (text === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  if (!parts.every((s) => text.includes(s))) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある字にするか、line を、引用がある行にする`);
}
// 起動済みの環境の使い方の答えを、閉じた選択肢と、「使う」「使わない」の引用で確かめる
export function checkRunning(r, errors) {
  const S = RUNNING_SHAPE;
  const choices = S.答え.filter((k) => k !== UNDECIDED);
  for (const k of Object.keys(r)) if (!['答え', '引用'].includes(k)) ng(errors, k, `決まっていない欄 ${k} がある`, `欄 ${k} を消し、欄「答え」と欄「引用」だけにする`);
  if (!S.答え.includes(r.答え)) { ng(errors, '答え', `答えが ${choices.join('、')} のどれでもない`, `答えを、${choices.join('、')} のどれか 1 つにする`); return; }
  const needQuote = S.引用の要る答え.includes(r.答え);
  if (needQuote && !(typeof r.引用 === 'string' && r.引用.trim().length >= 2)) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がない`, '引用に、依頼の文か会話の、その答えを書いた文の字そのまま(2 字以上)を書く');
  if (!needQuote && r.引用 !== undefined) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がある`, '引用を消す(引用は、答えが「使う」か「使わない」のときだけ書く)');
}
// 準備のファイルは、決めたあとに書くので、決めた中身(欄「中身」)があるファイルはその中身を、ないファイルは e2e/ の今の中身を読む
export function checkPrep(r, repo, errors) {
  const e2e = path.join(repo, 'e2e');
  const decided = r.中身 && typeof r.中身 === 'object' && !Array.isArray(r.中身) ? r.中身 : null;
  if (!decided) ng(errors, '中身', '中身が、パスごとの全文のオブジェクトでない', '中身を、決めたファイルの e2e/ からのパスごとに、書く全文を値にしたオブジェクトにする');
  const textOf = (rel) => (decided && typeof decided[rel] === 'string' ? decided[rel] : exists(path.join(e2e, rel)) ? fs.readFileSync(path.join(e2e, rel), 'utf8') : undefined);
  if (!Array.isArray(r.決めたファイル) || r.決めたファイル.length === 0) ng(errors, '決めたファイル', '決めたファイルが空', '決めたファイルを、e2e/ からのパスの配列にする');
  else for (const f of r.決めたファイル) if (textOf(f) === undefined) ng(errors, '決めたファイル', `決めたファイル ${f} の中身が、欄「中身」にも e2e/ にもない`, `${f} の決めた全文を欄「中身」に入れる`);
  if (typeof r.addedInTest !== 'boolean') ng(errors, 'addedInTest', 'addedInTest が真偽でない', 'addedInTest を、lib/users.mjs の ADDED_IN_TEST と同じ true か false にする');
  const loc = r.locale;
  if (!loc || !loc.value) ng(errors, 'locale', 'locale の値がない', 'locale の value に、e2e.config.ts の web の locale の値を書く');
  else {
    const text = textOf(String(loc.file));
    // 改行を LF と CRLF の両方で区切り、locale の根拠の行を取り出すため
    const line = text === undefined || !Number.isInteger(loc.line) ? undefined : text.split(/\r?\n/)[loc.line - 1];
    if (!loc.file || !loc.quote || !Number.isInteger(loc.line)) ng(errors, 'locale の根拠', '根拠が { file, line, quote } の形でない', 'locale の file、line(整数)、quote を書く');
    else if (text === undefined) ng(errors, 'locale の根拠', `${loc.file} の中身が、欄「中身」にも e2e/ にもない`, 'file を、決めたファイルのパスにする');
    else if (line === undefined || !loc.quote.split(PASSWORD_MARK).filter((x) => x !== '').every((x) => line.includes(x))) ng(errors, 'locale の根拠', `${loc.file} の ${loc.line} 行目が、引用「${loc.quote}」を持たない`, 'quote を、その行にある字にするか、line を、引用がある行にする');
    if (loc.quote && !loc.quote.includes(loc.value)) ng(errors, 'locale', 'locale の引用が、値を持たない', 'quote を、value を含む行の字にする');
  }
  const users = textOf('lib/users.mjs');
  if (users !== undefined && typeof r.addedInTest === 'boolean') {
    // lib/users.mjs の ADDED_IN_TEST の定義の行から、true か false の値を取り出すため
    const m = users.match(/const ADDED_IN_TEST = (true|false);/);
    if (!m) ng(errors, 'lib/users.mjs', 'lib/users.mjs に「const ADDED_IN_TEST = true か false;」の行がない', 'lib/users.mjs に、その行を書く');
    else if ((m[1] === 'true') !== r.addedInTest) ng(errors, 'addedInTest', `addedInTest が lib/users.mjs の ADDED_IN_TEST(${m[1]})と違う`, `addedInTest を ${m[1]} にするか、lib/users.mjs の ADDED_IN_TEST を直す`);
  }
}
// report.json の選んだテストを読む(check-e2e-setup.mjs の results と同じ形: run.results の selected のもの)。ないか読めないときは空の配列
export function reportTests(file) {
  try { return (JSON.parse(fs.readFileSync(file, 'utf8')).run?.results ?? []).filter((x) => x.selected && Array.isArray(x.titlePath)); } catch { return []; }
}
export const lastTitle = (x) => x.titlePath[x.titlePath.length - 1];
export const allPassed = (xs) => xs.length > 0 && xs.every((x) => x.status === 'passed');
export const text = (v) => typeof v === 'string' && v !== '' && v !== 'なし';
// 結果の中で、値が「決まらない」の箇所を集める(欄の名前の道筋を where に持つ)
export function findUndecided(v, where, out) {
  if (v === UNDECIDED) out.push(where);
  else if (Array.isArray(v)) v.forEach((x, i) => findUndecided(x, `${where}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) findUndecided(x, where ? `${where}.${k}` : k, out);
}

// ── 前の形の一式の見分け ──
// 前の形の一式と、古い名前のファイルを見分けて出し、終了コード 0 で終える。skill は呼び出し元のスキルの名前。
// extraRow は、legacy の表にない古いファイルを [前のパス, 新しいパス] で返す(当たらないときは null)
export function findLegacyKit(argv, { skill: SKILL, infoName, extraRow = () => null }) {
  const [dir, ...rest] = argv;
  const stop = (m, fix) => { console.error(`呼び出しの誤り: ${m}。直し方: ${fix}`); process.exit(2); };
  const usage = 'node find-legacy-kit.mjs "<e2e のフォルダ>" [--places [<工程>]] の形で実行し直す';
  const placesGiven = rest[0] === '--places';
  const stage = placesGiven ? rest[1] : undefined;
  if (!dir || rest.length > (placesGiven ? 2 : 0) || stage === '') stop('引数の数が違う', usage);
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) stop(`e2e のフォルダのパスがフォルダでない: ${dir}`, 'アプリのリポジトリの e2e/ のフォルダのパスを渡して実行し直す');

  // このスキルが作る置き場の 1 つずつを、上書きか新しく作るかを添えて出す。
  function printPlaces() {
    if (!placesGiven) return;
    const seen = new Set();
    const out = [];
    for (const p of layout.places.filter((x) => x.create.includes(SKILL))) {
      // 工程を渡さない呼び出しでは、テストケースに結び付く置き場を書かないため
      if (stage === undefined && (p.path.includes('<工程>') || p.path === 'work/.e2e/try-files/**')) continue;
      // 置き場の <工程> を工程の名前に置き換え、末尾の /** を / にして、フォルダのパスにするため
      let rel = p.path.replaceAll('<工程>', stage ?? '<工程>').replace(/\/\*\*$/, '/');
      // <ID> や <補助の設定ファイル> のように名前が実行ごとに決まる置き場は、それを置くフォルダで確かめるため
      if (rel.includes('<')) rel = rel.slice(0, rel.lastIndexOf('/', rel.indexOf('<')) + 1);
      if (seen.has(rel)) continue;
      seen.add(rel);
      const exists = fs.existsSync(path.join(dir, rel));
      out.push(`書く先: ${!exists ? '新しく作る' : p.owner === 'プロジェクト' ? '上書きしない' : '上書き'}: ${rel}`);
    }
    for (const l of out) console.log(l);
    console.log(`書く先の数: ${out.length}`);
  }
  const has = (p) => fs.existsSync(path.join(dir, p));
  // 今の形の e2e/ の中で、名前だけが前の版のファイル(renamed の from)を見分ける。前の形の一式の道のあとにも、早く終わる道の前にも置くため、finish の中で行う。
  function printRenamed() {
    const hits = (layout.renamed ?? []).filter((r) => has(r.from));
    console.log(`古い名前のファイル: ${hits.length > 0 ? 'ある' : 'ない'}`);
    for (const r of hits) console.log(`移す手順: ${r.from} を ${r.to} に移す`);
  }
  const finish = (renamed = true) => { if (renamed) printRenamed(); printPlaces(); process.exit(0); };

  // e2e のフォルダがないとき(初めての準備)は、前の形の一式も古い名前のファイルもない。
  if (!fs.existsSync(dir)) { console.log('前の形の一式: ない'); console.log('古い名前のファイル: ない'); finish(false); }
  if (!has('e2e.config.ts') || has(`info/${infoName}`) || !(has(infoName) || has('tools/run-e2e.mjs'))) {
    console.log('前の形の一式: ない');
    finish();
  }
  console.log('前の形の一式: ある');

  // 山かっこの置き換えを持つパスを、名前付きの組の正規表現にする。<工程> は短い方から、ほかは / を含まない 1 つ以上の字に当たる。
  function toRegExp(pattern) {
    const names = [];
    let src = '';
    // 末尾の / を除いてフォルダの行もファイルの行と同じ形で当て、山かっこの部分とほかの部分に分けるため
    for (const part of pattern.replace(/\/$/, '').split(/(<[^>]+>)/)) {
      // 「結果-<工程>-<番号>.md」で、<工程> が <番号> の字まで取らないように、<工程> だけを短い方から当てるため
      if (/^<[^>]+>$/.test(part)) { names.push(part); src += `(${part === '<工程>' ? '[^/]+?' : '[^/]+'})`; }
      // パスの字を、正規表現の特別な字として読まずにそのままの字で当てるため
      else src += part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    // パスの全体だけに当てるため
    return { re: new RegExp(`^${src}$`, 'u'), names };
  }
  // 名前の決まっていない補助の設定ファイルの行を、legacy の表から除くため
  const SPARE = '<補助の設定ファイル>';
  const rows = layout.legacy.filter((r) => r.from !== SPARE).map((r) => ({ ...r, ...toRegExp(r.from) }));
  // 調べる先: 直下のファイルとフォルダと、legacy のファイルの行の頭のフォルダ(tools/、prep/、tests/)の下のファイル。
  const list = (d) => (has(d) && fs.statSync(path.join(dir, d)).isDirectory() ? fs.readdirSync(path.join(dir, d)).map((n) => (d === '.' ? n : `${d}/${n}`)) : []);
  // legacy のフォルダの下のファイルの行から頭のフォルダを重ねずに集め、tools/、prep/、tests/ の下も調べるため
  const subDirs = [...new Set(rows.filter((r) => /^[^/]+\/./.test(r.from)).map((r) => r.from.split('/')[0]))];
  const found = [];
  for (const p of [...list('.'), ...subDirs.flatMap(list)]) {
    const row = rows.find((r) => r.re.test(p));
    if (row) {
      // 新しいパスに、実際の工程、ID、番号の字を入れるため
      const m = p.match(row.re);
      let to = row.to;
      // 新しいパスの山かっこを、前のパスから取り出した字に置き換えるため
      row.names.forEach((n, i) => { to = to.replaceAll(n, m[i + 1]); });
      const isDir = row.from.endsWith('/');
      found.push([isDir ? `${p}/` : p, to]);
    } else if (extraRow(p)) {
      found.push(extraRow(p));
    } else if (!p.includes('/') && !p.startsWith('.') && !layout.rootFiles.includes(p) && fs.statSync(path.join(dir, p)).isFile()) {
      // リファレンスの <補助の設定ファイル> の行のとおり、lib/ に置くため
      found.push([p, `lib/${p}`]);
    }
  }
  for (const [from, to] of found) console.log(`移す手順: ${from} を ${to} に移す`);
  console.log(`移す手順の数: ${found.length}`);
  finish();
}
