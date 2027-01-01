#!/usr/bin/env node
// 目的: DB に登録したスキルの安全性を、この 1 本で確かめて、スキルごとの合否を出す。調べる処理は持たず、版の登録のときに DB が調べた結果を読み、公開する中身が DB と同じかと、弱点の一覧の日付を見る
// 引数: <置き場> [--公開 <スキルのフォルダが並ぶ場所>] [--json <書くファイル>] [スキルの名前 …]
//   --公開 を付けると、その場所にあるスキルだけを調べて、公開する中身と DB の中身が同じかも見る
//   または --フォルダ <スキルのフォルダ>: まだ DB に登録していないスキルを、登録のときと同じ検査で調べて、結果の JSON の 1 行を出す(クラウドの検査 tools/cloud/check.mjs が使う)
// 読むもの: 置き場の skills.db(コピーを読む)、公開するフォルダ
// 書くもの: --json のファイル(スキルごとの結果。tools/catalog/skill-checks.mjs の欄 safety と同じ形)
// 終了コード: 0 は全部のスキルが合格。1 は不合格がある。2 は引数か DB の誤り
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { buildCommonFiles, buildSkillFiles, q } from '../確かめ/lib.mjs';
import { pack } from '../確かめ/まとめ.mjs';
import { openForms } from '../確かめ/文の形.mjs';
import { readTree, safetyFindings } from './調べる.mjs';

const DAYS = 30; // 弱点の一覧を、調べ直すまでの日数(規約集 skill-writing-rule 11-6)
const SKIP = (p) => p === 'guide.html' || p === 'assets/guide/認定.json' || p.split('/').includes('.tools');
const walk = (dir) => new Map(fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).map((f) => [path.relative(dir, f).split(path.sep).join('/').normalize('NFC'), f]).filter(([p]) => !SKIP(p)) : []);
const differ = (label, made, dir) => { const have = walk(dir); const want = new Map([...pack(made)].filter(([p]) => !SKIP(p)));
  return [...new Set([...want.keys(), ...have.keys()])].filter((p) => !want.has(p) || !have.has(p) || !Buffer.from(want.get(p)).equals(fs.readFileSync(have.get(p)))).map((p) => `DB の中身と違うファイル: ${label}/${p}`); };

// 1 本の合否を読む。危険な処理、秘密の値、部品の弱点、ライセンス、外との通信は、版を登録するときに調べ終わっていて、外れがあると DB の制約が断る。ここでは調べ直さず、今の中身を調べた記録(表 scan_run)と、その外れ(表 scan_hit)を読む。戻り値は、検査ごとの { script, exit, pass, messages }
export function auditSafety(db, skill, common, published = null) {
  const one = (script, messages) => ({ script, exit: messages.length ? 1 : 0, pass: !messages.length, messages }); const hash = q(db, 'SELECT content_hash AS h FROM skill_current WHERE skill = ?', skill)[0]?.h;
  const ran = q(db, "SELECT 1 FROM scan_run WHERE skill = ? AND content_hash = ? AND tool = '安全性の検出'", skill, hash).length;
  const out = [one('登録のときの安全性の検査', ran ? q(db, "SELECT DISTINCT hit FROM scan_hit WHERE skill = ? AND content_hash = ? AND tool = '安全性の検出'", skill, hash).map((r) => r.hit) : ['今の中身を調べた記録がない'])];
  const has = buildSkillFiles(db, skill); const old = q(db, "SELECT pkg, checked_on FROM sf_known_vuln WHERE checked_on < date('now', ?)", `-${DAYS} days`); const text = [...has].map(([, x]) => Buffer.from(x).toString()).join('\n');
  out.push(one('使う部品の弱点の一覧の日付', old.filter((r) => text.includes(r.pkg.slice(0, r.pkg.lastIndexOf('@')))).map((r) => `${r.pkg} の弱点を最後に調べたのが ${r.checked_on} で、${DAYS} 日を過ぎた`)));
  if (published) out.push(one('公開する中身と DB の中身の一致', [...differ(skill, has, path.join(published, skill)), ...differ('共通', common, path.join(published, '共通'))]));
  return out;
}
// まだ登録していないスキルのフォルダを、版の登録のときと同じ型と一覧(schema.sql)で調べる。隣の共通のフォルダも、一緒に配る物なので調べる
export function auditFolder(dir) {
  const db = openForms(':memory:'); db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')); const tree = readTree(dir); const have = new Set(tree.map((f) => f.path)); const common = [path.resolve(dir, '..', '共通'), path.join(fs.realpathSync(dir), '..', '共通')].find((d) => fs.existsSync(d)); // リンクで置いたスキルは、リンクの隣を先に見る
  if (common) tree.push(...readTree(common).filter((f) => !have.has(f.path))); // 登録のときと同じく、共通のファイルを、共通のフォルダの中のパスで並べる
  const messages = [...new Set(safetyFindings(dir, db, tree).map((f) => `${f.file}:${f.line} ${f.message}`))]; db.close(); return { script: '安全性の検査', exit: messages.length ? 1 : 0, pass: !messages.length, messages };
}
// 引数を読み、DB のコピーを開き、調べる相手を決める(品質を監査する.mjs と共通)
export function setup(argv) {
  const opt = { only: [] }; for (let i = 0; i < argv.length; i++) { if (['--公開', '--json'].includes(argv[i])) opt[argv[i].slice(2)] = argv[++i]; else if (!opt.home) opt.home = argv[i]; else opt.only.push(argv[i]); }
  if (!opt.home || !fs.existsSync(path.join(opt.home, 'skills.db'))) { console.error('使い方: <置き場> [--公開 <スキルのフォルダが並ぶ場所>] [--json <書くファイル>] [スキルの名前 …]。置き場に skills.db がない'); process.exit(2); }
  const t = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'audit-')); fs.copyFileSync(path.join(opt.home, 'skills.db'), path.join(t, 'skills.db')); process.on('exit', () => fs.rmSync(t, { recursive: true, force: true }));
  const db = openForms(path.join(t, 'skills.db'), {}, opt.home); const have = q(db, 'SELECT name FROM skill ORDER BY name').map((r) => r.name);
  const pub = opt.公開 ? fs.readdirSync(opt.公開).filter((n) => fs.existsSync(path.join(opt.公開, n, 'SKILL.md'))).sort() : have; const list = opt.only.length ? opt.only : pub;
  if (!list.length) { console.error('調べるスキルが 1 本もない。DB への登録が終わっているかを確かめる'); process.exit(2); }
  return { opt, db, list, missing: list.filter((n) => !have.includes(n)) };
}
export function report(kind, opt, result, missing, start) {
  for (const n of missing) result.set(n, [{ script: 'DB への登録', exit: 1, pass: false, messages: ['DB に登録していない'] }]);
  let bad = 0; for (const [skill, checks] of result) { const ng = checks.filter((c) => !c.pass); if (!ng.length) continue; bad++; console.log(`不合格 ${skill}`); for (const c of ng) for (const m of c.messages.slice(0, 20)) console.log(`  ${c.script}: ${m}`); }
  if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(Object.fromEntries(result), null, 1) + '\n');
  console.log(`${kind}の監査: スキル ${result.size} 本、合格 ${result.size - bad} 本、不合格 ${bad} 本、${((Date.now() - start) / 1000).toFixed(1)} 秒`); return bad ? 1 : 0;
}
if (import.meta.url === new URL(`file://${encodeURI(process.argv[1] ?? '')}`).href || path.basename(process.argv[1] ?? '').normalize('NFC') === '安全性を監査する.mjs'.normalize('NFC')) {
  if (process.argv[2] === '--フォルダ') { const dir = process.argv[3]; if (!dir || !fs.existsSync(path.join(dir, 'SKILL.md'))) { console.error('使い方: --フォルダ <スキルのフォルダ>。そのフォルダに SKILL.md がない'); process.exit(2); } const r = auditFolder(dir); console.log(JSON.stringify(r)); process.exit(r.exit); }
  const start = Date.now(); const { opt, db, list, missing } = setup(process.argv.slice(2)); const common = [...buildCommonFiles(db)]; const result = new Map();
  for (const skill of list) if (!missing.includes(skill)) result.set(skill, auditSafety(db, skill, common, opt.公開));
  db.close(); process.exitCode = report('安全性', opt, result, missing, start);
}
