#!/usr/bin/env node
// 目的: Claude Code の PostToolUse hook から呼ばれ、変えたファイルを DESIGN.md から作った lint の設定で検査し、違反を標準エラーに出す
// 引数: なし(標準入力に PostToolUse の JSON を受け取る)
// 読むもの: 標準入力の JSON、.design-md-lint/runner.json、.design-md-lint/runner.schema.json、検査するファイル、プロジェクトの node_modules の lint
// 書くもの: なし(違反と、lint を動かせなかった理由を標準エラーに出す)
// 終了コード: 0 は違反なし、対象外のファイル。1 は、標準入力の JSON か runner.json か runner.schema.json を読めないか、runner.json が形に合わないか、lint を動かせなかったか、lint の出力を読めなかった(検査していない。書き込みは止めない)。2 は DESIGN.md の規則の違反か、CSS の構文の誤りで検査できないこと(標準エラーを AI へ返す)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// lint に渡すパスと違反の行を、どの OS でも同じ書き方にするために、区切りを「/」にそろえる
const slash = (p) => p.split(path.sep).join('/');

const fail = (reason, next) => { console.error(`design-md-lint: ${reason}。${next}`); process.exit(1); };
let input;
try { input = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { fail(`標準入力の PostToolUse の JSON を読めないので、検査していない(${e.message})`, '.claude/settings.json の hooks.PostToolUse から呼ばれているかを確かめる'); }
const file = input && input.tool_input && input.tool_input.file_path;
if (!file || !fs.existsSync(file)) process.exit(0);
// /tmp と /private/tmp のような別名の道筋でも、同じ場所として比べるために、実際の道筋に直す
const project = fs.realpathSync(path.resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || path.join(HERE, '..')));
const rel = slash(path.relative(project, fs.realpathSync(path.resolve(file))));
const isSample = rel.startsWith('.design-md-lint/samples/');
if (rel.startsWith('..') || rel.split('/').includes('node_modules') || (rel.startsWith('.design-md-lint/') && !isSample)) process.exit(0);

const RERUN = 'スキル setting-up-design-md-lint-hook をもう一度実行する';
let runner;
try { runner = JSON.parse(fs.readFileSync(path.join(HERE, 'runner.json'), 'utf8')); } catch (e) { fail(`${slash(path.join(HERE, 'runner.json'))} を読めない(${e.message})`, RERUN); }
let schema;
try { schema = JSON.parse(fs.readFileSync(path.join(HERE, 'runner.schema.json'), 'utf8')); } catch (e) { fail(`${slash(path.join(HERE, 'runner.schema.json'))} を読めない(${e.message})`, RERUN); }
// このファイルは Ajv のないプロジェクトの中で動くので、形のファイルが使う語だけを、Node の標準の機能で確かめる。知らない語は、確かめたことにしないために、外れとして返す
const KNOWN = ['$schema', 'type', 'additionalProperties', 'required', 'properties', 'minItems', 'items', 'enum', 'pattern', 'minLength'];
function shapeErrors(sc, v, at) {
  const unknown = Object.keys(sc).filter((k) => !KNOWN.includes(k));
  if (unknown.length) return [`${at}: 形のファイルの語 ${unknown.join('、')} を確かめられない`];
  if (sc.enum && !sc.enum.includes(v)) return [`${at}: ${sc.enum.join('、')} のどれでもない`];
  const type = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
  if (sc.type && sc.type !== type) return [`${at}: 型が ${sc.type} でない`];
  const out = [];
  if (type === 'string') {
    if (v.length < (sc.minLength || 0)) out.push(`${at}: 文字が足りない`);
    // 決まった書き方でない値は、次に使うコマンドの引数を誤らせるので、形のファイルの正規表現で先に見つける
    if (sc.pattern && !new RegExp(sc.pattern, 'u').test(v)) out.push(`${at}: 書き方が ${sc.pattern} に合わない`);
  }
  if (type === 'array') {
    if (v.length < (sc.minItems || 0)) out.push(`${at}: 件数が足りない`);
    if (sc.items) v.forEach((x, i) => out.push(...shapeErrors(sc.items, x, `${at}/${i}`)));
  }
  if (type === 'object') {
    for (const k of sc.required || []) if (!(k in v)) out.push(`${at}/${k}: 欄がない`);
    for (const k of Object.keys(v)) {
      if (sc.properties && sc.properties[k]) out.push(...shapeErrors(sc.properties[k], v[k], `${at}/${k}`));
      else if (sc.additionalProperties === false) out.push(`${at}/${k}: 決めていない欄がある`);
    }
  }
  return out;
}
const shape = shapeErrors(schema, runner, '');
if (shape.length) fail(`${slash(path.join(HERE, 'runner.json'))} が runner.schema.json の形に合わない(${shape.slice(0, 3).join(' / ')})`, RERUN);
const ext = path.extname(file).slice(1).toLowerCase();
const violations = [];
const syntaxErrors = [];
const errors = [];

// stylelint は JSON を標準エラーに、htmlhint と eslint は標準出力に出すので、読める方を使う
function run(bin, args) {
  const binPath = path.join(project, 'node_modules', bin);
  if (!fs.existsSync(binPath)) { errors.push(`${bin} が node_modules にない。npm install を実行する`); return null; }
  const r = spawnSync(process.execPath, [binPath, ...args], { cwd: project, encoding: 'utf8' });
  for (const s of [r.stdout, r.stderr]) { try { const j = JSON.parse(s); if (Array.isArray(j)) return j; } catch { /* 次の出力を試す */ } }
  errors.push(`${bin} の出力を JSON として読めない(終了コード ${r.status}): ${(r.stderr || r.stdout || '').slice(0, 200)}。${bin} の設定と版を確かめ、直らなければ npm install を実行する`);
  return null;
}

for (const t of runner.ツール) {
  const name = t.識別;
  if (!t.拡張子.includes(ext)) continue;
  const rules = new Set(t.規則);
  if (name === 'stylelint') {
    const syntax = ext === 'scss' ? ['--custom-syntax', 'postcss-scss'] : ext === 'html' || ext === 'htm' ? ['--custom-syntax', 'postcss-html'] : [];
    const j = run('stylelint/bin/stylelint.mjs', ['--config', '.design-md-lint/stylelint.config.mjs', '--formatter', 'json', ...syntax, rel]);
    for (const f of j || []) for (const w of f.warnings) {
      if (w.rule === 'CssSyntaxError') syntaxErrors.push(`${rel}:${w.line}:${w.column} ${w.text}`);
      else if (rules.has(w.rule)) violations.push(`${rel}:${w.line}:${w.column} ${w.text}`);
    }
  } else if (name === 'htmlhint') {
    const j = run('htmlhint/bin/htmlhint', ['--config', '.design-md-lint/htmlhint.json', '--format', 'json', rel]);
    for (const f of j || []) for (const m of f.messages) if (rules.has(m.rule.id)) violations.push(`${rel}:${m.line}:${m.col} ${m.message}`);
  } else if (name === 'eslint') {
    const j = run('eslint/bin/eslint.js', ['--config', '.design-md-lint/eslint.config.mjs', '-f', 'json', rel]);
    for (const f of j || []) for (const m of f.messages) if (rules.has(m.ruleId)) violations.push(`${rel}:${m.line}:${m.column} ${m.message}`);
  }
}

if (syntaxErrors.length) {
  console.error(`構文の誤りが ${syntaxErrors.length} 件ある。このファイルは構文の誤りのため、DESIGN.md の値の検査ができていない。構文の誤りを直す。`);
  for (const v of syntaxErrors) console.error(`- ${v}`);
}
if (violations.length) {
  console.error(`DESIGN.md の規則の違反が ${violations.length} 件ある。DESIGN.md の値に直す。`);
  for (const v of violations) console.error(`- ${v}`);
}
if (syntaxErrors.length || violations.length) process.exit(2);
if (errors.length) { for (const e of errors) console.error(`design-md-lint: ${e}`); process.exit(1); }
process.exit(0);
