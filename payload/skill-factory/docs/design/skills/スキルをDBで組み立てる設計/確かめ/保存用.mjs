// 目的: DB の中身を、git に残すための保存用のテキスト(スキルごとのフォルダの JSON Lines と、部品のファイルそのもの)に書き出し、
//       保存用のテキストから DB を作り直す。並び順の番号は持たず、行の順を並び順にする。文の中の参照は、名札で書く。
// 読むもの: 呼び出し側が渡した DB か、保存用のテキストのフォルダ
// 書くもの: 呼び出し側が渡したフォルダか、DB
import { EXT } from '../試し/拡張.mjs';
import { foldSteps } from './共通step.mjs';
import { relinkTypes } from './型.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { ETC, componentBody, insert, openDb, q, refRow, refreshCommonLinks, scriptFacts, scriptPurpose, setComponentRefs, sha, symbolizer, takeScriptReads } from './lib.mjs';
export { symbolizer };
import { fillRuleColumns } from './規約の列.mjs';
import { RULES_DIR, dumpRules, loadRules } from './規約とhook.mjs';

// ---- 文の中の ⟦番号⟧ と、名札で書いた ⟦step:名札⟧ ⟦file:パス⟧ ⟦stage:名札⟧ の間の置き換え ----
// ⟦番号⟧ を名札に戻す symbolizer は、lib.mjs にある(型.mjs も使う)
// 名札で書いた文を、⟦番号⟧ の文にして、表 ref の行を入れる。返す関数の owner は、その文を持つ step の名札
export function numberer(db, skill) {
  let no = q(db, 'SELECT coalesce(max(ref_no), 0) n FROM ref WHERE skill = ?', skill)[0].n;
  return (text, owner = null) => (typeof text === 'string' ? text.replace(/⟦(step|file|name|common|stage):([^⟧]+)⟧/g, (m, kind, key) => {
    const other = kind === 'step' && key.includes('/') ? key.split('/') : null;
    insert(db, 'ref', refRow(skill, ++no, other ? { owner, target: 'ほかのスキルの step', otherSkill: other[0], key: other[1] } : { owner, target: kind === 'step' ? 'step' : kind === 'file' ? 'ファイル' : kind === 'name' ? 'ファイルの名前' : kind === 'common' ? '共通のファイル' : '段', key }));
    return `⟦${no}⟧`;
  }) : text);
}

// ---- 読んで「通す」と決めた行(表 need_read)の文。文の番号 ⟦番号⟧ は、作り直すたびに振り直されるので、保存用には名札で書き、読み直したあとで、同じ場所の同じ文の、今の番号に戻す ----
const firstNo = (t) => Number(/⟦(\d+)⟧/.exec(t)?.[1] ?? 0);
export function savedReads(db) {
  const rows = q(db, 'SELECT * FROM need_read'); const syms = new Map(); const id = (r) => JSON.stringify([r.skill, r.place, r.body]);
  const live = new Set(rows.some((r) => /⟦\d+⟧/.test(r.body)) ? q(db, "SELECT DISTINCT skill, place, body FROM need_found WHERE instr(body, '⟦') > 0").map(id) : []);
  // もう当たらない行の番号は、名札にも番号のままにもしない。空いた番号は、作り直しで別の参照に付くので、番号でない記号 ⟦消えた:番号⟧ で書き、そのまま持ち続ける
  const sym = (r) => { if (!/⟦\d+⟧/.test(r.body)) return r.body; if (!live.has(id(r))) return r.body.replace(/⟦(\d+)⟧/g, '⟦消えた:$1⟧'); if (!syms.has(r.skill)) syms.set(r.skill, symbolizer(db, r.skill)); return syms.get(r.skill)(r.body); };
  // 名札にすると同じ字になる行(番号だけが違う文)は、番号の順に並べる。読み直すときも、番号の順に当てる
  return rows.map((r) => ({ no: firstNo(r.body), r: { ...r, body: sym(r) } })).map((x) => ({ ...x, key: JSON.stringify([x.r.rule, x.r.skill, x.r.place, x.r.body]) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.no - b.no)).map((x) => x.r);
}
function putReads(d, rows) {
  const at = new Map(); const named = rows.filter((r) => /⟦(step|file|name|common|stage):/.test(r.body));
  if (named.length) { const syms = new Map(); const want = new Set(named.map((r) => JSON.stringify([r.skill, r.place, r.body])));
    for (const l of q(d, "SELECT DISTINCT skill, place, body FROM need_found WHERE instr(body, '⟦') > 0")) { if (!/⟦\d+⟧/.test(l.body) || !named.some((r) => r.skill === l.skill)) continue; if (!syms.has(l.skill)) syms.set(l.skill, symbolizer(d, l.skill));
      const k = JSON.stringify([l.skill, l.place, syms.get(l.skill)(l.body)]); if (want.has(k)) { if (!at.has(k)) at.set(k, []); at.get(k).push(l.body); } }
    for (const l of at.values()) l.sort((a, b) => firstNo(a) - firstNo(b)); }
  const used = new Map(); // 決まりごとに、番号の順に 1 つずつ当てる。当たる文がない行は、名札のまま入れる(ビュー need_violation が「読んで通した行が、もう当たらない」に出す)
  for (const r of rows) { const k = JSON.stringify([r.skill, r.place, r.body]); const u = `${r.rule}\n${k}`; const n = used.get(u) ?? 0; used.set(u, n + 1); insert(d, 'need_read', { ...r, body: at.get(k)?.[n] ?? r.body }); }
}

// ---- DB から保存用のテキストを書く ----
// 保存用のテキストに書かない表と、その理由。ここにも、schema.sql が行を入れる表にもない表は、保存用のテキストに書いて、作り直しで同じ行に戻す(確かめ 03 が、全部の表を、この一覧と突き合わせる)
export const NOT_SAVED = {
  scan_run: '事実。作り直すたびに、ツールで調べ直す', scan_hit: '事実。作り直すたびに、ツールで調べ直す', sf_scan_file: '事実。作り直すたびに、集め直す', sf_fact: '事実。作り直すたびに、集め直す', sf_css_master: '事実を集める前に、共通の CSS の元のファイルから書く',
  word_gone: '直しのコマンドが、直す前の中身と比べて書く事実。残すのは、登録の記録の「言葉の選び」', word_fix: '同じく、直しのときだけ書く。残すのは、登録の記録の「言葉の選び」',
  test_fact: '検査の事実。検査を動かし直して書く', zip_fact: '検査の事実。検査を動かし直して書く', guide_fact: '検査の事実。検査を動かし直して書く', sf_file_fact: 'PC ごとに違う事実(ファイルを見た記録)。公開の前に、書き直す',
  bundle_guide_build: 'zip ごとの案内の中身。作り直しのときに、今のデータとひな形で作り直す',
  guide_build: '案内のページの中身。作り直しのときに、今の generate-guide.mjs で作り直す', guide_template: '案内を作るスクリプトのひな形の版。作り直しのときに、書き直す',
  text_body: '文の本体。指す行(箇条書き、章の文、step の本文)と、shared_text の書き出しから、作り直す',
  ...Object.fromEntries(['sentence_line', 'sentence_use', 'sentence_piece'].map((t) => [t, '型を使う行と引数。ref の番号が作り直しで変わるので、読み込んだ文から分け直す(確かめ/型.mjs)'])),
  ...Object.fromEntries(['step_common', 'step_common_need', 'step_ask', ...['', '_choice', '_item', '_line', '_param', '_question', '_ref', '_route', '_target', '_text', '_value'].map((x) => `common_step${x}`)].map((t) => [t, '共通の step の表。step の中身は本文.jsonl にスキルごとに書き、作り直しでまとめ直す(確かめ/共通step.mjs)'])),
  sentence_op_use: '操作の条件に当たる文。作り直しのときに、計算し直す',
  dup_pair: '似た文の組。作り直しのときに、計算し直す', dup_action: 'step の処理。作り直しのときに、計算し直す', dup_now: '今の文と step。作り直しのときに、計算し直す', dup_stamp: '版の登録の間だけ行がある表', skill_version_want: '版をまとめて入れる間だけの行', skill_version_gate: '版をまとめて入れる間の印', skill_version_part: '版をまとめて入れる間の印', skill_version_refuse: '版をまとめて入れる間だけの、断る答え', skill_version_left: '関所が見つけた、ほかのスキルの違反。次の関所が書き直す',
  need_scan_done: '調べ終えた部品の一覧。部品を入れると、DB が書く', need_rescan: '部品を調べ直す間だけ行がある表', stop_number_old: '取り込みの間に、前からある中止へ理由の番号を付けるための行。付けた番号は、表 stop_use と stop_use_file に書く', skill_tool_need: 'スキルのツールと表 tool_need から、DB が展開する行',
  legacy_load: '読み直しの間だけ行がある表', sf_fk_check_later: '作り直し中だけ行がある表', content: 'ファイルの中身。部品のファイルとして書く(行のテキストには書かない)',
};
// テスト計画書の表。行を、そのまま書く。読み直しは、作った順(下書きの計画、子の行、確定、実行、判定、実行を閉じる)をなぞる
export const TEST_PLAN_TABLES = ['test_stop_step', 'test_output_place', 'test_element', 'test_script', 'test_viewpoint', 'test_viewpoint_element', 'test_technique_row', 'test_technique_element', 'test_viewpoint_technique', 'test_setup', 'test_setup_item', 'test_setup_edit', 'test_case', 'test_case_element', 'test_case_expect', 'test_case_basis', 'test_case_count', 'test_count_exempt', 'test_scenario', 'test_scenario_case', 'test_scenario_phase', 'test_run', 'test_verdict', 'test_plan'];
// 検証の記録と、スキルを作る流れの記録の表。親の表を先に並べる。行を、そのまま書いて、読み直しの間(順を縛るトリガーは見ない)に、そのまま入れる
export const RECORD_TABLES = ['vr', 'vr_skill', 'vr_stage', 'vr_expect', 'vr_plan_change', 'vr_plan_text', 'vr_step', 'vr_material', 'vr_round', 'vr_sent', 'vr_step_seen', 'vr_deviation', 'vr_collect', 'vr_output', 'vr_machine', 'vr_vote', 'vr_cause', 'vr_fix', 'vr_fix_file', 'vr_fix_check', 'vr_prompt', 'mf_work', 'mf_skill', 'mf_start', 'mf_plan', 'mf_stage', 'mf_return', 'mf_file', 'vr_end', 'vr_fact_event', 'vr_fact_cmd', 'vr_fact_file', 'vr_fact_heading', 'vr_fact_evidence', 'vr_fact_limit', 'vr_fact_prompt', 'vr_fact_unread', 'vr_fact_material', 'mf_fact_event', 'mf_fact_design', 'mf_fact_env', 'mf_fact_git', 'mf_fact_unread', 'mf_fact_file', 'mf_done'];
// 一覧のページの表と、目的の流れの表。行を、そのまま書いて、そのまま読み直す
export const LIST_TABLES = { folder_group: 'dir, name', sentence_type: 'id', sentence_type_param: 'type_id, pos', sentence_type_near: 'type_id, rank', sentence_op: 'seq', sentence_op_form: 'op, seq', work_phase: 'name', list_source: 'name', list_category: 'name', list_view: 'name', list_kind: 'name', catalog_skill: 'skill', list_item: 'id', list_item_phase: 'item, phase', list_item_view: 'item, view_name', list_output: 'owner, seq', list_output_no_sample: 'owner, out_seq', list_setting: 'key', output_place: 'owner, seq', output_place_name: 'owner, place_seq, seq', skill_relation: 'id', relation_evidence: 'relation, seq', rule_set: 'name', rule_set_doc: 'rule, seq', pack_file: 'path', goal_step: 'goal, seq', goal_rule: 'goal, seq', goal_final: 'goal, seq', goal_after: 'goal, seq' };
// 旧へ戻したスキルのファイル(表 back_file)を、そのまま置くフォルダ
const BACK_DIR = '旧へ戻したスキル'; const READ_FILE = 'スクリプトを読んだ結果.jsonl';
export function dumpSource(db, dir) {
  const stat = { files: 0, rowFiles: 0, bodyFiles: 0, bytes: 0, rowBytes: 0 };
  fs.mkdirSync(path.join(dir, 'skills'), { recursive: true }); // スキルが 0 本の置き場(記録だけを持つ)でも、作り直せる
  const write = (rel, body, isRow) => { const to = path.join(dir, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, body); stat.files++; stat.bytes += Buffer.byteLength(body); if (isRow) { stat.rowFiles++; stat.rowBytes += Buffer.byteLength(body); } else stat.bodyFiles++; };
  const jl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  const strip = (r, ...keys) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !keys.includes(k) && v !== null));
  write(READ_FILE, jl(q(db, 'SELECT * FROM script_read ORDER BY hash')), true);
  for (const s of q(db, 'SELECT * FROM skill ORDER BY name')) {
    const base = `skills/${s.name}`; const sym = symbolizer(db, s.name);
    const symAll = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sym(v)]));
    const rows = (sql, ...drop) => q(db, sql, s.name).map((r) => symAll(strip(r, 'skill', 'form', 'seq', ...drop)));
    write(`${base}/スキル.jsonl`, jl([symAll(strip(s, 'name')), ...rows('SELECT * FROM skill_meta WHERE skill = ? ORDER BY seq', 'license').map((r) => ({ meta: r })), ...rows('SELECT * FROM skill_need WHERE skill = ? ORDER BY needed').map((r) => ({ need: r })), ...rows('SELECT place, name FROM sf_skill_place WHERE skill = ?').map((r) => ({ place: r })), ...rows('SELECT sample_command FROM skill_guide WHERE skill = ?').map((r) => ({ guide: r })), ...rows('SELECT 1 AS toc FROM condition_toc WHERE skill = ?').map(() => ({ toc: true })), ...rows('SELECT kind, reason FROM skill_file_waiver WHERE skill = ? ORDER BY kind').map((r) => ({ waiver: r }))]), true);
    write(`${base}/割り当て.jsonl`, jl(rows('SELECT * FROM skill_file WHERE skill = ? ORDER BY path')), true);
    const extra = (EXT.saved?.tables ?? []).flatMap((t) => q(db, `SELECT * FROM ${t} WHERE skill = ?`, s.name).map(({ skill, ...r }) => ({ 表: t, ...r })));
    if (extra.length) write(`${base}/${EXT.saved.file}`, jl(extra), true);
    // 版は、1 つの版を 1 つのファイルにする(2 つのブランチが別々に版を追加しても、git の取り込みでぶつからない)。番号は、読み込みのときに、並べ直して振り直す
    // 必要な物がない状態で動かした記録(表 need_run)は、中身の値ごとの行なので、その中身の値の、番号が一番大きい版のファイルに持つ(規約の表.jsonl に持つと、2 つのブランチの取り込みで、必ずぶつかる)
    for (const v of q(db, 'SELECT version, content_hash, made_at, reason FROM skill_version WHERE skill = ? ORDER BY version', s.name)) { const runs = q(db, 'SELECT item, step_key, exit_code, output FROM need_run r WHERE skill = ?1 AND content_hash = ?2 AND ?3 = (SELECT max(version) FROM skill_version x WHERE x.skill = ?1 AND x.content_hash = ?2) ORDER BY item', s.name, v.content_hash, v.version); write(`${base}/版/${String(v.version).padStart(4, '0')}-${v.content_hash}.json`, JSON.stringify({ made_at: v.made_at, reason: v.reason, ...(runs.length ? { 動かした記録: runs } : {}) }) + '\n', true); }
    if (s.form !== ETC) {
      write(`${base}/箇条書き.jsonl`, jl(rows('SELECT * FROM skill_bullet_v WHERE skill = ? ORDER BY section, seq')), true);
      write(`${base}/章の文.jsonl`, jl(rows('SELECT * FROM skill_text_v WHERE skill = ? ORDER BY section, seq')), true);
      write(`${base}/開始時の入力.jsonl`, jl(rows('SELECT * FROM skill_input WHERE skill = ? ORDER BY seq')), true);
      write(`${base}/最終出力.jsonl`, jl(rows('SELECT * FROM skill_output WHERE skill = ? ORDER BY seq')), true);
      const ts = Map.groupBy(q(db, 'SELECT tool, step_key FROM skill_tool_step WHERE skill = ? ORDER BY tool, step_key', s.name), (r) => r.tool);
      write(`${base}/前提ツール.jsonl`, jl(rows('SELECT * FROM skill_tool WHERE skill = ? ORDER BY seq', 'node_needed', 'npm_needed', 'probe_plain', 'env_varies').map((r) => ({ ...r, steps: (ts.get(r.tool) ?? []).map((x) => x.step_key) }))), true);
      const stages = rows('SELECT * FROM stage WHERE skill = ? ORDER BY seq'); if (stages.length) write(`${base}/段.jsonl`, jl(stages), true);
      const cps = Map.groupBy(q(db, 'SELECT checkpoint_key, stage_key FROM checkpoint_stage WHERE skill = ? ORDER BY checkpoint_key, seq', s.name), (r) => r.checkpoint_key);
      const cp = rows('SELECT * FROM checkpoint WHERE skill = ? ORDER BY seq').map((r) => ({ ...r, stages: (cps.get(r.checkpoint_key) ?? []).map((x) => x.stage_key) })); if (cp.length) write(`${base}/チェックポイント.jsonl`, jl(cp), true);
      write(`${base}/phase.jsonl`, jl(rows('SELECT * FROM phase WHERE skill = ? ORDER BY seq')), true);
      // 合格の条件.md と 構成.md の表(表を持つスキルだけ)
      const more = { '合格の条件': 'SELECT c.phase_key, c.text FROM phase_condition c JOIN phase p ON p.skill = c.skill AND p.phase_key = c.phase_key WHERE c.skill = ? ORDER BY p.seq, c.seq', '中間成果物': 'SELECT * FROM skill_artifact WHERE skill = ? ORDER BY seq',
        '確認の決め方': 'SELECT d.step_key, d.note FROM step_decision d JOIN step_number n ON n.skill = d.skill AND n.step_key = d.step_key WHERE d.skill = ? ORDER BY n.phase_no, n.step_no', '見本': 'SELECT * FROM skill_sample WHERE skill = ? ORDER BY seq',
        '使用するスクリプト': 'SELECT * FROM skill_script_note WHERE skill = ? ORDER BY seq', '使用するリファレンス': 'SELECT * FROM skill_reference WHERE skill = ? ORDER BY seq' };
      for (const [file, sql] of Object.entries(more)) { const r = rows(sql); if (r.length) write(`${base}/${file}.jsonl`, jl(r), true); }
      write(`${base}/step.jsonl`, jl(q(db, 'SELECT s.step_key, s.phase_key, s.name, s.kind, s.place FROM step s JOIN step_number n ON n.skill = s.skill AND n.step_key = s.step_key WHERE s.skill = ? ORDER BY n.phase_no, n.step_no', s.name)), true);
      const routes = Map.groupBy(q(db, 'SELECT * FROM step_route_all WHERE skill = ? ORDER BY step_key, line_seq, item_seq', s.name), (r) => `${r.step_key}/${r.line_seq}`);
      const qs = new Map(q(db, 'SELECT * FROM step_question_all WHERE skill = ?', s.name).map((r) => [`${r.step_key}/${r.line_seq}`, r]));
      const cs = new Map(q(db, 'SELECT * FROM step_choice_all WHERE skill = ?', s.name).map((r) => [`${r.step_key}/${r.line_seq}`, r]));
      const child = (r) => symAll(strip(r, 'skill', 'step_key', 'line_seq', 'line_kind', 'item_seq', 'step_kind'));
      write(`${base}/本文.jsonl`, jl(q(db, 'SELECT l.* FROM step_line_all l JOIN step_number n ON n.skill = l.skill AND n.step_key = l.step_key WHERE l.skill = ? ORDER BY n.phase_no, n.step_no, l.seq', s.name).map((l) => {
        const k = `${l.step_key}/${l.seq}`; const o = { step: l.step_key, kind: l.kind };
        if (l.lang) o.lang = l.lang; if (l.text != null) o.text = sym(l.text);
        if (l.kind === '行き先') o.route = routes.get(k).map(child); if (l.kind === '質問') o.question = child(qs.get(k)); if (l.kind === '選択肢') o.choice = child(cs.get(k));
        return o;
      })), true);
    }
    for (const c of q(db, 'SELECT r.*, t.whole_scope, t.conditions_scope, t.conditions_passed, t.conditions_outside, t.completed_runs FROM sf_check r LEFT JOIN sf_check_test t ON t.skill = r.skill AND t.ran_at = r.ran_at AND r.kind = t.kind WHERE r.skill = ?', s.name)) {
      write(`${base}/検査/${c.ran_at}-${c.kind}.json`, JSON.stringify({ ...strip(c, 'skill', 'version'), problems: q(db, 'SELECT case_no, result, reason FROM sf_check_problem WHERE skill = ? AND ran_at = ? AND kind = ?', s.name, c.ran_at, c.kind) }, null, 1) + '\n', true);
    }
  }
  const ext = q(db, "SELECT value FROM sf_meta WHERE key = '拡張'")[0]?.value;
  if (ext) write('拡張.json', JSON.stringify({ name: ext }) + '\n', true);
  if (q(db, 'SELECT 1 FROM step_common LIMIT 1').length) write('共通step.json', '{"fold":true}\n', true);
  write('zip.jsonl', jl(q(db, 'SELECT * FROM bundle ORDER BY name').map((b) => ({ ...b, skills: q(db, 'SELECT skill FROM bundle_skill WHERE bundle = ? ORDER BY seq', b.name).map((r) => r.skill) }))), true);
  // 雛形(型、章、表の列、決まった文、雛形の文書の行)。1 行が、1 つの表の 1 行
  const TPL = { template: 'form', template_section: 'form, seq', template_column: 'form, section_key, seq', template_text: 'form, text_key', template_doc_line: 'form, part, seq' };
  write('雛形.jsonl', jl(Object.entries(TPL).flatMap(([t, order]) => q(db, `SELECT * FROM ${t} ORDER BY ${order}`).map((r) => ({ 表: t, ...r })))), true);
  // ツール(区分、版、同梱される版)、ツールが要るツール、OS ごとの入れ方、スクリプトが使うツール
  const TOOLS = { tool: 'name', sf_tool_min_series: 'tool, major', tool_probe: 'tool, probe', tool_need: 'tool, needed', tool_host: 'tool, os', component_tool: 'component, tool' };
  write('ツール.jsonl', jl(Object.entries(TOOLS).flatMap(([t, order]) => q(db, `SELECT * FROM ${t} ORDER BY ${order}`).map((r) => ({ 表: t, ...r })))), true);
  // 文から作り直せない表: 受け渡す値、判断の問い、書く先、探す手順、リンク、規約が認める例外、役割、残るファイル、動かした記録、確かめの結果
  const KEEP = { dup_synonym: 'word', tool_phrase_value: 'skill, step_key, phrase_key, tool', dup_seen: 'kind, skill, place, body', dup_reason: 'skill, step_key, kind, body', sentence_op_reason: 'skill, place, body, op', target_word: 'same_as IS NOT NULL, target', step_work: 'skill, step_key', step_work_reason: 'skill, step_key, other_skill, other_step_key', step_same: 'skill, step_key, other_skill, other_step_key', sf_common_file: 'path', shared_test_run: 'run', shared_test_file: 'run, path, hash', step_value: 'skill, name', step_value_use: 'skill, name, step_key', judge_question: 'skill, step_key, seq', judge_answer: 'skill, step_key, seq, answer', step_result: 'skill, step_key', output_write: 'skill, output', step_search: 'skill, step_key',
    url: 'url', url_check: 'url, checked_at', script_many: 'skill, path', skill_role: 'skill', skill_pair: 'checker, fixer', kept_file: 'skill, name', run_trace: 'skill, act, path', ask_form: 'skill, step_key', fix_limit: 'skill, step_key',
    phase_cond: 'skill, phase_key, seq', retry_end: 'skill, step_key', input_ask: 'skill, input', stop_cause: 'skill, step_key, seq', stop_use: 'skill, place, key', stop_use_file: 'component, key', need_test_part: 'component', need_read: 'rule, skill, place, body', need_run: 'skill, item, content_hash', zero_case: 'skill, step_key', sf_check_item: 'skill, ran_at, kind, item',
    purpose: 'skill', output_step: 'skill, output, step_key', input_use: 'skill, input, step_key', scene: 'skill, seq', not_scene: 'skill, seq', script_io: 'component, way, thing', script_seen: 'component, way, thing',
    ai_read: 'skill, content_hash, view_name', ai_finding: 'skill, view_name, quote, item', golden_case: 'skill, case_id', golden_run: 'skill, case_id, content_hash', data_thing: 'skill, name', data_col: 'skill, thing, col', ai_read_item: 'skill, content_hash, item', sf_ai_read_file: 'skill, content_hash, view_name, path', sf_input_ask_why: 'skill, input', sf_pair_exempt: 'checker, fixer', sf_value_count: 'skill, name', sf_phase_cond_other: 'skill, phase_key, seq', sf_step_action: 'skill, step_key', sf_script_free: 'skill, path', sf_col_text: 'skill, thing, col', sf_kept_reader: 'skill, name', col_write: 'skill, thing, col', col_use: 'skill, step_key, thing, col', check_trial: 'run', check_trial_file: 'run, path', step_role: 'skill, step_key', input_default: 'skill, input' };
  // 2 か所以上に書いてよい文(shared_text)は、数字を除いた形の文を、そのまま書く(番号の参照記号が振り直されても、変わらない)
  const sharedAt = q(db, 'SELECT body FROM shared_text ORDER BY body').map((r) => ({ 表: 'shared_text', ...r }));
  // 目的と、目的の確定。親の表(対象、段階、公開のフォルダ)を先に書く。絵の部品が指す、一覧の出力の行(表 list_output)は、保存用のテキストに書いていない
  const GOAL = { publish_folder: 'dir', goal_target: 'name', goal_stage: 'name', goal: 'name', goal_scene_item: 'goal, seq', sf_goal_video: 'goal', sf_goal_done: 'goal' };
  { const has = (t) => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t); const pk = (t) => q(db, `SELECT name FROM pragma_table_info('${t}') WHERE pk > 0 ORDER BY pk`).map((r) => r.name).join(', ') || '1';
    // 生成列(計算で決まる列)は、書かない(読み直しで、DB が計算する)
    const plain = (t) => q(db, `SELECT name FROM pragma_table_xinfo('${t}') WHERE hidden = 0`).map((r) => `"${r.name}"`).join(', ');
    write('テスト計画書.jsonl', jl(TEST_PLAN_TABLES.filter(has).flatMap((t) => q(db, `SELECT ${plain(t)} FROM ${t} ORDER BY ${pk(t)}`).map((r) => ({ 表: t, ...r })))), true);
    write('検証の記録.jsonl', jl(RECORD_TABLES.filter(has).flatMap((t) => q(db, `SELECT ${plain(t)} FROM ${t} ORDER BY ${pk(t)}`).map((r) => ({ 表: t, ...r })))), true); }
  write('一覧.jsonl', jl(Object.entries(LIST_TABLES).flatMap(([t, order]) => q(db, `SELECT * FROM ${t} ORDER BY ${order}`).map((r) => ({ 表: t, ...r })))), true);
  write('目的.jsonl', jl(Object.entries(GOAL).flatMap(([t, order]) => q(db, `SELECT * FROM ${t} ORDER BY ${order}`).map((r) => ({ 表: t, ...r })))), true);
  write('規約の表.jsonl', jl([...Object.entries(KEEP).flatMap(([t, order]) => (t === 'need_read' ? savedReads(db) : t === 'need_run' ? q(db, `SELECT * FROM need_run r WHERE NOT EXISTS (SELECT 1 FROM skill_version x WHERE x.skill = r.skill AND x.content_hash = r.content_hash) ORDER BY ${order}`) : q(db, `SELECT * FROM ${t} ORDER BY ${order}`)).map((r) => ({ 表: t, ...r }))), ...sharedAt]), true);
  for (const f of dumpRules(db, path.join(dir, '規約'))) { const b = fs.statSync(path.join(dir, '規約', f)).size; stat.files++; stat.rowFiles++; stat.bytes += b; stat.rowBytes += b; }
  write('前からある違反.jsonl', jl(q(db, 'SELECT * FROM violation_known ORDER BY rule, skill, target')), true);
  // 旧の保存、直した所、旧と新の比較、切り替えの記録。旧のファイルの中身は、置き場の 旧/ のフォルダが持つので、ここには、行だけを書く
  const LEG = { legacy_skill: 'skill', violation_fix: 'rule, skill, target', behavior_case: 'skill, case_id', behavior_run: 'skill, case_id, side', behavior_diff: 'skill, case_id, what', skill_switch: 'skill, seq', sf_old_skill: 'skill' };
  write('旧と新.jsonl', jl(Object.entries(LEG).flatMap(([t, order]) => q(db, `SELECT * FROM ${t} ORDER BY ${order}`).map((r) => ({ 表: t, ...r })))), true);
  for (const b of q(db, 'SELECT skill, path, body FROM back_file ORDER BY skill, path')) write(`${BACK_DIR}/${b.skill}/${b.path}`, Buffer.from(b.body), false);
  write('旧のファイル.jsonl', jl(q(db, 'SELECT * FROM legacy_file ORDER BY skill, path')), true);
  // 検査の指摘のうち、作り直せない行(検査のスキルと、危険の検査が登録した行)と、直さないと決めた行
  write('指摘.jsonl', jl(q(db, "SELECT * FROM finding WHERE source NOT IN ('textlint', '切れたリンク') OR state = '直さない' ORDER BY source, tbl, pk, col, line, rule, message")), true);
  write('前の名前.jsonl', jl(q(db, 'SELECT * FROM skill_rename ORDER BY old_name')), true);
  // 部品のファイルそのもの。専用の部品は持ち主のスキルのフォルダ、共通の部品は shared/ に置く
  for (const c of q(db, 'SELECT p.name, p.owner_skill, c.body FROM component p JOIN content_body c ON c.hash = p.hash')) {
    if (c.owner_skill && !c.name.startsWith(`${c.owner_skill}/`)) throw new Error(`専用の部品 ${c.name} の名前が、持ち主 ${c.owner_skill} で始まらない`);
    write(c.owner_skill ? `skills/${c.owner_skill}/files/${c.name.slice(c.owner_skill.length + 1)}` : `shared/files/${c.name.slice('shared/'.length)}`, Buffer.from(c.body), false);
  }
  return stat;
}

// ---- 保存用のテキストから DB を作り直す ----
// opt.tx が false のときは、呼び出し側のトランザクションの中で動く(BEGIN と COMMIT を、行わない)
export function loadSource(dir, d = openDb(), opt = {}) {
  if (opt.tx !== false) d.exec('BEGIN'); d.exec('PRAGMA defer_foreign_keys = ON; INSERT INTO legacy_load(id) VALUES(1);');
  const ins = (table, obj) => insert(d, table, obj);
  const jl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  { const rows = jl(path.join(dir, READ_FILE)); for (const r of rows) ins('script_read', r); takeScriptReads(rows); }
  // 計画書を確定したあとに登録した不合格の行。確定は、過去の不合格の全部にケースの件数の行(表 test_case_count)があるときだけ通るので、件数の行がない不合格は、確定のあとに登録した行である。作った順をなぞるために、確定のあとに入れる(先に入れると、確定が断られて、作り直せない)
  const planRows = jl(path.join(dir, 'テスト計画書.jsonl')); const sealedPlan = new Set(planRows.filter((r) => r.表 === 'test_plan' && r.status !== '下書き').map((r) => r.skill)); const countedFail = new Set(planRows.filter((r) => r.表 === 'test_case_count' && r.unit === '過去の不合格').map((r) => `${r.skill} ${r.target}`)); const lateProblems = [];
  const afterSeal = (r) => r.kind === 'テスト' && r.result !== '指摘' && sealedPlan.has(r.skill) && !countedFail.has(`${r.skill} ${r.ran_at} ${r.case_no}`);
  const want = jl(path.join(dir, '拡張.json'))[0]?.name;
  if (want && want !== EXT.name) throw new Error(`この保存用のテキストは、拡張「${want}」で作った。環境変数 SKILL_EXTENSION に、その拡張のモジュールを指定する`);
  const walk = (base, rel = '') => (fs.existsSync(path.join(base, rel)) ? fs.readdirSync(path.join(base, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(base, path.posix.join(rel, e.name)) : [path.posix.join(rel, e.name)])) : []);
  // 部品のファイル。中身が参照記号(⟦step:名札⟧ など)を持つ部品は、参照記号の一覧も入れる。目的、終了コード、読む部品は、あとで中身から読む
  const component = (name, owner, file) => {
    const body = fs.readFileSync(file); const h = sha(body);
    d.prepare('INSERT INTO content(hash, size, body) VALUES(?,?,?) ON CONFLICT DO NOTHING').run(h, body.length, body); ins('component', { name, owner_skill: owner, hash: h });
    const text = body.toString('utf8'); if (Buffer.from(text).equals(body) && text.includes('⟦')) setComponentRefs(d, name, text);
  };
  // 雛形。保存用のテキストに雛形があるときは、schema.sql が入れた雛形の行を、保存用の行に入れ替える(雛形を直した結果を、作り直しのあとも保つ)
  const tpl = jl(path.join(dir, '雛形.jsonl'));
  if (tpl.length) {
    d.exec('DELETE FROM template_doc_line; DELETE FROM template_column; DELETE FROM template_text; DELETE FROM template_section; DELETE FROM template;');
    for (const { 表: t, ...r } of tpl) ins(t, r);
    for (const r of tpl.filter((x) => x.表 === 'template')) d.prepare('UPDATE template SET version = ? WHERE form = ?').run(r.version, r.form);
  }
  for (const { 表: t, ...r } of jl(path.join(dir, 'ツール.jsonl'))) ins(t, r);
  for (const p of walk(path.join(dir, 'shared/files'))) component(`shared/${p}`, null, path.join(dir, 'shared/files', p));
  // 前の版の行は、もう通った記録なので、「計算し直していない」の記録(文を入れたときに付く)を外して入れ、すぐに付け直す。新しい版を入れる前には、作り直すコマンドが計算し直す(refreshDup)
  const putVersion = (row) => { const dirty = d.prepare('SELECT 1 FROM calc_dirty').get(); if (dirty) d.exec('DELETE FROM calc_dirty'); ins('skill_version', row); if (dirty) d.exec('INSERT INTO calc_dirty VALUES(1) ON CONFLICT DO NOTHING'); };
  const needRuns = new Map(); // 版のファイルが持つ、動かした記録
  const laterVersions = []; // 2 つ目からの版は、必要な物の決まりのトリガー(skill_version_need_hit)が、文と部品と読んだ記録の全部を見るので、全部を読んだあとに入れる
  for (const name of fs.readdirSync(path.join(dir, 'skills')).sort()) {
    const base = path.join(dir, 'skills', name); const [sk, ...extra] = jl(path.join(base, 'スキル.jsonl')); const form = sk.form;
    ins('skill', { name, ...sk }); for (const e of extra) if (e.place) ins('sf_skill_place', { skill: name, ...e.place });
    extra.forEach((e, k) => { if (e.meta) ins('skill_meta', { skill: name, seq: k + 1, ...e.meta }); if (e.need) ins('skill_need', { skill: name, ...e.need }); if (e.toc) ins('condition_toc', { skill: name }); if (e.waiver) ins('skill_file_waiver', { skill: name, ...e.waiver }); });
    for (const p of walk(path.join(base, 'files'))) component(`${name}/${p}`, name, path.join(base, 'files', p));
    for (const f of jl(path.join(base, '割り当て.jsonl'))) ins('skill_file', { skill: name, ...f });
    // 版のファイルを、番号、日時、中身の値の順に並べ、1 から番号を振り直す。前の版と同じ中身の値の版は、入れない
    const versions = (fs.existsSync(path.join(base, '版')) ? fs.readdirSync(path.join(base, '版')).sort() : []).map((f) => ({ no: Number(f.slice(0, 4)), content_hash: f.slice(5, 17), ...JSON.parse(fs.readFileSync(path.join(base, '版', f), 'utf8')) }))
      .sort((a, b) => a.no - b.no || (a.made_at < b.made_at ? -1 : a.made_at > b.made_at ? 1 : 0) || (a.content_hash < b.content_hash ? -1 : 1));
    for (const v of versions) for (const x of v.動かした記録 ?? []) needRuns.set(JSON.stringify([name, x.item, v.content_hash]), { skill: name, content_hash: v.content_hash, ...x });
    let vno = 0; let last = null; const verOf = new Map();
    for (const v of versions) { if (v.content_hash === last) continue; const row = { skill: name, version: ++vno, content_hash: v.content_hash, made_at: v.made_at, reason: v.reason }; if (vno === 1) putVersion(row); else laterVersions.push(row); last = v.content_hash; verOf.set(v.content_hash, vno); }
    for (const f of fs.existsSync(path.join(base, '検査')) ? walk(path.join(base, '検査')).sort() : []) {
      const { problems, whole_scope, conditions_scope, conditions_passed, conditions_outside, completed_runs, ...c } = JSON.parse(fs.readFileSync(path.join(base, '検査', f), 'utf8'));
      ins('sf_check', { skill: name, ...c, version: c.content_hash == null ? null : verOf.get(c.content_hash) ?? null }); // 検査が指す版は、中身の値から決め直す
      if (whole_scope != null) ins('sf_check_test', { skill: name, ran_at: c.ran_at, whole_scope, conditions_scope, conditions_passed, conditions_outside, completed_runs });
      for (const p of problems) { const row = { skill: name, ran_at: c.ran_at, kind: c.kind, ...p }; if (afterSeal(row)) lateProblems.push(row); else ins('sf_check_problem', row); }
    }
    if (form === ETC) continue;
    const num = numberer(d, name); const numAll = (r, owner = null) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, num(v, owner)]));
    d.prepare('UPDATE skill SET purpose = ? WHERE name = ?').run(num(sk.purpose), name);
    for (const e of extra) if (e.guide) ins('skill_guide', { skill: name, sample_command: num(e.guide.sample_command) });
    const seqOf = {}; const next = (k) => (seqOf[k] = (seqOf[k] ?? 0) + 1);
    for (const r of jl(path.join(base, '箇条書き.jsonl'))) ins('skill_bullet', { skill: name, form, seq: next('b' + r.section), ...numAll(r) });
    for (const r of jl(path.join(base, '章の文.jsonl'))) ins('skill_text', { skill: name, form, seq: next('t' + r.section), ...(r.kind === '文' ? numAll(r) : r) });
    jl(path.join(base, '開始時の入力.jsonl')).forEach((r, k) => ins('skill_input', { skill: name, form, seq: k + 1, ...numAll(r) }));
    jl(path.join(base, '最終出力.jsonl')).forEach((r, k) => ins('skill_output', { skill: name, form, seq: k + 1, ...numAll(r) }));
    jl(path.join(base, 'phase.jsonl')).forEach((r, k) => ins('phase', { skill: name, form, seq: k + 1, ...r }));
    for (const r of jl(path.join(base, 'step.jsonl'))) ins('step', { skill: name, seq: next('s' + r.phase_key), ...r });
    jl(path.join(base, '段.jsonl')).forEach((r, k) => ins('stage', { skill: name, seq: k + 1, ...r }));
    jl(path.join(base, 'チェックポイント.jsonl')).forEach((r, k) => {
      const { stages, ...c } = r; ins('checkpoint', { skill: name, seq: k + 1, ...numAll(c) });
      stages.forEach((g, n) => ins('checkpoint_stage', { skill: name, checkpoint_key: c.checkpoint_key, stage_key: g, seq: n + 1 }));
    });
    jl(path.join(base, '前提ツール.jsonl')).forEach((r, k) => {
      const { steps, ...t } = r;
      ins('skill_tool', { skill: name, form, seq: k + 1, ...numAll(t) }); for (const key of steps) ins('skill_tool_step', { skill: name, tool: t.tool, step_key: key });
    });
    for (const l of jl(path.join(base, '本文.jsonl'))) insertLine(d, name, l.step, next('l' + l.step), l, num);
    for (const r of jl(path.join(base, '合格の条件.jsonl'))) ins('phase_condition', { skill: name, seq: next('c' + r.phase_key), ...numAll(r) });
    jl(path.join(base, '中間成果物.jsonl')).forEach((r, k) => ins('skill_artifact', { skill: name, seq: k + 1, ...numAll(r) }));
    for (const r of jl(path.join(base, '確認の決め方.jsonl'))) ins('step_decision', { skill: name, ...numAll(r) });
    jl(path.join(base, '見本.jsonl')).forEach((r, k) => ins('skill_sample', { skill: name, seq: k + 1, ...r }));
    jl(path.join(base, '使用するスクリプト.jsonl')).forEach((r, k) => ins('skill_script_note', { skill: name, seq: k + 1, ...numAll(r) }));
    jl(path.join(base, '使用するリファレンス.jsonl')).forEach((r, k) => ins('skill_reference', { skill: name, seq: k + 1, ...numAll(r) }));
  }
  for (const b of jl(path.join(dir, 'zip.jsonl'))) { const { skills: list, ...r } = b; ins('bundle', r); list.forEach((s, k) => ins('bundle_skill', { bundle: b.name, skill: s, seq: k + 1 })); }
  for (const r of jl(path.join(dir, '前の名前.jsonl'))) ins('skill_rename', r);
  loadRules(d, fs.existsSync(path.join(dir, '規約')) ? path.join(dir, '規約') : RULES_DIR); // 前の版の保存用のテキストは、規約を持たないので、設計のフォルダの規約を読む
  if (EXT.saved) for (const e of fs.existsSync(path.join(dir, 'skills')) ? fs.readdirSync(path.join(dir, 'skills')) : []) for (const { 表: t, ...r } of jl(path.join(dir, 'skills', e, EXT.saved.file))) ins(t, { skill: e, ...r });
  refreshFacts(d);
  // 規約の条件を止めるための表は、文とファイルの中身から作り直す。前からある違反の一覧は、保存用のテキストから読む
  for (const { 表: t, ...r } of jl(path.join(dir, '目的.jsonl'))) ins(t, r);
  { // 操作の一覧と決まった文は、保存用のテキストにあるときは、schema が入れた始めの行を、保存用の行に入れ替える。ない(前の版の)ときは、始めの行を使い、同じ字の型は入れない
    const rows = jl(path.join(dir, '一覧.jsonl')); const has = rows.some((r) => r.表 === 'sentence_op');
    if (has) d.exec('DELETE FROM sentence_op_form; DELETE FROM sentence_op; DELETE FROM sentence_type_param; DELETE FROM sentence_type;');
    for (const { 表: t, ...r } of rows) { if (!has && t === 'sentence_type' && d.prepare('SELECT 1 FROM sentence_type WHERE form = ?').get(r.form)) continue; ins(t, r); } }
  const late = []; const reads = []; for (const { 表: t, ...r } of jl(path.join(dir, '規約の表.jsonl'))) if (t === 'need_read') reads.push(r); else if (t === 'stop_use' || t === 'need_run') late.push([t, r]); else ins(t, r);
  commonPurpose(d); // 上の refreshFacts は、表 sf_common_file を読むより前に動く。ここで入れないと、作り直した DB だけ、共通のファイルの目的が空になる
  refreshCommonLinks(d); // 共通のファイルを読む行と名指す行は、部品の中身から作り直す(表 sf_common_file は、上の行で読んだ)
  fillRuleColumns(d); // 取り込み中の記録は、最後まで入れたままにする(前からある違反の一覧と、旧のスキルの記録は、取り込みの間だけ、入れられる)
  relinkTypes(d);
  if (fs.existsSync(path.join(dir, '共通step.json'))) foldSteps(d); // 元の DB が共通の step にまとめていたときは、まとめ直す
  for (const r of needRuns.values()) late.push(['need_run', r]);
  for (const [t, r] of late) ins(t, r); // 理由 7 と、動かした記録は、聞く step が共通の step になったあとでないと入らない
  putReads(d, reads); // 読んで「通す」と決めた行は、文の番号が決まり、共通の step にまとめたあとで、今の番号の文に当てて入れる。2 つ目からの版の行より前
  for (const row of laterVersions) putVersion(row);
  for (const r of jl(path.join(dir, '前からある違反.jsonl'))) ins('violation_known', r);
  for (const r of jl(path.join(dir, '指摘.jsonl'))) ins('finding', r);
  for (const { 表: t, ...r } of jl(path.join(dir, '旧と新.jsonl')).sort((a, b) => (b.表 === 'sf_old_skill') - (a.表 === 'sf_old_skill'))) ins(t, r);
  for (const p of walk(path.join(dir, BACK_DIR))) { const i = p.indexOf('/'); ins('back_file', { skill: p.slice(0, i), path: p.slice(i + 1), body: fs.readFileSync(path.join(dir, BACK_DIR, p)) }); }
  for (const { 表: t, ...r } of jl(path.join(dir, '検証の記録.jsonl'))) ins(t, r);
  d.exec('DELETE FROM legacy_load');
  { // テスト計画書は、スキルの行を全部読み直したあとに、作った順をなぞって読み直す(確定するときに、スキルの行と突き合わせる。確定した計画は、子の行の追加を断り、判定の記録は、確定した計画の、閉じていない実行にだけ入るため)
    const of = (t) => planRows.filter((r) => r.表 === t).map(({ 表: _, ...r }) => r);
    for (const p of of('test_plan')) ins('test_plan', { ...p, status: '下書き' });
    for (const t of TEST_PLAN_TABLES) if (!['test_plan', 'test_run', 'test_verdict'].includes(t)) for (const r of of(t)) ins(t, r);
    for (const p of of('test_plan')) { if (p.status !== '下書き') d.prepare("UPDATE test_plan SET status = 'ケース確定' WHERE skill = ?").run(p.skill); if (p.status === 'シナリオ確定') d.prepare("UPDATE test_plan SET status = 'シナリオ確定' WHERE skill = ?").run(p.skill); }
    for (const r of lateProblems) ins('sf_check_problem', r);
    // 判定の記録は、その時の計画書で閉じた行である。あとから計画書にケースを足したり、下書きに戻したりした置き場では、今の計画書と照らす 2 つのトリガーが、前の記録を断って、作り直せない。前の記録を入れる間だけ外し、同じ文で戻す(ふだんの書き込みでは、外れない)
    const held = ['run_needs_sealed_plan', 'run_close_needs_all'].map((t) => ({ t, sql: d.prepare("SELECT sql FROM sqlite_schema WHERE type = 'trigger' AND name = ?").get(t).sql })); for (const h of held) d.exec(`DROP TRIGGER ${h.t}`);
    for (const r of of('test_run')) ins('test_run', { ...r, closed: 0 }); for (const r of of('test_verdict')) ins('test_verdict', r);
    for (const r of of('test_run')) if (r.closed) d.prepare('UPDATE test_run SET closed = 1 WHERE skill = ? AND ran_at = ?').run(r.skill, r.ran_at);
    for (const h of held) d.exec(h.sql); }
  if (opt.tx !== false) d.exec('COMMIT');
  return d;
}
// step の本文の 1 行を入れる。l は、本文.jsonl の 1 行と同じ形({kind, lang, text, route, question, choice})
// put は、1 行を入れる関数。拡張が、断った理由に説明を付けるときに差し替える
export function insertLine(d, skill, stepKey, seq, l, num, put = insert) {
  const at = { skill, step_key: stepKey };
  put(d, 'step_line', { ...at, seq, kind: l.kind, lang: l.lang, text: l.kind === '文' ? num(l.text, stepKey) : l.text });
  const numAll = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, num(v, stepKey)]));
  (l.route ?? []).forEach((r, k) => put(d, 'step_route', { ...at, line_seq: seq, item_seq: k + 1, ...numAll(r) }));
  if (l.question) put(d, 'step_question', { ...at, line_seq: seq, ...numAll(l.question) });
  if (l.choice) put(d, 'step_choice', { ...at, line_seq: seq, ...numAll(l.choice) });
}
// 共通のフォルダのファイルは、表 skill_file に行がないので、表 sf_common_file から読む(読まないと、直しのたびに目的が消えて、目的の文の検査も外れる)
function commonPurpose(d) {
  for (const f of q(d, "SELECT s.path, s.component, c.body FROM sf_common_file s JOIN component p ON p.name = s.component JOIN content_body c ON c.hash = p.hash WHERE s.path GLOB 'scripts/*'")) d.prepare('UPDATE component SET purpose = ? WHERE name = ?').run(scriptPurpose(f.path, Buffer.from(f.body).toString('utf8')), f.component);
}
// 部品の中身から読む表(目的、終了コード、読む部品)を、作り直す。中身は、割り当てたスキルの今の番号と名前にしてから読む
export function refreshFacts(d) {
  d.exec('DELETE FROM component_need; DELETE FROM component_exit_code;');
  const files = q(d, "SELECT f.skill, f.path, f.component, p.templated, c.body FROM skill_file f JOIN component p ON p.name = f.component JOIN content_body c ON c.hash = p.hash WHERE f.path GLOB 'scripts/*' ORDER BY f.component, f.path, f.skill");
  const place = new Map(q(d, "SELECT skill, path, component FROM skill_file WHERE source = '部品'").map((r) => [`${r.skill}\n${r.path}`, r.component])); const seen = new Set();
  const need = d.prepare('INSERT INTO component_need(component, needed) VALUES(?,?) ON CONFLICT DO NOTHING');
  d.exec("UPDATE component SET purpose = NULL");
  commonPurpose(d);
  for (const f of files) {
    const facts = scriptFacts(f.path, componentBody(d, f.skill, f.component, f.body, f.templated));
    if (!seen.has(f.component)) { seen.add(f.component); d.prepare('UPDATE component SET purpose = ? WHERE name = ?').run(facts.purpose, f.component); for (const code of facts.codes) insert(d, 'component_exit_code', { component: f.component, code }); }
    for (const target of facts.imports) { const needed = place.get(`${f.skill}\n${target}`); if (!needed || needed === f.component) continue; try { need.run(f.component, needed); } catch { /* 共通の部品が専用の部品を読む組は、トリガーが拒否する */ } }
  }
}
