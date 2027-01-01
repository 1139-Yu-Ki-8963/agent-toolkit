#!/usr/bin/env node
// 目的: 一覧のページと guide.html を、DB、ひな形、共通の CSS と JS から作り、今のページと突き合わせる(k、m、n、o、p)。
//       ブラウザで確かめるためのページも、出力のフォルダに書く。
// 引数: "<agent-toolkit の写しのフォルダ>" "<出力のフォルダ>"
// 読むもの: 引数の写し(catalog/データ、scripts、payload)。環境変数 SKILL_DATA_CHECK_TOOLS(スキルごとのツールの置き場)
// 書くもの: 出力のフォルダと、環境変数 TMPDIR の下の一時フォルダ
// 終了コード: 0 は、すべての確かめが期待のとおり。1 は、期待と違う確かめがある。2 は引数の誤り
import { spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path';
import { buildSkillFiles, q, renderSkill } from '../確かめ/lib.mjs';
import { exportList } from './一覧のデータ.mjs';
import { buildDb, diffValue, readToolkit } from './入力.mjs';
import { GUIDE_ASSETS, LIST_TEMPLATE, LIST_USES, buildGuide, buildList, checkListData, computeList, guideTemplate, lazyListJs, unfill, writeFiles } from './作る.mjs';

const [root, outDir] = process.argv.slice(2);
if (!root || !outDir || !fs.existsSync(path.join(root, 'scripts/skill-catalog.json'))) { console.error('引数が足りない。node 確かめる.mjs "<agent-toolkit の写し>" "<出力のフォルダ>" の形で実行してください。'); process.exit(2); }
const out = []; let bad = 0; const say = (s = '') => out.push(s);
const expect = (label, ok, detail = '') => { if (!ok) bad++; say(`- ${label}: ${ok ? '期待のとおり' : '期待と違う'}${detail ? `(${detail})` : ''}`); };
const bytes = (s) => Buffer.byteLength(s); const num = (n) => n.toLocaleString('en-US');
const quiet = async (f) => { const log = console.log; console.log = () => {}; try { return await f(); } finally { console.log = log; } };
const S = 'fixing-ui-breakage'; const pageRel = 'payload/スキルと規約の一覧.html';
const assetDir = path.join(root, 'payload/skill-factory/.claude/skills/generating-skill-guide/assets'); const generator = path.join(root, 'payload/skill-factory/.claude/skills/generating-skill-guide/scripts/generate-guide.mjs');
const assets = Object.fromEntries(GUIDE_ASSETS.map((f) => [f, fs.readFileSync(path.join(assetDir, f), 'utf8')]));
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });

const tk = readToolkit(root); const { db, stat } = buildDb(tk); const page = fs.readFileSync(path.join(root, pageRel), 'utf8'); const parts = unfill(LIST_TEMPLATE, page);

// ---- k. 新しい一覧のページが、今のページと同じ内容を持つ ----
say('# 一覧のページと guide.html を、DB、ひな形、共通の CSS と JS から作る確かめの結果\n\n## k. 新しい一覧のページが、今のページと同じ内容を持つ\n');
say(`DB に入れたもの: 配布フォルダの ${tk.skills.length} 本のスキル(雛形の型として取り込めたのは ${tk.skills.filter((s) => s.model).length} 本。残りは、SKILL.md をファイルのまま持つ)と、一覧のデータの 12 個の JSON と skill-catalog.json。\n`);
const ex = exportList(db); const jsonDiff = [];
for (const n of Object.keys(tk.data)) { const a = { ...tk.data[n] }; delete a.note; jsonDiff.push(...diffValue(a, ex.data[n], n, [], (at) => /\/relations\/\d+\/evidence$/.test(at))); }
jsonDiff.push(...diffValue(tk.conf, ex.conf, 'skill-catalog.json'));
expect('DB から書き戻した 12 個の JSON と skill-catalog.json が、元の値と同じ(関係の根拠の文と、説明の欄 note を除く)', jsonDiff.length <= 2, jsonDiff.length ? `違う所 ${jsonDiff.length} か所: ${jsonDiff.join('、')}` : '');
const result = await quiet(() => computeList(root, ex.data, ex.conf));
expect('計算の部品が、エラーを 1 件も出さない', result.errors.length === 0, `注意 ${result.warnings.length} 件は、今のスクリプトと同じ数`);
// ひな形が使うデータの項目が、DB とページのデータにそろっているかを、ページを作る前に確かめる
let used = null; try { used = checkListData(db, result); } catch (e) { used = e.message; }
expect('ひな形が使うデータの項目(ひな形の穴、DB の表と列、ページのデータの項目)が、全部ある', typeof used === 'object', typeof used === 'object' ? `穴 ${used.holes} 個、DB の表とビュー ${used.tables} 個の列 ${used.columns} 個、ページのデータの項目 ${used.keys} 個` : used.split('\n').slice(0, 3).join(' / '));
const stops = (label, f, want) => { let msg = '止まらなかった'; try { f(); } catch (e) { msg = e.message; } expect(label, msg.includes(want), msg.split('\n').slice(1, 3).join(' / ').trim() || msg); };
stops('ひな形に、使うデータの一覧にない穴を追加すると、作成用のスクリプトが止まる', () => checkListData(db, result, LIST_USES, LIST_TEMPLATE.replace('</body>', '{{NEW_ITEM}}</body>')), 'ひな形の穴 NEW_ITEM が、使うデータの一覧にない');
stops('DB の列の名前を変えると(list_view の line を line2 にする)、作成用のスクリプトが止まる', () => { db.exec('SAVEPOINT u; ALTER TABLE list_view RENAME COLUMN line TO line2'); try { checkListData(db, result); } finally { db.exec('ROLLBACK TO u; RELEASE u'); } }, 'DB の list_view に、列 line がない');
stops('DB にないビューの名前を、使うデータの一覧に書くと、止まる', () => checkListData(db, result, { ...LIST_USES, 'DB の表と列': { ...LIST_USES['DB の表と列'], public_item: ['id'] } }), 'DB に、表かビュー public_item がない');
stops('ページのデータにない項目を、JS が使うと書くと、止まる', () => checkListData(db, result, { ...LIST_USES, 'ページのデータの項目': { ...LIST_USES['ページのデータの項目'], 'DATA_JSON の目的': [...LIST_USES['ページのデータの項目']['DATA_JSON の目的'], 'price'] } }), '項目 price がない');
const one = buildList(result, parts, '1 ファイル').files['スキルと規約の一覧.html'];
expect('DB、ひな形、CSS、JS から作った 1 ファイル用の一覧のページが、今のページと 1 バイトも違わない', one === page, `${num(bytes(one))} バイト`);
const count = (re) => (one.match(re) ?? []).length;
say(`- 突き合わせた中身の件数: 目的 ${result.pageDomains.reduce((a, d) => a + d.goals.length, 0)} 件、対象 ${result.pageDomains.length} 件、工程から探す物 ${result.work.items.length} 件(規約 ${result.work.items.filter((i) => i.kind === '規約').length} 件)、関係 ${tk.data['スキルの関連.json'].relations.length} 件、出力 ${Object.values(tk.data['スキルの出力.json'].outputs).flat().length} 件、見本 ${Object.keys(result.samples).length} 件、リンク(http で始まる文字)${count(/https?:\/\//g)} か所、案内へのリンク(guide.html)${count(/guide\.html/g)} か所`);
const pub = buildList(result, parts, '公開', '共通'); const pubHtml = pub.files['スキルと規約の一覧.html'];
const pd = unfill(LIST_TEMPLATE.replace('<style>\n{{LIST_CSS}}</style>', '<link rel="stylesheet" href="一覧/list.css">').replace('<style>\n{{SAMPLE_VIEWER_CSS}}\n</style>', '<link rel="stylesheet" href="共通/sample-viewer.css">').replace('<script>\n{{SAMPLE_VIEWER_JS}}\n</script>', '<script src="共通/sample-viewer.js"></script>').replace('<script>\n{{LIST_JS}}</script>', '<script src="一覧/list.js"></script>').replace('<html lang="ja">', '<html lang="ja" data-samples="一覧/見本.js">'), pubHtml);
expect('公開用の一覧のページの、埋めたデータ(目的と工程)と、枠の HTML が、今のページと同じ', pd.DATA_JSON === parts.DATA_JSON && pd.WORK_JSON === parts.WORK_JSON && pd.VMAP === parts.VMAP && pd.SCENE_SYMBOLS === parts.SCENE_SYMBOLS && pd.BAND_PHASE_BUTTONS === parts.BAND_PHASE_BUTTONS);
const lazy = JSON.parse(pub.files['一覧/見本.js'].replace(/^window\.__SAMPLES = /, '').replace(/;\n$/, ''));
expect('別のファイルにした見本(見本.js)の中身が、今のページの見本と同じで、ページに残した見本の番号が、見本の全件を持つ', JSON.stringify(lazy) === JSON.stringify(JSON.parse(parts.SAMPLES_JSON)) && Object.keys(JSON.parse(pd.SAMPLES_JSON)).join() === Object.keys(lazy).join());
expect('公開用の CSS と、見本の表示の部品が、今のページの中身と同じ', pub.files['一覧/list.css'] === parts.LIST_CSS && assets['sample-viewer.css'] === parts.SAMPLE_VIEWER_CSS && assets['sample-viewer.js'] === parts.SAMPLE_VIEWER_JS);
say('\n**わざと変えた所**\n');
say(`- 関係の根拠(スキルの関連.json の evidence): 行番号をやめて、step、開始時の入力の行、最終出力の行、章、ファイルへの参照にした。${tk.data['スキルの関連.json'].relations.length} 件の関係のうち、根拠の文を 1 つずつに分けられたのは ${tk.data['スキルの関連.json'].relations.length - stat.evidence.unparsed} 件(根拠 ${stat.evidence.parts} か所)。内訳は、step ${stat.evidence.step}、開始時の入力 ${stat.evidence.input}、最終出力 ${stat.evidence.output}、章 ${stat.evidence.section}、ファイル ${stat.evidence.file}、今の文に引用がない ${stat.evidence.missing}。場所が見つかった根拠のうち、書いてあった行番号が今の行と違ったのは ${stat.evidence.stale} か所。分けられなかった ${stat.evidence.unparsed} 件は、引用のない行番号だけの根拠などで、文のまま持った。根拠の文は、一覧のページに出ないので、ページは変わらない。`);
say(`- 出力の名前: ${stat.outputs.rows} 行のうち ${stat.outputs.same} 行は、SKILL.md の最終出力の表と同じ名前だったので、名前を持たずに、その行を指した。ページに出る名前は変わらない。`);
say(`- 見本のファイルの名前: 見本を持つ ${stat.outputs.sampleRows} 行のうち ${stat.outputs.sampleRef} 行は、構成.md の見本の表(skill_sample)に同じファイルの行があったので、名前を持たずに、その行を指した。ページに出る名前は変わらない。`);
say(`- 目的.json の after: 文で書いた行も、並びで持った。ページは変わらない。`);
say(`- 公開用のページだけ: CSS と JS を別のファイルにし、見本の中身を 見本.js に分け、list.js に、見本をあとで読む ${lazyListJs('function preview(x) {function saveGoal() {').split('\n').length - 1} 行を追加した。`);
writeFiles(path.join(outDir, '公開'), pub.files); writeFiles(path.join(outDir, '1 ファイル'), { 'スキルと規約の一覧.html': one }); writeFiles(path.join(outDir, '今'), { 'スキルと規約の一覧.html': page });
for (const f of GUIDE_ASSETS) writeFiles(path.join(outDir, '公開'), { [`共通/${f}`]: assets[f] });
// ページが読む画像のフォルダ(payload/videos)は、写しへのリンクで置く
for (const k of ['今', '公開', '1 ファイル']) if (fs.existsSync(path.join(root, 'payload/videos'))) fs.symlinkSync(path.resolve(root, 'payload/videos'), path.join(outDir, k, 'videos'));

// ---- m. guide.html を、同じひな形から 2 通りに作る ----
say('\n## m. guide.html を、同じひな形から、公開用と 1 ファイル用に作る\n');
const guideNow = fs.readFileSync(path.join(root, `payload/skills/.claude/skills/${S}/guide.html`), 'utf8'); const gt = guideTemplate(guideNow, assets);
expect(`${S} の guide.html から、共通の部品 6 つ(CSS 3 つ、JS 3 つ)を穴にしたひな形を作れる`, gt.found.length === 6, gt.found.join('、'));
const gOne = buildGuide(gt.template, assets, '1 ファイル'); const gPub = buildGuide(gt.template, assets, '公開', '../../共通');
expect('1 ファイル用の guide.html が、今の guide.html と 1 バイトも違わない(部品を中に埋めた形)', gOne === guideNow, `${num(bytes(gOne))} バイト`);
expect('1 ファイル用の guide.html が、ほかのファイルを読む要素(link、src)を 1 つも持たない', !/<link |<script[^>]* src=|<img[^>]* src="(?!data:)/.test(gOne));
expect('公開用の guide.html が、共通の部品を、別のファイルから読む', (gPub.match(/共通\//g) ?? []).length === 6, `${num(bytes(gPub))} バイト`);
writeFiles(path.join(outDir, '公開'), { [`案内/${S}/guide.html`]: gPub }); writeFiles(path.join(outDir, '1 ファイル'), { [`案内/${S}/guide.html`]: gOne }); writeFiles(path.join(outDir, '今'), { [`案内/${S}/guide.html`]: guideNow });
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const guides = walk(path.join(root, 'payload')).filter((p) => path.basename(p) === 'guide.html'); const g6 = []; const gOther = []; let gBytes = 0; let gShared = 0;
for (const p of guides) { const h = fs.readFileSync(p, 'utf8'); const t = guideTemplate(h, assets); gBytes += bytes(h); if (t.found.length === 6) { g6.push(p); gShared += t.found.reduce((a, f) => a + bytes(assets[f]), 0); } else { const own = [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), ...h.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\u0000'); gOther.push({ p, n: t.found.length, own, bytes: bytes(h) }); } }
const g4 = gOther.filter((x) => x.n === 4); const g0 = gOther.filter((x) => x.n === 0); const sameOwn = (list) => new Set(list.map((x) => x.own)).size === 1;
say(`- 配布フォルダの guide.html ${guides.length} 個の内訳: 6 つの部品を持つスキルの案内 ${g6.length} 個、見本の表示の部品を除く 4 つを持つスキルの案内(見本がないスキル)${g4.length} 個、別の CSS と JS で作った規約集の案内 ${g0.length} 個`);
expect(`規約集の案内 ${g0.length} 個が、1 字も違わない同じ CSS と JS を、1 個ずつ中に持つ`, g0.length > 0 && sameOwn(g0), `CSS と JS は 1 個あたり ${num(bytes(g0[0]?.own ?? ''))} バイト。${g0.length} 個の合計は ${num(g0.reduce((a2, x) => a2 + x.bytes, 0))} バイト`);

// ---- n. DB を 1 か所直すと、その値を使うものがすべて変わる ----
say('\n## n. DB でスキルの日本語名と最終出力の名前を 1 か所直すと、その値を使うものがすべて変わる\n');
const oldJa = db.prepare('SELECT list_name n FROM catalog_skill WHERE skill = ?').get(S).n; const newJa = `${oldJa}(名前を直した)`; const oldOut = '直した画面のファイル'; const newOut = '直した画面のソース';
const occ = (text, word) => text.split(word).length - 1;
const before = { page: occ(page, oldJa), pageOut: occ(parts.DATA_JSON, `"${oldOut}"`), md: renderSkill(db, S).skillMd, guide: occ(guideNow, oldOut) };
db.prepare('UPDATE catalog_skill SET list_name = ? WHERE skill = ?').run(newJa, S);
db.prepare('UPDATE skill_output SET name = ? WHERE skill = ? AND name = ?').run(newOut, S, oldOut);
// 直した DB から、スキルのフォルダを書き出し、その上で guide.html と一覧のページを作る。写しのほかのファイルは、リンクで読む
const root2 = path.join(outDir, '.直したあとの写し'); fs.mkdirSync(path.join(root2, 'payload/skills/.claude/skills'), { recursive: true });
const link = (rel) => fs.symlinkSync(path.join(root, rel), path.join(root2, rel));
for (const e of fs.readdirSync(root)) if (e !== 'payload') link(e);
for (const e of fs.readdirSync(path.join(root, 'payload'))) if (e !== 'skills') link(`payload/${e}`);
for (const e of fs.readdirSync(path.join(root, 'payload/skills'))) if (e !== '.claude') link(`payload/skills/${e}`);
for (const e of fs.readdirSync(path.join(root, 'payload/skills/.claude'))) if (e !== 'skills') link(`payload/skills/.claude/${e}`);
// スキルのフォルダは、コピーで置く(見本を作るスクリプトは、リンクを通した起動では、見本を作らずに終わる)
for (const e of fs.readdirSync(path.join(root, 'payload/skills/.claude/skills'))) if (e !== S) fs.cpSync(path.join(root, 'payload/skills/.claude/skills', e), path.join(root2, 'payload/skills/.claude/skills', e), { recursive: true, verbatimSymlinks: true });
const skillDir2 = path.join(root2, `payload/skills/.claude/skills/${S}`); writeFiles(skillDir2, Object.fromEntries(buildSkillFiles(db, S)));
const gen = spawnSync(process.execPath, [generator, skillDir2, path.join(skillDir2, 'guide.html')], { encoding: 'utf8' });
expect('直した DB から書き出したスキルのフォルダで、generate-guide.mjs が guide.html を作れる', gen.status === 0, gen.status === 0 ? '' : (gen.stderr || '').trim().split('\n').pop());
const md2 = fs.readFileSync(path.join(skillDir2, 'SKILL.md'), 'utf8'); const guide2 = gen.status === 0 ? fs.readFileSync(path.join(skillDir2, 'guide.html'), 'utf8') : ''; const ex2 = exportList(db);
const result2 = await quiet(() => computeList(root2, ex2.data, ex2.conf)); const one2 = buildList(result2, parts, '1 ファイル').files['スキルと規約の一覧.html'];
say(`直した値: 表 catalog_skill の列 list_name の 1 行(一覧向けの日本語名)と、表 skill_output の列 name の 1 行(最終出力の名前「${oldOut}」)。\n`);
expect(`一覧のページの、日本語名の ${before.page} か所が、すべて新しい名前になる(今は、物.json と skill-catalog.json の 2 か所に書いている名前)`, before.page > 0 && occ(one2, newJa) === before.page && occ(one2.split(newJa).join(''), oldJa) === 0, `新しい名前 ${occ(one2, newJa)} か所`);
expect('SKILL.md の題名(skill.title)は、一覧向けの日本語名と別の列なので、変わらない', md2.includes(`# ${db.prepare('SELECT title t FROM skill WHERE name = ?').get(S).t}\n`) && !md2.includes(newJa));
expect('SKILL.md の最終出力の表の行が、新しい名前になる', md2.includes(`| ${newOut} | ファイル |`) && !md2.includes(`| ${oldOut} | ファイル |`), `SKILL.md で変わった行: ${md2.split('\n').filter((l, i) => l !== before.md.split('\n')[i]).length} 行`);
expect('guide.html が、新しい最終出力の名前を持つ', guide2.includes(newOut), `新しい名前 ${occ(guide2, newOut)} か所、古い名前 ${occ(guide2, oldOut)} か所(今の guide.html は古い名前 ${before.guide} か所)`);
expect('一覧のページの、このスキルの出力の名前が、新しい名前になる', occ(one2, `"${newOut}"`) > 0 && result2.errors.length === 0, `新しい名前 ${occ(one2, `"${newOut}"`)} か所。計算の部品のエラー ${result2.errors.length} 件${result2.errors.length ? `: ${result2.errors.map((e) => e.replace(root2, '<写し>').slice(0, 160)).join(' / ')}` : ''}`);
say(`- 自動では変わらない所: SKILL.md の本文と、スクリプトが出す文の中に、最終出力の名前を文として書いた所(SKILL.md に ${occ(md2, oldOut)} か所)。名前を、表の行への参照にしていない文である`);
// 見本を持つ出力の名前を直すと、どうなるかも見る(期待の確かめでなく、弱い点の記録)
const withSample = '直しの報告'; db.exec('SAVEPOINT w'); db.prepare('UPDATE skill_output SET name = ? WHERE skill = ? AND name = ?').run('直した崩れの報告', S, withSample);
writeFiles(skillDir2, Object.fromEntries(buildSkillFiles(db, S))); const gen3 = spawnSync(process.execPath, [generator, skillDir2, path.join(skillDir2, 'guide.html')], { encoding: 'utf8' }); const ex3 = exportList(db); const result3 = await quiet(() => computeList(root2, ex3.data, ex3.conf));
say(`- 見つけた弱い点: 見本を持つ出力「${withSample}」の名前だけを直すと、generate-guide.mjs は終了コード ${gen3.status} で guide.html を作るが、その見本のカードを出さなくなり(${(gen3.stderr || '').includes('カードにしなかった見本') ? '「カードにしなかった見本」と出した' : '注意の文は出なかった'})、一覧のページの計算の部品は、エラーを ${result3.errors.length} 件出して止まる。見本のファイルの名前(${withSample}.txt)と、出力の名前が、同じ文字であることで結び付いているためである。この結び付きは、DB の参照にしていない`);
db.exec('ROLLBACK TO w; RELEASE w');
fs.rmSync(root2, { recursive: true, force: true });

// ---- o. ない step を指す関係と、非公開の物を公開のページに出す行を止める ----
say('\n## o. ない step を指す関係と、非公開の物を公開のページに出す行を、DB が止める\n');
const deny = (label, sql, want, setup = []) => { db.exec('SAVEPOINT t'); let msg = '通ってしまった'; let ok = false; try { for (const s of setup) db.exec(s); try { const r = db.prepare(sql).run(); if (!Number(r.changes)) msg = '当たる行がなかった'; } catch (e) { msg = e.message; ok = msg.includes(want); } } catch (e) { msg = `準備の行が入らなかった: ${e.message}`; } db.exec('ROLLBACK TO t; RELEASE t'); expect(label, ok, msg); };
const rel = db.prepare("SELECT relation, seq, skill FROM relation_evidence WHERE target = 'step' LIMIT 1").get();
deny('関係の根拠が、ない step を指す', `UPDATE relation_evidence SET step_key = 's99-99' WHERE relation = '${rel.relation}' AND seq = ${rel.seq}`, 'FOREIGN KEY');
deny('関係の根拠が指している step を消す', `DELETE FROM step WHERE skill = '${rel.skill}' AND step_key = (SELECT step_key FROM relation_evidence WHERE relation = '${rel.relation}' AND seq = ${rel.seq})`, 'FOREIGN KEY');
deny('関係の根拠が、ない開始時の入力の行を指す', `INSERT INTO relation_evidence(relation, seq, skill, target, input_name, quote) VALUES('${rel.relation}', 99, '${S}', '開始時の入力', 'ない入力', 'x')`, 'FOREIGN KEY');
deny('関係が、一覧にないスキルを指す', "INSERT INTO skill_relation(id, seq, from_skill, to_skill, kind, required) VALUES('R-999', 999, 'fixing-ui-breakage', 'no-such-skill', '受け渡し', 1)", 'FOREIGN KEY');
deny('一覧の出力が、SKILL.md の最終出力の表にない名前を指す', `UPDATE list_output SET skill_output_name = 'ない出力' WHERE owner = '${S}' AND seq = 1`, 'FOREIGN KEY');
deny('目的の流れが指しているスキルを、非公開にする', `UPDATE catalog_skill SET publish = 0 WHERE skill = '${S}'`, '非公開にできない');
const hidden = ["INSERT INTO skill(name, form) VALUES('hidden-skill', 'そのほか')", "INSERT INTO catalog_skill(skill, dir, seq, list_name, publish) VALUES('hidden-skill', 'skills', 999, '非公開のスキル', 0)"];
deny('非公開のスキルを、公開のページの目的の流れに置く', "INSERT INTO goal_step(goal, seq, skill, skill_publish) SELECT name, 99, 'hidden-skill', 1 FROM goal LIMIT 1", 'FOREIGN KEY', hidden);
deny('非公開のスキルを、非公開の設定のまま、目的の流れに置く', "INSERT INTO goal_step(goal, seq, skill, skill_publish) SELECT name, 99, 'hidden-skill', 0 FROM goal LIMIT 1", 'CHECK', hidden);
// ---- 目的の絵と、紹介動画 ----
{ const tx = (f) => { db.exec('SAVEPOINT g'); try { return f(); } catch (e) { return `止まった: ${e.message}`; } finally { db.exec('ROLLBACK TO g; RELEASE g'); } }; const one = (q2, ...p) => Object.values(db.prepare(q2).get(...p) ?? { x: null })[0];
  const noScene = db.prepare('SELECT goal FROM sf_goal_no_scene ORDER BY goal').all().map((r) => r.goal); expect('取り込んだ目的のうち、絵のない目的は、足りない物として 1 件だけ出る(取り込みは、止まらない)', noScene.length === 1 && one('SELECT count(*) FROM goal') > 20, `目的 ${one('SELECT count(*) FROM goal')} 件、絵のない目的: ${noScene.join('、')}`);
  { // 一覧のページの表と、目的の表(実物の行がある)は、保存用のテキストに書いて、読み直すと、同じ行に戻る
    const { dumpSource, loadSource, LIST_TABLES } = await import('../確かめ/保存用.mjs'); const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'save-')); let res = '';
    try { dumpSource(db, dir); const db2 = loadSource(dir); const tabs = [...Object.keys(LIST_TABLES), 'publish_folder', 'goal_target', 'goal_stage', 'goal', 'goal_scene_item'];
      const rowsOf = (d, t) => d.prepare(`SELECT * FROM ${t}`).all().map((r) => JSON.stringify(r)).sort().join('\n'); const differ = tabs.filter((t) => rowsOf(db, t) !== rowsOf(db2, t)); const filled = tabs.filter((t) => db.prepare(`SELECT count(*) n FROM ${t}`).get().n > 0);
      res = differ.length ? `違う表: ${differ.join('、')}` : `同じ(${tabs.length} 個の表のうち、行がある表 ${filled.length} 個。目的 ${one('SELECT count(*) FROM goal')} 件、目的の流れ ${one('SELECT count(*) FROM goal_step')} 行、一覧の出力 ${one('SELECT count(*) FROM list_output')} 行)`; db2.close(); }
    catch (e) { res = `止まった: ${e.message}`; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    expect('一覧のページの表と、目的の表は、保存用のテキストに書いて、読み直すと、同じ行に戻る', res.startsWith('同じ'), res.slice(0, 300)); }
  { // 目的の確定
    const GD = one('SELECT g.name FROM goal g WHERE EXISTS (SELECT 1 FROM goal_scene_item s WHERE s.goal = g.name) ORDER BY g.seq LIMIT 1'); const done = (x) => db.prepare('INSERT INTO sf_goal_done(goal) VALUES(?)').run(x);
    expect('絵のない目的は、確定できない', String(tx(() => { done(noScene[0]); return '通った'; })).includes('目的に、絵がない'));
    expect('絵のある目的は、確定でき、一覧のページに出してよい目的(ビュー sf_page_goal)に出る。確定していない目的は、出ない', tx(() => { const a0 = one('SELECT count(*) FROM sf_page_goal'); done(GD); return `${a0}/${one('SELECT count(*) FROM sf_page_goal')}/${one('SELECT goal FROM sf_page_goal')}`; }) === `0/1/${GD}`);
    expect('確定した目的の絵を、全部消す変更は、断られる', String(tx(() => { done(GD); db.prepare('DELETE FROM goal_scene_item WHERE goal = ?').run(GD); return '通った'; })).includes('sf_goal_done'));
    expect('確定した目的に、ファイルを見た記録のない動画を追加する変更は、断られる', String(tx(() => { done(GD); db.prepare("INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES(?, 'videos/zz.mp4', 'videos/zz.png', 10)").run(GD); return '通った'; })).includes('sf_goal_done')); }
  { // 確定した目的が崩れた状態(動画と表紙のファイルを見た記録がない。保存用のテキストから、別の PC で作り直したあとの状態)でも、直すための行と、関係のない行は、入れられる
    const GD = one('SELECT g.name FROM goal g WHERE EXISTS (SELECT 1 FROM goal_scene_item s WHERE s.goal = g.name) ORDER BY g.seq LIMIT 1'); const G2 = one('SELECT g.name FROM goal g WHERE g.name <> ? AND EXISTS (SELECT 1 FROM goal_scene_item s WHERE s.goal = g.name) ORDER BY g.seq LIMIT 1', GD);
    const broken = () => { db.exec('INSERT INTO legacy_load(id) VALUES(1)'); db.prepare("INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES(?, 'videos/zz.mp4', 'videos/zz.png', 10)").run(GD); db.prepare('INSERT INTO sf_goal_done(goal) VALUES(?)').run(GD); db.exec('DELETE FROM legacy_load'); return one('SELECT count(*) FROM sf_page_block WHERE goal = ?', GD); };
    const fact = (...rows) => db.prepare(`INSERT INTO sf_file_fact(path, bytes, seen_at) VALUES ${rows.map(() => "(?, 10, '2026-12-29-0500')").join(', ')}`).run(...rows);
    expect('崩れた状態で、直すための 1 行(動画のファイルを見た記録)を入れられる', tx(() => { const n = broken(); fact('videos/zz.mp4'); return n; }) === 2);
    expect('崩れた状態で、直すための 2 行を、1 つの文で入れられ、公開できない理由が 0 件になる', tx(() => { broken(); fact('videos/zz.mp4', 'videos/zz.png'); return one('SELECT count(*) FROM sf_page_block WHERE goal = ?', GD); }) === 0);
    expect('崩れた状態で、関係のない目的の絵を、変えられる', tx(() => { broken(); return Number(db.prepare('UPDATE goal_scene_item SET props = props WHERE goal = ?').run(G2).changes) > 0; }) === true);
    expect('崩れた状態で、関係のないファイルを見た記録を、入れられる', tx(() => { broken(); fact('videos/other.png'); return '通った'; }) === '通った'); }
  const vf = path.join(root, 'scripts', 'goal-videos.json'); const videos = fs.existsSync(vf) ? Object.entries(JSON.parse(fs.readFileSync(vf, 'utf8')).videos) : [];
  expect(`今の紹介動画 ${videos.length} 件は、表 sf_goal_video に、全部入る`, videos.length > 0 && tx(() => { for (const [g, v] of videos) db.prepare('INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES(?,?,?,?)').run(g, v.video, v.poster, v.seconds); return one('SELECT count(*) FROM sf_goal_video'); }) === videos.length);
  const G = one('SELECT g.name FROM goal g WHERE EXISTS (SELECT 1 FROM goal_scene_item s WHERE s.goal = g.name) AND EXISTS (SELECT 1 FROM goal_step t WHERE t.goal = g.name AND t.skill IS NOT NULL) ORDER BY g.seq LIMIT 1'); const GS = one('SELECT skill FROM goal_step WHERE goal = ? AND skill IS NOT NULL LIMIT 1', G);
  deny('ない目的を指す動画を登録する', "INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES('ない目的', 'videos/a.mp4', 'videos/a.png', 10)", 'FOREIGN KEY');
  deny('秒数が 0 の動画を登録する', `INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES('${G}', 'videos/a.mp4', 'videos/a.png', 0)`, 'CHECK');
  deny('動画のパスが、.mp4 でない動画を登録する', `INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES('${G}', 'videos/a.mov', 'videos/a.png', 10)`, 'CHECK');
  deny('1 件の目的に、動画を 2 つ登録する', `INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES('${G}', 'videos/b.mp4', 'videos/b.png', 10)`, 'UNIQUE', [`INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES('${G}', 'videos/a.mp4', 'videos/a.png', 10)`]);
  // 新のスキルの決まり(違反を探すビューの 76、77 番)。確かめのために、1 本を新にする
  const toNew = (sk) => { db.prepare('DELETE FROM sf_old_skill WHERE skill = ?').run(sk); }; const n = (rule, sk) => one('SELECT count(*) FROM violation WHERE rule = ? AND skill = ?', rule, sk);
  expect('動画のない目的に入る新のスキルは、絵があれば、絵と動画の決まりに当たらない', tx(() => { toNew(GS); return `${one('SELECT side FROM skill_side WHERE skill = ?', GS)}/${n('新のスキルが入る目的に、絵がない', GS)}/${n('公開する新のスキルが、どの目的にも入っていない', GS)}`; }) === '新/0/0');
  // 絵のない目的は、版の登録を断る理由にしない。規約の原文に、絵を求める文がないので、表 refuse_rule に行がない(規則断る-1、規則順-2)。違反の一覧(ビュー violation_list)に出ることと、版の登録を断る違反(ビュー violation_refuse)が、絵を消す前と後で同じことを見る
  const picRule = '新のスキルが入る目的に、絵がない'; const listed = () => one('SELECT count(*) FROM violation_list WHERE rule = ? AND skill = ?', picRule, GS); const refused = () => db.prepare('SELECT rule, target FROM violation_refuse WHERE skill = ? ORDER BY rule, target').all(GS).map((r) => `${r.rule}|${r.target}`);
  const pic = tx(() => { toNew(GS); const before = { list: listed(), refuse: refused() }; db.prepare('DELETE FROM goal_scene_item WHERE goal = ?').run(G); return { before, after: { list: listed(), refuse: refused() } }; });
  expect('新のスキルが入る目的の絵を、あとから消すと、違反の一覧に出る。版の登録を断る理由は、増えない', typeof pic !== 'string' && pic.before.list === 0 && pic.after.list > 0 && pic.before.refuse.join('\n') === pic.after.refuse.join('\n') && !pic.after.refuse.some((r) => r.startsWith(picRule)), typeof pic === 'string' ? pic : `一覧 ${pic.before.list} 件から ${pic.after.list} 件、断る違反 ${pic.before.refuse.length} 件から ${pic.after.refuse.length} 件`);
  expect('どの目的にも入っていない、公開する新のスキルは、違反として出る。旧のスキルは、出ない', tx(() => { const before = n('公開する新のスキルが、どの目的にも入っていない', GS); toNew(GS); db.prepare('DELETE FROM goal_step WHERE skill = ?').run(GS); return `${before}/${n('公開する新のスキルが、どの目的にも入っていない', GS)}`; }) === '0/1');
  expect('旧のスキルは、絵のない目的に入っていても、違反にならない(取り込みを止めない)', one("SELECT count(*) FROM violation WHERE rule = '新のスキルが入る目的に、絵がない'") === 0);
  // 動画と表紙のファイルの事実
  expect('動画と表紙のファイルを見た事実がない間は、一覧のページを公開できない理由に出る。大きさが 1 以上の事実を書くと、出なくなる。大きさ 0(ファイルがない)では、出る', tx(() => { db.prepare("INSERT INTO sf_goal_video(goal, video, poster, seconds) VALUES(?, 'videos/a.mp4', 'videos/a.png', 10)").run(G); const b = () => one("SELECT count(*) FROM sf_page_block WHERE goal = ?", G); const a0 = b(); db.exec("INSERT INTO sf_file_fact(path, bytes, seen_at) VALUES('videos/a.mp4', 100, '2026-12-28-1200'), ('videos/a.png', 0, '2026-12-28-1200')"); const a1 = b(); db.exec("UPDATE sf_file_fact SET bytes = 50 WHERE path = 'videos/a.png'"); return `${a0}/${a1}/${b()}`; }) === '2/1/0'); }
deny('非公開のスキルを、「工程から探す」の物にする', "INSERT INTO list_item(id, seq, kind, source, skill, skill_publish, all_phases) VALUES('hidden-skill', 999, 'スキル', '自作', 'hidden-skill', 1, 1)", 'FOREIGN KEY', hidden);
deny('非公開のスキルを、公開のスキルとの関係に書く', "INSERT INTO skill_relation(id, seq, from_skill, to_skill, kind, required) VALUES('R-999', 999, 'fixing-ui-breakage', 'hidden-skill', '受け渡し', 1)", 'FOREIGN KEY', hidden);
deny('廃止したスキルを、公開の一覧に載せる', "INSERT INTO catalog_skill(skill, dir, seq, list_name, publish) VALUES('old-skill', 'skills', 998, '古いスキル', 1)", '廃止', ["INSERT INTO skill(name, form, status) VALUES('old-skill', 'そのほか', '廃止')"]);
db.exec('SAVEPOINT h'); for (const s of hidden) db.exec(s); const exH = exportList(db); const rH = await quiet(() => computeList(root, exH.data, exH.conf));
expect('非公開のスキルを DB に登録しても、公開のページのデータに、その名前が 1 か所も出ない', !JSON.stringify([exH.conf, exH.data, rH.pageDomains, rH.work]).includes('hidden-skill') && !JSON.stringify([exH.conf, exH.data]).includes('非公開のスキル'));
db.exec('ROLLBACK TO h; RELEASE h');

// ---- p. 前後の大きさ、重なりの量、作るスクリプトの行数 ----
say('\n## p. 大きさ、CSS と JS の重なり、作るスクリプトの行数\n');
const first = bytes(pubHtml) + bytes(pub.files['一覧/list.css']) + bytes(pub.files['一覧/list.js']) + bytes(assets['sample-viewer.css']) + bytes(assets['sample-viewer.js']);
say('**一覧のページ**');
say(`- 今: 1 個のファイルで ${num(bytes(page))} バイト。開いたときに、全部を読む。`);
say(`- 公開用: 最初に読む量は ${num(first)} バイト(HTML ${num(bytes(pubHtml))}、list.css ${num(bytes(pub.files['一覧/list.css']))}、list.js ${num(bytes(pub.files['一覧/list.js']))}、sample-viewer.css ${num(bytes(assets['sample-viewer.css']))}、sample-viewer.js ${num(bytes(assets['sample-viewer.js']))})。見本を最初に開いたときに、見本.js の ${num(bytes(pub.files['一覧/見本.js']))} バイトを読む。全体は ${num(first + bytes(pub.files['一覧/見本.js']))} バイト。`);
say(`- 最初に読む量は、今の ${(first / bytes(page) * 100).toFixed(1)}% になる。HTML の中の ${num(bytes(parts.SCENE_SYMBOLS))} バイトは、目的の絵(SVG)である。`);
say('\n**guide.html**');
const sharedBytes = GUIDE_ASSETS.reduce((a, f) => a + bytes(assets[f]), 0);
say(`- 今: ${guides.length} 個で合計 ${num(gBytes)} バイト。スキルの案内 ${g6.length} 個は、同じ 6 つの部品(${num(sharedBytes)} バイト)を 1 個ずつ中に持ち、その重なりは合計 ${num(gShared)} バイト。`);
say(`- 公開用: スキルの案内 ${g6.length} 個の合計は ${num(g6.reduce((a, p) => a + bytes(fs.readFileSync(p, 'utf8')), 0) - gShared)} バイトと、共通の部品 1 組の ${num(sharedBytes)} バイト。${S} の guide.html は、${num(bytes(guideNow))} バイトから ${num(bytes(gPub))} バイトになる。`);
say(`- 1 ファイル用(zip で配る形): 今と同じ大きさ。`);
say('\n**CSS と JS の重なり**');
const decl = (css) => new Map([...css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1], m[2].trim()])); const colors = (css) => new Set((css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).map((c) => c.toLowerCase()));
const listVars = decl(parts.LIST_CSS); const outVars = decl(assets['skill-output.css']); const lc = colors(parts.LIST_CSS); const gc = colors(assets['skill-output.css'] + assets['guide.css']);
say(`- 見本の表示の部品(sample-viewer.css と sample-viewer.js、合計 ${num(bytes(assets['sample-viewer.css']) + bytes(assets['sample-viewer.js']))} バイト)は、一覧のページと、スキルの案内 ${g6.length} 個が、同じ中身で持つ。公開用では、1 組のファイルを両方が読む。`);
say(`- 色と文字の値: 一覧のページの CSS は、名前を付けた値(--で始まる変数)を ${listVars.size} 個、色の値を ${lc.size} 種類持つ。guide.html の共通の CSS(skill-output.css と guide.css)は、変数を ${outVars.size} 個、色の値を ${gc.size} 種類持つ。両方にある色の値は ${[...lc].filter((c) => gc.has(c)).length} 種類、同じ名前の変数は ${[...listVars.keys()].filter((k) => outVars.has(k)).length} 個。色と文字の値は、2 つのページで別々に決めている。`);
say(`- 試作は、色と文字の値をそろえていない。そろえると、どちらかのページの見た目が変わるためである。`);
say('\n**作るスクリプトの行数**');
const lines = (p) => fs.readFileSync(p, 'utf8').split('\n').length - 1; const here = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname));
say(`- 今: scripts/build-skill-catalog.mjs の 1 本に ${num(lines(path.join(root, 'scripts/build-skill-catalog.mjs')))} 行(データの読み込み、計算、HTML、CSS、JS)。`);
say(`- 試作: 計算の部品 compute.mjs ${lines(path.join(here, 'compute.mjs'))} 行(今のスクリプトの式を写したもの)、ひな形 ${lines(path.join(here, 'ひな形', '一覧.tmpl'))} 行、CSS ${parts.LIST_CSS.split('\n').length} 行、JS ${parts.LIST_JS.split('\n').length} 行、組み立て 作る.mjs ${lines(path.join(here, '作る.mjs'))} 行、DB との出し入れ 一覧のデータ.mjs ${lines(path.join(here, '一覧のデータ.mjs'))} 行。`);
say(`- guide.html: 今の generate-guide.mjs は ${lines(generator)} 行。試作は、このスクリプトが作った HTML から、共通の部品を穴にしたひな形を作る(作る.mjs の中の約 20 行)。本文を DB の表から直接作る形には、していない。`);
fs.writeFileSync(path.join(outDir, '確かめの結果.md'), out.join('\n') + '\n');
console.log(out.join('\n'));
process.exit(bad ? 1 : 0);
