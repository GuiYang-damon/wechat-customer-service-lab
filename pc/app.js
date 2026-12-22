'use strict';
(() => {
const $=id=>document.getElementById(id);
const key=document.querySelector('meta[name=local-session]').content;
const tabs=[...document.querySelectorAll('[data-view]')];
const sizeFields=['left','upper','width','height'];
const cap=50000, limit=24*60*60*1000;
let logs=[],visible=120, frames=0,folded=0,gaps=0,chars=0,elapsed=0;
let stream=null, mode='live', recording=false, start=0, ticket=0, busy=false, lang='';
let previous=[],lastTick=0,sourceW=0,sourceH=0,interval,guard,emptyBefore=false;
let file=null,archive=Promise.resolve(),writing=0,archived=0,dirty=false;
const status=(s,t='')=>{ $('status').textContent=s; $('status').className='badge '+t; };
const msg=(s='')=>{ $('notice').textContent=s; $('notice').hidden=!s };
const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
const failure=e=>({BAD_SESSION:'服务已经重启，请先导出再刷新。',OCR_BUSY:'OCR 正在处理另一帧，请稍候。',NO_ZH_OCR:'Windows 未提供中文 OCR，仍可粘贴文本。',OCR_FRAME:'无法识别这张图片，请检查选区。',OCR_TIMEOUT:'本机 OCR 超时。',BAD_PNG:'图片尺寸不符合要求。',OCR_OFFLINE:'本机 OCR 离线，请检查服务。'}[e.message]||'无法完成本机识别，请检查启动窗口和选区。');
async function post(url,body){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),22000);
  try{
    const response=await fetch('/'+url,{method:'POST',headers:{'X-Local-Test':key},body,signal:ctrl.signal,cache:'no-store',credentials:'omit'});
    const data=await response.json();
    if(!response.ok||data.error) throw Error(data.error||'OCR_OFFLINE');
    return data;
  }finally{clearTimeout(timer)}
}
function buttons(){
  $('share').disabled=!lang||!navigator.mediaDevices?.getDisplayMedia||busy||!!stream;
  $('run').disabled=recording||!stream||!$('source').videoWidth||!$('consent').checked||busy;
  for(const x of [...sizeFields,'consent']) $(x).disabled=recording;
  tabs.forEach(t=>t.disabled=!!stream||busy);
  $('demo').disabled=busy||!lang;
  $('saveText').disabled=busy;
  $('fileBtn').disabled=busy;
  $('clear').disabled=!logs.length||!!stream||busy||!!writing||!!file;
  $('json').disabled=$('csv').disabled=!logs.length;
  $('backup').textContent=file?'结束存档':'选择自动存档';
  $('backup').disabled=!!writing;
}
function summary(){
  let t=Math.floor((elapsed+(recording?Math.max(0,Date.now()-start):0))/1000);
  $('elapsed').textContent=[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>('0'+n).slice(-2)).join(':');
  $('frames').textContent=frames;
  $('lines').textContent=logs.length-logs.filter(r=>r.source==='事件').length;
  $('folded').textContent=folded;
  $('breaks').textContent=gaps;
}
function render(){
  $('report').textContent='';
  const needle=$('search').value.toLowerCase(),filter=$('filter').value;
  const chosen=logs.filter(r=>(!filter||filter===r.source)&&(!needle||[r.source,r.text,r.side].join(' ').toLowerCase().includes(needle)));
  const box=$('list');box.replaceChildren();
  if(!chosen.length){
    const div=document.createElement('div');div.className='blank';
    const h=document.createElement('h3');h.textContent=logs.length?'没有匹配的记录':'等待第一条记录';
    const p=document.createElement('p');p.textContent=logs.length?'请调整关键词或来源。':'可选「样例演练」先试一次本机识别。';
    div.append(h,p);box.append(div);
  }
  for(const row of chosen.slice(-visible).reverse()){
    const div=document.createElement('div');div.className='row'+(row.source==='事件'?' event':'')+(row.review?' review':'');
    const meta=document.createElement('small');
    meta.textContent=['#'+row.i,clock(row.time),row.source,row.side,row.review?'画面变化 · 需核对':''].filter(Boolean).join('  ·  ');
    div.append(meta,document.createTextNode(row.text));box.append(div);
  }
  $('count').textContent='显示 '+Math.min(visible,chosen.length)+' / '+chosen.length+' 条';
  $('more').disabled=visible>=chosen.length;
  buttons();summary();
}
function archiveLines(list){
  if(!file||!list.length)return;
  const f=file,data=list.map(r=>JSON.stringify(r)+'\n').join('');
  writing++;buttons();
  archive=archive.then(async()=>{
    if(file!==f)return;
    const offset=(await f.getFile()).size;
    const writer=await f.createWritable({keepExistingData:true});
    try{
      await writer.seek(offset);await writer.write(data);await writer.close();
      archived+=list.length;
      $('privacy').textContent='已在选定的 JSONL 文件中保存 '+archived+' 条明文记录。记录仅追加，清空本页不会删除文件。';
    }catch(e){await writer.abort().catch(()=>{});throw e}
  }).catch(()=>{
    file=null;msg('自动存档失败。页面仍保留记录，请手动导出。');
    $('privacy').textContent='存档已停止。刷新前请保存本页记录。';
  }).finally(()=>{writing--;buttons()});
}
$('backup').onclick=async()=>{
  if(file){file=null;$('privacy').textContent='自动存档已停止。已有文件仍保留在本机。';buttons();return}
  if(!window.showSaveFilePicker){msg('此浏览器不支持直接存档，请使用桌面版 Edge 或 Chrome，或手动导出。');return}
  try{
    const f=await showSaveFilePicker({suggestedName:'wx-'+Date.now()+'.jsonl'});
    if((await f.getFile()).size){msg('请选择一个新的空白文件，已有内容不会覆盖。');return}
    file=f;archived=0;msg();$('privacy').textContent='自动存档已开启，文件中会保留明文记录。';archiveLines(logs);buttons();
  }catch(e){if(e.name!=='AbortError')msg('无法开启存档。')}
};
function append(rows,source,review=false){
  if(!rows.length)return;
  const time=new Date().toISOString();
  const batch=rows.map((r,n)=>({i:logs.length+n+1,time,source,side:r.side||'',text:r.text,review}));
  const n=batch.reduce((v,r)=>v+r.text.length,0);
  if(source!=='事件'&&(logs.length+batch.length>cap||chars+n>6000000)){
    if(stream)stop('达到记录上限，已停止共享',true);
    throw Error('LIMIT');
  }
  chars+=n;logs.push(...batch);dirty=true;archiveLines(batch);render();
}
function event(text,warning=false){
  if(warning)gaps++;
  append([{text}],'事件',warning);
}
$('search').oninput=$('filter').onchange=()=>{visible=120;render()};
$('more').onclick=()=>{visible+=120;render()};
$('recheck').onclick=()=>{
  const last=Number($('lastNumber').value);
  if(!Number.isInteger(last)||last<1||last>999){$('report').textContent='请输入 1 至 999 的整数。';return}
  const r=ChatRows.reconcile(logs,last);
  const list=val=>val.length?val.slice(0,60).join('、')+(val.length>60?' 等 '+val.length+' 个':''):'无';
  $('report').textContent='已识别 '+r.seen+' / '+last+' 个编号。缺号 '+list(r.missing)+'。重复 '+list(r.repeats)+'。';
};
$('clear').onclick=()=>{
  if(!confirm('清空本页所有记录、样例和统计？已保存文件不会改变。'))return;
  logs=[];previous=[];visible=120;frames=folded=gaps=elapsed=chars=0;dirty=false;
  $('filter').value=$('search').value='';$('mini').textContent='按采集时间排列';status('未开始');msg();render();
};
function output(type){
  const blob=new Blob([type==='json'?JSON.stringify({schema:'wx-visible/1',captureSeconds:Math.floor((elapsed+(recording?Date.now()-start:0))/1000),frames,folded,gaps,rows:logs},null,2):ChatRows.csv(logs)],{type:type==='json'?'application/json':'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='wx-visible-'+Date.now()+'.'+type;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$('json').onclick=()=>output('json');$('csv').onclick=()=>output('csv');
for(const tab of tabs)tab.onclick=()=>{
  mode=tab.dataset.view;msg();
  tabs.forEach(t=>{const active=t===tab;t.setAttribute('aria-pressed',String(active));$(t.dataset.view).hidden=!active});
  status(mode==='live'?'未开始':mode==='paste'?'手动导入':'虚构样例');
};
function addText(text,from){
  if(text.length>120000)throw Error('SIZE');
  const rows=ChatRows.parseText(text);if(!rows.length){msg('请先输入需要加入的文字。');return false}
  append(rows,from);status('已加入 '+rows.length+' 行','good');msg();return true;
}
function errText(e){
  return e.message==='LIMIT'?'记录达到容量上限，请先导出。':e.message==='SIZE'?'文字最多 12 万字，图片不超过 8 MB。':failure(e);
}
$('saveText').onclick=()=>{try{if(addText($('text').value,'粘贴'))$('text').value=''}catch(e){msg(errText(e))}};
$('fileBtn').onclick=()=>$('pick').click();
$('pick').onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value='';if(!f)return;
  busy=true;buttons();msg();status('导入中');
  try{
    if(f.size>8000000)throw Error('SIZE');
    if(/\.txt$/i.test(f.name)||f.type==='text/plain'){
      const t=await f.text();if(t.includes('\uFFFD')){msg('文件似乎不是 UTF-8，请转换为 UTF-8 或直接粘贴。');status('请核对编码','warn');return}
      addText(t,'文本');
    }else if(['image/png','image/jpeg'].includes(f.type)){
      if(!lang)throw Error('OCR_OFFLINE');
      const image=await createImageBitmap(f);
      try{
        const rows=await recognize(bitmap(image,0,0,image.width,image.height));
        frames++;append(rows,'截图');summary();
        status(rows.length?'已识别 '+rows.length+' 行':'没有识别到文字',rows.length?'good':'warn');
      }finally{image.close()}
    }else{status('不支持的文件','warn');msg('请选择 TXT、PNG 或 JPG。')}
  }catch(e){status('导入未完成','warn');msg(errText(e))}finally{busy=false;buttons()}
};
function bitmap(source,x,y,w,h){
  const dest=document.createElement('canvas');
  const scale=Math.min(1.55,2600/w,2600/h,Math.sqrt(4200000/(w*h)));
  dest.width=Math.max(1,Math.floor(w*scale));dest.height=Math.max(1,Math.floor(h*scale));
  const ctx=dest.getContext('2d',{alpha:false});ctx.fillStyle='white';ctx.fillRect(0,0,dest.width,dest.height);
  ctx.drawImage(source,x,y,w,h,0,0,dest.width,dest.height);return dest;
}
async function recognize(canvas){
  const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'));
  if(!blob||blob.size>8000000)throw Error('SIZE');
  return ChatRows.scanRows(await post('ocr',blob));
}
const sample=[['宝马320需要保养',false],['请问是哪一年',true],['明天下午三点',false],['门店资料待核对',true],['谢谢',false]];
function paint(n){
  const canvas=$('example'),ctx=canvas.getContext('2d');
  ctx.fillStyle='#f3f5f6';ctx.fillRect(0,0,920,354);ctx.font='33px "Microsoft YaHei",sans-serif';
  sample.slice(n,n+3).forEach(([s,r],i)=>{
    const x=r?540:32,y=23+110*i;
    ctx.fillStyle=r?'#c2ecd9':'#fff';ctx.fillRect(x,y,350,82);
    ctx.fillStyle='#162f33';ctx.fillText(s,x+18,y+52);
  });return canvas;
}
$('demo').onclick=async()=>{
  busy=true;buttons();msg();let old=[],added=0;
  try{
    for(let n=0;n<3;n++){
      status('样例 '+(n+1)+' / 3');
      const rows=await recognize(paint(n)),result=ChatRows.compare(old,rows);
      frames++;folded+=result.overlap;old=rows;added+=result.added.length;append(result.added,'样例',result.review);
      summary();await new Promise(ok=>setTimeout(ok,360));
    }
    status('演练完成','good');msg('三帧虚构样例实际得到 '+added+' 行，预期为 5 行。此结果不代表微信收发。');
  }catch(e){status('样例失败','warn');msg(errText(e))}finally{busy=false;buttons()}
};

const video=$('source');
function coords(){return sizeFields.map(x=>Number($(x).value))}
function update(){
  const [x,y,w,h]=coords();
  Object.assign($('region').style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});
  if(!recording)$('consent').checked=false;
  buttons();
}
sizeFields.forEach(n=>$(n).oninput=update);
$('consent').onchange=buttons;
let point=null;
function position(e){
  const rect=video.getBoundingClientRect();
  return [Math.round(100*(e.clientX-rect.left)/rect.width),Math.round(100*(e.clientY-rect.top)/rect.height)].map(x=>Math.max(0,Math.min(100,x)));
}
$('screen').onpointerdown=e=>{
  if(recording)return;point=position(e);$('screen').setPointerCapture(e.pointerId);
};
$('screen').onpointermove=e=>{
  if(!point||recording)return;
  const [a,b]=point,[x,y]=position(e);
  [Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)].forEach((v,i)=>$(sizeFields[i]).value=v);
  update();
};
$('screen').onpointerup=$('screen').onpointercancel=()=>{point=null};
function stop(reason='已停止共享',abnormal=false){
  ticket++;
  clearTimeout(interval);clearInterval(guard);
  const old=stream;stream=null;
  if(old)old.getTracks().forEach(t=>{t.onended=t.onmute=null;t.stop()});
  video.srcObject=null;previous=[];point=null;
  $('prompt').hidden=false;$('capture').hidden=true;$('consent').checked=false;
  const was=recording;
  if(was)elapsed+=Math.max(0,Date.now()-start);
  recording=false;
  if(was)event(reason,abnormal);
  status(abnormal?'采集中断':'停止',abnormal?'warn':'');
  msg(reason);buttons();summary();
}
$('stop').onclick=()=>stop();
$('share').onclick=async()=>{
  busy=true;buttons();msg();status('等待选择窗口');
  try{
    const choice=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false,monitorTypeSurfaces:'exclude',selfBrowserSurface:'exclude',surfaceSwitching:'exclude'});
    const tr=choice.getVideoTracks()[0];
    if(tr?.getSettings().displaySurface!=='window'){
      choice.getTracks().forEach(t=>t.stop());
      msg('请只选「窗口」下的独立测试会话，已拒绝整个屏幕、浏览器标签和无法识别的来源。');
      status('请重新选择','warn');return;
    }
    stream=choice;tr.onended=()=>stop('系统已结束共享，请重新选择窗口。',true);
    tr.onmute=()=>{if(recording)stop('共享源暂停输出，已停止记录，请核对空档。',true)};
    video.srcObject=choice;await video.play();
    if(!stream)return;
    $('prompt').hidden=true;$('capture').hidden=false;update();status('请确认选区');msg('尚未采集。只在你点击开始后，框内画面才会送到本机 OCR。');
  }catch(e){
    if(stream)stop('窗口无法正常显示，请重新选择。',true);
    else{msg(e.name==='NotAllowedError'?'未授权共享，未采集任何画面。':'无法共享，请使用本机桌面版 Edge 或 Chrome。');status('未开始')}
  }finally{busy=false;buttons()}
};
let lastDigest='',lastChanged=0,checkpoint=0,lastGood=0,consecutive=0;
async function loop(id){
  if(!recording||ticket!==id)return;
  const now=Date.now();
  if(now-start>=limit){stop('本轮已到 24 小时，请导出并核验，时长不代表完整性。');return}
  if(now<lastTick||now-lastTick>12000){
    event('取样间隔异常，前后相差 '+Math.round((now-lastTick)/1000)+' 秒，请核对缺失。',true);
    lastDigest='';
  }
  lastTick=now;
  try{
    if(!stream?.active||video.videoWidth!==sourceW||video.videoHeight!==sourceH||video.readyState<2){
      stop('窗口尺寸或共享状态已改变，为避免误录其他区域，请重新确认。',true);return;
    }
    if(now-checkpoint>=1800000){
      event('半小时采集检查。累计识别 '+frames+' 帧，画面 '+Math.floor((now-lastChanged)/60000)+' 分钟未变化。');
      checkpoint=now;
    }
    const [x,y,w,h]=coords();
    const c=bitmap(video,sourceW*x/100,sourceH*y/100,sourceW*w/100,sourceH*h/100);
    const px=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',px))).join('-');
    if(id!==ticket)return;
    if(hash===lastDigest&&now-lastGood<120000){
      $('mini').textContent='取样 '+clock(now)+' · 画面未变';
      return;
    }
    if(hash!==lastDigest)lastChanged=now;
    const rows=await recognize(c);
    if(id!==ticket)return;
    frames++;consecutive=0;lastGood=now;lastDigest=hash;
    const result=ChatRows.compare(previous,rows);
    folded+=result.overlap;
    if(!rows.length){
      if(!emptyBefore)event('本帧没有可识别文字，请检查选区。',true);
      status('空白画面','warn');emptyBefore=true;
    }else{
      append(result.added,'窗口',result.review||emptyBefore);previous=rows;emptyBefore=false;
      status('正在记录','good');
    }
    $('mini').textContent='识别 '+clock(now)+' · 新增 '+result.added.length+' 行';summary();
  }catch(e){
    if(id!==ticket)return;
    consecutive++;
    if(e.message==='LIMIT'||consecutive>=3){stop(errText(e)+' 已停止记录。',true);return}
    event(errText(e),true);status('识别重试','warn');lastDigest='';
  }finally{
    if(recording&&ticket===id)interval=setTimeout(()=>loop(id),Math.max(450,3000-(Date.now()-now)));
  }
}
$('run').onclick=()=>{
  if(recording||!stream||!$('consent').checked||!video.videoWidth)return;
  const [x,y,w,h]=coords();
  if(sizeFields.some(n=>!$(n).value||!$(n).checkValidity())||x+w>100||y+h>100||w<5||h<5){
    msg('选区超出边界或过小，请重新框选。');return;
  }
  sourceW=video.videoWidth;sourceH=video.videoHeight;
  recording=true;start=lastTick=lastChanged=checkpoint=Date.now();lastGood=0;lastDigest='';
  consecutive=0;previous=[];emptyBefore=false;
  status('正在记录','good');msg('请保持当前会话可见，不切换聊天。长时间测试建议选择自动存档。');
  event('开始窗口测试，最长 24 小时，未读取此前隐藏的消息。');
  guard=setInterval(()=>{if(recording&&Date.now()-start>=limit)stop('本轮达到 24 小时，需对照测试标记核验。')},1000);
  loop(++ticket);
};
window.addEventListener('pagehide',()=>{if(stream)stop('页面退出，停止共享。',true)});
window.addEventListener('beforeunload',e=>{if(stream||writing||(dirty&&archived<logs.length)){e.preventDefault();e.returnValue=''}});
setInterval(()=>{if(recording)summary()},1000);
paint(0);render();
async function init(){
  if(location.protocol==='file:'){
    $('ocr').textContent='仅文本模式';msg('直接打开文件可以粘贴文字。要用窗口或图片识别，请运行 Start.ps1 并打开它显示的本机网址。');return;
  }
  try{
    const info=await post('health');lang=info.lang;
    $('ocr').textContent='中文 OCR 就绪';$('ocr').className='badge good';
    if(!navigator.mediaDevices?.getDisplayMedia)msg('浏览器不提供窗口共享，可以测试截图或文字导入。');
  }catch(e){$('ocr').textContent='OCR 未连接';msg(failure(e))}
  finally{buttons()}
}
init();
})();
