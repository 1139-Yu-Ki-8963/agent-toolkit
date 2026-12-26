#!/usr/bin/env node
// 目的: 辞書の案のすべての項目の例文を textlint で検査し、項目ごとの合否と、次に行うことを決めて、試験の結果の JSON と標準出力に出す
// 引数: "<一時フォルダのパス>" "<ツールのフォルダのパス>"
// 読むもの: <一時フォルダのパス>/案/ の ai-words-dict.json と .textlintrc.json、前の回の 試験の結果.json(あるときだけ)と references/試験の結果.schema.json、<ツールのフォルダのパス>/node_modules の textlint 一式
// 書くもの: <一時フォルダのパス>/試験の結果.json と 試験の例文.md
// 終了コード: 0 は試験をした。1 は前の回の試験の結果が形に合わない。2 は引数か Ajv 一式の不足。5 は、読めないか書けないか、textlint が検査できない。9 は想定外の失敗
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson, readShaped, runWhenDirect, stop, writeShaped, writeText } from './guard-shape.mjs';
import { PROPOSAL, TEMP, twoArgs } from './registration.mjs';

export function listExamples(entries) {
  return entries.flatMap((e, 番号) => [
    ...(e.flagged ?? []).map((文) => ({ 番号, 文, 期待: '当たる' })),
    ...(e.allowed ?? []).map((文) => ({ 番号, 文, 期待: '当たらない' })),
  ]);
}

// 例文は 1 行おきに書くので、k 番目(0 から数える)の例文は、2k + 1 行目にある
export function judge(entries, examples, hitLines) {
  return entries.map((e, 番号) => {
    const 例文 = examples.map((x, k) => ({ ...x, 実際: hitLines.has(2 * k + 1) ? '当たる' : '当たらない' }))
      .filter((x) => x.番号 === 番号).map(({ 文, 期待, 実際 }) => ({ 文, 期待, 実際 }));
    return { 語: String(e.word ?? '語の欄がない項目'), 使い方: String(e.usage ?? '使い方の欄がない'), 合否: 例文.every((x) => x.期待 === x.実際) ? '通った' : '通らない', 例文 };
  });
}

const failed = (items) => items.filter((i) => i.合否 === '通らない');

export function decideNext(items, previous) {
  const now = failed(items);
  if (!now.length) return '書く前の確認へ進む';
  const before = failed(previous?.項目 ?? []);
  if (!before.length) return '項目を直す';
  // 使い方の文は直すたびに変わり得るので、語と例文が同じ項目を、前の回と同じ項目と見なす
  const key = (i) => JSON.stringify([i.語, i.例文.map((x) => x.文)]);
  const same = now.some((n) => before.some((b) => key(b) === key(n)));
  return same || now.length >= before.length ? '進展がないので聞く' : '項目を直す';
}

export function describeRest(items) {
  const now = failed(items);
  if (!now.length) return 'なし';
  const wrong = (i, 期待) => i.例文.filter((x) => x.期待 === 期待 && x.実際 !== 期待).map((x) => `「${x.文}」`).join('') || 'なし';
  return ['残っている問題:', ...now.map((i) => `- ${i.語}(${i.使い方}): 当たらなかった当てる例文は${wrong(i, '当たる')}、当たった当てない例文は${wrong(i, '当たらない')}`),
    '原因の見立て: 当てる例文と当てない例文の前後の形が同じで、意味だけが違う'].join('\n');
}

function runTextlint(temp, tools, examples) {
  if (!examples.length) return new Set();
  const file = path.join(temp, '試験の例文.md');
  writeText(file, `${examples.map((x) => x.文).join('\n\n')}\n`);
  const bin = path.join(path.resolve(tools), 'node_modules', 'textlint', 'bin', 'textlint.js');
  const next = '辞書と設定の JSON の形と、前提ツールの導入を確かめてから、もう一度実行する';
  const r = spawnSync(process.execPath, [bin, '--config', path.join(temp, PROPOSAL, '.textlintrc.json'), '--format', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0 && r.status !== 1) stop(5, `textlint が検査できない(${(r.stderr || r.error?.message || '').split('\n').find((l) => l.trim()) ?? '標準エラーは空'})`, next);
  try {
    return new Set(JSON.parse(r.stdout).flatMap((f) => f.messages).map((m) => m.line));
  } catch (e) {
    return stop(5, `textlint の出力を JSON として読めない(${e.message})`, next);
  }
}

runWhenDirect(import.meta.url, (argv) => {
  const [temp, tools] = twoArgs(argv, 'test-entries.mjs');
  const dictionary = readJson(path.join(temp, PROPOSAL, 'ai-words-dict.json'));
  if (!dictionary || !fs.existsSync(path.join(temp, PROPOSAL, '.textlintrc.json'))) stop(5, `${path.join(temp, PROPOSAL)} に辞書か設定の案がない`, 'スキルを最初から実行し直す');
  const file = path.join(temp, TEMP.試験の結果);
  const previous = readShaped('試験の結果', file);
  const examples = listExamples(dictionary.entries);
  const 項目 = judge(dictionary.entries, examples, runTextlint(temp, tools, examples));
  writeShaped('試験の結果', file, { 版: '1', 項目 });
  console.log(JSON.stringify({ 次に行うこと: decideNext(項目, previous), 残っている問題: describeRest(項目) }, null, 2));
});
