#!/usr/bin/env node
// 目的: 版を登録する前に、DB の制約だけでは決まらない 16 個の条件を、下書きのフォルダと DB の行と、同梱のテストを動かした記録で確かめる。スキル自体を確かめる 3 本のうちの 3 本目(同梱のテストを動かして、記録する)
// 引数: なし(import して checkAll({ db, skill, dir, cssPath, tools }) を呼ぶ)。環境変数 TRACE_OUT があるときは、動かしたスクリプトの読み書きと終わり方を記録する部品として働く
// 読むもの: 下書きのフォルダ、開いている DB、共通の CSS の元、共有のツールの置き場
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 該当なし(判定できないときは、例外を投げる)
import { pack } from '../確かめ/まとめ.mjs';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = import.meta.url;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ======== 記録の部品(--import で、テストと、テストが動かすスクリプトの全部に入る) ========
if (process.env.TRACE_OUT) recorder();
function recorder() {
  const real = { ...fs }; const cp0 = spawnSync; const root = process.env.TRACE_ROOT; const dry = process.env.TRACE_DRY === '1'; const spoil = process.env.TRACE_SPOIL;
  const out = path.join(process.env.TRACE_OUT, `${process.pid}-${crypto.randomBytes(4).toString('hex')}.jsonl`);
  let main = ''; try { main = process.argv[1] ? real.realpathSync.native(process.argv[1]) : ''; } catch { /* node -e の引数は、ファイルでない */ } const rel = main.startsWith(root + path.sep) ? path.relative(root, main) : null;
  const fd = real.openSync(out, 'a'); const log = (o) => real.writeSync(fd, JSON.stringify(o) + '\n');
  // 書いたファイルのうち、呼び出し元の一番近い同梱のスクリプトを、書き手とする(テストが import して呼んだときも、書き手が決まる)
  const writer = () => { for (const l of (new Error().stack ?? '').split('\n')) { const m = l.match(/(?:file:\/\/)?(\/[^():]+\.(?:mjs|cjs|js)):\d+/); if (!m) continue; let p = m[1]; try { p = decodeURIComponent(p); } catch { /* そのまま */ }
    if (p.startsWith(root + path.sep)) return path.relative(root, p); } return null; };
  const inTest = (w) => !w || /^scripts\/tests\//.test(w); const made = new Set(); const temps = []; let others = 0; const err = []; let printed = 0; let seq = 0; const wrote = new Set(); const approvals = new Map();
  // 2 回目の実行では、前からあるファイルは変えない。新しく作る物は本当に作り、一覧 TRACE_MADE に書いて、終わったあとに全部消す
  const usesDb = () => process.moduleLoadList.some((m) => / (node:)?sqlite$/.test(m));
  const madeList = process.env.TRACE_MADE; const fresh = (p) => { if (!p) return; const d = real.openSync(madeList, 'a'); real.writeSync(d, `${p}\n`); real.closeSync(d); }; const mineNow = (p) => { let l = []; try { l = real.readFileSync(madeList, 'utf8').split('\n').filter(Boolean); } catch { /* まだない */ } return l.some((m) => p === m || p.startsWith(m + path.sep)); };
  // 前からある物を変える動作だけを、しない
  const hold = (p, now) => { if (!dry || !p) return false; if (now === null && !real.existsSync(p)) { fresh(p); return false; } return !mineNow(p); };
  const again = (extra) => { const list = path.join(process.env.TRACE_AGAIN, `${process.pid}-${crypto.randomBytes(4).toString('hex')}.made`); const r = cp0(process.execPath, [process.argv[1], ...process.argv.slice(2)], { encoding: 'utf8', timeout: 20000, input: '', env: { ...process.env, TRACE_OUT: process.env.TRACE_AGAIN, TRACE_DRY: '1', TRACE_MADE: list, ...extra } }); try { for (const p of real.readFileSync(list, 'utf8').split('\n').filter(Boolean)) real.rmSync(p, { recursive: true, force: true }); } catch { /* 作った物がない */ } return { code: r.status, out: sha((r.stdout ?? '') + (r.stderr ?? '')) }; };
  const abs = (p) => { if (typeof p === 'number') return null; try { return path.resolve(p instanceof URL ? fileURLToPath(p) : String(p)); } catch { return null; } };
  const peek = (p) => { try { return real.readFileSync(p); } catch { return null; } };
  const note = (act, p, o = {}) => { const w = writer(); if (!inTest(w) && act === '書く') wrote.add(p); if (!inTest(w)) log({ act, path: p, by: w, main: rel, seq: seq++, own: temps.some((t) => p.startsWith(t)), ...o }); return !inTest(w); };
  const keep = (b) => (b.length < 400000 && /partialFingerprints|"runs"/.test(b.toString('utf8')) ? b.toString('utf8') : undefined);
  const wrap = (name, f) => { const r = real[name]; fs[name] = function (...a) { return f.call(this, r, a); }; };
  const write = (r, a) => { const p = abs(a[0]); if (!p) return r.apply(fs, a); const enc = typeof a[2] === 'string' ? a[2] : a[2]?.encoding; const now = peek(p); const next = Buffer.isBuffer(a[1]) || ArrayBuffer.isView(a[1]) ? Buffer.from(a[1]) : Buffer.from(String(a[1]), enc ?? 'utf8');
    const flagA = a[2]?.flag === 'a'; note('書く', p, { existed: now !== null, same: !flagA && now !== null && now.equals(next), made: made.has(p), body: keep(next) }); if (now === null) made.add(p); if (hold(p, now)) return undefined; return r.apply(fs, a); };
  wrap('writeFileSync', write);
  wrap('appendFileSync', (r, a) => { const p = abs(a[0]); if (!p) return r.apply(fs, a); const now = peek(p); note('書く', p, { existed: now !== null, same: false, made: made.has(p) }); if (now === null) made.add(p); return hold(p, now) ? undefined : r.apply(fs, a); });
  wrap('copyFileSync', (r, a) => { const p = abs(a[1]); const now = peek(p); const next = peek(a[0]); note('書く', p, { existed: now !== null, same: now !== null && next !== null && now.equals(next), made: made.has(p) }); if (now === null) made.add(p); return hold(p, now) ? undefined : r.apply(fs, a); });
  wrap('renameSync', (r, a) => { const from = abs(a[0]); const p = abs(a[1]); const now = peek(p); const next = peek(from); note('書く', p, { existed: now !== null, same: now !== null && next !== null && now.equals(next), made: made.has(p), from }); if (now === null) made.add(p); return hold(p, now) ? undefined : r.apply(fs, a); });
  wrap('mkdirSync', (r, a) => { const p = abs(a[0]); if (p && !real.existsSync(p)) { made.add(p); if (dry) { let top = p; while (!real.existsSync(path.dirname(top))) top = path.dirname(top); fresh(top); } } return r.apply(fs, a); });
  wrap('mkdtempSync', (r, a) => { const p = r.apply(fs, a); made.add(path.resolve(String(p))); if (dry) fresh(path.resolve(String(p))); temps.push(path.resolve(String(p)) + path.sep); return p; });
  for (const n of ['rmSync', 'unlinkSync', 'rmdirSync']) wrap(n, (r, a) => { const p = abs(a[0]); const was = p && real.existsSync(p); const mine = [...made].some((m) => p === m || p?.startsWith(m + path.sep)); if (was) note('消す', p, { made: mine }); return dry && was && !mineNow(p) ? undefined : r.apply(fs, a); });
  wrap('readFileSync', (r, a) => { const v = r.apply(fs, a); const p = abs(a[0]); if (!p || p.startsWith(root + path.sep) || p.includes('/node_modules/')) return v; const w = writer(); if (inTest(w)) return v;
    log({ act: '読む', path: p, by: w, main: rel, seq: seq++, own: wrote.has(p) }); if (/承認[^/]*\.json$/.test(p) && /[0-9a-f]{12,64}/.test(v.toString('utf8')) && rel && !inTest(rel) && !dry && process.env.TRACE_AGAIN && !others && !usesDb() && !wrote.size && !approvals.has(p)) { approvals.set(p, null); const x = again({}); const y = again({ TRACE_SPOIL: p }); approvals.set(p, { sure: x.code === 0, changed: x.code !== y.code || x.out !== y.out }); }
    // 承認の記録の、中身の値(16 進の並び)を 1 文字変えて読ませる
    if (spoil && p === spoil) { const s = v.toString('utf8').replace(/[0-9a-f]{12,64}/g, (h) => (h[0] === '0' ? '1' : '0') + h.slice(1)); return typeof v === 'string' ? s : Buffer.from(s); } return v; });
  for (const n of ['writeFile', 'appendFile', 'rm', 'unlink']) { const r = fs.promises[n]; const sync = { writeFile: 'writeFileSync', appendFile: 'appendFileSync', rm: 'rmSync', unlink: 'unlinkSync' }[n]; fs.promises[n] = async (...a) => (typeof a[0] === 'object' && !(a[0] instanceof URL) ? r.apply(fs.promises, a) : fs[sync](...a)); }
  // node のほかのプログラムを動かしたスクリプトは、もう一度動かすと外の状態が変わるので、もう一度動かす確かめの対象から外す
  const cp = createRequire(import.meta.url)('node:child_process'); for (const n of ['spawnSync', 'execFileSync', 'spawn', 'execFile', 'execSync', 'exec']) { const r = cp[n]; cp[n] = function (c, ...a) { if (!/(^|\/)node$/.test(String(c))) others++; return r.call(this, c, ...a); }; }
  syncBuiltinESMExports();
  const ew = process.stderr.write; process.stderr.write = function (c, ...a) { err.push(Buffer.from(c).toString('utf8')); return ew.call(this, c, ...a); };
  const ow = process.stdout.write; process.stdout.write = function (c, ...a) { printed += c.length; return ow.call(this, c, ...a); };
  let raw = false; process.on('uncaughtExceptionMonitor', () => { raw = process.listenerCount('uncaughtException') === 0; });
  if (rel && !inTest(rel)) process.on('exit', (code) => log({ act: '終わる', main: rel, args: process.argv.slice(2), cwd: process.cwd(), code, err: err.join('').slice(0, 4000), printed, others, raw }));
  // 終わったスクリプトを、同じ引数で、書かずにもう一度動かす。同じ中身を書き直すかと、承認の中身の値が違うときに動きが変わるかを見る
  if (rel && !inTest(rel) && !dry && process.env.TRACE_AGAIN) process.on('exit', (code) => {
    for (const [p, x] of approvals) if (x && (x.sure || x.changed)) log({ act: '古い承認', main: rel, path: p, wrote: wrote.size, changed: x.changed });
    if (code !== 0 || others || !wrote.size || usesDb()) return; const plain = again({});
    log({ act: 'もう一度', main: rel, code: plain.code, files: [...wrote] });
  });
}

// ======== 動かす ========
const readLog = (d) => fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => ({ ...JSON.parse(l), proc: f })));
const runNode = (args, opt) => new Promise((res) => { const c = spawn(process.execPath, args, { ...opt, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; c.stdout.on('data', (b) => { o += b; }); c.stderr.on('data', (b) => { o += b; }); const t = setTimeout(() => c.kill('SIGKILL'), opt.limit ?? 300000); c.on('close', (code, sig) => { clearTimeout(t); res({ code, sig, out: o }); }); });
const pool = async (list, n, f) => { const it = list[Symbol.iterator](); await Promise.all(Array.from({ length: n }, async () => { for (const x of it) await f(x); })); };

// ブラウザか、この PC の中だけのポートを使うスキルのときに、今の動かし方で両方が使えるかを、テストの前に確かめる。使えないときは、使えない物の名前を返す
export async function missing(dir, tools) {
  const all = fs.existsSync(path.join(dir, 'scripts')) ? fs.readdirSync(path.join(dir, 'scripts'), { recursive: true }).map(String).filter((f) => /\.(mjs|cjs|js)$/.test(f) && !/node_modules|\.tools/.test(f)).map((f) => fs.readFileSync(path.join(dir, 'scripts', f), 'utf8')).join('\n') : '';
  const probes = []; if (/\.listen\(/.test(all)) probes.push(['ポート', "require('http').createServer().on('error',()=>process.exit(1)).listen(0,'127.0.0.1',()=>process.exit(0))"]);
  if (/chromium\s*\.\s*launch|--remote-debugging-p/.test(all)) probes.push(['ブラウザ', `require(${JSON.stringify(path.join(tools ?? '', 'node_modules', 'playwright'))}).chromium.launch().then((b)=>b.close()).then(()=>process.exit(0),()=>process.exit(1))`]);
  const r = await Promise.all(probes.map(async ([n, code]) => [n, (await runNode(['-e', code], { env: process.env, limit: 30000 })).code])); return r.filter(([, c]) => c !== 0).map(([n]) => n);
}
// 飛ばしたテストの行。飛ばしたテストは、合格と数えない
const skippedLine = (out) => out.split('\n').find((l) => /^\s*ok \d+ .*# SKIP\b|^\s*﹣ |^\s*飛ばした[:: ]/.test(l))?.trim().slice(0, 160);

// 下書きの写しで、同梱のテストの全部と、もう一度動かす確かめと、引数を間違えた呼び出しを流して、記録を返す
// common は、共通のフォルダのファイル([パス, 中身] の並び)。渡すと、写しの隣の「共通/」に書く。渡さないときは、near の「共通/」を写す(スキルは、../共通/<パス> で読む)
export async function trace(dir, tools, near = path.dirname(dir), common = null) {
  const no = await missing(dir, tools); if (no.length) throw new Error(`このスキルのテストは${no.join('と')}を使うが、今の動かし方では使えない。AI が次にすること: 同じコマンドを、サンドボックスの外で、もう一度実行する(検査は、まだ 1 つも動かしていない)`);
  const work = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'before-release-')));
  try {
    const root = path.join(work, 'skills', path.basename(dir)); fs.cpSync(dir, root, { recursive: true, dereference: true }); for (const n of fs.readdirSync(near)) if (n !== path.basename(dir) && fs.existsSync(path.join(near, n, 'SKILL.md'))) fs.symlinkSync(fs.realpathSync(path.join(near, n)), path.join(work, 'skills', n));
    const shared = path.join(work, 'skills', '共通'); if (common) for (const [p, body] of pack(common)) { fs.mkdirSync(path.dirname(path.join(shared, p)), { recursive: true }); fs.writeFileSync(path.join(shared, p), body, { mode: /\.(mjs|cjs|js|sh)$/.test(p) ? 0o755 : 0o644 }); } else if (fs.existsSync(path.join(near, '共通'))) fs.cpSync(path.join(near, '共通'), shared, { recursive: true, dereference: true });
    if (!fs.existsSync(path.join(root, '.tools', 'node_modules')) && tools) { fs.mkdirSync(path.join(root, '.tools'), { recursive: true }); fs.symlinkSync(path.join(tools, 'node_modules'), path.join(root, '.tools', 'node_modules')); }
    const tmp = path.join(work, 'tmp'); fs.mkdirSync(tmp); const logs = (n) => { const d = path.join(work, n); fs.mkdirSync(d); return d; };
    // ブラウザなどのツールの置き場は、PC ごとに違うので、今の品質の検査と同じ一覧から読む(環境変数 TEST_TOOLS_LIST)。環境変数に値があるときは、その値を使う
    const LIST = process.env.TEST_TOOLS_LIST; const places = Object.fromEntries(Object.entries(LIST && fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : {}).map(([k, p]) => [k, p.replace(/^~(?=\/)/, os.homedir())]).filter(([k, p]) => !process.env[k] && fs.existsSync(p)));
    const env = (o, extra = {}) => ({ ...process.env, ...places, TMPDIR: tmp, TRACE_OUT: o, TRACE_ROOT: root, NODE_OPTIONS: `--no-warnings --import=${SELF}`, SKILL_DATA_CHECK_TOOLS: tools ?? '', ...extra });
    const td = path.join(root, 'scripts', 'tests'); const tests = fs.existsSync(td) ? fs.readdirSync(td).filter((f) => /(\.test\.(mjs|cjs|js)|^test-.*\.(mjs|cjs|js))$/.test(f)).sort() : [];
    const first = logs('1'); const again = logs('3'); const failed = [];
    await pool(tests, 4, async (t) => { const r = await runNode([path.join(td, t)], { cwd: root, env: env(first, { TRACE_AGAIN: again }) }); if (r.code !== 0) failed.push({ test: t, code: r.code, out: r.sig ? `理由: 300 秒で終わらない` : r.out.slice(-3000) }); else if (skippedLine(r.out)) failed.push({ test: t, code: 0, out: `理由: 飛ばしたテストがある: ${skippedLine(r.out)}` }); });
    const second = logs('2'); const scripts = fs.existsSync(path.join(root, 'scripts')) ? fs.readdirSync(path.join(root, 'scripts')).filter((f) => /\.(mjs|cjs|js)$/.test(f)) : [];
    // 呼び出しごとに、別の空のフォルダを使う(前の呼び出しが作った物を、読ませない)
    const blank = path.join(work, '空'); fs.mkdirSync(blank); let turn = 0;
    await pool(scripts, 4, async (s) => { for (const n of [0, 1]) { const id = String(turn++); const empty = path.join(blank, id); fs.mkdirSync(empty); await runNode([path.join(root, 'scripts', s), ...(n ? [path.join(empty, 'ない.json')] : [])], { cwd: empty, env: env(second, { TRACE_DRY: '1', TRACE_MADE: path.join(second, `${id}.made`) }), limit: 20000 }); } });
    const strip = (r) => ({ ...r, rel: r.path?.startsWith(tmp + path.sep) ? path.relative(tmp, r.path) : r.path });
    return { tests, failed, scripts, rows: readLog(first).map(strip), probes: readLog(second).map(strip), again: readLog(again).map(strip) };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// ======== 判定 ========
const HEAD = ['目的', '引数', '読むもの', '書くもの', '終了コード'];
const headOf = (body) => { const l = body.split('\n').slice(1, 6); return Object.fromEntries(HEAD.map((k, i) => [k, l[i]?.startsWith(`// ${k}: `) ? l[i].slice(k.length + 5).trim() : ''])); };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 表に書いたパスの、最後の名前の形。<…> と * は、どんな名前にも当たる
const patterns = (text) => [...String(text).matchAll(/`([^`]+)`/g)].flatMap((m) => m[1].split(/ と |、/)).map((p) => { const x = p.trim().replace(/\/$/, '').split('/'); while (x.length > 1 && /^<[^>]*>$/.test(x.at(-1)) && !/^<[^>]*>$/.test(x.at(-2))) x.pop(); return x.pop(); }).filter((n) => n && /[.<*]|\p{L}/u.test(n)).map((n) => ({ any: /^<[^>]*>$/.test(n), re: new RegExp('^' + n.split(/<[^>]*>|\*/).map(esc).join('.+') + '$') }));
const list = (a, n = 5) => [...new Set(a)].slice(0, n).join('、') + (new Set(a).size > n ? ` ほか ${new Set(a).size - n} 件` : '');
const base = (p) => path.posix.basename(p).normalize('NFC');

// db: 開いている DB(読むだけ)。dir: 書き出した下書きのフォルダ。cssPath: 共通の CSS の元。tools: node_modules を持つ共有の置き場。un: DB の文の ⟦番号⟧ を、今の番号と名前にする関数
export async function checkAll({ db, skill, dir, cssPath, tools, un = (s) => s, near, traced, common = null }) {
  if (!fs.existsSync(path.join(dir, 'SKILL.md'))) throw new Error(`${dir} に SKILL.md がない`);
  if (!cssPath || !fs.existsSync(cssPath)) throw new Error('共通の CSS の元がない');
  const q = (sql, ...a) => db.prepare(sql).all(...a); const out = []; const say = (item, bad, good) => out.push({ item, ok: bad.length ? 0 : 1, evidence: (bad.length ? `外れ ${bad.length} 件: ${bad.slice(0, 8).join(' / ')}` : good).slice(0, 1500) });
  const read = (p) => fs.readFileSync(path.join(dir, p), 'utf8'); const walk = (d) => (fs.existsSync(path.join(dir, d)) ? fs.readdirSync(path.join(dir, d), { withFileTypes: true }).flatMap((e) => (e.name === '.tools' ? [] : e.isDirectory() ? walk(path.posix.join(d, e.name)) : [path.posix.join(d, e.name)])) : []);
  const files = walk(''); const md = files.filter((f) => f === 'SKILL.md' || /^(references|assets)\/.*\.md$/.test(f)); const scripts = files.filter((f) => /^scripts\/[^/]+$/.test(f)); const tests = files.filter((f) => /^scripts\/tests\/[^/]+$/.test(f)); const isJs = (f) => /\.(mjs|cjs|js)$/.test(f);
  const T = traced ?? await trace(dir, tools, near, common);
  // 動かない検査で合格にしない。同梱のテストが 1 つでも落ちたら、記録を使う条件は、判定しない
  if (T.failed.length) throw new Error(`同梱のテストが落ちるか、飛ばされたので、動かした記録で判定できない: ${T.failed.map((f) => `${f.test}(${f.out.split('\n').filter((l) => /Error|理由|expected|不合格|EPERM/.test(l)).slice(-1).join('').trim().slice(0, 160) || '理由の行がない'})`).slice(0, 4).join(' / ')}`);
  // 見本を作るスクリプトの読み書きと、書き終えてから名前を変える途中の仮のファイルは、使うときの動きに入らない
  const SAMPLE = 'scripts/make-sample.mjs'; const moved = new Set(T.rows.filter((r) => r.from).map((r) => r.from)); const W = T.rows.filter((r) => r.act === '書く' && r.main !== SAMPLE && !moved.has(r.path)); const ours = new Set(W.filter((r) => /^scripts\/[^/]+$/.test(r.main ?? '')).map((r) => r.path)); const D = T.rows.filter((r) => r.act === '消す'); const E = [...T.rows, ...T.probes].filter((r) => r.act === '終わる'); const R = T.rows.filter((r) => r.act === '読む');
  const outputs = q('SELECT name, kind, how FROM skill_output WHERE skill = ?', skill).map((o) => ({ ...o, how: un(o.how) })); const arts = q('SELECT name, place FROM skill_artifact WHERE skill = ?', skill).map((a) => ({ ...a, place: un(a.place) }));
  const outP = outputs.filter((o) => o.kind !== 'チャットへの表示').flatMap((o) => patterns(o.how)); const artP = arts.filter((a) => !/^一時フォルダ/.test(a.name)).flatMap((a) => patterns(a.place)); const segs = (r) => (r.rel ?? r.path).split('/').map((x) => x.normalize('NFC')); const hit = (P, r) => segs(r).some((n) => P.some((x) => !x.any && x.re.test(n)));
  const open = outP.some((x) => x.any); // 書き換える対象のファイルのように、名前が決まらない出力を持つ

  // 3、4、10、18、43、44 は、旧のスキルでは調べない。旧は保存用で、断る対象は新だけ(sf_fact_bad は新のスキルだけを見る)

  // 3 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(3, [], '事実と sf_fact_bad で決める');
  // 4 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(4, [], '事実と sf_fact_bad で決める');
  // 10 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(10, [], '事実と sf_fact_bad で決める');
  // 18 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(18, [], '事実と sf_fact_bad で決める');

  // 14 スクリプトが書いた物は、最終出力か中間成果物の表にある。引数で渡されたパスは、名前を呼ぶ側が決めるので、手順のコマンドの名前で見る
  { const bad = []; let seen = 0; const sample = q('SELECT sample_command c FROM skill_guide WHERE skill = ?', skill).map((r) => un(r.c).match(/scripts\/[^\s"`]+/)?.[0]); const ends = new Map(E.map((e) => [e.proc + e.main, e])); const given = (r) => (ends.get(r.proc + r.main)?.args ?? []).some((a) => r.path && (path.resolve('/', a) === r.path || a.endsWith('=' + r.path)));
    for (const r of W) { if (/(^|\/)\.tools(\/|$)/.test(r.path) || r.path.includes('/node_modules/') || r.own || !/^scripts\/[^/]+$/.test(r.main ?? '') || (sample.includes(r.main) && files.includes(`samples/${base(r.path)}`))) continue; seen++; if (!given(r) && !hit(outP, r) && !hit(artP, r) && !(open && r.existed)) bad.push(`${r.by} が書いた ${base(r.path)}`); }
    say(14, [...new Set(bad)], `動かした記録の ${seen} 回の書き込みは、表にある物か、引数で渡された先だけ`); }
  // 15 同じ中身のファイルを書き直さない。もう一度動かした記録で見る
  { const mine = (r) => !hit(artP, r) && (hit(outP, r) || (open && r.existed && !ours.has(r.path))); const re = T.again.filter((r) => r.act === '書く' && r.main !== SAMPLE && r.same && mine(r) && base(r.path) !== 'guide.html'); const once = W.filter((r) => r.same && !r.made && mine(r) && base(r.path) !== 'guide.html'); const tried = T.rows.filter((r) => r.act === 'もう一度' && r.code === 0);
    const need = outputs.some((o) => o.kind === 'ファイル'); const bad = [...new Set([...re, ...once].map((r) => `${r.by} が、同じ中身の ${base(r.path)} を書き直した`))]; if (need && !tried.length && !once.length && W.some(mine)) bad.push('同じ入力で 2 回動かして確かめられたスクリプトがない'); say(15, bad, need ? `同じ入力で 2 回目を動かした ${tried.length} 回で、同じ中身の書き直しがない` : '最終出力の表に、種類が「ファイル」の行がない'); }
  // 16 消すのは、自分がその回に作った物か、中間成果物の表にある物か、文書に「消す」と書いた物だけ
  { const says = md.flatMap((f) => read(f).split('\n')).filter((l) => /消す|削除/.test(l)); const bad = D.filter((r) => !r.made && !hit(artP, r) && !(says.some((l) => l.includes(base(r.path))) || patterns(says.join('\n')).some((x) => !x.any && x.re.test(base(r.path)))) && !/(^|\/)\.tools(\/|$)/.test(r.path)).map((r) => `${r.by} が、${base(r.path)} を消した`); say(16, [...new Set(bad)], `動かした記録の ${D.length} 回の削除は、自分が作った物か、消すと書いた物だけ`); }
  // 22 失敗したら、理由を出して、0 でない終了コードで終わる
  const run = E.filter((e) => /^scripts\/[^/]+$/.test(e.main)); const lib = (f) => /部品|import して|require/.test(headOf(read(f)).目的 + headOf(read(f)).引数); const failed = run.filter((e) => e.code); for (const e of run) if (e.raw) e.err ||= '(誤りの記録)';
  { // 頭の説明が、失敗でない結果(「すべて同じ中身なので書かなかった」など)とした終了コードは、何も出さなくてよい
    const result = (e) => { const t = files.includes(e.main) ? headOf(read(e.main)).終了コード.split(/(?<=。)/).find((x) => new RegExp(`(?<![0-9])${e.code}(?![0-9])`).test(x)) : null; return t && !/誤り|失敗|読めない|書けない|違反|外れ|中止|拒/.test(t); };
    const bad = failed.filter((e) => !e.err.trim() && !e.printed && !result(e)).map((e) => `${e.main} が、終了コード ${e.code} で、何も出さずに終わった`); for (const f of scripts.filter(isJs)) { if (lib(f)) continue; if (!run.some((e) => e.main === f)) bad.push(`${f} を動かした記録がない`); else if (!failed.some((e) => e.main === f) && !/^なし/.test(headOf(read(f)).引数)) bad.push(`${f} が失敗する場面の記録がない`); } say(22, [...new Set(bad)], `失敗した ${failed.length} 回は、全部、理由を出して 0 でない終了コードで終わった`); }
  // 23 頭の説明と、実際の終了コード、書いた物が合い、失敗の文が、理由と直し方を持つ
  { const bad = []; const H = new Map(scripts.filter(isJs).map((f) => [f, headOf(read(f))])); for (const [f, h] of H) for (const k of HEAD) if (!h[k]) bad.push(`${f}: 頭の説明の「${k}」がない`);
    for (const e of run) { const h = H.get(e.main); if (h?.終了コード && !lib(e.main) && !/^(なし|該当なし)/.test(h.終了コード) && !new RegExp(`(?<![0-9])${e.code}(?![0-9])`).test(h.終了コード) && !(e.code && /0 でない/.test(h.終了コード))) bad.push(`${e.main}: 終了コード ${e.code} が、頭の説明にない`); if (e.raw) bad.push(`${e.main}: 誤りの記録を、そのまま出して終わった`); else if (e.code && e.err.trim() && !/直し方|次にすること|使い方|ください|直す|確かめ|実行する|渡す|用意|もう一度|(?:する|選ぶ|付ける|置く|書く|消す|入れる|なおす|合わせる|変える)[。)」]?\s*$/m.test(e.err)) bad.push(`${e.main}: 失敗の文に、直し方がない(${e.err.trim().split('\n')[0].slice(0, 60)})`); }
    for (const r of W) if (H.get(r.by)?.書くもの && /^なし([。(（]|$)/.test(H.get(r.by).書くもの)) bad.push(`${r.by}: 頭の説明は「書くもの: なし」なのに、${base(r.path)} を書いた`); say(23, [...new Set(bad)], `スクリプト ${H.size} 本の頭の説明が、${run.length} 回の終わり方と、書いた物に合う`); }
  // 35 スクリプトが書いて、別のスクリプトが読むデータは、JSON
  { const ext = (p) => path.posix.extname(p).toLowerCase(); const OUTSIDE = /(^|\/)(DESIGN\.md|検証計画\.md|SKILL\.md|\.gitignore|package(-lock)?\.json)$/; const DATA = new Set(['.txt', '.csv', '.tsv', '.yaml', '.yml', '.ndjson', '.jsonl', '.md', '.xml', '.toml']); const by = new Map(); for (const w of W) if (/^scripts\/[^/]+$/.test(w.main ?? '')) by.set(w.path, w);
    const bad = R.filter((r) => { const w = by.get(r.path); return w && w.main !== r.main && r.main && DATA.has(ext(r.path)) && !OUTSIDE.test(r.path) && !(open && w.existed); }).map((r) => `${by.get(r.path).main} が書いた ${base(r.path)} を、${r.main} が読む`); const n = new Set(R.filter((r) => by.has(r.path) && by.get(r.path).main !== r.main).map((r) => r.path)).size; say(35, [...new Set(bad)], `スクリプトの間で受け渡した ${n} 個のファイルに、JSON でないデータがない`); }

  // 17 形のファイルと確かめのスクリプトが、欠けた値、空の値、決まった値の外を止める
  { const S = files.filter((f) => /^references\/.*\.schema\.json$/.test(f)); const J = [...new Set([...W, ...R].filter((r) => /\.json$/.test(r.path) && (hit(outP, r) || hit(artP, r)) && !/(^|\.)package(-lock)?\.json$/.test(base(r.path))).map((r) => base(r.path)))]; const bad = []; let tried = 0;
    if (J.length && !S.length) bad.push(`JSON を読み書きするのに、形のファイルがない(${list(J)})`);
    for (const f of S) { let schema; try { schema = JSON.parse(read(f)); } catch { bad.push(`${f}: JSON として読めない`); continue; }
      const deref = (n) => { let k = 0; while (n?.$ref?.startsWith('#') && k++ < 9) n = n.$ref.slice(1).split('/').slice(1).reduce((a, x) => a?.[decodeURIComponent(x).replace(/~1/g, '/').replace(/~0/g, '~')], schema); return n; };
      const seen = new Set();
      const visit = (raw, at) => { const n = deref(raw); if (!n || typeof n !== 'object' || seen.has(n)) return; seen.add(n); const t = [].concat(n.type ?? []); if (n.properties) { tried++; const own = Object.keys(n.properties); if (!at.includes('/条件') && own.length && !(n.required ?? []).length) bad.push(`${f} ${at || '/'}: 必ず要る欄が 1 つもない`); if (!at.includes('/条件') && n.additionalProperties !== false && n.unevaluatedProperties !== false) bad.push(`${f} ${at || '/'}: 決めていない欄を止めない`); for (const k of own) visit(n.properties[k], `${at}/${k}`); }
        if (n.enum) { tried++; if (n.enum.includes('決まった値の外')) bad.push(`${f} ${at}: 決まった値の外を止めない`); } else if (t.includes('string') && n.const === undefined) { tried++; if (!(n.minLength > 0) && (!n.pattern || new RegExp(n.pattern, 'u').test('')) && !/空/.test(n.description ?? '')) bad.push(`${f} ${at}: 空の値を止めない(空でよい欄は、description に「空」と書く)`); }
        if (n.items) visit(n.items, `${at}/*`); for (const k of ['oneOf', 'anyOf', 'allOf']) (n[k] ?? []).forEach((x) => visit(x, `${at}/条件`)); if (typeof n.additionalProperties === 'object') visit(n.additionalProperties, `${at}/*`); }; visit(schema, ''); }
    // 確かめのスクリプトが、本当に止めるか。空の値を渡して、0 でない終了コードになるかを見る
    const checker = scripts.find((f) => /check-shape|check-schema|validate/.test(f)); if (S.length) { if (!checker) bad.push('形のファイルを使う、確かめのスクリプトがない'); else { const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'before-shape-')); try { fs.writeFileSync(path.join(d, '空.json'), '"形の外"'); for (const f of S) { tried++; const r = spawnSync(process.execPath, [path.join(dir, checker), path.join(dir, f), path.join(d, '空.json')], { encoding: 'utf8', env: { ...process.env, SKILL_DATA_CHECK_TOOLS: tools } }); if (r.status === 2) throw new Error(`${checker} を動かせない: ${r.stderr.trim().split('\n')[0]}`); if (r.status === 0) bad.push(`${checker} が、${f} に合わない値を止めない`); } } finally { fs.rmSync(d, { recursive: true, force: true }); } } }
    say(17, bad, S.length ? `形のファイル ${S.length} 個の ${tried} か所が、欠けた値、空の値、決まった値の外を止める` : 'JSON のファイルを、読みも書きもしない(動かした記録と、最終出力と中間成果物の表に、JSON がない)'); }

  // 20 出力の HTML は、共通の CSS を同じ中身で持ち、色と大きさを変数で書く
  { const html = W.filter((r) => /\.html?$/.test(r.path) && base(r.path) !== 'guide.html' && !r.existed && (hit(outP, r) || hit(artP, r)) && !artP.some((x) => x.re.test(segs(r).at(-2) ?? '') || x.re.test(segs(r).at(-3) ?? ''))); const src = files.filter((f) => /^(scripts\/[^/]+\.(mjs|cjs|js)|assets\/.*\.(css|html|svg))$/.test(f)); const makes = html.length || outputs.some((o) => /\.html?`/.test(o.how) && !/guide\.html/.test(o.how)); const bad = [];
    if (makes) { const want = fs.readFileSync(cssPath, 'utf8').trim(); const MARK = /\/\* skill-output\.css ここから \*\/\n?([\s\S]*?)\/\* skill-output\.css ここまで \*\//g; const copies = [...(files.includes('assets/skill-output.css') ? [['assets/skill-output.css', read('assets/skill-output.css')]] : []), ...src.flatMap((f) => [...read(f).matchAll(MARK)].map((m) => [f, m[1]]))]; if (!copies.length) bad.push('共通の CSS を持たない'); for (const [f, t] of copies) if (t.trim() !== want) bad.push(`${f}: 共通の CSS が、元と違う`);
      for (const f of src.filter((x) => x !== 'assets/skill-output.css' && x !== SAMPLE)) { const t = read(f).replace(MARK, (m) => '\n'.repeat(m.split('\n').length - 1)); const css = /\.css$/.test(f) ? [[0, t]] : [...t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => [t.slice(0, m.index).split('\n').length - 1, m[1]]); for (const [off, c] of css) c.split('\n').forEach((l, i) => { for (const m of l.matchAll(/(?:^|[;{\s])(color|background(?:-color)?|border(?:-[a-z]+)*|fill|stroke|font-size|font-weight|line-height|padding(?:-[a-z]+)*|margin(?:-[a-z]+)*|gap|border-radius)\s*:\s*([^;}]+)/g)) if (!/ui-lint-allow/.test(l) && (/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(m[2]) || (/^(font-size|padding|margin|gap|border-radius)/.test(m[1]) && /(?<![\w-])(?!0(?:px|rem|em)?\b)[\d.]+(px|rem|em)\b/.test(m[2])))) bad.push(`${f}:${off + i + 1} ${m[1]}: ${m[2].trim().slice(0, 40)}`); }); } }
    say(20, bad, makes ? '共通の CSS が元と同じで、色と大きさは変数で書いている' : 'HTML を書き出さない(動かした記録と最終出力の表に、HTML がない)'); }

  // 39 指摘は、作り方の版を持つ指紋を持ち、規則の番号が違っても同じ、引用が違えば違う指紋になる
  { const docs = W.filter((r) => r.body).map((r) => { try { return [r, JSON.parse(r.body)]; } catch { return null; } }).filter((x) => x && Array.isArray(x[1].runs)); const res = docs.flatMap(([r, j]) => j.runs.flatMap((u) => (u?.results ?? []).filter(Boolean).map((x) => ({ r, x })))); const bad = []; const map = new Map(); const checks = /^checking$/.test(skill.split('-')[0]);
    for (const { r, x } of res) { const fp = x.partialFingerprints ?? {}; const ks = Object.keys(fp).filter((k) => /\/v\d+$/.test(k)); if (!ks.length) { bad.push(`${base(r.path)}: 版を持つ指紋がない指摘がある`); continue; } if (x.baselineState && !['new', 'unchanged', 'updated', 'absent'].includes(x.baselineState)) bad.push(`${base(r.path)}: 前の回と比べた状態が 4 つの外(${x.baselineState})`); const loc = x.locations?.[0]?.physicalLocation; const quote = loc?.region?.snippet?.text; if (!loc || !quote) continue; const k = ks[0]; const id = `${k}|${loc.artifactLocation?.uri}|${String(quote).replace(/\s+/g, ' ').trim()}`; if (map.has(id) && map.get(id) !== fp[k] && !/occurrence|:\d+$/.test(fp[k])) bad.push(`${base(r.path)}: 同じファイルの同じ引用の指紋が、2 通りある`); map.set(id, fp[k]); }
    if (checks && !res.length) bad.push('検査のスキルなのに、指紋を持つ指摘を書いた記録がない'); say(39, [...new Set(bad)], res.length ? `指摘 ${res.length} 件が、作り方の版を持つ指紋を持ち、同じ引用の指紋は同じ` : '指摘のファイルを書かない(動かした記録に、runs を持つ JSON がない)'); }
  // 40 承認した中身が変わったら、古い承認を使わない。承認の記録の中身の値を変えて読ませて、動きが変わるかを見る
  { const S = files.filter((f) => /^references\/.*承認.*\.schema\.json$/.test(f)); const tried = T.rows.filter((r) => r.act === '古い承認'); const bad = tried.filter((r) => !r.changed && r.wrote).map((r) => `${r.main} は、${base(r.path)} の中身の値が違っても、動きが変わらない`); const hash = S.filter((f) => /ハッシュ|指紋|中身の値|sha|hash|[0-9a-f]-?f?\]\{(12|40|64)\}/i.test(read(f))); for (const f of S) if (!hash.includes(f)) bad.push(`${f}: 承認した中身の値の欄がない`); if (hash.length && !tried.length) bad.push('古い承認を渡して確かめられたスクリプトがない'); else if (tried.length && !tried.some((r) => r.changed)) bad.push('承認の中身の値を比べるスクリプトがない'); say(40, [...new Set(bad)], S.length ? `中身の値を変えた承認を渡した ${tried.length} 回で、動きが変わった` : '承認の記録を持たない(references/ に、承認の形のファイルがない)'); }

  // 43 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(43, [], '事実と sf_fact_bad で決める');
  // 44 は、ここで判定しない(事実の収集の事実と、ビュー sf_fact_bad が決める)
  say(44, [], '事実と sf_fact_bad で決める');
  return out.sort((x, y) => x.item - y.item);
}
export const ITEMS = [3, 4, 10, 14, 15, 16, 17, 18, 20, 22, 23, 35, 39, 40, 43, 44];
