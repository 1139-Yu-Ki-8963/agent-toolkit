#!/usr/bin/env node
// 目的: 決定の記録の JSON の全文を、組み立てる前のデータと同じ構造に読み直す(テストが、組み立てる前と比べるために使う)
// 引数: なし(部品。実行しない)
// 読むもの: なし(引数で渡した文字列だけを読む)
// 書くもの: なし
// 終了コード: なし
// このスキルのテストで使うスクリプト
import { LOOK_KEY } from '../decision-record.mjs';
import { readDecisionItems } from '../read-decisions.mjs';

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// 記録の全文を、組み立てる前のデータと同じ構造にする。
export function parseRecord(text) {
  const json = JSON.parse(text);
  const decisions = readDecisionItems({ 値: json['値'] ?? [], 部品: json['部品'] ?? [], [LOOK_KEY]: json[LOOK_KEY] ?? [] });
  const list = (key) => (Array.isArray(json[key]) ? json[key] : []);
  // 出典の組({文書の id、ファイル、行、文})。
  const srcOf = (x) => ({ source: x['文書の id'], file: x['ファイル'] ?? '', line: x['行'] ?? null, quote: x['文'] });
  const pj = isObject(json['プロジェクト']) ? json['プロジェクト'] : {};
  const project = { name: pj.name ?? '', description: pj.description ?? '', overview: (pj['Overview の文'] ?? []).map((o) => { const x = srcOf(o); return { source: x.source, file: x.file, line: x.line, text: x.quote }; }) };
  const sources = list('出典').map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version, state: s['状態'] }));
  const ex = isObject(json['既にある DESIGN.md']) ? json['既にある DESIGN.md'] : {};
  const existing = {
    form: ex['形'] ?? '',
    sha256: ex.sha256 ?? 'なし',
    sources: (ex['出典'] ?? []).map((s) => ({ id: s['文書の id'], title: s['題名'], location: s['場所'], version: s.version })),
    max: isObject(ex['規則の最大の番号']) ? { ...ex['規則の最大の番号'] } : {},
  };
  const tokens = list('ルールの文書のトークン').map((t) => { const x = srcOf(t['出典']); return { name: t['トークンの名前'], value: t['値'], source: x.source, file: x.file, line: x.line, quote: x.quote }; });
  const rules = list('規則').map((r) => {
    const x = srcOf(r['出典']);
    return { prefix: r['頭の語'], number: r['番号'], heading: r['見出し'], text: r['規則の文'], target: r['決まりの対象'] ?? '', exampleOrigin: r['例文の出どころ'] ?? '実行者が書いた', source: x.source, file: x.file, line: x.line, quote: x.quote, weight: r['重さ'], place: r['確かめる場所'], pass: r['合格の例'], fail: r['違反の例'], tokens: r['トークン'], origin: r['番号の由来'], rejected: (r['採らなかった決まり'] ?? []).map((y) => ({ ...srcOf(y), reason: y['採らなかった理由'] })) };
  });
  const excluded = list('入れなかった決まり').map((x) => ({ ...srcOf(x), reason: x['入れなかった理由'] }));
  const tp = json['雛形'];
  const template = isObject(tp) ? { state: tp['状態'], source: tp['文書の id'], location: tp['場所'], version: tp.version } : null;
  const max = isObject(json['規則の番号の最大']) ? { ...json['規則の番号の最大'] } : {};
  return { values: decisions.values, parts: decisions.parts, looks: decisions.looks, project, sources, existing, tokens, rules, removed: list('消す規則'), excluded, template, max };
}
