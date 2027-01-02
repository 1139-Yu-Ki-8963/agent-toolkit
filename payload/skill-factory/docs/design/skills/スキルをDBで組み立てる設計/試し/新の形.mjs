#!/usr/bin/env node
// 目的: 配るスキルを、「配る md は SKILL.md だけ」の形で書き出す。zip(exportBundle)と、登録の入口の 配る書き出し/(writeShape。置き場.mjs の render が呼ぶ)が使う。リファレンス、合格の条件、手順の進め方、構成.md は、md のファイルにせず、スキルごとの 1 つのデータファイル(data.json)に入れる。
//       2 本以上のスキルが同じ中身で使うファイルは、zip の「共通」のフォルダに 1 つだけ置く。
// 引数: "<スキルのフォルダの写しが並ぶフォルダ>" "<書き出す先>" "<zip の名前>" "<スキルの名前>"...
//       --目的 "<目的の名前。全部のときは すべて>" "<一覧のデータを取り込んだ DB(置き場の skills.db)>" "<zip を書き出す先>" [--足りなくても作る]
//       --zip を確かめる "<zip のファイル>"(空の一時フォルダに広げて、中のファイルが指す先が、全部 zip の中にあるかを見る)
// 読むもの: 引数のフォルダか DB か zip、../schema.sql、共通のひな形/
// 書くもの: <書き出す先>/<スキル>/(SKILL.md、data.json、そのスキルだけのファイル)、<書き出す先>/共通/、<書き出す先>/<zip の名前>.案内.json、<書き出す先>/<zip の名前>.案内.html
//           --目的 のときは、<zip を書き出す先>/<zip の名前>.zip。中は <zip の名前>/ の下に、skills/(スキルと 共通/)、rules/(目的の規約)、LICENSE、NOTICE.md。入れる物は、DB のビュー bundle_item が決める
// 終了コード: 0 は書き出した(確かめは、全部ある)。1 は書き出せない(目的に要る物が DB にない zip は、作らない。確かめは、足りない物がある)。2 は引数の誤り
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { bundleGuideData, bundleGuideHtml, bundleGuideName } from './zipの案内.mjs';
import { DIR, ETC, FLOW_PATH, skillPlace, backSkills, buildSkillFiles, builtPaths, codeLines, commonUses, importSpecs, namedPaths, q, renderSkill, scriptFacts, sha, skillHash } from '../確かめ/lib.mjs'; import { openForms } from '../確かめ/文の形.mjs'; import { getFile, partOf, putFile, split } from '../確かめ/まとめ.mjs';

const HERE = path.join(DIR, '..', '試し'); const COMMON = '共通';
// md のファイルとして書き出さないもの。中身は、データファイルに入れる
export const dropped = (p) => p === 'SKILL.md' || /^references\/.*\.md$/.test(p) || p === 'assets/合格の条件.md' || /^assets\/手順の進め方\/.*\.md$/.test(p) || /^assets\/guide\//.test(p) || p === 'guide.html';
const isGuide = (p) => p === 'guide.html' || p === 'assets/guide/認定.json'; // スキルごとの案内と、その 3 つのマーク
const isDoc = (p) => /^references\/.*\.md$/.test(p);
// データファイルの 文書 に入れる md。リファレンスと、手順の進め方のフォルダの、表示の形(流れ.md は step の行になるので、文書にしない)
const inData = (p) => isDoc(p) || (/^assets\/手順の進め方\/.*\.md$/.test(p) && !p.endsWith('/流れ.md'));
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// スクリプト、SQL、JSON が動くときに読む文書と、読む側のパス。読むと決めるのは、次の 2 つだけ(コメントや、止まる文の中の名前は、読む形ではない)
//  (1) scripts/、assets/、references/ の md でないファイルの、引用符の中の全部がパスである字("X.md"、'references/X.md'、"../../../references/X.md")
//  (2) SKILL.md と流れ.md の `node …` のコマンドが、引数で渡す references/X.md
export function readDocs(files) {
  const docs = [...files.keys()].filter(isDoc); const out = new Map();
  const add = (d, by) => (out.get(d) ?? out.set(d, new Set()).get(d)).add(by);
  for (const [p, body] of files) {
    const text = Buffer.from(body).toString('utf8');
    if (p === 'SKILL.md' || p.endsWith('/流れ.md')) { for (const [, cmd] of text.matchAll(/`(node [^`\n]*)`/g)) for (const d of docs) if (new RegExp(`${escRe(d)}(?=["\\s]|$)`).test(cmd)) add(d, p); continue; }
    if (!/^(scripts|assets|references)\/.*\.(mjs|js|cjs|sql|json)$/.test(p) || p.startsWith('scripts/tests/')) continue;
    for (const d of docs) if (new RegExp(`(['"\`])(?:[^'"\`\\s]*/)?${escRe(path.posix.basename(d))}\\1`).test(text)) add(d, p);
  }
  return out;
}
// md の文書を、章に分ける。1 つの章は、見出しの行から、次の見出しの行の前まで
export function chapters(text) {
  const out = [{ 見出し: '', 深さ: 0, 行: [] }]; let fence = false;
  for (const line of text.replace(/\n$/, '').split('\n')) { if (/^\s*(```|~~~)/.test(line)) fence = !fence; const m = !fence && /^(#{1,6}) (.+?)\s*$/.exec(line); if (m) out.push({ 見出し: m[2], 深さ: m[1].length, 行: [line] }); else out.at(-1).行.push(line); }
  return out.filter((c) => c.見出し || c.行.some((l) => l.trim()));
}
// 短い SKILL.md に、スクリプトが動くときに読む所を残す。確かめる.mjs の ツール は、章「## 前提ツール」の表を読み、Windows の node を入れるコマンドの名前を本文の全体から探す。
// full は短くしない SKILL.md の文、short は短くした SKILL.md の文。最終出力の表と題名は、short に残っている
export function keepReadParts(full, short) {
  const lines = full.split('\n'); const from = lines.indexOf('## 前提ツール'); if (from < 0) return short;
  const next = lines.findIndex((l, i) => i > from && l.startsWith('## ')); const chapter = lines.slice(from, next < 0 ? lines.length : next);
  while (chapter.at(-1) === '') chapter.pop();
  const winget = /winget install (OpenJS\.NodeJS(?:\.LTS)?)/; const id = winget.exec(full)?.[1];
  if (id && winget.exec([short, ...chapter].join('\n'))?.[1] !== id) chapter.push('', `Windows で node を入れるコマンドは \`winget install ${id}\` である。`);
  const at = short.indexOf('\n## 始め方'); if (at < 0) throw new Error('短い SKILL.md に、章「## 始め方」がない');
  return `${short.slice(0, at)}\n${chapter.join('\n')}\n${short.slice(at)}`;
}
const write = (to, body) => { putFile(to, body); if (/(^|\/)scripts\/(tests\/)?[^/]+$/.test(to) || /\/共通\/[^/]+\.mjs$/.test(to)) fs.chmodSync(to, 0o755); };

// zip の 1 つを書き出す。db は、スキルを取り込んだ DB。戻り値は、数えた値
export function exportBundle(db, bundle, outDir) {
  // 読み直しか作り直しの途中を示す記録の行が残っている DB からは、zip を書き出さない(記録は、トリガーの一部を外す)
  if (db.prepare('SELECT 1 FROM legacy_load').get() || db.prepare('SELECT 1 FROM sf_fk_check_later').get()) throw new Error('読み直しか作り直し中の記録の行が残っているので、zip を書き出せない(表 legacy_load か sf_fk_check_later)');
  const skills = q(db, 'SELECT skill, why FROM bundle_skill_all WHERE bundle = ? ORDER BY skill', bundle); if (!skills.length) throw new Error(`zip ${bundle} に、スキルがない`);
  const back = new Set(backSkills(db)); const old = skills.filter((s) => back.has(s.skill)); if (old.length) throw new Error(`旧へ戻しているスキルは、zip に入れられない(zip は、新の中身から作る): ${old.map((s) => s.skill).join('、')}`);
  const nameOf = new Map(skills.map((s) => [s.skill, skillPlace(db, s.skill).name])); const twice = skills.filter((s) => skills.some((x) => x.skill !== s.skill && nameOf.get(x.skill) === nameOf.get(s.skill))); if (twice.length) throw new Error(`同じ名前のスキルは、1 つの zip に 2 本は入れられない: ${twice.map((s) => s.skill).join('、')}`);
  const common = new Map(q(db, 'SELECT path, hash FROM bundle_common_file WHERE bundle = ?', bundle).filter((r) => !dropped(r.path)).map((r) => [r.path, r.hash]));
  const sharedDocs = new Map(q(db, 'SELECT path, hash FROM bundle_common_file WHERE bundle = ?', bundle).filter((r) => inData(r.path)).map((r) => [r.path, r.hash]));
  // 共通のフォルダに置くファイルは、ビュー bundle_common_put が決める
  const put = new Set(q(db, 'SELECT path FROM bundle_common_put WHERE bundle = ?', bundle).map((r) => r.path));
  const stat = writeShape(db, skills.map((s) => s.skill), outDir, { name: bundle, common, sharedDocs, put });
  // zip ごとの案内。データ(使う順、スキルごとの説明、3 つのマーク)は、ビュー bundle_guide_data が作り、HTML は、そのデータとひな形だけから作る
  const guide = bundleGuideData(db, bundle); const guideText = JSON.stringify(JSON.parse(guide), null, 1) + '\n'; write(path.join(outDir, `${bundle}.案内.json`), guideText); write(path.join(outDir, bundleGuideName(bundle)), bundleGuideHtml(guide));
  stat.guideHash = crypto.createHash('sha256').update(guideText).digest('hex').slice(0, 12); return stat;
}

// 渡されたスキルを、「配る md は SKILL.md だけ」の形で書き出す。zip(exportBundle)と、登録の入口の 配る書き出し/(置き場.mjs)が、同じこの関数を使う。
// opt.name は、共通の版の一覧(共通/一覧/<name>.json)の名前。opt.common と opt.sharedDocs は、2 本以上のスキルが同じ中身で持つファイル(パス → 中身の値。共通のフォルダに 1 つだけ置く)。
// opt.put は、共通のフォルダに置くファイルのパス(zip のとき。ビュー bundle_common_put の答え)。渡すと、これだけで決め、文の中のパスは変えない。渡さないと、配る共通のファイル(ビュー sf_common_dist)の全部を置き、references の md だけを、次の決まりで選ぶ。
// opt.keepShared(パス)は、共通の references の md を、ファイルとして残すか。省くと、動くときに読む所がある md だけを残し(readDocs と同じ決まり)、残さない md を指す文は「データファイルの文書「<パス>」」に変えて、中身を 文書.json に入れる。opt.keepGuide(スキル)は、スキルごとの案内(guide.html と 認定.json)を残すか
export function writeShape(db, skills, outDir, { name, common = new Map(), sharedDocs = new Map(), put = null, keepShared, keepGuide = () => false }) {
  const stat = { skills: [], commonFiles: 0, ownCopies: [], staleScripts: [], staleLines: [], flowGaps: [], keptDocs: [] }; const manifest = {}; const docsOut = {};
  // 共通のファイル(テストと、配らない種類を除く。ビュー sf_common_dist)を、共通のフォルダに 1 つだけ書く
  const shared = q(db, 'SELECT f.path, c.body FROM sf_common_dist f JOIN content_body c ON c.hash = f.hash ORDER BY f.path');
  const bodies = new Map(skills.map((s) => [s, new Map(buildSkillFiles(db, s))])); const sharedBody = new Map(shared.map((c) => [c.path, Buffer.from(c.body)]));
  // 残す共通の md。null は、文の中のパスを変えない(zip の形)
  const readShared = put || keepShared ? null : new Set([sharedBody, ...bodies.values()].flatMap((m) => [...readDocs(new Map([...m, ...[...sharedBody].filter(([p]) => isDoc(p))])).keys()]).filter((p) => sharedBody.has(p)));
  const uses0 = commonUses(db); const placed = put ? (p) => put.has(p) : (p) => !isDoc(p) || (keepShared ?? ((x) => readShared.has(x)))(p);
  for (const c of shared) { if (!placed(c.path)) continue;
    write(path.join(outDir, COMMON, c.path), Buffer.from(c.body)); manifest[c.path] = sha(Buffer.from(c.body)); } // 版の違いを見つけるために、一覧にも入れる
  const sharedPaths = new Set(shared.map((c) => c.path)); const nameOf = new Map(skills.map((s) => [s, skillPlace(db, s).name])); // フォルダの名前は、書き出す名前(置き場を付けない名前)
  for (const skill of skills) {
    // zip に入れるのは、配るファイル(ビュー sf_dist_file)だけ。テストは、DB に持ち、zip に入れない。中身の値は、全部のファイルから計算する(DB の版と同じ値にする)
    if (db.prepare('SELECT form FROM skill WHERE name = ?').get(skill).form === ETC) { // 決まった形でないスキルは、文の行を持たないので、ファイルのまま置く
      for (const { path: p } of q(db, 'SELECT path FROM sf_dist_file WHERE skill = ?', skill)) if (bodies.get(skill).has(p)) { write(path.join(outDir, nameOf.get(skill), p), bodies.get(skill).get(p)); if (p.endsWith('.md') && p !== 'SKILL.md') stat.keptDocs.push(`${skill}/${p}`); } continue; }
    const all = bodies.get(skill); const dist = new Set(q(db, 'SELECT path FROM sf_dist_file WHERE skill = ?', skill).map((x) => x.path)); const files = new Map([...all].filter(([p]) => dist.has(p))); const hashOf = new Map(q(db, 'SELECT f.path, c.hash FROM skill_file f JOIN component c ON c.name = f.component WHERE f.skill = ?', skill).map((r) => [r.path, r.hash]));
    const inCommon = (p) => common.has(p) && common.get(p) === hashOf.get(p);
    const read = readDocs(files); // zip に残す文書
    // そのスキルだけのスクリプトが import する共通のファイルは、そのスキルのフォルダにも写しを置く(import の文を書き換えないため)
    const own = new Set();
    // 写しを置いたファイルが import する共通のファイルも、写しを置く(増えなくなるまで、くり返す)
    for (let grew = common.size > 0; grew;) { grew = false; for (const [p, body] of files) if (/^scripts\/.*\.(mjs|js)$/.test(p) && (!inCommon(p) || own.has(p))) for (const t of scriptFacts(p, Buffer.from(body).toString('utf8')).imports) if (inCommon(t) && !own.has(t)) { own.add(t); grew = true; } }
    const place = (p) => (inCommon(p) && !own.has(p) ? `../${COMMON}/${p}` : p);
    // step のスクリプトの欄は、スキルのフォルダにないスクリプトを、共通のフォルダのパスで書く(そのまま実行しても、ファイルがある)
    const scriptPlace = (p) => (!files.has(p) && sharedPaths.has(p) ? `../${COMMON}/${p}` : place(p));
    const mapPath = (p) => (read.has(p) ? p : p === FLOW_PATH ? 'データファイルの step のうち、実行が「スクリプト」の行' : dropped(p) ? `データファイルの文書「${p}」` : place(p));
    // ファイルとして残さない共通の md を指す道を、データファイルの文書の名前に変える。変えた文書は、データファイルにも入れる
    const named = new Set(); const mapText = (t) => (!readShared || typeof t !== 'string' ? t : t.replace(/(?:<SKILL\.md があるフォルダ>\/)?(?:\.\.\/)*共通\/(references\/[^\s`"「」、。]+\.md)/g, (m, p) => { if (!sharedBody.has(p) || readShared.has(p)) return m; named.add(p); return `データファイルの文書「${p}」`; }).replaceAll('<SKILL.md があるフォルダ>/データファイルの文書「', 'データファイルの文書「'));
    const mapAll = (v) => (Array.isArray(v) ? v.map(mapAll) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapAll(x)])) : mapText(v));
    const start = ['## 始め方', '', '- 手順、合格の条件、判断の基準は、データファイル `data.json` にある。step の番号を渡すと、その step に要る文だけが出る。',
      `- 最初に、\`node "<SKILL.md があるフォルダ>/../${COMMON}/step.mjs" "<SKILL.md があるフォルダ>/data.json" すべて\` を実行して、どの step でも使う文を読む。`,
      `- 次に、\`node "<SKILL.md があるフォルダ>/../${COMMON}/step.mjs" "<SKILL.md があるフォルダ>/data.json" <step の番号>\` を、最初の step の番号で実行し、出た手順のとおりに進める。次の step の番号は、出た手順の行き先に従う。`,
      `- step の一覧は、\`node "<SKILL.md があるフォルダ>/../${COMMON}/step.mjs" "<SKILL.md があるフォルダ>/data.json" 一覧\` で出す。`,
      ...(readShared ? [`- 文の中の「データファイルの文書「<パス>」」と、\`references/<名前>.md\` は、データファイルの中の文書である。\`node "<SKILL.md があるフォルダ>/../${COMMON}/step.mjs" "<SKILL.md があるフォルダ>/data.json" <step の番号> --章 "references/<名前>.md#<章の見出し>"\` で読む(文書の全部を読むときは、# と章の見出しを書かない)。`] : [])];
    const r = renderSkill(db, skill, { short: true, mapPath, start, skip: ['使い方の例'] }); const P = r.parts;
    const skillMd = mapText(keepReadParts(renderSkill(db, skill, { mapPath }).skillMd, r.skillMd));
    // step が読む文書の章(表 skill_reference と reference_use)
    const refRows = q(db, 'SELECT seq, path, chapter, chapter_kind, steps FROM skill_reference WHERE skill = ? ORDER BY seq', skill); const uses = Map.groupBy(q(db, 'SELECT seq, step_key FROM reference_use WHERE skill = ?', skill), (u) => u.step_key);
    const refOf = (x) => ({ 文書: x.path, 章: /^なし/.test(x.chapter) ? null : x.chapter, 種類: x.chapter_kind }); const bySeq = new Map(refRows.map((x) => [x.seq, x]));
    const scripts = Map.groupBy(q(db, 'SELECT path, step_key FROM script_use WHERE skill = ? ORDER BY path', skill), (u) => u.step_key);
    const docs = {}; for (const [p, body] of files) if (inData(p)) { if (sharedDocs.has(p) && sharedDocs.get(p) === hashOf.get(p)) { docs[p] = { 共通: true }; docsOut[p] = { 章: chapters(Buffer.from(body).toString('utf8')) }; } else docs[p] = { 章: chapters(Buffer.from(body).toString('utf8')) }; }
    // 手順が読む文書が、スキルのフォルダになく、共通のフォルダにだけあるときは、共通の文書として入れる
    for (const { path: p } of refRows) if (!docs[p] && !files.has(p) && sharedPaths.has(p)) { docs[p] = { 共通: true }; docsOut[p] = { 章: chapters(Buffer.from(shared.find((c) => c.path === p).body).toString('utf8')) }; }
    const phaseNo = new Map(P.phases.map((ph) => [ph.key, ph.no]));
    const data = mapAll({ スキル: nameOf.get(skill), 中身の値: skillHash(db, skill, all, uses0.get(skill) ?? []), phase: P.phases.map((ph) => ({ 番号: ph.no, 名前: ph.name, 合格の条件: ph.conds })),
      step: P.steps.map((st) => ({ 番号: st.number, 名前: st.name, 種別: st.kind, phase: phaseNo.get(st.phase_key), 実行: st.place === '流れ.md' ? 'スクリプト' : 'AI', 手順: st.body.flatMap((l) => String(l).split('\n')),
        文書: (uses.get(st.key) ?? []).map((u) => refOf(bySeq.get(u.seq))), スクリプト: [...new Set((scripts.get(st.key) ?? []).map((u) => scriptPlace(u.path)))] })),
      全体の文書: refRows.filter((x) => x.steps === 'すべて').map(refOf), 使い方の例: P.text('使い方の例'), ツール: P.tools,
      中間成果物: q(db, 'SELECT name, place, made_in, removed_in FROM skill_artifact WHERE skill = ? ORDER BY seq', skill).map((x) => ({ 名前: x.name, 置き場: P.un(x.place), 作る: P.un(x.made_in), 消す: P.un(x.removed_in) })) });
    for (const p of named) if (!docs[p]) { docs[p] = { 共通: true }; docsOut[p] = { 章: chapters(sharedBody.get(p).toString('utf8')) }; }
    data.文書 = docs;
    write(path.join(outDir, nameOf.get(skill), 'SKILL.md'), skillMd); write(path.join(outDir, nameOf.get(skill), 'data.json'), JSON.stringify(data, null, 1) + '\n');
    // 読む所がある文書は、スキルのフォルダに置く。読む側が共通のフォルダにあるときは、読む側の位置から探せるように、共通のフォルダにも置く
    let ownN = 0;
    for (const [p, by] of read) { const body = files.get(p); write(path.join(outDir, nameOf.get(skill), p), body); ownN++; stat.keptDocs.push(`${skill}/${p}`);
      if (![...by].some(inCommon)) continue;
      const to = path.join(outDir, COMMON, p); if (fs.existsSync(to) && !fs.readFileSync(to).equals(Buffer.from(body))) throw new Error(`共通のフォルダの ${p} が、スキルの間で違う(${skill})`);
      write(to, body); manifest[p] = sha(Buffer.from(body)); }
    for (const [p, body] of files) { if (dropped(p) && !(keepGuide(skill) && isGuide(p))) continue;
      if (inCommon(p)) { write(path.join(outDir, COMMON, p), body); manifest[p] = sha(Buffer.from(body)); if (!own.has(p)) continue; stat.ownCopies.push(`${skill}/${p}`); }
      write(path.join(outDir, nameOf.get(skill), p), body); ownN++;
      // なくなる md を読むスクリプトは、新を作るときに直す
      if (/^scripts\//.test(p) && /合格の条件\.md|流れ\.md|構成\.md|references\/[^'"`\s]*\.md/.test(Buffer.from(body).toString('utf8'))) stat.staleScripts.push(`${skill}/${p}`); }
    for (const st of data.step) for (const l of st.手順) if (/データファイルの文書「/.test(l)) stat.staleLines.push(`${skill} step ${st.番号}`);
    // 手順の進め方のスクリプト(next.mjs)が持つ step の番号と、DB の「スクリプトが行う step」が同じかを確かめる
    const next = files.get('scripts/next.mjs'); if (next) { const inScript = new Set([...Buffer.from(next).toString('utf8').matchAll(/^\s+'(\d+-\d+)'\s*:/gm)].map((m) => m[1])); const inDb = new Set(data.step.filter((s) => s.実行 === 'スクリプト').map((s) => s.番号));
      for (const n of inDb) if (!inScript.has(n)) stat.flowGaps.push(`${skill}: step ${n} が、next.mjs にない`); for (const n of inScript) if (!inDb.has(n)) stat.flowGaps.push(`${skill}: next.mjs の step ${n} が、DB にない`); }
    stat.skills.push({ skill, steps: data.step.length, flowSteps: data.step.filter((s) => s.実行 === 'スクリプト').length, ownFiles: ownN, mdBefore: [...files.keys()].filter((p) => p.endsWith('.md')).length, skillMdLines: skillMd.split('\n').length });
  }
  for (const f of ['step.mjs', '確かめる.mjs']) { const body = fs.readFileSync(path.join(HERE, '共通のひな形', f)); write(path.join(outDir, COMMON, f), body); manifest[f] = sha(body); }
  if (Object.keys(docsOut).length) { const have = path.join(outDir, COMMON, '文書.json'); const merged = { ...(fs.existsSync(have) ? JSON.parse(fs.readFileSync(have, 'utf8')) : {}), ...docsOut }; write(have, JSON.stringify(merged, null, 1) + '\n'); }
  // まとめ.sql の中の決まりは、ファイルとしては まとめ.sql 1 本なので、一覧には、書いた まとめ.sql の中身の値を入れる(共通のひな形/確かめる.mjs は、ファイルごとに比べる)
  for (const p of Object.keys(manifest)) { const m = partOf(p); if (!m) continue; delete manifest[p]; manifest[m.file] ??= sha(fs.readFileSync(path.join(outDir, COMMON, m.file))); }
  write(path.join(outDir, COMMON, '一覧', `${name}.json`), JSON.stringify({ zip: name, ファイル: Object.fromEntries(Object.entries(manifest).sort()) }, null, 1) + '\n');
  stat.commonFiles = Object.keys(manifest).length; return stat;
}

// ---- 目的を 1 つ選んで、その目的で使う物を全部入れた .zip を作る(要件 F6)。何を入れるかは、ビュー bundle_item と bundle_missing だけが決める ----
const walk = (dir, rel = '') => (fs.existsSync(dir) ? fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => { const p = rel ? `${rel}/${e.name}` : e.name; return e.isDirectory() ? walk(dir, p) : [p]; }) : []);
const listName = (bundle) => `${bundle}.入れた物.json`;
// ファイルがあるか。一覧の「…/まとめ.sql/<名前>.sql」は、書き出すと まとめ.sql 1 本の中の決まり 1 つになる
const there = (p) => (partOf(p) ? getFile(p) !== null : fs.existsSync(p));
// 目的の zip の中身を、フォルダ dir に並べる。戻り値は、数えた値と、入れられない物
export function exportGoal(db, goal, dir) {
  const bundle = db.prepare('SELECT name FROM bundle WHERE goal = ?').get(goal)?.name; if (!bundle) throw new Error(`目的「${goal}」の zip が、表 bundle にない`);
  const items = q(db, 'SELECT kind, owner, path FROM bundle_item WHERE bundle = ? ORDER BY path', bundle); const missing = q(db, 'SELECT kind, name, why FROM bundle_missing WHERE bundle = ? ORDER BY kind, name', bundle);
  const skillsDir = path.join(dir, 'skills'); const hasSkill = items.some((x) => x.path.startsWith('skills/')); const guides = [`${bundle}.案内.json`, bundleGuideName(bundle)];
  if (hasSkill) { exportBundle(db, bundle, skillsDir); for (const g of guides) fs.renameSync(path.join(skillsDir, g), path.join(dir, g)); }
  else { const g = bundleGuideData(db, bundle); write(path.join(dir, guides[0]), JSON.stringify(JSON.parse(g), null, 1) + '\n'); write(path.join(dir, guides[1]), bundleGuideHtml(g)); }
  for (const f of q(db, 'SELECT f.path, f.body FROM pack_file f JOIN bundle_item i ON i.path = f.path WHERE i.bundle = ?', bundle)) write(path.join(dir, f.path), f.body);
  // 一覧の全部が、書き出した中にあるかを見る。スキルのファイルは、共通のフォルダに 1 つだけ置いた物と、データファイルに入れた文書を含む。認定.json は、マークが 3 つとも未確認のとき、ファイルにならない
  const lost = items.filter((x) => { const p = x.owner && x.path.startsWith('skills/') ? x.path.slice(`skills/${skillPlace(db, x.owner).name}/`.length) : null; return !there(path.join(dir, x.path)) && !(p && (dropped(p) || there(path.join(skillsDir, COMMON, p)))); });
  if (lost.length) throw new Error(`一覧(ビュー bundle_item)の ${lost.length} 個が、書き出した中にない: ${lost.slice(0, 5).map((x) => x.path).join('、')}`);
  const files = walk(dir).sort(); const count = {}; for (const x of items) count[x.kind] = (count[x.kind] ?? 0) + 1;
  write(path.join(dir, listName(bundle)), JSON.stringify({ zip: bundle, 目的: goal, 入れられない物: missing.map((m) => ({ 種類: m.kind, 名前: m.name, 理由: m.why })), ファイル: files }, null, 1) + '\n');
  return { goal, bundle, count, files: files.length + 1, skills: [...new Set(items.filter((x) => /のスキル$/.test(x.kind)).map((x) => x.owner))], rules: [...new Set(items.filter((x) => x.kind === '規約').map((x) => x.owner))], missing };
}
// zip の書き方と読み方。同じ中身からは、同じ字の zip になる(公開版の scripts/build-downloads.mjs と同じ形。名前は UTF-8)
export function zipBytes(files) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; const locals = []; const centrals = []; let offset = 0;
  for (const [rel, { body, mode }] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const name = Buffer.from(rel.normalize('NFC')); const data = zlib.deflateRawSync(body, { level: 9 }); const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(DATE, 8);
    head.writeUInt32LE(zlib.crc32(body), 10); head.writeUInt32LE(data.length, 14); head.writeUInt32LE(body.length, 18); head.writeUInt16LE(name.length, 22);
    const central = Buffer.alloc(14); central.writeUInt32LE((0o100000 | mode) * 0x10000, 6); central.writeUInt32LE(offset, 10);
    locals.push(Buffer.from('PK\x03\x04'), head, name, data); centrals.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 3]), head, central, name); offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(centrals); const end = Buffer.alloc(22); end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}
export function unzipTo(bytes, dir) {
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06')); if (end < 0) throw new Error('zip のファイルでない'); let at = bytes.readUInt32LE(end + 16); const n = bytes.readUInt16LE(end + 10);
  for (let i = 0; i < n; i++) { const [size, len, extra, note, from] = [bytes.readUInt32LE(at + 20), bytes.readUInt16LE(at + 28), bytes.readUInt16LE(at + 30), bytes.readUInt16LE(at + 32), bytes.readUInt32LE(at + 42)];
    const name = bytes.subarray(at + 46, at + 46 + len).toString('utf8'); const data = from + 30 + bytes.readUInt16LE(from + 26) + bytes.readUInt16LE(from + 28); const to = path.join(dir, name);
    if (path.relative(dir, to).startsWith('..')) throw new Error(`zip の外を指す名前: ${name}`); const body = zlib.inflateRawSync(bytes.subarray(data, data + size)); if (zlib.crc32(body) !== bytes.readUInt32LE(at + 16)) throw new Error(`中身が壊れている: ${name}`);
    write(to, body); at += 46 + len + extra + note; }
  return n;
}
// 広げた zip(<zip の名前>/ のフォルダ)の中のファイルが指す先を、中身から拾い直し、zip の中にない物を返す。DB と、書き出しの記録には頼らない。
// 数える先: スクリプトの import、文とスクリプトの「<SKILL.md があるフォルダ>/…」「共通/…」、md のリンク、step のスクリプトと文書、フォルダの名前で始まるパスと、名前を組み立てて読むパス。
// 最後の 2 つは、作業のフォルダのファイルや、説明の中の例も拾うので、元のファイルにある物だけを足りない物とし(source(持ち主, パス) が真か、入れた物の一覧にある)、ほかは unknown に出す。見本(samples/)の中の字は、出力の例なので見ない
export function zipGaps(dir, source = () => false) {
  const root = path.join(dir, 'skills'); const all = walk(dir); const have = new Set(all.flatMap((p) => p.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')))); for (const p of all) if (path.basename(p) === 'まとめ.sql') for (const [n] of split(fs.readFileSync(path.join(dir, p), 'utf8'), p)) have.add(`${p}/${n}`); /* まとめ.sql の中の決まり 1 つずつも、指す先になる */ const lost = new Map(); const unknown = new Map(); const undist = new Map(); let refs = 0;
  const listAt = all.find((p) => /^[^/]+\.入れた物\.json$/.test(p)); const list = new Set(listAt ? JSON.parse(fs.readFileSync(path.join(dir, listAt), 'utf8')).ファイル : []); const put = (m, k, by) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(by);
  if (!listAt) put(lost, '入れた物の一覧(<zip の名前>.入れた物.json)', 'zip'); for (const p of list) if (!have.has(p)) put(lost, p, '入れた物の一覧');
  const names = fs.existsSync(root) ? fs.readdirSync(root).filter((n) => fs.statSync(path.join(root, n)).isDirectory()) : []; const docs = new Map(); const flow = new Set(); const readData = (p) => (have.has(p) ? JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8')) : {});
  const shared = readData(`skills/${COMMON}/文書.json`); for (const n of names) { const d = n === COMMON ? {} : readData(`skills/${n}/data.json`); docs.set(n, d.文書 ?? {}); if ((d.step ?? []).some((s) => s.実行 === 'スクリプト')) flow.add(n); }
  const inDoc = (o, p) => { const d = docs.get(o)?.[p]; return Boolean(d && (!d.共通 || shared[p])) || (o === COMMON && Boolean(shared[p])); }; const owners = (o) => (o === COMMON ? [COMMON, ...names.filter((n) => n !== COMMON)] : [o, COMMON]);
  const found = (o, p) => owners(o).some((x) => have.has(`skills/${x}/${p}`) || inDoc(x, p) || (p === FLOW_PATH && flow.has(x))); const skip = (p) => /(^|\/)(node_modules|\.tools)(\/|$)/.test(p) || /[<>{}$*…⟦]/.test(p);
  const texts = new Map(all.filter((p) => /^skills\/.*\.(mjs|cjs|js|sql|json|md|html|css)$/.test(p) && !/^skills\/[^/]+\/samples\//.test(p)).map((p) => [p.slice(7), fs.readFileSync(path.join(dir, p), 'utf8')]));
  const common = new Set(all.filter((p) => p.startsWith(`skills/${COMMON}/`)).map((p) => p.slice(`skills/${COMMON}/`.length))); const codeOf = (rel) => (texts.has(rel) ? codeLines(rel, texts.get(rel)) : '');
  for (const [rel, text] of texts) {
    const o = rel.slice(0, rel.indexOf('/')); const p0 = rel.slice(o.length + 1); if (/^一覧\//.test(p0) || p0 === 'assets/guide/認定.json') continue; let code = codeOf(rel);
    const sure = (p, why) => { if (o === COMMON) { maybe(p, why); return; } p = path.posix.normalize(p); // 共通のスクリプトの中の字は、この zip にないスキルのための物もある
      if (skip(p)) return; refs++; if (!found(o, p)) put(lost, `${o === COMMON ? COMMON : `${o} か ${COMMON}`} の ${p}`, `${rel}(${why})`); };
    const maybe = (p, why, base = o) => { p = path.posix.normalize(p).replace(/\/$/, ''); if (skip(p) || p.startsWith('..')) return; refs++; if (found(base, p)) return; const from = owners(base);
      if (/(^|\/)tests\/|^scripts\/make-sample\.mjs$|^assets\/guide\//.test(p)) { put(undist, p, rel); return; } put(from.some((x) => list.has(`skills/${x}/${p}`) || source(x, p)) ? lost : unknown, `${o === COMMON ? COMMON : `${o} か ${COMMON}`} の ${p}`, `${rel}(${why})`); };
    if (/\.(mjs|cjs|js)$/.test(rel)) for (const s of importSpecs(rel, text)) if (/^\.{1,2}\//.test(s)) { const t = path.posix.normalize(path.posix.join(path.posix.dirname(rel), s)); if (skip(t)) continue; refs++; if (!['', '.js', '.mjs', '/index.js'].some((x) => have.has(`skills/${t}${x}`))) put(lost, t, `${rel}(import)`); }
    for (const m of code.matchAll(/データファイルの文書「([^」\n]+)」/g)) { refs++; if (!inDoc(o, m[1])) put(lost, `${o} のデータファイルの文書 ${m[1]}`, rel); } code = code.replace(/データファイルの文書「[^」\n]+」/g, '(文書)');
    for (const m of code.matchAll(/<SKILL\.md があるフォルダ>\/((?:[^"'`\\\n<>\s|、。)」]+\/)*[^"'`\\\n<>\s|、。)」/]+\.[A-Za-z0-9]+)/g)) if (!m[1].startsWith('../')) sure(m[1], 'スキルのフォルダのパス'); else { const t = path.posix.normalize(path.posix.join(o, m[1])); if (skip(t)) continue; refs++; if (!have.has(`skills/${t}`)) put(lost, t, `${rel}(スキルのフォルダのパス)`); }
    if (p0.endsWith('.md')) for (const m of text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)(?:#[^)]*)?\)/g)) maybe(path.posix.join(path.posix.dirname(p0), decodeURIComponent(m[1])), 'リンク');
    for (const m of code.matchAll(/共通\/((?:scripts|references|assets)\/[^\s'"`)<>|、。,;:」)\\]+\.[A-Za-z0-9]+)/g)) maybe(m[1], '共通のパス', COMMON);
    for (const m of code.matchAll(/(?<![\w/.-])((?:references|scripts|assets|samples)\/[^\s'"`)<>|、。,;:」)\\]+\.[A-Za-z0-9]+)/g)) maybe(m[1], 'パスの字');
    for (const t of [...builtPaths(rel, text), ...namedPaths(rel, code, codeOf, common)]) maybe(t.slice(t.indexOf('/') + 1), '組み立てて読むパス', t.slice(0, t.indexOf('/')));
    if (p0 === 'data.json') { const d = JSON.parse(text); for (const [p, x] of Object.entries(d.文書 ?? {})) { refs++; if (x.共通 && !shared[p]) put(lost, `${COMMON}/文書.json の ${p}`, `${rel}(文書)`); }
      for (const st of d.step ?? []) { for (const s of st.スクリプト) { refs++; if (!have.has(path.posix.normalize(`skills/${o}/${s}`)) && !found(o, s)) put(lost, `${o} の ${s}`, `${rel}(step ${st.番号} のスクリプト)`); } for (const x of st.文書) { refs++; if (!inDoc(o, x.文書) && !found(o, x.文書)) put(lost, `${o} の ${x.文書}`, `${rel}(step ${st.番号} の文書)`); } } }
  }
  // 規約の md のリンク
  for (const p of all.filter((x) => /^rules\/.*\.md$/.test(x))) for (const m of fs.readFileSync(path.join(dir, p), 'utf8').replace(/```[\s\S]*?```/g, '').matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)(?:#[^)]*)?\)/g)) { const t = path.posix.normalize(path.posix.join(path.posix.dirname(p), decodeURIComponent(m[1]))); if (skip(t)) continue; refs++; if (!have.has(t)) put(unknown, t, `${p}(規約のリンク)`); }
  const rows = (m) => [...m].map(([to, by]) => ({ to, by: [...by] })).sort((a, b) => (a.to < b.to ? -1 : 1)); return { files: all.length, refs, lost: rows(lost), unknown: rows(unknown), undist: rows(undist) };
}
// 目的の .zip を作る。フォルダに並べてから 1 つのファイルにし、空のフォルダに広げ直して、指す先が全部あるかを見る。partial は、入れられない物があっても作るか
export function writeGoalZip(db, goal, outDir, { partial = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'goal-zip-')); const has = db.prepare('SELECT 1 FROM sf_file_of WHERE path = ?2 AND ((?1 = \'共通\' AND common = 1) OR (skill = ?1 AND common = 0)) LIMIT 1');
  try {
    const at = path.join(tmp, '並べた物'); const s = exportGoal(db, goal, at); const need = s.missing.filter((m) => m.kind !== '自作でない物');
    const bytes = zipBytes(new Map(walk(at).map((p) => [`${s.bundle}/${p}`, { body: fs.readFileSync(path.join(at, p)), mode: fs.statSync(path.join(at, p)).mode & 0o777 }])));
    const back = path.join(tmp, '広げた物'); s.entries = unzipTo(bytes, back); const keyOf = new Map(s.skills.map((n) => [skillPlace(db, n).name, n])); // フォルダの名前(書き出す名前)から、DB のスキルの名前へ
    const g = zipGaps(path.join(back, s.bundle), (o, p) => Boolean(has.get(keyOf.get(o) ?? o, p))); s.refs = g.refs; s.lost = g.lost; s.unknown = g.unknown.length; s.bytes = bytes.length;
    s.made = partial || (!need.length && !g.lost.length); if (s.made) write(path.join(outDir, `${s.bundle}.zip`), bytes); return s;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(HERE, '新の形.mjs') && process.argv[2] === '--zip を確かめる') {
  const [file] = process.argv.slice(3); if (!file || !fs.existsSync(file)) { console.error('zip のファイルを渡してください。node 新の形.mjs "--zip を確かめる" "<zip のファイル>"'); process.exit(2); }
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'zip-check-'));
  try { unzipTo(fs.readFileSync(file), tmp); const g = zipGaps(path.join(tmp, fs.readdirSync(tmp)[0])); for (const x of g.lost) console.error(`足りない: ${x.to}(指す所: ${x.by.slice(0, 3).join('、')}${x.by.length > 3 ? ` ほか ${x.by.length - 3} か所` : ''})`);
    console.log(`ファイル ${g.files} 個、指す先 ${g.refs} か所、足りない物 ${g.lost.length} 個`); process.exitCode = g.lost.length ? 1 : 0; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
} else if (process.argv[1] && path.resolve(process.argv[1]) === path.join(HERE, '新の形.mjs') && process.argv[2] === '--目的') {
  const [goal, file, outDir, flag] = process.argv.slice(3); if (!goal || !file || !outDir || !fs.existsSync(file) || (flag && flag !== '--足りなくても作る')) { console.error('引数が違う。node 新の形.mjs --目的 "<目的の名前か すべて>" "<置き場の skills.db>" "<zip を書き出す先>" [--足りなくても作る]'); process.exit(2); }
  const db = openForms(file, { readOnly: true }); const goals = q(db, 'SELECT g.name FROM goal g WHERE ?1 = \'すべて\' OR g.name = ?1 ORDER BY g.seq', goal).map((r) => r.name); if (!goals.length) { console.error(`目的「${goal}」が、DB にない`); process.exit(2); }
  for (const g of goals) { const s = writeGoalZip(db, g, outDir, { partial: Boolean(flag) }); const need = s.missing.filter((m) => m.kind !== '自作でない物'); if (need.length || s.lost.length) process.exitCode = 1; console.log(JSON.stringify(s)); if (!s.made) console.error(`${s.bundle}.zip は作らない: ${[...need.map((m) => `${m.kind} ${m.name}`), ...s.lost.map((x) => `指す先がない ${x.to}`)].join('、')}`); }
} else if (process.argv[1] && path.resolve(process.argv[1]) === path.join(HERE, '新の形.mjs')) {
  const [root, outDir, bundle, ...names] = process.argv.slice(2);
  if (!root || !outDir || !bundle || !names.length) { console.error('引数が足りない。node 新の形.mjs "<スキルのフォルダが並ぶフォルダ>" "<書き出す先>" "<zip の名前>" "<スキルの名前>"... の形で実行してください。'); process.exit(2); }
  const { loadAll, readAll, readCommon } = await import('../確かめ/共通.mjs'); const { db } = loadAll(readAll(), undefined, { common: readCommon(root) }); // 共通/ を読まないと、共通のスクリプトが zip に入らない
  db.prepare('INSERT INTO bundle(name, goal) VALUES(?, ?)').run(bundle, `${names.join('、')} を使う`); names.forEach((n, i) => db.prepare('INSERT INTO bundle_skill(bundle, skill, seq) VALUES(?,?,?)').run(bundle, n, i + 1));
  const s = exportBundle(db, bundle, outDir); console.log(JSON.stringify(s, null, 1));
}
