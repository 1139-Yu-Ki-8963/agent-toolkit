#!/usr/bin/env node
// 目的: JavaScript の直す前と直したあとの中身を構文として読み、直しで宣言が参照に届かなくなった名前と、直しで try か catch の中と finally の両方に置かれた同じ呼び出しと、コードに出る名前の集まりを出す部品(check-fix-plan.mjs が読み込む)。lostNames(before, after)は { broken, names }、doubledCalls(before, after)は呼び出しの文の配列、codeNames(src)は名前の Set か、構文として読めないときの null を返す。loadParsers()は acorn と eslint-scope を返し、読めないときは例外を投げる
// 引数: なし(import して使う部品。直接実行しても何もしない)。環境変数 SKILL_DATA_CHECK_TOOLS で .tools のフォルダを替えられる
// 読むもの: <このファイルの親の親>/.tools/node_modules の acorn と eslint-scope(環境変数があるときはそのフォルダの node_modules)
// 書くもの: なし
// 終了コード: 0(直接実行したとき)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let parsers = null;

// 戻り値: { acorn, eslintScope }。読めないときは、理由を持つ Error を投げる
export function loadParsers() {
  if (parsers) return parsers;
  const tools = path.resolve(process.env.SKILL_DATA_CHECK_TOOLS || path.join(HERE, '..', '.tools'));
  const nm = path.join(tools, 'node_modules');
  // .tools の中の仮のファイルを起点にすると、.tools/node_modules から読まれる。上のフォルダの node_modules の、版の違うものを読まないように、先に有無を見る
  const req = createRequire(path.join(tools, 'loader.cjs'));
  const pick = (name) => {
    if (!fs.existsSync(path.join(nm, name))) throw new Error(`${nm} に ${name} がない`);
    try { return req(name); } catch (e) { throw new Error(`${nm} から ${name} を読めない(${e.message.split('\n')[0]})`); }
  };
  parsers = { acorn: pick('acorn'), eslintScope: pick('eslint-scope') };
  return parsers;
}

// script、module の順に構文を読む。どちらでも読めないときは null
function parse(src) {
  const { acorn } = loadParsers();
  for (const sourceType of ['script', 'module']) {
    try { return { ast: acorn.parse(String(src), { ecmaVersion: 'latest', sourceType, allowHashBang: true, ranges: true, locations: true }), sourceType }; } catch { /* 次の読み方で読む */ }
  }
  return null;
}

const isNode = (v) => v !== null && typeof v === 'object' && typeof v.type === 'string';
const children = (node) => Object.entries(node).filter(([k]) => k !== 'loc' && k !== 'range').flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter(isNode);
// 関数の 3 つの書き方(宣言、式、矢印)を、同じに扱うため
const isFunction = (n) => /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);

// 参照を 1 件ずつ { name, line, decls, near } にする。line は参照の行の文(前後の空白を除く)、decls は内側から並べた、届く宣言の行の文、near は囲む関数の中に同じ名前の宣言があるか
function references(src, tree) {
  const { eslintScope } = loadParsers();
  // JavaScript が行の終わりとする 5 つの文字の並びで分ける(構文の読み取りが出す行の番号と合わせるため)
  const lines = String(src).split(/\r\n|[\n\r\u2028\u2029]/);
  const lineOf = (node) => lines[node.loc.start.line - 1].trim();
  const scopes = eslintScope.analyze(tree.ast, { ecmaVersion: 2024, sourceType: tree.sourceType }).scopes;
  // 範囲ごとの宣言(名前 → 宣言の節の配列)。script の一番外の var への参照は eslint-scope が結び付けないので、宣言は自分でたどる
  const own = new Map(scopes.map((s) => [s, new Map(s.variables.filter((v) => v.defs.length).map((v) => [v.name, v.defs.map((d) => d.name)]))]));
  // strict でないスクリプトの、ブロックの中の関数の宣言は、囲む関数の範囲からも呼べる
  for (const s of scopes) {
    if (s.isStrict || s === s.variableScope) continue;
    for (const v of s.variables) {
      const def = v.defs.find((d) => d.type === 'FunctionName' && d.node.type === 'FunctionDeclaration' && !d.node.async && !d.node.generator);
      const outer = own.get(s.variableScope);
      if (def && !outer.has(v.name)) outer.set(v.name, [def.name]);
    }
  }
  const up = (s) => { const r = []; for (let x = s; x; x = x.upper) r.push(x); return r; };
  const declares = (s, name) => own.get(s).has(name);
  // 囲む関数の中(その中の関数も含む)に宣言があるか。関数の外の参照は、関数の外の宣言だけを見る
  const near = (from, name) => up(from).filter((s) => s === s.variableScope).some((v) => scopes.some((s) => declares(s, name) && (v.type === 'global' || v.type === 'module' ? s.variableScope === v : up(s).includes(v))));
  const out = [];
  for (const s of scopes) {
    for (const r of s.references) {
      if (r.init) continue;
      const name = r.identifier.name;
      // 同じ宣言を、ブロックの範囲と関数の範囲で 2 回数えない
      const found = [...new Set(up(r.from).filter((x) => declares(x, name)).map((x) => own.get(x).get(name)[0]))];
      out.push({ name, line: lineOf(r.identifier), decls: found.map(lineOf), near: near(r.from, name) });
    }
  }
  const declared = [...own.values()].flatMap((m) => [...m].flatMap(([name, ids]) => ids.map((id) => ({ name, id }))));
  const seen = new Set();
  const declLines = new Map();
  for (const { name, id } of declared) {
    if (seen.has(id)) continue;
    seen.add(id);
    const k = JSON.stringify([name, lineOf(id)]);
    declLines.set(k, (declLines.get(k) ?? 0) + 1);
  }
  return { refs: out, declLines };
}

const NONE = 'なし';
const tally = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) ?? 0) + 1); return m; };

export function lostNames(before, after) {
  const b = parse(before);
  if (!b) return { broken: false, names: [] };
  const a = parse(after);
  if (!a) return { broken: true, names: [] };
  const B = references(before, b), A = references(after, a);
  // 参照の当たり方。宣言の行が、直す前と直したあとに 1 つずつだけあるときは、その行を同じ宣言とみなす。ほかは、当たる宣言の外側にある同じ名前の宣言の数(深さ)で比べる
  const state = (r) => {
    if (!r.decls.length) return NONE;
    const k = JSON.stringify([r.name, r.decls[0]]);
    return B.declLines.get(k) === 1 && A.declLines.get(k) === 1 ? `行 ${r.decls[0]}` : `深さ ${r.decls.length - 1}`;
  };
  const group = (refs) => { const m = new Map(); for (const r of refs) { const k = JSON.stringify([r.line, r.name]); m.set(k, [...(m.get(k) ?? []), r]); } return m; };
  const old = group(B.refs);
  const names = new Set();
  for (const [k, now] of group(A.refs)) {
    const was = old.get(k) ?? [];
    const sb = tally(was.map(state)), sa = tally(now.map(state));
    const less = [...sb].some(([s, n]) => s !== NONE && (sa.get(s) ?? 0) < n);
    const more = [...sa].some(([s, n]) => n > (sb.get(s) ?? 0));
    // 前からある行の参照: 前の当たり方が減り、今の当たり方が増えた
    if (was.length && less && more) names.add(now[0].name);
    // 新しい行(同じ文を増やした分を含む)の参照: どの宣言にも当たらず、囲む関数の中に同じ名前の宣言がある
    else if (now.length > was.length && (sa.get(NONE) ?? 0) > (sb.get(NONE) ?? 0) && now.some((r) => !r.decls.length && r.near)) names.add(now[0].name);
  }
  return { broken: false, names: [...names] };
}

// 位置と引用符の違いを除いた、節の中身の文字列
const shape = (node) => JSON.stringify(node, (k, v) => (['start', 'end', 'loc', 'range', 'raw'].includes(k) ? undefined : typeof v === 'bigint' ? `${v}n` : v));
// 呼び出しの文の、await を除いた呼び出し。呼び出しの文でないときは null
const callOf = (stmt) => {
  if (stmt.type !== 'ExpressionStatement') return null;
  let e = stmt.expression;
  while (e.type === 'AwaitExpression') e = e.argument;
  const inner = e.type === 'ChainExpression' ? e.expression : e;
  return inner.type === 'CallExpression' ? e : null;
};
// 節の中で実行される呼び出しの文を集める。定義するだけの関数の中は見ず、その場で呼ぶ関数の中は見る
function callsIn(node, out = new Set()) {
  const call = callOf(node);
  if (call) out.add(shape(call));
  const called = node.type === 'CallExpression' && isFunction(node.callee) ? node.callee : null;
  for (const c of children(node)) {
    if (c === called) callsIn(c.body, out);
    else if (!isFunction(c) && c.type !== 'ClassBody') callsIn(c, out);
  }
  return out;
}

export function doubledCalls(before, after) {
  const find = (src) => {
    const tree = parse(src);
    if (!tree) return null;
    const out = [];
    const walk = (n) => {
      if (n.type === 'TryStatement' && n.finalizer) {
        const inside = callsIn(n.block);
        if (n.handler) callsIn(n.handler.body, inside);
        for (const stmt of n.finalizer.body) {
          const call = callOf(stmt);
          // 呼び出しの文を 1 行の外れの行に収めるため
          if (call && inside.has(shape(call))) out.push({ key: shape(call), text: String(src).slice(stmt.start, stmt.end).replace(/\s+/g, ' ') });
        }
      }
      children(n).forEach(walk);
    };
    walk(tree.ast);
    return out;
  };
  const b = find(before), a = find(after);
  if (!b || !a) return [];
  const left = tally(b.map((x) => x.key));
  return a.filter((x) => { const n = left.get(x.key) ?? 0; left.set(x.key, n - 1); return n <= 0; }).map((x) => x.text);
}

export function codeNames(src) {
  const tree = parse(src);
  if (!tree) return null;
  const names = new Set();
  const walk = (n) => {
    if (n.type === 'Identifier' || n.type === 'PrivateIdentifier') { names.add(n.name); return; }
    const skip = n.type === 'MemberExpression' && !n.computed ? n.property
      : n.type === 'Property' && !n.computed && !n.shorthand && !n.method && n.kind === 'init' ? n.key
        : n.type === 'LabeledStatement' ? n.label : null;
    for (const c of children(n)) if (c !== skip) walk(c);
  };
  walk(tree.ast);
  return names;
}
