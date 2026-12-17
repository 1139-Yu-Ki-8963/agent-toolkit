#!/usr/bin/env node
// 目的: step 8-3 で write-list-md.mjs が雛形を埋めて作った一覧の Markdown が、雛形(references/指摘の一覧の形.md の「指摘の一覧.md の雛形」か「調べ直しの結果.md の雛形」)の題と章をその順に持つか、章「照合の入力」の DESIGN.md の行と版の行、指摘の塊の数と番号、決めてもらうことの番号と勧める案、直し方の案を出せなかった箇所の数が一覧の JSON と勧める案.json と外した指摘.json に合うか、山かっこの空欄が残っていないかを確かめる
// 引数: "<一時フォルダのパス>"(write-list-md.mjs が check を読み込んで使う。単独でも実行できる)
// 読むもの: <一時フォルダのパス>/一覧の中身.md、<一時フォルダのパス>/確定した入力.json、一覧の JSON(最初の照合は <結果のフォルダ>/指摘の一覧.json、調べ直しは <書く先のフォルダ>/調べ直しの結果.json)、<一時フォルダのパス>/勧める案.json、<一時フォルダのパス>/外した指摘.json
// 書くもの: なし(合格のときは、標準出力の最後の行に {"指摘の数", "決めてもらうことの数"} の JSON。外れたときと読めないときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は合格。1 は一覧の中身.md に直す箇所がある。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// 雛形の章の見出しを、雛形の順に並べる。references/指摘の一覧の形.md の雛形と同じかは、テストが確かめる。
export const FIRST_TITLE = '# 指摘の一覧';
export const FIRST_CHAPTERS = ['照合の入力', '件数のまとめ', '指摘', '合格', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点'];
export const RECHECK_CHAPTERS = ['照合の入力', '件数のまとめ', '直った', '範囲の外', '直さないと決めた', '直さないと決めた箇所への、別の決まりの指摘', '規則が消えた', '新しく出た(直しで書き換えた行)', '新しく出た(書き換えていない行)', '残っている', '決めてもらうこと', '画面で確かめていない規則', '直し方の案を出せなかった箇所', 'DESIGN.md の形に合わない点'];
// 一覧の JSON で、直さないと決めた箇所への、別の決まりの指摘を表す status の値(章の名前と同じ)。
export const OTHER_RULE_STATUS = '直さないと決めた箇所への、別の決まりの指摘';
// 雛形でバッククォートの中に置かれた山かっこの空欄の名前。コードの引用の中では、この名前だけを空欄の残りとみなす。
export const CODE_PLACEHOLDERS = ['<ファイル>', '<行>', '<セレクタ>', '<insert_after>', '<file>', '<quote>', '<fix_before>', '<fix_after>'];

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
// 理由の行を 1 行に保つため、引用した値の改行を空白に置き換える。
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');

// フェンス(``` か ~~~ が 3 つ以上並ぶ行)の中の行を見分ける。複数行の fix_after をフェンスに入れたとき、その中の「## 」や「**1. 」を章や塊に数えないため。
// 開きの行と同じ字で、開きの数以上の並びの行で閉じる(CommonMark のフェンスの決まり)。
export function markFences(lines) {
  const inFence = [];
  let open = null;
  for (const l of lines) {
    // 字下げ 3 つまでの ``` か ~~~ の並びを、フェンスの開きか閉じとする。
    const m = l.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open === null && m) { open = m[1]; inFence.push(true); continue; }
    if (open !== null) {
      if (m && m[1][0] === open[0] && m[1].length >= open.length && l.trim() === m[1]) open = null;
      inFence.push(true);
      continue;
    }
    inFence.push(false);
  }
  return inFence;
}

// 一覧の Markdown を、題(1 行目)と章(「## 」の見出しから次の「## 」の見出しの前まで)に分ける。フェンスの中の行は見出しにしない。
export function parse(md) {
  const lines = md.split(/\r?\n/);
  const inFence = markFences(lines);
  const chapters = [];
  let cur = null;
  lines.forEach((l, i) => {
    if (!inFence[i] && l.startsWith('## ')) { cur = { name: l.slice(3).trim(), lines: [] }; chapters.push(cur); return; }
    if (cur && !inFence[i]) cur.lines.push(l);
  });
  return { title: lines[0] ?? '', chapters };
}

// 本文を、コードの外の文とコードの中の文に分ける。
// コードの引用(quote、fix_before、fix_after、セレクタ)は `<div>`、`Array<string>`、`(width <= 600px) and (x > 3)` のように山かっこを正しく持つので、
// コードの中では雛形の空欄の名前だけを探し、コードの外ではすべての山かっこの組を空欄の残りとみなす。Markdown の文の中の生の `<button>` は HTML として消えるので、コードの外に山かっこを置く書き方は誤りでもある。
// 行の中のコードは、CommonMark の決まりで、n 個のバッククォートの並びから、次のちょうど n 個の並びまでとする(JS のテンプレート文字列を引く `` `a` `` のような 2 個の並びも 1 つのコードにするため)。行をまたぐコードもあるので、全文で探す。
export function splitCode(md) {
  const lines = md.split(/\r?\n/);
  const inFence = markFences(lines);
  const code = lines.filter((_, i) => inFence[i]);
  const text = lines.filter((_, i) => !inFence[i]).join('\n');
  let prose = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '`') { prose += text[i]; i++; continue; }
    let n = 0;
    while (text[i + n] === '`') n++;
    // 閉じの並びは、前後にバッククォートのない、ちょうど n 個の並びとする。
    let j = i + n;
    let close = -1;
    while (j < text.length) {
      const k = text.indexOf('`', j);
      if (k < 0) break;
      let m = 0;
      while (text[k + m] === '`') m++;
      if (m === n) { close = k; break; }
      j = k + m;
    }
    if (close < 0) { prose += text.slice(i, i + n); i += n; continue; }
    code.push(text.slice(i + n, close));
    prose += ' ';
    i = close + n;
  }
  return { prose, code: code.join('\n') };
}

// 章の空でない行が「なし」だけかを見る。
const onlyNone = (ch) => ch.lines.filter((l) => l.trim() !== '').map((l) => l.trim()).join('\n') === 'なし';
// 指摘の塊の見出し「**<通し番号>. <重さ>**」から、番号と重さを読む。show-result.mjs と同じく、行の頭の「**<数字>. 」で塊とみなす。
const blocks = (ch) => ch.lines.map((l) => l.match(/^\*\*(\d+)\. (.*?)(\*\*)?\s*$/)).filter(Boolean).map((m) => ({ number: Number(m[1]), title: m[2] }));
const listText = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');

const relatedIds = (f) => (f.related_rules ?? []).map((r) => r.rule_id);
// Colors-1 が Colors-10 の行に当たらないように、番号の後ろに数字がないことを見る。
const hasId = (line, id) => new RegExp(`${id}(?!\\d)`).test(line ?? '');

export function check(md, input, list, ranks, dropped) {
  const errors = [];
  const re = input.調べ直しか === '調べ直し';
  const { title, chapters } = parse(md);
  const want = re ? RECHECK_CHAPTERS : FIRST_CHAPTERS;

  // 調べ直しの題の括弧は、雛形の半角に加えて全角も受ける(resolve-inputs.mjs が前の回の版の括弧を両方受けるのにそろえる)。
  const titleOk = re ? new RegExp(`^# 調べ直しの結果[((]${input.調べ直しの回} 回目[))]$`).test(title.trim()) : title.trim() === FIRST_TITLE;
  if (!titleOk) errors.push(`1 行目の題「${oneLine(title)}」を「${re ? `# 調べ直しの結果(${input.調べ直しの回} 回目)` : FIRST_TITLE}」にする`);
  const got = chapters.map((c) => c.name);
  if (got.length !== want.length || got.some((n, k) => n !== want[k])) errors.push(`章の見出しの並び(${listText(got)})を、雛形の並び(${want.join('、')})と同じにする`);
  const chapter = (name) => chapters.find((c) => c.name === name);

  const head = chapter('照合の入力');
  if (head) {
    const design = head.lines.find((l) => l.startsWith('- DESIGN.md: '));
    if (!design || design.slice('- DESIGN.md: '.length).trim() === '') errors.push('章「照合の入力」に、DESIGN.md のパスを持つ行「- DESIGN.md: 」を書く');
    const ver = head.lines.find((l) => l.startsWith('- DESIGN.md の版: '));
    // 調べ直しの版の行は、後ろに「(前の回の版: 〜)」を持つことがあるので、最初の括弧から後ろを除いて比べる。
    const v = ver ? ver.slice('- DESIGN.md の版: '.length).replace(/[((].*$/, '').trim() : null;
    if (v !== input['DESIGN.md の版']) errors.push(`章「照合の入力」の行「- DESIGN.md の版: 」の値(${v ?? '行がない'})を、確定した入力の DESIGN.md の版「${input['DESIGN.md の版']}」にする`);
  }

  // 一覧の JSON の番号を、雛形の決まり(通し番号の順)にそろえて比べるため、小さい順に並べる。
  const sorted = (xs) => xs.map((f) => f.number).sort((a, b) => a - b);
  const countBlocks = (name, findings) => {
    const ch = chapter(name);
    if (!ch) return;
    if (findings.length === 0) {
      if (!onlyNone(ch)) errors.push(`章「${name}」は、一覧の JSON に当たる指摘が 0 件なので、「なし」の 1 行だけにする`);
      return;
    }
    const b = blocks(ch);
    const w = sorted(findings);
    if (b.length !== w.length || b.some((x, k) => x.number !== w[k])) errors.push(`章「${name}」の「**<通し番号>. <重さ>**」の塊の番号(${listText(b.map((x) => x.number))})を、一覧の JSON の番号(${w.join('、')})と同じ数と順にする`);
    const byNum = new Map(findings.map((f) => [f.number, f]));
    for (const x of b) if (byNum.has(x.number) && x.title !== byNum.get(x.number).weight) errors.push(`章「${name}」の塊 ${x.number} の重さ「${oneLine(x.title)}」を、一覧の JSON の weight「${byNum.get(x.number).weight}」にする`);
    // まとめた規則の番号が一覧から抜けると、その違反がユーザーに見えなくなるので、塊の行「- 同じ直しで合う規則: 」がすべての番号を持つかを見る。
    let cur = null;
    const lineOf = new Map();
    for (const l of ch.lines) {
      const h = l.match(/^\*\*(\d+)\. /);
      if (h) cur = Number(h[1]);
      else if (cur !== null && l.startsWith('- 同じ直しで合う規則: ')) lineOf.set(cur, `${lineOf.get(cur) ?? ''}${l}`);
    }
    for (const f of findings) {
      const lack = relatedIds(f).filter((id) => !hasId(lineOf.get(f.number), id));
      if (lack.length > 0) errors.push(`章「${name}」の塊 ${f.number} に、行「- 同じ直しで合う規則: 」で ${lack.join('、')} を書く`);
    }
  };
  if (re) {
    const added = list.filter((f) => f.status === '新しく出た');
    const addedFixed = added.filter((f) => f.fixed_line === true);
    const addedOther = added.filter((f) => f.fixed_line !== true);
    countBlocks('新しく出た(直しで書き換えた行)', addedFixed);
    countBlocks('新しく出た(書き換えていない行)', addedOther);
    // 件数のまとめの 2 行は、章の塊の数と同じにする。
    const summary = chapter('件数のまとめ');
    for (const [label, n] of [['新しく出た(直しで書き換えた行)', addedFixed.length], ['新しく出た(書き換えていない行)', addedOther.length]]) {
      const line = summary?.lines.find((l) => l.startsWith(`- ${label}: `));
      if (summary && !(line && line.trim() === `- ${label}: ${n} 件`)) errors.push(`章「件数のまとめ」に、行「- ${label}: ${n} 件」を書く`);
    }
    // 章「直さないと決めた箇所への、別の決まりの指摘」は「- <番号>. 」の行で並び、前に直さないと決めた規則と理由を持つ。
    const other = list.filter((f) => f.status === OTHER_RULE_STATUS);
    const otherCh = chapter(OTHER_RULE_STATUS);
    if (otherCh) {
      if (other.length === 0) {
        if (!onlyNone(otherCh)) errors.push(`章「${OTHER_RULE_STATUS}」は、一覧の JSON に status が「${OTHER_RULE_STATUS}」の指摘がないので、「なし」の 1 行だけにする`);
      } else {
        const got4 = otherCh.lines.map((l) => l.match(/^- (\d+)\. /)).filter(Boolean).map((m) => Number(m[1]));
        const w = sorted(other);
        if (got4.length !== w.length || got4.some((x, k) => x !== w[k])) errors.push(`章「${OTHER_RULE_STATUS}」の「- <番号>. 」の行の番号(${listText(got4)})を、一覧の JSON の status が「${OTHER_RULE_STATUS}」の番号(${w.join('、')})と同じ数と順にする`);
        for (const f of other) {
          const line = otherCh.lines.find((l) => l.startsWith(`- ${f.number}. `));
          if (line && !(line.includes(`今回: ${f.rule_id}`) && line.includes(`前に直さないと決めた規則: ${f.not_fix_rule}`))) errors.push(`章「${OTHER_RULE_STATUS}」の番号 ${f.number} の行に、「今回: ${f.rule_id}」と「前に直さないと決めた規則: ${f.not_fix_rule}」を書く`);
        }
      }
      const sline = summary?.lines.find((l) => l.startsWith(`- ${OTHER_RULE_STATUS}: `));
      if (summary && !(sline && sline.trim() === `- ${OTHER_RULE_STATUS}: ${other.length} 件`)) errors.push(`章「件数のまとめ」に、行「- ${OTHER_RULE_STATUS}: ${other.length} 件」を書く`);
    }
    const ch = chapter('残っている');
    const rest = list.filter((f) => f.status === '残っている');
    if (ch) {
      if (rest.length === 0) {
        if (!onlyNone(ch)) errors.push('章「残っている」は、一覧の JSON に status が「残っている」の指摘がないので、「なし」の 1 行だけにする');
      } else {
        // 章「残っている」は「- <番号>. `<ファイル>:<行>` <rule_viewpoint>」の行で並ぶので、行の頭の「- <数字>. 」を数える。
        const got2 = ch.lines.map((l) => l.match(/^- (\d+)\. /)).filter(Boolean).map((m) => Number(m[1]));
        const w = sorted(rest);
        if (got2.length !== w.length || got2.some((x, k) => x !== w[k])) errors.push(`章「残っている」の「- <番号>. 」の行の番号(${listText(got2)})を、一覧の JSON の status が「残っている」の番号(${w.join('、')})と同じ数と順にする`);
        for (const f of rest) {
          const line = ch.lines.find((l) => l.startsWith(`- ${f.number}. `));
          const lack = relatedIds(f).filter((id) => !hasId(line, id));
          if (line && lack.length > 0) errors.push(`章「残っている」の番号 ${f.number} の行に、まとめた規則の番号 ${lack.join('、')} を書く`);
          // まとめた前の回の番号が抜けると、その番号がどの章にも出なくなる。
          const nums = f.previous_numbers ?? [];
          if (line && nums.length > 0 && !line.includes(`前の回の番号 ${nums.join('、')} をまとめた`)) errors.push(`章「残っている」の番号 ${f.number} の行に、「前の回の番号 ${nums.join('、')} をまとめた」を書く`);
          if (line && f.not_found_again === true && !line.includes('、直していないが、今回の照合では見つからなかった')) errors.push(`章「残っている」の番号 ${f.number} の行に、「、直していないが、今回の照合では見つからなかった」を書く`);
          if (line && f.split_from !== undefined && !line.includes(`前の回の番号 ${f.split_from} から分かれた`)) errors.push(`章「残っている」の番号 ${f.number} の行に、「前の回の番号 ${f.split_from} から分かれた」を書く`);
        }
      }
    }
  } else {
    countBlocks('指摘', list);
  }

  const dec = chapter('決めてもらうこと');
  const need = sorted(list.filter((f) => f.decision_needed === true && f.status !== OTHER_RULE_STATUS));
  if (dec) {
    if (need.length === 0) {
      if (!onlyNone(dec)) errors.push('章「決めてもらうこと」は、一覧の JSON に decision_needed が true の指摘がないので、「なし」の 1 行だけにする');
    } else {
      const rank = new Map(ranks.map((r) => [r.number, r.recommended]));
      // 塊ごとに、見出しの番号と、その塊の中の行「- 勧める案と理由: 案 <番号>。」の番号を読む。show-result.mjs の読み方と同じ形の行を見る。
      const got3 = [];
      let cur = null;
      for (const l of dec.lines) {
        const h = l.match(/^\*\*(\d+)\. /);
        if (h) { cur = { number: Number(h[1]), recommended: null }; got3.push(cur); continue; }
        const r = l.match(/^- 勧める案と理由: 案 (\d+)。/);
        if (cur && r) cur.recommended = Number(r[1]);
      }
      const nums = got3.map((x) => x.number).sort((a, b) => a - b);
      if (nums.length !== need.length || nums.some((x, k) => x !== need[k])) errors.push(`章「決めてもらうこと」の塊の番号(${listText(nums)})を、一覧の JSON の decision_needed が true の指摘の番号(${need.join('、')})とちょうど同じにする`);
      for (const x of got3) {
        if (!need.includes(x.number)) continue;
        if (!rank.has(x.number)) { errors.push(`勧める案.json に指摘 ${x.number} の recommended がない。step 8-2 の勧める案.json を書き直してから、章「決めてもらうこと」の塊 ${x.number} を書く`); continue; }
        if (x.recommended !== rank.get(x.number)) errors.push(`章「決めてもらうこと」の塊 ${x.number} の行「- 勧める案と理由: 案 <番号>。」の番号(${x.recommended ?? '行がない'})を、勧める案.json の recommended「${rank.get(x.number)}」にする`);
      }
    }
  }

  const drop = chapter('直し方の案を出せなかった箇所');
  if (drop) {
    if (dropped.length === 0) {
      if (!onlyNone(drop)) errors.push('章「直し方の案を出せなかった箇所」は、外した指摘.json が 0 件なので、「なし」の 1 行だけにする');
    } else {
      const n = drop.lines.filter((l) => l.startsWith('- ')).length;
      if (n !== dropped.length) errors.push(`章「直し方の案を出せなかった箇所」の「- 」の行の数(${n})を、外した指摘.json の件数(${dropped.length})にする`);
    }
  }

  const { prose, code } = splitCode(md);
  // コードの外では、改行を含まない山かっこの組をすべて空欄の残りとする。入れ子の空欄「<fix_after の <案の番号> つ目の案>」の内側も、この形で見つかる。
  const left = [...new Set(prose.match(/<[^<>\n]+>/g) ?? [])];
  const leftInCode = CODE_PLACEHOLDERS.filter((p) => code.includes(p));
  if (left.length > 0) errors.push(`コードの外に、山かっこの空欄 ${left.map(oneLine).join('、')} が残っている。雛形の値で埋めるか、コードを引くときはバッククォートで囲む`);
  if (leftInCode.length > 0) errors.push(`バッククォートの中に、雛形の空欄 ${leftInCode.join('、')} が残っている。指摘の値で埋める`);

  return { errors, counts: { 指摘の数: list.filter((f) => f.status !== OTHER_RULE_STATUS).length,決めてもらうことの数: need.length } };
}

function main(argv) {
  try {
    const [tmp, ...rest] = argv;
    if (!tmp || rest.length > 0) throw new Stop(2, '一時フォルダのパスを 1 つだけ渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/check-list-md.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
    const read = (file, step, json = true) => {
      let s;
      try {
        s = fs.readFileSync(file, 'utf8');
        return json ? JSON.parse(s) : s;
      } catch {
        throw new Stop(2, `${file} を読めない${s === undefined ? '' : '(JSON の形でない)'}。`, `${step} で ${path.basename(file)} を書いたかを確かめてから、もう一度実行する。`);
      }
    };
    const input = read(path.join(tmp, '確定した入力.json'), 'step 2-3');
    const re = input.調べ直しか === '調べ直し';
    const listFile = re ? path.join(input.書く先のフォルダ, '調べ直しの結果.json') : path.join(input.結果のフォルダ, '指摘の一覧.json');
    const list = read(listFile, 'step 8-1');
    const ranks = read(path.join(tmp, '勧める案.json'), 'step 8-2');
    const dropped = read(path.join(tmp, '外した指摘.json'), 'step 6-7');
    for (const [name, v] of [[listFile, list], ['勧める案.json', ranks], ['外した指摘.json', dropped]]) {
      if (!Array.isArray(v)) throw new Stop(2, `${name} が配列でない。`, `${name} を書いた step のスクリプトを、もう一度実行してから、もう一度実行する。`);
    }
    const md = read(path.join(tmp, '一覧の中身.md'), 'step 8-3', false);
    const { errors, counts } = check(md, input, list, ranks, dropped);
    if (errors.length > 0) throw new Stop(1, `${path.join(tmp, '一覧の中身.md')} が雛形と一覧の JSON に合わない。${errors.map(oneLine).join('。')}。`, '一覧の中身.md の、理由の行が挙げた箇所を直してから、check-list-md.mjs をもう一度実行する。');
    process.stdout.write(`${JSON.stringify(counts)}\n`);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    process.stderr.write(`理由: ${oneLine(e.reason)}\nユーザーが次にすること: ${oneLine(e.next)}\n`);
    return e.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
