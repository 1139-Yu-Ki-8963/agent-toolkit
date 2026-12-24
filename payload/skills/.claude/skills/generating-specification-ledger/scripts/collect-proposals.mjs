#!/usr/bin/env node
// 目的: step 5-5 が書いたつながりの案の JSON のすべてを読み、作業中の spec.db の pending の表に、問い合わせ中の案として書く。下流の文が識別子(仕様の番号か文書の番号)で 1 件から 4 件の上流を名指しているときは、名指した上流のすべてとのつながりの案を、案の組から自分で作って、同じ表に書く。5 件以上を名指していて、実行者の案が 1 件もないときは、その識別子を文に持つ上流のうち、組の記載で先に並ぶ 1 件との案を作って書く。承認前の案は、つながりの表に書かない。人が前に却下した案(承認の記録に、同じ両端の指紋の却下がある案)は書かない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/つながりの案/ の下の JSON のすべてと、<一時フォルダのパス>/spec.db の proposal_group、仕様の表、run、approval、../references/つながりの案.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の pending。標準出力に JSON({"つながりの案"}。書いた件数)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた(案が 0 件でも 0)。1 は案の JSON か spec.db を読めないか、案が形に合わないか、組にない番号があるか、Ajv 一式を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, contentHash, guard, isMain, openWork } from './ledger-db.mjs';
import { reqOfSpec } from './assign-spec-numbers.mjs';
import { loadGroup, namedFallback, verifyProposals } from './check-link-proposals.mjs';
import { checkShape } from './shape-guard.mjs';

const cut = (s) => (String(s).length > 50 ? `${String(s).slice(0, 50)}…` : String(s));
const COL = { 基本設計: '基本設計', 詳細設計: '詳細設計', コード: 'コード', 単体テスト: '単体テスト', 結合テスト: '結合テスト', 総合テスト: '総合テスト' };

// 案の JSON を読んで、pending の行にする。承認の記録の却下と重なる案は書かない
export function collectProposals(db, tmp) {
  const dir = path.join(tmp, 'つながりの案');
  const count = { つながりの案: 0 };
  const rejected = new Set(db.prepare("SELECT content_hash AS h FROM approval WHERE kind = 'つながり却下'").all().map((r) => r.h));
  const fpOf = db.prepare("SELECT fp FROM proposal_group WHERE group_no = ? AND item_key = ? LIMIT 1");
  const ins = db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, ?, ?, ?)');
  // 組の番号の名前(1.json、2.json ...)のファイルだけを取り、「10.json」が「9.json」の後ろに来るよう、名前の数で小さい順に並べる
  const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => /^[0-9]+\.json$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  const addLink = (no, group, u, d, quote) => {
    const upFp = fpOf.get(no, u.key).fp; const downFp = fpOf.get(no, d.key).fp;
    if (rejected.has(contentHash('つながり', u.key, upFp, d.key, downFp))) return;
    ins.run('つながりの案', COL[group.下流の工程], reqOfSpec(db, group.上流の工程, u.key), u.key, d.key, `${u.place}「${cut(u.text)}」と ${d.place}「${cut(d.text)}」は、つながりますか(根拠の語: ${quote})。`, JSON.stringify({ 組: no, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の指紋: upFp, 下流の指紋: downFp, 根拠の引用: quote }));
    count.つながりの案++;
  };
  const memo = new Map();
  db.exec('BEGIN');
  try {
    // 名指しの案は、案の JSON の有無によらず、すべての案の組から作る
    // 同じ spec.db なら、案を書く順をいつも同じにするため、組の番号の順に並べる
    for (const { no } of db.prepare('SELECT DISTINCT group_no AS no FROM proposal_group ORDER BY group_no').all()) {
      const group = loadGroup(db, no, memo);
      for (const p of group.名指しの案) addLink(no, group, p.up, p.down, p.id);
    }
    for (const f of files) {
      const no = parseInt(f, 10);
      const group = loadGroup(db, no, memo);
      if (!group) throw new LedgerError(1, `${path.join(dir, f)} の組の番号 ${no} が、案の組の一覧にない`, 'もう一度実行する(つながりの案は、実行者が、案の組の一覧の番号で書き直す)');
      let data;
      try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { throw new LedgerError(1, `${path.join(dir, f)} を JSON として読めない(${String(e.message).split('\n')[0]})`, 'もう一度実行する(つながりの案は、実行者が、JSON の形で書き直す)'); }
      const up = new Map(group.up.map((x) => [x.key, x]));
      const down = new Map(group.down.map((x) => [x.key, x]));
      // step 5-5 の確かめ(形と、組の記載にある番号)を通らない案が混ざっても、このあとの書き込みで止まらないように、形と番号をもう一度確かめる
      const errors = [...checkShape('つながりの案', data), ...verifyProposals(data, group)];
      for (const [name, field, side] of [['つながりの案', '上流の番号', up], ['つながりの案', '下流の番号', down]]) {
        if (data && Array.isArray(data[name])) data[name].forEach((p, i) => { if (!side.has(p?.[field])) errors.push(`${name}[${i}] の${field} ${p?.[field]} が、組の記載にない`); });
      }
      if (errors.length > 0) throw new LedgerError(1, `${path.join(dir, f)} が形に合わない(${errors.slice(0, 3).join('、')})`, 'もう一度実行する(つながりの案は、実行者が書き直して確かめる)');
      for (const p of data.つながりの案) addLink(no, group, up.get(p.上流の番号), down.get(p.下流の番号), p.上流の根拠の引用);
      for (const p of namedFallback(data, group)) addLink(no, group, p.up, p.down, p.id);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return count;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('理由: 案を問い合わせ中として書くスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/collect-proposals.mjs" "<一時フォルダのパス>" の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const c = collectProposals(db, args[0]);
  db.close();
  console.log(JSON.stringify(c));
}
if (isMain(import.meta.url)) guard(main);
