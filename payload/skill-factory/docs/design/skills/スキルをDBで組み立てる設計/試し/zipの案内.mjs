// 目的: zip ごとの案内の HTML を、DB のデータ(ビュー bundle_guide_data)とひな形(共通のひな形/案内.tmpl)と共通の CSS だけから作る。作った記録を、表 bundle_guide_build に書く。
// 引数: なし(部品として読み込む)
// 読むもの: DB、共通のひな形/案内.tmpl、共通の CSS(環境変数 SKILL_OUTPUT_CSS、環境変数 GUIDE_GENERATOR の隣の assets/、同梱の写しの順に、最初にある物)
// 書くもの: 渡された DB の表 bundle_guide_build(recordBundleGuides だけ)
// 終了コード: なし
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const TEMPLATE = path.join(HERE, '共通のひな形', '案内.tmpl');
export const bundleGuideName = (bundle) => `${bundle}.案内.html`;
function cssFile() {
  const env = process.env; const list = [env.SKILL_OUTPUT_CSS, env.GUIDE_GENERATOR && path.join(path.dirname(env.GUIDE_GENERATOR), '..', 'assets', 'skill-output.css'), path.join(HERE, '..', '..', '新しいskillファクトリー', '同梱', 'generating-skill-guide', 'assets', 'skill-output.css')];
  const f = list.find((x) => x && fs.existsSync(x)); if (!f) throw new Error('zip の案内に使う共通の CSS がない。環境変数 SKILL_OUTPUT_CSS で、skill-output.css の場所を渡してください。'); return f;
}
const parts = () => [fs.readFileSync(TEMPLATE, 'utf8'), fs.readFileSync(cssFile(), 'utf8')];
// ひな形の版。案内.tmpl と、この部品と、共通の CSS の中身の値
export const bundleGuideVersion = () => { const h = crypto.createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))); for (const p of parts()) h.update('\0').update(p); return h.digest('hex').slice(0, 12); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// data は、ビュー bundle_guide_data の列 data の字
export function bundleGuideHtml(data) {
  const d = JSON.parse(data); const [tmpl, css] = parts();
  const card = (s, no) => `<li class="skill">${no ? `<span class="no">${no}</span>` : ''}<div class="body"><h3>${esc(s.題名 ?? s.名前)}</h3><p class="name">${esc(s.名前)}</p><p>${esc(s.目的)}</p><ul class="marks">${Object.entries(s.マーク).map(([k, v]) => `<li${v === '確認済み' ? ' class="ok"' : ''}>${esc(k)}: ${esc(v)}</li>`).join('')}</ul></div></li>`;
  const flow = d.スキル.filter((s) => s.順 !== null); const deps = d.スキル.filter((s) => s.順 === null);
  const v = { CSS: css, zip: esc(d.zip), 目的: esc(d.目的), 本数: d.スキル.length, 流れ: flow.map((s, i) => card(s, i + 1)).join('\n'),
    依存: deps.length ? `<h2>上のスキルが使うスキル</h2>\n<ul>\n${deps.map((s) => card(s)).join('\n')}\n</ul>` : '' };
  return tmpl.replace(/\{\{([^{}]+)\}\}/g, (m, k) => { if (!(k in v)) throw new Error(`zip の案内のひな形に、知らない穴がある: ${m}`); return v[k]; });
}
export const bundleGuideData = (db, bundle) => db.prepare('SELECT data FROM bundle_guide_data WHERE bundle = ?').get(bundle).data;
// 全部の zip の案内を作り直して、作った記録を入れ替える
export function recordBundleGuides(db, at) {
  if (!db.prepare('SELECT 1 FROM bundle LIMIT 1').get()) return; /* まとめ(zip)が 1 つもなければ、案内も 0 件。大きいビューを読み解かない */ const list = db.prepare('SELECT bundle, data FROM bundle_guide_data ORDER BY bundle').all(); if (!list.length) return;
  const version = bundleGuideVersion(); db.exec('DELETE FROM bundle_guide_build'); const ins = db.prepare('INSERT INTO bundle_guide_build(bundle, data, template_version, made_at, html) VALUES(?,?,?,?,?)');
  for (const b of list) ins.run(b.bundle, b.data, version, at, Buffer.from(bundleGuideHtml(b.data)));
}
