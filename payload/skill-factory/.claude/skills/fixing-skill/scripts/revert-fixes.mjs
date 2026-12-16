#!/usr/bin/env node
// 目的: 判定者 2 体の返り値で、判定する差分の 1 件ごとに、2 体とも「戻す」なら戻す直しの一覧に入れ、2 体の値が違うなら判定が割れた差分に入れ、直しの記録にない差分も戻す直しの一覧に入れて、戻す直しを当てた(後の文を前の文に置き換えた)ファイルの全文を一時フォルダの 戻す中身/ に書き、戻す中身のファイルと書く先のファイルの組の一覧を出す(対象のスキルのファイルは書かない。書くのは、step 4-12 で実行者がファイルを書くツールで行う)
// 引数: "<一時フォルダのパス>" "<対象のスキルのフォルダ>"
// 読むもの: <一時フォルダのパス>/差分の分け方.json と 承認した直しの記録.json、判定する差分が 1 件以上のときは <一時フォルダのパス>/戻す直しの判定者の返り値-1.md と戻す直しの判定者の返り値-2.md、戻すファイルの今の中身
// 書くもの: <一時フォルダのパス>/戻す中身/<対象のスキルのフォルダからの相対パス>(中身が変わるファイルだけ。前の 戻す中身/ は消してから書く)、<一時フォルダのパス>/戻した結果.json。標準出力に、書くファイルごとの「書くファイル: <戻す中身のファイルの絶対パス> → <書く先の絶対パス>」の行と、件数の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は戻す中身を作った(戻す直しが 0 件のときも 0)。1 は中止(返り値が決めた形と違う、戻すファイルを読めない、後の文が見つからない、戻す中身を一時フォルダに書けない)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stop, resolvePath, firstTable } from './read-markdown.mjs';
import { shown, writeContents, listLine } from './apply-fixes.mjs';

// 返り値の表を、差分の番号から {判定, 理由} への対応にする。形が違うときは null
export function readVerdicts(text, numbers) {
  const t = firstTable(String(text).split(/\r?\n/));
  if (!t || !['ファイルのパス', '差分の番号', '判定', '理由'].every((h) => t.head.includes(h))) return null;
  const map = new Map();
  for (const r of t.rows) {
    if (!['戻す', '残す'].includes(r['判定'])) return null;
    map.set(String(r['差分の番号']), { 判定: r['判定'], 理由: r['理由'] });
  }
  return numbers.every((n) => map.has(String(n))) ? map : null;
}

export function decideReverts(diff, v1, v2) {
  const reverts = [];
  const split = [];
  for (const d of diff.判定する差分の一覧 ?? []) {
    const a = v1.get(String(d.番号));
    const b = v2.get(String(d.番号));
    if (a.判定 === '戻す' && b.判定 === '戻す') reverts.push({ ファイル: d.ファイル, 前の文: d.消えた行.join('\n'), 後の文: d.追加した行.join('\n'), 戻す理由: a.理由, 直しの番号: d.直しの番号 });
    else if (a.判定 !== b.判定) split.push({ ファイル: d.ファイル, 追加した行: d.追加した行, 直しの番号: d.直しの番号 });
  }
  for (const r of diff.直しの記録にない差分 ?? []) reverts.push({ ファイル: r.ファイル, 前の文: r.消えた行.join('\n'), 後の文: r.追加した行.join('\n'), 戻す理由: '直しの記録にない', 直しの番号: null });
  return { reverts, split };
}

// 1 件の戻す直しを当てる。判定者が決めた直しは、その対の後の文を前の文に戻す。見つからないときと、直しの記録にない差分は、追加した行のまとまりを消えた行のまとまりに戻し、それもないときは、同じ数の行を 1 行ずつ戻す
export function revertOne(text, r, pairs) {
  const pair = r.直しの番号 === null ? null : pairs[r.直しの番号];
  if (pair && pair.後の文 !== '') {
    const at = text.indexOf(pair.後の文);
    if (at !== -1 && text.indexOf(pair.後の文, at + 1) === -1) return text.slice(0, at) + pair.前の文 + text.slice(at + pair.後の文.length);
  }
  if (r.後の文 !== '' && text.includes(r.後の文)) return text.replace(r.後の文, () => r.前の文);
  const minus = r.前の文 === '' ? [] : r.前の文.split('\n');
  const plus = r.後の文 === '' ? [] : r.後の文.split('\n');
  if (plus.length > 0 && plus.length === minus.length) {
    const ls = text.split('\n');
    for (let i = 0; i < plus.length; i++) {
      const k = ls.indexOf(plus[i]);
      if (k === -1) return null;
      ls[k] = minus[i];
    }
    return ls.join('\n');
  }
  return null;
}

function main(argv) {
  const [tmp, target] = argv;
  if (!tmp || !target) {
    process.stderr.write('呼び出しの誤り: node scripts/revert-fixes.mjs "<一時フォルダのパス>" "<対象のスキルのフォルダ>" の形で実行してください。\n');
    return 2;
  }
  const read = (name) => { const p = path.join(tmp, name); try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return stop(1, `${p} を読めない。`, '一時フォルダの中身を確かめてから、もう一度実行する。'); } };
  const diff = read('差分の分け方.json');
  const pairs = read('承認した直しの記録.json').直し ?? [];
  const all = [...new Set(pairs.map((p) => shown(target, p.ファイル)))].join('、') || 'なし';
  const numbers = (diff.判定する差分の一覧 ?? []).map((d) => d.番号);
  const verdicts = [];
  if (numbers.length > 0) {
    for (const n of [1, 2]) {
      const p = path.join(tmp, `戻す直しの判定者の返り値-${n}.md`);
      let text = '';
      try { text = fs.readFileSync(p, 'utf8'); } catch { stop(1, `戻す直しの判定者の返り値が決めた形と違う(${p} を読めない)。`, `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`); }
      const map = readVerdicts(text, numbers);
      if (!map) stop(1, `戻す直しの判定者の返り値が決めた形と違う(${text.split(/\r?\n/).find((l) => l.trim() !== '') ?? '空の返り値'})。`, `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`);
      verdicts.push(map);
    }
  }
  const { reverts, split } = numbers.length > 0 ? decideReverts(diff, verdicts[0], verdicts[1]) : decideReverts(diff, new Map(), new Map());
  const root = resolvePath(target);
  const files = [...new Set(reverts.map((r) => r.ファイル))];
  const texts = new Map();
  const unread = [];
  for (const f of files) { try { texts.set(f, fs.readFileSync(path.join(root, f), 'utf8')); } catch { unread.push(shown(target, f)); } }
  if (unread.length > 0) stop(1, `${unread.join('、')} を読めない。`, `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`);
  const before = new Map(texts);
  for (const r of reverts) {
    const next = revertOne(texts.get(r.ファイル), r, pairs);
    if (next === null) stop(1, `${shown(target, r.ファイル)} の、戻す直しの後の文が見つからず、戻せない。`, `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`);
    texts.set(r.ファイル, next);
  }
  // 今の中身と同じになったファイルは、戻す中身に入れない
  const changed = [...texts].filter(([f, t]) => t !== before.get(f));
  const res = writeContents(tmp, '戻す中身', target, changed);
  if (res.bad) stop(1, `戻す差分のファイルのパス ${res.bad} が、対象のスキルのフォルダの外を指す。`, `${all} を、版の記録(git など)で元に戻してから、もう一度実行する。`);
  if (res.failed) stop(1, `${res.failed} に書けない。`, `${all} を、版の記録(git など)で元に戻してから、一時フォルダの権限と空きを確かめて、もう一度実行する。`);
  fs.writeFileSync(path.join(tmp, '戻した結果.json'), JSON.stringify({ 戻す直しの一覧: reverts, 判定が割れた差分: split }, null, 2) + '\n');
  for (const x of res.list) process.stdout.write(listLine(x) + '\n');
  process.stdout.write(`戻す直し: ${reverts.length} 件、書く: ${res.list.length} 件、判定が割れた差分: ${split.length} 件\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
