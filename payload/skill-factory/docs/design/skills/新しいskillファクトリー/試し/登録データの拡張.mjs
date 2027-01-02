// 目的: 設計担当の登録のコマンドに、登録データの JSON ファイルの分を足す。設計担当の 試し/拡張.mjs が、環境変数 SKILL_EXTENSION の指すこのファイルを読む
// このファイルの先頭では、設計担当の部品を読み込まない(読み込みが輪になる)。部品は load() の中で読む
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// AI の結果の確かめは、共有の 確かめる.mjs と 判定.sql で行うので、引数の並びを作り直し、止めた理由を標準出力の欄「問題」から読む。
// もとの一覧と突き合わせる step(表 sf_judge_over)は、壊す前の見本の鍵と引用の欄の値を持つ一覧と、鍵の欄の名前も渡す
function breakArgs(db, skill, thing, { dir, cols, sample }) {
  const key = db.prepare('SELECT o.key_col k FROM step_result r JOIN sf_judge_over o ON o.skill = r.skill AND o.step_key = r.step_key WHERE r.skill = ? AND r.artifact = ?').get(skill, thing)?.k;
  const sourced = db.prepare('SELECT q.col, q.source FROM step_result r JOIN sf_col_quote q ON q.skill = r.skill AND q.step_key = r.step_key WHERE r.skill = ? AND r.artifact = ? AND q.source IS NOT NULL').all(skill, thing);
  const more = [];
  if (key && Array.isArray(sample)) {
    const file = path.join(dir, 'source.json'); const quotes = [key, ...cols.filter((c) => c.type === '引用' && !sourced.some((q) => q.col === c.col)).map((c) => c.col)];
    fs.writeFileSync(file, JSON.stringify(sample.map((x) => Object.fromEntries(quotes.map((c) => [c, x?.[c]])))));
    more.push(`もと=${file}`, `鍵:=${key}`);
  }
  sourced.forEach((q, i) => { const f = path.join(dir, `source-${i}.txt`); fs.writeFileSync(f, db.prepare('SELECT body FROM sf_e2e_input WHERE skill = ? AND name = ?').get(skill, q.source)?.body ?? ''); more.push(`元:${q.source}:=${f}`); });
  const rules = path.join(dir, 'skill', 'scripts', 'shared', '判定.sql');
  return {
    argv: (form, data) => [rules, '--終了', '形=2', '--終了', 'もと=2', `形=${form}`, `結果=${data}`, ...more],
    reason: (r) => { try { const p = JSON.parse(r.stdout).問題[0]; return `${p.場所}: ${p.理由}`; } catch { return ''; } },
  };
}

export default {
  name: '登録データ',
  sql: [path.join(HERE, '受け渡し.sql')],
  saved: { file: '受け渡し.jsonl', tables: ['sf_form_skill', 'sf_e2e_input', 'sf_e2e_sample', 'sf_value_flow', 'sf_judge_over', 'sf_col_quote'] },
  load: async () => {
    const { SKILLS, fillForms, main } = await import('./登録データ.mjs'); const { runE2e } = await import('./通し.mjs'); const { main: fix } = await import('./直し.mjs');
    const { designUrl, common33 } = await import('./設計.mjs'); const { shownText } = await import(designUrl('試し/画面の文.mjs')); const shared = path.join(HERE, '..', '使うときの確かめ'); let texts;
    const read = () => [...fs.readdirSync(shared, { recursive: true }).filter((f) => /\.(mjs|js|sql)$/.test(f) && !f.split(path.sep).includes('tests')).map((f) => [path.basename(f), fs.readFileSync(path.join(shared, f))]), ...common33.readCommon(SKILLS)];
    return {
      given: () => (texts ??= new Set(read().map(([f, body]) => shownText(f, body).join('\n\n')).filter(Boolean))),
      ops: { '登録データを当てる': fillForms },
      commands: { '登録データ': main, '直し': fix },
      facts: (db, skill, hash) => { if (db.prepare('SELECT 1 FROM sf_form_skill WHERE skill = ?').get(skill)) runE2e(db, skill, hash); },
      blockers: (db, skill, hash) => [...db.prepare('SELECT why FROM sf_use_bad WHERE skill = ?').all(skill).map((r) => `外れ | 使う値 | ${r.why}`), ...db.prepare('SELECT why FROM sf_e2e_bad WHERE skill = ? AND content_hash = ?').all(skill, hash).map((r) => `外れ | 通しの実行 | ${r.why}`),
        ...db.prepare("SELECT hit FROM scan_hit WHERE skill = ? AND content_hash = ? AND tool = 'textlint'").all(skill, hash).map((r) => `外れ | 文の指摘 | ${r.hit}`)],
      breakArgs,
    };
  },
};
