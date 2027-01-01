#!/usr/bin/env node
// 目的: 登録の関所が数えた、今の違反の全部から、残る違反の一覧(残る違反.tsv)を作るか、直った行を一覧から消す(設計.md の章 99)。手で数えない。
// 使い方: node 残る違反を数える.mjs <関所が書いた違反の JSON> [--決まらない行 <決まらない行-*.tsv のフォルダ>] [--始めに作る]
//   違反の JSON は、環境変数 BROKEN_OUT にパスを入れて 試し/登録する.mjs で取り込み、断られたときに書かれる。関所と別の数え方をしないため
//   一覧がまだないときだけ、--始めに作る で全部を書ける。一覧があるときは、直った行を消すだけで、新しい違反は足さない(終了コード 1)。一覧は減るだけにするため
// 書くもの: 残る違反.tsv(環境変数 KNOWN_FILE で変えられる)
// 終了コード: 0 は、一覧が今の違反と同じになった。1 は、残せない違反、一覧にない違反、入れられない行のどれかがある。2 は、引数の誤り
import fs from 'node:fs'; import path from 'node:path';
import { KNOWN_FILE, keyOf, knownText, lineOf, readKnown } from './行.mjs';
const args = process.argv.slice(2); const first = args.includes('--始めに作る'); const at = args.indexOf('--決まらない行'); const dir = at < 0 ? null : args[at + 1]; const file = args.find((a, i) => !a.startsWith('--') && i !== at + 1 || (at < 0 && !a.startsWith('--')));
if (!file || (first && fs.existsSync(KNOWN_FILE))) { console.error(file ? `${KNOWN_FILE} がもうある。--始めに作る は、一覧がないときだけ使える` : '引数が足りない: <関所が書いた違反の JSON>'); process.exit(2); }
const { broken, rowsBad } = JSON.parse(fs.readFileSync(file, 'utf8'));
// 残せない決まりの名前は、DB の定義(止まる形.sql)から読む
const need = new Set([...fs.readFileSync(new URL('../止まる形.sql', import.meta.url), 'utf8').match(/^INSERT INTO need_rule VALUES (.*);$/m)[1].matchAll(/\('([^']+)'\)/g)].map((m) => m[1])); if (!need.size) throw new Error('止まる形.sql から、表 need_rule の行を読めない');
const never = (b) => need.has(b.rule); const can = broken.filter((b) => !never(b)); let list;
if (first) {
  // 直す担当と理由は、行を書いた担当の「決まらない行-<担当>.tsv」にある事実だけから書く。スキルの担当が 1 人に決まらないときは並べ、記録がないときは、決まっていないと書く
  const owner = new Map(); const why = new Map();
  for (const f of dir ? fs.readdirSync(dir).filter((n) => /^決まらない行-\d+\.tsv$/.test(n)).sort() : []) { const no = f.match(/\d+/)[0];
    for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').slice(1).filter(Boolean)) { const [table, skill, step] = l.split('\t'); if (!owner.has(skill)) owner.set(skill, new Set()); owner.get(skill).add(no); const k = `${skill}\t${step}`; if (!why.has(k)) why.set(k, new Map()); why.get(k).set(table, no); } }
  const reason = (b) => { const step = b.target.match(/(?<![a-z0-9])s\d+-\d+(?!\d)/)?.[0]; const w = step && why.get(`${b.skill}\t${step}`); return w ? `同じ step に、本文から決まらない行がある(${[...w].map(([t, no]) => `決まらない行-${no}.tsv の表 ${t}`).join('、')})。この違反の原因かは、調べていない` : '理由は調べていない'; };
  list = can.map((b) => ({ ...b, owner: owner.has(b.skill) ? `担当 ${[...owner.get(b.skill)].join('、')}` : '決まっていない', reason: reason(b) }));
} else list = readKnown();
const now = new Set(can.map(keyOf)); const gone = list.filter((r) => !now.has(keyOf(r))); const kept = list.filter((r) => now.has(keyOf(r))); const have = new Set(kept.map(keyOf)); const fresh = can.filter((b) => !have.has(keyOf(b))); const bad = broken.filter(never);
// 決まり、スキル、場所の順に並べる(数える順が変わっても、git の差分に、変わった行だけが出るようにする)
const order = (r) => [r.rule, r.skill, r.target].join('\0'); kept.sort((a, b) => (order(a) < order(b) ? -1 : 1)); fs.writeFileSync(KNOWN_FILE, knownText(kept));
console.log(`今の違反 ${broken.length} 件。一覧 ${kept.length} 行(消した行 ${gone.length})。一覧にない違反 ${fresh.length} 件、残せない違反 ${bad.length} 件、入れられない行 ${rowsBad.length} 件`);
for (const [name, l] of [['一覧にない違反(足していない)', fresh], ['残せない違反', bad]]) if (l.length) console.log(`${name}:\n${l.slice(0, 20).map((b) => `  - ${lineOf(b).slice(0, 300)}`).join('\n')}${l.length > 20 ? `\n  - ほか ${l.length - 20} 件` : ''}`);
process.exit(fresh.length || bad.length || rowsBad.length ? 1 : 0);
