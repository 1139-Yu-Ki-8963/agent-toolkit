export function render(items) { document.body.textContent = items.map(i => i.title).join(','); }
