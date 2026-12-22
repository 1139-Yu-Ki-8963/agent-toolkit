#!/usr/bin/env node
// 目的: step 5-4 が書いたつながりの案の JSON のすべてを読み、作業中の spec.db の pending の表に、問い合わせ中の案として書く。承認前の案は、つながりの表に書かない。人が前に却下した案(承認の記録に、同じ両端の指紋の却下がある案)は書かない
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/つながりの案/ の下の JSON のすべてと、<一時フォルダのパス>/spec.db の proposal_group、approval
// 書くもの: <一時フォルダのパス>/spec.db の pending。標準出力に JSON({"つながりの案", "下流なしの案", "上流なしの案"}。書いた件数)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は書いた(案が 0 件でも 0)。1 は案の JSON を読めないか、組にない番号がある。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { LedgerError, contentHash, guard, isMain, openWork } from './ledger-db.mjs';
import { reqOfSpec } from './assign-spec-numbers.mjs';
import { loadGroup, verifyProposals } from './check-link-proposals.mjs';
import { checkShape } from './shape-guard.mjs';

const cut = (s) => (String(s).length > 50 ? `${String(s).slice(0, 50)}…` : String(s));
const COL = { 基本設計: '基本設計', 詳細設計: '詳細設計', コード: 'コード', 単体テスト: '単体テスト', 結合テスト: '結合テスト', 総合テスト: '総合テスト' };

// 案の JSON を読んで、pending の行にする。承認の記録の却下と重なる案は書かない
export function collectProposals(db, tmp) {
  const dir = path.join(tmp, 'つながりの案');
  const count = { つながりの案: 0, 下流なしの案: 0, 上流なしの案: 0 };
  if (!fs.existsSync(dir)) return count;
  const rejected = new Set(db.prepare("SELECT content_hash AS h FROM approval WHERE kind IN ('つながり却下', '下流なし却下', '上流なし却下')").all().map((r) => r.h));
  const fpOf = db.prepare("SELECT fp FROM proposal_group WHERE group_no = ? AND item_key = ? LIMIT 1");
  const ins = db.prepare('INSERT INTO pending(kind, col, req, up_no, down_no, question, detail) VALUES(?, ?, ?, ?, ?, ?, ?)');
  // 組の番号の名前(1.json、2.json ...)のファイルだけを取り、「10.json」が「9.json」の後ろに来るよう、名前の数で小さい順に並べる
  const files = fs.readdirSync(dir).filter((f) => /^[0-9]+\.json$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  db.exec('BEGIN');
  try {
    for (const f of files) {
      const no = parseInt(f, 10);
      const group = loadGroup(db, no);
      if (!group) throw new LedgerError(1, `${path.join(dir, f)} の組の番号 ${no} が、案の組の一覧にない`, '案の組の一覧の組の番号で案を書き直してから、もう一度実行する');
      let data;
      try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { throw new LedgerError(1, `${path.join(dir, f)} を JSON として読めない(${String(e.message).split('\n')[0]})`, '案を JSON の形で書き直してから、もう一度実行する'); }
      const up = new Map(group.up.map((x) => [x.key, x]));
      const down = new Map(group.down.map((x) => [x.key, x]));
      // step 5-4 の確かめ(形と、組の記載にある番号)を通らない案が混ざっても、このあとの書き込みで止まらないように、形と番号をもう一度確かめる
      const errors = [...checkShape('つながりの案', data), ...verifyProposals(data, group)];
      for (const [name, field, side] of [['つながりの案', '上流の番号', up], ['つながりの案', '下流の番号', down], ['下流なしの案', '上流の番号', up], ['上流なしの案', '下流の番号', down]]) {
        if (data && Array.isArray(data[name])) data[name].forEach((p, i) => { if (!side.has(p?.[field])) errors.push(`${name}[${i}] の${field} ${p?.[field]} が、組の記載にない`); });
      }
      if (errors.length > 0) throw new LedgerError(1, `${path.join(dir, f)} が形に合わない(${errors.slice(0, 3).join('、')})`, 'check-link-proposals.mjs で案を確かめ直してから、もう一度実行する');
      const col = COL[group.下流の工程];
      const req = (key) => reqOfSpec(db, group.上流の工程, key);
      for (const p of data.つながりの案) {
        const u = up.get(p.上流の番号); const d = down.get(p.下流の番号);
        const upFp = fpOf.get(no, u.key).fp; const downFp = fpOf.get(no, d.key).fp;
        if (rejected.has(contentHash('つながり', u.key, upFp, d.key, downFp))) continue;
        ins.run('つながりの案', col, req(u.key), u.key, d.key, `${u.place}「${cut(u.text)}」と ${d.place}「${cut(d.text)}」は、つながりますか(根拠の語: ${p.上流の根拠の引用})。`, JSON.stringify({ 組: no, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の指紋: upFp, 下流の指紋: downFp, 根拠の引用: p.上流の根拠の引用 }));
        count.つながりの案++;
      }
      for (const p of data.下流なしの案) {
        const u = up.get(p.上流の番号);
        const upFp = fpOf.get(no, u.key).fp;
        if (rejected.has(contentHash('下流なし', u.key, upFp, col))) continue;
        ins.run('下流なしの案', col, req(u.key), u.key, null, `${u.place}「${cut(u.text)}」は、${group.下流の工程}に書かなくてよいですか(根拠の語: ${p.根拠の引用})。`, JSON.stringify({ 組: no, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 上流の指紋: upFp, 根拠の引用: p.根拠の引用 }));
        count.下流なしの案++;
      }
      for (const p of data.上流なしの案) {
        const d = down.get(p.下流の番号);
        const downFp = fpOf.get(no, d.key).fp;
        if (rejected.has(contentHash('上流なし', d.key, downFp, col))) continue;
        ins.run('上流なしの案', col, null, null, d.key, `${d.place}「${cut(d.text)}」は、上流の${group.上流の工程}に書かれなくてよいですか(根拠の語: ${p.根拠の引用})。`, JSON.stringify({ 組: no, 上流の工程: group.上流の工程, 下流の工程: group.下流の工程, 下流の指紋: downFp, 根拠の引用: p.根拠の引用 }));
        count.上流なしの案++;
      }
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
