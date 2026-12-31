var VIEWS=['state','scn','cover','tmp','gaps','findings','read','flows','record','guide'];
function rows(){return Array.prototype.slice.call(document.querySelectorAll('.scn-row'));}
function setOpen(row,open){
 var f=document.getElementById('flow-'+row.dataset.sc);if(!f)return;
 row.setAttribute('aria-expanded',String(open));f.hidden=!open;
}
function toggle(row){setOpen(row,row.getAttribute('aria-expanded')!=='true');}
function show(){
 var h=decodeURIComponent(location.hash.slice(1)),v='scn',target=null,m;
 if(VIEWS.indexOf(h)>=0)v=h;
 else if(/^sc-\d+$/i.test(h)){v='scn';target=h.toUpperCase();}
 else if(/^指摘-\d+$/.test(h)){v='findings';target=h;}
 document.querySelectorAll('.view').forEach(function(e){e.hidden=e.id!==v;});
 document.querySelectorAll('.side .item').forEach(function(a){var on=a.dataset.v===v;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(v==='scn'&&target){var r=rows().filter(function(x){return x.dataset.sc===target;})[0];if(r){document.querySelectorAll('.fsel').forEach(function(x){x.value='';});setK('');var g=r.closest('details.bgrp');if(g)g.open=true;var gd=r.closest('details.dgrp');if(gd)gd.open=true;setOpen(r,true);r.scrollIntoView();}}
 else if(v==='findings'&&target){var d=document.getElementById(target);if(d){d.open=true;d.scrollIntoView();}}
 else window.scrollTo(0,0);
 var side=document.querySelector('.side');side.classList.remove('open');var b=side.querySelector('.tocbtn');if(b)b.setAttribute('aria-expanded','false');
}
function curK(){var b=document.querySelector('.kbtn[aria-pressed="true"]');return b?b.dataset.k:'';}
function setK(k){
 document.querySelectorAll('.kbtn').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.k===k));});
 filt();
}
function filt(){
 var d=document.querySelector('.f-dom'),dv=d?d.value:'',bf=document.querySelector('.f-biz'),bv=bf?bf.value:'';
 var kv=curK(),sf=document.querySelector('.f-src'),sv=sf?sf.value:'';
 rows().forEach(function(r){var off=(kv!==''&&r.dataset.k!==kv)||(sv!==''&&r.dataset.src!==sv);r.hidden=off;var f=document.getElementById('flow-'+r.dataset.sc);if(f)f.hidden=off||r.getAttribute('aria-expanded')!=='true';});
 document.querySelectorAll('.f-biz option[data-dom]').forEach(function(o){var off=dv!==''&&o.dataset.dom!==dv;o.hidden=off;o.disabled=off;});
 if(bv&&dv){var o=document.querySelector('.f-biz option[value="'+bv+'"]');if(o&&o.dataset.dom!==dv){bv='';document.querySelectorAll('.f-biz').forEach(function(x){x.value='';});}}
 document.querySelectorAll('details.grp').forEach(function(g){
  var off=false;
  if(g.dataset.loose)off=dv!==''||bv!=='';
  else if(g.classList.contains('dgrp'))off=(dv!==''&&g.dataset.dom!==dv)||(bv!==''&&g.querySelector('.bgrp[data-biz="'+bv+'"]')===null);
  else off=(dv!==''&&g.dataset.dom!==dv)||(bv!==''&&g.dataset.biz!==bv);
  if(!off&&!g.classList.contains('dgrp')&&g.querySelector('.scn-row')&&!g.querySelector('.scn-row:not([hidden])'))off=true;
  g.hidden=off;
 });
 document.querySelectorAll('details.dgrp').forEach(function(g){if(!g.hidden&&g.querySelector('.scn-row')&&!g.querySelector('.scn-row:not([hidden])'))g.hidden=true;});
 document.querySelectorAll('.cond-card').forEach(function(c){c.hidden=(dv!==''&&c.dataset.dom!==dv)||(bv!==''&&c.dataset.biz!==bv);});
}
document.addEventListener('change',function(e){
 var t=e.target;if(!t.classList||!t.classList.contains('fsel'))return;
 var c=t.classList.contains('f-dom')?'.f-dom':t.classList.contains('f-biz')?'.f-biz':'.f-src';
 document.querySelectorAll(c).forEach(function(x){x.value=t.value;});
 if(c==='.f-dom'){document.querySelectorAll('.f-biz').forEach(function(x){x.value='';});}
 filt();
});
document.addEventListener('click',function(e){
 if(!e.target.closest)return;
 var b=e.target.closest('.tocbtn');if(b){var n=b.closest('.side');n.classList.toggle('open');b.setAttribute('aria-expanded',n.classList.contains('open')?'true':'false');return;}
 var kb=e.target.closest('.kbtn');if(kb){setK(kb.dataset.k);return;}
 var r=e.target.closest('.scn-row');if(r&&!e.target.closest('a')){toggle(r);}
});
document.addEventListener('keydown',function(e){
 var r=e.target.closest&&e.target.closest('.scn-row');
 if(r&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggle(r);}
});
window.addEventListener('hashchange',show);filt();show();