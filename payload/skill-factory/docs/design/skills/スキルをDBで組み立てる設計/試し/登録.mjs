// 目的: 版を登録する流れと、スキルの検査(安全性、品質)の部品。スキルを作る AI が、入口(登録する.mjs)から動かす。
//   - 規約違反を止めるDB制約: 版を登録するときに、DB の制約とトリガーが、規約に合わない中身の登録を止める。ツール(textlint、コマンドの決まりの検査、文を単語に分ける検査、品質の検査の部品の、動かさずに決まる条件、リンクを開くコマンド)は、結果を、表 scan_run、scan_hit、url_check に書くだけで、登録を止めない。スキルのスクリプトは、動かさない。マークは、付けない。
//   - スキルの検査(安全性、品質): 登録した版の中身に、スクリプトを動かす条件と、AI が指摘を出す条件を当てて、結果を、表 sf_check と sf_check_item に入れる。条件が 1 つでも外れたら、不合格で、マークは付かない。
//   どの条件を、どこが見るかは、表 must_check の 1 行(列 place と how)が持つ。1 つの条件は、1 か所だけが見る。
// 読むもの: 置き場。環境変数 QUALITY_CHECK_PART(品質の検査の部品の場所。なければ、このフォルダの物)、GUIDE_GENERATOR、SKILL_OUTPUT_CSS、SKILL_DATA_CHECK_TOOLS、TEST_TOOLS_LIST、LYCHEE_BIN、CURL_BIN
// 書くもの: 置き場の中(skills.db、保存用/、書き出し/、下書き/)
// 終了コード: なし(部品として読み込む)
import { buildCommonFiles } from '../確かめ/lib.mjs';
import { checkDanger, readSkillTree } from './調べる.mjs';
import { refreshDup } from '../確かめ/重複.mjs';
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
import { DIR, skillDir, backSkills, buildSkillFiles, q, resolver, skillHash, nowStamp, writeSkillFile } from '../確かめ/lib.mjs';
import { recordChecks } from './調べる.mjs';
import { writeNeedRuns } from './ない状態で動かす.mjs';
import { exportBundle } from './新の形.mjs';
import { RECORD_TABLES, TEST_PLAN_TABLES } from '../確かめ/保存用.mjs';
import { OUT, Stop, blockers, draft, edit, open, record, stop, writeFacts, writeScans } from './置き場.mjs';

export const DRAFT = '下書き'; const HASH_FILE = '.中身の値'; const PROSE_FILE = '.DB の文.jsonl'; export const VIEWS = ['安全', '要らない文', '見た目'];
// 判定できない(ツールがない、実行できない)ときに投げる。結果は、登録しない
export class Undecided extends Error {}
// 隣のスキルのフォルダが並ぶ所(同じ置き場の中)
const nearOf = (home, db, skill) => path.dirname(path.join(home, OUT, skillDir(db, skill)));
const cant = (why) => { throw new Undecided(why); };
const tmpDir = (name) => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), name));
const tools = () => process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools';
// 品質の検査の部品(16 個の条件を持つ 1 つのモジュール)。動かさずに決まる 6 個は、結果を、規約違反を止めるDB制約の表に書き、同梱のテストを動かした記録が要る 10 個は、品質の検査が使う
async function part() { const f = process.env.QUALITY_CHECK_PART ?? path.join(DIR, '..', '試し', 'テストを動かす.mjs'); if (!f || !fs.existsSync(f)) cant('品質の検査の部品がない'); return import(pathToFileURL(f).href); }
const partArgs = (ctx) => ({ db: ctx.db, skill: ctx.skill, dir: ctx.dir, near: ctx.near, common: buildCommonFiles(ctx.db), cssPath: process.env.SKILL_OUTPUT_CSS ?? path.join(os.homedir(), 'agent-home', 'design-systems', 'skill-output', 'skill-output.css'), tools: tools(), un: resolver(ctx.db, ctx.skill).un });
// ---- 条件ごとの、ツールの動かし方。戻り値は、事実: { hits(見つけた所の全部) }、{ guide(2 回作った中身の値と、今の guide.html の中身の値) }、{ zip(確かめのコマンドの終了コードと、出した文) }、{ tests(テストごとの終了コード) } のどれか。
// 品質の検査の部品が見る条件だけは、{ ok, evidence } を返す(部品が、条件ごとに、合うかどうかを決めている)。動かせないときは、Undecided を投げる ----
// 「対象なし」は、調べる物(スキルごとのツール)が 1 つもないことを見た結果なので、見つけた所 0 件の事実にする
const danger = (name) => ({ db, dir, skill }) => { let j; try { j = checkDanger(dir, db, skill, [name], readSkillTree(dir, db, skill))[name]; } catch (e) { cant(`${name} を動かせない: ${e.message}`); }
  if (j.status && !['済み', '対象なし'].includes(j.status)) cant(`${name} の状態が「${j.status}」で、検査が済んでいない`); return { hits: (j.findings ?? []).map((x) => `${x.file}:${x.line} ${x.message}`) }; };
const RUN = {
  // 安全性の検査
  28: danger('check-secrets'), 30: danger('check-code-risk'), 31: danger('check-dependencies'), 32: danger('check-license'),
  // 品質の検査
  19: ({ dir }) => { const gen = process.env.GUIDE_GENERATOR; if (!gen || !fs.existsSync(gen)) cant('guide.html を作る generate-guide.mjs がない(環境変数 GUIDE_GENERATOR)'); const t = tmpDir('guide-'); try { const make = (n) => { const o = path.join(t, `${n}.html`); const r = spawnSync(process.execPath, [gen, dir, o], { encoding: 'utf8' }); if (r.status !== 0) cant(`generate-guide.mjs が、終了コード ${r.status} で終わった`); return fs.readFileSync(o); };
    const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'); const a = make(1); const b = make(2); const have = path.join(dir, 'guide.html'); return { guide: { first: sha(a), second: sha(b), now: fs.existsSync(have) ? sha(fs.readFileSync(have)) : null } }; } finally { fs.rmSync(t, { recursive: true, force: true }); } },
  26: ({ db, skill }) => { const t = tmpDir('zip-'); db.exec('SAVEPOINT zip'); try { db.prepare("INSERT INTO bundle(name, goal) VALUES('zz-quality-check', ?)").run(`品質の検査 ${skill}`); db.prepare("INSERT INTO bundle_skill(bundle, skill, seq) VALUES('zz-quality-check', ?, 1)").run(skill); exportBundle(db, 'zz-quality-check', t);
    const r = spawnSync(process.execPath, [path.join(t, '共通', '確かめる.mjs')], { encoding: 'utf8' });
    return { zip: { exit_code: r.status ?? 255, message: ((r.status === 0 ? r.stdout : r.stderr) || '').trim().split('\n')[0].slice(0, 300) } }; } finally { db.exec('ROLLBACK TO zip; RELEASE zip'); fs.rmSync(t, { recursive: true, force: true }); } },
};
// スキルの検査の種類(安全性か品質)に置いた条件のうち、スクリプトを動かす条件の検査のプログラムを、動かす。戻り値は、条件ごとの事実 { item, rule, cond, how, ok(見つけた所がないか), evidence(見つけた所) } か { …, undecided(動かせなかった理由) }。
// 合否は、ここでは決めない。事実を表に書いたあとに、DB のビュー(check_item_state、check_calc)が計算する。AI が指摘を出す条件は、DB が、表 ai_read と ai_finding から計算するので、ここでは見ない
export async function runPlace(ctx, place) {
  const M = q(ctx.db, "SELECT id, rule, cond, how, command FROM must_check WHERE place = ? AND how = '動かす' ORDER BY id", place); const out = new Map();
  for (const m of M.filter((x) => RUN[x.id])) { try { out.set(m.id, RUN[m.id](ctx)); } catch (e) { if (!(e instanceof Undecided)) throw e; out.set(m.id, { undecided: e.message }); } }
  const rest = M.filter((x) => !RUN[x.id]);
  if (rest.length) { // 品質の検査の部品が持つ条件。同梱のテストを、1 回だけ動かす
    try { const mod = await part(); const T = await mod.trace(ctx.dir, tools(), ctx.near, buildCommonFiles(ctx.db));
      // 事実: 同梱のテストごとの、終了コードと、飛ばしたテストがあったか
      out.set(50, { trace: (await import('./調べる.mjs')).allTraceFacts(ctx.db, ctx.skill, T, ctx.dir, tools()), tests: T.tests.map((t) => { const f = T.failed.find((x) => x.test === t); return { test: t, exit_code: f?.code ?? 0, skipped: f && f.code === 0 ? 1 : 0, note: f ? String(f.out).trim().split('\n').pop().slice(0, 300) : null }; }) });
      const got = new Map((await mod.checkAll({ ...partArgs(ctx), traced: T })).map((r) => [r.item, r]));
      for (const m of rest.filter((x) => x.id !== 50)) out.set(m.id, got.has(m.id) ? { ok: Boolean(got.get(m.id).ok), evidence: String(got.get(m.id).evidence ?? '') } : { undecided: '品質の検査の部品が、この条件の結果を返さなかった' }); }
    catch (e) { for (const m of rest) if (!out.has(m.id)) out.set(m.id, { undecided: `品質の検査の部品が、判定できなかった: ${e.message}` }); } }
  return M.map((m) => ({ item: m.id, rule: m.rule, cond: m.cond, how: m.how, ...out.get(m.id) }));
}
// 規約違反を止めるDB制約の、ツールが見る 10 個の条件の結果を、表 scan_run と scan_hit から読む
function scanResults(db, skill, hash) {
  let kept; const bad = { filter: (f) => (kept ??= q(db, 'SELECT item, hit FROM sf_fact_bad WHERE skill = ? AND content_hash = ?', skill, hash)).filter(f) }; // 当たりは、1 回だけ聞く(条件ごとに聞くと、同じ計算を 10 回行う)
  const facts = db.prepare("SELECT 1 FROM scan_run r JOIN skill_side x ON x.skill = r.skill AND x.side = '新' WHERE r.skill = ? AND r.content_hash = ? AND r.tool = '事実の収集'").get(skill, hash)
    ? q(db, "SELECT m.id, m.rule, m.cond, m.how FROM must_check m WHERE m.id IN (3, 4, 10, 18, 24, 25, 43, 44, 47, 48, 70) ORDER BY m.id").map((m) => { const hits = bad.filter((h) => h.item === m.id).map((h) => h.hit);
      return { item: m.id, rule: m.rule, cond: m.cond, how: m.how, ok: !hits.length, evidence: hits.length ? `${hits.length} 件: ${hits.slice(0, 3).map((h) => h.slice(0, 60)).join(' / ')}` : '見つかった所が 0 件' }; }) : [];
  const tooled = q(db, "SELECT m.id, m.rule, m.cond, m.how, t.name FROM must_check m JOIN scan_tool t ON t.item = m.id WHERE m.place = '規約違反を止めるDB制約' ORDER BY m.id").map((m) => {
    const base = { item: m.id, rule: m.rule, cond: m.cond, how: m.how }; if (!db.prepare('SELECT 1 FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = ?').get(skill, hash, m.name)) return { ...base, undecided: 'このツールで、この中身を調べた結果がない' };
    const hits = q(db, 'SELECT hit FROM scan_hit WHERE skill = ? AND content_hash = ? AND tool = ?', skill, hash, m.name).map((h) => h.hit); return { ...base, ok: !hits.length, evidence: hits.length ? `${hits.length} 件: ${hits.slice(0, 3).map((h) => h.slice(0, 60)).join(' / ')}` : '見つかった所が 0 件' }; });
  return [...tooled.filter((t) => !facts.some((f) => f.item === t.item)), ...facts].sort((a, b) => a.item - b.item);
}
// 外のページの URL を、lychee で開いて確かめる(lychee が決められなかった URL は、curl の HEAD と GET で開き直す)。戻り値は、{ url, code } の一覧。lychee がないときは、Undecided を投げる
// 同じホストは、間を空けて開く。404 と 410 は、時間を空けてもう 1 回開き、2 回とも同じときだけ、その番号を返す(短い時間の続けての開きで、404 を返すホストがある)
const sleep = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
export function checkLinks(urls) {
  if (!urls.length) return []; const bin = process.env.LYCHEE_BIN ?? 'lychee'; const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' }); if (probe.error || probe.status !== 0) cant('リンクを確かめるコマンド(lychee)がない');
  const wait = Number(process.env.LINK_WAIT_MS ?? 3000); const retry = Number(process.env.LINK_RETRY_MS ?? 30000); const last = new Map();
  const open = (url) => { const host = /^https?:\/\/([^/:]+)/.exec(url)?.[1] ?? url; sleep((last.get(host) ?? -Infinity) + wait - Date.now()); const r = spawnSync(bin, ['--no-progress', '--max-retries', '0', '--timeout', '10', '--format', 'json', url], { encoding: 'utf8', timeout: 30000 }); let code = null;
    try { const j = JSON.parse(r.stdout); if (j.successful === 1) code = 200; else { const e = Object.values(j.error_map ?? j.fail_map ?? {}).flat()[0]; const c = e?.status?.code; if (c === 404 || c === 410) code = c; } } catch { /* 読めない出力は、確かめられなかった、にする */ }
    // lychee が決められなかった URL(証明書を確かめられない場所など)は、curl で開き直す。HEAD で開き、開けなかったときだけ GET で開く。ほかのメソッドは使わない
    if (code == null) code = curlCode(url); last.set(host, Date.now()); return code; };
  return urls.map((url) => { let code = open(url); if (code === 404 || code === 410) { sleep(retry); code = open(url); } return { url, code }; });
}
function curlCode(url) {
  const bin = process.env.CURL_BIN ?? 'curl'; const go = (more) => { const r = spawnSync(bin, ['-sL', '-o', '/dev/null', '-m', '20', '-w', '%{http_code}', ...more, '--', url], { encoding: 'utf8', timeout: 30000 }); const c = Number((r.stdout ?? '').trim()); return r.error || !Number.isInteger(c) || c < 100 ? null : c; };
  const head = go(['-I']); if (head >= 200 && head <= 399) return head; return go([]) ?? head;
}
// ---- 下書き(登録はしない)。登録する流れ(register)は使わない。登録データの JSON ファイル(新しいskillファクトリー/試し/登録データ.mjs)が、途中の回の登録データを調べるときに使う。直しを当てた中身を書き出し、ツールを動かして、結果を表に書き、版の行を追加してみる。終わったら、全部を取り消す(DB は、変えない) ----
// 戻り値は、新のスキルごとの { skill, hash, dir, results(ツールが見る 10 個の条件), fails(版の登録を止める理由の全部。表から読む), blocked(トリガーが出した文。止まらなければ null), scans(非同期のツールの結果) }
// opt.asNew は、新として調べるスキルの名前。切り替えの条件を見ずに、下書きの中だけで新にして、新のスキルに当たる決まりの全部を調べる(DB には、切り替えを残さない)。
// opt.kinds が真のときは、下書きの中身に、安全性と品質の検査の条件も当てて、結果を返す(登録は、しない。検査は、版を登録したあとに、その版に行う)
export async function check(home, ops, opt = {}) {
  return draft(home, ops, async (db) => {
    const out = []; const asNew = opt.asNew ?? []; const before = new Map();
    for (const sk of asNew) { // 切り替えの条件(章 21-4)のうち、今、成り立っていないもの
      const w = []; const known = q(db, 'SELECT k.rule, k.target FROM violation_known k WHERE k.skill = ? AND NOT EXISTS (SELECT 1 FROM violation_fix f WHERE f.rule = k.rule AND f.skill = k.skill AND f.target = k.target)', sk); if (known.length) w.push(`まだ | 切り替えの条件 | 前からある違反 ${known.length} 件に、直した所の記録がない`);
      if (!db.prepare('SELECT 1 FROM behavior_case WHERE skill = ?').get(sk)) w.push('まだ | 切り替えの条件 | 旧と新を比べるケースの登録がない'); if (!db.prepare('SELECT 1 FROM legacy_skill WHERE skill = ?').get(sk)) w.push('まだ | 切り替えの条件 | 旧の保存がない'); before.set(sk, w); }
    if (asNew.length) { db.exec('INSERT INTO legacy_load(id) VALUES(1)'); for (const sk of asNew) db.prepare("INSERT INTO skill_switch(skill, seq, side, switched_at, reason) SELECT ?1, coalesce(max(seq), 0) + 1, '新', ?2, '新として調べる(下書きの中だけ)' FROM skill_switch WHERE skill = ?1").run(sk, nowStamp()); db.exec('DELETE FROM legacy_load'); }
    for (const s of q(db, "SELECT x.skill FROM skill_side x WHERE x.side = '新' ORDER BY x.skill")) {
      const files = new Map(buildSkillFiles(db, s.skill)); const hash = skillHash(db, s.skill, files); const cur = db.prepare('SELECT version v, content_hash h FROM skill_current WHERE skill = ?').get(s.skill); if (hash === cur?.h && !asNew.includes(s.skill)) continue;
      const dir = path.join(home, DRAFT, skillDir(db, s.skill)); fs.rmSync(dir, { recursive: true, force: true }); for (const [p, body] of files) if (p !== 'guide.html') writeSkillFile(path.join(dir, p), p, body); // guide.html は、前の版の中身から作った物なので、下書きには書かない
      fs.writeFileSync(path.join(dir, PROSE_FILE), q(db, 'SELECT text FROM prose WHERE skill = ? AND text IS NOT NULL', s.skill).map((r) => JSON.stringify(r.text)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, HASH_FILE), `${hash}\n`);
      const ctx = { db, skill: s.skill, dir, hash, near: nearOf(home, db, s.skill) };
      // ツールを動かして、結果を表に書く。外のページの URL は、開いて、結果を、表 url_check に書く
      writeScans(db, [{ skill: s.skill, hash }]); refreshDup(db); writeNeedRuns(db, [{ skill: s.skill, hash }]);
      let links = []; let linkWhy = null; try { links = checkLinks(q(db, 'SELECT DISTINCT url FROM url_bad WHERE skill = ?', s.skill).map((r) => r.url)); recordChecks(db, links, new Date().toISOString().slice(0, 10)); } catch (e) { if (!(e instanceof Undecided)) throw e; linkWhy = e.message; }
      // 版の行を、追加してみる。止めるのは、DB のトリガー
      let blocked = null; if (hash !== cur?.h) { db.exec('SAVEPOINT try_version'); try { db.prepare('INSERT INTO skill_version(skill, version, content_hash, made_at, reason) VALUES(?,?,?,?,?)').run(s.skill, (cur?.v ?? 0) + 1, hash, nowStamp(), '下書き'); } catch (e) { blocked = e.message; } db.exec('ROLLBACK TO try_version; RELEASE try_version'); }
      const fails = [...(before.get(s.skill) ?? []), ...blockers(db, s.skill, hash)]; if (linkWhy) fails.push(`判定できない | リンク | ${linkWhy}`);
      const kinds = opt.kinds ? { 安全性: await runPlace(ctx, '安全性'), 品質: await runPlace(ctx, '品質') } : null;
      out.push({ skill: s.skill, hash, dir, results: scanResults(db, s.skill, hash), links, fails, blocked, kinds });
    }
    return out;
  });
}
// ---- 登録する。直しを当てて、中身が変わったスキルの下書きを書き、ツールを 1 回だけ動かして、同じ結果で、版の行を追加する。登録を止めるのは、DB のトリガー(規約違反を止めるDB制約)だけである。コマンドは、止めるかどうかを決めない ----
// 止まったときは、DB も書き出しも直す前のままで、下書き/ だけが残る。リンクを開いた結果(表 url_check)も、直しと同じトランザクションで書くので、残らない(要件 A3)
// 戻り値の reports は、中身の値が変わった、新のスキルごとの { skill, hash, dir(下書き), results(ツールが見る条件の結果), links }
export async function register(home, ops) {
  const reports = []; const today = new Date().toISOString().slice(0, 10);
  // 書き込む前に、中身が変わるスキルの全部(新と旧)を見せる。中身が変わると、3 つの検査をやり直す
  const tell = (all) => console.log(`書き込む前の知らせ: この直しで中身が変わるスキルは ${all.length} 本${all.length ? `(${all.join('、')})。検査をやり直すスキルは ${all.length} 本` : ''}。`);
  const look = (db, list) => {
    for (const { skill, hash } of list) {
      const dir = path.join(home, DRAFT, skillDir(db, skill)); fs.rmSync(dir, { recursive: true, force: true }); for (const [p, body] of buildSkillFiles(db, skill)) if (p !== 'guide.html') writeSkillFile(path.join(dir, p), p, body); // guide.html は、前の版の中身から作った物なので、下書きには書かない
      fs.writeFileSync(path.join(dir, PROSE_FILE), q(db, 'SELECT text FROM prose WHERE skill = ? AND text IS NOT NULL', skill).map((r) => JSON.stringify(r.text)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, HASH_FILE), `${hash}\n`);
      // 外のページの URL は、開いて、結果を、表 url_check に書く。開くコマンドがないときは、書かない(トリガーが、確かめの足りない URL を見る)
      let got = []; const urls = q(db, 'SELECT DISTINCT url FROM url_bad WHERE skill = ?', skill).map((r) => r.url); try { got = checkLinks(urls); recordChecks(db, got, today); } catch (e) { if (!(e instanceof Undecided)) throw e; }
      reports.push({ skill, hash, dir, results: scanResults(db, skill, hash), links: got });
    }
  };
  try { return { ok: true, reports, log: edit(home, ops, { look, tell }) }; }
  catch (e) { if (!e.blockers) throw e; return { ok: false, reports, stopped: e.message, blockers: e.blockers }; }
}
// ---- DB を作り直したあとに、新のスキルの今の版の中身を、非同期のツール(品質の検査の部品の、動かさずに決まる条件)でも調べ直して、結果を表に書く(ツールの結果は、保存用のテキストに書かないため) ----
export async function rescan(home) {
  const db = open(home); let list; try { list = q(db, "SELECT c.skill, c.content_hash hash FROM skill_current c JOIN skill_side x ON x.skill = c.skill AND x.side = '新' JOIN skill k ON k.name = c.skill AND k.status = '現役'"); } finally { db.close(); } if (!list.length) return 0;
  record(home, (db2) => writeScans(db2, list)); return list.length;
}
// ---- 公開の前の、動かし直し。DB の行は、ツールが書いた行と、手で書いた行を、見分けられない。そこで、公開の前に、今の版の中身で、ツールと検査を動かし直して、DB の記録と比べる。DB は、変えない ----
// 比べるのは、事実の行: ツールと検査のプログラムの結果(表 scan_run、scan_hit)。合否は、比べない(DB が、事実から計算する)。戻り値は、違う所の一覧
export async function recheck(home) {
  return draft(home, [], async (db) => {
    const diffs = []; const key = (rows) => rows.map((r) => Object.values(r).join(' | ')).sort();
    const cmp = (label, was, now) => { const a = new Set(was); const b = new Set(now); const gone = was.filter((x) => !b.has(x)); const added = now.filter((x) => !a.has(x)); if (gone.length || added.length) diffs.push(`${label}: 記録にだけある ${gone.length} 件、動かし直した結果にだけある ${added.length} 件(${[...gone, ...added].slice(0, 2).map((x) => x.replace(/\t/g, ' / ').slice(0, 80)).join(' ／ ')})`); };
    const back = new Set(backSkills(db)); // 旧へ戻したスキルの書き出しは、版の中身でないので、動かし直さない
    for (const s of q(db, "SELECT c.skill, c.content_hash h, x.side FROM skill_current c JOIN skill k ON k.name = c.skill AND k.status = '現役' JOIN skill_side x ON x.skill = c.skill ORDER BY c.skill").filter((x) => !back.has(x.skill))) {
      const ctx = { db, skill: s.skill, dir: path.join(home, OUT, skillDir(db, s.skill)), hash: s.h, near: nearOf(home, db, s.skill) }; const hits = () => key(q(db, 'SELECT r.tool, coalesce(h.hit, \'(見つけた所なし)\') FROM scan_run r LEFT JOIN scan_hit h ON h.skill = r.skill AND h.content_hash = r.content_hash AND h.tool = r.tool WHERE r.skill = ? AND r.content_hash = ?', s.skill, s.h));
      { // 必要な物がない状態で動かした記録も、動かし直して比べる(手で書いた記録を見つける)
        const runs = () => key(q(db, 'SELECT item, step_key, exit_code, output FROM need_run WHERE skill = ? AND content_hash = ?', s.skill, s.h)); const had = runs(); if (had.length) { writeNeedRuns(db, [{ skill: s.skill, hash: s.h }]); cmp(`${s.skill} の、必要な物がない状態で動かした記録`, had, runs()); } }
      const was = hits(); writeScans(db, [{ skill: s.skill, hash: s.h }]);
      // 検査の事実がある種類は、検査のプログラムを動かし直して、事実を書き直す。比べるのは、合否でなく、事実の行(動かしたツールと、見つけた所)
      for (const k of q(db, "SELECT DISTINCT m.place FROM scan_run r JOIN scan_tool t ON t.name = r.tool AND t.side = '検査' JOIN must_check m ON m.id = t.item WHERE r.skill = ? AND r.content_hash = ?", s.skill, s.h)) { const now = await runPlace(ctx, k.place); const und = now.filter((x) => x.undecided); if (und.length) diffs.push(`${s.skill} の${k.place}の検査: 動かし直しで、動かせないツールが ${und.length} 個ある(${und[0].undecided.slice(0, 80)})`); for (const x of und) db.prepare('DELETE FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = ?').run(s.skill, s.h, `条件 ${x.item}`); writeFacts(db, s.skill, s.h, now); }
      cmp(`${s.skill} の、ツールと検査の事実`, was, hits());
      if (s.side !== '新') continue;
      // 検査の事実がある種類は、検査のプログラムを動かし直して、事実を書き直す(下の比べが、記録と比べる)
    }
    return diffs;
  });
}
// ---- スキルの検査(安全性、品質)を、今の版の中身に行う。検査のプログラムを動かして、事実(動かしたことと、見つけた所)だけを登録する。合否と、条件ごとの結果は、DB が計算する ----
// 戻り値の result は、DB が計算した結果(合格、不合格、判定できない)。「判定できない」のときは、事実だけが登録され、検査の結果の行は、登録されない
export async function runKind(home, skill, kind, ranAt = null) {
  if (!['安全性', '品質'].includes(kind)) stop(`動かせる検査は、安全性と品質(動作確認は、実際にスキルを使った結果を、「検査を登録する」で登録する)。渡された種類: ${kind}`);
  let db = open(home); let facts; try { if (backSkills(db).includes(skill)) stop(`${skill} は、旧へ戻してあるので、検査を動かせない(検査は、新の中身の版に行う)`); const cur = db.prepare('SELECT content_hash h FROM skill_current WHERE skill = ?').get(skill) ?? stop(`${skill} に、版の行がない`); db.exec('BEGIN');
    try { facts = await runPlace({ db, skill, dir: path.join(home, OUT, skillDir(db, skill)), hash: cur.h, near: nearOf(home, db, skill) }, kind); } finally { db.exec('ROLLBACK'); } } finally { db.close(); }
  const log = edit(home, [{ op: '検査の事実を登録する', skill, kind, ...(ranAt ? { ran_at: ranAt } : {}), facts: facts.map((r) => ({ item: r.item, ok: r.ok, evidence: r.evidence, undecided: r.undecided, hits: r.hits, tests: r.tests, trace: r.trace, guide: r.guide, zip: r.zip })) }]);
  db = open(home); try { const why = new Map(facts.filter((r) => r.undecided).map((r) => [r.item, r.undecided])); const calc = db.prepare('SELECT result FROM check_calc WHERE skill = ? AND kind = ?').get(skill, kind).result;
    const results = q(db, 'SELECT s.item, m.rule, m.cond, m.how, s.state, s.evidence FROM check_item_state s JOIN must_check m ON m.id = s.item WHERE s.skill = ? AND s.kind = ? ORDER BY s.item', skill, kind).map((r) => ({ item: r.item, rule: r.rule, cond: r.cond, how: r.how, state: r.state, ok: r.state === '合う', evidence: r.state === '判定できない' && why.has(r.item) ? why.get(r.item) : r.evidence }));
    return { ok: calc === '合格', result: calc, results, log }; } finally { db.close(); }
}
// ---- AI の、読んだ記録と指摘を受け取る口。合否は、受け取らない ----
// 検証の記録と、スキルを作る流れの記録の行を書く。rows の 1 件は { 表, 値 } が行の追加、{ 表, 値, 条件 } が行の直し。
// 書ける表は、記録の表(RECORD_TABLES)だけ。計画の直しの記録(vr_plan_change)は、直しのトリガーが書くので、受け取らない。止めるのは、表の CHECK とトリガー
export function writeRows(db, rows, collected = false) {
  if (!Array.isArray(rows)) stop('書く行がない');
  for (const r of rows) {
    if (!RECORD_TABLES.includes(r.表) || r.表 === 'vr_plan_change' || (!collected && /^(vr|mf)_fact_/.test(r.表))) stop(`記録を書けない表: ${r.表}`);
    const cols = db.prepare(`SELECT name FROM pragma_table_xinfo('${r.表}') WHERE hidden = 0`).all().map((c) => c.name);
    const pick = (o) => { const k = Object.keys(o ?? {}); if (!k.length) stop(`${r.表}: 値か条件が空`); for (const x of k) if (!cols.includes(x)) stop(`${r.表} に、列 ${x} はない`); return k; };
    const set = pick(r.値);
    if (r.条件 === undefined) db.prepare(`INSERT INTO ${r.表}(${set.map((x) => `"${x}"`).join(', ')}) VALUES(${set.map(() => '?').join(', ')})${collected ? ' ON CONFLICT DO NOTHING' : ''}`).run(...set.map((x) => r.値[x]));
    else { const by = pick(r.条件); const done = db.prepare(`UPDATE ${r.表} SET ${set.map((x) => `"${x}" = ?`).join(', ')} WHERE ${by.map((x) => `"${x}" = ?`).join(' AND ')}`).run(...set.map((x) => r.値[x]), ...by.map((x) => r.条件[x])); if (!done.changes) stop(`${r.表}: 直す行がない`); }
  }
  return rows.length;
}
export const writeRecords = (home, rows) => record(home, (db) => writeRows(db, rows));
// 会話の記録とファイルから集めた事実(表 vr_fact_*、mf_fact_*)は、op からだけ書く。集め直すと、同じ検証か作業の前の事実を消して入れ直す
const replaceFacts = (db, prefix, key, id, rows) => { for (const t of RECORD_TABLES.filter((x) => x.startsWith(prefix))) db.prepare(`DELETE FROM ${t} WHERE ${key} = ?`).run(id); return writeRows(db, rows, true); };
export const writeVerifyFacts = (home, sets) => record(home, (db) => sets.reduce((n, { vr, rows }) => n + replaceFacts(db, 'vr_fact_', 'vr', vr, rows), 0));
export const writeFlowFacts = (home, sets) => record(home, (db) => sets.reduce((n, { work, rows }) => n + replaceFacts(db, 'mf_fact_', 'work', work, rows), 0));
// テスト計画書と、テストの判定を書く。スキルの中身は変えないので、版は増えない。止めるのは、テスト計画書.sql の制約とトリガー
const cols = (db, t, o) => { const have = db.prepare(`SELECT name FROM pragma_table_xinfo('${t}') WHERE hidden = 0`).all().map((c) => c.name); const k = Object.keys(o ?? {}); if (!k.length) stop(`${t}: 値か条件が空`); for (const x of k) if (!have.includes(x)) stop(`${t} に、列 ${x} はない`); return k; };
const add = (db, t, o) => { const k = cols(db, t, o); db.prepare(`INSERT INTO ${t}(${k.map((x) => `"${x}"`).join(', ')}) VALUES(${k.map(() => '?').join(', ')})`).run(...k.map((x) => o[x])); };
const PLAN_ROWS = TEST_PLAN_TABLES.filter((t) => !['test_plan', 'test_run', 'test_verdict'].includes(t));
// { skill, 計画(表 test_plan の列), 行: [{ 表, 値 } が追加、{ 表, 値, 条件 } が直し、{ 表, 条件 } が削除], 確定: 'ケース確定' か 'シナリオ確定'(なければ下書き) }。もうある計画書は、下書きに戻してから直す
export const writeTestPlans = (home, ops) => record(home, (db) => ops.reduce((n, o) => {
  if (!o.skill || !Array.isArray(o.行 ?? [])) stop('skill と、行の一覧が要る'); if (![undefined, 'ケース確定', 'シナリオ確定'].includes(o.確定)) stop(`確定は「ケース確定」か「シナリオ確定」: ${o.確定}`);
  const { first_case_no: first, ...plan } = o.計画 ?? {}; for (const k of ['skill', 'status']) if (k in plan) stop(`計画に ${k} は書けない`);
  const set = (v) => { const k = cols(db, 'test_plan', v); db.prepare(`UPDATE test_plan SET ${k.map((x) => `"${x}" = ?`).join(', ')} WHERE skill = ?`).run(...k.map((x) => v[x]), o.skill); };
  if (db.prepare('SELECT 1 FROM test_plan WHERE skill = ?').get(o.skill)) { set({ status: '下書き' }); if (Object.keys(plan).length) set(plan); } else add(db, 'test_plan', { ...plan, skill: o.skill });
  for (const r of o.行 ?? []) { if (!PLAN_ROWS.includes(r.表)) stop(`テスト計画書の行を書けない表: ${r.表}`); if ([r.値, r.条件].some((x) => x && 'skill' in x)) stop(`${r.表}: skill は、行に書かない(op の skill を使う)`);
    if (r.条件 === undefined) { add(db, r.表, { ...r.値, skill: o.skill }); continue; }
    const by = cols(db, r.表, r.条件); const where = `WHERE skill = ?${by.map((x) => ` AND "${x}" = ?`).join('')}`; const at = [o.skill, ...by.map((x) => r.条件[x])]; const k = r.値 === undefined ? [] : cols(db, r.表, r.値);
    const done = k.length ? db.prepare(`UPDATE ${r.表} SET ${k.map((x) => `"${x}" = ?`).join(', ')} ${where}`).run(...k.map((x) => r.値[x]), ...at) : db.prepare(`DELETE FROM ${r.表} ${where}`).run(...at); if (!done.changes) stop(`${r.表}: 直すか消す行がない`); }
  if (first !== undefined) set({ first_case_no: first }); // 最初に流すケースは、ケースの行のあとに書く(外部キー)
  if (o.確定) set({ status: 'ケース確定' }); if (o.確定 === 'シナリオ確定') set({ status: 'シナリオ確定' });
  return n + (o.行 ?? []).length + 1; }, 0));
// { skill, ran_at, 全部(false は、一部だけの流し直し), 判定: [{ case_no, judge_id, verdict }] }。1 回分を、判定を入れて、閉じるところまで行う。閉じられない回は、1 行も入れない
export const writeTestRuns = (home, ops) => record(home, (db) => ops.reduce((n, o) => {
  if (!o.skill || !o.ran_at || !Array.isArray(o.判定)) stop('skill、ran_at、判定の一覧が要る'); add(db, 'test_run', { skill: o.skill, ran_at: o.ran_at, whole_scope: o.全部 === false ? 0 : 1 });
  for (const v of o.判定) add(db, 'test_verdict', { ...v, skill: o.skill, ran_at: o.ran_at }); db.prepare('UPDATE test_run SET closed = 1 WHERE skill = ? AND ran_at = ?').run(o.skill, o.ran_at); return n + o.判定.length + 1; }, 0));
export function receive(home, rec) {
  for (const k of ['skill', 'content_hash', 'reader', '見た番号', '指摘']) if (rec[k] == null) stop(`記録に、${k} がない`); if (Object.keys(rec).some((k) => /合否|合格|判定|ok|pass/i.test(k))) stop('AI の記録は、合否を持てない。持てるのは、見た条件の番号と、番号付きの指摘だけである');
  if (!Array.isArray(rec.見た番号) || !rec.見た番号.length) stop('見た番号の一覧がない'); if (!Array.isArray(rec.指摘)) stop('指摘の一覧がない(指摘がないときは、空の一覧を書く)');
  return record(home, (db) => { // 今の版の中身を読んだ記録だけを、受け取る。止めるのは、表 ai_read のトリガー。番号は、AI が返した番号だけを書く(DB から補わない)
    const view = (item) => db.prepare("SELECT view_name v FROM must_check WHERE id = ? AND how = 'AI の指摘'").get(item)?.v ?? stop(`AI が見る条件でない番号: ${item}`);
    for (const item of new Set(rec.見た番号)) { const v = view(item);
      db.prepare('INSERT INTO ai_read(skill, content_hash, view_name, reader, read_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM ai_read x WHERE x.skill = ?1 AND x.content_hash = ?2 AND x.view_name = ?3)').run(rec.skill, rec.content_hash, v, rec.reader, nowStamp());
      db.prepare('INSERT INTO ai_read_item(skill, content_hash, view_name, item) VALUES(?,?,?,?) ON CONFLICT DO NOTHING').run(rec.skill, rec.content_hash, v, item);
      for (const p of rec.読んだファイル ?? []) db.prepare('INSERT INTO sf_ai_read_file(skill, content_hash, view_name, path) VALUES(?,?,?,?) ON CONFLICT DO NOTHING').run(rec.skill, rec.content_hash, v, p); // AI が読んだファイル。全部のファイルの行がない観点の条件は、判定できないになる
    }
    const texts = q(db, 'SELECT text FROM sf_ai_text WHERE skill = ? AND text IS NOT NULL', rec.skill).map((r) => String(r.text)); let n = 0;
    for (const f of rec.指摘) { if (typeof f.quote !== 'string' || typeof f.note !== 'string') stop(`番号 ${f.item} の指摘に、quote か note がない`); if (!rec.見た番号.includes(f.item)) stop(`指摘の番号が、見た番号の一覧にない: ${f.item}`); if (!texts.some((t) => t.includes(f.quote))) stop(`番号 ${f.item} の指摘の引用が、DB の文にも、ファイルにもない: ${f.quote.slice(0, 40)}`);
      db.prepare('INSERT INTO ai_finding(skill, view_name, item, quote, note, found_hash) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM ai_finding x WHERE x.skill = ?1 AND x.view_name = ?2 AND x.item = ?3 AND x.quote = ?4)').run(rec.skill, view(f.item), f.item, f.quote, f.note, rec.content_hash); n++; }
    return n; });
}
export { Stop };
