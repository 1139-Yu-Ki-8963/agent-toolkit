// 目的: スクリプト、SQL、HTML、JSON のファイルから、人か AI が読む文だけを取り出す。取り出した文は、文を調べる.mjs が、md の文と同じ textlint にかける
//   取り出す文: 画面に出る文、止まったときの文、HTML の字と、字を出す属性(title、alt、placeholder、aria-label)、SQL が出す文、JSON の説明の文
//   取り出さない字: 項目の名前、変数の名前、値、比べる相手の字、正規表現、コメント。コメントは、動かしても画面に出ないので、調べない(件数と理由は、設計.md の章「画面に出る文の検査」)
//   「文」と見るのは、日本語の字があり、次のどれかに当たる物: 句点か読点がある。空白か「」を挟んで 12 字以上ある。画面に書く命令か、例外を投げる命令に渡している
// 引数: なし(部品として読み込む)
// 読むもの: 渡された中身だけ。typescript(確かめ/lib.mjs の loadTypeScript)
// 書くもの: なし
// 終了コード: なし
import { loadTypeScript } from '../確かめ/lib.mjs';

const JA = /[\u3040-\u30ff\u3400-\u9fff]/;
// 文の形。項目の名前(「出力の名前」)と値(「合格」)は、句読点を持たず、短い
// 文の形をしていても、値である物: 正規表現と選択肢(a|b)、JSON の中の場所($.x)、ファイルの名前とパス、作るスクリプトの行
const VALUE = (s) => /^\$[.["]|^\^|\\[dswbn(.]|\(\?[:=!<]|^[^\s。、]+(\|[^\s。、]+)+$|^[^\s。、「」]*\.[a-z0-9]{2,5}$|^\/\/|^\/\*|=>|^[^\s。、]+:?=\{\{|^\w+[\w.[\]'"\u3040-\u9fff]* = |;$/.test(s);
const SENTENCE = (s) => JA.test(s) && !VALUE(s) && (/[。、]/.test(s) || s.replace(/\s+/g, '').length >= 12);
// 見出し、箇条書き、表、タグの形で書く字は、短くても、画面か書き出すファイルに出る
const LAID = /^\s*(#{1,6} |[-*] |\| )|<\/?[a-z][^<>]*>/m;
// 調べないファイル: テスト(わざと悪い文を渡す見本を持つ)、見本(スキルに渡した題材の写し)、出来上がったツールの中身
const SKIP = /(^|\/)(tests?|samples|fixtures|node_modules|\.tools)\/|\.test\.[cm]?[jt]sx?$|\.min\.(js|css)$|(^|\/)(package(-lock)?|認定)\.json$|(^|\/)guide\.html$/;
const KIND = { mjs: 'js', js: 'js', cjs: 'js', ts: 'js', jsx: 'js', tsx: 'js', sql: 'sql', html: 'html', json: 'json' };
export const kindOf = (p) => (SKIP.test(p) ? null : KIND[/\.([a-z]+)$/.exec(p)?.[1]] ?? null);

// 取り出した 1 つの文を、textlint が文として読む形にする。タグは外し、行の初めの空白と md の書式の字を外す(md のコードや HTML の段と見なされると、調べられないため)
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
const TAGS = /<(\/?[a-zA-Z][^<>]*|!--[\s\S]*?--)>/g;
// 文の中のファイルの名前、命令の選択肢(a|b|c)、値の差し込み({{…}})は、値なので X と書く。日本語のファイルの名前は、前の空白か句読点からを名前と見る
const NAMES = /[^\s「」、。()（）"'`:：]*\.(?:mjs|cjs|jsx?|tsx?|json|jsonc|md|sql|html|css|tsv|txt|png|sarif|db)(?![a-z0-9])|[^\s「」、。()（）"']+(?:\|[^\s「」、。()（）"']+)+|\{\{[^{}]*\}\}/g;
const plain = (s) => s.replace(TAGS, '\n').replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, k) => ENT[k]).split('\n').map((l) => l.trim().replace(/^(?:[#>*+\-=|~\s]|\d+[.)](?=\s))+/, '').replace(/</g, '＜').trim()).filter((l) => JA.test(l) && !VALUE(l)).map((l) => l.replace(NAMES, 'X')).filter((l) => JA.test(l));

const SHOW = /^(console\.(log|error|warn|info)|process\.(stdout|stderr)\.write|(new )?[A-Za-z]*(Error|Stop|Reject|Undecided))$/;
// 比べる相手か、探す字を渡す命令。渡す字は、値なので調べない
const MATCH = /\.(includes|startsWith|endsWith|indexOf|lastIndexOf|has|get|set|delete|match|matchAll|test|split|replace|replaceAll|getAttribute|querySelector|querySelectorAll|getElementById|closest|getByText|getByRole|getByLabel|locator)$/;
function fromScript(rel, text) {
  const ts = loadTypeScript(); const K = ts.SyntaxKind; const out = [];
  const kind = /x$/.test(rel) ? ts.ScriptKind.TSX : /\.ts$/.test(rel) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const file = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, kind);
  const join = (n) => { // 「'a' + b + `c${d}`」を、1 つの文にする。決まらない所は X と書く
    if (ts.isStringLiteralLike(n)) return n.text; if (ts.isParenthesizedExpression(n)) return join(n.expression);
    if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => `X${s.literal.text}`).join('');
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.PlusToken) return join(n.left) + join(n.right);
    return 'X'; };
  const isText = (n) => ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === K.PlusToken && /['"`]/.test(n.getText(file)));
  const value = (n) => { const p = n.parent; if (!p) return false;
    if ((ts.isPropertyAssignment(p) || ts.isPropertyDeclaration?.(p)) && p.name === n) return true;
    if (ts.isElementAccessExpression(p) || ts.isCaseClause(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isComputedPropertyName(p)) return true;
    if (ts.isBinaryExpression(p) && [K.EqualsEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.ExclamationEqualsToken, K.InKeyword].includes(p.operatorToken.kind)) return true;
    return ts.isCallExpression(p) && p.expression !== n && MATCH.test(p.expression.getText(file)); };
  const SQL = /^\s*(--|SELECT|INSERT|UPDATE|DELETE|CREATE|WITH|PRAGMA|DROP|BEGIN)\b/i;
  const visit = (n, shown) => {
    if (ts.isJsxText(n)) { if (JA.test(n.text)) out.push(...plain(n.text)); return; }
    if (isText(n)) { const s = join(n);
      if (!value(n)) { if (SQL.test(s)) out.push(...fromSql(s)); else for (const l of plain(s)) if ((shown || LAID.test(s)) && !VALUE(l) || SENTENCE(l)) out.push(l); }
      if (!ts.isStringLiteralLike(n)) { const inner = (c) => { if (ts.isTemplateSpan(c)) visit(c.expression, false); else if (ts.isBinaryExpression(c) && isText(c)) ts.forEachChild(c, inner); else if (ts.isTemplateExpression(c)) ts.forEachChild(c, inner); else if (!ts.isStringLiteralLike(c) && !ts.isTemplateHead(c)) visit(c, false); }; ts.forEachChild(n, inner); }
      return; }
    const call = ts.isCallExpression(n) || ts.isNewExpression(n); const show = call && SHOW.test(n.expression.getText(file));
    ts.forEachChild(n, (c) => visit(c, show || (shown && (ts.isConditionalExpression(n) || ts.isParenthesizedExpression(n))))); };
  visit(file, false); return out;
}
// SQL の中の字。コメントを外し、比べる相手(= 'x'、IN ('x')、GLOB 'x')を外した、文の形の字
function fromSql(text) {
  const out = []; const re = /--[^\n]*|\/\*[\s\S]*?\*\/|'((?:[^']|'')*)'/g; let m;
  while ((m = re.exec(text))) { if (m[1] === undefined) continue; if (/(=|<>|\bIS|\bIS NOT|\bGLOB|\bLIKE|\bREGEXP|\bIN\s*\([^()]*|\binstr\([^()]*,|\breplace\([^()]*,)\s*$/i.test(text.slice(Math.max(0, m.index - 200), m.index))) continue;
    for (const l of plain(m[1].replaceAll("''", "'"))) if (SENTENCE(l)) out.push(l); }
  return out;
}
function fromHtml(rel, text) {
  const out = []; let body = text.replace(/<!--[\s\S]*?-->/g, '');
  body = body.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, a, s) => { if (/json/i.test(a)) { try { out.push(...fromJson(s)); } catch { /* 差し込みの字を持つひな形は、JSON として読めない */ } } else out.push(...fromScript('script.js', s)); return '\n'; }).replace(/<style\b[\s\S]*?<\/style>/gi, '\n');
  for (const m of body.matchAll(/\s(?:title|alt|placeholder|aria-label)="([^"]*)"/g)) out.push(...plain(m[1]));
  // 文の途中の装飾のタグは、文を切らない
  return [...out, ...plain(body.replace(/<\/?(a|b|strong|em|span|small|kbd|i|u|mark|sup|sub|br|wbr)\b[^>]*>/gi, '').replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, 'X'))];
}
// JSON の値のうち、文の形の物。項目の名前(キー)は見ない。enum、const、pattern は、比べる相手の値
function fromJson(text) {
  const out = []; const walk = (v, k) => { if (typeof v === 'string') { for (const l of plain(v)) if (SENTENCE(l)) out.push(l); } else if (Array.isArray(v)) v.forEach((x) => walk(x, k)); else if (v && typeof v === 'object') for (const [n, x] of Object.entries(v)) if (!['enum', 'const', 'pattern', 'required'].includes(n)) walk(x, n); };
  walk(JSON.parse(text)); return out;
}
// 1 つのファイルの、読まれる文の一覧(同じ文は 1 つ)。読めない形のファイルは、止めずに、空を返す
export function shownText(rel, body) {
  const kind = kindOf(rel); if (!kind) return []; const text = Buffer.from(body).toString('utf8'); if (!JA.test(text)) return [];
  try { return [...new Set(kind === 'js' ? fromScript(rel, text) : kind === 'sql' ? fromSql(text) : kind === 'html' ? fromHtml(rel, text) : fromJson(text))]; } catch (e) { if (kind === 'json') return []; throw e; }
}
