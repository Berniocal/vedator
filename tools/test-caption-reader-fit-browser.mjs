import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const root=process.cwd();
const require=createRequire(path.join(process.env.VEDATOR_TEST_DEPS||root,'package.json'));
const puppeteer=require('puppeteer-core');
const appPath=process.env.VEDATOR_READER_APP||'app-v2.js';
const tracks=[240,242,367].flatMap(n=>{
  const file=n===242&&process.env.VEDATOR_PRIVATE_TRACK||'captions/episode-'+n+'.json';
  if(!fs.existsSync(file))return [];
  return JSON.parse(fs.readFileSync(file,'utf8')).cues.flatMap((c,i)=>['cs','sk'].map(lang=>({n,i,lang,value:c.text[lang]})).filter(c=>c.value));
});
assert(tracks.length>0);
const samples=process.env.VEDATOR_READER_SAMPLE==='1'?tracks.filter((_,i)=>i%17===0):tracks;
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  if(name==='/sw.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end('');return}
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return}
  let bytes=fs.readFileSync(file);
  if(name==='/app-v2.js'){
    let code=fs.readFileSync(appPath,'utf8');const marker='  function syncCaptionReaderControls(){';
    assert(code.includes(marker));
    code=code.replace(marker,`  window.__readerFitTest=(value,scale,marks=[])=>{
      captionReaderActive=true;captionBookMode=false;
      const overlay=$('#player-caption-reader-overlay-v2');overlay.hidden=false;
      document.body.classList.add('vedator-caption-reading');
      captionReaderValue=value;captionReaderScale=scale;captionReaderReferenceMarks=marks;
      layoutCaptionReader();
    };\n`+marker);
    bytes=Buffer.from(code);
  }
  res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');res.end(bytes);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const executablePath=process.env.CHROME_PATH||(await import(pathToFileURL(require.resolve('@sparticuz/chromium')))).default.executablePath();
const browser=await puppeteer.launch({executablePath:await executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu']});
const errors=[],failures=[],stats=[];
try{
  for(const width of [360,390,1280]){
    const page=await browser.newPage();
    await page.setViewport({width,height:844,isMobile:width<600,hasTouch:width<600});
    await page.setRequestInterception(true);
    page.on('request',r=>r.url().startsWith(base)||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.documentElement.dataset.vedatorV2Ready==='1'&&window.__readerFitTest);
    for(const font of ['system-ui','Arial','DejaVu Sans']){
      const total={width,font,count:0,failures:0,minMargin:Infinity,minSize:Infinity,maxRows:0};
      for(let offset=0;offset<samples.length;offset+=80){
        const result=await page.evaluate(({font,cases})=>{
          const node=document.getElementById('player-caption-reader-text-v2'),overlay=node.parentElement;
          node.style.fontFamily=font;const result={count:0,failures:[],minMargin:Infinity,minSize:Infinity,maxRows:0};
          for(const row of cases)for(const scale of [1,1.3]){
            node.lang=row.lang;window.__readerFitTest(row.value,scale);
            const box=node.getBoundingClientRect(),outer=overlay.getBoundingClientRect(),spans=[...node.querySelectorAll('span.caption-reader-line-v2')];
            const rects=spans.map(s=>s.getBoundingClientRect()),margin=Math.min(...rects.map(r=>Math.min(r.left-outer.left,outer.right-r.right)));
            const size=parseFloat(getComputedStyle(node).fontSize),height=box.height;
            result.count++;result.minMargin=Math.min(result.minMargin,margin);result.minSize=Math.min(result.minSize,size);result.maxRows=Math.max(result.maxRows,spans.length);
            const text=spans.map(s=>s.textContent).join(' ');
            if(text!==row.value.replace(/\s+/g,' ').trim()||!rects.length||margin<8||node.scrollWidth>node.clientWidth+1||rects.some(r=>r.left<box.left-.1||r.right>box.right+.1)||height>outer.height-159||(scale===1&&spans.length>2)){
              result.failures.push({n:row.n,i:row.i,lang:row.lang,scale,margin,size,height,width:box.width,scrollWidth:node.scrollWidth,rows:spans.length});
            }
          }
          return result;
        },{font,cases:samples.slice(offset,offset+80)});
        total.count+=result.count;total.failures+=result.failures.length;total.minMargin=Math.min(total.minMargin,result.minMargin);total.minSize=Math.min(total.minSize,result.minSize);total.maxRows=Math.max(total.maxRows,result.maxRows);failures.push(...result.failures.slice(0,30).map(f=>({width,font,...f})));
      }
      stats.push(total);console.log(JSON.stringify(total));
    }
    await page.close();
  }
}finally{await browser.close();server.close()}
console.log(JSON.stringify({stats,errors,failures:failures.slice(0,50)},null,2));
assert.equal(errors.length,0,'Unexpected browser errors');
assert.equal(stats.reduce((sum,r)=>sum+r.failures,0),0,'Rendered caption reader must not clip words or overflow');
