// 目的: 一覧のページのデータ(catalog/データ/ の JSON と scripts/skill-catalog.json)を、設計の案の表に取り込み、
//       表から、ページを作る計算の部品(compute.mjs)に渡す形の値を作る。
// 読むもの: 呼び出し側が渡した JSON の値と DB
// 書くもの: 呼び出し側が渡した DB
import { ETC, insert, q, renderSkill } from '../確かめ/lib.mjs';

const j = (v) => (v == null ? null : JSON.stringify(v));
const bool = (v) => (v === true ? 1 : v === false ? 0 : null);

// ---- 関係の根拠の文を、1 つずつの根拠に分ける。形は「<スキル>/<ファイル>:<行> 「引用」」を「、」でつないだもの ----
export function parseEvidence(text) {
  const parts = []; let i = 0; let skill = null; let file = null;
  while (i < text.length) {
    const m = text.slice(i).match(/^(?:([a-z0-9-]+)\/([^:「」]+?))?:(\d+) 「/); if (!m) return null;
    if (m[1]) { skill = m[1]; file = m[2]; } if (!skill) return null;
    let k = i + m[0].length; let depth = 1; const start = k;
    for (; k < text.length && depth > 0; k++) { if (text[k] === '「') depth++; else if (text[k] === '」') depth--; }
    if (depth) return null;
    parts.push({ skill, file, line: Number(m[3]), quote: text.slice(start, k - 1) });
    i = k; if (text[i] === '、') i++; else if (i < text.length) return null;
  }
  return parts.length ? parts : null;
}
// 引用の文が、今のファイルのどこにあるかを探す。「…」は、間を省いたことを示す記号
function locate(lines, quote) {
  const pieces = quote.split('…').map((p) => p.trim()).filter(Boolean);
  return lines.findIndex((l) => { let at = 0; for (const p of pieces) { const k = l.indexOf(p, at); if (k < 0) return false; at = k + p.length; } return pieces.length > 0; });
}
// 1 つの根拠を、step、開始時の入力の行、最終出力の行、章、ファイルのどれかへの参照にする
function resolveEvidence(db, part, textOf) {
  const base = { skill: part.skill, quote: part.quote, cited: part.line, found: null };
  if (!db.prepare('SELECT 1 FROM skill WHERE name = ?').get(part.skill)) return null;
  const hasFile = db.prepare('SELECT 1 FROM skill_file WHERE skill = ? AND path = ?').get(part.skill, part.file);
  const lines = textOf(part.skill, part.file); const at = lines ? locate(lines, part.quote) : -1;
  if (at < 0) return { ...base, target: hasFile && part.file !== 'SKILL.md' ? 'ファイル' : '今の文にない', path: hasFile && part.file !== 'SKILL.md' ? part.file : null };
  base.found = at + 1;
  if (part.file !== 'SKILL.md') return { ...base, target: 'ファイル', path: part.file };
  let head = null; for (let k = at; k >= 0; k--) if (/^#{1,3} /.test(lines[k])) { head = lines[k]; break; }
  const step = head?.match(/^### step (\d+-\d+) /);
  if (step) { const r = db.prepare('SELECT step_key FROM step_number WHERE skill = ? AND number = ?').get(part.skill, step[1]); if (r) return { ...base, target: 'step', step_key: r.step_key }; }
  const cell = lines[at].startsWith('|') ? lines[at].split(/(?<!\\)\|/)[1]?.trim() : null;
  if (head === '### 開始時の入力' && cell && db.prepare('SELECT 1 FROM skill_input WHERE skill = ? AND name = ?').get(part.skill, cell)) return { ...base, target: '開始時の入力', input_name: cell };
  if (head === '### 最終出力' && cell && db.prepare('SELECT 1 FROM skill_output WHERE skill = ? AND name = ?').get(part.skill, cell)) return { ...base, target: '最終出力', output_name: cell };
  return { ...base, target: '章', section: head ? head.replace(/^#+ /, '') : '先頭のメタデータ' };
}
// 根拠の文を、今の番号と名前で書き出す
export function evidenceText(db, relation) {
  return q(db, 'SELECT * FROM relation_evidence WHERE relation = ? ORDER BY seq', relation).map((e) => {
    const where = e.target === 'step' ? (() => { const s = db.prepare('SELECT n.number, s.name FROM step s JOIN step_number n ON n.skill = s.skill AND n.step_key = s.step_key WHERE s.skill = ? AND s.step_key = ?').get(e.skill, e.step_key); return `${e.skill}/SKILL.md の step ${s.number}「${s.name}」`; })()
      : e.target === '開始時の入力' ? `${e.skill}/SKILL.md の開始時の入力「${e.input_name}」` : e.target === '最終出力' ? `${e.skill}/SKILL.md の最終出力「${e.output_name}」`
      : e.target === '章' ? `${e.skill}/SKILL.md の章「${e.section}」` : e.target === 'ファイル' ? `${e.skill}/${e.path}` : `${e.skill}(今の文にない引用)`;
    return `${where} 「${e.quote}」`;
  }).join('、');
}

// 一覧のデータにあって、DB にないスキル(公開用のリポジトリだけが持つスキル)の行は、スキルを指す表に入れられない。元の形のまま、表 list_setting の 1 行に、並びの番号と一緒に持ち、書き戻すときに、元の並びに戻す
export const OUTSIDE_KEY = 'DB にないスキルの行';
const NO_OUTSIDE = { skills: [], items: [], steps: [], relations: [], outputs: {}, noSample: {}, placements: {} };
export const outsideRows = (db) => { const v = db.prepare('SELECT value FROM list_setting WHERE key = ?').get(OUTSIDE_KEY)?.value; return v ? JSON.parse(v) : NO_OUTSIDE; };
// DB の行と、DB にないスキルの行を、並びの番号の順に並べる。番号が重なるときは、並びが決まらないので止まる
const inOrder = (rows, extra, label) => {
  const all = [...rows, ...extra].sort((a, b) => a.seq - b.seq); const twice = all.find((r, i) => i > 0 && r.seq === all[i - 1].seq);
  if (twice && extra.length) throw new Error(`${label}の並びの番号 ${twice.seq} が、DB の行と、DB にないスキルの行(表 list_setting の「${OUTSIDE_KEY}」)で重なっている`);
  return all.map((r) => r.value);
};

// 一覧のページだけが使う分類の値は、ほかの表から参照しないので、元の形のまま、表 list_setting の行に持つ。セットの分類は、目的の名前ごとに、id と facets を持つ
export const VOCAB_KEY = '分類の語彙'; export const FACETS_KEY = 'セットの分類'; export const TOOLS_KEY = '外部ツール';
const noNote = ({ note, ...rest }) => rest;

// ---- JSON の値を、表に入れる。スキルは、先に DB に入れておく。DB にないスキルの名前は、outside で渡す ----
export function importList(db, data, conf, outside = new Set()) {
  const out = structuredClone(NO_OUTSIDE);
  const ins = (t, o) => insert(db, t, o); const stat = { evidence: { parts: 0, step: 0, input: 0, output: 0, section: 0, file: 0, missing: 0, stale: 0, unparsed: 0 }, outputs: { rows: 0, same: 0 } };
  const D = (n) => data[`${n}.json`];
  D('種類').kinds.forEach((k, i) => ins('list_kind', { name: k.name, seq: i + 1, look: k.look }));
  D('出どころ').srcs.forEach((s, i) => ins('list_source', { name: s.name, seq: i + 1, mark: s.mark ?? null, look: s.look ?? null, line: s.line }));
  D('工程').phases.forEach((p, i) => ins('work_phase', { name: p.name, seq: i + 1 }));
  for (const p of D('工程').phases) if (p.pair) db.prepare('UPDATE work_phase SET pair = ? WHERE name = ?').run(p.pair, p.name);
  D('カテゴリー').cats.forEach((c, i) => ins('list_category', { name: c.name, seq: i + 1 }));
  D('観点').views.forEach((v, i) => ins('list_view', { name: v.name, seq: i + 1, line: v.line }));
  const ruleNote = D('規約の説明'); ins('list_setting', { key: '規約の説明の並び', value: j(Object.keys(ruleNote.rules)) }); ins('list_setting', { key: '規約の写しの元: always', value: ruleNote.srcLabels.always }); ins('list_setting', { key: '規約の写しの元: shared', value: ruleNote.srcLabels.shared });
  conf.folders.forEach((f, fi) => {
    ins('publish_folder', { dir: f.dir, seq: fi + 1, title: f.title });
    (f.groups ?? []).forEach((g, i) => ins('folder_group', { dir: f.dir, name: g.name, seq: i + 1, note: g.note ?? null }));
    ins('list_setting', { key: `フォルダの分け方を持つ: ${f.dir}`, value: f.groups ? '1' : '0' });
    f.skills.forEach((s, i) => outside.has(s.name) ? out.skills.push({ dir: f.dir, seq: i + 1, value: s }) : ins('catalog_skill', { skill: s.name, dir: f.dir, seq: i + 1, list_name: s.ja, stage_label: s.stage ?? null, grp: s.cat ?? null }));
    f.rules.forEach((r, i) => {
      const n = ruleNote.rules[r.name] ?? {};
      ins('rule_set', { name: r.name, dir: f.dir, seq: i + 1, list_name: r.ja, line: n.line ?? null, src_label: n.src ?? null, when_text: n.when ?? null, extra: r.extra === undefined ? null : j(r.extra) });
      r.docs.forEach((p, k) => ins('rule_set_doc', { rule: r.name, seq: k + 1, path: p, label: r.labels ? r.labels[k] : null }));
    });
  });
  D('物').items.forEach((it, i) => {
    const own = it.src === '自作'; if (own && outside.has(it.id)) { out.items.push({ seq: i + 1, value: it }); return; }
    ins('list_item', { id: it.id, seq: i + 1, kind: it.kind, source: it.src, skill: own && it.kind === 'スキル' ? it.id : null, skill_publish: own && it.kind === 'スキル' ? 1 : null, rule: own && it.kind === '規約' ? it.id : null, rule_publish: own && it.kind === '規約' ? 1 : null,
      list_name: own ? null : it.ja, description: it.desc ?? null, note: it.note ?? null, all_phases: it.allPhases === true ? 1 : 0, category: it.cat ?? null, url: it.url ?? null, version: it.ver ?? null, license: it.license ?? null, license_checked: it.licenseChecked ?? null, author: it.author ?? null, license_url: it.licenseUrl ?? null });
    if (own) { const name = db.prepare(it.kind === 'スキル' ? 'SELECT list_name n FROM catalog_skill WHERE skill = ?' : 'SELECT list_name n FROM rule_set WHERE name = ?').get(it.id)?.n; if (name !== it.ja) throw new Error(`物 ${it.id} の名前が、配布フォルダの一覧の名前と違う`); }
    (it.phases ?? []).forEach((p, k) => ins('list_item_phase', { item: it.id, phase: p, seq: k + 1 }));
    (it.views ?? []).forEach((v, k) => ins('list_item_view', { item: it.id, view_name: v, seq: k + 1 }));
  });
  const isSkill = (n) => Boolean(db.prepare('SELECT 1 FROM catalog_skill WHERE skill = ?').get(n));
  // 見本のファイルの名前。構成.md の見本の表に行がある見本は、名前を持たずに、その行を指す
  const sampleOf = (skill, name) => { if (name == null) return { sample: null }; const r = skill ? db.prepare('SELECT seq FROM skill_sample WHERE skill = ? AND path = ?').get(skill, 'samples/' + name) : null; return r ? { sample: null, sample_seq: r.seq } : { sample: name }; };
  // 出力。SKILL.md の最終出力の表と同じ名前は、その行を指して、名前を持たない
  const O = D('スキルの出力');
  for (const [owner, rows] of Object.entries(O.outputs)) if (outside.has(owner)) out.outputs[owner] = rows; else rows.forEach((x, k) => {
    const sk = isSkill(owner); const same = sk && db.prepare('SELECT 1 FROM skill_output WHERE skill = ? AND name = ?').get(owner, x[1]);
    stat.outputs.rows++; if (same) stat.outputs.same++;
    ins('list_output', { owner, seq: k + 1, skill: sk ? owner : null, item: sk ? null : owner, kind: x[0], skill_output_name: same ? x[1] : null, name: same ? null : x[1], note: x[2], ...sampleOf(sk ? owner : null, x.length > 3 ? x[3] : null), sample_none: x.length > 3 && x[3] === null ? 1 : 0 });
  });
  // 出力の名前から、出力の行を探す。owners は、探す持ち主の並び
  stat.outputs.sampleRows = db.prepare('SELECT count(*) n FROM list_output WHERE sample IS NOT NULL OR sample_seq IS NOT NULL').get().n; stat.outputs.sampleRef = db.prepare('SELECT count(*) n FROM list_output WHERE sample_seq IS NOT NULL').get().n;
  const outRef = (owners, name) => { for (const o of owners) { const r = db.prepare('SELECT owner, seq FROM list_output_name WHERE owner = ? AND shown_name = ?').get(o, name); if (r) return r; } return null; };
  const G = D('目的');
  G.targets.forEach((t, i) => ins('goal_target', { name: t.name, seq: i + 1, line: t.line, grp: t.group }));
  G.stages.forEach((s, i) => ins('goal_stage', { name: s.name, seq: i + 1, line: s.line }));
  ins('list_setting', { key: '目的から外すフォルダ', value: j(G.excludeFolders) });
  G.goals.forEach((g, i) => ins('goal', { name: g.name, seq: i + 1, line: g.line, target: g.target, stage: g.stage, dir: g.folder, separate: g.separate === true ? 1 : 0 }));
  for (const g of G.goals) {
    g.flow.forEach((f, k) => {
      const name = typeof f === 'string' ? f : f.s; if (outside.has(name)) { out.steps.push({ goal: g.name, seq: k + 1, value: f }); return; } const sk = name && isSkill(name);
      ins('goal_step', { goal: g.name, seq: k + 1, skill: sk ? name : null, skill_publish: sk ? 1 : null, item: name && !sk ? name : null, human: typeof f === 'string' ? null : f.human ?? null, plain: typeof f === 'string' ? 1 : 0,
        prep: typeof f !== 'string' && f.prep === true ? 1 : 0, only_text: f.only ?? null, part: typeof f !== 'string' && f.part === true ? 1 : 0, changes: f.changes === undefined ? null : j(f.changes) });
    });
    g.rules.forEach((r, k) => ins('goal_rule', { goal: g.name, seq: k + 1, rule: r }));
    const owners = g.flow.map((f) => (typeof f === 'string' ? f : f.s)).filter(Boolean);
    (g.finals ?? []).forEach((n, k) => { const r = outRef(owners, n); ins('goal_final', { goal: g.name, seq: k + 1, out_owner: r?.owner ?? null, out_seq: r?.seq ?? null, name: r ? null : n }); });
    (g.after ?? []).forEach((n, k) => ins('goal_after', { goal: g.name, seq: k + 1, after_goal: n }));
  }
  for (const [goal, s] of Object.entries(D('目的の絵').scenes)) {
    const owners = (G.goals.find((x) => x.name === goal)?.flow ?? []).map((f) => (typeof f === 'string' ? f : f.s)).filter(Boolean);
    s.items.forEach((it, k) => { const r = typeof it.out === 'string' ? outRef(owners, it.out) : null; const props = r ? Object.fromEntries(Object.entries(it).map(([key, v]) => [key, key === 'out' ? null : v])) : it; ins('goal_scene_item', { goal, seq: k + 1, props: j(props), out_owner: r?.owner ?? null, out_seq: r?.seq ?? null }); });
  }
  // 関係と根拠。根拠は、今の SKILL.md の中の場所を探して、参照にする
  const cache = new Map();
  const textOf = (skill, file) => {
    const key = `${skill}\n${file}`; if (cache.has(key)) return cache.get(key); let text = null;
    const f = db.prepare('SELECT f.source, c.body FROM skill_file f LEFT JOIN component p ON p.name = f.component LEFT JOIN content_body c ON c.hash = p.hash WHERE f.skill = ? AND f.path = ?').get(skill, file);
    if (f) text = f.source === '組み立て' && file === 'SKILL.md' ? renderSkill(db, skill).skillMd : f.body ? Buffer.from(f.body).toString('utf8') : null;
    const lines = text == null ? null : text.split('\n'); cache.set(key, lines); return lines;
  };
  D('スキルの関連').relations.forEach((r, i) => {
    if (outside.has(r.from) || outside.has(r.to)) { out.relations.push({ seq: i + 1, value: r }); return; }
    const ro = r.output == null ? null : outRef([r.from], r.output);
    ins('skill_relation', { id: r.id, seq: i + 1, from_skill: r.from, to_skill: r.to, kind: r.kind, required: r.required ? 1 : 0, one_of: r.oneOf ?? null, out_seq: ro?.seq ?? null, output_name: ro ? null : r.output ?? null, input_name: r.input ?? null, path: r.path ?? null });
    const parts = parseEvidence(r.evidence);
    if (!parts) { stat.evidence.unparsed++; ins('relation_evidence', { relation: r.id, seq: 1, skill: r.to, target: '今の文にない', quote: r.evidence }); return; }
    parts.forEach((p, k) => {
      const e = resolveEvidence(db, p, textOf) ?? { skill: r.to, target: '今の文にない', quote: `${p.skill}/${p.file} 「${p.quote}」`, cited: p.line, found: null };
      stat.evidence.parts++; stat.evidence[{ step: 'step', 開始時の入力: 'input', 最終出力: 'output', 章: 'section', ファイル: 'file', 今の文にない: 'missing' }[e.target]]++;
      if (e.found != null && e.found !== e.cited) stat.evidence.stale++;
      ins('relation_evidence', { relation: r.id, seq: k + 1, skill: e.skill, target: e.target, step_key: e.step_key ?? null, input_name: e.input_name ?? null, output_name: e.output_name ?? null, section: e.section ?? null, path: e.path ?? null, quote: e.quote });
    });
  });
  Object.entries(O.noSample).forEach(([owner, o]) => outside.has(owner) ? (out.noSample[owner] = o) : Object.entries(o).forEach(([name, reason], k) => { const r = outRef([owner], name); if (!r) throw new Error(`見本を持たない出力 ${owner} の「${name}」が、出力の一覧にない`); ins('list_output_no_sample', { owner, out_seq: r.seq, reason, seq: k + 1 }); }));
  ins('list_setting', { key: '見本を持たない出力の並び', value: j(Object.keys(O.noSample)) }); ins('list_setting', { key: '出力の並び', value: j(Object.keys(O.outputs)) });
  const P = D('置き場所').placements; ins('list_setting', { key: '置き場所の並び', value: j(Object.keys(P)) });
  for (const [skill, rows] of Object.entries(P)) if (outside.has(skill)) out.placements[skill] = rows; else rows.forEach((p, k) => { ins('output_place', { owner: skill, skill: isSkill(skill) ? skill : null, place_item: isSkill(skill) ? null : skill, seq: k + 1, type: p.type, item: p.item ?? null, default_value: p.default ?? null, path: p.path ?? null, evidence: p.evidence ?? null });
    p.names.forEach((n, m) => { const r = outRef([skill], n); if (!r) throw new Error(`置き場所の ${skill} の出力「${n}」が、出力の一覧にない`); ins('output_place_name', { owner: skill, place_seq: k + 1, seq: m + 1, out_seq: r.seq }); }); });
  ins('list_setting', { key: VOCAB_KEY, value: j(noNote(D('分類'))) }); ins('list_setting', { key: TOOLS_KEY, value: j(noNote(D('外部ツール'))) });
  ins('list_setting', { key: FACETS_KEY, value: j(Object.fromEntries(G.goals.map((g) => [g.name, { id: g.id, facets: g.facets }]))) });
  if (outside.size) ins('list_setting', { key: OUTSIDE_KEY, value: j(out) });
  return stat;
}

// ---- 表から、計算の部品に渡す形の値を作る。公開のページに出すスキルは、ビュー public_skill だけから読む ----
export function exportList(db) {
  const all = (sql, ...a) => q(db, sql, ...a); const setting = (k) => db.prepare('SELECT value FROM list_setting WHERE key = ?').get(k)?.value;
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const out = outsideRows(db);
  { const goals = new Set(all('SELECT name FROM goal').map((g) => g.name)); const dirs = new Set(all('SELECT dir FROM publish_folder').map((f) => f.dir));
    const lost = [...out.steps.filter((s) => !goals.has(s.goal)).map((s) => `目的「${s.goal}」`), ...out.skills.filter((s) => !dirs.has(s.dir)).map((s) => `フォルダ「${s.dir}」`)];
    const both = out.skills.filter((s) => db.prepare('SELECT 1 FROM catalog_skill WHERE skill = ?').get(s.value.name)).map((s) => s.value.name);
    if (both.length) throw new Error(`一覧(表 catalog_skill)に登録したスキルが、表 list_setting の「${OUTSIDE_KEY}」にも残っている(登録したスキルの行を、この設定から消す): ${both.join('、')}`);
    if (lost.length) throw new Error(`表 list_setting の「${OUTSIDE_KEY}」が指す物が、DB にない(名前を変えたか消したときは、この行も直す): ${[...new Set(lost)].join('、')}`); }
  const facets = JSON.parse(setting(FACETS_KEY) ?? '{}');
  { const goals = new Set(all('SELECT name FROM goal').map((g) => g.name)); const lost = Object.keys(facets).filter((n) => !goals.has(n));
    if (lost.length) throw new Error(`表 list_setting の「${FACETS_KEY}」が指す目的が、DB にない(名前を変えたか消したときは、この行も直す): ${lost.join('、')}`); }
  const data = {}; const shown = (owner, seq) => db.prepare('SELECT shown_name n FROM list_output_name WHERE owner = ? AND seq = ?').get(owner, seq).n;
  data['種類.json'] = { kinds: all('SELECT name, look FROM list_kind ORDER BY seq') };
  data['出どころ.json'] = { srcs: all('SELECT name, mark, look, line FROM list_source ORDER BY seq') };
  data['工程.json'] = { phases: all('SELECT name, pair FROM work_phase ORDER BY seq') };
  data['カテゴリー.json'] = { cats: all('SELECT name FROM list_category ORDER BY seq') };
  data['観点.json'] = { views: all('SELECT name, line FROM list_view ORDER BY seq') };
  const nameOf = (it) => it.list_name ?? db.prepare(it.skill ? 'SELECT list_name n FROM public_skill WHERE skill = ?' : 'SELECT list_name n FROM rule_set WHERE name = ? AND publish = 1').get(it.id).n;
  data['物.json'] = { items: inOrder(all('SELECT * FROM list_item ORDER BY seq').map((it) => ({ seq: it.seq, value: clean({ id: it.id, kind: it.kind, src: it.source, ja: nameOf(it), desc: it.description ?? undefined, note: it.note ?? undefined, allPhases: it.all_phases === 1,
    phases: all('SELECT phase FROM list_item_phase WHERE item = ? ORDER BY seq', it.id).map((r) => r.phase), cat: it.category, views: all('SELECT view_name FROM list_item_view WHERE item = ? ORDER BY seq', it.id).map((r) => r.view_name),
    url: it.url ?? undefined, ver: it.version ?? undefined, license: it.license ?? undefined, licenseChecked: it.license_checked ?? undefined, author: it.author ?? undefined, licenseUrl: it.license_url ?? undefined }) })), out.items, '物') };
  data['目的.json'] = { excludeFolders: JSON.parse(setting('目的から外すフォルダ')), targets: all('SELECT name, line, grp FROM goal_target ORDER BY seq').map((t) => ({ name: t.name, line: t.line, group: t.grp })),
    goals: all('SELECT * FROM goal ORDER BY seq').map((g) => clean({ id: facets[g.name]?.id, facets: facets[g.name]?.facets, name: g.name, line: g.line, target: g.target, stage: g.stage, folder: g.dir,
      flow: inOrder(all('SELECT * FROM goal_step WHERE goal = ? ORDER BY seq', g.name).map((f) => { const n = f.skill ?? f.item; return { seq: f.seq, value: f.plain ? n : clean({ s: n ?? undefined, human: f.human ?? undefined, prep: f.prep === 1 ? true : undefined, only: f.only_text ?? undefined, part: f.part === 1 ? true : undefined, changes: f.changes == null ? undefined : JSON.parse(f.changes) }) }; }), out.steps.filter((s) => s.goal === g.name), `目的「${g.name}」の流れ`),
      rules: all('SELECT rule FROM goal_rule WHERE goal = ? ORDER BY seq', g.name).map((r) => r.rule), separate: g.separate === 1 ? true : undefined,
      finals: ((x) => (x.length ? x : undefined))(all('SELECT * FROM goal_final WHERE goal = ? ORDER BY seq', g.name).map((r) => r.name ?? shown(r.out_owner, r.out_seq))), after: ((x) => (x.length ? x : undefined))(all('SELECT after_goal FROM goal_after WHERE goal = ? ORDER BY seq', g.name).map((r) => r.after_goal)) })),
    stages: all('SELECT name, line FROM goal_stage ORDER BY seq') };
  data['目的の絵.json'] = { scenes: Object.fromEntries(all('SELECT DISTINCT g.name FROM goal g JOIN goal_scene_item s ON s.goal = g.name ORDER BY g.seq').map((g) => [g.name, { items: all('SELECT * FROM goal_scene_item WHERE goal = ? ORDER BY seq', g.name).map((r) => { const p = JSON.parse(r.props); if (r.out_owner != null) p.out = shown(r.out_owner, r.out_seq); return p; }) }])) };
  data['スキルの関連.json'] = { relations: inOrder(all('SELECT * FROM skill_relation ORDER BY seq').map((r) => ({ seq: r.seq, value: { id: r.id, output: r.out_seq != null ? shown(r.from_skill, r.out_seq) : r.output_name, input: r.input_name, path: r.path, evidence: evidenceText(db, r.id), from: r.from_skill, to: r.to_skill, kind: r.kind, required: r.required === 1, oneOf: r.one_of } })), out.relations, 'スキルの関係') };
  const rowOf = (x) => (x.sample != null || x.sample_none ? [x.kind, x.shown_name, x.note, x.sample] : [x.kind, x.shown_name, x.note]);
  data['スキルの出力.json'] = { outputs: Object.fromEntries(JSON.parse(setting('出力の並び')).map((o) => [o, out.outputs[o] ?? all('SELECT * FROM list_output_name WHERE owner = ? ORDER BY seq', o).map(rowOf)])),
    noSample: Object.fromEntries(JSON.parse(setting('見本を持たない出力の並び')).map((o) => [o, out.noSample[o] ?? Object.fromEntries(all('SELECT out_seq, reason FROM list_output_no_sample WHERE owner = ? ORDER BY seq', o).map((r) => [shown(o, r.out_seq), r.reason]))])) };
  data['規約の説明.json'] = { srcLabels: { always: setting('規約の写しの元: always'), shared: setting('規約の写しの元: shared') },
    rules: Object.fromEntries(JSON.parse(setting('規約の説明の並び')).map((n) => db.prepare('SELECT * FROM rule_set WHERE name = ? AND publish = 1').get(n)).filter(Boolean).map((r) => [r.name, clean({ line: r.line, src: r.src_label ?? undefined, when: r.when_text ?? undefined })])) };
  data['置き場所.json'] = { placements: Object.fromEntries(JSON.parse(setting('置き場所の並び')).map((s) => [s, out.placements[s] ?? all('SELECT * FROM output_place WHERE owner = ? ORDER BY seq', s).map((p) => ({ names: all('SELECT out_seq FROM output_place_name WHERE owner = ? AND place_seq = ? ORDER BY seq', s, p.seq).map((x) => shown(s, x.out_seq)), type: p.type, item: p.item, default: p.default_value, path: p.path, evidence: p.evidence }))])) };
  data['分類.json'] = JSON.parse(setting(VOCAB_KEY)); data['外部ツール.json'] = JSON.parse(setting(TOOLS_KEY));
  const conf = { folders: all('SELECT * FROM publish_folder ORDER BY seq').map((f) => clean({ dir: f.dir, title: f.title,
    rules: all('SELECT * FROM rule_set WHERE dir = ? AND publish = 1 ORDER BY seq', f.dir).map((r) => { const docs = all('SELECT path, label FROM rule_set_doc WHERE rule = ? ORDER BY seq', r.name); return clean({ name: r.name, ja: r.list_name, docs: docs.map((d) => d.path), extra: r.extra == null ? undefined : JSON.parse(r.extra), labels: docs.some((d) => d.label != null) ? docs.map((d) => d.label) : undefined }); }),
    groups: setting(`フォルダの分け方を持つ: ${f.dir}`) === '1' ? all('SELECT name, note FROM folder_group WHERE dir = ? ORDER BY seq', f.dir).map((g) => clean({ name: g.name, note: g.note ?? undefined })) : undefined,
    skills: inOrder(all('SELECT * FROM public_skill WHERE dir = ? ORDER BY seq', f.dir).map((s) => ({ seq: s.seq, value: clean({ name: s.skill, ja: s.list_name, stage: s.stage_label ?? undefined, cat: s.grp ?? undefined }) })), out.skills.filter((s) => s.dir === f.dir), `フォルダ「${f.dir}」のスキル`) })) };
  return { data, conf };
}
export { ETC };
