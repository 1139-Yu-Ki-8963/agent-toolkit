// 版の登録が通る、小さな「新」のスキル。
import crypto from 'node:crypto';
export const S = 'summarizing-page-layout';
export const file = (db, path, body = path) => {
  const h = crypto.createHash('sha256').update(body).digest('hex');
  db.prepare('INSERT OR IGNORE INTO content(hash,size,body) VALUES(?,?,?)').run(h, Buffer.byteLength(body), Buffer.from(body));
  db.prepare('INSERT INTO component(name,owner_skill,hash) VALUES(?,?,?)').run(`${S}/${path}`, S, h);
  db.prepare("INSERT INTO skill_file(skill,path,source,component) VALUES(?,?,'部品',?)").run(S, path, `${S}/${path}`);
};
export const base = (db) => {
  const x = (s) => db.exec(s.replaceAll('$S', S));
  x(`INSERT INTO skill(name,form,title,description,purpose) VALUES('$S','phase と step','画面の直し','画面の崩れを直す。発動する場面は、直しを頼まれたとき。発動しない場面は、相談。','目的')`);
  for (const [k, n, nm] of [['prep', 1, '全スキル共通の決まりの読み込み'], ['ask', 2, '依頼の読み取り'], ['end', 3, '最終出力の確認とユーザーへの完了の報告']]) x(`INSERT INTO phase(skill,phase_key,seq,name) VALUES('$S','${k}',${n},'${nm}')`);
  x(`INSERT INTO step(skill,step_key,phase_key,seq,name,kind) VALUES('$S','s1','prep',1,'画面の崩れの決まりを読む','固定'),('$S','s2','ask',1,'依頼を読み取る','固定'),('$S','s3','end',1,'完了を報告する','固定')`);
  // どの step も、働きの行(狙い、動作、対象)を持つ。対象の語は、ほかのスキルと重ならない物にする。名前が決まっている step 2-1 は、共通の step を使わない理由の行も持つ
  for (const [k, purpose, action, target] of [['s1', '画面の崩れの決まりが分かっている', '読み取る', '画面の崩れの決まり'], ['s2', '直す画面が決まっている', '読み取る', '崩れた画面の依頼'], ['s3', 'ユーザーが崩れの直しの完了を知っている', '知らせる', '崩れの直しの完了']]) {
    db.prepare('INSERT INTO target_word(target) VALUES(?)').run(target); db.prepare('INSERT INTO step_work(skill,step_key,purpose,action,target) VALUES(?,?,?,?,?)').run(S, k, purpose, action, target);
  }
  x(`INSERT INTO step_line(skill,step_key,seq,kind,text) VALUES('$S','s1',1,'文','決まりの文書を全文読む。'),('$S','s2',1,'文','依頼の文を読む。'),('$S','s3',1,'文','完了の報告を出す。')`);
  x(`INSERT INTO dup_reason(skill,step_key,kind,reason) VALUES('$S','s2','名前','この小さいスキルは、共通の step を持たない')`);
  x(`INSERT INTO skill_bullet(skill,section,seq,text) VALUES('$S','できないこと',1,'扱わない依頼: 相談'),('$S','できないこと',2,'扱えない入力: 画像')`);
  x(`INSERT INTO skill_text(skill,section,seq,kind,text) VALUES('$S','使い方の例',1,'文','依頼の文の例: 画面を直して')`);
  x(`INSERT INTO skill_input(skill,seq,name,kind,required,how,fallback) VALUES('$S',1,'画面のパス','ユーザーのチャット入力',1,'依頼の文','聞く')`);
  x(`INSERT INTO skill_output(skill,seq,name,kind,kind_detail,how,zero_ok) VALUES('$S',1,'完了の報告','チャットへの表示','ユーザーへの完了の報告','表示',0)`);
  for (const p of ['SKILL.md', 'assets/合格の条件.md', 'assets/guide/構成.md']) x(`INSERT INTO skill_file(skill,path,source) VALUES('$S','${p}','組み立て')`);
  x(`INSERT INTO skill_file(skill,path,source) VALUES('$S','guide.html','ほかのスクリプトが作る')`);
  // 最終出力の確かめは、共有のプログラムと決まりの 2 つ(前の形の check-final-outputs.mjs は、旧から取り込んだスキルだけが数える)。見本は、見本の表に 1 行を持つ
  file(db, 'scripts/shared/確かめる.mjs'); file(db, 'scripts/shared/まとめ.sql/最終出力.sql'); file(db, 'scripts/tests/確かめる.test.mjs'); file(db, 'references/全スキル共通の決まり.md'); file(db, 'samples/report.html');
  x(`INSERT INTO skill_sample(skill,seq,path,point,look,shown,output_name) VALUES('$S',1,'samples/report.html','崩れの直しの結果が分かること','報告の 1 行目','直した件の数','完了の報告')`);
  x(`INSERT INTO skill_role(skill,verb,one_per_target,target) VALUES('$S','summarizing',0,'画面の崩れ')`);
  x(`INSERT INTO purpose(skill,who,can,main_output,main_input) VALUES('$S','画面を直す人','崩れを修正できる','完了の報告','画面のパス')`);
  x(`INSERT INTO output_step(skill,output,step_key,changes_existing) VALUES('$S','完了の報告','s3',0)`);
  x(`INSERT INTO input_use(skill,input,step_key) VALUES('$S','画面のパス','s2')`);
  x(`INSERT INTO scene(skill,seq,says) VALUES('$S',1,'画面を直して')`);
  x(`INSERT INTO not_scene(skill,seq,ask,why) VALUES('$S',1,'相談','相手がない')`);
  x(`INSERT INTO step_role(skill,step_key,role) VALUES('$S','s1','準備'),('$S','s2','準備')`);
  finish(db);
};
export const scans = (db, hash) => db.prepare("INSERT INTO scan_run(skill,content_hash,tool,ran_at) SELECT ?,?,name,'2026-12-28-2330' FROM scan_tool WHERE side <> '検査'").run(S, hash);
let n = 0;
export const version = (db) => { const h = (++n).toString(16).padStart(12, '0'); scans(db, h); db.prepare("INSERT INTO skill_version(skill,version,content_hash,made_at,reason) SELECT ?, coalesce(max(version),0)+1, ?, '2026-12-28-2330', '試し' FROM skill_version WHERE skill=?").run(S, h, S); };
export const finish = (db) => {
  db.exec("UPDATE component SET purpose='確かめる' WHERE owner_skill = '" + S + "'");
  db.exec("INSERT INTO component_head(component,purpose,args,reads,writes,exits) SELECT name,'確かめる','なし','なし','なし','0' FROM component WHERE name GLOB '*.mjs' AND owner_skill = 'summarizing-page-layout'");
  db.exec(`UPDATE skill SET purpose=(SELECT line FROM purpose_line WHERE skill='${S}'), description=(SELECT line FROM description_line WHERE skill='${S}') WHERE name='${S}'`);
};
