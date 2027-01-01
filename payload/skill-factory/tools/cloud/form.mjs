#!/usr/bin/env node
// 目的: 新しいスキルを、記入用紙からスキル管理 DB に登録し、DB が書き出した SKILL.md とほかのファイルを渡す。スキルのファイルを、手で書く道はない。
// 使い方: node tools/cloud/form.mjs <作業フォルダ> <スキルを置くフォルダ>
//   1 回目に動かすと、<作業フォルダ>/用紙-1.jsonc ができる。空欄を埋めて同じコマンドを動かすたびに、DB が確かめて、次の用紙か、直す空欄を出す。
//   登録できると、<スキルを置くフォルダ>/<スキルの名前>/ に書き出し、用紙を docs/design/skills/記入用紙/<スキルの名前>/ に残す。取り込みと公開は、この用紙をもう一度登録して確かめる(register-db.mjs)。
//   中身を直すときは、スキルのファイルでなく、残した用紙を直して、<作業フォルダ> をその用紙のフォルダにして、同じコマンドを動かす。
// 終了コード: 0 は次の用紙を出したか、登録できた。1 は DB が断った(直す空欄を出す)。2 は道具が動かない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOME_REPO, KEEP_IN_DB } from './setup.mjs';
import { FORMS, isForm, runForms, runKept } from './register-db.mjs';

// 作る作業の記録。書き直しても残す
const RECORDS = new Set(['tests', '構成の案.md', '依頼の一覧.md']);
const stop = (why, next) => { console.error(`理由: ${why}\nユーザーが次にすること: ${next}`); process.exitCode = 2; };
const [work, to, ...rest] = process.argv.slice(2).map((p) => path.resolve(p));
if (!to || rest.length) stop('引数が、作業フォルダとスキルを置くフォルダの 2 つでない', '2 つのフォルダを渡して、もう一度実行する。');
else {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-form-'));
  try {
    fs.mkdirSync(work, { recursive: true });
    const state = path.join(work, '状態.json');
    // 残した用紙から直すときは、状態がない。1 回目の用紙から順に、全部を確かめ直す
    const forms = fs.readdirSync(work).some((f) => /^用紙-[123]\.jsonc$/.test(f));
    if (fs.existsSync(state)) fs.writeFileSync(state, JSON.stringify({ ...JSON.parse(fs.readFileSync(state, 'utf8')), done: false }));
    const r = forms && !fs.existsSync(state) ? await runKept(work, temp) : await runForms(work, temp);
    console.log(r.text.replace(/^登録した。.*$/m, '登録した。'));
    const name = r.out && fs.readdirSync(r.out).find((n) => n !== '共通' && fs.existsSync(path.join(r.out, n, 'SKILL.md')));
    if (name) {
      const made = path.join(to, name); if (fs.existsSync(made)) for (const f of fs.readdirSync(made)) if (!RECORDS.has(f)) fs.rmSync(path.join(made, f), { recursive: true, force: true });
      fs.cpSync(path.join(r.out, name), made, { recursive: true });
      const keep = path.join(HOME_REPO, FORMS, name);
      if (keep !== work) { fs.rmSync(keep, { recursive: true, force: true }); fs.mkdirSync(keep, { recursive: true }); for (const f of fs.readdirSync(work).filter(isForm)) fs.copyFileSync(path.join(work, f), path.join(keep, f)); }
      else for (const f of fs.readdirSync(work).filter((n) => ['状態.json', '記録.jsonl'].includes(n) || /^用紙-3\.旧\d+\.jsonc$/.test(n))) fs.rmSync(path.join(work, f));
      // 配る版だけが、使う人の DB にも残す
      if (KEEP_IN_DB) console.log(await (await import('./keep-in-db.mjs')).keepInDb(name, keep));
      console.log(`スキルのフォルダ: ${made}\n用紙のフォルダ: ${keep}`);
    }
    process.exitCode = r.status === 0 ? 0 : r.status === 1 ? 1 : 2;
  } catch (e) { stop(`記入用紙の道具が動かない(${e.message})`, '先に node tools/cloud/setup.mjs を流してから、もう一度実行する。'); } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
