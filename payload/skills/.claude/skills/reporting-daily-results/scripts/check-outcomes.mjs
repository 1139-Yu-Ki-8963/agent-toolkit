#!/usr/bin/env node
// 目的: 当日の成果の JSON の、成果ごとの根拠の有無、根拠と写した文の出どころと当日の材料の一致、作業した人、報告の文に書かない語、成果が 0 件か、決まらない候補の有無を確かめる
// 引数: "<当日の成果の JSON のパス>" "<当日の材料の JSON のパス>"
// 読むもの: 引数の 2 ファイル、当日の材料と同じフォルダの「実行中の会話と読めないファイルの文.json」(ないときは 0 件とする)、references/実行中の会話と読めないファイルの文.schema.json、references/当日の成果.schema.json、references/当日の材料.schema.json、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし(外れを 1 件 1 行で標準エラーに出す)
// 終了コード: 0 は合う。1 は外れ。2 は引数の誤りか、読めない。5 は成果が 0 件。6 は決まらない候補がある
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';

const REFERENCES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
// 当日の材料の JSON と同じ一時フォルダにある、根拠にできる文の JSON
const COPIED = '実行中の会話と読めないファイルの文.json';
const TEXT_FILES = ['ほかのセッションの発言.json', COPIED];
// 改行と空白の数の違いだけで、引用が外れにならないようにそろえる
const normSpace = (s) => s.replace(/\s+/g, ' ').trim();
// 文の終わりが、置いた、更新したのような作業の動作なら、分かったことも決まったことも言っていない
const WORK_LOG_END = /(置いた|置きました|(移|登録|更新|作成|追加|コミット|公開)し(た|ました))(\(.*\))?$/;

// 外れの一覧を返す。空のとき合格。texts は、一時フォルダの、根拠にできる文の JSON のパス。copied は、写した文の一覧
export function problems(outcome, materials, texts, copied) {
  const out = [];
  const files = new Set([...materials.更新されたファイル, ...texts]);
  const others = new Set(materials.ほかの人だけがコミットしたファイル);
  const numbers = outcome.成果.map((o) => o.番号);
  // 拡張子のない名前は、普通の語と同じことがあり、正しい文を外れにするので見ない
  const names = materials.更新されたファイル.map((f) => f.split('/').pop()).filter((n) => n.includes('.'));

  // 根拠が、ほかの人だけがコミットしたファイルから来たか。写した文は、引用を持つ件の元のファイルで決める
  const byOthers = (e) => {
    if (!e.ファイル.endsWith(`/${COPIED}`)) return others.has(e.ファイル);
    const from = copied.filter((c) => normSpace(c.文).includes(normSpace(e.引用)));
    return from.length > 0 && from.every((c) => others.has(c.ファイル));
  };
  copied.forEach((c, i) => {
    const at = `${COPIED} の /文の一覧/${i}/ファイル`;
    if (c.出どころ === '実行中の会話' && c.ファイル !== 'なし') out.push(`${at}: 出どころが「実行中の会話」なのに、「なし」でない。直し方: 「なし」にする`);
    if (c.出どころ === '文字で読めないファイル' && !materials.更新されたファイル.includes(c.ファイル)) out.push(`${at}: ${c.ファイル} が、当日の材料の「更新されたファイル」にない。直し方: 「更新されたファイル」のパスを、1 字も変えずに写す`);
  });
  const known = (at, e) => {
    if (!files.has(e.ファイル)) out.push(`${at}/ファイル: ${e.ファイル} が、当日の材料にない。直し方: 「更新されたファイル」のパスか、${texts.join('か、')} を、1 字も変えずに写す`);
  };
  outcome.決まらない.forEach((e, i) => known(`/決まらない/${i}`, e));
  outcome.根拠.forEach((e, i) => {
    if (!numbers.includes(e.成果の番号)) out.push(`/根拠/${i}/成果の番号: ${e.成果の番号} が、成果の番号にない。直し方: 成果の番号のどれかにする`);
    known(`/根拠/${i}`, e);
  });
  outcome.成果.forEach((o, i) => {
    const at = `/成果/${i}`;
    const from = outcome.根拠.filter((e) => e.成果の番号 === o.番号);
    if (numbers.indexOf(o.番号) !== i) out.push(`${at}/番号: ${o.番号} が 2 回ある。直し方: 成果ごとに違う番号にする`);
    if (from.length === 0) out.push(`${at}: 根拠が 1 件もない。直し方: 「根拠」に、この成果の根拠を書く。根拠がなければ、この成果を消す`);
    else if (o.作業した人 === 'ユーザー' && from.every(byOthers)) out.push(`${at}/作業した人: 根拠が、ほかの人だけがコミットしたファイルだけなのに、「ユーザー」になっている。直し方: 「判別できない」にする`);
    if (WORK_LOG_END.test(o.文)) out.push(`${at}/文: 作業の動作で終わっている。直し方: 分かったことか決まったことを言う文にする。どちらもなければ、この成果を消す`);
    if (o.文.endsWith('。')) out.push(`${at}/文: 「。」で終わっている。直し方: 末尾の「。」を消す`);
    for (const n of names) if (o.文.includes(n)) out.push(`${at}/文: ファイル名 ${n} を持つ。直し方: ファイル名を、そのファイルが扱う対象の名前に替える`);
  });
  return out;
}

function fail(reason, next, code) {
  console.error(`理由: ${reason}\nユーザーが次にすること: ${next}`);
  return code;
}

function main(args) {
  if (args.length !== 2 || args.some((a) => !a)) return fail('引数が 2 つでない。', 'node check-outcomes.mjs "<当日の成果の JSON のパス>" "<当日の材料の JSON のパス>" の形で実行する。', 2);
  const copiedFile = path.join(path.dirname(args[1]), COPIED);
  const hasCopied = fs.existsSync(copiedFile);
  for (const [name, file] of [['当日の成果', args[0]], ['当日の材料', args[1]], ...(hasCopied ? [[path.basename(COPIED, '.json'), copiedFile]] : [])]) {
    const r = checkShape(path.join(REFERENCES, `${name}.schema.json`), file);
    if (r.code !== 0) return fail(`${name}の JSON を読めないか、形に合わない(${r.lines.join('、')})。`, '一時フォルダのファイルと、前提ツールの ajv、ajv-formats、ajv-keywords があるかを確かめてから、もう一度実行する。', r.code);
  }
  const [outcome, materials] = args.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const folder = path.dirname(path.resolve(args[1]));
  // 結果の JSON のパスは、どの OS でも「/」で書くので、区切りをそろえて比べる
  const list = problems(outcome, materials, TEXT_FILES.map((n) => path.join(folder, n).split(path.sep).join('/')), hasCopied ? JSON.parse(fs.readFileSync(copiedFile, 'utf8')).文の一覧 : []);
  if (list.length) {
    console.error(list.join('\n'));
    return fail(`当日の成果の JSON が確かめに外れた(${list.length} 件。上の行)。`, '上の行の直し方のとおりに直してから、もう一度実行する。', 1);
  }
  if (outcome.決まらない.length) return fail(`判断の問いに答えられない候補がある(${outcome.決まらない.map((c) => `${c.問い}: ${c.ファイル}:${c.行}: ${c.引用}`).join('、')})。`, '挙がった候補を、成果に入れるか、入れるなら何が分かったか決まったかを、依頼の文に書いてから、もう一度実行する。', 6);
  if (outcome.成果.length === 0) return fail('当日のファイルと会話に、調べて分かったことと決まったことが見つからない。', '報告したい成果か、成果のファイルがあるフォルダのパスを依頼の文に書いてから、もう一度実行する。', 5);
  return 0;
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
