'use strict';
(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.ChatRows=factory();
})(globalThis,function(){
  const normalized=s=>String(s||'').normalize('NFC').replace(/\s+/g,' ').trim()
    .replace(/([\u3400-\u9fff]) (?=[\u3400-\u9fff])/g,'$1')
    .replace(/\s+([。！？、，：；])/g,'$1');
  function scanRows(frame){
    if(!Array.isArray(frame.rows))throw Error('BAD_FRAME');
    return frame.rows.map(row=>({text:normalized(row.t),y:row.y,x:row.x,
      side:row.x>=frame.w*.53?'右侧':row.r<=frame.w*.48?'左侧':'待核'}))
      .filter(row=>row.text.length).sort((a,b)=>a.y-b.y||a.x-b.x)
      .map(({text,side})=>({text,side}));
  }
  const rowId=r=>r.side+'|'+r.text;
  // Only fold overlap between neighbouring views. Do not collapse same text sent twice in one view.
  function compare(previous,current){
    if(!current.length)return {added:[],overlap:0,review:false};
    const a=previous.map(rowId),b=current.map(rowId);
    for(let k=Math.min(a.length,b.length);k>0;k--){
      if(a.slice(-k).every((s,i)=>b[i]===s)){
        return {added:current.slice(k),overlap:k,review:false};
      }
    }
    // Partial views, scrolling back and OCR changes require review.
    const subset=a.length>=b.length && a.some((_,i)=>b.every((s,j)=>a[i+j]===s));
    if(subset) return {added:[],overlap:b.length,review:true};
    return {added:current,overlap:0,review:!!a.length};
  }
  function parseText(t){
    const lines=String(t).replace(/^\uFEFF/,'').split(/\r?\n/);
    return lines.map(s=>s.trim()).filter(Boolean).map(s=>({side:'原文',text:s}));
  }
  const escapeCell=v=>{
    let s=String(v??'');
    if(/^[\s\uFEFF]*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  function csv(rows){
    return '\uFEFF'+[['序号','本机采集时间 ISO','来源','画面位置','核对','内容'],...rows.map(r=>[r.i,r.time,r.source,r.side,r.review?'需核对':'',r.text])]
      .map(line=>line.map(escapeCell).join(',')).join('\r\n');
  }
  function reconcile(rows,last){
    if(!Number.isInteger(last)||last<1||last>999)throw new RangeError('1–999');
    const ids=Array(last+1).fill(0),missing=[],repeats=[];
    for(const row of rows){
      if(!['窗口','截图','文本','粘贴'].includes(row.source))continue;
      const found=row.text.trim().match(/^T\s*([0-9]\s*[0-9]\s*[0-9])$/i);
      if(found){
        const n=Number(found[1].replace(/\s/g,''));
        if(n>0&&n<=last)ids[n]++;
      }
    }
    for(let i=1;i<=last;i++){
      const marker='T'+String(i).padStart(3,'0');
      if(!ids[i])missing.push(marker);
      if(ids[i]>1)repeats.push(marker);
    }
    return {seen:last-missing.length,missing,repeats};
  }
  return {compare,scanRows,parseText,csv,normalized,reconcile};
});
