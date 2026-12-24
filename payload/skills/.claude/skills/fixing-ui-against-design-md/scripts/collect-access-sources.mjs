#!/usr/bin/env node
// 目的: 画面ごとに開ける権限のグループを決める材料として、e2e/info/準備情報.json のアカウントの権限のグループと、その出典の行、e2e/lib/users.mjs の利用者(名前と権限のグループ)、アプリのリポジトリの文書(.md、.mdx、.txt、.adoc、.rst)の中で画面のパスを持つ行(前後 2 行つき)を、一時フォルダの 権限の材料.json に書く。画面ごとに集める行は 20 行までとし、超えた行は集めない。文書は、node_modules、.git、dist、build、design-inventory-results、vendor、.next、work の下を除いて探す
// 引数: "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"...
// 読むもの: <e2e/ のフォルダ>/info/準備情報.json、<e2e/ のフォルダ>/lib/users.mjs(関数 listLoginUsers だけ)、アプリのリポジトリの文書。形の確かめのための references/ の 権限の材料.schema.json(check-shape.mjs が、.tools/node_modules の Ajv 一式と一緒に読む)。部品の open-screen.mjs(listLoginUsers)、checked-json.js
// 書くもの: <一時フォルダのパス>/権限の材料.json(書いた直後に形を確かめる)。標準出力に {"権限のグループの数", "利用者の数", "候補の行の数"} の 1 行の JSON。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は書いた。2 は呼び出しの誤りか、読めないか、書けないか、書いた JSON が形に合わないか、想定していない誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Trouble, failure, onUnexpected, parseJson, stop, writeChecked } from './checked-json.js';
import { listLoginUsers } from './open-screen.mjs';

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'design-inventory-results', 'vendor', '.next', 'work']);
export const MAX_LINES_PER_SCREEN = 20;
const slash = (p) => p.split(path.sep).join('/');

function docFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // 人が書く文書の拡張子だけを読むため
      if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name)); } else if (/\.(md|mdx|txt|adoc|rst)$/i.test(e.name)) out.push(path.join(dir, e.name));
    }
  };
  walk(root);
  // 実行する PC によらず、同じ順で候補の行を集めるため(20 行の上限で残る行が変わらないように)
  return out.sort();
}

// 文書の行のうち、画面のパスを持つ行を、画面ごとに集める。引用は 1 行の文字列
export function findLines(project, screens) {
  // 行の番号が改行の種類で変わらないように、CRLF と LF の両方で分ける
  const files = docFiles(project).map((f) => ({ rel: slash(path.relative(project, f)), lines: fs.readFileSync(f, 'utf8').split(/\r?\n/) }));
  return screens.map((screen) => {
    const 候補 = [];
    for (const f of files) {
      f.lines.forEach((line, i) => {
        if (line.trim() !== '' && line.includes(screen) && 候補.length < MAX_LINES_PER_SCREEN) {
          候補.push({ ファイル: f.rel, 行: i + 1, 引用: line, 前後の行: f.lines.slice(Math.max(0, i - 2), i + 3) });
        }
      });
    }
    return { 画面のパス: screen, 候補 };
  });
}

async function main(argv) {
  const [project, e2e, temp, ...screens] = argv;
  if (!project || !e2e || !temp || screens.length === 0) stop(2, 'collect-access-sources.mjs の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/collect-access-sources.mjs" "<アプリのリポジトリ>" "<e2e/ のフォルダ>" "<一時フォルダのパス>" "<画面のパス>"... の形で、もう一度実行する。');
  try {
    const infoPath = path.join(e2e, 'info', '準備情報.json');
    const info = parseJson(infoPath, { next: `${infoPath} を作り直してから、もう一度依頼する。` });
    const roles = (info.categories?.アカウント?.roles ?? []).map((r) => ({ 名前: r.name, 説明: r.description ?? '', 出典: (r.evidence ?? []).map((x) => ({ ファイル: x.source?.file, 行: x.source?.line })).filter((x) => x.ファイル) }));
    let users; let screensLines;
    try { users = await listLoginUsers(e2e); } catch (e) { throw new Trouble(2, `${path.join(e2e, 'lib', 'users.mjs')} から利用者を読めない(${String(e?.message ?? e).split('\n')[0]})。`, 'e2e/lib/users.mjs と e2e/secrets/users.env を確かめてから、もう一度依頼する。'); }
    try { screensLines = findLines(project, screens); } catch (e) { throw new Trouble(2, `アプリのリポジトリ ${project} の文書を読めない(${String(e?.message ?? e).split('\n')[0]})。`, 'リポジトリの場所と、文書の権限を確かめてから、もう一度依頼する。'); }
    const out = { 権限のグループ: roles, 利用者: users.map((u) => ({ 名前: u.name, 権限のグループ: u.role })), 画面ごとの候補の行: screensLines };
    writeChecked(path.join(temp, '権限の材料.json'), out, '権限の材料', { next: `標準エラーの外れの行が指す値を、${infoPath} と e2e/lib/users.mjs で直してから、もう一度依頼する。` });
    process.stdout.write(`${JSON.stringify({ 権限のグループの数: roles.length, 利用者の数: users.length, 候補の行の数: screensLines.reduce((n, s) => n + s.候補.length, 0) })}\n`);
  } catch (e) {
    const t = failure(e, 'collect-access-sources.mjs');
    stop(t.code, t.reason, t.next, t.lines);
  }
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('collect-access-sources.mjs');
  await main(process.argv.slice(2));
}
