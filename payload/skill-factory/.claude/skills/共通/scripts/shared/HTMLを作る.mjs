#!/usr/bin/env node
// 目的: JSON から、画面の定義が指す SQL とひな形で 1 ファイルの HTML を作り、書く先に同じ中身があれば書かず、違う中身があれば --yes があるときだけ上書きする
// 引数: "<画面の定義の JSON のパス>" "<入力の JSON のパス>" "<書く HTML のパス>" [--yes]
// 読むもの: 画面の定義と、定義が指す確かめの部品、SQL、ひな形、CSS、JS。入力の JSON。書く先の HTML
// 書くもの: HTML(同じ中身があるとき、上書きの確認が要るときは書かない)。標準出力に JSON を 1 つ出す(欄 書いた と 変更なし、か 上書きするパス)
// 終了コード: 0 は書けたか、同じ中身で書かなかった。1 は入力を読めないか形が外れているか書けない。2 は引数の誤り。3 は上書きの確認が要るので書かなかった
//
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { 止まる文 } from './止まる文.mjs';
import { 直接か } from './動作を選ぶ.mjs';
import { 参照化 } from './決まった値.mjs';
// ひな形の書き方: {{名前}} は & < > " を文字参照にして入れる。{{{名前}}} はそのまま入れる。{{#名前}}…{{/名前}} は、配列なら要素ごとに、値があるときは 1 回出す。
//   {{^名前}}…{{/名前}} は値がないとき(空の配列、空の文字列、0、false、null)に出す。{{+部品}}…{{/部品}} は部品を定め、{{>部品}} はそこに出す。
//   ひな形の改行と次の行の行頭の空白は出さない。改行を出す所は {{~}} と書く。入れた値の中の {{ }} は読み直さない。定義の 改行を保つ が true のときは、改行と空白をそのまま出す
// 画面の定義の任意の欄: 部品([道]: ひな形につなぐ、部品を定めたファイル。共通の部品は ui/部品.html)。読む(SQL の表 ファイル(名, パス, 本文) に入れるファイル。パス は定義からの場所で、既定 はそのファイルがないときに読むファイル。入力の隣の欄 は、入力の欄が指す、入力と同じフォルダのファイルで、読めないときは 本文 が NULL)。
//   終了(変更なし と 上書き の終了コード)。表示(書いた、変更なし、上書き の行。{path} と、出力の値の名前を置き換える)。読めないとき(入力を読めないときの、次にすること)
//   後で呼ぶ({部品, 関数, 欄, 名}: SQL の出力の 欄 の値を引数にして部品の関数を呼び、返り値をひな形の 名 の値にする)
//   読む の {名, 入力の隣: ファイル名} は、入力と同じフォルダのファイル(なければ本文は NULL)
//   呼ぶ([{部品, 関数, 引数, あるとき}]: 部品の関数を順に呼ぶ(関数は、外れなら自分で理由を出して終わる)。引数の {隣:名} は入力と同じフォルダのパス、{入力} は入力のパス。あるとき の パスがないときは呼ばない)
//   確かめ は、{部品, 指定, 名前, 次}(部品の validateFile が外れの配列を返す)か、{決まり, 形の決まり, 形, 値, 名前, 次}(SQL の決まりで確かめる。形の決まり で入力の JSON を 形 と比べた外れを 元の外れ に入れ、決まり を 元、元の外れ、スキルのフォルダ、値 の各欄で流して、出す物の 行 を外れにする)
//   形の確かめ([{形, 道, あるとき}]: 道の JSON を形のファイル(JSON Schema)と比べ、外れか読めないときは 1 で終わる。道は {入力} と {隣:名}。あるとき の パスがないときは比べない)
// SQL の出力の欄 中止 が {理由, 次} のときは、HTML を書かずに 1 で終わる
// そのほかの任意の欄: SQL(並びにすると、順につないで流す)。終了 の 中止(1 で終わる中止の代わりの終了コード)。中止の文({理由} と {次} を置き換える。ないときは 2 行)。
//   要る([{ファイル: [道], 理由, 次}]: どれかの道がなければ中止する。理由の {0}、{1} は道)。書く名前(3 つ目の引数をフォルダとして、この名前で書く。{時刻名} は YYYYMMDD-HHMMSS。フォルダは作らない)。表示 の行が空の字なら、何も出さない
//   引数の 4 つ目からの 名=<道> は SQL の表 ファイル(名, パス, 本文) に入り(読めないときは 本文 が NULL)、名:=<値> は 本文 が値になる。表 ファイル には、名 入力の場所(入力のフォルダ)、時刻名、時刻(YYYY-MM-DD HH:MM)も入る
// 作った HTML のバイトの sha256(16 進 64 桁)は、表示の行の {sha256} で出す。定義の sha256を出す が true のときは、標準出力の JSON の欄 sha256 にも出す
// SQL から呼べる、ファイルの関数: NFC(字。NULL は NULL)、sha256(字)、ファイルのsha256(道。ファイルのバイトから。読めないときは NULL)、全文(道)、在るか(道)、実体(道)、道(フォルダ, 名前)、画像(道) は data URL。数の字は 固定(数, 小数の桁)


// ひな形の外れは、事実を 共通/scripts/shared/まとめ.sql/ひな形の確かめ.sql に渡して決める
const 確かめる部品 = () => createRequire(import.meta.url)('./確かめる.mjs');
const ひな形を確かめる = (事実) => { const { 文 } = 確かめる部品().judgeValue('まとめ.sql/ひな形の確かめ.sql', 事実); if (文 !== null) throw new Error(文); };

function 読む(ひな形, 保つ) {
  const 根 = [];
  const 部品 = new Map();
  const 積み = [{ 子: 根 }];
  const 並び = [];
  const 札 = /\{\{\{([^{}]+)\}\}\}|\{\{([#^/+>]?)([^{}]*)\}\}/g;
  const 文 = 保つ ? ひな形 : ひな形.replace(/\r?\n[ \t]*/g, '');
  let 前 = 0;
  for (let m = 札.exec(文); m; m = 札.exec(文)) {
    const 子 = 積み[積み.length - 1].子;
    if (m.index > 前) 子.push(文.slice(前, m.index));
    前 = 札.lastIndex;
    const [, 生, 印, 名] = m;
    if (生) 子.push({ 生 });
    else if (印 === '#' || 印 === '^' || 印 === '+') {
      const 節 = { 印, 名, 子: [] };
      if (印 === '+') 部品.set(名, 節.子); else 子.push(節);
      積み.push(節);
      並び.push([印, 名]);
    } else if (印 === '/') {
      if (積み.length > 1) 積み.pop();
      並び.push([印, 名]);
    } else if (印 === '>') 子.push({ 部: 名 });
    else if (名 === '~') 子.push('\n');
    else 子.push({ 値: 名 });
  }
  ひな形を確かめる({ 札: 並び });
  根.push(文.slice(前));
  return { 根, 部品 };
}

export function 入れる(ひな形, 値の木, 保つ = false) {
  const { 根, 部品 } = 読む(ひな形, 保つ);
  const 引く = (段, 名) => {
    if (名 === '.') return 段[段.length - 1];
    for (let i = 段.length - 1; i >= 0; i--) if (段[i] !== null && typeof 段[i] === 'object' && Object.hasOwn(段[i], 名)) return 段[i][名];
    ひな形を確かめる({ ない名前: String(名) });
  };
  const 出す = (節の並び, 段) => 節の並び.map((節) => {
    if (typeof 節 === 'string') return 節;
    if (節.生) return String(引く(段, 節.生) ?? '');
    if (節.値) return 参照化(引く(段, 節.値));
    if (節.部) { if (!部品.has(節.部)) ひな形を確かめる({ ない部品: 節.部 }); return 出す(部品.get(節.部), 段); }
    const v = 引く(段, 節.名);
    const ある = Array.isArray(v) ? v.length > 0 : Boolean(v);
    if (節.印 === '^') return ある ? '' : 出す(節.子, 段);
    if (!ある) return '';
    return (Array.isArray(v) ? v : [v]).map((x) => 出す(節.子, [...段, x])).join('');
  }).join('');
  return 出す(根, [値の木]);
}

// SQL は、表 入力(j) を読み、ビュー 出力(json) の 1 行を定める。関数は、SQL から呼べる JS の関数
export function 取り出す(入力, sql, 関数 = {}, ファイル = []) {
  const db = 確かめる部品().openSqlite(':memory:');
  try {
    for (const [名, f] of Object.entries(関数)) db.function(名, { varargs: true }, (...a) => f(...a));
    db.exec('CREATE TABLE 入力(j TEXT)');
    db.prepare('INSERT INTO 入力 VALUES (?)').run(JSON.stringify(入力));
    db.exec('CREATE TABLE ファイル(名 TEXT, パス TEXT, 本文 TEXT)');
    for (const x of ファイル) db.prepare('INSERT INTO ファイル VALUES (?, ?, ?)').run(x.名, x.パス, x.本文);
    db.exec(sql);
    return JSON.parse(db.prepare('SELECT json FROM 出力').get().json);
  } finally { db.close(); }
}

// SQL から呼ぶ、文字の関数。正規表現は SQL が持つ
function 文字の関数() {
  const 定めた = new Map();
  const 正規 = new Map();
  const re = (p, f) => { const k = f + '\n' + p; if (!正規.has(k)) 正規.set(k, new RegExp(p, f)); const r = 正規.get(k); r.lastIndex = 0; return r; };
  const 字 = (s) => String(s ?? '');
  const 展開 = (t, m) => t.replace(/\$(\d)/g, (_, i) => m[+i] ?? '');
  return {
    esc: 参照化,
    // 名前を付けて、置き換えの手順を定める。指定は {手順: [[正規表現, 旗, 置き換える字($0 は一致した字), 一致した字ごとの字]], 守る: {元の字: 出す字}}。守る の字は、長い順に避けてから手順を当て、出す字に戻す
    定め: (名, 指定) => { const o = JSON.parse(指定); o.守る = Object.entries(o.守る ?? {}).sort((a, b) => b[0].length - a[0].length); 定めた.set(名, o); return 1; },
    当て: (名, s) => {
      const { 手順, 守る } = 定めた.get(名);
      let t = 守る.reduce((x, [k], i) => x.split(k).join('\u0001' + i + '\u0001'), 字(s));
      for (const [p, f, to, 表] of 手順) t = t.replace(re(p, f), (...a) => (表 && Object.hasOwn(表, a[0]) ? 表[a[0]] : 展開(to, a)));
      return 守る.length ? t.replace(/\u0001(\d+)\u0001/g, (_, i) => 守る[+i][1]) : t;
    },
    置換: (s, p, f, to) => 字(s).replace(re(p, f), (...a) => 展開(to, a)),
    分割: (s, p) => JSON.stringify(字(s).split(re(p, ''))),
    一致: (s, p) => { const m = 字(s).match(re(p, '')); return m ? JSON.stringify([...m].map((x) => x ?? null)) : null; },
    全一致: (s, p) => JSON.stringify(字(s).match(re(p, 'g')) ?? []),
    // 区切りの字で分ける。かっこの中の区切りでは分けない。区切りは前の側に残す
    外で分割: (s, 区切り, 開き, 閉じ) => {
      const out = []; let cur = '', depth = 0;
      for (const ch of 字(s)) { cur += ch; if (開き.includes(ch)) depth++; else if (閉じ.includes(ch)) depth = Math.max(0, depth - 1); else if (ch === 区切り && depth === 0) { out.push(cur); cur = ''; } }
      out.push(cur); return JSON.stringify(out);
    },
    trim: (s) => 字(s).trim(),
    URLの道: (s) => 字(s).split('/').map(encodeURIComponent).join('/'),
    番号を埋める: (n, w) => String(n).padStart(w, '0'),
  };
}
// 画面に出すファイルの名前。同じ名前が 2 つ以上あるときは、見分けが付くところまで上のフォルダを付ける
function displayNames(paths) {
  const all = [...new Set(paths.filter((p) => typeof p === 'string' && p !== ''))];
  const parts = (p) => p.split('/').filter(Boolean);
  const tail = (p, n) => parts(p).slice(-n).join('/');
  return new Map(all.map((p) => {
    let n = 1;
    while (n < parts(p).length && all.some((q) => q !== p && tail(q, n) === tail(p, n))) n++;
    return [p, tail(p, n)];
  }));
}
// SQL から呼ぶ関数。shown は、パスから画面に出す名前への対応
function 画面の関数(shown) {
  // 画面には、フォルダの場所でなく、ファイルの名前だけを出す
  const base = (p) => shown.get(String(p)) ?? String(p).replace(/^.*\//, '');
  // 文の中の「フォルダ/…/ファイル名.拡張子」は、表に出す名前にする。JSON にあるパスは、空白とかっこを含んでいても先に置き換える
  const strip = (s) => {
    let text = String(s == null ? '' : s);
    // 短いパスが長いパスの一部のとき、先に置き換えると長いパスが壊れるので、長い順に置き換える
    for (const [full, short] of [...shown].sort((a, b) => b[0].length - a[0].length)) if (full.includes('/')) text = text.split(full).join(short);
    // 一覧に無いパスも名前だけにする。句読点とかっこは文の側の文字なので、パスに含めない
    return text.replace(/(?:[^\s、。()()「」『』`<>|:/]+\/)+([^\s、。()()「」『』`<>|:/]+\.[A-Za-z0-9]+)(:\d+(?:-\d+)?)?/g, (all, file, line) => (shown.has(all) ? all : file + (line ?? '')));
  };
  // 文の中の「指摘-<番号>」を、指摘の行へのリンクに置き換える
  const flink = (s) => 参照化(s).replace(/指摘-\d+/g, (n) => '<a href="#' + n + '">' + n + '</a>');
  return {
    ...ファイルの関数(),
    esc: 参照化, strip, base, flink, noext: (p) => base(p).replace(/\.[^.]+$/, ''), lc: (s) => String(s).toLowerCase(),
    // 仮に決めた点を、決まった事実と見分けられるようにする
    rich: (s) => flink(strip(s)).replace(/仮-\d+/g, (t) => '<span class="tmp">' + t + '</span>'),
    // 長い名前が幅の狭いサイドバーからはみ出さないように、記号の後ろで折り返せるようにする
    wbr: (s) => 参照化(s).replace(/([_-])/g, '$1<wbr>'),
  };
}
const 版の字 = (x) => crypto.createHash('sha256').update(x).digest('hex');
function ファイルの関数() {
  const 文 = new Map();
  return {
    全文: (p) => { if (p == null) return null; if (!文.has(p)) { let t = null; try { t = スキル.read(path.resolve(p), 'utf8'); } catch { /* 読めないときは NULL */ } 文.set(p, t); } return 文.get(p); },
    在るか: (p) => (p != null && スキル.exists(p) ? 1 : 0),
    実体: (p) => { const abs = path.resolve(String(p)); try { return fs.realpathSync(abs); } catch { return abs; } },
    道: (...a) => path.join(...a.map(String)),
    絶対の道: (p) => path.resolve(String(p)),
    画像: (p) => 'data:image/png;base64,' + スキル.read(p).toString('base64'),
    固定: (n, w) => Number(n).toFixed(w),
    名前: (p) => path.basename(String(p)),
    NFC: (s) => (s === null ? null : String(s).normalize('NFC')),
    sha256: (s) => (s === null ? null : 版の字(String(s))),
    ファイルのsha256: (p) => { try { return 版の字(スキル.read(path.resolve(String(p)))); } catch { return null; } },
    読めない理由: (p) => { try { スキル.read(path.resolve(String(p)), 'utf8'); return null; } catch (e) { return e.code; } },
    // JSON の [[元の字, 出す字], …] を、並びの順に、全部の所で置き換える
    順に置換: (s, 表) => JSON.parse(表).reduce((t, [a, b]) => t.split(a).join(b), String(s ?? '')),
    字数: (s) => String(s).length,
    // 確かめる.mjs の同じ名前の関数と同じ働き(画面と確かめが、同じ SQL を使うため)
    刈る: (s) => (s === null ? null : String(s).trim()),
    分ける: (s, p) => JSON.stringify(String(s ?? '').split(new RegExp(p, 'u'))),
    全部の語: (p, s) => JSON.stringify([...String(s).matchAll(new RegExp(p, 'g'))].map((m) => m[1] ?? m[0])),
    regexp: (p, s) => (s === null ? 0 : new RegExp(p, 'u').test(String(s)) ? 1 : 0),
  };
}
// 文の中のバッククォートで囲んだ字は、バッククォートを出さずに <code> にする。タグの中と <script>、<style> の中は変えない
const codeSpans = (html) => html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>)/).map((part, i) => (i % 2 ? part : part.replace(/`([^`]+)`/g, '<code class="so-code">$1</code>').replace(/`/g, ''))).join('');
// 「a.b.c」の欄の値を、途中の配列を開きながら集める
const 欄の値 = (J, 道) => 道.split('.').reduce((v, k) => v.flatMap((x) => x?.[k] ?? []), [J]);

// base は、SQL の 写真(相対パス) が画像を読むフォルダ
export function build(定義の場所, J, { base = '.', 入力のパス = null, 出力を受ける = null, 追加 = [], 今 = new Date() } = {}) {
  const 定義 = JSON.parse(スキル.read(スキル.part(path.resolve(定義の場所)), 'utf8'));
  const read = (p) => スキル.read(スキル.part(path.resolve(path.dirname(定義の場所), p)), 'utf8');
  const shown = displayNames((定義.パスの欄 ?? []).flatMap((k) => 欄の値(J, k)));
  const 写真 = (f) => 'data:image/png;base64,' + スキル.read(path.join(base, f)).toString('base64');
  const ファイル = (定義.読む ?? []).map((x) => {
    if (x.入力の隣) { const p = path.join(path.dirname(入力のパス), x.入力の隣); return { 名: x.名, パス: null, 本文: スキル.exists(p) ? スキル.read(p, 'utf8') : null }; }
    if (x.入力の隣の欄) {
      let 本文 = null;
      const 名前 = J?.[x.入力の隣の欄];
      if (名前 && 入力のパス) try { 本文 = スキル.read(path.join(path.dirname(path.resolve(入力のパス)), 名前), 'utf8'); } catch { /* ないか読めないときは NULL */ }
      return { 名: x.名, パス: null, 本文 };
    }
    // 共通を読むスキル があるときは、そこにないスキルには 共通/ の表を当てない(自分の表がなければ 既定 を読む)
    const 自分 = path.resolve(path.dirname(定義の場所), x.パス);
    const p = x.共通を読むスキル && !x.共通を読むスキル.includes(path.basename(path.resolve(自分, '../..'))) ? 自分 : スキル.part(自分);
    if (!x.既定 && !スキル.exists(p)) 中止(1, p + ' を読めない', 'スキルのフォルダに、このファイルがあるかを確かめる');
    return { 名: x.名, パス: p, 本文: スキル.exists(p) ? スキル.read(p, 'utf8') : read(x.既定) };
  });
  if (入力のパス) ファイル.push({ 名: '入力の名前', パス: null, 本文: path.basename(入力のパス) }, { 名: '入力の道', パス: null, 本文: 入力のパス }, { 名: '入力の場所', パス: null, 本文: path.dirname(入力のパス) });
  const 時 = 時刻の字(今);
  ファイル.push({ 名: '時刻名', パス: null, 本文: 時.名 }, { 名: '時刻', パス: null, 本文: 時.文 }, ...追加);
  // 文字の関数は、画面の関数と同じ名前があれば、定義の 文字の関数 が true のときだけ使う
  const 関数 = 定義.文字の関数 ? { ...画面の関数(shown), 写真, ...文字の関数() } : { ...画面の関数(shown), 写真 };
  const data = 取り出す(J, [定義.SQL].flat().map(read).join('\n'), 関数, ファイル);
  if (data.中止) 中止(1, data.中止.理由, data.中止.次 ?? 定義.中止の次);
  if (出力を受ける) 出力を受ける(data);
  for (const x of 定義.後で呼ぶ ? [定義.後で呼ぶ] : []) data[x.名] = createRequire(import.meta.url)(スキル.part(path.resolve(path.dirname(定義の場所), x.部品)))[x.関数](data[x.欄]);
  // HTML の script の中に JSON を埋めるとき、「<」が閉じタグに読まれないように、「<」を文字の表記に置き換える
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const 材料 = Object.fromEntries(Object.entries(定義.材料).map(([k, 並び]) => [k, 並び.map(read).join('\n')]));
  // 定義の JSONの欄 に挙げた値は、<欄>Json の名前で、script の中に埋める字にする
  const 埋める = Object.fromEntries((定義.JSONの欄 ?? []).map((k) => [k + 'Json', json(data[k])]));
  // 部品のファイルは、ひな形の後ろにつなぐ(改行を保つ ひな形の先頭に、改行を出さないため)
  const html = 入れる(read(定義.ひな形) + (定義.部品 ?? []).map((p) => read(p).trimEnd()).join(''), { ...data, ...材料, ...埋める, dataJson: json(J) }, 定義.改行を保つ);
  return 定義.コード記法 ? codeSpans(html) : html;
}

const 時刻の字 = (d) => { const p = (n) => String(n).padStart(2, '0'); return { 名: d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()), 文: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) }; };

// 定義を読んだあとは、定義の 終了 と 中止の文 に合わせる
let 中止の決まり = {};
const 中止 = (code, reason, next) => {
  const 文 = 中止の決まり.中止の文 ? 中止の決まり.中止の文.replace(/\{(理由|次)\}/g, (_, k) => (k === '理由' ? reason : next)) : 止まる文(reason, next);
  process.stderr.write(文 + '\n');
  process.exit(code === 1 ? 中止の決まり.終了?.中止 ?? 1 : code);
};
function main(args) {
  const yi = args.indexOf('--yes');
  if (yi >= 0) args.splice(yi, 1);
  let [定義の場所, jsonPath, htmlPath] = args;
  const 余り = args.slice(3).map((a) => /^([^=:]+)(:?=)([\s\S]*)$/.exec(a));
  if (args.length < 3 || 余り.includes(null) || !定義の場所 || !jsonPath || !htmlPath) 中止(2, '引数が、node HTMLを作る.mjs <画面の定義のパス> <JSON のパス> <HTML のパス> [--yes] の形でない', '引数をこの形にそろえて、もう一度実行する');
  // 定義のパスは、カレントのフォルダになければ、このファイルのフォルダから探す(表の行が絶対パスを持てないため)
  if (!スキル.exists(定義の場所)) { const here = path.join(スキル.dir(), 'scripts', 'shared', 定義の場所); if (スキル.exists(スキル.part(here))) 定義の場所 = here; }
  const 定義 = JSON.parse(スキル.read(スキル.part(path.resolve(定義の場所)), 'utf8'));
  中止の決まり = 定義;
  const 道 = (a) => a.replace(/^\{隣:(.+)\}$/, (_, n) => path.join(path.dirname(jsonPath), n)).replace('{入力}', () => jsonPath);
  for (const x of 定義.要る ?? []) {
    const 並び = x.ファイル.map(道);
    if (!並び.every((p) => スキル.exists(p))) 中止(1, x.理由.replace(/\{(\d)\}/g, (_, i) => 並び[i]), x.次);
  }
  const 追加 = 余り.map(([, 名, 印, v]) => {
    if (印 === ':=') return { 名, パス: null, 本文: v };
    let 本文 = null;
    try { 本文 = スキル.read(v, 'utf8'); } catch { /* 読めないときは NULL */ }
    return { 名, パス: v, 本文 };
  });
  // 定義が指すファイルは、定義のフォルダからの道
  const 定義から = (p) => スキル.part(path.resolve(path.dirname(定義の場所), p));
  for (const x of 定義.形の確かめ ?? []) {
    if (x.あるとき && !スキル.exists(道(x.あるとき))) continue;
    const 対象 = 道(x.道);
    let 外れ = null;
    try { const r = 確かめる部品().runShape(定義から(x.形), 対象); if (r.code !== 0) 外れ = r.lines; } catch (e) { 外れ = [e.message]; }
    if (外れ) 中止(1, `${対象} が形のファイル ${path.basename(x.形)} に外れる(${外れ.join(' / ')})`, '外れた箇所のファイルを作った step を、もう一度実行する');
  }
  for (const x of 定義.呼ぶ ?? []) {
    if (x.あるとき && !スキル.exists(道(x.あるとき))) continue;
    createRequire(import.meta.url)(スキル.part(path.resolve(path.dirname(定義の場所), x.部品)))[x.関数](...x.引数.map(道));
  }
  let J;
  try { J = JSON.parse(スキル.read(jsonPath, 'utf8')); } catch (e) {
    const r = 確かめる部品().judgeValue('まとめ.sql/読めない入力.sql', { 道: jsonPath, 誤り: String(e.code || e.message), 読めないとき: 定義.読めないとき, 中止の終了: 定義.終了?.中止 });
    中止(r.終了, r.理由, r.次);
  }
  if (定義.確かめ) {
    let errors;
    if (定義.確かめ.決まり) {
      const c = 定義.確かめ;
      try {
        const { judgeSync } = 確かめる部品();
        const 行に = (p) => `${p.場所}: ${p.理由}`;
        const 形の外れ = c.形 ? judgeSync({ rules: 定義から(c.形の決まり), schemas: { 中身: 定義から(c.形) }, inputs: { 中身: { パス: jsonPath } } }).問題.map(行に) : [];
        const 値 = Object.fromEntries(Object.entries(c.値 ?? {}).map(([k, v]) => [k, { 値: v }]));
        const r = judgeSync({ rules: 定義から(c.決まり), inputs: { 元: { 中身: J }, 元の外れ: { 中身: 形の外れ }, スキルのフォルダ: { 値: path.dirname(path.dirname(path.resolve(定義の場所))) }, ...値 } });
        errors = r.出す物?.行 ?? r.問題.map(行に);
      } catch (e) { errors = [e.message]; }
    } else {
      const { validateFile } = createRequire(import.meta.url)(定義から(定義.確かめ.部品));
      errors = validateFile(jsonPath, 定義.確かめ.指定);
    }
    if (errors.length) 中止(1, jsonPath + ' が、' + 定義.確かめ.名前 + 'の形から外れている。\n' + errors.join('\n'), 定義.確かめ.次);
  }
  let 出力 = {};
  const 時 = new Date();
  const text = Buffer.from(build(定義の場所, J, { 入力のパス: jsonPath, 出力を受ける: (d) => { 出力 = d; }, 追加, 今: 時 }));
  if (定義.書く名前) {
    const フォルダ = htmlPath;
    htmlPath = path.join(フォルダ, 定義.書く名前.replace('{時刻名}', 時刻の字(時).名));
    if (!スキル.exists(フォルダ)) 中止(1, htmlPath + ' を書けない(ENOENT)', '出力先のフォルダを作ってから、もう一度実行する');
  }
  const 終了 = { 上書き: 3, 変更なし: 0, ...定義.終了 };
  const 出す = (名, 既定) => { const 行 = 定義.表示 ? 定義.表示[名].replace(/\{([^{}]+)\}/g, (_, k) => (k === 'path' ? htmlPath : k === 'sha256' ? 版の字(text) : 出力[k])) : JSON.stringify(定義.sha256を出す ? { ...既定, sha256: 版の字(text) } : 既定); if (行 !== '') process.stdout.write(行 + '\n'); };
  let 今 = null;
  try { 今 = スキル.read(htmlPath); } catch (e) { if (e.code !== 'ENOENT') 中止(1, htmlPath + ' を読めない(' + e.code + ')', '出力する HTML のパスの権限を確かめてから、もう一度実行する'); }
  const same = 今 !== null && 今.equals(text);
  if (今 !== null && !same && yi < 0) { 出す('上書き', { 上書きするパス: [htmlPath] }); process.exitCode = 終了.上書き; return; }
  if (!same) {
    try { fs.mkdirSync(path.dirname(path.resolve(htmlPath)), { recursive: true }); fs.writeFileSync(htmlPath, text); } catch (e) { 中止(1, htmlPath + ' を書けない(' + e.code + ')', '出力する HTML のフォルダに書けるかを確かめてから、もう一度実行する'); }
  }
  出す(same ? '変更なし' : '書いた', { 書いた: htmlPath, 変更なし: same });
  if (same) process.exitCode = 終了.変更なし;
}
if (直接か(import.meta.url)) main(process.argv.slice(2));
