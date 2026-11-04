const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=n=>Number(n).toLocaleString('ru-RU');
const C=BOMCORE;const jobs=[];let cur=null,page=0,busy=false;
/* theme & prefs */
const store=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
const setTheme=d=>{document.body.classList.toggle('dark',d);$('theme').textContent=d?'Светлая тема':'Тёмная тема';store('bomRepairTheme',d?'dark':'light')};
setTheme(store('bomRepairTheme')==='dark');$('theme').onclick=()=>setTheme(!document.body.classList.contains('dark'));
for(const id of['auto','autolog']){const v=store('bomRepair_'+id);if(v!==null)$(id).checked=v==='1';$(id).onchange=()=>store('bomRepair_'+id,$(id).checked?'1':'0')}
for(const[k,v]of Object.entries(C.TYPES))$('fType').insertAdjacentHTML('beforeend','<option value="'+k+'">'+esc(v)+'</option>');
/* files */
$('drop').onclick=()=>$('file').click();$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('file').click()}};
$('file').onchange=e=>{addFiles([...e.target.files]);e.target.value=''};
let dd=0;const hasFiles=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files');
addEventListener('dragenter',e=>{if(!hasFiles(e))return;e.preventDefault();dd++;$('overlay').classList.add('over')});
addEventListener('dragover',e=>{if(hasFiles(e)){e.preventDefault();e.dataTransfer.dropEffect='copy'}});
addEventListener('dragleave',e=>{if(!hasFiles(e))return;dd=Math.max(0,dd-1);if(!dd)$('overlay').classList.remove('over')});
addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();dd=0;$('overlay').classList.remove('over');addFiles([...e.dataTransfer.files].filter(f=>/\.html?$/i.test(f.name)))});
function log(j,msg,cls){const t=new Date().toLocaleTimeString('ru-RU');j.log.push({t,msg,cls});if(j===cur)renderLog()}
function addFiles(fs){if(!fs.length)return;for(const f of fs){const j={file:f,name:f.name,status:'в очереди',st:'',log:[],fixes:[],strings:[],blocks:[]};jobs.push(j)}renderFiles();if(!cur)select(jobs[jobs.length-fs.length]);queue()}
async function queue(){if(busy)return;busy=true;try{for(const j of jobs){if(j.state)continue;j.state='analyzing';await analyze(j);if($('auto').checked&&j.needsFix){await repair(j);if(j.out)autoDownload(j)}renderFiles()}}finally{busy=false;renderAll()}}
function renderFiles(){$('files').tBodies[0].innerHTML=jobs.map((j,i)=>'<tr data-i="'+i+'" class="'+(j===cur?'sel':'')+'"><td>'+esc(j.name)+'<br><span class="small">'+fmt(j.file.size)+' байт'+(j.encLabel?' · '+esc(j.encLabel):'')+'</span></td><td class="'+j.st+'">'+esc(j.status)+'</td></tr>').join('')||'<tr><td colspan="2" class="small">Файлы не выбраны.</td></tr>';
 [...$('files').tBodies[0].rows].forEach(r=>r.onclick=()=>select(jobs[+r.dataset.i]))}
function select(j){cur=j;page=0;renderFiles();renderAll()}
/* analysis */
async function analyze(j){
 j.status='анализ…';renderFiles();log(j,'Открыт файл '+j.name+' ('+fmt(j.file.size)+' байт)');
 const bytes=new Uint8Array(await j.file.arrayBuffer());j.bytes=bytes;
 const E=C.detectEncoding(bytes);j.enc=E;j.encLabel=E.label;log(j,'Кодировка: '+E.label,E.legacy?'warn':'');
 let text;try{text=new TextDecoder(E.enc,{fatal:!E.legacy}).decode(bytes.subarray(E.bom))}catch(e){text=new TextDecoder(E.enc).decode(bytes.subarray(E.bom));log(j,'Ошибка декодирования '+E.enc+' — часть символов заменена на U+FFFD','warn')}
 const meta=(text.slice(0,4096).match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)||[])[1];
 if(meta){const m=meta.toLowerCase().replace('utf8','utf-8');const e=E.enc.replace(/^utf-16(le|be)$/,'utf-16');const same=m===e||(m==='utf-8'&&E.enc==='utf-8');const ascii=!/[^\x00-\x7F]/.test(text);log(j,'meta charset: '+meta+(same?' — совпадает':' — не совпадает с фактической кодировкой '+E.enc+(E.bom?' (BOM имеет приоритет — браузер прочитает правильно)':ascii?' (HTML содержит только ASCII — на отображение не влияет)':'; браузер может показать текст неверно')),same||ascii||E.bom?'':'warn')}
 else log(j,'meta charset не указан — браузер определит кодировку сам'+(E.bom?' по BOM':'; без BOM возможны ошибки отображения кириллицы'),E.bom?'':'warn');
 const crlf=(text.match(/\r\n/g)||[]).length,lf=(text.match(/\n/g)||[]).length-crlf;log(j,'Переводы строк: CRLF — '+fmt(crlf)+', LF — '+fmt(lf)+' (не изменяются)');
 if(!/DipTrace_BOM_|DipTrace BOM/.test(text))log(j,'Файл не похож на HTML BOM DipTrace — проверка продолжается','warn');
 const re=/(var\s+([A-Za-z_$][\w$]*)\s*=\s*")([A-Za-z0-9+\/=]{200,})(")/g;let m;j.blocks=[];
 while((m=re.exec(text)))j.blocks.push({name:m[2],prefix:m[1],b64:m[3]});
 if(!j.blocks.length){j.status='данные не найдены';j.st='bad';log(j,'Блок var … = "Base64" не найден — это не интерактивный BOM DipTrace или файл обрезан','bad');renderAll();return}
 for(const b of j.blocks){b.text=LZString.decompressFromBase64(b.b64);
  if(b.text==null||b.text===''){b.err='распаковка не удалась';log(j,b.name+': распаковка LZString не удалась — данные обрезаны или повреждены, нужен повторный экспорт','bad');continue}
  log(j,b.name+': Base64 '+fmt(b.b64.length)+' симв. → JSON '+fmt(b.text.length)+' симв.');
  const ti=C.textIssues(b.text);
  if(ti.fffd)log(j,b.name+': символов замены U+FFFD — '+ti.fffd+'. Текст был повреждён ещё при экспорте; восстановить исходные символы нельзя','warn');
  if(ti.lone)log(j,b.name+': одиночных суррогатов UTF-16 — '+ti.lone,'warn');
  if(ti.mojibake>=3)log(j,b.name+': найдено '+ti.mojibake+' признаков «кракозябры» (UTF-8, прочитанный как Windows-1251/1252)','warn');
  if(!ti.fffd&&!ti.lone&&ti.mojibake<3)log(j,b.name+': проблем с кодировкой в данных не найдено','ok');
  try{b.obj=JSON.parse(b.text);log(j,b.name+': JSON корректен','ok')}catch(e){b.err=e.message;log(j,b.name+': ошибка JSON — '+e.message,'bad')}}
 const md=j.blocks.find(b=>b.obj&&b.obj.metadata);if(md)log(j,'Плата: '+md.obj.metadata.board_name+'; вариант: '+md.obj.metadata.variant);
 j.text=text;j.needsFix=j.blocks.some(b=>b.err&&b.text);
 if(j.blocks.some(b=>b.err&&!b.text)){j.status='данные повреждены';j.st='bad'}
 else if(j.needsFix){j.status='найдена ошибка';j.st='warn'}else{j.status='ошибок нет';j.st='ok'}
 renderAll()}
/* repair */
async function repair(j){
 const q=document.querySelector('input[name=q]:checked').value;j.fixes=[];j.strings=[];j.out=null;j.repairedText=null;
 j.status='исправление…';renderFiles();$('prog').style.display=j===cur?'':'none';
 const parts=[];let pos=0;const enc=j.enc.enc;let fatal=false;
 for(const b of j.blocks){
  if(!b.text){fatal=true;continue}
  if(!b.err&&q==='keep'){log(j,b.name+': ошибок нет, блок не изменён');continue}
  const r=await C.repairJSON(b.text,q,f=>{if(j===cur)$('prog').value=f});
  if(!r.fixes.length){log(j,b.name+': изменений не требуется');continue}
  let obj;try{obj=JSON.parse(r.text)}catch(e){log(j,b.name+': после исправления JSON всё ещё некорректен — '+e.message,'bad');fatal=true;continue}
  if(b.name==='bin'&&!(obj.metadata&&Array.isArray(obj.components))){log(j,'bin: нет разделов metadata/components','bad');fatal=true;continue}
  const nb=LZString.compressToBase64(r.text);
  if(LZString.decompressFromBase64(nb)!==r.text){log(j,b.name+': контроль обратной упаковки не пройден','bad');fatal=true;continue}
  /* byte-level splice: locate prefix+b64 in raw bytes */
  const needle=C.asciiBytes(b.prefix+b.b64.slice(0,64),enc);const at=C.findBytes(j.bytes,needle,pos);
  const unit=enc.startsWith('utf-16')?2:1;
  if(at<0){log(j,b.name+': не удалось найти блок в байтах файла','bad');fatal=true;continue}
  const s=at+b.prefix.length*unit,e=s+b.b64.length*unit;
  parts.push(j.bytes.subarray(pos,s),C.asciiBytes(nb,enc));pos=e;
  for(const f of r.fixes){const st=r.strings[f.str];const c=C.context(b.text,st?st.start+1:f.pos);let val='';try{val=JSON.parse(st.fixed)}catch(x){val=st?st.fixed:''}
   j.fixes.push({n:j.fixes.length+1,blk:b.name,...c,type:f.type,pos:f.pos,from:f.from,to:f.to,raw:st?st.raw:'',val,ctx:b.text.slice(Math.max(0,f.pos-28),f.pos),ctxA:b.text.slice(f.pos+f.from.length,f.pos+f.from.length+28)})}
  for(const st of r.strings){let val;try{val=JSON.parse(st.fixed)}catch(x){val=st.fixed}j.strings.push({...C.context(b.text,st.start),raw:st.raw,val,n:st.fixes})}
  if(b.name==='bin')j.repairedText=r.text;
  log(j,b.name+': исправлено мест — '+r.fixes.length+' в '+r.strings.length+' строках; JSON.parse и обратная упаковка пройдены'+(obj.components?'; компонентов: '+obj.components.length:''),'ok');
  for(const f of j.fixes.filter(x=>x.blk===b.name))log(j,'  #'+f.n+' ['+f.where+(f.refdes?' '+f.refdes:'')+(f.key?' .'+f.key:'')+'] поз. '+fmt(f.pos)+': '+C.TYPES[f.type]+': '+f.from+' → '+f.to+'  ⇒  '+f.val)}
 $('prog').style.display='none';
 if(fatal){j.status='не исправлено';j.st='bad';log(j,'Исправление не завершено — файл не сформирован','bad');renderAll();return}
 if(!j.fixes.length){j.status='исправлять нечего';j.st='ok';renderAll();return}
 parts.push(j.bytes.subarray(pos));j.out=new Blob(parts,{type:'text/html'});
 const changed=j.out.size-j.bytes.length;
 log(j,'Сформирован файл '+outName(j)+': '+fmt(j.out.size)+' байт ('+(changed>=0?'+':'')+fmt(changed)+'); вне блока данных байты не изменены, кодировка '+j.enc.label+' сохранена','ok');
 j.status='исправлено: '+j.fixes.length;j.st='ok';renderAll()}
const base=j=>j.name.replace(/\.[^.]+$/,'');const outName=j=>base(j)+'-fixed.html';
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},3000)}
function autoDownload(j){download(j.out,outName(j));log(j,'Файл '+outName(j)+' отправлен на скачивание автоматически','ok');if($('autolog').checked)setTimeout(()=>download(csvBlob(j),base(j)+'-repair-log.csv'),400)}
/* CSV ; UTF-8 BOM */
const cq=v=>{v=String(v??'');return /[;"\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
function csvBlob(j){const h=['№','Блок','Где','RefDes','Поле','Тип','Позиция','Было','Стало','Строка до','Значение после'];
 const rows=j.fixes.map(f=>[f.n,f.blk,f.where,f.refdes,f.key,C.TYPES[f.type],f.pos,f.from,f.to,f.raw,f.val]);
 return new Blob(['\uFEFF'+[h,...rows].map(r=>r.map(cq).join(';')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'})}
function logText(j){return j.log.map(l=>'['+l.t+'] '+l.msg).join('\n')}
/* rendering */
function renderAll(){renderFiles();const j=cur;const has=j&&j.out;
 $('run').disabled=!(j&&j.needsFix)||busy;$('run').textContent=j&&j.out?'Исправить заново':'Исправить';$('save').disabled=$('csv').disabled=!has;$('json').disabled=!(j&&(j.repairedText||j.blocks.some(b=>b.obj)));$('copy').disabled=!j;
 if(!j){$('summary').textContent='Выберите файл.';return}
 const b=j.blocks;let s='<strong>'+esc(j.name)+'</strong> — <span class="'+j.st+'">'+esc(j.status)+'</span>';
 if(j.encLabel)s+='\nКодировка: '+esc(j.encLabel);
 if(b.length)s+='\nБлоки: '+b.map(x=>esc(x.name)+' ('+(x.err?(j.out?'<span class="ok">исправлен</span>, исходная ошибка: ':'<span class="bad">ошибка</span>: ')+esc(x.err):'<span class="ok">ok</span>')+')').join(', ');
 if(j.fixes.length){const comps=new Set(j.fixes.map(f=>f.refdes).filter(Boolean));s+='\nИсправлено мест: '+j.fixes.length+' в '+j.strings.length+' строках; компонентов: '+comps.size}
 if(j.needsFix&&!j.out)s+='\nНажмите «Исправить»'+($('auto').checked?' или дождитесь автоматической обработки':'')+'.';
 $('summary').innerHTML=s;$('nFix').textContent=j.fixes.length?'('+j.fixes.length+')':'';renderFixes();renderComps();renderLog()}
function filtered(){const j=cur;if(!j)return[];const q=$('flt').value.trim().toLowerCase(),t=$('fType').value,w=$('fWhere').value;
 return j.fixes.filter(f=>(!t||f.type===t)&&(!w||f.where===w)&&(!q||[f.refdes,f.key,f.val,f.raw,f.blk].join(' ').toLowerCase().includes(q)))}
function hl(s,q){s=esc(s);if(!q)return s;const i=s.toLowerCase().indexOf(esc(q).toLowerCase());return i<0?s:s.slice(0,i)+'<mark>'+s.slice(i,i+esc(q).length)+'</mark>'+s.slice(i+esc(q).length)}
function renderFixes(){const L=filtered(),ps=+$('pageSize').value,pages=Math.max(1,Math.ceil(L.length/ps));page=Math.min(page,pages-1);const q=$('flt').value.trim();
 $('fixBody').innerHTML=L.slice(page*ps,page*ps+ps).map(f=>'<tr><td>'+f.n+'</td><td>'+f.where+'</td><td>'+hl(f.refdes||'—',q)+'</td><td>'+hl(f.key||'—',q)+'</td><td>'+esc(C.TYPES[f.type])+'</td><td class="mono nw">'+fmt(f.pos)+'</td><td class="mono long" title="'+esc(f.ctx+f.from+f.ctxA)+'"><div class="cl">…'+esc(f.ctx)+'<mark>'+esc(f.from)+'</mark>'+esc(f.ctxA)+'…</div></td><td class="mono long" title="'+esc(f.val)+'"><div class="cl">'+hl(f.val,q)+'</div></td></tr>').join('')||'<tr><td colspan="8" class="small">'+(cur&&cur.fixes.length?'Нет совпадений с фильтром.':'Замен нет.')+'</td></tr>';
 FIT.fixTable&&FIT.fixTable.apply();$('pinfo').textContent=L.length?('стр. '+(page+1)+' из '+pages+' · показано '+Math.min(ps,L.length-page*ps)+' из '+L.length):'';$('prev').disabled=page<=0;$('next').disabled=page>=pages-1}
function renderComps(){const j=cur;const g=new Map();if(j)for(const s of j.strings){const k=s.key+'\u0000'+s.val;const e=g.get(k)||{key:s.key,val:s.val,n:0,refs:new Set()};e.n++;if(s.refdes)e.refs.add(s.refdes+(s.where==='схема'?' (сх.)':''));g.set(k,e)}
 $('nComp').textContent=g.size?'('+g.size+')':'';
 $('compBody').innerHTML=[...g.values()].sort((a,b)=>b.n-a.n).map(e=>'<tr><td class="mono long" title="'+esc(e.val)+'"><div class="cl">'+esc(e.val)+'</div></td><td>'+esc(e.key||'—')+'</td><td>'+e.n+'</td><td>'+'<div class="cl">'+[...e.refs].map(r=>'<span class="chip">'+esc(r)+'</span>').join('')+'</div></td></tr>').join('')||'<tr><td colspan="4" class="small">Нет данных.</td></tr>';FIT.compTable&&FIT.compTable.apply()}
function renderLog(){$('log').innerHTML=cur?cur.log.map(l=>'<span class="small">['+l.t+']</span> <span class="'+(l.cls||'')+'">'+esc(l.msg)+'</span>').join('\n'):'';const el=$('log');el.scrollTop=el.scrollHeight}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));for(const t of['fixes','comps','log'])$('tab-'+t).hidden=t!==b.dataset.tab;for(const k in FIT)FIT[k].apply()});
let ft;$('flt').oninput=()=>{clearTimeout(ft);ft=setTimeout(()=>{page=0;renderFixes()},150)};$('fType').onchange=$('fWhere').onchange=$('pageSize').onchange=()=>{page=0;renderFixes()};
$('prev').onclick=()=>{page--;renderFixes()};$('next').onclick=()=>{page++;renderFixes()};
$('run').onclick=async()=>{if(!cur||busy)return;busy=true;try{await repair(cur);if(cur.out&&$('auto').checked)autoDownload(cur)}finally{busy=false;renderAll()}};
$('save').onclick=()=>cur&&cur.out&&download(cur.out,outName(cur));
$('csv').onclick=()=>cur&&download(csvBlob(cur),base(cur)+'-repair-log.csv');
$('json').onclick=()=>{if(!cur)return;const t=cur.repairedText||(cur.blocks.find(b=>b.obj)||{}).text;if(t)download(new Blob([JSON.stringify(JSON.parse(t),null,1)],{type:'application/json;charset=utf-8'}),base(cur)+'-pcbdata.json')};
$('copy').onclick=async()=>{if(!cur)return;const t=logText(cur)+(cur.fixes.length?'\n\n'+cur.fixes.map(f=>'#'+f.n+'\t'+f.where+'\t'+(f.refdes||'')+'\t'+(f.key||'')+'\t'+C.TYPES[f.type]+'\t'+f.pos+'\t'+f.from+' → '+f.to+'\t'+f.val).join('\n'):'');
 try{await navigator.clipboard.writeText(t);$('copy').textContent='Скопировано'}catch(e){const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();$('copy').textContent='Скопировано'}setTimeout(()=>$('copy').textContent='Копировать журнал',1500)};
/* ===== колонки: подбор ширины по содержимому + ручное изменение ===== */
var FIT={};
function makeFit(id){const T=$(id),key='bomRepair_cols_'+id;let user=[];try{user=JSON.parse(store(key)||'[]')||[]}catch(e){user=[]}
 const ths=[...T.tHead.rows[0].cells];const cg=document.createElement('colgroup');ths.forEach(()=>cg.appendChild(document.createElement('col')));T.insertBefore(cg,T.firstChild);
 const save=()=>store(key,JSON.stringify(user));
 function apply(){if(T.offsetParent===null)return; /* скрытая вкладка: пересчёт при показе */
  const cols=[...cg.children];T.classList.remove('fixed');T.style.width='';cols.forEach(c=>c.style.width='');
  T.classList.toggle('wrap',$('wrapLong').checked);
  if(!user.some(w=>w>0))return; /* автоподбор браузером по содержимому */
  const auto=ths.map(th=>th.getBoundingClientRect().width);let sum=0;
  cols.forEach((c,i)=>{const w=user[i]>0?user[i]:Math.ceil(auto[i]);c.style.width=w+'px';sum+=w});
  T.classList.add('fixed');T.style.width=sum+'px'}
 ths.forEach((th,i)=>{const h=document.createElement('span');h.className='rz';h.title='Перетащите для изменения ширины; двойной клик — по содержимому';th.appendChild(h);
  h.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();if(user.length!==ths.length)user=ths.map(()=>0);
   const x0=e.clientX,w0=th.getBoundingClientRect().width;h.classList.add('on');document.body.classList.add('resizing');
   const mv=ev=>{user[i]=Math.max(36,Math.round(w0+ev.clientX-x0));apply()};
   const up=()=>{document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);h.classList.remove('on');document.body.classList.remove('resizing');save()};
   document.addEventListener('mousemove',mv);document.addEventListener('mouseup',up)});
  h.addEventListener('dblclick',e=>{e.stopPropagation();user[i]=0;save();apply()});
  h.addEventListener('click',e=>e.stopPropagation())});
 return {apply,reset(){user=[];save();apply()}}}
FIT.fixTable=makeFit('fixTable');FIT.compTable=makeFit('compTable');
{const v=store('bomRepair_wrapLong');if(v!==null)$('wrapLong').checked=v==='1'}
$('wrapLong').onchange=()=>{store('bomRepair_wrapLong',$('wrapLong').checked?'1':'0');for(const k in FIT)FIT[k].apply()};
$('resetCols').onclick=()=>{for(const k in FIT)FIT[k].reset()};
let rzT;addEventListener('resize',()=>{clearTimeout(rzT);rzT=setTimeout(()=>{for(const k in FIT)FIT[k].apply()},120)});
renderAll();
</script></body></html>
