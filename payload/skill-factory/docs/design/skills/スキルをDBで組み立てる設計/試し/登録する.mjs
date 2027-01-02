#!/usr/bin/env node
// 目的: スキルを作る AI が動かす、ただ 1 つの入口。置き場(DB、保存用のテキスト、書き出し)に対する動作の全部を、このコマンドが受ける。動かすのは AI で、ユーザーは動かさない。
//   - 直しの JSON を渡す: 直しを当てて、版を登録する。ツールが、直した中身を調べて、結果を DB の表に書く。版の登録を止めるのは、DB の制約とトリガー(規約違反を止めるDB制約)だけである。止まったときは、止めた理由の全部を、表から読んで、一度に出す。
//     どの op の行も、欄 置き場 を書くと、その置き場にある、欄 skill の名前のスキルを指す(同じ名前のスキルを、別の置き場にも持てる)。書かない行は、いつもの置き場のスキルを指す。「旧のスキルを取り込む」では、欄 置き場 に { "<dirs のフォルダ>": "<置き場>" } を書く。「スキルの名前を変える」の欄 to は、置き場を付けない名前
//     op が「検証と流れの記録を書く」の行(行 に { 表, 値 } か { 表, 値, 条件 })は、検証の記録と、スキルを作る流れの記録を書く。中身の直しとは、1 回に混ぜない
//     op が「検証の事実を集める」の行({ vr, project, folder, skill: { 名前: 元の skill のフォルダ }, 会話の記録: [パス…] })と、「作る流れの事実を集める」の行({ work, 会話の記録: [パス…], 作業のフォルダ, factory })は、事実の表(vr_fact_*、mf_fact_*)を書く。この 2 つの表は、この op からだけ書ける。ほかの op と混ぜない
//     op が「テスト計画書を登録する」の行({ skill, 計画, 行: [{ 表, 値, 条件 }], 確定 })は、テスト計画書の表を書き、「テストの判定を登録する」の行({ skill, ran_at, 全部, 判定: [{ case_no, judge_id, verdict }] })は、計画書のケースごとの判定を書いて、回を閉じる。版は増えない。ほかの op と混ぜない
//     op が「手順と違う動きを集める」の行({ vr, round, 会話の記録, skillのフォルダ })は、会話の記録から事実を集めて、表 vr_deviation に書く
//     直しの JSON の行のうち、op が「旧のスキルを取り込む」の行(dirs にスキルのフォルダ)は、置き場を新しく作る。欄 直す前(直す前のスキルのフォルダが並ぶ所。隣に 共通/)を書くと、そこにもある禁止語は断らず、増えた分だけを断る。op が「1 本を入れ替える」の行(dir にスキルのフォルダ)は、前に取り込んだスキルのうち、その 1 本だけを新しいフォルダの中身にして、全部を入れ直したときと同じ DB を作る。op が「AI の記録を受け取る」の行(記録 に、3 つの観点の、読んだ記録と指摘)は、先に受け取る。op が「検査を動かす」の行(skill と、kind に 安全性 か 品質)は、スキルの検査のプログラムを、今の版の中身で動かして、事実(動かしたことと、見つけた所)を登録する。合否は、DB が、事実から計算する。
//     op が「文を直す」と「型で文を直す」の行には、欄 before(直す前の文)が要る。ないときと、今の文と違うときは、今の文を出して止まる
//     op が「sql」の、行を書き換えるか消す文(UPDATE、DELETE、ON CONFLICT DO UPDATE)にも、欄 before(その行の今の中身。{"表", "値"} の配列。なければ [])が要る。「物の形のファイルを決める」の欄 before は、今の形のファイルのパス(決めていなければ null)
//     op が「新へ切り替える」「旧へ戻す」の行(skill、reason)は、書き出しの中身を、DB の行から作るか、旧として保存した中身にするかを、1 回で替える。「旧のスキルをフォルダに合わせる」の行(skill、dir、before(今の中身の値)、reason)は、旧へ戻している間の直しに使う
//   - 直しの JSON を渡さない: 書き出しと保存用のテキストが、DB から作った中身と同じかを確かめる。--公開の前 を付けると、公開を止める決まりも確かめ、ツールと検査を、今の版の中身で動かし直して、DB の記録と比べる。
//   - --作り直す を付けるか、DB(skills.db)がなく、保存用のテキストがあるときは、先に、保存用のテキストから DB を作り直す(git の取り込みのあとと、別の PC で始めるとき)。
// 引数: "<置き場>" ["<直しの JSON のファイル>"] [--公開の前] [--作り直す] [--リンクを開く]
//   --リンクを開く は、「旧のスキルを取り込む」のときに、外のページの URL を lychee で開いて(lychee が決められなかった URL は、curl の HEAD か GET で開き直す)、結果を登録する。付けないときは、外へつながない
// 読むもの: <置き場>、直しの JSON。環境変数 CHECK_HISTORY、GUIDE_GENERATOR、SKILL_DATA_CHECK_TOOLS、SKILL_OUTPUT_CSS、TEXTLINT_BIN、TEXTLINT_CONFIG、LYCHEE_BIN、CURL_BIN、QUALITY_CHECK_PART、TEST_TOOLS_LIST、BREAK_SAMPLES_DIR(見本のフォルダ。省くと 確かめ/壊す見本)、BREAK_JOBS、BREAK_EACH_PROCESS
// 書くもの: 「旧のスキルを取り込む」のときは、<置き場>/断られない欄.tsv(壊したデータの記録がない欄)と、<置き場>/元との違い.tsv(元のファイルと、書き出しの違い。違いがあっても、止めない)。<置き場>/skills.db、<置き場>/保存用/、<置き場>/書き出し/、<置き場>/下書き/、<置き場>/旧/、<置き場>/作り直す前のファイル/(--作り直す で消えるファイルの写し)(止まったときは、検査の結果のほかは、直す前のまま)
// 終了コード: 0 は、登録したか、確かめて同じだった。1 は、外れがある、止まった、違うファイルがある、公開できない、のどれか。2 は引数の誤り。3 は、要るツールがない(「足りないツール: <名前>」と、入れてよいかを聞く質問と、答えごとの続け方を出す。DB も書き出しも、直す前のまま)
// typescript を要る作業: 「旧のスキルを取り込む」「1 本を入れ替える」と、スクリプトのファイルを入れるか直す作業(まだ読んでいない中身のスクリプトがあるとき)
// typescript を要らない作業: 文と行を直す、新へ切り替える、旧へ戻す、確かめる、作り直す(スクリプトを読んだ結果を、DB の表 script_read と保存用のテキストから使う)。node だけで動く。kuromojin がないときは、似た文の組(一覧に出すだけ)を計算せずに、そのことを出して続ける。「旧のスキルを取り込む」と、op「新しい定型文」と、違う理由の行(dup_reason、sentence_op_reason)を足す sql は、kuromojin も要る(似た組を見てから決めるため)
import { openForms } from '../確かめ/文の形.mjs';
import fs from 'node:fs'; import path from 'node:path';
import { isNew, usePlace, check, checkList, dbPath, gateTools, beforeStamp, rebuild, recordSharedTests, releaseCheck, start, SAVED, OUT, listUnchecked } from './置き場.mjs';
import { checkLinks, receive, recheck, register, rescan, runKind, writeFlowFacts, writeRecords, writeVerifyFacts, writeTestPlans, writeTestRuns } from './登録.mjs';
import { collectFlow } from './集める-作る流れ.mjs';
import { collectVerify } from './集める-検証.mjs';
import { collectRun, recordChecks } from './調べる.mjs';
import { hooks, loadHooks } from './拡張.mjs';
import { MissingTool, PLACE_DIR, needTools, placedKey } from '../確かめ/lib.mjs'; import { diffTable, sourceDiffs } from './元と比べる.mjs';
import { keep } from '../確かめ/控え.mjs'; import { KEEP, prepareOne, rememberDirs, swapHome } from './入れ替え.mjs';
// 拡張が足すコマンドは、置き場の引数の代わりに、最初の引数で呼ぶ
await loadHooks(); if (hooks.commands?.[process.argv[2]]) { await hooks.commands[process.argv[2]](process.argv.slice(3)); process.exit(); }
// --観点の文、--点検を渡す、--残る指摘、--直しを作る: 文の意味を確かめるスキルと、行を直すスキルが使う(中身は 観点の文.mjs)
{ const { viewCommand } = await import('./観点の文.mjs'); const f = viewCommand(process.argv[2]); if (f) process.exit(await f(process.argv.slice(3))); }
// --案内: 書く前に読む注意(schema.sql の「書く人へ」の行を、表の名前を付けて出す)
if (process.argv[2] === '--案内') { let pending = []; for (const l of fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split('\n')) { const t = /^CREATE TABLE (\w+)/.exec(l); if (l.startsWith('-- 書く人へ: ')) pending.push(l.slice(9)); else if (t) { if (pending.length) console.log(`[表 ${t[1]}]\n` + pending.map((x) => '- ' + x).join('\n')); pending = []; } } { const { DatabaseSync } = await import('node:sqlite'); const d = openForms(':memory:'); d.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')); console.log('[定型の文(表 stock_line)。step_line の行に {"定型": "<名前>", "値": {…}} と書く]\n' + d.prepare('SELECT name, text FROM stock_line ORDER BY name').all().map((x) => `- ${x.name}: ${x.text}`).join('\n')); d.close(); } process.exit(0); }
const knownList = (l) => ['決まり\tスキル\t場所', ...l.map((b) => [b.rule, b.skill, b.target].map((x) => String(x).replace(/[\t\r\n]/g, ' ')).join('\t'))].join('\n') + '\n';
const args = process.argv.slice(2); const release = args.includes('--公開の前'); const again = args.includes('--作り直す'); const links = args.includes('--リンクを開く'); const [home, file] = args.filter((a) => !a.startsWith('--'));
if (!home) { console.error('引数が足りない。node 登録する.mjs "<置き場>" ["<直しの JSON のファイル>"] [--公開の前] の形で実行してください。'); process.exit(2); }
try {
  const ops = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; const take = ops?.filter((o) => o.op === '旧のスキルを取り込む' || o.op === '1 本を入れ替える') ?? [];
  // ---- 旧のスキルを取り込んで、置き場を新しく作る ----
  if (take.length) {
    if (ops.length !== 1) { console.error('「旧のスキルを取り込む」と「1 本を入れ替える」は、ほかの直しと、1 回に混ぜられない。'); process.exit(2); }
    needTools(['typescript', 'kuromojin']); // 取り込みは、全部のスクリプトを読み、似た文を比べ、共有のテストを動かすので、始めに、2 つのツールをまとめて確かめる(聞くのは 1 回)
    const { importHistoryRows, keptHits, loadAll, readCommon } = await import('../確かめ/共通.mjs'); const { readMany } = await import('../確かめ/並べて読む.mjs'); const { reasonLines } = await import('../確かめ/違う理由.mjs');
    // 「1 本を入れ替える」は、変わっていないスキルの結果を控えから使い、隣のフォルダに作ってから、通ったときだけ、置き場と入れ替える。断ったときは、置き場は前のまま。「旧のスキルを取り込む」は、控えを書くだけで、読まない
    const one = take[0].op === '1 本を入れ替える'; const at = one ? prepareOne(home, take[0]) : home; keep.dir = path.join(home, KEEP); keep.use = one; const root = take[0].root ?? path.dirname(path.resolve(take[0].dirs[0]));
    const skills = await readMany(take[0].dirs);
    // 欄 置き場({ "<dirs に書いたフォルダ>": "<置き場>" })に書いたスキルは、DB の中の名前に置き場を付ける。書かないスキルは、いつもの置き場に入る
    // 欄 直す前 は、直す前のスキルのフォルダが並ぶ所。そこにもある禁止語の指摘は断らず、増えた分だけを断る。書かないと、禁止語の指摘の全部を断る
    let hits; /* 同じ名前のスキルが 2 つの置き場にあると、直す前のフォルダは 1 つなので、重ねて読まない */ const kept = () => { if (!take[0].直す前) return null; return (hits ??= keptHits([...new Set(skills.map((s) => path.join(take[0].直す前, s.own ?? s.name)))])); };
    const places = take[0].置き場 ?? {}; for (const d of Object.keys(places)) if (!take[0].dirs.includes(d)) { console.error(`欄 置き場 のフォルダ ${d} が、dirs にない`); process.exit(2); }
    skills.forEach((s, i) => { s.own = s.name; s.place = places[take[0].dirs[i]] ?? ''; s.name = placedKey(s.name, s.place); if (s.model) s.model.name = s.name; }); const keys = skills.map((s) => s.name.normalize('NFC'));
    { const twice = keys.find((k, i) => keys.indexOf(k) !== i); if (twice) { console.error(`同じ置き場に、同じ名前のスキルが 2 本ある: ${twice}。片方の置き場を、欄 置き場 に書いてください。`); process.exit(1); } }
    // スキルのフォルダの隣に「共通/」があれば、共通のファイルとして取り込む
    const common = readCommon(root); const ng = skills.filter((s) => !s.model);
    if (ng.length) { for (const s of ng) console.error(`${s.name} を取り込めない: ${s.why}`); process.exit(1); }
    const history = process.env.CHECK_HISTORY; // 共通のフォルダに、共有の側のテスト(scripts/shared/tests/)があれば、動かして、記録を書く。前からある違反の一覧を作るより前に書くので、記録が通った共有のファイルは、違反として残らない
    const shared = path.join(root, '共通', 'scripts', 'shared'); const beforeKnown = (db) => { if (fs.existsSync(path.join(shared, 'tests'))) recordSharedTests(db, shared);
      // --リンクを開く を付けたときは、確かめの足りない外のページの URL を、lychee で開いて(GET)、結果を表 url_check に書く。開けなかった URL は、違反のまま残る
      if (links) { try { const urls = db.prepare('SELECT DISTINCT url FROM url_bad ORDER BY url').all().map((r) => r.url); const got = checkLinks(urls); recordChecks(db, got, new Date().toISOString().slice(0, 10)); console.log(`リンクを開いた: ${urls.length} 個のうち、開けた ${got.filter((g) => g.code >= 200 && g.code <= 399).length}、切れている ${got.filter((g) => g.code === 404 || g.code === 410).length}、確かめられなかった ${got.filter((g) => !(g.code >= 200 && g.code <= 399) && g.code !== 404 && g.code !== 410).length}`); } catch (e) { console.error(`リンクを開けなかった(記録は書いていない): ${e.message}`); } } };
    // 元のフォルダの隣にあって、今回は取り込まないスキル。検査の履歴は、そのスキルを取り込むときに入れる
    const elsewhere = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(root, e.name, 'SKILL.md'))).map((e) => e.name.normalize('NFC')).filter((n) => !skills.some((s) => s.own.normalize('NFC') === n)); let past = null;
    let reasons; let listed = []; try { start(at, (db) => { ({ reasons, listed } = loadAll(skills, db, { common, beforeKnown, gate: gateTools, beforeStamp: (d, l) => beforeStamp(d, l, kept), part: elsewhere.length > 0, history: history ? (x) => { past = importHistoryRows(x, history, { elsewhere }); } : null })); }, { dirs: take[0].dirs, root, keys }); } catch (e) { if (!e.rows) throw e; if (process.env.BROKEN_OUT) fs.writeFileSync(process.env.BROKEN_OUT, JSON.stringify({ broken: e.broken, rowsBad: e.rowsBad })); const f = path.join(home, '断った理由.txt'); fs.writeFileSync(f, e.rows.join('\n') + '\n'); rememberDirs(home, take[0].dirs, root, one, places); console.error(`${e.message}\n全部の行: ${f}`); process.exit(1); }
    if (one) { swapHome(home, at); console.log(`控えを使った数 ${JSON.stringify(keep.used)}、動かした数 ${JSON.stringify(keep.made)}`); } rememberDirs(home, take[0].dirs, root, false, places);
    if (reasons.added || reasons.left.length) console.log(reasonLines(reasons).join('\n'));
    console.log(`${skills.map((s) => s.name).join('、')} を取り込んで、置き場を作った。`);
    if (past) { const w = Object.entries(past.waiting); console.log(`検査の履歴: ${past.checks} 件(うち、今の版と同じ中身の値 ${past.withVersion} 件)と、指摘 ${past.problems} 件を入れた。今のスキルにない名前 ${past.retired.length} 個は、廃止のスキルとして登録した${past.retired.length ? `(${past.retired.join('、')})` : ''}。まだ取り込んでいないスキルの履歴は、入れていない: ${w.reduce((n, [, k]) => n + k, 0)} 件${w.length ? `(${w.map(([k, n]) => `${k} ${n} 件`).join('、')})` : ''}`); }
    // 取り込んだ版の書き出しを、元の全ファイルと 1 つずつ比べる。違いは、止めずに、置き場の 元との違い.tsv に全部の行を書く
    { const { files, rows } = sourceDiffs(take[0].dirs, root, path.join(home, OUT), skills.map((s) => (s.place ? path.posix.join(PLACE_DIR, s.place, s.own) : s.own.normalize('NFC')))); const f = path.join(home, '元との違い.tsv'); fs.writeFileSync(f, diffTable(rows)); const n = (h) => rows.filter((r) => r.how === h).length; const known = rows.filter((r) => ['guide.html', '認定.json'].includes(path.basename(r.path))).length;
      console.log(`元のファイルとの違い: 元の ${files} ファイルのうち、書き出しと違う物 ${rows.length} 件(中身が違う ${n('中身が違う')}、書き出しにない ${n('書き出しにない')}、元にない ${n('元にない')})。うち、スクリプトが作り直す guide.html と 認定.json が ${known} 件、そのほか ${rows.length - known} 件(全部の行: ${f})`); }
    // 断らずに一覧に出すだけの決まりの当たり(表 refuse_rule にない決まり)。全部の行は、置き場の 一覧に出す違反.tsv に書く
    fs.writeFileSync(path.join(home, '一覧に出す違反.tsv'), knownList(listed)); console.log(`一覧に出すだけの違反: ${listed.length} 件(全部の行: ${path.join(home, '一覧に出す違反.tsv')})`); { const { leftLines } = await import('../確かめ/行.mjs'); const d = openForms(dbPath(home), { readOnly: true }); console.log(leftLines(d).join('\n')); d.close(); } process.exit(0);
  }
  // ---- DB がなく、保存用のテキストがあるときは、保存用のテキストから作り直す ----
  if (again || (!fs.existsSync(dbPath(home)) && fs.existsSync(path.join(home, SAVED, 'skills')))) { try { rebuild(home); await rescan(home); console.log('保存用のテキストから、DB と書き出しを作り直した。'); } catch (e) { if (e instanceof MissingTool) throw e; console.error(`止まった。DB は、作り直す前のまま。\n理由: ${e.message}`); process.exit(1); } }
  // ---- 直しの JSON がないときは、確かめる ----
  if (!ops) {
    if (again && !release) process.exit(0);
    if (!release) { const diffs = check(home); if (listUnchecked(home)) console.log('一覧のページは、比べていない(公開用のリポジトリの写しの場所 LIST_TOOLKIT がない)。公開の前の確かめは止まる。'); const listed = checkList(home); if (listed.length) console.log(`一覧に出すだけの物(外れにしない): ${listed.length} 件\n${listed.map((x) => `- ${x}`).join('\n')}`); if (!diffs.length) { console.log('書き出しと保存用は、DB から作った中身と同じ。'); process.exit(0); }
      for (const d of diffs) console.error(d); console.error(`DB から作った中身と違うファイルが ${diffs.length} 個ある。ファイルを手で直したときは、同じ直しを、直しの JSON にして、登録する.mjs で DB に行ってください。`); process.exit(1); }
    const r = releaseCheck(home); const re = r.diffs.length ? [] : await recheck(home); // ツールと検査を、今の版の中身で動かし直して、DB の記録と比べる(手で書いた記録を、見つける)
    for (const d of r.diffs) console.error(`DB と違うファイル: ${d}`); for (const b of r.blocks) console.error(`公開を止める決まり: ${b}`); for (const d of re) console.error(`動かし直した結果と違う記録: ${d}`);
    const n = r.diffs.length + r.blocks.length + re.length; if (!n) { console.log('公開できる。書き出したファイルは、DB から作った中身と 1 字も違わない。'); process.exit(0); }
    console.error(`公開できない(DB と違うファイル ${r.diffs.length}、公開を止める決まり ${r.blocks.length}、動かし直した結果と違う記録 ${re.length})。`); process.exit(1);
  }
  for (const o of ops) usePlace(o); // 欄 置き場 のある直しの、欄 skill を、DB の中の名前に替える
  // ---- AI の、読んだ記録と指摘を、先に受け取る(合否は、受け取らない) ----
  const records = ops.filter((o) => o.op === 'AI の記録を受け取る'); const kinds = ops.filter((o) => o.op === '検査を動かす'); const writes = ops.filter((o) => o.op === '検証と流れの記録を書く' || o.op === '手順と違う動きを集める'); const rest = ops.filter((o) => o.op !== 'AI の記録を受け取る' && o.op !== '検査を動かす' && o.op !== '検証と流れの記録を書く' && o.op !== '手順と違う動きを集める');
  // ---- 会話の記録とファイルから事実を集める。1 件の直しの事実は、全部が入るか、1 行も入らないか ----
  for (const [name, collect, write] of [['検証の事実を集める', collectVerify, writeVerifyFacts], ['作る流れの事実を集める', (o) => ({ work: o.work, rows: collectFlow(o) }), writeFlowFacts]]) {
    const got = ops.filter((o) => o.op === name); if (!got.length) continue;
    if (got.length !== ops.length) { console.error(`「${name}」は、ほかの op と混ぜられない。`); process.exit(2); }
    try { if (!fs.existsSync(dbPath(home))) throw new Error('置き場に DB がない(先に、検証か作業の行を書く)'); console.log(`事実を ${write(home, got.map(collect))} 行書いた。`); process.exit(0); } catch (e) { console.error(`事実を書けない。1 行も入れていない。理由: ${e.message}`); process.exit(1); } }
  // ---- テスト計画書と、テストの判定を書く。1 件の直しの行は、全部が入るか、1 行も入らないか ----
  for (const [name, write] of [['テスト計画書を登録する', writeTestPlans], ['テストの判定を登録する', writeTestRuns]]) {
    const got = ops.filter((o) => o.op === name); if (!got.length) continue;
    if (got.length !== ops.length) { console.error(`「${name}」は、ほかの op と混ぜられない。`); process.exit(2); }
    try { console.log(`${name}: ${write(home, got)} 行書いた。`); process.exit(0); } catch (e) { console.error(`${name}: 書けない。1 行も入れていない。理由: ${e.message}`); process.exit(1); } }
  // 会話の記録から集めた事実を、表 vr_deviation の行にする。確かめられない step は、出力に書く
  const collected = (o) => { const r = collectRun(o.会話の記録, o.skillのフォルダ); console.log(`通った step: ${r.seen.join('、') || 'なし'}。スクリプトで確かめられない step: ${r.unchecked.join('、') || 'なし'}。手順と違う動き: ${r.found.length} 件。`); return [{ 表: 'vr_collect', 値: { vr: o.vr, round: o.round, unchecked: r.unchecked.join('、') || null } }, ...r.found.map((f, i) => ({ 表: 'vr_deviation', 値: { vr: o.vr, round: o.round, seq: i + 1, ...f, source: '記録から集めた' } }))]; };
  // ---- 検証の記録と、スキルを作る流れの記録を書く。1 件の直しの行は、全部が入るか、1 行も入らないか ----
  if (writes.length && (rest.length || kinds.length || records.length)) { console.error('「検証と流れの記録を書く」は、中身の直し、検査、AI の記録と、1 回に混ぜられない。'); process.exit(2); }
  if (writes.length) { if (isNew(home)) start(home, () => {}); try { const n = writeRecords(home, writes.flatMap((o) => o.op !== '検証と流れの記録を書く' ? collected(o) : Array.isArray(o.行) && o.行.length ? o.行 : (() => { throw new Error('書く行がない'); })())); console.log(`記録を ${n} 行書いた。`); process.exit(0); } catch (e) { console.error(`記録を書けない。1 行も入れていない。理由: ${e.message}`); process.exit(1); } }
  for (const o of records) { try { const n = receive(home, o.記録 ?? {}); console.log(`見た番号の記録と、指摘 ${n} 件を受け取った。`); } catch (e) { console.error(`受け取れない。理由: ${e.message}`); process.exit(1); } }
  // ---- スキルの検査(安全性、品質)を、今の版の中身に行って、結果を登録する ----
  if (kinds.length && rest.length) { console.error('「検査を動かす」は、中身の直しと、1 回に混ぜられない(検査は、登録した版の中身に行う)。'); process.exit(2); }
  let failed = 0; for (const o of kinds) { const k = await runKind(home, o.skill, o.kind, o.ran_at ?? null); for (const x of k.results) console.log(`${o.kind} | ${x.state} | ${x.item} 番(${x.rule}) ${x.cond} | ${x.evidence}`); for (const l of k.log) console.log(l); console.log(`${o.skill} の${o.kind}の検査: DB が、事実から計算した結果は「${k.result}」`); if (!k.ok) failed++; }
  if (kinds.length) process.exit(failed ? 1 : 0);
  if (!rest.length) process.exit(0);
  // ---- 取り込みなしで始める直しで、置き場に DB がないときは、空の置き場を作る ----
  if (rest.some((o) => o.op === '新しいスキルを始める') && isNew(home)) start(home, () => {});
  // ---- 直しを当てて、版を登録する ----
  const r = await register(home, rest);
  for (const x of r.reports) console.log(`${x.skill} の下書き: ${x.dir}(中身の値 ${x.hash})。規約違反を止めるDB制約の、ツールが見る条件 ${x.results.length} 個のうち、合う ${x.results.filter((y) => y.ok).length}、外れ ${x.results.filter((y) => y.ok === false).length}、判定できない ${x.results.filter((y) => y.undecided).length}`);
  if (r.ok) { for (const l of r.log) console.log(l); console.log(r.reports.length ? '直して、版を登録した。' : '直して、書き出した。'); process.exit(0); }
  for (const b of r.blockers) console.error(b);
  console.error(`版を登録していない。DB の中身も、書き出したファイルも、直す前のまま。止めたのは、DB のトリガー(${r.stopped.split('\n')[0]})。規約に合わない所: ${r.blockers.length} 件。`); process.exit(1);
} catch (e) { /* 途中で包み直した知らせも、頭の「足りないツール: 」で見分ける */ if (e instanceof MissingTool || /^足りないツール: /.test(e.message)) { console.error(`${e.message}\n終了コード: 3`); process.exit(3); } console.error(`止まった。DB も、書き出したファイルも、直す前のまま。\n理由: ${e.message}`); process.exit(1); }
