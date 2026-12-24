#!/usr/bin/env node
// 目的: 番号でつながらなかった記載を、機能 1 つの、隣り合う工程の対(要件と基本設計、基本設計と詳細設計、詳細設計とコード、詳細設計と単体テスト、基本設計と結合テスト、要件と総合テスト)ごとの「案の組」にまとめる。案の組は、下流につながらない上流の記載(人が「下流なし」と承認したものを除く)か、上流につながらない下流の記載(人が「上流なし」と承認したものを除く)を持つ。1 つの組が持つ上流の記載は 30 件までとし、超えるときは組を分ける。1 つの組が持つ下流の記載は 60 件までとし、超えた分は組を分ける。組の中身は、作業中の spec.db の proposal_group の表に書く。上流につながらない下流の記載と、下流につながらない上流の記載は、人が今の指紋で「上流なし」か「下流なし」を承認したものを除き、すべて、どれかの組に入る。上流か下流の工程が、読んだファイルが 1 本もない工程(対象外)の対は、組を作らず、人にも聞かない。下流の文が識別子(仕様の番号か文書の番号)で上流を名指しているときは、その下流を名指された上流の機能の組に入れ、名指された上流は、つながりがあっても組に入れる(「下流なし」と承認した上流は除く)
// 引数: "<一時フォルダのパス>" [--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"](3 つは、そろえて付けるか、すべて付けない)
// 読むもの: 3 つのフォルダの下の、組の記載の欄「場所」が指すファイル(3 つを付けたときだけ)、<一時フォルダのパス>/spec.db の仕様の表、code_symbol、test_case、つながりの表、no_downstream、no_upstream、feature、source_file、run、../references/組の記載.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <一時フォルダのパス>/spec.db の proposal_group(実行のたびに作り直す)と、<一時フォルダのパス>/組の記載/<組の番号>/組の記載.json(案の組ごとに 1 つ。実行のたびに作り直す。step 5-5 の実行者が読む、組の記載。1 件から 4 件の上流を識別子で名指した下流は、step 5-6 が案を作るので持たない)と、3 つのフォルダを付けたときだけ、組の記載の欄「場所」が指すファイルの写し(<一時フォルダのパス>/組の記載/<組の番号>/<場所のファイルのパス>。check-links.mjs が、根拠の引用がそのファイルのその行にあるかを確かめる元)。標準出力に JSON({"案の組の一覧": [{"組の番号", "機能", "上流の工程", "下流の工程", "上流の記載の件数", "下流の記載の件数"}], "案を出す組": "あり" か "なし"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。環境変数 TMPDIR の下に、形を確かめる一時のファイルを作り、終わる前に消す
// 終了コード: 0 は組を決めた(0 組でも 0)。1 は作業中の spec.db を開けないか、組の記載が形に合わないか、Ajv 一式を読めない。2 は引数の誤り(3 つのフォルダの一部だけを付けたときを含む)。5 は node:sqlite を使えない
import fs from 'node:fs';
import path from 'node:path';
import { guard, isMain, openWork } from './ledger-db.mjs';
import { groupView, loadGroup, namedUpstreams } from './check-link-proposals.mjs';
import { absentCols } from './decide-marks.mjs';
import { LedgerError } from './ledger-db.mjs';
import { writeShaped } from './shape-guard.mjs';

const CHUNK = 30;
const DOWN_LIMIT = 60;
const NO_FEATURE = '(機能なし)';
const place = (doc, line) => `${doc} ${line} 行`;
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));
// 対ごとの固定の文。同じ spec.db なら、組の分け方をいつも同じにするため、どの文も記載のキーの順に並べる。上流は、下流につながらず、「書かない」の承認もない記載。下流は、上流につながらず、「上流がない」の承認もない記載
export const PAIRS = [
  {
    name: '要件と基本設計', up: '要件', down: '基本設計',
    upSql: "SELECT r.spec_no AS key, r.doc AS doc, r.line AS line, r.text AS text, r.fp AS fp FROM requirement r WHERE r.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.req = r.spec_no AND l.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = r.fp) ORDER BY r.spec_no",
    downSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM req_basic_link l WHERE l.bd = b.spec_no AND l.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = b.spec_no AND n.layer = '基本設計' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
  },
  {
    name: '基本設計と詳細設計', up: '基本設計', down: '詳細設計',
    upSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.bd = b.spec_no AND y.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '詳細設計' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
    downSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM basic_detail_link y WHERE y.dd = d.spec_no AND y.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = d.spec_no AND n.layer = '詳細設計' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
  },
  {
    name: '詳細設計とコード', up: '詳細設計', down: 'コード',
    upSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.dd = d.spec_no AND c.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = 'コード' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
    downSql: "SELECT s.sym_key AS key, s.file AS doc, s.line AS line, s.name AS text, s.fp AS fp FROM code_symbol s WHERE NOT EXISTS(SELECT 1 FROM detail_code_link c WHERE c.sym_key = s.sym_key AND c.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = s.sym_key AND n.layer = 'コード' AND n.fp_at_approval = s.fp) ORDER BY s.sym_key",
  },
  {
    name: '詳細設計と単体テスト', up: '詳細設計', down: '単体テスト',
    upSql: "SELECT d.spec_no AS key, d.doc AS doc, d.line AS line, d.text AS text, d.fp AS fp FROM detailed_design d WHERE d.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = d.spec_no AND t.level = '単体') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = d.spec_no AND k.level = '単体' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = d.spec_no AND n.layer = '単体テスト' AND n.fp_at_approval = d.fp) ORDER BY d.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '単体' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '単体テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
  {
    name: '基本設計と結合テスト', up: '基本設計', down: '結合テスト',
    upSql: "SELECT b.spec_no AS key, b.doc AS doc, b.line AS line, b.text AS text, b.fp AS fp FROM basic_design b WHERE b.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = b.spec_no AND t.level = '結合') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = b.spec_no AND k.level = '結合' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = b.spec_no AND n.layer = '結合テスト' AND n.fp_at_approval = b.fp) ORDER BY b.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '結合' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '結合テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
  {
    name: '要件と総合テスト', up: '要件', down: '総合テスト',
    upSql: "SELECT r.spec_no AS key, r.doc AS doc, r.line AS line, r.text AS text, r.fp AS fp FROM requirement r WHERE r.status = '有効' AND NOT EXISTS(SELECT 1 FROM test_case t WHERE t.ref_no = r.spec_no AND t.level = '総合') AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.spec_no = r.spec_no AND k.level = '総合' AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = r.spec_no AND n.layer = '総合テスト' AND n.fp_at_approval = r.fp) ORDER BY r.spec_no",
    downSql: "SELECT t.test_key AS key, t.file AS doc, t.line AS line, t.name AS text, t.fp AS fp FROM test_case t WHERE t.level = '総合' AND t.ref_no IS NULL AND NOT EXISTS(SELECT 1 FROM test_link k WHERE k.test_key = t.test_key AND k.state = '有効') AND NOT EXISTS(SELECT 1 FROM no_upstream n WHERE n.no = t.test_key AND n.layer = '総合テスト' AND n.fp_at_approval = t.fp) ORDER BY t.test_key",
  },
];
export const PAIR_DEFS = PAIRS.map((p) => ({ name: p.name, up: p.up, down: p.down }));
// 上流と下流の工程のどちらも対象外でない対。対象外の工程は、案を出さず、人にも聞かない
export function pairsInUse(db) {
  const absent = absentCols(db);
  return PAIRS.filter((p) => !absent.has(p.up) && !absent.has(p.down));
}
const SPEC_TABLE = { 要件: 'requirement', 基本設計: 'basic_design', 詳細設計: 'detailed_design' };
// 名指されうる上流。有効で、この下流の工程に「書かない」と承認されていないもの
const namableSql = (table) => `SELECT x.spec_no AS key, x.doc AS doc, x.line AS line, x.text AS text, x.fp AS fp FROM ${table} x WHERE x.status = '有効' AND NOT EXISTS(SELECT 1 FROM no_downstream n WHERE n.no = x.spec_no AND n.layer = ? AND n.fp_at_approval = x.fp)`;

// 機能の名前の引き方。要件の機能、要件につながる基本設計と詳細設計の機能、それ以外は、ファイルのパスが機能の名前か要件の文書の名前を含むかで決める
function featureFinder(db) {
  const name = new Map(db.prepare('SELECT spec_no, f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature').all().map((r) => [r.spec_no, r.name]));
  const bd = new Map();
  // 2 つ以上の上流を持つ記載は、先につないだ上流の機能にするため、行を入れた順に並べる
  for (const r of db.prepare("SELECT bd, req FROM req_basic_link WHERE state = '有効' ORDER BY rowid").all()) if (!bd.has(r.bd) && name.has(r.req)) bd.set(r.bd, name.get(r.req));
  const dd = new Map();
  // 2 つ以上の上流を持つ記載は、先につないだ上流の機能にするため、行を入れた順に並べる
  for (const r of db.prepare("SELECT dd, bd FROM basic_detail_link WHERE state = '有効' ORDER BY rowid").all()) if (!dd.has(r.dd) && bd.has(r.bd)) dd.set(r.dd, bd.get(r.bd));
  const stems = new Map();
  for (const r of db.prepare("SELECT r.doc AS doc, f.name AS name FROM requirement r JOIN feature f ON f.id = r.feature WHERE r.status = '有効' GROUP BY r.doc, f.name").all()) {
    // 「01_貸出.md」のようなファイル名でも、機能の名前と比べられるようにするため、拡張子(最後の「.」以降)と、名前の頭の連番(数字と、続く「_」か「-」)を除く
    const stem = path.basename(String(r.doc)).replace(/\.[^.]*$/, '').replace(/^[0-9]+[_-]?/, '');
    for (const s of [r.name, stem]) if (s && s.length >= 2) stems.set(s.toLowerCase(), r.name);
  }
  // 長い手がかりを先に当てるため、長さの降順に並べ、同じ長さは文字の順に並べる(同じ入力で同じ機能を引くため)
  const keys = [...stems.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const guess = (p) => { const low = String(p).toLowerCase(); for (const k of keys) if (low.includes(k)) return stems.get(k); return null; };
  return { name, bd, dd, guess };
}

export function findUnlinkedGroups(db) {
  const ff = featureFinder(db);
  const upFeature = (pair, it) => (pair.up === '要件' ? ff.name.get(it.key) : pair.up === '基本設計' ? ff.bd.get(it.key) : ff.dd.get(it.key)) ?? ff.guess(it.doc) ?? NO_FEATURE;
  db.exec('BEGIN');
  db.exec('DELETE FROM proposal_group');
  const ins = db.prepare('INSERT INTO proposal_group(group_no, pair, feature, up_layer, down_layer, side, item_key, place, text, fp) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const out = [];
  let no = 0;
  for (const pair of pairsInUse(db)) {
    const byFeature = new Map();
    const slot = (f) => { if (!byFeature.has(f)) byFeature.set(f, { up: [], down: [] }); return byFeature.get(f); };
    const ups = db.prepare(pair.upSql).all();
    for (const it of ups) slot(upFeature(pair, it)).up.push(it);
    const downItems = db.prepare(pair.downSql).all();
    const named = namedUpstreams(db, pair.up, pair.down, downItems);
    const namable = new Map(db.prepare(namableSql(SPEC_TABLE[pair.up])).all(pair.down).map((x) => [x.key, x]));
    const listed = new Set(ups.map((x) => x.key));
    for (const it of downItems) {
      const features = new Set();
      for (const key of named.get(it.key)?.ups ?? []) {
        const u = namable.get(key);
        if (!u) continue;
        const f = upFeature(pair, u);
        features.add(f);
        if (!listed.has(key)) { listed.add(key); slot(f).up.push(u); }
      }
      for (const f of features.size > 0 ? features : [ff.guess(it.doc) ?? NO_FEATURE]) slot(f).down.push(it);
    }
    // 機能の名前の文字の順に並べ、同じ入力で組の番号が同じになるようにする
    for (const f of [...byFeature.keys()].sort()) {
      const { up, down } = byFeature.get(f);
      // 機能を決められなかった下流の記載は、どの機能の組でも候補にする。機能を決められなかった下流の記載だけの組も作り、上流につながらない下流の記載を 1 件も落とさない
      const downs = [...down, ...(f === NO_FEATURE ? [] : (byFeature.get(NO_FEATURE)?.down ?? []))];
      if (up.length === 0 && downs.length === 0) continue;
      // 機能を決められなかった下流の記載は、上流を持つほかの機能の組が、すべて候補に持つので、そのときは、この機能の組を作らない
      if (f === NO_FEATURE && up.length === 0 && [...byFeature].some(([k, v]) => k !== NO_FEATURE && v.up.length > 0)) continue;
      const upChunks = up.length === 0 ? [[]] : chunks(up, CHUNK);
      const downChunks = downs.length === 0 ? [[]] : chunks(downs, DOWN_LIMIT);
      for (const upChunk of upChunks) {
        for (const downChunk of downChunks) {
          no++;
          for (const it of upChunk) ins.run(no, pair.name, f, pair.up, pair.down, 'up', it.key, place(it.doc, it.line), it.text, it.fp);
          for (const it of downChunk) ins.run(no, pair.name, f, pair.up, pair.down, 'down', it.key, place(it.doc, it.line), it.text, it.fp);
          out.push({ 組の番号: no, 機能: f, 上流の工程: pair.up, 下流の工程: pair.down, 上流の記載の件数: upChunk.length, 下流の記載の件数: downChunk.length });
        }
      }
    }
  }
  db.exec('COMMIT');
  return { 案の組の一覧: out, 案を出す組: out.length > 0 ? 'あり' : 'なし' };
}

// 組の記載の欄「場所」(「<フォルダの名前>/<相対パス> <行> 行」)が指すファイルを、組のフォルダの下の同じパスに写す。check-links.mjs は、組のフォルダを基準フォルダにして、根拠の引用を写しの行から探す。フォルダの名前は、3 つのフォルダの名前(basename)で決める
function copyCited(groupDir, items, roots) {
  const byName = new Map(roots.map((r) => [path.basename(path.resolve(r)), path.resolve(r)]));
  const done = new Set();
  for (const it of items) {
    // 写すファイルを探すため、場所の末尾の行番号を外し、ファイルのパスだけにする
    const m = /^(.*) [0-9]+ 行$/.exec(String(it.場所));
    if (!m || done.has(m[1])) continue;
    done.add(m[1]);
    // フォルダの名前から元の置き場を引くため、パスの最初の部分(フォルダの名前)と、残りの相対パスに分ける
    const [top, ...rest] = m[1].split('/');
    const root = byName.get(top);
    if (!root || rest.length === 0) continue;
    const from = path.join(root, ...rest);
    const to = path.join(groupDir, m[1]);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

function main() {
  const argv = process.argv.slice(2);
  const named = {};
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (['--docs', '--code', '--tests'].includes(argv[i]) && i + 1 < argv.length) named[argv[i]] = argv[++i];
    else args.push(argv[i]);
  }
  const roots = ['--docs', '--code', '--tests'].map((k) => named[k]);
  const someRoots = roots.some((x) => x !== undefined);
  const missingRoots = someRoots ? ['--docs', '--code', '--tests'].filter((k) => named[k] === undefined) : [];
  if (args.length !== 1 || missingRoots.length > 0) {
    console.error(args.length !== 1 ? '理由: 案の組を決めるスクリプトの引数が、"<一時フォルダのパス>" の 1 つでない' : `理由: --docs、--code、--tests の 3 つがそろっていない(足りない引数: ${missingRoots.join('、')})`);
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/find-unlinked-groups.mjs" "<一時フォルダのパス>" [--docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"] の形で、もう一度実行する');
    process.exit(2);
  }
  const db = openWork(args[0]);
  const r = findUnlinkedGroups(db);
  // 組の記載を組ごとのフォルダのファイルにし、step 5-5 の実行者がファイルを読むツールで読めるようにする。check-links.mjs が、組のフォルダを基準フォルダにして、先のファイル「組の記載.json」を読む
  const dir = path.join(args[0], '組の記載');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const memo = new Map();
  for (const g of r.案の組の一覧) {
    const view = groupView(g.組の番号, loadGroup(db, g.組の番号, memo));
    fs.mkdirSync(path.join(dir, String(g.組の番号)), { recursive: true });
    const shape = writeShaped('組の記載', path.join(dir, String(g.組の番号), '組の記載.json'), view);
    if (shape.length > 0) throw new LedgerError(1, `組の記載が形に合わない(${shape.join('、')})`, '作業中の spec.db の proposal_group の表の中身を確かめてから、もう一度実行する');
    if (someRoots) copyCited(path.join(dir, String(g.組の番号)), [...view.上流の記載, ...view.下流の記載], roots);
  }
  db.close();
  console.log(JSON.stringify(r));
}
if (isMain(import.meta.url)) guard(main);
