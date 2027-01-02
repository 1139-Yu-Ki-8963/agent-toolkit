// 目的: 今あるスキルを DB の行として読み込み、直しの行を当てて、設計担当の関所を通った版だけを登録する。1 回ごとに、時刻、断られた件数、理由を 記録.jsonl に残す
// 引数: "<作業フォルダ>" "<スキルのフォルダ>"。スキルのフォルダと、隣の「共通/」は、読むだけで、書かない
// 読むもの: 作業フォルダの 直し.json(なければ、空の形を作る)。形は { "行": { "<表>": [ { "<列>": 値 } ] }, "変える": [ { "表", "条件", "値" } か { "表", "条件", "消す": true } か { "表", "足す": { "<列>": 値 } } か { "ファイル", "前", "後" } ], "言葉の選び": [ { "前", "指す物", "後" } か { "前", "消した": true } ] }
//   「言葉の選び」は、指している物で言葉を選ぶ禁止語(textlint/banned-words.sql の列 choices)を直したときの記録。この欄があるときは、なくなった語の全部の記録がそろわないと、断る
//   「行」は、設計担当の行のファイル(確かめ/行/)と同じ道で入れるので、決まりが 1 行ごとに当たる。「変える」は、読み込んだ直後の行と、ファイルの中身の行を変える。最後の関所は、どちらにも、全部の決まりを掛ける
//   環境変数 SKILL_BEFORE(なくてもよい)は、直す前のスキルのフォルダ。隣に 共通/ を置く。渡すと、直す前からある禁止語の指摘は断らず、新しく増えた分だけを断る。渡さないと、禁止語の指摘の全部を断る
// 書くもの: <作業フォルダ>/置き場/(登録できたときだけ、skills.db、保存用、書き出し)、断った理由.txt、記録.jsonl、新しい定型文.json(当たる定型文がない文があるとき)
// 終了コード: 0 は登録した。1 は断られた。2 は引数か 直し.json の誤り
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { designFile, designUrl, lib, store, types } from './設計.mjs'; import { newForms, REASONS } from './定型文.mjs';

const { q } = lib; const HERE = path.dirname(fileURLToPath(import.meta.url)); const EMPTY = { 行: {}, 変える: [] };
const stop = (why) => { console.error(why); process.exit(2); };
const walk = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => (['node_modules', '.tools'].includes(e.name) ? [] : e.isDirectory() ? walk(dir, path.join(rel, e.name)) : [path.join(rel, e.name)]));

// 1 本だけを読み込むので、共通のファイルは、このスキルが使う物だけを読み込む。使うかは、全部の共通のファイルを入れた手元の DB の、設計担当のビュー(sf_skill_common)で決める
export function usedCommon(loadAll, one, all) {
  const { db } = loadAll([one], undefined, { common: all, part: true, stamp: false }); const use = new Set(q(db, 'SELECT path FROM sf_skill_common WHERE skill = ?', one.name).map((r) => r.path)); db.close();
  return new Map([...all].filter(([p]) => use.has(p)));
}
// 直しの「変える」を、DB の行に当てる。当たる行が 1 つもない直しと、前の文が 1 か所に決まらない直しは、断る
export function change(db, skill, list) {
  const name = (t) => { if (!q(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", t).length) throw new Error(`表 ${t} がない`); if (/^(violation_known|need_|legacy_load|sf_old_skill|skill_version|scan_|sentence_)/.test(t)) throw new Error(`表 ${t} は、決まりと記録の表なので、直しで変えられない`); return t; };
  const pairs = (t, o) => { const cols = new Set(q(db, 'SELECT name FROM pragma_table_info(?)', t).map((c) => c.name)); const k = Object.keys(o ?? {}); if (!k.length) throw new Error(`${t}: 値か条件が空`); for (const c of k) if (!cols.has(c)) throw new Error(`${t} に、列 ${c} がない`); return k; };
  list.forEach((r, i) => { try {
    if (r.ファイル) {
      const at = q(db, 'SELECT f.component AS name, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content c ON c.hash = p.hash WHERE f.skill = ? AND f.path = ? AND p.owner_skill = ?', skill, r.ファイル, skill)[0]; if (!at) throw new Error(`${r.ファイル} は、このスキルが自分で持つファイルでない`);
      const text = Buffer.from(at.body).toString('utf8'); if (text.split(r.前).length !== 2) throw new Error(`${r.ファイル} の中に、前の文が ${text.split(r.前).length - 1} か所ある(1 か所に決まる長さで書く)`);
      const body = Buffer.from(text.split(r.前).join(r.後)); const hash = createHash('sha256').update(body).digest('hex');
      db.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(hash, body.length, body); db.prepare('UPDATE component SET hash = ? WHERE name = ?').run(hash, at.name); return;
    }
    // 行を足す。足した行も、DB の制約と、登録の検査の全部を通る
    if (r.足す) {
      if (r.条件 || r.値 || r.消す) throw new Error('「足す」と、「条件」「値」「消す」を、1 つの直しに書けない');
      const t = name(r.表); const row = { ...r.足す }; if (q(db, "SELECT 1 FROM pragma_table_info(?) WHERE name = 'skill'", t).length) row.skill ??= skill;
      if (row.skill !== undefined && row.skill !== skill) throw new Error('ほかのスキルの行を足している'); const cols = pairs(t, row);
      db.prepare(`INSERT INTO "${t}"(${cols.map((c) => `"${c}"`).join(', ')}) VALUES(${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c])); return;
    }
    const t = name(r.表); if (t === 'skill') r.条件 = { ...r.条件, name: skill }; const by = pairs(t, r.条件); if (r.条件.skill !== undefined && r.条件.skill !== skill) throw new Error('ほかのスキルの行を変えている');
    if (r.条件.skill === undefined && q(db, "SELECT 1 FROM pragma_table_info(?) WHERE name = 'skill'", t).length) { by.push('skill'); r.条件.skill = skill; }
    const where = by.map((c) => `"${c}" IS ?`).join(' AND '); const vals = by.map((c) => r.条件[c]); const set = r.消す ? [] : pairs(t, r.値);
    const done = r.消す ? db.prepare(`DELETE FROM "${t}" WHERE ${where}`).run(...vals) : db.prepare(`UPDATE "${t}" SET ${set.map((c) => `"${c}" = ?`).join(', ')} WHERE ${where}`).run(...set.map((c) => r.値[c]), ...vals);
    if (!done.changes) throw new Error(`${t} に、条件に当たる行がない`);
  } catch (e) { throw new Error(`直し.json の「変える」の ${i + 1} つ目: ${e.message}`); } });
}

// 設計担当の行のファイルの置き場は、部品を読み込む時に決まる。直しの「行」を足した置き場を先に作り、それを渡して、同じ入口をもう一度動かす
export async function main([work, folder]) {
  if (!work || !folder) stop('引数が足りない。node 登録する.mjs 直し "<作業フォルダ>" "<スキルのフォルダ>" の形で実行する。');
  const from = path.resolve(folder); const skill = path.basename(from).normalize('NFC'); if (!fs.existsSync(path.join(from, 'SKILL.md'))) stop(`${from} に、SKILL.md がない。`);
  fs.mkdirSync(work, { recursive: true }); const file = path.join(work, '直し.json'); if (!fs.existsSync(file)) fs.writeFileSync(file, `${JSON.stringify(EMPTY, null, 2)}\n`);
  let fix; try { fix = { ...EMPTY, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { stop(`直し.json を JSON として読めない(${e.message})。`); }
  if (process.env.FIX_ROWS_READY) return run(path.resolve(work), from, skill, fix);
  const rows = fs.mkdtempSync(path.join(os.tmpdir(), '直しの行-')); const start = new Date();
  try {
    const base = process.env.ROWS_DIR ?? designFile('確かめ/行'); for (const f of fs.readdirSync(base)) fs.copyFileSync(path.join(base, f), path.join(rows, f));
    if (Object.keys(fix.行).length) fs.writeFileSync(path.join(rows, `${skill}-99999.json`), JSON.stringify(fix.行));
    const r = spawnSync(process.execPath, ['--no-warnings', path.join(HERE, '登録する.mjs'), '直し', work, folder], { stdio: 'inherit', env: { ...process.env, ROWS_DIR: rows, FIX_ROWS_READY: '1' } });
    const why = path.join(work, '断った理由.txt'); const lines = r.status && fs.existsSync(why) ? fs.readFileSync(why, 'utf8').trim().split('\n') : [];
    const count = (n) => Object.fromEntries([...lines.reduce((m, l) => { const k = l.split(' | ').slice(...n).join(' | '); return m.set(k, (m.get(k) ?? 0) + 1); }, new Map())].sort((a, b) => b[1] - a[1]));
    fs.appendFileSync(path.join(work, '記録.jsonl'), `${JSON.stringify({ 始め: start.toISOString(), 終わり: new Date().toISOString(), skill, 終了コード: r.status, 断られた件数: lines.length, 持ち主ごと: count([1, 2]), 理由ごと: count([0, 1]), 決まりごと: count([2, 3]) })}\n`);
    process.exitCode = r.status ?? 1;
  } finally { fs.rmSync(rows, { recursive: true, force: true }); }
}
async function run(work, from, skill, fix) {
  const { keptHits, loadAll, readCommon, readOne } = await import(designUrl('確かめ/共通.mjs')); const home = path.join(work, '置き場'); const why = path.join(work, '断った理由.txt'); fs.rmSync(why, { force: true });
  const refuse = (lines, head) => { fs.writeFileSync(why, `${lines.join('\n')}\n`); console.error(`${head}\n全部の行: ${why}`); process.exit(1); };
  const one = readOne(from); if (!one.model) refuse([`読み込めない | ${skill} | SKILL.md の形 | ${one.why}`], `${skill} を読み込めない: ${one.why}`);
  const root = path.dirname(from); const shared = path.join(root, '共通', 'scripts', 'shared'); const common = usedCommon(loadAll, one, readCommon(root)); let missing = [];
  // 前の回の置き場には触らずに、新しい置き場で作り、登録できたときだけ替える
  // スクリプトが動かしてから名前を決めて読む共通のファイルは、上のビューに出ない。案内の見本を作る間だけ、元の共通のフォルダの全部を隣に置く
  process.env.SKILL_COMMON_SOURCE = path.join(root, '共通');
  const next = `${home}.作りかけ`; fs.rmSync(next, { recursive: true, force: true });
  let had = []; const beforeKnown = (db) => { if (fix.言葉の選び) had = textRows(db, { bodies: true }).filter((r) => r.skill === skill); const old = types.readLines(db); change(db, skill, fix.変える); missing = newForms(db, skill, old, work); if (missing.length) throw Object.assign(new Error('定型文'), { rows: missing.map((m) => `定型文がない | ${skill} | 当たる定型文がない文 | ${m.文}`) }); if (fs.existsSync(path.join(shared, 'tests'))) store.recordSharedTests(db, shared); };
  // ないファイルを指す文は、直すコマンドと同じ検査で断る。読み込みだけの道は、この検査を通らない
  const { pathFindings, textRows } = await import(designUrl('試し/文を調べる.mjs'));
  // 直す前の中身は、今の中身に禁止語の指摘があるときだけ読む
  const kept = (s) => (s === skill && process.env.SKILL_BEFORE ? keptHits(path.resolve(process.env.SKILL_BEFORE)) : null);
  const beforeStamp = (db, list) => {
    const rows = textRows(db).filter((r) => r.skill === skill); const have = new Set([...one.files.keys(), ...readCommon(root).keys()]);
    // 直すコマンドの検査は、前に「/」が付く「<SKILL.md があるフォルダ>/scripts/…」を見ないので、その形を、ここで見る
    const full = rows.flatMap((r) => [...r.text.matchAll(/<SKILL\.md があるフォルダ>\/((?:references|assets|scripts)\/[^\s`"'<>()（）「」、。|*{$]+\.[a-z0-9]{1,5})(?![\w-])/g)].filter((m) => !have.has(m[1])).map((m) => ({ message: `ファイル ${m[1]} が、このスキルにない`, text: r.text })));
    const cut = [...pathFindings(db, rows).filter((f) => f.rule === '切れたリンク' && !have.has(/^ファイル (\S+) が/.exec(f.message)?.[1])), ...full];
    if (cut.length) throw Object.assign(new Error(`ないファイルを指す文が ${cut.length} 件ある。`), { rows: cut.map((f) => `違反が残っている | ${skill} | 切れたリンク | ${f.message}: ${f.text.replaceAll('\n', ' ')}`) });
    store.beforeStamp(db, list, kept);
    if (fix.言葉の選び) store.writeWordFixes(db, skill, list.find((s) => s.skill === skill).hash, had, fix.言葉の選び);
  };
  try { store.start(next, (db) => loadAll([one], db, { common, beforeKnown, gate: store.gateTools, beforeStamp, part: true })); } catch (e) {
    fs.rmSync(next, { recursive: true, force: true }); if (missing.length) refuse(e.rows, `当たる定型文がない文が ${missing.length} 件ある。${REASONS} の「理由」を埋めてから、もう一度実行する。`);
    refuse(e.rows ?? [`入れられない行 | ${skill} | DB の制約 | ${e.message}`], e.message); }
  fs.rmSync(home, { recursive: true, force: true }); fs.renameSync(next, home); console.log(`${skill} を登録した。書き出したファイルは ${path.join(home, store.OUT)} にある(読み込んだファイル ${walk(from).length} 個、共通のファイル ${common.size} 個)。元のスキルのフォルダは変えていない。`); process.exit(0);
}
