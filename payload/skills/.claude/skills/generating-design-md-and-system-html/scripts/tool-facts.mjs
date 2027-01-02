#!/usr/bin/env node
// 目的: 決まり 決まり/まとめ.sql/check-design-md-draft.sql、決まり/まとめ.sql/check-token-merge.sql、決まり/まとめ.sql/check-design-md-spec.sql、決まり/まとめ.sql/check-written-files.sql、fix-draft.sql に渡す事実を読む。Google の検査のパッケージと textlint を動かし、決定の記録と画面の見た目の現状調査結果を形とつながりで確かめた外れを読むだけで、合否は決まりが決める
// 引数: なし(書き出す.mjs の --事実 で渡す。値の入力の名前で、読む事実を選ぶ)
// 読むもの: 値の入力の道のファイル、<tools>/node_modules の @google/design.md と yaml、環境変数 TEXTLINT_JS と TEXTLINT_DIR
// 書くもの: なし
// 終了コード: なし
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inputStop } from './find-inputs.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { BUILD_NAME, DRAFT_NAME, RECORD_NAME, formOf, readTemplates, sha256, templateFor, templatePath, unreflected } from './build-design-md.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const attempt = (work) => { try { return { 値: work() }; } catch (e) { return { 誤り: String(e.message ?? e).split('\n')[0] }; } };
const readOpt = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
// パッケージの本体を読めないとき。読めない: true で、検査する文書の誤りと分ける
const broken = (e) => () => ({ 誤り: String(e.message).split('\n')[0], 読めない: true });
const TYPO = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'];

// パッケージの lint の指摘と、解決したトークン(組と部品の [名前, 値] の並び)。パッケージ 0.4.0 は単位のない lineHeight を捨てるので、YAML の生の値で補う(部品の typography も同じ組を指すので、部品にも効く)。
async function linter(tools) {
  const file = path.join(path.resolve(tools), 'node_modules', '@google', 'design.md', 'dist', 'linter', 'index.js');
  const { lint } = await import(pathToFileURL(file).href);
  const yaml = createRequire(file)('yaml');
  // YAML だけが読めないときは、lint の指摘と誤りの両方を返す
  return (doc) => {
    const r = attempt(() => { const text = fs.readFileSync(doc, 'utf8'); const { findings, summary, designSystem } = lint(text, { filePath: doc }); return { text, lint: { findings, summary }, s: designSystem }; });
    if (r.誤り) return r;
    const { text, s } = r.値;
    const front = attempt(() => yaml.parse(text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?\n)??---(?:\n|$)/)?.[1] ?? ''));
    if (front.誤り) return { lint: r.値.lint, 誤り: front.誤り };
    for (const [name, t] of s.typography) for (const k of TYPO) t[k] ??= front.値?.typography?.[name]?.[k];
    const tokens = Object.fromEntries(['colors', 'typography', 'rounded', 'spacing'].map((g) => [g, [...s[g]]]));
    return { lint: r.値.lint, 状態: { ...tokens, components: [...s.components].map(([n, c]) => [n, [...c.properties]]) } };
  };
}

export default async function facts(v) {
  // 書いたファイルの確かめ: パッケージと辞書がそろっているときだけ、textlint を動かす
  if (v.書いた) {
    const [js, dir] = [process.env.TEXTLINT_JS ?? '', process.env.TEXTLINT_DIR ?? ''];
    const has = (name) => fs.existsSync(path.join(dir, name));
    const ready = js && dir && v.書いた.endsWith('.md') && [js, v.書いた].every((f) => fs.existsSync(f)) && has('.textlintrc.json') && (has('banned-words.sql') || has('ai-words-dict.json'));
    // 辞書が banned-words.sql のフォルダでは、検査の規則も同じフォルダの .js にあり、--rulesdir で渡さないと、1 件も調べずに終わる
    const rules = has('banned-words.sql') ? ['--rulesdir', dir] : [];
    const r = ready ? spawnSync(process.execPath, [js, '--config', path.join(dir, '.textlintrc.json'), ...rules, path.resolve(v.書いた)], { encoding: 'utf8', cwd: dir }) : null;
    return { textlintの場所: { js, dir }, 禁止語: r && { 終了: r.status, 出力: `${r.stdout}${r.stderr}`.trim() } };
  }
  // 仕様の版の確かめ: パッケージの版と、パッケージの spec の出力のバイトの sha256
  if (v.form && v.tools) {
    const pkg = path.join(v.tools, 'node_modules', '@google', 'design.md');
    const bin = path.join(pkg, 'dist', 'index.js');
    const r = fs.existsSync(bin) ? spawnSync(process.execPath, [bin, 'spec'], { maxBuffer: 64 * 1024 * 1024 }) : null;
    return { 仕様: { 版: attempt(() => JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8')).version).値 ?? null, sha256: r?.status === 0 ? crypto.createHash('sha256').update(r.stdout).digest('hex') : null, 誤り: r && r.status !== 0 ? String(r.stderr || r.error).split('\n')[0] : null } };
  }
  // トークンの違反だけを見る呼び方
  if (v.draft && v.tools) {
    const read = await linter(v.tools).catch(broken);
    return { 下書き: read(v.draft), 既存: v.existing ? read(v.existing) : null, ルール: Object.keys(v).filter((k) => /^rule\d*$/.test(k)).map((k) => read(v[k])) };
  }
  if (!v.tmp || !v.project || !v.tools) return {};
  const [draftPath, existingPath] = [path.join(v.tmp, DRAFT_NAME), path.join(v.project, 'DESIGN.md')];
  const [draft, record, existing] = [draftPath, path.join(v.project, RECORD_NAME), existingPath].map(readOpt);
  if (draft === null) return {};
  let stopped = null;
  if (record !== null) stopped = inputStop(v.project);
  if (v.直す || record === null || stopped) return { 入力の中止: stopped };
  const read = await linter(v.tools).catch(broken);
  const template = JSON.parse(record).雛形;
  const rows = template?.状態 === '使う' ? attempt(readTemplates) : null;
  const row = rows?.値 && templateFor({ location: template.場所, version: template.version }, rows.値);
  const facts = { 入力の中止: null, 下書き: read(draftPath), 既存: existing === null ? null : read(existingPath), 既存の形: existing === null ? null : formOf(existing), 雛形: rows && { 一覧の誤り: rows.誤り ?? null, 道: row ? templatePath(row) : null, 検査: row ? read(templatePath(row)) : null } };
  const build = attempt(() => JSON.parse(fs.readFileSync(path.join(v.tmp, BUILD_NAME), 'utf8'))).値;
  // 読めない下書きと既にある DESIGN.md と組み立ての記録は、決まりが止める
  if (facts.下書き.誤り || (facts.既存?.lint && facts.既存.誤り) || !build) return facts;
  // 3 つの決まりを、一時フォルダのファイルを経ずに呼ぶ。止まった決まりの問題は、投げて書き出しを止める
  const ask = (name, inputs) => { const r = judgeSync({ rules: path.join(HERE, name), inputs }); if (r.問題.length) throw new Error(`${name}: ${r.問題[0].理由}`); return { 出す物: r.出す物, ...JSON.parse(r.出す物.表示[0]) }; };
  const lints = Object.entries({ draft: facts.下書き, existing: facts.既存, rule: facts.雛形?.検査 }).filter(([, x]) => x?.lint).flatMap(([k, x]) => [[k, { 中身: x.lint }], [`${k}のパス`, { 値: k }]]);
  const { 出す物, ...contrast } = ask('決まり/まとめ.sql/classify-contrast-findings.sql', { ...Object.fromEntries(lints), 下書き: { 値: draftPath } });
  // 行を比べるかは、既にある DESIGN.md の形を渡して、決まりが決める
  const kept = existing === null ? null : ask('決まり/まとめ.sql/check-existing-lines-kept.sql', { 既存: { 値: existingPath }, 下書き: { 値: draftPath }, 記録: { 中身: JSON.parse(record) }, 組み立て: { 中身: build }, 既存の形: { 値: String(facts.既存の形) } });
  const tokens = ask('決まり/まとめ.sql/check-token-merge.sql', { draft: { 値: draftPath }, 下書き: { 中身: facts.下書き }, 既存: { 中身: facts.既存?.lint ? facts.既存 : null } });
  return { ...facts, 色の比: contrast, 残る行: kept?.missing ?? [], ...(kept?.出す物.期待 === undefined ? {} : { 期待: kept.出す物.期待 }), 違反: tokens.violations, 反映されない: attempt(() => unreflected(draft, record, build, sha256(record))) };
}
