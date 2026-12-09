var list = document.getElementById('list');
window.MEMBERS.forEach(function (m) { var li = document.createElement('li'); li.textContent = m.name + ' ' + m.role; list.appendChild(li); });
