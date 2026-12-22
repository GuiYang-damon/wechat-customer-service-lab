'use strict';
// No dependencies. The listener accepts frames from this page on this PC only.
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const readline = require('node:readline');
const {spawn} = require('node:child_process');
const ps = path.resolve(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
function openReader() {
  const exe = fs.realpathSync(ps);
  const cp = spawn(exe,['-NoLogo','-NonInteractive','-NoProfile','-File',path.join(__dirname,'recognize.ps1')], {windowsHide:true,stdio:['pipe','pipe','pipe']});
  let current, stopped = false;
  function result(err, data) {
    if(!current) return;
    const q=current;current=null;clearTimeout(q.timer);
    if(err) q.reject(new Error(err)); else q.resolve(data);
  }
  function expect(ms){
    if(current||stopped) return Promise.reject(new Error(stopped?'OCR_OFFLINE':'OCR_BUSY'));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{result('OCR_TIMEOUT'); close()},ms);
      current={resolve,reject,timer};
    });
  }
  const rl=readline.createInterface({input:cp.stdout});
  rl.on('line',line=>{
    try {
      const data=JSON.parse(Buffer.from(line,'base64').toString('utf8'));
      result(data.error,data);
    } catch {result('OCR_INVALID')}
  });
  // Do not copy personal text or images into terminal logs.
  cp.stderr.resume();
  cp.on('error',()=>{stopped=true; result('OCR_INIT')});
  cp.stdin.on('error',()=>{result('OCR_OFFLINE')});
  cp.on('exit',()=>{stopped=true;result('OCR_OFFLINE')});
  function close(){stopped=true;cp.stdin.end();rl.close();if(cp.exitCode===null)cp.kill()}
  const ready=expect(16000);
  return {ready,close,get stopped(){return stopped},get busy(){return !!current}, scan(png){
    if(stopped || current) return Promise.reject(new Error(stopped?'OCR_OFFLINE':'OCR_BUSY'));
    const promise=expect(14000);cp.stdin.write(png.toString('base64')+'\n');return promise;
  }};
}
function validFrame(b){
  return b.length>32 && b.subarray(0,16).equals(Buffer.from('89504e470d0a1a0a0000000d49484452','hex'))
    && b.readUInt32BE(16)>0 && b.readUInt32BE(16)<=3000 && b.readUInt32BE(20)>0 && b.readUInt32BE(20)<=3000
    && b.readUInt32BE(16)*b.readUInt32BE(20)<=5000000 && !b.includes(Buffer.from('acTL'));
}
async function serve(port=0) {
  const key=crypto.randomBytes(24).toString('hex');
  const assets=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/engine.js',['engine.js','text/javascript']],['/style.css',['style.css','text/css']]]);
  let origin, reader, occupied=false;
  const server=http.createServer({maxHeaderSize:4096},async(req,res)=>{
    const reply=(status,value,mime='application/json')=>{
      if(res.writableEnded)return;
      res.writeHead(status,{
        'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'Permissions-Policy':'camera=(), microphone=(), geolocation=(), display-capture=(self)',
        'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'
      });
      res.end(typeof value==='string'?value:JSON.stringify(value));
    };
    const fail=(code,error)=>reply(code,{error});
    if('http://'+req.headers.host!==origin || (req.headers.origin && req.headers.origin!==origin)
       || (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])))return fail(403,'LOCAL_ONLY');
    if(req.method==='GET' && assets.has(req.url)) {
      const [name,mime]=assets.get(req.url);
      try {return reply(200,fs.readFileSync(path.join(__dirname,name),'utf8').replace('__LOCAL_KEY__',key),mime)}
      catch {return fail(500,'ASSET')}
    }
    if(req.method!=='POST'||!['/ocr','/health'].includes(req.url)) return fail(404,'MISSING');
    if(req.headers.origin!==origin || req.headers['x-local-test']!==key) return fail(403,'BAD_SESSION');
    const size=Number(req.headers['content-length']);
    if(!Number.isInteger(size)||size<0||size>8000000||req.headers['transfer-encoding'])return fail(413,'FRAME_TOO_LARGE');
    if(req.url==='/ocr' && req.headers['content-type']!=='image/png')return fail(415,'PNG_ONLY');
    if(occupied) return fail(429,'OCR_BUSY');
    occupied=true;
    try{
      const chunks=[];for await (const chunk of req) chunks.push(chunk);
      const bytes=Buffer.concat(chunks);
      if(req.url==='/ocr'&&!validFrame(bytes))return fail(400,'BAD_PNG');
      if(!reader||reader.stopped) reader=openReader();
      const info=await reader.ready;
      if(req.url==='/health')return reply(200,{lang:info.lang});
      return reply(200,await reader.scan(bytes));
    }catch(e){
      if(reader){reader.close();reader=null}
      return fail(503,['OCR_INIT','NO_ZH_OCR','OCR_TIMEOUT','OCR_FRAME'].includes(e.message)?e.message:'OCR_OFFLINE');
    }finally{occupied=false}
  });
  server.requestTimeout=18000;server.headersTimeout=10000;
  server.on('close',()=>reader?.close());
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok)});
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,server,stop:()=>{server.close();server.closeAllConnections();reader?.close()}};
}
module.exports={serve,validFrame,openReader};
if(require.main===module) {
  serve(Number(process.argv[2]||0)).then(({origin,stop})=>{
    console.log('本机会话记录台  '+origin+'/  ·  仅本机可访问。保持此窗口运行，按 Ctrl+C 停止。');
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
  }).catch(e=>{console.error(e.code||'LOCAL_START_FAILED');process.exitCode=1});
}
