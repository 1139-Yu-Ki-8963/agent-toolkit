#!/usr/bin/env node
// 判定者の返り値のファイルを、実行者の手を通さずに読む。--check は値の決まりとパスと語句を照らし合わせて外れた箇所を出し、--write は判定の結果.json と判定の引用.json を書き、--verify は書いた JSON が返り値と同じかを確かめる。
// 使い方: node read-verdicts.js --check --dir <一時フォルダ> --repo <リポジトリのフォルダ> --template <判定の委任.md> --batch <組の番号> [--rewritten]
//         node read-verdicts.js --write --dir <一時フォルダ> --repo <リポジトリのフォルダ>
//         node read-verdicts.js --verify --dir <一時フォルダ> --repo <リポジトリのフォルダ>
// 終了コード: 0 正常(外れた箇所なし)、1 外れた箇所あり、2 呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');

const NAMES = ['記載', '判定', '重さ', '詳細設計の場所', '詳細設計の照合する語句', '決定の記録の場所', '決定の記録の照合する語句', '理由'];
const VERDICTS = ['一致', '不一致', '判定できない'];
const SEVERITIES = ['重大', '中', '軽'];
const PLACE = /^(.+) の (\d+)〜(\d+) 行目$/;

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i].replace(/^--/, '');
    if (['check', 'write', 'verify', 'rewritten'].includes(name)) args[name] = true;
    else args[name] = argv[(i += 1)];
  }
  return args;
}

function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(2);
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    fail('ファイルを読めない: ' + file);
  }
}

function readJson(file) {
  let value;
  try {
    value = JSON.parse(readText(file));
  } catch (error) {
    fail('JSON を読めない: ' + file);
  }
  if (!Array.isArray(value)) fail('JSON が配列でない: ' + file);
  return value;
}

function squash(text) {
  return String(text).normalize('NFC').replace(/\s+/g, '');
}

function parse(text) {
  const result = [];
  let block = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (line.startsWith('記載: ')) {
      block = [];
      result.push(block);
    } else if (line.trim() === '') {
      block = null;
    }
    if (!block) continue;
    const at = line.indexOf(': ');
    block.push(at < 0 ? { name: '', value: line } : { name: line.slice(0, at), value: line.slice(at + 2).trim() });
  }
  return result.map((lines) => ({ id: lines[0].value, lines: lines }));
}

function sentences(text) {
  const value = String(text).trim();
  const ends = (value.match(/。/g) || []).length;
  return ends + (value.replace(/[\s\S]*。/, '').trim() ? 1 : 0);
}

function pairs(lines, placeName, phraseName) {
  const places = lines.filter((line) => line.name === placeName).map((line) => line.value);
  const phrases = lines.filter((line) => line.name === phraseName).map((line) => line.value);
  return { places: places, phrases: phrases };
}

function lineCount(repo, file) {
  const root = fs.realpathSync(repo);
  const full = path.resolve(root, file);
  if (!full.startsWith(root + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return fs.readFileSync(full, 'utf8').split(/\r?\n/);
}

function checkPlaces(repo, id, kind, found, issues) {
  const { places, phrases } = found;
  const name = kind + 'の場所';
  if (places.length === 0) return issues.push([id, name, '行がない', '「<相対パス> の <開始の行>〜<終了の行> 行目」か「なし」']);
  if (places.length !== phrases.length) return issues.push([id, kind + 'の照合する語句', '組の行がそろわない', '場所の行と突き合わせる語句の行を 1 組ずつ持つ']);
  if (places.includes('なし') && places.length > 1) issues.push([id, name, '「なし」とほかの場所が並ぶ', '「なし」は、組が 1 つだけのときに限る']);
  places.forEach((place, index) => {
    const phrase = phrases[index];
    if (place === 'なし') {
      if (phrase !== 'なし') issues.push([id, kind + 'の照合する語句', '場所が「なし」なのに語句が「なし」でない', '場所が「なし」なら「なし」']);
      return;
    }
    const match = PLACE.exec(place);
    if (!match) return issues.push([id, name, '形が違う(' + place + ')', '「<相対パス> の <開始の行>〜<終了の行> 行目」か「なし」']);
    const start = Number(match[2]);
    const end = Number(match[3]);
    if (start < 1 || end < start) return issues.push([id, name, '行の範囲が逆か 0 から始まる(' + place + ')', '開始の行と終了の行が 1 以上の整数で、開始の行が終了の行以下']);
    const lines = lineCount(repo, match[1]);
    if (!lines) return issues.push([id, name, 'パス ' + match[1] + ' のファイルがリポジトリのフォルダの中にない', 'リポジトリのフォルダからの相対パスで、あるファイルを指す']);
    if (end > lines.length) return issues.push([id, name, '行の範囲がファイルの外にある(' + place + ')', '終了の行がファイルの行の数以下']);
    if (!phrase || phrase === 'なし') return issues.push([id, kind + 'の照合する語句', '場所があるのに語句がない', '場所の行の範囲にある語句をそのまま写した 1 句']);
    if (!squash(lines.slice(start - 1, end).join('\n')).includes(squash(phrase))) issues.push([id, kind + 'の照合する語句', '語句「' + phrase + '」が ' + place + ' にない', '場所の行の範囲にある語句をそのまま写した 1 句']);
  });
}

function check(repo, ids, blocks) {
  const issues = [];
  const seen = new Set();
  for (const block of blocks) {
    if (!ids.includes(block.id)) {
      issues.push([block.id, '記載', '組にない記載', '組の記載の識別の値と過不足なく 1 つずつ一致する']);
      continue;
    }
    if (seen.has(block.id)) {
      issues.push([block.id, '記載', '同じ記載の塊が 2 つ以上ある', '組の記載の識別の値と過不足なく 1 つずつ一致する']);
      continue;
    }
    seen.add(block.id);
    const one = (name) => block.lines.filter((line) => line.name === name);
    for (const name of ['判定', '重さ', '理由']) {
      if (one(name).length === 0) issues.push([block.id, name, '行がない', '塊は「' + name + ': 」の行を 1 つ持つ']);
      if (one(name).length > 1) issues.push([block.id, name, '行が 2 つ以上ある', '塊は「' + name + ': 」の行を 1 つ持つ']);
    }
    for (const line of block.lines) if (!NAMES.includes(line.name)) issues.push([block.id, line.name || '(名前のない行)', '決めた名前の行でない(' + line.value + ')', '塊は「記載」「判定」「重さ」「詳細設計の場所」「詳細設計の照合する語句」「決定の記録の場所」「決定の記録の照合する語句」「理由」の行だけを持つ']);
    const verdict = (one('判定')[0] || {}).value;
    const severity = (one('重さ')[0] || {}).value;
    const reason = (one('理由')[0] || {}).value;
    if (verdict !== undefined && !VERDICTS.includes(verdict)) issues.push([block.id, '判定', '値が「' + verdict + '」', '「一致」「不一致」「判定できない」のどれか 1 つ']);
    if (severity !== undefined && verdict === '不一致' && !SEVERITIES.includes(severity)) issues.push([block.id, '重さ', '値が「' + severity + '」', '判定が「不一致」なら「重大」「中」「軽」のどれか 1 つ']);
    if (severity !== undefined && verdict !== '不一致' && severity !== 'なし') issues.push([block.id, '重さ', '値が「' + severity + '」', '判定が「不一致」でなければ「なし」']);
    if (reason !== undefined && (sentences(reason) < 1 || sentences(reason) > 2)) issues.push([block.id, '理由', sentences(reason) + ' 文ある', '1〜2 文']);
    if (reason !== undefined && /\d+\s*行目/.test(reason)) issues.push([block.id, '理由', '行の番号を持つ', '「<数字> 行目」の形の行の番号を持たない']);
    checkPlaces(repo, block.id, '詳細設計', pairs(block.lines, '詳細設計の場所', '詳細設計の照合する語句'), issues);
    const decisions = pairs(block.lines, '決定の記録の場所', '決定の記録の照合する語句');
    if (verdict !== '不一致' && decisions.places.some((place) => place !== 'なし')) issues.push([block.id, '決定の記録の場所', '判定が「不一致」でないのに場所がある', '判定が「不一致」でなければ「なし」']);
    else checkPlaces(repo, block.id, '決定の記録', decisions, issues);
  }
  for (const id of ids) if (!seen.has(id)) issues.push([id, '記載', '塊がない', '組の記載の識別の値と過不足なく 1 つずつ一致する']);
  return issues;
}

function toPlaces(found, owner, kind) {
  return found.places.filter((place) => place !== 'なし').map((place, index) => {
    const match = PLACE.exec(place);
    return { id: owner + '/' + kind + '/' + (index + 1), owner: owner, kind: kind, file: match[1], start: Number(match[2]), end: Number(match[3]), phrase: found.phrases[index] };
  });
}

function build(dir, repo) {
  const batches = readJson(path.join(dir, '組の一覧.json'));
  const parsed = new Map();
  for (const batch of batches) {
    const rewritten = path.join(dir, '判定の返り値-' + batch.no + '-書き直し.txt');
    const file = fs.existsSync(rewritten) ? rewritten : path.join(dir, '判定の返り値-' + batch.no + '.txt');
    const blocks = parse(readText(file));
    const issues = check(repo, batch.ids, blocks);
    if (issues.length) fail('返り値 ' + path.basename(file) + ' が値の決まりに合わない(記載 ' + issues[0][0] + ' の ' + issues[0][1] + ': ' + issues[0][2] + ')');
    for (const block of blocks) parsed.set(block.id, block);
  }
  const verdicts = [];
  const quotes = [];
  for (const item of readJson(path.join(dir, '記載の一覧.json'))) {
    const id = String(item.id);
    if (item.state !== '切り出せた') {
      verdicts.push({ id: id, verdict: '判定できない', severity: 'なし', reason: String(item.reason) });
      continue;
    }
    const block = parsed.get(id);
    if (!block) fail('記載 ' + id + ' の返り値がない');
    const value = (name) => block.lines.find((line) => line.name === name).value;
    const verdict = value('判定');
    verdicts.push({ id: id, verdict: verdict, severity: value('重さ'), reason: value('理由') });
    quotes.push(...toPlaces(pairs(block.lines, '詳細設計の場所', '詳細設計の照合する語句'), id, '詳細設計'));
    if (verdict === '不一致') quotes.push(...toPlaces(pairs(block.lines, '決定の記録の場所', '決定の記録の照合する語句'), id, '決定の記録'));
  }
  return { verdicts: verdicts, quotes: quotes };
}

function template(file, heading) {
  const text = readText(file);
  const start = text.indexOf('\n' + heading + '\n');
  if (start < 0) fail('雛形に見出し「' + heading + '」がない');
  const match = /````text\n([\s\S]*?)\n````/.exec(text.slice(start));
  if (!match) fail('雛形の「' + heading + '」の章に指示文のコードブロックがない');
  return match[1];
}

const args = readArgs(process.argv.slice(2));
if (!args.dir || !args.repo || [args.check, args.write, args.verify].filter(Boolean).length !== 1) fail('使い方: node read-verdicts.js --check|--write|--verify --dir <フォルダ> --repo <フォルダ> [--template <md> --batch <番号> [--rewritten]]');
if (args.check) {
  if (!args.template || !args.batch) fail('--check には --template と --batch が要る');
  const no = String(args.batch).padStart(3, '0');
  const batch = readJson(path.join(args.dir, '組の一覧.json')).find((entry) => entry.no === no);
  if (!batch) fail('組の一覧.json に組 ' + no + ' がない');
  const file = path.join(args.dir, '判定の返り値-' + no + (args.rewritten ? '-書き直し' : '') + '.txt');
  const text = readText(file);
  const issues = check(args.repo, batch.ids, parse(text));
  const lines = issues.map(([id, name, how, rule]) => '- 記載 ' + id + ' の ' + name + ': ' + how + '(決まり: ' + rule + ')');
  if (lines.length && !args.rewritten) {
    const rewrite = template(args.template, '## 書き直しの指示文').replace('<外れた箇所の一覧>', () => lines.join('\n'));
    const request = readText(path.join(args.dir, batch.request)).replace(/\n$/, '');
    fs.writeFileSync(path.join(args.dir, '書き直しの依頼-' + no + '.txt'), request + '\n\n前に返した返り値:\n' + text.replace(/\n$/, '') + '\n\n' + rewrite + '\n');
  }
  process.stdout.write(lines.length ? lines.join('\n') + '\n' : '外れた箇所: なし\n');
  process.exit(lines.length ? 1 : 0);
}
const built = build(args.dir, args.repo);
if (args.write) {
  try {
    fs.writeFileSync(path.join(args.dir, '判定の結果.json'), JSON.stringify(built.verdicts, null, 2) + '\n');
    fs.writeFileSync(path.join(args.dir, '判定の引用.json'), JSON.stringify(built.quotes, null, 2) + '\n');
  } catch (error) {
    fail('判定の結果.json か判定の引用.json を書けない');
  }
  process.stdout.write('判定: ' + built.verdicts.length + ' 件、詳細設計と決定の記録の場所: ' + built.quotes.length + ' 件\n');
  process.exit(0);
}
const findings = [];
const written = new Map(readJson(path.join(args.dir, '判定の結果.json')).map((entry) => [String(entry.id), entry]));
for (const entry of built.verdicts) {
  const other = written.get(entry.id);
  if (!other) findings.push('合わない: 判定の結果.json に記載 ' + entry.id + ' がない');
  else for (const key of ['verdict', 'severity', 'reason']) if (String(other[key]) !== String(entry[key])) findings.push('合わない: 判定の結果.json の記載 ' + entry.id + ' の ' + key + ' が返り値と違う');
}
if (written.size !== built.verdicts.length) findings.push('合わない: 判定の結果.json の件数 ' + written.size + ' が返り値の件数 ' + built.verdicts.length + ' と違う');
const key = (entry) => [entry.owner, entry.kind, entry.file, entry.start, entry.end, entry.phrase].join('\u0000');
const owners = new Set(built.verdicts.map((entry) => entry.id));
const quoted = readJson(path.join(args.dir, '引用の場所.json')).filter((entry) => (entry.kind === '詳細設計' || entry.kind === '決定の記録') && owners.has(String(entry.owner))).map(key).sort();
const expected = built.quotes.map(key).sort();
if (quoted.join('\n') !== expected.join('\n')) findings.push('合わない: 引用の場所.json の詳細設計と決定の記録の場所が、返り値の場所と違う');
process.stdout.write(findings.length ? findings.join('\n') + '\n' : '返り値との一致: 判定の結果.json と引用の場所.json が返り値と合う\n');
process.exit(findings.length ? 1 : 0);
