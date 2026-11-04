/* ===== core: no DOM, testable in Node ===== */
const BOMCORE=(()=>{
const WS=' \t\r\n';
const tick=()=>new Promise(r=>setTimeout(r,0));
/* Tolerant repair of JSON string literals. q: 'keep' | 'guill'. onProgress(fraction) optional */
async function repairJSON(t,q,onProgress){
 const out=[],fixes=[],strings=[];let i=0,last=0;const n=t.length;let inStr=false,sStart=0,sOut=0,sFix=[],gOpen=true;
 function legit(j){while(j<n&&WS.includes(t[j]))j++;if(j>=n)return true;const c=t[j];
  if(c===':'||c==='}'||c===']')return true;
  if(c===','){j++;while(j<n&&WS.includes(t[j]))j++;return j<n&&/["{\[\-0-9tfn]/.test(t[j])}return false}
 const emb=()=>{if(q==='guill'){const g=gOpen?'\u00AB':'\u00BB';gOpen=!gOpen;return g}return '\\"'};
 const fix=(type,from,to)=>{const f={pos:i,type,from,to,str:strings.length};fixes.push(f);sFix.push(f)};
 while(i<n){
  if(onProgress&&i-last>400000){last=i;onProgress(i/n);await tick()}
  const ch=t[i];
  if(!inStr){out.push(ch);if(ch==='"'){inStr=true;sStart=i;sOut=out.length;sFix=[];gOpen=true}i++;continue}
  if(ch==='\\'){let k=0;while(t[i+k]==='\\')k++;const c=t[i+k];
   if(c==='"'){
    if(k%2===1){out.push(t.slice(i,i+k+1));i+=k+1;continue}
    if(!legit(i+k+1)){const e=emb();fix('double-escaped-quote',t.slice(i,i+k+1),e);out.push(e);i+=k+1;continue}
    out.push(t.slice(i,i+k));i+=k;continue}
   if(k%2===1&&!/["\\\/bfnrtu]/.test(c||'')){fix('bad-escape',t.slice(i,i+k+1),t.slice(i,i+k)+'\\\\'+(c||''));out.push(t.slice(i,i+k)+'\\');i+=k;continue}
   if(k%2===1&&c==='u'&&!/^[0-9a-fA-F]{4}$/.test(t.slice(i+k+1,i+k+5))){fix('bad-unicode-escape',t.slice(i,i+k+5),t.slice(i,i+k)+'\\\\u');out.push(t.slice(i,i+k)+'\\');i+=k;continue}
   out.push(t.slice(i,i+k));i+=k;if(k%2===1){out.push(t[i]);i++}continue}
  if(ch==='"'){
   if(legit(i+1)){out.push('"');inStr=false;if(sFix.length)strings.push({start:sStart,end:i+1,raw:t.slice(sStart,i+1),fixed:out.slice(sOut-1).join(''),fixes:sFix.length});i++;continue}
   const e=emb();fix('bare-quote','"',e);out.push(e);i++;continue}
  const cc=ch.charCodeAt(0);
  if(cc<0x20){const e={10:'\\n',13:'\\r',9:'\\t'}[cc]||'\\u'+cc.toString(16).padStart(4,'0');fix('control-char','U+'+cc.toString(16).toUpperCase().padStart(4,'0'),e);out.push(e);i++;continue}
  out.push(ch);i++}
 if(onProgress)onProgress(1);
 return {text:out.join(''),fixes,strings,unclosed:inStr}}

/* Context of a position: key, refdes of the enclosing object, plate/schematic */
function context(t,pos){
 const seg=t.slice(Math.max(0,pos-300),pos);const km=seg.match(/"([A-Za-z_]\w*)"\s*:\s*\[?\s*"?[^"]*$/);const key=km?km[1]:'';
 const from=Math.max(0,pos-8000);const back=t.slice(from,pos);const all=[...back.matchAll(/"refdes"\s*:\s*"((?:[^"\\]|\\.){0,60})"/g)];let refdes='';
 if(all.length){const m=all[all.length-1];let d=0,s=false,ok=true;
  for(let j=from+m.index;j<pos;j++){const c=t[j];if(s){if(c==='\\')j++;else if(c==='"')s=false;continue}
   if(c==='"')s=true;else if(c==='{'||c==='[')d++;else if(c==='}'||c===']'){d--;if(d<0){ok=false;break}}}
  if(ok){try{refdes=JSON.parse('"'+m[1]+'"')}catch(e){refdes=m[1]}}}
 const ps=t.lastIndexOf('"schematic"',pos),pc=t.lastIndexOf('"components"',pos);
 return {key,refdes,where:ps>pc?'схема':'плата'}}

/* Encoding detection on raw bytes */
function detectEncoding(b){
 if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)return{enc:'utf-8',bom:3,label:'UTF-8 с BOM'};
 if(b[0]===0xFF&&b[1]===0xFE)return{enc:'utf-16le',bom:2,label:'UTF-16 LE с BOM'};
 if(b[0]===0xFE&&b[1]===0xFF)return{enc:'utf-16be',bom:2,label:'UTF-16 BE с BOM'};
 try{new TextDecoder('utf-8',{fatal:true}).decode(b);return{enc:'utf-8',bom:0,label:'UTF-8 без BOM'}}catch(e){}
 const head=new TextDecoder('latin1').decode(b.subarray(0,4096));const m=head.match(/charset\s*=\s*["']?([\w-]+)/i);
 const cs=m?m[1].toLowerCase():'windows-1251';let enc=cs;try{new TextDecoder(enc)}catch(e){enc='windows-1251'}
 return{enc,bom:0,label:enc+' (не UTF-8'+(m?', из meta charset':', предположение')+')',legacy:true}}
function asciiBytes(s,enc){const n=s.length;if(enc==='utf-16le'||enc==='utf-16be'){const u=new Uint8Array(n*2);for(let i=0;i<n;i++){const c=s.charCodeAt(i);if(enc==='utf-16le')u[2*i]=c;else u[2*i+1]=c}return u}
 const u=new Uint8Array(n);for(let i=0;i<n;i++)u[i]=s.charCodeAt(i);return u}
function findBytes(h,nd,from){outer:for(let i=from||0;i<=h.length-nd.length;i++){if(h[i]!==nd[0])continue;for(let j=1;j<nd.length;j++)if(h[i+j]!==nd[j])continue outer;return i}return -1}
/* Text checks for encoding issues */
function textIssues(s){const r={fffd:0,lone:0,mojibake:0};
 for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c===0xFFFD)r.fffd++;else if(c>=0xD800&&c<=0xDBFF){const d=s.charCodeAt(i+1);if(d>=0xDC00&&d<=0xDFFF)i++;else r.lone++}else if(c>=0xDC00&&c<=0xDFFF)r.lone++}
 r.mojibake=(s.match(/[\u00D0\u00D1][\u0080-\u00BF]/g)||[]).length; // UTF-8 read as Latin-1/1252
 r.mojibake+= (s.match(/[РС][\u0400-\u045F\u2018-\u203A\u00A0-\u00BF]/g)||[]).filter(x=>/Р[ЃЉЊЋЌЎЏђѓ‚„†‡€‰љ‹њќћџ°µ¶·]|С[ЃЉЊЋЌЎЏђѓ‚„†‡€‰љ‹њќћџ°µ¶·]/.test(x)).length; // UTF-8 read as cp1251
 return r}
const TYPES={'double-escaped-quote':'Лишняя \\ перед кавычкой','bare-quote':'Неэкранированная кавычка','bad-escape':'Недопустимая escape-последовательность','bad-unicode-escape':'Неполная \\u-последовательность','control-char':'Управляющий символ в строке'};
return {repairJSON,context,detectEncoding,asciiBytes,findBytes,textIssues,TYPES}})();
if(typeof module!=='undefined')module.exports=BOMCORE;
