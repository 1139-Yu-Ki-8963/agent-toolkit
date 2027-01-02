#!/usr/bin/env node
// 目的: 2 つの準備のスキル(setting-up-e2e-test-data と setting-up-e2e-test-harness)が同じ中身で使う、手順の進め方の実行、前の形の一式の見分けの部品。2 つのスキルが同じ中身の写しを持つ
// 引数: なし(確かめのスクリプトが読む)
// 読むもの: 呼び出し元が渡す一時フォルダ、結果の JSON、e2e のフォルダのファイル
// 書くもの: 手順の進め方の値.json(runFlow が書く)
// 終了コード: なし(読み込むだけの部品)
import スキル from './スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { layout } from './e2e-layout.mjs';
import { judgeSync } from './shared/確かめる.mjs';
import { 正規表現に逃がす } from './shared/決まった値.mjs';

// ── 手順の進め方の実行 ──
export const VALUES_FILE = '手順の進め方の値.json';
export const RESULTS = '書く先の比べた結果';
// 1 回の呼び出しで実行する step の上限。流れ.md の step は 29 個なので、その約 3 倍を超えたら、終了コードの行き先が輪になっていると見て止める
export const MAX_STEPS = 100;
// 決まり/まとめ.sql/手順の進め方の値の形.sql に材料を渡して、決めた値を受け取る
const ask = (動作, 材料) => judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/手順の進め方の値の形.sql'), inputs: { 動作: { 値: 動作 }, 材料: { 中身: 材料 } }, 守る: ['材料'] }).出す物.答え;
// 比べた結果の状態かは、決まり 決まり/まとめ.sql/手順の進め方の値の形.sql が決める
export const isState = (s) => ask('状態', { 字: typeof s === 'string' ? s : null });
// 値かファイルが足りないときに止めるための誤り。終了は終了コード
export class Missing extends Error {
  constructor(lines, 終了 = 2) { super(lines.join('\n')); this.lines = lines; this.終了 = 終了; }
}
export const needValue = (name) => new Missing([`足りない値: ${name}。渡し方: --set ${name}=<値> を付けて、もう一度実行する。`]);
export const needFile = (file, step) => new Missing([`足りないファイル: ${file}。渡し方: step ${step} でこのファイルを書いてから、もう一度実行する。`]);
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const parsed = (t) => { try { return { 値: JSON.parse(t) }; } catch { return null; } };
// 出力の全文と 1 行目のどちらを JSON として使うか(どちらも使わないか)は、決まり 決まり/まとめ.sql/手順の進め方の値の形.sql が決める
export const tryJson = (text) => {
  const t = String(text ?? '').trim();
  const 全文 = t ? parsed(t) : null;
  const 一行目 = t && !全文 ? parsed(t.split('\n')[0]) : null;
  const 使う = ask('出力の読み方', { 空: !t, 全文: Boolean(全文), 一行目: Boolean(一行目) });
  return { 全文, 一行目 }[使う]?.値 ?? null;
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

// 準備情報を読むときと、値かファイルを読めないときの合否と止まる文は、決まり 決まり/まとめ.sql/準備情報の読みの止まり.sql が決める
const judgeStop = (材料) => judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/準備情報の読みの止まり.sql'), inputs: { 材料: { 中身: 材料 } }, 守る: ['材料'] }).問題[0];
export function checkPrep(段, step, 道, 有) {
  const p = judgeStop({ 段, step: String(step), 道, 有 });
  if (p) throw new Missing([p.理由], p.終了);
}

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
      try { return readJson(p).categories ?? {}; } catch { return checkPrep('読む', prepStep, p); }
    },
    get shape() {
      const v = ctx.prepInfo.環境?.shape?.shape?.value;
      checkPrep('shape', prepStep, tmpFile(infoName), Boolean(v));
      return v;
    },
    // 環境.facts の行「使う node のパスと版」の値から node のフォルダを取る。パスを持たない(既定の node)ときは、このスクリプトを実行している node のフォルダとする
    get nodeDir() {
      const facts = ctx.prepInfo.環境?.facts;
      const fact = Array.isArray(facts) ? facts.find((f) => f?.name === '使う node のパスと版') : undefined;
      checkPrep('node', prepStep, tmpFile(infoName), Boolean(fact));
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
    // 同じパスの「同じ」「違う」「ない」は置き換え、「この実行で書いた」の記録は残す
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
// 値のファイルの中身が使えない形かと、--set のあとの値のうち形に合わない箇所は、決まり 共通/scripts/決まり/まとめ.sql/手順の進め方の値の形.sql が決める。形 は、スキルの references/手順の進め方の値.schema.json の道(形のファイルを持たないスキルは渡さない)
export function runFlow(argv, { STEPS, makeCtx, s, overwriteLines, 形 }) {
  const judge = (inputs) => judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/手順の進め方の値の形.sql'), inputs: { ...inputs, ...(形 ? { 形: { 値: 形 } } : {}) } }).問題[0];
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
    const bad = judge({ 動作: { 値: '読む' }, 道: { 値: valuesFile } });
    if (bad) return fail2([bad.理由, bad.直し方]);
    values = readJson(valuesFile);
  }
  const ctx = makeCtx(tmp, values);
  // 「書く先の比べた結果に加える」は、SKILL.md の step が実行したスクリプトの比べた結果({パス: 「同じ」「違う」「ない」「この実行で書いた」})で、置き換えずに追加する
  for (const [k, v] of sets) {
    if (k === '書く先の比べた結果に加える' && v && typeof v === 'object') for (const [pth, st] of Object.entries(v)) ctx.merge(pth, st);
    else ctx.set(k, v);
  }
  // 一覧にない名前の値を受けて、使われないまま先へ進むのを防ぐため
  const outside = 形 ? judge({ 動作: { 値: '渡した値' }, 中身: { 値: JSON.stringify(values) } }) : undefined;
  if (outside && outside.直し方 === null) throw new Error(outside.理由);
  if (outside) return fail2([outside.理由, outside.直し方]);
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
    const p = judgeStop({ 段: '想定外', step, 道: tmp, 誤り: String(e?.message ?? e).split('\n')[0] });
    return finish(p.終了, [p.理由, p.直し方]);
  };
  for (let n = 0; n < MAX_STEPS; n++) {
    const def = STEPS[step];
    let args;
    try {
      args = def.script ? [s(def.script), ...def.args(ctx)] : def.command(ctx);
    } catch (e) {
      if (!(e instanceof Missing)) return unexpected(e);
      out['次の step'] = step;
      return finish(e.終了, e.lines);
    }
    const name = def.name ?? def.script ?? 'node -e';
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
      return finish(e.終了, e.lines);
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

// ── 前の形の一式の見分け ──
// 前の形の一式と、古い名前のファイルを見分けて出し、終了コード 0 で終える。skill は呼び出し元のスキルの名前。
// extraRow は、legacy の表にない古いファイルを [前のパス, 新しいパス] で返す(当たらないときは null)
export function findLegacyKit(argv, { skill: SKILL, infoName, 記録を移す = false }) {
  // 工程ごとの前の記録(記録-<工程>.md)は、定義の legacy の表に行がないので、ここで cases/<工程>/記録.json への移す手順にする(補助の設定ファイルにしない)
  const extraRow = (p) => (記録を移す && /^記録-[^/]+\.md$/.test(p) ? [p, `cases/${p.slice('記録-'.length, -'.md'.length)}/記録.json`] : null);
  const [dir, ...rest] = argv;
  const placesGiven = rest[0] === '--places';
  const stage = placesGiven ? rest[1] : undefined;
  // 呼び出しの誤りと、その文と終了コードは、決まり 共通/scripts/決まり/まとめ.sql/前の形の一式の呼び出し.sql が決める
  const notDir = !!dir && fs.existsSync(dir) && !fs.statSync(dir).isDirectory();
  // 前の形の一式があるかも同じ決まりが決めるので、見分けに使うファイルの有無を渡す
  const has = (p) => fs.existsSync(path.join(dir, p));
  const 有 = dir ? { 設定: has('e2e.config.ts'), 今の準備情報: has(`info/${infoName}`), 前の準備情報: has(infoName), 前の実行スクリプト: has('tools/run-e2e.mjs') } : {};
  const { 問題: [bad], 出す物 } = judgeSync({ rules: path.join(import.meta.dirname, '決まり/まとめ.sql/前の形の一式の呼び出し.sql'), base: import.meta.dirname, inputs: { 引数: { 中身: argv }, フォルダでない: { 値: notDir ? '1' : '0' }, 有: { 中身: 有 } } });
  if (bad) { console.error(`${bad.理由}${bad.直し方}`); process.exit(bad.終了); }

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
  // 今の形の e2e/ の中で、名前だけが前の版のファイル(renamed の from)を見分ける。前の形の一式の道のあとにも、早く終わる道の前にも置くため、finish の中で行う。
  function printRenamed() {
    const hits = (layout.renamed ?? []).filter((r) => has(r.from));
    console.log(`古い名前のファイル: ${hits.length > 0 ? 'ある' : 'ない'}`);
    for (const r of hits) console.log(`移す手順: ${r.from} を ${r.to} に移す`);
  }
  const finish = (renamed = true) => { if (renamed) printRenamed(); printPlaces(); process.exit(0); };

  // e2e のフォルダがないとき(初めての準備)は、前の形の一式も古い名前のファイルもない。
  if (!fs.existsSync(dir)) { console.log('前の形の一式: ない'); console.log('古い名前のファイル: ない'); finish(false); }
  console.log(`前の形の一式: ${出す物.前の形}`);
  if (出す物.前の形 === 'ない') finish();

  // 山かっこの置き換えを持つパスを、名前付きの組の正規表現にする。<工程> は短い方から、ほかは / を含まない 1 つ以上の字に当たる。
  function toRegExp(pattern) {
    const names = [];
    let src = '';
    // 末尾の / を除いてフォルダの行もファイルの行と同じ形で当て、山かっこの部分とほかの部分に分けるため
    for (const part of pattern.replace(/\/$/, '').split(/(<[^>]+>)/)) {
      // 「結果-<工程>-<番号>.md」で、<工程> が <番号> の字まで取らないように、<工程> だけを短い方から当てるため
      if (/^<[^>]+>$/.test(part)) { names.push(part); src += `(${part === '<工程>' ? '[^/]+?' : '[^/]+'})`; }
      // パスの字を、正規表現の特別な字として読まずにそのままの字で当てるため
      else src += 正規表現に逃がす(part);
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
