#!/usr/bin/env node
// 目的: raw.json(axe-core の生の結果)を、SARIF 形の検査結果 JSON に整形し、違反と要確認の 1 件ごとに、番号(V001、R001)と指紋(fileQuote/v1)と達成基準を付けて result.json に書く
// 引数: --tmp "<一時フォルダ>"
// 読むもの: <一時フォルダ>/inputs.json、<一時フォルダ>/raw.json
// 書くもの: <一時フォルダ>/result.json
// 終了コード: 0 は result.json を書いた。2 は呼び出しの誤りか、読めないファイル(標準エラーに「理由: 」と「ユーザーが次にすること: 」)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileQuote } from './fingerprint.mjs';

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor'];
const rank = (i) => (IMPACT_ORDER.includes(i) ? IMPACT_ORDER.indexOf(i) : IMPACT_ORDER.length);

// axe-core のタグ wcag412 などを、達成基準の番号 4.1.2 に直す(wcag2a のように英字を含むタグは版と等級なので除く)
export function successCriteria(tags) {
  const out = [];
  for (const t of tags) {
    const m = /^wcag([1-4])([0-9])([0-9]+)$/.exec(t);
    if (m) out.push(`${m[1]}.${m[2]}.${m[3]}`);
  }
  return out;
}

// http(s) の画面は、ポートが実行ごとに変わっても同じ指紋になるよう、パスと問い合わせだけを指紋の「ファイル」にする。file:// はそのまま使う
export function fingerprintFile(url) {
  if (/^https?:\/\//.test(url)) {
    const u = new URL(url);
    return u.pathname + u.search;
  }
  return url;
}

// 要素の対象(iframe と shadow DOM をまたぐと配列の配列)を、' >> ' でつないだ 1 つの文字列にする
export function targetText(target) {
  return target.map((t) => (Array.isArray(t) ? t.join(' >> ') : t)).join(' >> ');
}

const level = (kind, impact) => (kind === 'review' ? 'note' : impact === 'critical' || impact === 'serious' ? 'error' : 'warning');

export function build(inputs, raw) {
  const rules = new Map();
  const items = [];
  raw.screens.forEach((screen, screenIndex) => {
    if (!screen.opened) return;
    for (const [kind, list] of [['fail', screen.violations], ['review', screen.incomplete]]) {
      for (const rule of list) {
        if (!rules.has(rule.id)) {
          rules.set(rule.id, {
            id: rule.id,
            shortDescription: { text: rule.help },
            fullDescription: { text: rule.description },
            helpUri: rule.helpUrl,
            properties: { tags: rule.tags },
          });
        }
        for (const node of rule.nodes) {
          items.push({ kind, rule, node, screen, screenIndex });
        }
      }
    }
  });
  // 並びは、画面の順、重さ、規則の id、対象の順にして、同じ入力から同じ番号を作る
  items.sort((a, b) => a.screenIndex - b.screenIndex
    || rank(a.node.impact) - rank(b.node.impact)
    || a.rule.id.localeCompare(b.rule.id)
    || targetText(a.node.target).localeCompare(targetText(b.node.target)));
  const counters = { fail: 0, review: 0 };
  const results = ['fail', 'review'].flatMap((kind) => items.filter((x) => x.kind === kind).map((x) => {
    counters[kind] += 1;
    const target = targetText(x.node.target);
    return {
      ruleId: x.rule.id,
      kind,
      level: level(kind, x.node.impact),
      message: { text: x.rule.help },
      locations: [{
        physicalLocation: { artifactLocation: { uri: x.screen.url } },
        logicalLocations: [{ fullyQualifiedName: target, kind: 'element' }],
      }],
      partialFingerprints: { 'fileQuote/v1': fileQuote(fingerprintFile(x.screen.url), `${target} ${x.node.html}`) },
      properties: {
        number: `${kind === 'fail' ? 'V' : 'R'}${String(counters[kind]).padStart(3, '0')}`,
        画面: x.screen.id,
        impact: x.node.impact,
        達成基準: successCriteria(x.rule.tags),
        html: x.node.html,
        概要: x.node.failureSummary,
      },
    };
  }));
  const screens = raw.screens.map((s) => ({
    id: s.id,
    url: s.url,
    開けた: s.opened,
    理由: s.reason,
    ページの題名: s.title,
    最終のURL: s.finalUrl,
    実行した規則の数: s.ranRules,
    違反の数: results.filter((r) => r.kind === 'fail' && r.properties.画面 === s.id).length,
    要確認の数: results.filter((r) => r.kind === 'review' && r.properties.画面 === s.id).length,
  }));
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'axe-core', version: raw.axeVersion, rules: [...rules.values()].sort((a, b) => a.id.localeCompare(b.id)) } },
      results,
      properties: {
        検査したタグ: inputs.検査したタグ,
        画面: screens,
        件数: { 違反: counters.fail, 要確認: counters.review, 開けなかった画面: screens.filter((s) => !s.開けた).length },
      },
    }],
  };
}

function main() {
  const i = process.argv.indexOf('--tmp');
  const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
  if (i < 0 || !process.argv[i + 1]) stop('引数 --tmp がない', 'scripts/decide-inputs.mjs が出した一時フォルダを --tmp に渡してから、もう一度実行する');
  const tmp = path.resolve(process.argv[i + 1]);
  let inputs, raw;
  try {
    inputs = JSON.parse(fs.readFileSync(path.join(tmp, 'inputs.json'), 'utf8'));
    raw = JSON.parse(fs.readFileSync(path.join(tmp, 'raw.json'), 'utf8'));
  } catch (e) {
    stop(`${tmp} の inputs.json か raw.json を読めない(${e.message})`, 'scripts/decide-inputs.mjs と scripts/run-axe.mjs を実行してから、もう一度実行する');
  }
  fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(build(inputs, raw), null, 2) + '\n');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
