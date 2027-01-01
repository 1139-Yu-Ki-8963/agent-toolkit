#!/usr/bin/env node
// 目的: 「図の要素」が、リファレンス 図の種類ごとの描き方.md の雛形の章の JSON の形を持ち、閉じた選択肢の欄が選択肢の値で、根拠の引用が元の成果物か添える成果物のその行と同じで、セルを写した欄が引用の中にあり、番号の参照が食い違わず、なかった章と行と「決まらない」を持たないかを確かめる(step 3-2)
// 引数: "<図の要素のファイル>"(<一時フォルダのパス>/図の要素.json。同じフォルダの 図の描き方.json も読む)
// 読むもの: <図の要素のファイル>、同じフォルダの 図の描き方.json、根拠のパスのファイル
// 書くもの: なし。外れたときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は形のとおり。1 は外れがある(なかった章か行、「決まらない」を含む)。2 は引数の誤りか、ファイルを読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length > 0) {
  stop(2, '図の要素を確かめるスクリプトの引数が、"<図の要素のファイル>" の 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-figure-elements.mjs" "<一時フォルダのパス>/図の要素.json" の形で、もう一度実行する。');
}
let el;
let how;
try {
  el = JSON.parse(fs.readFileSync(file, 'utf8'));
  how = JSON.parse(fs.readFileSync(path.join(path.dirname(file), '図の描き方.json'), 'utf8'));
} catch (e) {
  stop(2, `${file} か、同じフォルダの 図の描き方.json を JSON として読めない(${e.code ?? e.message})。`, 'step 3-1 から、もう一度実行する。');
}

const NEXT = '図の要素を、リファレンス references/図の種類ごとの描き方.md の雛形の章の形と基準で決め直し、step 3-2 から、もう一度実行する。';
// 「決まらない」は、どの欄にあっても止まる
if (JSON.stringify(el).includes('"決まらない"')) {
  stop(1, '図の要素が「決まらない」を持つ。', '元の成果物の表を確かめてから、もう一度実行する。');
}
if (!Array.isArray(el.なかった章) || !Array.isArray(el.なかった行)) {
  stop(1, '図の要素が、欄「なかった章」と欄「なかった行」の配列を持たない。', NEXT);
}
if (el.なかった章.length > 0) {
  stop(1, `元の成果物に、図の要素の章がない(${el.なかった章.join('、')})。`, '元の成果物が図の種類に合うかを確かめてから、もう一度実行する。');
}
if (el.なかった行.length > 0) {
  stop(1, `元の成果物に、図の要素の行がない(${el.なかった行.join('、')})。`, '元の成果物と添える成果物の表を確かめてから、もう一度実行する。');
}
if (el.図の種類 !== how.図の種類) {
  stop(1, `図の要素の欄「図の種類」が「${el.図の種類}」で、図の描き方の「${how.図の種類}」と違う。`, NEXT);
}

const errors = [];
const allowed = new Set([how.元の成果物のパス, ...how.添える成果物.map((c) => c.パス)]);
const cache = new Map();
const fileLines = (p) => {
  if (!cache.has(p)) cache.set(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => l.replace(/\r$/, '')));
  return cache.get(p);
};
// 根拠は、パス、行の番号、その行の文字をそのまま写した引用を持つ
const checkBasis = (b, where) => {
  if (!b || typeof b !== 'object' || typeof b.パス !== 'string' || !Number.isInteger(b.行) || typeof b.引用 !== 'string') {
    errors.push(`${where}: 根拠が {"パス", "行", "引用"} の形でない`);
    return false;
  }
  const p = path.resolve(b.パス);
  if (!allowed.has(p)) {
    errors.push(`${where}: 根拠のパス ${b.パス} が、元の成果物か添える成果物でない`);
    return false;
  }
  const line = fileLines(p)[b.行 - 1];
  if (line !== b.引用) {
    errors.push(`${where}: 根拠の引用が、${b.パス} の ${b.行} 行目と違う`);
    return false;
  }
  return true;
};
// セルを写した欄は、根拠の引用の中にある
const quoted = (obj, keys, where) => {
  for (const k of keys) {
    const v = obj[k];
    const vs = Array.isArray(v) ? v : [v];
    for (const x of vs) {
      if (typeof x !== 'string' || x === '') errors.push(`${where}: 欄「${k}」が空でない文字列でない`);
      else if (!obj.根拠.引用.includes(x)) errors.push(`${where}: 欄「${k}」の「${x}」が、根拠の引用の中にない`);
    }
  }
};
const choice = (obj, key, values, where) => {
  if (!values.includes(obj[key])) errors.push(`${where}: 欄「${key}」の値「${obj[key]}」が、${values.join('、')} のどれでもない`);
};
const list = (v, name, min = 1) => {
  if (!Array.isArray(v) || v.length < min) {
    errors.push(`欄「${name}」が、${min} 件以上の配列でない`);
    return [];
  }
  return v;
};
const rows = (v, name, min, each) => list(v, name, min).forEach((r, i) => {
  const where = `${name} の ${i + 1} 件目`;
  if (checkBasis(r?.根拠, where)) each(r, where);
});

const PATTERNS = ['直列', '分岐', '繰り返し', 'やり直し', '委任', 'ユーザー確認'];
const CHECKS = {
  'phase と step の流れ図の雛形': () => {
    rows(el.phase, 'phase', 1, (r, w) => quoted(r, ['番号', '名前'], w));
    const phases = new Set((el.phase || []).map((p) => p.番号));
    const steps = new Set((el.step || []).map((s) => s.番号));
    rows(el.step, 'step', 1, (r, w) => {
      quoted(r, ['番号', '名前', '流れのパターン'], w);
      choice(r, '流れのパターン', PATTERNS, w);
      if (r.中止の条件 !== 'なし') quoted(r, ['中止の条件'], w);
      if (!phases.has(String(r.番号).split('-')[0])) errors.push(`${w}: step ${r.番号} のハイフンの前の数の phase がない`);
      if (!Array.isArray(r.行き先)) errors.push(`${w}: 欄「行き先」が配列でない`);
      else r.行き先.forEach((d, j) => {
        if (typeof d?.選択肢 !== 'string' || (d.選択肢 !== '' && !r.根拠.引用.includes(d.選択肢))) errors.push(`${w}: 行き先の ${j + 1} 件目の選択肢が、根拠の引用の中にない`);
        const target = typeof d?.行き先 === 'string' ? d.行き先 : '';
        if (target !== '中止' && !(target.startsWith('step ') && steps.has(target.slice(5)))) errors.push(`${w}: 行き先の ${j + 1} 件目の行き先「${target}」が、「中止」か「step <step の一覧にある番号>」でない`);
      });
    });
  },
  'シナリオテストが受け持つテストケースの雛形': () => {
    rows(el.テストケース, 'テストケース', 1, (r, w) => {
      quoted(r, ['番号', '確かめ方'], w);
      choice(r, '確かめ方', ['スクリプトで確かめる', 'スキルを流して確かめる'], w);
    });
    rows(el.シナリオ, 'シナリオ', 0, (r, w) => {
      quoted(r, ['番号', '流すか', '流さない理由', '終わり方'], w);
      choice(r, '流すか', ['流す', '流さない'], w);
      if (!Array.isArray(r.含むケース)) errors.push(`${w}: 欄「含むケース」が配列でない`);
      else if (r.含むケース.length > 0) quoted(r, ['含むケース'], w);
    });
  },
  'シナリオの経路の図の雛形': () => {
    choice(el, '作業の番号の読み方', ['列', '値の出どころ', '読めない'], '図の要素');
    const reading = el.作業の番号の読み方;
    if (reading === '値の出どころ') checkBasis(el.作業の番号の根拠, '作業の番号の根拠');
    else if (el.作業の番号の根拠 !== null) errors.push('作業の番号の根拠: 作業の番号の読み方が「値の出どころ」でないのに、null でない');
    rows(el.phase, 'phase', 1, (r, w) => {
      quoted(r, ['番号', '名前'], w);
      if (!Array.isArray(r.作業の番号)) errors.push(`${w}: 欄「作業の番号」が配列でない`);
      else if (reading === '列' && r.作業の番号.length > 0) quoted(r, ['作業の番号'], w);
      else if (reading === '読めない' && r.作業の番号.length > 0) errors.push(`${w}: 作業の番号の読み方が「読めない」なのに、作業の番号を持つ`);
    });
    rows(el.作業, '作業', 0, (r, w) => quoted(r, ['番号', '作業'], w));
    if (reading === '読めない' && Array.isArray(el.作業) && el.作業.length > 0) errors.push('作業: 作業の番号の読み方が「読めない」なのに、作業を持つ');
    const works = new Set((el.作業 || []).map((x) => x.番号));
    const lost = (el.phase || []).flatMap((p) => (Array.isArray(p.作業の番号) ? p.作業の番号 : [])).filter((no) => !works.has(no));
    if (lost.length > 0) stop(1, `元の成果物に、図の要素の行がない(作業 ${[...new Set(lost)].join('、')})。`, '元の成果物と添える成果物の表を確かめてから、もう一度実行する。');
    const first = el.最初に流すケース;
    if (checkBasis(first?.根拠, '最初に流すケース')) quoted(first, ['値'], '最初に流すケース');
    const sc = el.正常系のシナリオ;
    if (checkBasis(sc?.根拠, '正常系のシナリオ')) {
      quoted(sc, ['番号', '流すか', '通す phase'], '正常系のシナリオ');
      choice(sc, '流すか', ['流す', '流さない'], '正常系のシナリオ');
      if (first && typeof first.値 === 'string' && !sc.根拠.引用.includes(first.値)) errors.push('正常系のシナリオ: 根拠の引用が、最初に流すケースの値を含まない');
    }
    const ex = el['正常系で除いた phase'];
    if (!ex || !Array.isArray(ex.値)) errors.push('正常系で除いた phase: 欄「値」が配列でない');
    else if (ex.根拠 === null) {
      if (ex.値.length > 0) errors.push('正常系で除いた phase: 根拠が null なのに、値を持つ');
    } else if (checkBasis(ex.根拠, '正常系で除いた phase') && ex.値.length > 0) quoted(ex, ['値'], '正常系で除いた phase');
  },
  '判定の結果の図の雛形': () => {
    const names = ['合格', '不合格', '判定できない', '未実施'];
    const sums = list(el.合計, '合計', 4);
    if (sums.map((s) => s?.名前).join(',') !== names.join(',')) errors.push(`合計: 欄「名前」が、${names.join('、')} の順の 4 件でない`);
    sums.forEach((s, i) => {
      const w = `合計の ${i + 1} 件目`;
      if (checkBasis(s?.根拠, w)) {
        quoted(s, ['値'], w);
        if (!/^[0-9]+$/.test(String(s.値))) errors.push(`${w}: 欄「値」が数でない`);
      }
    });
    rows(el.ケース, 'ケース', 1, (r, w) => {
      quoted(r, ['番号', '実施したか'], w);
      for (const k of ['合否', '実行ごとの合否', '根拠か未実施の理由']) {
        if (typeof r[k] !== 'string') errors.push(`${w}: 欄「${k}」が文字列でない`);
        else if (r[k] !== '' && !r.根拠.引用.includes(r[k])) errors.push(`${w}: 欄「${k}」の「${r[k]}」が、根拠の引用の中にない`);
      }
    });
  },
};

const check = CHECKS[how.雛形の章];
if (!check) stop(2, `図の描き方の雛形の章「${how.雛形の章}」を確かめる形がない。`, 'step 3-1 から、もう一度実行する。');
try { check(); } catch (e) {
  stop(2, `根拠のパスのファイルを読めない(${e.code ?? e.message})。`, '元の成果物と添える成果物のパスを確かめてから、もう一度実行する。');
}
if (errors.length > 0) stop(1, `図の要素が、雛形の章の形と合わない: ${errors.join('。')}。`, NEXT);
process.exit(0);
