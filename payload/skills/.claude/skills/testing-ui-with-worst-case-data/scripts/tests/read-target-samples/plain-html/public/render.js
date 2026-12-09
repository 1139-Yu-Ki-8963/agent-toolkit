const COLUMN_LABELS = ['名前', 'メール'];
const rows = window.MEMBER_ROWS;
document.getElementById('list').textContent = COLUMN_LABELS.join(',') + rows.length;
