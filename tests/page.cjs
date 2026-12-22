'use strict';
// This is an isolated controller test with fake DOM, tracks and time. It does not start a browser.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const dir=path.join(__dirname,'..','pc');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const nodes={},tabs=[],intervals=new Map(),callbacks=new Map(),emitted=[];
let frame=0,now=1741000000000,source='window',closed=0,reads=0,csv,fail=false,wrong=false,active;
const png={size:8};
function stub(id){
  return {id,hidden:false,style:{},disabled:false,textContent:'',dataset:{},className:'',value:'',width:0,height:0,checked:false,children:[],
    videoWidth:1180,videoHeight:750,readyState:4,checkValidity(){return true},play:async()=>{},setAttribute(k,v){this[k]=v},
    setPointerCapture(){},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
    getContext(){return {fillText(){},fillRect(){},drawImage(){},getImageData(){return {data:new Uint8Array([frame])}}}},
    toBlob(fn){fn(png)},click(){if(id==='a')emitted.push(this.download)}};
}
for(const m of read('index.html').matchAll(/\bid="([^"]+)"/g))nodes[m[1]]=stub(m[1]);
for(const m of ['paste','live','sample']){const t=stub('tab');t.dataset.view=m;tabs.push(t)}
for(const [n,v] of [['left','3'],['upper','15'],['width','94'],['height','58'],['lastNumber','4']])nodes[n].value=v;
const document={querySelector:()=>({content:'fake'}),querySelectorAll:()=>tabs,getElementById:n=>nodes[n],
  createElement:stub,createTextNode:t=>t};
const track=()=>({getSettings:()=>({displaySurface:source}),stop(){closed++}});
const navigator={mediaDevices:{async getDisplayMedia(){const t=track();active=t;return {active:true,getTracks:()=>[t],getVideoTracks:()=>[t]}}}};
async function fetch(url){
 if(url==='/health')return {ok:true,json:async()=>({lang:'zh-CN'})};
 assert.equal(url,'/ocr');reads++;
 if(fail)throw Error('OFFLINE');
 const t=['T001','T003','T004'][frame%3];
 return {ok:true,json:async()=>({w:800,rows:[{x:10,y:0,r:250,t}]})};
}
const w={document,navigator,fetch,location:{protocol:'http:'},AbortController,crypto:webcrypto,Blob,confirm:()=>true,
 Date:class extends Date{static now(){return now}},
 setInterval(f,ms){intervals.set(f,ms);return f},clearInterval(f){intervals.delete(f)},
 setTimeout(f,ms){callbacks.set(f,ms);return f},clearTimeout(f){callbacks.delete(f)},
 URL:{createObjectURL(data){csv=data;return 'blob:foo'},revokeObjectURL(){}},
 addEventListener(){},setImmediate};
w.window=w;
vm.createContext(w);vm.runInContext(read('engine.js'),w);vm.runInContext(read('app.js'),w);
const until=async f=>{for(let i=0;i<200;i++){if(f())return;await new Promise(ok=>setTimeout(ok,2))}throw Error('test timed out')};
const task=()=>[...callbacks.entries()].find(([,ms])=>ms===3000);
async function begin(){
 await nodes.share.onclick();nodes.consent.checked=true;nodes.consent.onchange();assert.equal(nodes.run.disabled,false);
 nodes.run.onclick();await until(()=>task()||nodes.status.textContent==='采集中断');
}
async function next(ms=3000){
 now+=ms;frame++;const cb=task()[0];callbacks.delete(cb);await cb();
}
async function main(){
 await until(()=>!nodes.share.disabled);
 assert.equal(nodes.lines.textContent,0);
 nodes.text.value='T001\nT003\nT003\nT004';nodes.saveText.onclick();nodes.recheck.onclick();
 assert.match(nodes.report.textContent,/3 \/ 4.*T002.*T003/);
 nodes.search.value='不存在';nodes.search.oninput();assert.match(nodes.count.textContent,/0 \/ 0/);
 nodes.csv.onclick();assert.ok((await csv.text()).includes('T004'));assert.match(emitted[0],/csv$/);
 nodes.clear.onclick();assert.equal(nodes.lines.textContent,0);
 source='monitor';await nodes.share.onclick();assert.equal(closed,1);assert.equal(reads,0);
 source='browser';await nodes.share.onclick();assert.equal(closed,2);assert.equal(reads,0);
 source='window';await begin();
 assert.equal(nodes.frames.textContent,1);await next();assert.equal(nodes.lines.textContent,2);
 await next(14000);assert.equal(nodes.breaks.textContent,1);assert.equal(nodes.lines.textContent,3);
 nodes.source.videoWidth=890;await next();assert.equal(closed,3);assert.equal(nodes.status.textContent,'采集中断');
 nodes.clear.onclick();await begin();now+=86400000;
 for(const [fn,ms] of [...intervals])if(ms===1000)fn();
 assert.equal(closed,4);assert.equal(nodes.elapsed.textContent,'24:00:00');
 nodes.clear.onclick();fail=true;await begin();await next();await next();
 assert.equal(closed,5);assert.equal(nodes.status.textContent,'采集中断');
 fail=false;nodes.clear.onclick();await begin();active.onended();
 assert.equal(closed,6);assert.equal(nodes.status.textContent,'采集中断');
 console.log('PASS isolated page controller: text search/export, capture scope, consent, simulated interval gap, resize, timeout, service error, end-of-track');
}
main().catch(e=>{console.error(e);process.exitCode=1});
