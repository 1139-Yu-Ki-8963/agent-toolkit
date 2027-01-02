// 目的: 登録できたスキルを、使う人が選んだ DB に残す。form.mjs が呼ぶ。
//   DB のファイルは、設定ファイル ~/.config/skill-factory/設定.json(環境変数 SKILL_FACTORY_CONFIG で替えられる)の欄 db で選ぶ。設定がなければ ~/.local/share/skill-factory/skills.db を新しく作る。
//   ほかの表を持つ DB も選べる。その表と行は変えない。
//   同じ名前のスキルが DB にあるときは、DB の写しの中で、残した登録データの全部から作り直し、全部を登録できたときだけ、元の DB と入れ替える。
// 使い方(内側): <決まった版の node> keep-in-db.mjs has <DB> <スキル>、keep-in-db.mjs clear <元の DB> <写しの DB>
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DB_NODE, HOME_REPO } from './setup.mjs';

const SELF = fileURLToPath(import.meta.url);
const OURS = ['書き出し', '配る書き出し', '保存用', '下書き', '旧'];

export function dbPath() {
  const config = process.env.SKILL_FACTORY_CONFIG ?? path.join(os.homedir(), '.config/skill-factory/設定.json');
  const db = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')).db : null;
  return db ? path.resolve(path.dirname(config), db) : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'skill-factory/skills.db');
}

function inner(...args) {
  const r = spawnSync(DB_NODE, ['--no-warnings', SELF, ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`DB を読めない: ${(r.stderr || String(r.error)).trim().slice(0, 500)}`);
  return r.stdout.trim();
}

// DB のファイルと、まだ移していない書き込みの、中身の値。写してから入れ替えるまでに、ほかのアプリが書いたかを見る
const stateOf = (db) => ['', '-wal'].map((end) => (fs.existsSync(db + end) ? crypto.createHash('sha256').update(fs.readFileSync(db + end)).digest('hex') : '')).join();

// 登録データは写しを使い、残した登録データのフォルダには、途中の記録を書かない
async function add(db, forms, temp) {
  const { COMMAND, isForm, runKept } = await import('./register-db.mjs');
  const work = fs.mkdtempSync(path.join(temp, '登録データ-')); const config = path.join(temp, '設定.json');
  for (const f of fs.readdirSync(forms).filter(isForm)) fs.copyFileSync(path.join(forms, f), path.join(work, f));
  fs.writeFileSync(config, JSON.stringify({ db }));
  const r = await runKept(work, temp, COMMAND, { SKILL_FACTORY_CONFIG: config });
  if (inner('has', db, path.basename(forms)) !== 'ある') throw new Error(`${path.basename(forms)} を DB(${db})に残せない: ${r.text.slice(-800)}`);
}

export async function keepInDb(name, forms) {
  const db = dbPath(); const home = path.dirname(db); fs.mkdirSync(home, { recursive: true });
  const temp = fs.mkdtempSync(path.join(home, '.登録中-'));
  try {
    if (!fs.existsSync(db) || inner('has', db, name) !== 'ある') await add(db, forms, temp);
    else {
      const next = path.join(temp, '新'); fs.mkdirSync(next); const copy = path.join(next, path.basename(db));
      const had = inner('clear', db, copy).split('\n').filter(Boolean); const was = stateOf(db); const at = path.dirname(forms);
      const lost = had.filter((n) => !fs.existsSync(path.join(at, n)));
      if (lost.length) throw new Error(`DB にあるスキルの登録データがないので、作り直せない。DB は変えていない: ${lost.join('、')}`);
      for (const n of had) await add(copy, path.join(at, n), temp);
      if (stateOf(db) !== was) throw new Error('登録している間に、ほかのアプリが DB を変えた。DB は変えていない。もう一度実行する');
      for (const d of OURS) { fs.rmSync(path.join(home, d), { recursive: true, force: true }); if (fs.existsSync(path.join(next, d))) fs.renameSync(path.join(next, d), path.join(home, d)); }
      for (const end of ['-wal', '-shm']) fs.rmSync(db + end, { force: true });
      fs.renameSync(copy, db);
    }
    return `登録した DB: ${db}`;
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) {
  const { DatabaseSync } = await import('node:sqlite'); const [what, file, other] = process.argv.slice(2);
  const db = new DatabaseSync(file, { enableForeignKeyConstraints: false });
  const has = (d, n) => d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
  if (what === 'has') console.log(has(db, 'sf_meta') && db.prepare('SELECT 1 FROM skill WHERE name = ?').get(other) ? 'ある' : 'ない');
  else {
    const names = db.prepare('SELECT name FROM skill ORDER BY name').all().map((r) => r.name);
    db.prepare('VACUUM INTO ?').run(other);
    // この設計の表、ビュー、索引、トリガーの名前は、空の DB を作って読む
    process.env.SKILL_EXTENSION = path.join(HOME_REPO, 'docs/design/skills/新しいskillファクトリー/試し/登録データの拡張.mjs');
    const { openDb } = await import(pathToFileURL(path.join(HOME_REPO, 'docs/design/skills/スキルをDBで組み立てる設計/確かめ/lib.mjs')).href);
    const ours = openDb().prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all();
    const copy = new DatabaseSync(other, { enableForeignKeyConstraints: false });
    for (const type of ['trigger', 'view', 'table']) for (const o of ours) if (o.type === type) copy.exec(`DROP ${type} IF EXISTS "${o.name}"`);
    copy.close(); console.log(names.join('\n'));
  }
  db.close();
}
