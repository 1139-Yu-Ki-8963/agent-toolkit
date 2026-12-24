#!/usr/bin/env node
// 目的: AI が書いた記入の JSON を、形(ajv と references/<記入の種類>.schema.json)、根拠(ファイルのその行に、その文字そのままがあるか)、決まらない(答えが「決まらない」か)の順で確かめ、外れた所を 1 行ずつ出す。
// 引数: <記入の種類> <記入の JSON のパス> --tmp <一時フォルダ> [--base <根拠の基準のフォルダ>] か、--form <記入の種類>(記入の形を出す)。ほかのスクリプトが require でも読む
// 読むもの: <記入の JSON のパス>、references/<記入の種類>.schema.json、根拠のファイル
// 書くもの: <一時フォルダ>/attempts/<記入の種類>(外れた回数)。--form のときは標準出力に記入の形の JSON
// 終了コード: 0 は合格、1 は外れあり、6 は止まる、2 は呼び出しの誤り
// 使い方: node facts.js <記入の種類> <記入の JSON のパス> --tmp <一時フォルダ> [--base <根拠のファイルの相対パスの基準のフォルダ(既定は今のフォルダ)>]
//   記入の種類: request、target-answers、items、switch、kit、kit-db、texts、overwrite。
//   ほかのスクリプトは、関数 checkFacts(kind, data, opts) と finish(kind, result, tmp) と soften(out) を require して使ってよい。
//   soften は、finish の戻り値を、AI が決める手順の直後の確かめの step の形(直せる外れと進展がないときは終了コード 0 と頭の語の行、決まらないときだけ 0 でない終了コード)に直す。
//   checkFacts の opts: { baseDir: 根拠の相対パスの基準, extra: (data) => [{ path, reason }](形が合ったあとに呼ぶ、その記入だけの確かめ), expectedIds: [答えが要る id](target-answers だけ) }。
// 根拠の形: { "file", "line"(1 から), "quote"(その行の文字そのまま。4 文字以上) }。quote は、その行の部分一致で確かめる(前後の空白を無視しない)。file と line と text を持つ組(texts の where)は、ファイルとその行があるかだけを確かめ、file は作業フォルダからの相対パス(絶対パスと「..」は外れ)とする。
// 答えの語: はい、いいえ、決まらない。「決まらない」が 1 つでもあれば、既定の値で埋めずに止まる。
// 外れた回数: <一時フォルダ>/attempts/<記入の種類> に数える。1 回目と 2 回目の外れは終了コード 1、3 回目(2 回直しても外れた)は「止まる: <記入の種類> を 2 回直しても外れた」で終了コード 6。合格すると数を消す。
// 出力(標準出力): 外れは `外れ: <JSON の道>: <理由>`、決まらないは `決まらない: <JSON の道>`。
// 終了コード: 0 は合格、1 は外れあり(直して、もう一度実行する)、6 は止まる(決まらないがある、または 2 回直しても外れた)、2 は呼び出しの誤り(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { tool } = require('./tool.js');

const KINDS = ['request', 'target-answers', 'items', 'switch', 'kit', 'kit-db', 'texts', 'overwrite'];
const SCHEMA_DIR = path.join(__dirname, '..', 'references');
// 3 回目の外れで止めるため。
const MAX_FAILS = 3;
const USAGE = '使い方: node facts.js <記入の種類(' + KINDS.join('、') + ')> <記入の JSON のパス> --tmp <一時フォルダ> [--base <基準のフォルダ>]\n';

const validators = new Map();
function validatorFor(kind) {
  if (!validators.has(kind)) {
    const Ajv = tool('ajv');
    const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
    validators.set(kind, ajv.compile(JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, kind + '.schema.json'), 'utf8'))));
  }
  return validators.get(kind);
}

// ajv の instancePath(/items/0/draw)を、記入の JSON の道(items[0].draw)に直す。
function dotted(instancePath, extra) {
  // JSON Pointer で逃がしたキー名の中の「/」と「~」を正しく戻すため。
  const parts = instancePath.split('/').slice(1).map(s => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let out = '';
  // 数だけの部分を添字にして、items[0].draw の形にするため。
  for (const p of parts) out += /^\d+$/.test(p) ? '[' + p + ']' : (out ? '.' : '') + p;
  if (extra) out += (out ? '.' : '') + extra;
  return out || '$';
}

function reasonOf(e) {
  const p = e.params || {};
  switch (e.keyword) {
    case 'type': return '型が違う(期待: ' + [].concat(p.type).join(' か ') + ')';
    case 'enum': return '選択肢(' + p.allowedValues.join('、') + ')のどれでもない';
    case 'const': return '値は「' + p.allowedValue + '」だけ';
    case 'minLength': return p.limit + ' 文字以上でない';
    case 'minItems': return p.limit + ' 件以上でない';
    case 'minimum': return p.limit + ' 以上でない';
    case 'pattern': return '決まった形(' + p.pattern + ')でない';
    case 'required': return '欄「' + p.missingProperty + '」がない';
    case 'additionalProperties': return '決まっていない欄「' + p.additionalProperty + '」がある';
    case 'not': return '使えない値';
    case 'minProperties': return '欄を ' + p.limit + ' 個以上持たない';
    case 'propertyNames': return '欄の名前「' + p.propertyName + '」が決まった形でない';
    case 'false schema': return 'この欄は、ほかの欄と一緒に書けない';
    default: return e.message;
  }
}

function schemaViolations(kind, data) {
  const validate = validatorFor(kind);
  if (validate(data)) return [];
  const out = [];
  for (const e of validate.errors) {
    if (e.keyword === 'if') continue;
    const at = e.keyword === 'required' ? dotted(e.instancePath, e.params.missingProperty)
      : e.keyword === 'additionalProperties' ? dotted(e.instancePath, e.params.additionalProperty)
        : dotted(e.instancePath);
    out.push({ path: at, reason: reasonOf(e) });
  }
  return out;
}

// 記入の中の、file と line を持つ組を、根拠として確かめる(quote があればその行にあるか、なければファイルと行があるか)。
function evidenceViolations(data, baseDir) {
  const out = [];
  const cache = new Map();
  const linesOf = file => {
    const abs = path.isAbsolute(file) ? file : path.resolve(baseDir, file);
    if (!cache.has(abs)) {
      let lines = null;
      // 行の数と中身を CRLF に左右されないようにし、読めないときは null のままにするため。
      try { lines = fs.readFileSync(abs, 'utf8').split('\n').map(l => l.replace(/\r$/, '')); } catch (e) { lines = null; }
      cache.set(abs, lines);
    }
    return cache.get(abs);
  };
  const walk = (v, at) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, at + '[' + i + ']')); return; }
    if (!v || typeof v !== 'object') return;
    if (typeof v.file === 'string' && Number.isInteger(v.line) && v.line >= 1 && (typeof v.quote === 'string' || typeof v.text === 'string')) {
      const isWhere = typeof v.quote !== 'string';
      // 絶対パス、ドライブ名、.. で、作業フォルダの外を指させないため。
      if (isWhere && (path.isAbsolute(v.file) || /^[A-Za-z]:/.test(v.file) || v.file.split(/[\\/]/).includes('..'))) {
        out.push({ path: at, reason: 'file「' + v.file + '」が、作業フォルダからの相対パスでない(絶対パスと「..」は使えない)' });
        for (const k of Object.keys(v)) walk(v[k], at === '$' ? k : at + '.' + k);
        return;
      }
      const lines = linesOf(v.file);
      if (!lines) out.push({ path: at, reason: 'ファイル ' + v.file + ' を読めない' });
      else if (v.line > lines.length) out.push({ path: at, reason: v.file + ' は ' + lines.length + ' 行までで、' + v.line + ' 行目がない' });
      else if (typeof v.quote === 'string') {
        // 引用を 1 行の部分一致で確かめるため。
        if (/[\r\n]/.test(v.quote)) out.push({ path: at, reason: '引用が 2 行以上にまたがる(1 行の中の文字だけを書く)' });
        else if (!lines[v.line - 1].includes(v.quote)) out.push({ path: at, reason: v.file + ' の ' + v.line + ' 行目に引用「' + v.quote + '」がない' });
      }
    }
    for (const k of Object.keys(v)) walk(v[k], at === '$' ? k : at + '.' + k);
  };
  walk(data, '$');
  return out;
}

function undecidedPlaces(data) {
  const out = [];
  const walk = (v, at) => {
    if (v === '決まらない') { out.push(at); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, at + '[' + i + ']')); return; }
    if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], at === '$' ? k : at + '.' + k);
  };
  walk(data, '$');
  return out;
}

function idViolations(data, ids) {
  const out = [];
  const seen = new Map();
  (data.answers || []).forEach((a, i) => {
    if (seen.has(a.id)) out.push({ path: 'answers[' + i + '].id', reason: 'id「' + a.id + '」の答えが 2 回ある' });
    seen.set(a.id, true);
    if (!ids.includes(a.id)) out.push({ path: 'answers[' + i + '].id', reason: 'id「' + a.id + '」は、問いの一覧にない' });
  });
  for (const id of ids) if (!seen.has(id)) out.push({ path: 'answers', reason: 'id「' + id + '」の答えがない' });
  return out;
}

// 戻り値: { ok, violations: [{ path, reason }], undecided: [道] }。外れがあるときは undecided を調べない。
function checkFacts(kind, data, opts) {
  const o = opts || {};
  if (!KINDS.includes(kind)) throw new Error('記入の種類が ' + KINDS.join('、') + ' のどれでもない: ' + kind + '。種類を ' + KINDS.join('、') + ' のどれかに直してください。');
  let violations = schemaViolations(kind, data);
  if (!violations.length) {
    violations = evidenceViolations(data, o.baseDir || process.cwd());
    if (kind === 'target-answers' && o.expectedIds) violations = violations.concat(idViolations(data, o.expectedIds));
    if (typeof o.extra === 'function') violations = violations.concat(o.extra(data) || []);
  }
  const undecided = violations.length ? [] : undecidedPlaces(data);
  return { ok: !violations.length && !undecided.length, violations, undecided };
}

function attemptsFile(tmp, kind) { return path.join(tmp, 'attempts', kind); }
function readAttempts(tmp, kind) { try { return parseInt(fs.readFileSync(attemptsFile(tmp, kind), 'utf8'), 10) || 0; } catch (e) { return 0; } }

// 確かめの結果を、標準出力の行と終了コードにし、外れた回数を数える。戻り値: { code, lines }。
function finish(kind, result, tmp) {
  const lines = [];
  const file = attemptsFile(tmp, kind);
  if (result.violations.length) {
    for (const v of result.violations) lines.push('外れ: ' + v.path + ': ' + v.reason);
    const n = readAttempts(tmp, kind) + 1;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(n) + '\n');
    if (n >= MAX_FAILS) { lines.push('止まる: ' + kind + ' を 2 回直しても外れた'); return { code: 6, lines }; }
    return { code: 1, lines };
  }
  if (result.undecided.length) {
    for (const u of result.undecided) lines.push('決まらない: ' + u);
    return { code: 6, lines };
  }
  try { fs.rmSync(file, { force: true }); } catch (e) { /* 数がないだけ */ }
  return { code: 0, lines };
}

// finish の戻り値を、AI が決める手順の直後の確かめの step(規約集 skill-template-rule の規則「AI が決める手順に当たる step のあとに置く 2 つの step」)の形に直す。
// 確かめの step は、終了コードが 0 でないときに中止し、終了コード 0 の頭の語の行で [やり直し] の戻り先へ戻るか、進展がないときの質問を出すため。
// 外れ(終了コード 1)は、終了コード 0 と「外れ:」の行にする。2 回直しても外れた(終了コード 6 と「止まる:」の行)は、「止まる:」の行を「進展なし:」の行に替えて終了コード 0 にする。決まらない(終了コード 6 と「決まらない:」の行)は、そのまま返す。
function soften(out) {
  if (out.code === 1) return { code: 0, lines: out.lines };
  if (out.code === 6 && out.lines.some(l => l.startsWith('止まる: '))) return { code: 0, lines: out.lines.map(l => (l.startsWith('止まる: ') ? '進展なし: ' + l.slice('止まる: '.length) : l)) };
  return out;
}

// JSON を読む。読めないときは、記入の外れとして返す。
function readJson(file) {
  try { return { data: JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  catch (e) { return { error: { path: '$', reason: 'JSON として読めない(' + e.message.split('\n')[0] + ')' } }; }
}

function questionIds(tmp) {
  try {
    const q = JSON.parse(fs.readFileSync(path.join(tmp, 'target-questions.json'), 'utf8'));
    const list = Array.isArray(q) ? q : q.questions;
    return Array.isArray(list) ? list.map(x => x.id).filter(x => typeof x === 'string') : undefined;
  } catch (e) { return undefined; }
}

// 記入の確かめを単独で実行した step が、中止の表示の理由とユーザーが次にすることを写せるように、0 でない終了コードのときに標準エラーに出す 2 行。
function explain(code, lines) {
  const first = (head) => lines.filter(l => l.startsWith(head)).join('、');
  const [reason, next] = code === 1 ? ['記入が確かめに外れた(' + first('外れ: ') + ')', '外れの行が挙げた欄を直してから、もう一度実行する。']
    : lines.some(l => l.startsWith('止まる: ')) ? ['記入を 2 回直しても外れた(' + first('外れ: ') + ')', '外れの行が挙げた欄の根拠のファイルと行を確かめてから、もう一度実行する。']
    : ['記入の答えが決まらない(' + first('決まらない: ') + ')', 'その行が挙げた問いの答えを、依頼の文か会話で決めてから、もう一度実行する。'];
  process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n');
}
const USAGE_STOP = '理由: facts.js の引数の形が違う。\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n';

function main(argv) {
  // --form は、記入の形(references/ の JSON Schema)を標準出力に出す。実行者は 形のファイルを直に読まず、この出力で記入の形を知る。
  if (argv[0] === '--form') {
    if (argv.length !== 2 || !KINDS.includes(argv[1])) { process.stderr.write(USAGE + USAGE_STOP); return 2; }
    process.stdout.write(fs.readFileSync(path.join(SCHEMA_DIR, argv[1] + '.schema.json'), 'utf8'));
    return 0;
  }
  const ti = argv.indexOf('--tmp'), bi = argv.indexOf('--base');
  const rest = argv.filter((a, i) => a !== '--tmp' && a !== '--base' && !(ti >= 0 && i === ti + 1) && !(bi >= 0 && i === bi + 1));
  if (rest.length !== 2 || ti < 0 || !argv[ti + 1] || !KINDS.includes(rest[0]) || (bi >= 0 && !argv[bi + 1])) { process.stderr.write(USAGE + USAGE_STOP); return 2; }
  const tmp = argv[ti + 1];
  const kind = rest[0];
  let result;
  const r = readJson(rest[1]);
  try {
    if (r.error) result = { ok: false, violations: [r.error], undecided: [] };
    else {
      const opts = { baseDir: bi >= 0 ? argv[bi + 1] : process.cwd() };
      if (kind === 'target-answers') opts.expectedIds = questionIds(tmp);
      result = checkFacts(kind, r.data, opts);
    }
    const out = finish(kind, result, tmp);
    if (out.lines.length) process.stdout.write(out.lines.join('\n') + '\n');
    if (out.code !== 0) explain(out.code, out.lines);
    return out.code;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n理由: 記入を確かめられない(' + e.message.split('\n')[0] + ')。\nユーザーが次にすること: 記入の JSON のファイルを確かめてから、もう一度実行する。\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { KINDS, MAX_FAILS, checkFacts, finish, soften, readJson, readAttempts, dotted };
