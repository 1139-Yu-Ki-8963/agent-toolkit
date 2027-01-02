// 目的: よく似た組(表 dup_pair)と、step の処理(表 dup_action)を計算して入れ直す。止めるのは、DB のビュー dup_hit を読むビュー violation。引数: なし(部品)。読むもの: 環境変数 SKILL_DATA_CHECK_TOOLS の kuromojin
// 似た文: 本文の行を文に分け、kuromojin で単語の基本形にし(助詞、記号、ない以外の助動詞、軽い語を除く)、表 dup_synonym の同義語をそろえ、似た文の比べ.mjs で比べる。単語が 6 個未満の文は、比べない
import { MissingTool } from './lib.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { split as splitLine } from './型.mjs';
import { refreshOps } from './操作.mjs';
import { similarity, vectors, THRESHOLD } from './似た文の比べ.mjs';
const base = process.env.SKILL_DATA_CHECK_TOOLS ?? '/run/current-system/sw/share/skill-tools';
const tokenizer = fs.existsSync(path.join(base, 'node_modules', 'kuromojin')) ? await createRequire(path.join(base, 'package.json'))('kuromojin').getTokenizer() : null;
const MIN_WORDS = 6;
// 同義語の行(確かめ/同義語.tsv)を、表 dup_synonym に入れる
export function loadSynonyms(db) {
  const put = db.prepare('INSERT OR IGNORE INTO dup_synonym(word, head) VALUES(?,?)');
  for (const l of fs.readFileSync(new URL('./同義語.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1)) { const [h, w] = l.split('\t'); for (const x of w.split(',')) put.run(x, h); }
}
const synonyms = (db) => new Map(db.prepare('SELECT word, head FROM dup_synonym').all().map((r) => [r.word, r.head]));
// 文に分ける。番号の参照記号と step の番号は NUM にする。` の中では分けない
export const sentences = (s) => { const code = []; return s.replace(/`[^`]*`/g, (c) => `\u0001${code.push(c) - 1}\u0001`).replace(/⟦[^⟧]*⟧|\d+-\d+(、\d+-\d+)*/g, ' NUM ')
  .split(/(?<=[。？！?!])(?![」』）)])|\n/).map((x) => x.replace(/\u0001(\d+)\u0001/g, (_, k) => code[k]).trim()).filter(Boolean); };
// 同じ文を何度も単語に分けない。同義語の表ごとに、分けた結果を覚えておく(キーは、同義語の行の全部と文)
const seenWords = new Map();
const wordsOf = (syn) => { const k = JSON.stringify([...syn]); const m = seenWords.get(k) ?? seenWords.set(k, new Map()).get(k); return (s) => m.get(s) ?? m.set(s, words(s, syn)).get(s); };
export function words(s, syn = new Map()) {
  if (!tokenizer) throw new MissingTool('kuromojin');
  const code = []; const out = []; const rest = s.replace(/`[^`]*`|<[^<>]*>/g, (c) => { code.push(c); return ' _ '; });
  for (const t of tokenizer.tokenize(rest)) { if (t.pos === '助詞' || t.pos === '記号') continue;
    let b = t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form;
    if (t.pos === '助動詞') { if (!/^(ない|ぬ|ん)$/.test(b)) continue; b = 'ない'; }
    if (!b.trim() || /^(_|する|なる|ある|いる|こと|もの|とき|よう|れる|られる|ください)$/.test(b.trim())) continue;
    out.push(syn.get(b) ?? b); }
  return [...code, ...out];
}
// 2 つの文の度合いを返す関数。重みは、DB の文の全部と extra の文から作る
export function scorer(db, extra = []) {
  const split = wordsOf(synonyms(db)); const toks = new Map();
  for (const s of [...db.prepare("SELECT body FROM dup_now WHERE kind = '文'").all().map((r) => r.body), ...extra]) if (!toks.has(s)) toks.set(s, split(s));
  const v = vectors(toks); return (a, b) => similarity(v.get(a), v.get(b));
}
// 処理の決まり。l は step の 1 つの文、cmd はその中のコマンド
const TMP = /(一時|作業用)(的な)?(の)?(フォルダ|ディレクトリ)/;
const ACTS = [
  ['道具を入れる', (l, cmd) => /\b(npm (install|i|ci)|pnpm add|yarn add|pip3? install|apt(-get)? install|brew install|winget install)\b/.test(cmd)
    || /(導入|インストール|セットアップ)(し(ますか|てよい|ていい|てもよい)|するか)|入れますか|入れてよい/.test(l)
    || /(道具|ツール|パッケージ|ライブラリ|依存|textlint)[^。]{0,30}(導入する|導入し|インストールする|インストールし|入れる|入れます|セットアップする)/.test(l)],
  ['一時フォルダを作る', (l, cmd) => /mkdtemp|mktemp -d/.test(cmd) || new RegExp(`${TMP.source}[^。]{0,30}(作る|作り|作成する|作成し|用意する|用意し)`).test(l)],
  ['一時フォルダを消す', (l, cmd) => (TMP.test(l) || /中間成果物/.test(l)) && !/中止/.test(l) && (/rmSync|rm -rf?\b|Remove-Item/.test(cmd) || /(消す|消し|削除する|削除し|片付け|片づけ)/.test(l))],
  ['最終出力を確かめる', (l) => /最終出力の確認とユーザーへの完了の報告|(最終出力|最後の出力|完成した(成果物|ファイル))[^。]{0,30}(確かめ|確認する|確認し|検査|点検|見直)/.test(l)],
];
// skip は、文を直すときと、作り直すとき。kuromojin がないときは、一覧に出すだけの表 dup_pair を空のままにして続ける(断る決まりは、この表を見ない)。道具のある所で次に登録したときに、全部を計算し直す
export function refreshDup(db, { skip = false } = {}) {
  refreshOps(db); // 操作の条件に当たる文の一覧も、同じときに作り直す
  if (!tokenizer && !skip) throw new MissingTool('kuromojin');
  db.exec('DELETE FROM dup_pair; DELETE FROM dup_action; DELETE FROM dup_now');
  const act = db.prepare('INSERT OR IGNORE INTO dup_action(skill, step_key, act) VALUES(?,?,?)');
  const now = db.prepare('INSERT OR IGNORE INTO dup_now(kind, skill, place, body) VALUES(?,?,?,?)');
  const steps = new Map();
  for (const r of db.prepare(`SELECT skill, step_key, kind, text FROM step_line_all WHERE text IS NOT NULL
    UNION ALL SELECT skill, step_key, '文', text FROM step_question_all WHERE text IS NOT NULL
    UNION ALL SELECT skill, step_key, '文', name FROM step_choice_all`).all()) {
    const k = `${r.skill}\n${r.step_key}`; (steps.get(k) ?? steps.set(k, []).get(k)).push(r.text);
    for (const l of r.kind === 'コード' ? [r.text] : sentences(r.text)) {
      const cmd = r.kind === 'コード' ? l : (l.match(/`[^`]*`/g) ?? []).join(' ');
      for (const [name, is] of ACTS) if (is(l, cmd)) act.run(r.skill, r.step_key, name); }
  }
  // step の中身の値(番号の振り直しでは変わらない)。中身が変われば、前からある違反と別の行になる
  for (const [k, lines] of steps) { const [skill, key] = k.split('\n'); now.run('処理', skill, key, lines.map((t) => t.replace(/⟦[^⟧]*⟧|\d+-\d+/g, '#')).join(' / ')); }
  for (const r of db.prepare('SELECT skill, step_key, name FROM step').all()) now.run('名前', r.skill, r.step_key, r.name);
  // 共通の文(may_share=1)は、そのまま使えば組にしない。同じ定型(stock_line)の文どうしも、違うのは値だけなので組にしない
  const stock = db.prepare('SELECT text FROM stock_line').all().map((s) => new RegExp(`^${s.text.split(/<[^<>]+>/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^。]+')}$`));
  // 共通の文(型)の番号と値で持つ文。引数の値は、文ごとに違ってよいので、比べる相手にしても、止めない
  const typed = new Set(); for (const r of db.prepare(`SELECT l.skill, coalesce(l.step_key, l.section || '#') place, l.written, json_group_array(u.n) ns FROM sentence_rendered l JOIN sentence_use u ON u.line_id = l.line_id JOIN sentence_type t ON t.id = u.type_id WHERE u.by_type = 1 AND t.shared = 1 AND l.tbl IN ('step_line', 'skill_bullet', 'skill_text') GROUP BY l.line_id`).all()) {
    const parts = splitLine(r.written); for (const n of JSON.parse(r.ns)) for (const s of sentences(parts[n].replace(/⟦\d+⟧/g, '⟦⟧'))) typed.add(`${r.skill}\n${r.place}\n${s}`); }
  const rows = db.prepare(`SELECT u.skill, u.place, b.body, b.may_share FROM (SELECT skill, step_key AS place, text_id FROM step_line_ref_all WHERE kind = '文'
    UNION SELECT skill, section || '#', text_id FROM skill_bullet UNION SELECT skill, section || '#', text_id FROM skill_text WHERE kind = '文') u JOIN text_body b ON b.id = u.text_id`).all();
  const common = new Set(db.prepare('SELECT skill, step_key FROM dup_shared_step').all().map((r) => `${r.skill}\n${r.step_key}`)); // 共通の step の行は、共通の文として扱う
  const split = tokenizer ? wordsOf(synonyms(db)) : () => []; const all = new Map(); const toks = new Map();
  for (const r of rows) { const st = stock.findIndex((x) => x.test(r.body)); for (const s of sentences(r.body)) {
    now.run('文', r.skill, r.place, s);
    if (!toks.has(s)) toks.set(s, split(s));
    if (toks.get(s).length < MIN_WORDS) continue;
    let e = all.get(s); if (!e) all.set(s, e = { s, use: [] });
    e.use.push({ skill: r.skill, place: r.place, share: r.may_share || common.has(`${r.skill}\n${r.place}`) || typed.has(`${r.skill}\n${r.place}\n${s}`), stock: st }); } }
  if (!tokenizer) { console.error('kuromojin がないので、似た文の組(一覧に出すだけで、断る理由にしない)は、計算していない。kuromojin のある所で次に登録したときに、計算し直す'); return; }
  const vec = vectors(toks); const list = [...all.values()];
  const put = db.prepare("INSERT OR IGNORE INTO dup_pair VALUES('文',?,?,?,?,?,?,?)");
  // 同じ文のときは、共通の物を使っていない側だけを出す(共通の物を使う側は、直す所がない)
  const add = (a, b, score) => { for (const x of a.use) for (const y of b.use) {
    if (x.skill === y.skill || (x.stock >= 0 && x.stock === y.stock)) continue;
    // 共通の物を使う側は、止めない(直すのは、使っていない側)
    if (!x.share) put.run(x.skill, x.place, a.s, y.skill, y.place, b.s, score);
    if (a !== b && !y.share) put.run(y.skill, y.place, b.s, x.skill, x.place, a.s, score); } };
  // 同じ語を持つ組だけを比べる(語のない組の度合いは 0)
  const index = new Map();
  list.forEach((b, i) => { const v = vec.get(b.s); add(b, b, 1); const near = new Set();
    // 重い語から順に引く。残りの語の長さがしきい値を下回ったら、残りだけを共有する組は届かないので、引かない(結果は全部の組を比べたときと同じ)
    let rest = 1; for (const [w, q] of [...v].sort((x, y) => y[1] - x[1])) { if (rest < (THRESHOLD - 1e-6) ** 2) break; rest -= q * q; for (const j of index.get(w) ?? []) near.add(j); }
    for (const w of v.keys()) { let p = index.get(w); if (!p) index.set(w, p = []); p.push(i); }
    for (const j of near) { const n = similarity(vec.get(list[j].s), v); if (n >= THRESHOLD - 1e-9) add(list[j], b, n); } });
}
