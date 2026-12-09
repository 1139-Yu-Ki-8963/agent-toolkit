fetch('data/members.json')
  .then(function (r) { return r.json(); })
  .then(function (rows) { document.body.textContent = rows.length; });
