// 同じスキルの名前が、物の表と目的の流れで違うときのエラー文を返す。
// 物の表の名前(物.json の ja)は、工程の一覧と帯に出る。目的の流れの名前(skill-catalog.json の folders の ja)は、「流れ」と「関連するスキル」に出る。
export function checkSkillNames(items, skills) {
  const flowName = new Map(skills.map((s) => [s.name, s.ja]));
  return items
    .filter((it) => it.kind === "スキル" && flowName.has(it.id) && flowName.get(it.id) !== it.ja)
    .map((it) => `スキル ${it.id} の名前が 2 つあります。物の表(物.json)では「${it.ja}」、目的の流れ(skill-catalog.json)では「${flowName.get(it.id)}」です。物の表の名前にそろえてください。`);
}
