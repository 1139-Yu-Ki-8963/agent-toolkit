#!/usr/bin/env node
// 目的: シナリオのスキルの、情報の項目と決めごとの JSON から、言葉の一覧と、その言葉を選択肢に持つ入力の定義と直しの形のファイルを作る
// 引数: [--scenario-skill <シナリオのスキルのフォルダ>] [--check](--check は書かずに、今の 3 ファイルと同じかだけを見る)
// 読むもの: シナリオのスキルの assets の「シナリオに要る情報の項目.json」と「テストの決めごと.json」(assets に無ければ、前の版の置き場の references。どちらにも決めごとが無ければ、決めごとは空)、references/言葉の一覧.つながり.json、このスキルの assets/表示の名前.json と references/表示の名前.schema.json、references の、読む 2 ファイルと言葉の一覧の形のファイル、.tools/node_modules の Ajv、「書くもの」の 3 ファイル(--check で比べるときと、書いた直後の確かめ)
// 書くもの: assets/言葉の一覧.json、references/入力の定義.schema.json、references/直し.schema.json(--check のときは何も書かない)
// 終了コード: 0 は書けた(同じだった)。1 は表示の名前の不足か、形の外れか、元のファイルの行とのつながりの外れか、3 ファイルの食い違い。2 は引数か読み込みの誤り(情報の項目の JSON がどこにも無いときと、シナリオのスキルの JSON か、つながりの一覧が、形に合わないときを含む)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLinks, LINK_LIST_SCHEMA } from './check-links.mjs';
import { KEYS } from './definition.mjs';
import { F, HOW } from './field-names.mjs';
import { describeError } from './check-shape.mjs';
import { loadAjv } from './load-ajv.mjs';
import { reasonLines, shapeErrors } from './shape-errors.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_SCENARIO = path.join(SKILL, '..', 'designing-business-flow-test-scenarios');
export const PHASES = ['結合', '総合'];

// シナリオのスキルの JSON の、スキルのフォルダからの相対パス。使う人の手元に前の版のシナリオのスキルがあっても読めるように、assets に無ければ、前の置き場の references を見る。どちらにも無ければ null
function scenarioFile(scenarioDir, name) {
  return ['assets', 'references'].map((dir) => `${dir}/${name}.json`).find((file) => fs.existsSync(path.join(scenarioDir, file))) ?? null;
}

// シナリオのスキルの JSON を読み、形に合わないときは、外れの全件を持つ Error を投げる
function readShaped(scenarioDir, file) {
  const name = path.basename(file, '.json');
  const data = JSON.parse(fs.readFileSync(path.join(scenarioDir, file), 'utf8'));
  const errors = shapeErrors(data, name);
  if (errors.length) throw new Error(`${name}.json が形に合わない: ${errors.map((e) => e.text).join(' / ')}`);
  return data;
}

// 文を持つ項目の識別は、同じ文を 2 か所に書かないように、文から作ったハッシュ値にする
const textHash = (text) => createHash('sha256').update(text.normalize('NFC')).digest('hex').slice(0, 12);

// 項目の識別は、何度作り直しても同じになるように、区分と名前だけから作る。番号は、人が読む通し番号
const numbering = (letter) => { let n = 0; return (group, name) => ({ '識別': `${group}/${name.trim().normalize('NFC')}`, '番号': letter + String(++n).padStart(3, '0') }); };

// つながりの一覧を読み、check-links.mjs が決めた形に合わないときは、外れの全件を持つ Error を投げる
export function readLinkList(file = path.join(SKILL, 'references', '言葉の一覧.つながり.json')) {
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { Ajv } = loadAjv();
  const validate = new Ajv({ strict: true, allErrors: true, discriminator: true }).compile(LINK_LIST_SCHEMA);
  if (!validate(list)) throw new Error(`${path.basename(file)} が形に合わない: ${validate.errors.map(describeError).join(' / ')}`);
  return list;
}

// 言葉の一覧が指す元のファイルの行に、その文があるかを確かめ、外れの一覧を返す。scenarioDir は、元のファイルを持つシナリオのスキルのフォルダ
export function linkErrors(vocabulary, scenarioDir, list = readLinkList()) {
  return checkLinks(list, vocabulary, path.dirname(path.resolve(scenarioDir)));
}

export function build(scenarioDir, labels) {
  const sourceName = scenarioFile(scenarioDir, 'シナリオに要る情報の項目');
  if (!sourceName) throw Object.assign(new Error(`「シナリオに要る情報の項目.json」が、${path.basename(scenarioDir)} の assets/ にも references/ にも無い`), { next: 'シナリオのスキル designing-business-flow-test-scenarios を入れ直して、もう一度実行する' });
  const items = readShaped(scenarioDir, sourceName);
  const rulesName = scenarioFile(scenarioDir, 'テストの決めごと');
  const rules = rulesName ? readShaped(scenarioDir, rulesName) : null;
  const [infoId, ruleId, chatId, useId] = ['I', 'R', 'C', 'U'].map(numbering);
  const missing = [];
  const kinds = [];
  // 文がある行の番号を数えるために、行ごとに分ける
  const sourceLines = fs.readFileSync(path.join(scenarioDir, sourceName), 'utf8').split('\n');
  const uses = [];
  // 同じ使いみちの文は 1 件だけが持ち、求める情報の項目は、その番号で指す
  const useNumber = (text) => {
    let use = uses.find((u) => u['文'] === text);
    if (!use) uses.push(use = { ...useId('使いみち', textHash(text)), '文': text, 'ファイル': `${path.basename(scenarioDir)}/${sourceName}`, '行': sourceLines.findIndex((l) => l.includes(JSON.stringify(text))) + 1 });
    return use['番号'];
  };
  const out = { '工程': PHASES, '求める情報': {}, '使いみちの文': uses, '決めごと': {}, '決めごとの取得元': rules ? 'テストの決めごと.json' : 'なし', '資料の種類': kinds };
  for (const phase of PHASES) {
    out['求める情報'][phase] = items[phase]['項目'].map((i) => {
      const label = labels['求める情報'][i['項目']];
      if (!label) missing.push(i['項目']);
      if (!kinds.includes(i['出どころの区分'])) kinds.push(i['出どころの区分']);
      return { ...infoId(phase, i['項目']), '名前': i['項目'], '表示の名前': label ?? null, '使いみちの番号': useNumber(i['何に使うか']) };
    });
    out['決めごと'][phase] = (rules?.[phase] ?? []).map((r) => ({ ...ruleId(phase, r['決めごと']), '名前': r['決めごと'], '既定': r['既定'], '選べる値': r['選べる値'] }));
  }
  out['チャットで渡す情報'] = labels['チャットで渡す情報'].map((c) => ({ ...chatId('チャット', c['情報']), ...c }));
  return { vocabulary: out, missing };
}

// 2 つの言葉の一覧の言葉が同じか。元のファイルの置き場は、前の版のシナリオのスキルでは違うが、画面と定義に使う言葉は変わらないので、比べない
export function sameWords(a, b) {
  const words = (voc) => JSON.stringify({ ...voc, '使いみちの文': voc['使いみちの文'].map((u) => ({ ...u, 'ファイル': null })) });
  return words(a) === words(b);
}

const TEXT = { type: 'string', minLength: 1 };
const closed = (properties, required) => ({ type: 'object', additionalProperties: false, required, properties });
const listOf = (items) => ({ type: 'array', items });
const names = (rows, key) => [...new Set(rows.map((r) => r[key]))];

// 入力の定義の形。欄の足りない外れと名前の外れは definition.mjs の validate も見て、行の場所を付けて知らせる
export function definitionSchema(voc) {
  const byPhase = (make) => closed(Object.fromEntries(voc['工程'].map((p) => [p, listOf(make(p))])), []);
  return closed({
    [F.chat]: listOf(closed({ '情報': { enum: names(voc['チャットで渡す情報'], '情報') }, '必須': { type: 'boolean' } }, ['情報', '必須'])),
    [F.folders]: closed(Object.fromEntries(voc['資料の種類'].map((k) => [k, TEXT])), []),
    // 値は、パスに書く {名前} とそのまま照らし合わせるので、波かっこの囲みが 1 つだけの形に限る
    [F.values]: listOf(closed({ '値': { type: 'string', pattern: '^\\{[^{}]+\\}$' }, '決まり方': { enum: HOW } }, ['値', '決まり方'])),
    [F.mapping]: byPhase((p) => closed({
      '情報': { enum: names(voc['求める情報'][p], '名前') },
      '資料': listOf(closed({ '種類': { enum: voc['資料の種類'] }, 'パス': TEXT, '見出し': TEXT }, ['種類', 'パス'])),
      '備考': TEXT,
    }, ['情報', '資料'])),
    // 決めごとごとの選べる値の組は、validate が見る。ここでは、工程の選べる値の全件を持つ
    [F.rules]: byPhase((p) => closed({
      '決めごと': voc['決めごと'][p].length ? { enum: names(voc['決めごと'][p], '名前') } : TEXT,
      '値': voc['決めごと'][p].length ? { enum: [...new Set(voc['決めごと'][p].flatMap((r) => r['選べる値']))] } : TEXT,
      '根拠': TEXT,
    }, ['決めごと', '値'])),
  }, Object.values(F));
}

// 直しの形。任意の欄の空の文字列は、「備考を書く」では備考を消すこと、「決めを替える」では既定に戻すことを表す
export function fixesSchema(voc) {
  const rules = Object.values(voc['決めごと']).flat();
  const oneOfNames = (list) => (list.length ? { enum: [...new Set(list)] } : TEXT);
  const choices = { '工程': { enum: voc['工程'] }, '情報': { enum: names(Object.values(voc['求める情報']).flat(), '名前') }, '種類': { enum: voc['資料の種類'] }, '決まり方': { enum: HOW }, '決めごと': oneOfNames(rules.map((r) => r['名前'])), '決め': oneOfNames(rules.flatMap((r) => r['選べる値'])) };
  return {
    type: 'array',
    minItems: 1,
    items: {
      oneOf: Object.entries(KEYS).map(([kind, [required, extra]]) => closed({
        '直し': { const: kind },
        // 種類を消す直しは、受け付けない種類の名前も消せるように、名前を限らない
        ...Object.fromEntries(required.map((k) => [k, kind === '種類を消す' ? TEXT : choices[k] ?? TEXT])),
        ...Object.fromEntries(extra.map((k) => [k, { anyOf: [{ const: '' }, choices[k] ?? TEXT] }])),
      }, ['直し', ...required])),
    },
  };
}

function main(args) {
  let scenario = DEFAULT_SCENARIO;
  let check = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') check = true;
    else if (args[i] === '--scenario-skill' && args[i + 1]) scenario = args[++i];
    else { console.error(`引数の誤り: ${args[i]}。[--scenario-skill <フォルダ>] [--check] の形で実行する`); return 2; }
  }
  const labels = JSON.parse(fs.readFileSync(path.join(SKILL, 'assets', '表示の名前.json'), 'utf8'));
  const badLabels = shapeErrors(labels, '表示の名前');
  if (badLabels.length) {
    console.error(['assets/表示の名前.json が形に合わないので、一覧を作らない。次の外れのとおりに直す', ...badLabels.map((e) => e.text)].join('\n'));
    return 1;
  }
  const { vocabulary, missing } = build(scenario, labels);
  if (missing.length) {
    console.error(`表示の名前が無い項目があるので、一覧を作らない。assets/表示の名前.json に次の名前を足す: ${missing.join('、')}`);
    return 1;
  }
  const badVoc = shapeErrors(vocabulary, '言葉の一覧');
  if (badVoc.length) {
    console.error(['作った言葉の一覧が形に合わないので、書かない。シナリオのスキルの、情報の項目と決めごとの JSON を確かめる', ...badVoc.map((e) => e.text)].join('\n'));
    return 1;
  }
  const files = [
    [path.join(SKILL, 'assets', '言葉の一覧.json'), vocabulary],
    [path.join(SKILL, 'references', '入力の定義.schema.json'), definitionSchema(vocabulary)],
    [path.join(SKILL, 'references', '直し.schema.json'), fixesSchema(vocabulary)],
  ].map(([file, data]) => [file, JSON.stringify(data, null, 2) + '\n']);
  if (check) {
    const differ = files.filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text).map(([file]) => path.basename(file));
    if (!differ.length) console.log('言葉の一覧と形のファイルは、シナリオのスキルと同じ');
    else console.error(`${differ.join('、')} が、シナリオのスキルと食い違う。--check を付けずに実行して作り直す`);
    return differ.length ? 1 : 0;
  }
  // つながりの一覧が壊れているときに、3 ファイルを書いてから止まらないように、書く前に読む
  const links = readLinkList();
  for (const [file, text] of files) fs.writeFileSync(file, text);
  const written = JSON.parse(fs.readFileSync(files[0][0], 'utf8'));
  const badWritten = [...shapeErrors(written, '言葉の一覧').map((e) => e.text), ...linkErrors(written, scenario, links)];
  if (badWritten.length) {
    console.error(['書いた言葉の一覧が、形か元のファイルに合わない。もう一度実行して作り直す', ...badWritten].join('\n'));
    return 1;
  }
  console.log(`書いた: ${files.map(([file]) => file).join('、')}(決めごとの取得元: ${vocabulary['決めごとの取得元']})`);
  return 0;
}

// リンクを通ったパスで実行しても直接の実行と分かるように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error(reasonLines(e, e.next ?? 'シナリオのスキルのフォルダと、assets/表示の名前.json と、references/言葉の一覧.つながり.json を確かめて、もう一度実行する')); process.exit(2); }
}
