// Генерирует examples/sample-broken.html — синтетический BOM с той же ошибкой экспорта,
// что и в DipTrace (кавычки в Name компонента с лишней обратной косой чертой).
// Запуск: node examples/make-sample.js
const fs=require('fs'),path=require('path');const LZString=require('../src/lz-string.js');
const data=`{"metadata":{"title":"DipTrace BOM - ","board_name":"sample-board","variant":"Основное исполнение","version":"1.5"},"components":[`+
 `{"refdes":"R1","name":"RES 0402 10k","value":"10k","pattern":"RES_0402"},`+
 `{"refdes":"TVS1","name":"ESD \\\\"5R2P\\\\"","value":"ESD5","pattern":"uSON-10"},`+
 `{"refdes":"U1","name":"SGM823 (3,3V) \\\\"MG6%%\\\\" v2","value":"SGM823","pattern":"SOT-23-5"}],`+
 `"schematic":{"sheets":[{"shapes":[{"tp":"ttftext","lines":["\\"12V\\""]}]}]}}`;
const bin=LZString.compressToBase64(data);const lz=fs.readFileSync(path.join(__dirname,'../src/lz-string.js'),'utf8');
const html=`\uFEFF<!DOCTYPE html>\r\n<html><head><meta charset="UTF-8"><title>DipTrace BOM - sample-board (синтетический пример)</title></head><body>\r\n<div id="out"></div>\r\n<script>\r\n${lz}\r\n// DipTrace_BOM_ sample loader\r\nfunction onWindowLoadHandler(){try{\r\n\t\t\t\tvar bin = "${bin}";\r\n\t\t\t\tvar pcbdata = JSON.parse(LZString.decompressFromBase64(bin));\r\ndocument.getElementById('out').innerHTML='<h2 style="color:green">OK</h2><ul>'+pcbdata.components.map(c=>'<li>'+c.refdes+' — '+c.name.replace(/</g,'&lt;')+'</li>').join('')+'</ul>'}\r\ncatch(e){document.getElementById('out').innerHTML="<h2 style='text-align: center; color: red;'>PCB data is incorrect or corrupted.</h2>"}}\r\nwindow.onload=onWindowLoadHandler;\r\n</script></body></html>\r\n`;
fs.writeFileSync(path.join(__dirname,'sample-broken.html'),html);console.log('examples/sample-broken.html',Buffer.byteLength(html),'bytes');
