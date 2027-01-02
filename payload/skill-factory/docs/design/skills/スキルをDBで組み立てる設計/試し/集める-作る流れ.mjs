// 目的: 会話の記録(jsonl)、作業のフォルダ、設定ファイルから、作る流れの事実の表(mf_fact_*)の行を作る。今ある表(mf_file など)には書かない
// 使い方: 登録する.mjs の op「作る流れの事実を集める」{ work, 会話の記録: [パス…], 作業のフォルダ, factory, 正本のフォルダ? }
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

// Bash のリダイレクトの書き先が認定.json なら、そのパス。ヒアドキュメントの本文は、コマンドでないので除く
function written(cmd) {
  const bare = cmd.replace(/<<-?[ \t]*["']?(\w+)["']?([^\n]*)\n[\s\S]*?\n[ \t]*\1(?=\n|$)/g, '$2');
  return /(?<![=<-])>>?[ \t]*["']?([^\s"'|;&<>]*assets\/guide\/認定\.json)/.exec(bare)?.[1] ?? '';
}
export function events(logPath) {
  const out = []; out.unread = []; const session = basename(logPath).replace(/\.jsonl$/, ''); let line = 0; const asks = new Set();
  const updated = new Set(); // 今あるファイルを書き換えた Write の呼び出し
  for (const raw of readFileSync(logPath, 'utf8').split('\n')) { try { for (const b of JSON.parse(raw).message?.content ?? []) if (b.type === 'tool_result' && /has been updated/i.test(typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? '').join(''))) updated.add(b.tool_use_id); } catch {} }
  for (const raw of readFileSync(logPath, 'utf8').split('\n')) {
    line++; if (!raw.trim()) continue; let row; try { row = JSON.parse(raw); } catch { out.unread.push(`${session} の ${line} 行目が JSON でない`); continue; } if (row.isSidechain) continue;
    let n = 0; const add = (kind, name = '', path = '', text = '') => out.push({ session: row.sessionId || session, line, n: n++, at: row.timestamp || '0', kind, name, path, text });
    if (row.isCompactSummary) { add('Compact'); continue; }
    const c = row.message?.content;
    if (row.type === 'user' && !row.isMeta) {
      if (typeof c === 'string') add('User', '', '', c);
      else for (const b of c ?? []) {
        if (b.type === 'text') add('User', '', '', b.text);
        if (b.type === 'tool_result' && asks.has(b.tool_use_id)) add('Answer', '', '', typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? '').join(''));
      }
    }
    if (row.type === 'assistant') for (const b of Array.isArray(c) ? c : []) {
      if (b.type === 'text') add('Text', '', '', b.text);
      if (b.type !== 'tool_use') continue; const i = b.input ?? {}; const p = String(i.file_path ?? '');
      if (b.name === 'Skill') add('Tool', 'Skill', String(i.skill ?? '').replace(/^.*:/, ''), String(i.args ?? ''));
      else if (b.name === 'Read') add('Tool', 'Read', p, i.offset || i.limit ? 'partial' : '');
      else if (b.name === 'Write' || b.name === 'Edit') add('Tool', 'Write', p, p.endsWith('/ui/state.json') ? String(i.content ?? i.new_string ?? '') : b.name === 'Edit' || updated.has(b.id) ? 'edit' : '');
      else if (b.name === 'Bash') { const c = String(i.command ?? ''); const cat = /^\s*cat\s+["']?([^\s"'|;&<>]*画面の作り方\.md)["']?\s*$/.exec(c)?.[1]; if (cat) add('Tool', 'Read', cat); else add('Tool', 'Bash', written(c), c); }
      else if (b.name === 'Agent' || b.name === 'Task') add('Tool', 'Agent', '', String(i.prompt ?? ''));
      else if (b.name === 'AskUserQuestion') { asks.add(b.id); add('Tool', 'AskUserQuestion'); }
    }
  }
  return out;
}
const files = (dir, rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((d) => { const r = rel ? `${rel}/${d.name}` : d.name; return d.isDirectory() ? (['node_modules', '.tools', '.git'].includes(d.name) ? [] : files(dir, r)) : d.isFile() ? [r] : []; });
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
// 分割設計書の章 3 の表の「作る順」と「スキルの名前」
export function design(file) {
  const part = readFileSync(file, 'utf8').split(/^## /m).find((s) => /^3\. /.test(s)) ?? '';
  const rows = [...part.matchAll(/^\|\s*(\d+)\s*\|\s*`?([a-z0-9-]+)`?\s*\|/gm)].map((m) => ({ ord: Number(m[1]), skill: m[2] }));
    return rows;
}
export function collectFlow(o) {
  const { work, factory } = o; const dir = o.作業のフォルダ;
  if (!work || !factory || !dir || !Array.isArray(o.会話の記録)) throw new Error('work、factory、作業のフォルダ、会話の記録(配列。なければ空)が要る');
  if (!existsSync(dir)) throw new Error(`作業のフォルダがない: ${dir}`);
  const unread = []; const rows = o.会話の記録.flatMap((f) => { const ev = events(f); unread.push(...ev.unread); if (!ev.length) unread.push(`${basename(f)} から出来事を 1 件も読めない`); return ev; }).map((e) => ({ 表: 'mf_fact_event', 値: { work, ...e } }));
  const cfgPath = join(factory, 'shared-files.local.json'); const cfg = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};
  const repoName = Object.values(cfg.bases ?? {}).find((v) => typeof v === 'string'); const named = repoName ? join(process.env.HOME, basename(repoName)) : ''; const repo = named && existsSync(named) ? named : '';
  rows.push({ 表: 'mf_fact_env', 値: { work, factory, repo, catalog: cfg.catalog ? 1 : 0 } });
  const plan = join(dir, '分割設計書.md'); if (existsSync(plan)) { if (!design(plan).length) unread.push('分割設計書の章 3 の表を読めない'); for (const d of design(plan)) rows.push({ 表: 'mf_fact_design', 値: { work, ...d } }); }
  const made = join(dir, 'skills'); const names = [...new Set([...(existsSync(made) ? readdirSync(made).filter((s) => statSync(join(made, s)).isDirectory()) : []), ...(existsSync(plan) ? design(plan).map((d) => d.skill) : [])])]; const own = names.flatMap((s) => [`skills/${s}`, `payload/skills/.claude/skills/${s}`]);
  if (repo && existsSync(repo) && own.length) { const g = spawnSync('git', ['-C', repo, 'status', '--porcelain', '--untracked-files=all', '--', ...own], { encoding: 'utf8' }); if (g.status === 0) rows.push({ 表: 'mf_fact_git', 値: { work, at: new Date().toISOString(), dirty: g.stdout.split('\n').filter(Boolean).length } }); }
  for (const skill of names) {
    for (const [place, base] of [['作業', existsSync(join(made, skill)) && join(made, skill)], ['正本', repo && [join(repo, 'payload/skills/.claude/skills', skill), join(repo, 'skills', skill)].find((x) => existsSync(x))]]) {
      if (base) for (const path of files(base)) rows.push({ 表: 'mf_fact_file', 値: { work, skill, place, path, hash: hash(join(base, path)) } });
    }
  }
  for (const why of new Set(unread)) rows.push({ 表: 'mf_fact_unread', 値: { work, why } });
  return rows;
}
