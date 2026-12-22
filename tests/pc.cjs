'use strict';
const assert=require('node:assert/strict');
const {serve,validFrame}=require('../pc/local.cjs');
const rows=require('../pc/engine.js');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const proc=fs.realpathSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'));
function frame(n){
 const s=execFileSync(proc,['-NoLogo','-NoProfile','-NonInteractive','-File',path.join(__dirname,'frame.ps1'),'-Frame',String(n)],{encoding:'ascii',windowsHide:true});
 return Buffer.from(s.trim(),'base64');
}
async function test(){
 const svc=await serve();const site=svc.origin;
 try{
  const get=(route,opt)=>fetch(site+route,opt);
  const page=await get('/');assert.equal(page.status,200);
  const html=await page.text();
  const key=html.match(/name="local-session" content="([0-9a-f]+)"/)[1];
  assert.equal(key.length,48);
  assert.ok(page.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  const code=await (await get('/app.js')).text();
  for(const hit of code.matchAll(/\$\('([\w-]+)'\)/g))assert.ok(html.includes('id="'+hit[1]+'"'),'missing '+hit[1]);
  for(const asset of ['/style.css','/engine.js'])assert.equal((await get(asset)).status,200);
  assert.equal((await get('/recognize.ps1')).status,404);
  const wrongHost=await new Promise((resolve,reject)=>{
    http.get(site+'/',{headers:{Host:'not-local.example'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject);
  });
  assert.equal(wrongHost,403);
  const post=(route,body,headers={})=>get(route,{method:'POST',headers:{Origin:site,'X-Local-Test':key,'Content-Type':'image/png',...headers},body});
  assert.equal((await post('/health',null,{'X-Local-Test':'wrong'})).status,403);
  assert.equal((await post('/health',null,{Origin:'https://example.org'})).status,403);
  assert.equal((await post('/ocr','foo')).status,400);
  assert.equal((await post('/ocr','abc',{'Content-Type':'text/plain'})).status,415);
  console.log('PASS local binding, session, host, origin, asset allowlist, headers and PNG validation');
  const health=await (await post('/health')).json();
  assert.ok(health.lang.startsWith('zh'));
  const samples=[0,1,2].map(frame);
  const large=Buffer.from(samples[0]);large.writeUInt32BE(4000,16);assert.equal(validFrame(large),false);
  const data=[];let before=[],removed=0;
  for(const png of samples){
    const res=await post('/ocr',png);assert.equal(res.status,200);
    const view=rows.scanRows(await res.json()),step=rows.compare(before,view);
    console.log(view.map(v=>v.text).join(' | '),'new',step.added.length);
    assert.equal(view.length,3);data.push(...step.added);removed+=step.overlap;before=view;
  }
  assert.equal(removed,4);assert.equal(data.length,5);
  assert.ok(data[0].text.replace(/\s/g,'').includes('宝马320更换刹车片'));
  assert.equal(data[2].text,'明天下午三点');assert.equal(data[4].text,data[2].text);
  assert.equal(data[0].side,'左侧');assert.equal(data[1].side,'右侧');
  assert.equal(rows.compare(before,before).added.length,0);
  assert.equal(rows.compare(before,[{text:'different',side:'左侧'}]).review,true);
  assert.equal(rows.compare(before,[]).added.length,0);
  assert.deepEqual(rows.parseText('\uFEFF x\r\n \n同一行\n同一行').map(r=>r.text),['x','同一行','同一行']);
  assert.ok(rows.csv([{text:'=SUM(1,2)'}]).includes("'=SUM"));
  assert.ok(rows.csv([{text:'他说"再见"'}]).includes('""再见""'));
  assert.deepEqual(rows.reconcile([
     {source:'样例',text:'T002'},{source:'窗口',text:'T 0 0 1'},
     {source:'窗口',text:'T003'},{source:'粘贴',text:'T003'},{source:'文本',text:'T004其他字'}
  ],4),{seen:2,missing:['T002','T004'],repeats:['T003']});
  assert.throws(()=>rows.reconcile([],0));
  console.log('PASS sequence reconciliation and exclusion of synthetic records');
  console.log('PASS WinRT real OCR, 3 synthetic frames, 5 retained lines, 4 folded, repeated message preserved, text/CSV guards');
 }finally{svc.stop()}
}
module.exports={frame};
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1});
