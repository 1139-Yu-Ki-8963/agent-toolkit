#!/usr/bin/env node
// 目的: 文を、外部のツール(textlint と、形態素解析の kuromojin)にかけて、結果を返すか DB に書く。スキル自体を確かめる 3 本のうちの 2 本目。
//       1. 外部の lint: DB の行が持つ文と、スクリプト、SQL、HTML、JSON の中の読まれる文(画面の文.mjs が取り出す)を textlint にかけ、指摘を、表、主キー、列、行の番号で返す。文の中の、ファイルを指すパスの先があるかも確かめる
//       2. 文の分析: 日本語の文を、単語と品詞に分けて、1 つの文の動作の数、動作で終わるか、「データ」などの語の前の「何の」、計算で決まる動作の語を調べる
// 引数: なし(部品として読み込む)
// 読むもの: DB。textlint と、その設定(環境変数 TEXTLINT_BIN、TEXTLINT_CONFIG)。kuromojin(環境変数 SKILL_DATA_CHECK_TOOLS のフォルダか、決まった場所の、共有のツールの置き場)
// 書くもの: 一時フォルダの 1 つのファイル。渡された DB の表 finding
// 終了コード: なし
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { kindOf, shownText } from './画面の文.mjs';

// ======== 1. 外部の lint ========
// 検査の相手は、書き出した md でなく、DB の行である。指摘は、DB の行を指すので、直しも DB の行に行う。
// 文を持つ表と列。部品(component)の body は、md のファイルになる中身(リファレンスの文書など)。
export const TEXT_COLS = [['skill', 'title'], ['skill', 'description'], ['skill', 'purpose'], ['skill_bullet', 'text'], ['skill_text', 'text'], ['skill_input', 'how'], ['skill_output', 'how'],
  ['step', 'name'], ['phase', 'name'], ['step_line', 'text'], ['step_question', 'text'], ['step_choice', 'reason'], ['phase_condition', 'text'], ['skill_reference', 'content'], ['component', 'purpose']];
const q = (db, sql, ...a) => db.prepare(sql).all(...a);
const pkOf = (db, t) => q(db, 'SELECT name FROM pragma_table_info(?) WHERE pk > 0 ORDER BY pk', t).map((r) => r.name);

// 文を持つ行の全部。1 件が、1 つの行の 1 つの列。bodies が真のときは、md になる部品の中身と、スクリプト、SQL、HTML、JSON の中の読まれる文も入れる。共通のフォルダのファイルも見る。読まれる文の行の番号は、取り出した文の中の番号で、ファイルの行の番号ではない
export function textRows(db, { bodies = false, cols = TEXT_COLS } = {}) {
  const out = [];
  for (const [tbl, col] of cols) { const pk = pkOf(db, tbl);
    for (const r of q(db, `SELECT * FROM ${/^step_(line|route|question|choice)$/.test(tbl) ? `${tbl}_all` : ['skill_bullet', 'skill_text'].includes(tbl) ? `${tbl}_v` : tbl}`)) { const v = r[col]; if (v == null || v === '') continue; out.push({ tbl, col, pk: pk.map((k) => r[k]).join('/'), skill: r.skill ?? (tbl === 'skill' ? r.name : r.owner_skill ?? ''), text: String(v) }); } }
  if (bodies) { const seen = new Set();
    for (const r of q(db, 'SELECT p.name, p.owner_skill, f.path, c.body FROM component p JOIN content_body c ON c.hash = p.hash JOIN (SELECT component, path FROM skill_file UNION SELECT component, path FROM sf_common_file) f ON f.component = p.name ORDER BY p.name, f.path')) {
      const md = r.path.endsWith('.md'); if (seen.has(r.name) || (!md && !kindOf(r.path))) continue; seen.add(r.name);
      const text = md ? Buffer.from(r.body).toString('utf8') : shownText(r.path, r.body).join('\n\n'); if (text) out.push({ tbl: 'component', col: 'body', pk: r.name, skill: r.owner_skill ?? '', text }); } }
  return out;
}
export const rowKey = (r) => `${r.tbl}\t${r.col}\t${r.pk}`;

// textlint の場所。見つからないときは null(検査は「未確認」になる)
export function textlintTool() {
  const bin = process.env.TEXTLINT_BIN ?? '/run/current-system/sw/share/textlint/node_modules/textlint/bin/textlint.js';
  const config = process.env.TEXTLINT_CONFIG ?? path.join(os.homedir(), 'agent-home', 'textlint', '.textlintrc.json');
  return fs.existsSync(bin) && fs.existsSync(config) ? { bin, config } : null;
}
// 行の一覧を、1 つのファイルにして textlint にかける。戻り値は、指摘の一覧(ツールがないときは null)。
// 1 つの指摘は、表、列、主キー、行の中の行の番号、その行の文、決まりの名前、指摘の文を持つ
export function lintRows(rows) {
  const tool = textlintTool(); if (!tool) return null; if (!rows.length) return [];
  const lines = []; const map = [];
  for (const r of rows) { r.text.split('\n').forEach((s, i) => { lines.push(s); map.push({ r, line: i + 1, s }); }); lines.push(''); map.push(null); }
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'dbの文-')); const f = path.join(dir, '文.md');
  try {
    fs.writeFileSync(f, lines.join('\n'));
    const r = spawnSync(process.execPath, [tool.bin, '--config', tool.config, '--rulesdir', path.dirname(tool.config), '-f', 'json', f], { encoding: 'utf8', cwd: path.dirname(tool.config), maxBuffer: 1e9 });
    if (!r.stdout) throw new Error(`textlint を動かせない: ${(r.stderr || '').trim().split('\n').pop()}`);
    return JSON.parse(r.stdout).flatMap((x) => x.messages).map((m) => { const at = map[m.line - 1]; return at && { tbl: at.r.tbl, col: at.r.col, pk: at.r.pk, skill: at.r.skill, line: at.line, text: at.s, rule: m.ruleId, message: m.message }; }).filter(Boolean);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// 指摘が「前からある」かを決めるキー。行の番号と主キーは、行を追加するとずれるので、表、列、その行の文、指摘の文で見る
export const lintKey = (f) => `${f.tbl}\t${f.col}\t${f.text}\t${f.message}`;

// 文の中の、ファイルを指すパス(references/、assets/、scripts/ で始まる)のうち、そのスキルのファイルの割り当てにないもの。
// 部品を指す参照記号(⟦番号⟧)は、外部キーが止めるので、ここでは、文に直接書いたパスだけを見る
export function pathFindings(db, rows) {
  const have = new Set(q(db, 'SELECT skill, path FROM skill_file').map((r) => `${r.skill}\n${r.path}`)); const out = [];
  for (const r of rows) { if (!r.skill || r.tbl === 'component') continue;
    r.text.split('\n').forEach((s, i) => { for (const m of s.matchAll(/(?<![\w/.<>-])((?:references|assets|scripts)\/[^\s`"'<>()（）「」、。|*]+\.[a-z0-9]{1,5})(?![\w-])/g)) {
      if (/[<{$]/.test(m[1]) || have.has(`${r.skill}\n${m[1]}`)) continue;
      out.push({ tbl: r.tbl, col: r.col, pk: r.pk, skill: r.skill, line: i + 1, text: s, rule: '切れたリンク', message: `ファイル ${m[1]} が、このスキルにない` }); }
      // スキルのフォルダの外を指すパスは、zip の「共通」のフォルダだけを許す
      for (const m of s.matchAll(/\.\.\/(?!共通\/)[^\s`"'<>()（）「」、。|*]*/g)) out.push({ tbl: r.tbl, col: r.col, pk: r.pk, skill: r.skill, line: i + 1, text: s, rule: 'スキルの外を指すパス', message: `スキルのフォルダの外を指すパス ${m[0]} がある(外を指せるのは、../共通/ だけ)` }); }); }
  return out;
}

// 書かないと決めた語(表 ng_text)がある行。見る表と列は、行を入れるときに止めるトリガー(schema.sql の ng_ で始まるトリガー)と同じにする
// 今あるスキルの取り込みと直しは、トリガーが休む間(表 legacy_load に行がある間)に行を入れる。ここで見つけて、直しで新しく増えた分を、版を登録するときに断る
export const WORD_COLS = [['skill', 'description'], ['skill', 'purpose'], ['skill_bullet', 'text'], ['skill_text', 'text'], ['skill_input', 'how'], ['skill_input', 'fallback'], ['skill_input', 'name'], ['skill_output', 'how'], ['skill_output', 'name'],
  ['phase_condition', 'text'], ['step_line', 'text'], ['step_question', 'text'], ['step_choice', 'name'], ['step_choice', 'reason'], ['step_choice', 'next_action']];
export function wordFindings(db) {
  const hit = db.prepare('SELECT pattern, why FROM ng_text WHERE ? GLOB pattern ORDER BY pattern'); const out = [];
  for (const r of textRows(db, { cols: WORD_COLS })) for (const { pattern, why } of hit.all(r.text)) {
    const word = pattern.replace(/^\*|\*$/g, ''); const message = `${/[^\p{C}\s]/u.test(word) ? `「${word}」は、` : ''}書かないと決めた語(${why})`;
    const lines = r.text.split('\n').map((text, i) => ({ line: i + 1, text })); const at = lines.filter((l) => hit.all(l.text).some((h) => h.pattern === pattern));
    for (const l of at.length ? at : [{ line: 1, text: r.text }]) out.push({ tbl: r.tbl, col: r.col, pk: r.pk, skill: r.skill, line: l.line, text: l.text, rule: '書かない語', message }); // 行をまたいで当たる形は、文の全部を 1 か所とする
  }
  return out;
}
// 書かない語の指摘のキーの一覧。同じ文が 2 か所以上にあるときは、2 か所目から番号を付ける(前からある文を、別の step に写した分も、新しく増えたと分かる)
export const wordKeys = (list) => { const n = new Map(); return list.map((f) => { const k = lintKey(f); n.set(k, (n.get(k) ?? 0) + 1); return n.get(k) > 1 ? `${k}(${n.get(k)} か所目)` : k; }); };
// 指摘のキーから、直す行を表 finding で探す
export function findingAt(db, hit) {
  const [tbl, col, text, rest] = hit.split('\t'); const [, message, n] = /^([\s\S]*?)(?:\((\d+) か所目\))?$/.exec(rest);
  return { tbl, col, text, message, at: db.prepare('SELECT pk, line, rule FROM finding WHERE tbl = ? AND col = ? AND text = ? AND message = ? ORDER BY pk, line LIMIT 1 OFFSET ?').get(tbl, col, text, message, (n ?? 1) - 1) };
}
// 文の検査の全部を行い、指摘の表(finding)の、作り直せる行(textlint と、書かない語と、切れたリンク)を入れ替える。戻り値は、textlint を使えたか
export function storeFindings(db) {
  const rows = textRows(db, { bodies: true }); const lint = lintRows(rows);
  db.exec("DELETE FROM finding WHERE source IN ('textlint', '書かない語', '切れたリンク') AND state = '前からある'");
  putFindings(db, 'textlint', lint ?? []); putFindings(db, '書かない語', wordFindings(db)); putFindings(db, '切れたリンク', pathFindings(db, rows)); return lint !== null;
}
export function putFindings(db, source, list) {
  const ins = db.prepare('INSERT INTO finding(source, tbl, pk, col, line, rule, message, text) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING');
  for (const f of list) ins.run(source, f.tbl, f.pk, f.col, f.line, f.rule ?? source, f.message, f.text);
}
// 直しのあとに、文が変わった行だけを検査する。戻り値は、新しい指摘(前からある指摘と同じ、表、列、行の文、指摘の文のものは除く)と、textlint を使えたか
export function checkChanged(db, before) {
  const after = textRows(db, { bodies: true }); const changed = after.filter((r) => before.get(rowKey(r)) !== r.text); const live = new Set(after.map(rowKey));
  const known = new Set(q(db, 'SELECT tbl, col, text, message FROM finding').map(lintKey));
  const lint = changed.length ? lintRows(changed) : []; const found = [...(lint ?? []).map((f) => ({ ...f, source: 'textlint' })), ...pathFindings(db, changed).map((f) => ({ ...f, source: '切れたリンク' }))];
  // 文が変わった行と、なくなった行の、作り直せる指摘を消してから、今の指摘を入れる
  const del = db.prepare("DELETE FROM finding WHERE source IN ('textlint', '切れたリンク') AND state = '前からある' AND tbl = ? AND col = ? AND pk = ?");
  for (const r of changed) del.run(r.tbl, r.col, r.pk);
  for (const k of before.keys()) if (!live.has(k)) { const [tbl, col, pk] = k.split('\t'); del.run(tbl, col, pk); }
  for (const s of ['textlint', '切れたリンク']) putFindings(db, s, found.filter((f) => f.source === s));
  db.exec("DELETE FROM finding WHERE source = '書かない語' AND state = '前からある'"); putFindings(db, '書かない語', wordFindings(db)); // 外のツールを起動しないので、全部の行を見直す
  return { fresh: found.filter((f) => !known.has(lintKey(f))), linted: lint !== null, changed: changed.length };
}
// 1 つの DB の文の全部の、textlint の指摘のキー。直す前の中身の指摘を集めるのに使う(textlint がないときは null)
export const lintKeys = (db, more = []) => lintRows([...(db ? textRows(db, { bodies: true }) : []), ...more])?.map(lintKey) ?? null;
// 共通のフォルダのファイル(パスと中身の Map)の中の、読まれる文と、1 行目の「目的:」。表と列の名前は、textRows の部品の行と同じにする
export const commonRows = (files) => [...files].flatMap(([p, body]) => { const row = (col, text) => (text ? [{ tbl: 'component', col, pk: p, skill: '', text }] : []); const s = Buffer.from(body).toString('utf8');
  return [...row('body', p.endsWith('.md') ? s : kindOf(p) ? shownText(p, body).join('\n\n') : ''), ...row('purpose', /^(?:\/\/|--) 目的: (.+)$/m.exec(s.slice(0, 6000))?.[1])]; });
export const snapshot = (db) => new Map(textRows(db, { bodies: true }).map((r) => [rowKey(r), r.text]));

// ======== 2. 文の分析 ========
// 形態素解析のパッケージがないときは、TOKENIZER が null になる(検査は「未確認」になる)。ツールの版は、ANALYZER に入る。版が変わると、答えが変わることがあるので、結果と一緒に残す。
const base = process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools'; let T = null; let version = null;
if (fs.existsSync(path.join(base, 'node_modules', 'kuromojin'))) { try { const req = createRequire(path.join(base, 'package.json')); T = await req('kuromojin').getTokenizer(); version = `kuromojin ${req('kuromojin/package.json').version}、kuromoji ${req('kuromoji/package.json').version}(辞書は、kuromoji のパッケージの中)`; } catch { T = null; } }
export const TOKENIZER = T; export const ANALYZER = version;
const tok = (s) => T.tokenize(s);
// 動作として数えない動詞(状態を言う動詞)
const STATE = /^(ある|いる|なる|できる|よる|違う|当たる|含む|持つ)$/; const act = (x) => x && x.pos === '動詞' && !STATE.test(x.basic_form);
// 1 つの文の、動作の数。数えるのは、文の最後の動作と、動作をつなぐ形(「〜し、」「〜して、」「〜してから」)の動詞。
// 数えないもの: 条件の部分(「〜ときは、」の前)。かぎかっこの中。方法を言う「〜を付けて実行する」のような、読点のない「〜て」。
export function actions(text) {
  let s = String(text).replace(/「[^「」]*」/g, 'Y').replace(/`[^`]*`/g, 'Y').replace(/。$/, ''); const c = [...s.matchAll(/(とき|場合|あと|うえ)(だけ|には?|は|で|も)?、/g)].pop(); if (c) s = s.slice(c.index + c[0].length);
  const t = tok(s); const v = [];
  for (let i = 0; i < t.length; i++) { if (!act(t[i])) continue; let a = i + 1; while (t[a] && t[a].pos === '動詞' && t[a].pos_detail_1 !== '自立') a++; const x = t[a]; const y = t[a + 1];
    const name = (t[i].basic_form === 'する' && t[i - 1]?.pos === '名詞' ? t[i - 1].surface_form : '') + t[i].basic_form;
    if ((x?.surface_form === '、' && /連用/.test(t[a - 1].conjugated_form)) || (/^(て|で)$/.test(x?.surface_form) && x.pos === '助詞' && /^(、|から)$/.test(y?.surface_form)) || x?.surface_form === 'てから' || !t.slice(i + 1).some(act)) v.push(name); }
  return v;
}
// できることの欄(「〜できる」)の、動作の数。短い欄なので、読点のない「見つけて直す」も 2 つと数える。「確認できる」のように、名詞に「できる」が付く形は、その名詞を 1 つの動作と数える
export function goalActions(text) {
  const s = String(text).replace(/。$/, ''); const t = tok(s.replace(/(することが|ことが)?できる$/, '')); const last = t.at(-1);
  const v = t.filter((x, i) => act(x) && x.pos_detail_1 === '自立' && (!t.slice(i + 1).some(act) || (/連用/.test(x.conjugated_form) && /^(て|、)$/.test(t[i + 1]?.surface_form)))).map((x) => x.basic_form);
  if (/できる$/.test(s) && last?.pos === '名詞' && last.pos_detail_1 === 'サ変接続' && !/する$/.test(v.at(-1) ?? '')) v.push(`${last.surface_form}する`);
  return v;
}
// 文が、動作で終わるか。最後の助動詞(た、ます、れる)を除いた語が、動詞のときだけ、動作で終わる(「〜です。」は、名詞に助動詞が付く形なので、動作で終わらない)
export const endsWithAction = (text) => { const t = tok(String(text).replace(/。$/, '')).filter((x) => x.pos !== '記号'); let i = t.length - 1; while (i > 0 && t[i].pos === '助動詞') i--; return t[i]?.pos === '動詞'; };
// 「データ」「情報」「内容」「結果」の前の「何の」が、登録した名前(かぎかっこの名前)でない所
export function looseWords(text, names) { const N = new Set(names); const out = []; for (const m of String(text).matchAll(/(.{0,30}?)(データ|情報|内容|結果)(?=[をがはにのとも、。])/g)) { const p = /「([^」]+)」の$/.exec(m[1]); if (!p || !N.has(p[1])) out.push(m[2]); } return out; }
// 計算で決まる動作の語(AI の step にあると、スクリプトに移す候補になる)
const COMPUTE = /^(数える|比べる|並べる|並べ替える|写す|足す|引く|割る|合計|集計|計算|照合|変換|抽出)/;
export const computeVerbs = (text) => { const t = tok(String(text)); return t.filter((x, i) => (x.pos === '動詞' && COMPUTE.test(x.basic_form)) || (x.pos === '名詞' && x.pos_detail_1 === 'サ変接続' && COMPUTE.test(x.surface_form) && t[i + 1]?.basic_form === 'する')).map((x) => x.basic_form === '*' ? x.surface_form : x.basic_form); };
export const sentences = (text) => String(text).split(/(?<=。)/).map((x) => x.trim()).filter((x) => x.length > 1);
