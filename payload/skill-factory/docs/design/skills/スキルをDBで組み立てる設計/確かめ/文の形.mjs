// 目的: 文の形を決める所(1 文に分ける、値を外す形、定型文の形、表のトリガーが呼ぶ関数)を 1 か所に置く。ほかの部品を読み込まない部品だけを読み込む(lib.mjs が DB を開くときに使うため)。引数: なし(部品)。書くもの: なし
import { DatabaseSync } from 'node:sqlite';
import { defineFileBody } from './画面のファイル.mjs';
// 値を外す形(材料/重複/直書きを数える.mjs と同じ決まり)
export const FILE = /(?:(?<![\w\-./])(?<!まとめ)|(?<=[\uE100-\uF8FF]\/))(?:まとめ\.sql\/[\w\-]+|[\w\-.]+\/[^\s、。()()「」<>`⟦⟧\uE100-\uF8FF]*|[\w\-]+)\.(?:mjs|js|json|md|html|css|sql|tsv|yaml|yml)(?![\w])/g;
// 地の文のツールの名前(表 tool)の正規表現。DB ごとに、型.mjs の useForms が入れ替える
export let toolRe = null; export const setTools = (re) => { toolRe = re; };
export const SLOTS = [['コード内の値', /`[^`]+`/g], ['かぎ括弧の名前', /「[^」]+」/g], ['山括弧の値', /<[^>]+>/g], ['ファイルの名前', FILE], ['ツールの名前', { [Symbol.replace]: (s, f) => (toolRe ? s.replace(toolRe, f) : s) }], ['step番号', /step\s*\d+-\d+(?:(?:、|から|〜)\s*\d+-\d+)*/g], ['番号', /(?<![\d-])\d+-\d+(?![\d-])/g], ['章・番号', /\d+\s*章/g], ['数字', /\d+(?:\.\d+)*/g]];
export const HOLES = /⟦([^⟧]+)⟧/g;
// 文に分ける。「。」「｡」「？」「！」と改行を、文の終わりとする。` の中と「」の中では分けない。つなぐと元の行に戻る
export const split = (t) => { const kept = []; return t.replace(/`[^`]*`|「[^」]*」/g, (m) => `\u0001${kept.push(m) - 1}\u0001`).split(/(?<=[。｡？！?!\n])(?![」』）)])/).map((x) => x.replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i])).reduce((a, x) => { if (a.length && !/[^\s\-.]/.test(x)) a[a.length - 1] += x; else a.push(x); return a; }, []); };
export const wrap = (h, v) => (h === 'コード内の値' ? `\`${v}\`` : h === 'かぎ括弧の名前' ? `「${v}」` : h === '山括弧の値' ? `<${v}>` : h === 'step番号' ? `step ${v}` : h === '章・番号' ? `${v} 章` : v);
// 値の入る所の名前を外した形。値だけが違う定型文は、同じ形になる
export const shapeOf = (form) => form.replace(HOLES, (m, h) => wrap(h, '〔〕'));
// 表のトリガー(../型.sql)が呼ぶ関数。1 文かどうか(split)、値の入る所の名前を外した形(shapeOf)、値を直に書いていないか(SLOTS)、値の字の形(fit)は、この部品だけが決める。断るときは、投げる
// 置き場の DB を開き、DB の決まりとビューが使う関数を足す。足さずに開くと、画面のファイルを読むビュー(violation など)が「no such function: sf_file_body」で止まる
// DB だけを別のフォルダに写して開くときは、home に、画面のファイルを読む置き場(写す前の DB のフォルダ)を渡す
export const openForms = (file, opt = {}, home = null) => { const db = new DatabaseSync(file, opt); defineForms(db); if (home) defineFileBody(db, home); return db; };
export function defineForms(db) {
  defineFileBody(db); // 画面のファイルの本文を読む関数。置き場が DB のファイルの隣でないときは、呼ぶ側が、置き場を渡して登録し直す
  const deny = (m) => { throw new Error(m); };
  db.function('sentence_form_problem', (form, shape, fresh) => {
    if (split(form).length !== 1) deny(`定型文は1文: 「${form}」に、2 つ以上の文がある`);
    if (shape !== shapeOf(form)) deny(`定型文の形(shape)が、form から計算した形「${shapeOf(form)}」と違う: 「${shape}」`);
    if (fresh) { const bare = form.replace(HOLES, '\uE100'); const hit = SLOTS.map(([k, r]) => { let v = null; r[Symbol.replace](bare, (m) => { v ??= m; return m; }); return v && `${k}「${v}」`; }).find(Boolean); if (hit) deny(`新しい定型文に、値を直に書いている: ${hit}。値の入る所にする`); }
    return null;
  });
  const SAMPLE = { step: '1-1', ファイル: 'references/a.md', 章: '1-1' }; // 番号の参照記号(ref)は、読む側で字になるので、同じ形の見本で見る
  db.function('sentence_use_problem', (form, want, parts, fits) => {
    const list = JSON.parse(parts).map(([hole, kind, text]) => ({ hole, text: text ?? SAMPLE[kind] })); const lits = form.split(/⟦[^⟧]+⟧/); const last = lits.length;
    if (list.length > want) deny(`部分の数が、文の行の数 ${want} より多い: 「${form}」`);
    for (const p of list) {
      if (p.hole == null || p.hole > last) deny(`定型文にない引数の番号 ${p.hole}: 「${form}」`);
      if (p.hole === 0 ? !/^[\s\-\d.]*$/.test(p.text) : p.hole === last && p.text.trim()) deny(`引数でない所に、文の字を足している: 「${p.text}」`);
    }
    if (list.length < want) return null; // 部分を、まだ入れている途中。足りないままの文は、lineGaps が断る
    const at = (h) => list.filter((p) => p.hole === h).map((p) => p.text).join(''); const values = lits.slice(1).map((_, i) => at(i + 1));
    if (values.some((v) => !v)) deny(`引数の値が抜けている: 「${form}」`);
    for (const [pos, fit] of JSON.parse(fits)) if (!new RegExp(fit, 'u').test(values[pos - 1].trim())) deny(`引数 ${pos} の値が、決めた字の形(fit)に合わない: 「${values[pos - 1]}」`);
    const text = at(0) + lits[0] + values.map((v, i) => v + lits[i + 1]).join('') + at(last);
    if (split(text).length > 1) deny(`1 文の行に、2 つ以上の文がある: 「${text}」`);
    return null;
  });
}
