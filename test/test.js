// Запуск: node test/test.js
const assert=require('assert');
const LZString=require('../src/lz-string.js');
const C=require('../src/core.js');
let ok=0;const t=async(name,fn)=>{try{await fn();ok++;console.log('ok  ',name)}catch(e){console.error('FAIL',name,'\n',e);process.exitCode=1}};
(async()=>{
await t('удвоенное экранирование кавычки в Name (ошибка экспорта DipTrace)',async()=>{
 const bad='{"components":[{"refdes":"TVS1","name":"JEU0524PA \\\\"5R2P\\\\"","value":"X"}]}';
 assert.throws(()=>JSON.parse(bad));const r=await C.repairJSON(bad,'keep');
 assert.strictEqual(r.fixes.length,2);assert.strictEqual(JSON.parse(r.text).components[0].name,'JEU0524PA "5R2P"');
 assert.strictEqual(C.context(bad,r.strings[0].start+1).refdes,'TVS1');assert.strictEqual(C.context(bad,r.strings[0].start+1).key,'name')});
await t('корректно экранированные кавычки не изменяются',async()=>{
 const good='{"lines":["\\"RMII\\""],"p":"C:\\\\lib\\\\a.lib","u":"\\u00ab"}';const r=await C.repairJSON(good,'keep');
 assert.strictEqual(r.fixes.length,0);assert.strictEqual(r.text,good)});
await t('неэкранированная кавычка внутри строки',async()=>{
 const r=await C.repairJSON('{"name":"A "B" C","v":1}','keep');assert.strictEqual(JSON.parse(r.text).name,'A "B" C')});
await t('кавычка перед запятой в конце значения',async()=>{
 const r=await C.repairJSON('{"name":"12" , "x":1}','keep');assert.strictEqual(r.fixes.length,0);assert.strictEqual(JSON.parse(r.text).name,'12')});
await t('управляющие символы и недопустимый escape',async()=>{
 const r=await C.repairJSON('{"a":"x\ty\nz","b":"C:\\qq"}','keep');const o=JSON.parse(r.text);
 assert.strictEqual(o.a,'x\ty\nz');assert.strictEqual(o.b,'C:\\qq')});
await t('режим «ёлочки»',async()=>{
 const r=await C.repairJSON('{"name":"JEU \\\\"5R2P\\\\""}','guill');assert.strictEqual(JSON.parse(r.text).name,'JEU «5R2P»')});
await t('кириллица, эмодзи и суррогатные пары сохраняются при упаковке',async()=>{
 const s='{"name":"Резистор \\\\"Ω\\\\" 😀","variant":"Основное исполнение"}';const r=await C.repairJSON(s,'keep');
 const b=LZString.compressToBase64(r.text);assert.strictEqual(LZString.decompressFromBase64(b),r.text);
 assert.strictEqual(JSON.parse(r.text).name,'Резистор "Ω" 😀');assert.deepStrictEqual(C.textIssues(r.text),{fffd:0,lone:0,mojibake:0})});
await t('определение кодировки',async()=>{
 const enc=s=>new Uint8Array(Buffer.from(s,'utf8'));
 assert.strictEqual(C.detectEncoding(new Uint8Array([0xEF,0xBB,0xBF,65])).label,'UTF-8 с BOM');
 assert.strictEqual(C.detectEncoding(new Uint8Array([0xFF,0xFE,65,0])).enc,'utf-16le');
 assert.strictEqual(C.detectEncoding(enc('<meta charset="utf-8">Тест')).enc,'utf-8');
 const cp=new Uint8Array([...Buffer.from('<meta charset="windows-1251">'),0xD2,0xE5,0xF1,0xF2]);assert.strictEqual(C.detectEncoding(cp).enc,'windows-1251')});
await t('поиск блока в байтах UTF-16',async()=>{
 const b=C.asciiBytes('xx var bin = "QUJD"','utf-16le');assert.strictEqual(C.findBytes(b,C.asciiBytes('var bin = "','utf-16le')),6)});
await t('признаки «кракозябры» и U+FFFD',async()=>{
 const moj=Buffer.from('Основное исполнение','utf8').toString('latin1');assert.ok(C.textIssues(moj).mojibake>=3);
 assert.strictEqual(C.textIssues('a\uFFFDb').fffd,1);assert.strictEqual(C.textIssues('a\uD800b').lone,1)});
console.log(`\n${ok} тестов пройдено`);
})();
