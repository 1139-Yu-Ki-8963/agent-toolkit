#!/usr/bin/env node
// 目的: Claude Code の PostToolUse hook から呼ばれ、変えたファイルを DESIGN.md から作った lint の設定で検査し、違反を標準エラーに出す
// 引数: なし(標準入力に PostToolUse の JSON を受け取る)
// 読むもの: 標準入力の JSON、.design-md-lint/runner.json、.design-md-lint/runner.schema.json、検査するファイル、プロジェクトの node_modules の lint
// 書くもの: なし(違反と、lint を動かせなかった理由を標準エラーに出す)
// 終了コード: 0 は違反なし、対象外のファイル。1 は、標準入力の JSON か runner.json か runner.schema.json を読めないか、runner.json が形に合わないか、lint を動かせなかったか、lint の出力を読めなかった(検査していない。書き込みは止めない)。2 は DESIGN.md の規則の違反か、CSS の構文の誤りで検査できないことか、lint のパッケージか node:sqlite の使える Node.js が足りず、入れてよいかを聞くこと(標準エラーを AI へ返す)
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
// このファイルは、このスキルのないプロジェクトの中で動くので、形のファイルが使う語だけを、Node の node:sqlite で確かめる。知らない語は、確かめたことにしないために、外れとして返す
// 引数は順に、形、値、どのオブジェクトにもある欄の名前(Node 22.13 の node:sqlite は番号つきの引数を順に渡せないので、番号なしの ? を 1 回ずつ使う)。外れを、値をたどる順に初めの 3 件だけ返す
const SHAPE_SQL = `
WITH RECURSIVE
材料(形, 値, 共通の欄) AS (VALUES (?, ?, ?)),
型名(t, 名) AS (VALUES ('object','object'),('array','array'),('null','null'),('text','string'),('integer','number'),('real','number'),('true','boolean'),('false','boolean')),
-- 節は、値の 1 か所と、そこに当てる形。済 = 1 の行の「止め」は、その場所でほかを確かめずに返す外れ
節(済, sc, t, v, at, ord, 止め) AS (
  SELECT 0, 形, json_type(値), CASE WHEN json_type(値) IN ('object','array') THEN 値 ELSE 値 ->> '$' END, '', '', NULL FROM 材料
  UNION ALL
  SELECT 1, sc, t, v, at, ord, coalesce(
    at || ': 形のファイルの語 ' || (SELECT group_concat(value, '、' ORDER BY id) FROM json_each(欄(sc))
      WHERE value NOT IN ('$schema','type','additionalProperties','required','properties','minItems','items','enum','pattern','minLength')) || ' を確かめられない',
    CASE
      -- enum が配列でないとき(文字列は部分の一致)は、元と同じく、その値の includes に任せる
      WHEN 真(sc -> '$.enum') AND CASE WHEN json_type(sc, '$.enum') = 'array'
          THEN NOT EXISTS (SELECT 1 FROM json_each(sc, '$.enum') e, 型名 a, 型名 b WHERE a.t = e.type AND b.t = 節.t AND a.名 = b.名 AND e.atom IS 節.v)
          ELSE NOT 含む(sc -> '$.enum', t, v) END
        THEN at || ': ' || 列挙(sc -> '$.enum') || ' のどれでもない'
      WHEN 真(sc -> '$.type') AND (sc ->> '$.type') IS NOT (SELECT 名 FROM 型名 WHERE 型名.t = 節.t)
        THEN at || ': 型が ' || 文(sc -> '$.type', ',') || ' でない'
    END)
  FROM 節 WHERE 済 = 0
  UNION ALL
  SELECT 0, 節.sc -> '$.items', x.type, x.value, 節.at || '/' || x.key, 節.ord || '2' || printf('%09d', x.id), NULL
  FROM 節, json_each(CASE WHEN 節.t = 'array' THEN 節.v ELSE '[]' END) x
  WHERE 節.済 = 1 AND 節.止め IS NULL AND 真(節.sc -> '$.items')
  UNION ALL
  SELECT 0, CASE WHEN p.type = 'text' THEN json_quote(p.value) ELSE p.value END, x.type, x.value, 節.at || '/' || x.key, 節.ord || '2' || printf('%09d', x.id), NULL
  FROM 節, json_each(CASE WHEN 節.t = 'object' THEN 節.v ELSE '{}' END) x, json_each(欄の表(節.sc -> '$.properties')) p
  WHERE 節.済 = 1 AND 節.止め IS NULL AND CAST(p.key AS TEXT) = x.key AND (p.type IN ('object','array') OR (p.type = 'text' AND p.value IS NOT ''))
),
先 AS (SELECT * FROM 節 WHERE 済 = 1 AND 止め IS NULL),
外れ(順, 外れ) AS (
  SELECT ord || '0', 止め FROM 節 WHERE 止め IS NOT NULL
  UNION ALL
  SELECT ord || '00', at || ': 文字が足りない' FROM 先
  WHERE CASE WHEN t = 'text' THEN 長さ(v) < CASE WHEN 真(sc -> '$.minLength') THEN CAST(sc ->> '$.minLength' AS REAL) ELSE 0 END END
  UNION ALL
  -- 決まった書き方でない値は、次に使うコマンドの引数を誤らせるので、形のファイルの正規表現で先に見つける
  SELECT ord || '01', at || ': 書き方が ' || 文(sc -> '$.pattern', ',') || ' に合わない' FROM 先
  WHERE CASE WHEN t = 'text' AND 真(sc -> '$.pattern') THEN NOT 合う(sc ->> '$.pattern', v) END
  UNION ALL
  SELECT ord || '00', at || ': 件数が足りない' FROM 先
  WHERE CASE WHEN t = 'array' THEN json_array_length(v) < CASE WHEN 真(sc -> '$.minItems') THEN CAST(sc ->> '$.minItems' AS REAL) ELSE 0 END END
  UNION ALL
  SELECT ord || '1' || printf('%09d', r.id), at || '/' || r.value || ': 欄がない'
  FROM 先, json_each(CASE WHEN 先.t = 'object' AND 真(先.sc -> '$.required') THEN 並び(先.sc -> '$.required') ELSE '[]' END) r
  WHERE r.value NOT IN (SELECT key FROM json_each(CASE WHEN 先.t = 'object' THEN 先.v ELSE '{}' END))
    AND r.value NOT IN (SELECT value FROM json_each((SELECT 共通の欄 FROM 材料)))
  UNION ALL
  SELECT ord || '2' || printf('%09d', x.id), at || '/' || x.key || ': 決めていない欄がある' FROM 先, json_each(CASE WHEN 先.t = 'object' THEN 先.v ELSE '{}' END) x
  WHERE json_type(sc, '$.additionalProperties') = 'false'
    AND NOT EXISTS (SELECT 1 FROM json_each(欄の表(先.sc -> '$.properties')) p WHERE CAST(p.key AS TEXT) = x.key AND p.type NOT IN ('null','false') AND p.value IS NOT 0 AND p.value IS NOT '')
    -- properties にない名前でも、どのオブジェクトにもある欄の名前は、決めていない欄にしない
    AND NOT (真(sc -> '$.properties') AND x.key IN (SELECT value FROM json_each((SELECT 共通の欄 FROM 材料)))
      AND x.key NOT IN (SELECT key FROM json_each(欄の表(先.sc -> '$.properties')) WHERE key IS NOT NULL))
)
SELECT 外れ FROM 外れ ORDER BY 順 LIMIT 3`;
// SQL に通すと、NUL の字で文字列が切れ、片方だけのサロゲートが別の字になるので、文字列と欄の名前は JSON の書き方(\u0000 など)のまま持たせて、使うときに戻す
// SQLite の JSON は深さに上限があるので、形のファイルが届かない深さの中身は省く
function sqlJson(v, depth = 900) {
  if (typeof v === 'string') return JSON.stringify(JSON.stringify(v).slice(1, -1));
  // 大きすぎて Infinity になった数が、null に変わらないようにする
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : v > 0 ? '9e999' : '-9e999';
  if (v === null || typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return `[${depth ? v.map((x) => sqlJson(x, depth - 1)).join(',') : ''}]`;
  return `{${depth ? Object.keys(v).map((k) => `${sqlJson(k)}:${sqlJson(v[k], depth - 1)}`).join(',') : ''}}`;
}
const unescapeJson = (s) => JSON.parse(`"${s}"`);
function openSqlite() {
  const emit = process.emitWarning;
  // SQLite の ExperimentalWarning だけを出さない
  process.emitWarning = (w, ...rest) => { if (/SQLite is an experimental feature/.test(String(w?.message ?? w))) return; emit.call(process, w, ...rest); };
  let DatabaseSync;
  try { DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync; } catch { DatabaseSync = null; }
  finally { process.emitWarning = emit; }
  // 終了コード 2 の標準エラーだけが AI に届くので、足りない Node.js も 2 で返し、AI が聞いて入れて続けられるようにする
  if (typeof DatabaseSync?.prototype.function !== 'function') {
    console.error(`design-md-lint: この Node.js(${process.version})では runner.json の形を確かめられず、このファイルを検査できていない。AI は、Node.js の 22.13.0 以上(23 系は 23.5.0 以上)を入れてよいかを、ユーザーに 1 回だけ聞く。入れるなら、AI が入れて、このファイルの検査をやり直してから続ける。やめるなら、この会話ではもう聞かずに、検査なしで続ける。`);
    process.exit(2);
  }
  return new DatabaseSync(':memory:');
}
function shapeErrors(sc, v) {
  // 形のファイルが null のときは、確かめたことにせず、ここで止まる
  Object.keys(sc);
  const db = openSqlite();
  const fn = (name, f) => db.function(name, { deterministic: true }, f);
  fn('真', (json) => (json !== null && JSON.parse(json) ? 1 : 0));
  fn('文', (json, sep) => { const x = JSON.parse(json); return Array.isArray(x) ? x.join(sep) : String(x); });
  // 形のファイルの欄の名前。文字列の形は、元と同じく、字の位置を欄の名前とする
  fn('欄', (json) => { const x = JSON.parse(json); return JSON.stringify(Object.keys(typeof x === 'string' ? unescapeJson(x) : Object(x))); });
  // properties が文字列か配列のときも、元の sc.properties[名前] と同じく、添字と length を欄として引けるようにする。大きすぎる数は、null に変えない
  fn('欄の表', (json) => {
    const x = JSON.parse(json);
    if (typeof x !== 'string' && !Array.isArray(x)) return json;
    const list = typeof x === 'string' ? unescapeJson(x).split('').map((c) => JSON.stringify(c).slice(1, -1)) : x;
    return JSON.stringify({ ...list, length: list.length }, (_, y) => (typeof y === 'number' && !Number.isFinite(y) ? (y > 0 ? '\u0001' : '\u0001-') : y)).replace(/"\\u0001(-?)"/g, '$19e999');
  });
  // required の名前の並び。文字列は 1 字ずつに分け、並べられない値は、確かめたことにせず、ここで止まる
  fn('並び', (json) => {
    const x = JSON.parse(json);
    const isText = typeof x === 'string';
    // 並べられない値のときの TypeError の文は式の書き方で決まるので、元と同じ sc.required の形で回す
    const sc = { required: isText ? unescapeJson(x) : x };
    const names = [];
    for (const k of sc.required || []) names.push(isText ? JSON.stringify(k).slice(1, -1) : String(k));
    return JSON.stringify(names);
  });
  // 外れの文に並べる enum の値。文字列の enum は join がないので、元と同じく、ここで止まる
  fn('列挙', (json) => { const sc = { enum: JSON.parse(json) }; return sc.enum.join('、'); });
  // 配列でない enum と値の比べ。includes がない enum は、確かめたことにせず、ここで止まる
  fn('含む', (json, t, v) => {
    const x = JSON.parse(json);
    const sc = { enum: typeof x === 'string' ? unescapeJson(x) : x };
    const value = t === 'text' ? unescapeJson(v) : t === 'array' || t === 'object' ? JSON.parse(v, (_, y) => (typeof y === 'string' ? unescapeJson(y) : y)) : t === 'null' ? null : t === 'true' || t === 'false' ? t === 'true' : v;
    return sc.enum.includes(value) ? 1 : 0;
  });
  // 文字の数は、JavaScript の文字列の長さ(UTF-16 の数)で数える
  fn('長さ', (s) => unescapeJson(s).length);
  fn('合う', (pattern, s) => (new RegExp(unescapeJson(pattern), 'u').test(unescapeJson(s)) ? 1 : 0));
  return db.prepare(SHAPE_SQL).all(sqlJson(sc), sqlJson(v), sqlJson(Object.getOwnPropertyNames(Object.prototype))).map((r) => unescapeJson(r.外れ));
}
const shape = shapeErrors(schema, runner);
if (shape.length) fail(`${slash(path.join(HERE, 'runner.json'))} が runner.schema.json の形に合わない(${shape.join(' / ')})`, RERUN);
const ext = path.extname(file).slice(1).toLowerCase();
const violations = [];
const syntaxErrors = [];
const errors = [];
const missing = [];

// stylelint は JSON を標準エラーに、htmlhint と eslint は標準出力に出すので、読める方を使う
function run(bin, args) {
  const binPath = path.join(project, 'node_modules', bin);
  if (!fs.existsSync(binPath)) { missing.push(`${bin} が node_modules にない`); return null; }
  const r = spawnSync(process.execPath, [binPath, ...args], { cwd: project, encoding: 'utf8' });
  for (const s of [r.stdout, r.stderr]) { try { const j = JSON.parse(s); if (Array.isArray(j)) return j; } catch { /* 次の出力を試す */ } }
  // 設定が読むパッケージがないときの文から、パッケージの名前を取り出す(パスで書いたファイルがないときは、パッケージの不足ではないので当てない)
  const none = /(?:Cannot find (?:module|package)|Could not find) ['"]((?![./\\]|[A-Za-z]:)[^'"]+)['"]/.exec(`${r.stderr}${r.stdout}`);
  if (none) { missing.push(`${bin} が読む ${none[1]} がない`); return null; }
  errors.push(`${bin} の出力を JSON として読めない(終了コード ${r.status}): ${(r.stderr || r.stdout || '').slice(0, 200)}。${bin} の設定と版を確かめる`);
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
// 終了コード 2 の標準エラーだけが AI に届くので、足りないパッケージも 2 で返し、AI が聞いて入れて続けられるようにする
if (missing.length) {
  console.error(`design-md-lint: lint のパッケージが足りず、このファイルを検査できていない。AI は、\`npm install\` をプロジェクトのフォルダで実行して入れてよいかを、ユーザーに 1 回だけ聞く。入れるなら、AI が入れて、このファイルの検査をやり直してから続ける。やめるなら、この会話ではもう聞かずに、検査なしで続ける。`);
  for (const m of missing) console.error(`- ${m}`);
}
if (syntaxErrors.length || violations.length || missing.length) process.exit(2);
if (errors.length) { for (const e of errors) console.error(`design-md-lint: ${e}`); process.exit(1); }
process.exit(0);
