
import fs from 'node:fs';import http from 'node:http';import path from 'node:path';import puppeteer from 'puppeteer-core';import assert from 'node:assert/strict';
const root=process.cwd(),errors=[];
const server=http.createServer((req,res)=>{const p=path.join(root,(new URL(req.url,'http://localhost').pathname==='/'?'/index.html':new URL(req.url,'http://localhost').pathname));if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.writeHead(404);res.end();return}res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.json')?'application/json':'text/html');res.end(fs.readFileSync(p))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p));
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);page.on('pageerror',e=>errors.push(String(e)));
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(base)?r.continue():r.abort());
 await page.evaluateOnNewDocument(()=>localStorage.setItem('vedator-ui-language-v1','cz'));
 await page.goto(base+'/index.html#ask');await page.waitForSelector('#parity-topics-v2 [data-ask-filter]');
 assert(['Může světlo uniknout z černé díry?','Hledat v právě otevřené záložce…'].includes(await page.$eval('#search-v2',e=>e.placeholder)),'Unexpected search placeholder');
 assert.equal(await page.$eval('.tab-v2.active',e=>e.dataset.view),'ask');
 assert.equal(await page.$eval('#ask-submit-v2',e=>e.closest('.controls')!==null),true);
 assert.equal(await page.$eval('#parity-topics-v2',e=>e.closest('.panel')!==null),true,'Ask filter row must be inside the top panel');
 await page.click('#parity-topics-v2 [data-ask-filter="question"]');
 assert.equal(await page.$eval('#parity-topics-v2 .ask-filter-v2.active',e=>e.dataset.askFilter),'question');
 await page.click('#parity-topics-v2 [data-ask-filter="all"]');
 const loading=await page.evaluate(()=>document.documentElement.dataset.vedatorAskLoading==='1');
 if(loading){
  assert(/\d+\s*%/.test(await page.$eval('#ask-status-v2',e=>e.textContent)),'Loading percentage must be visible');
  await page.click('.tab-v2[data-view="episodes"]');assert.equal(await page.$eval('.tab-v2.active',e=>e.dataset.view),'episodes');
  await page.click('.tab-v2[data-view="ask"]');assert.equal(await page.$eval('.tab-v2.active',e=>e.dataset.view),'ask');
 }
 await page.waitForFunction(()=>document.documentElement.dataset.vedatorAskReady==='1',{timeout:20000});
 assert.equal(await page.$eval('#ask-status-v2',e=>e.textContent),'');
 assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ask-suggestion],#ask-heading-v2,#ask-note-v2').length),0);
 const introState=await page.$eval('#ask-intro-v2',e=>({hidden:e.classList.contains('hidden'),insidePanel:Boolean(e.closest('.panel')),directlyBelowPanel:e.previousElementSibling?.classList.contains('panel')||false,text:e.textContent}));
 assert.equal(introState.hidden,false,'Ask helper sentence must be visible initially');
 assert.equal(introState.insidePanel,false,'Ask helper sentence must be outside the top panel');
 assert.equal(introState.directlyBelowPanel,true,'Ask helper sentence must be directly below the top panel');
 assert(introState.text.includes('Vedátoři'),'Ask helper sentence text missing');
 await page.type('#search-v2','kolik váží Slunce');
 assert.equal(await page.$eval('#ask-intro-v2',e=>e.classList.contains('hidden')),false,'Helper sentence must stay visible before Hledat');
 await page.click('#ask-submit-v2');await page.waitForSelector('.ask-card-v2');
 assert.equal(await page.$eval('#ask-intro-v2',e=>e.classList.contains('hidden')),true,'Helper sentence must hide after Hledat');
 for(const width of [390,320,1280]){
  await page.setViewport({width,height:844,isMobile:true,hasTouch:true});
  const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  assert(dimensions.scroll<=dimensions.width+1,'Page overflow at '+width+': '+JSON.stringify(dimensions));
  const card=await page.$eval('.ask-card-v2',e=>{const a=e.querySelector('.ask-actions-v2'),play=a.querySelector('.play'),more=a.querySelector('[data-ask-answer]'),link=a.querySelector('a'),rect=x=>{const b=x.getBoundingClientRect();return{width:b.width,left:b.left,top:b.top}};return{actions:rect(a),play:rect(play),more:rect(more),link:rect(link),playText:play.textContent,moreWeight:getComputedStyle(more).fontWeight,linkWeight:getComputedStyle(link).fontWeight,titleMarks:e.querySelectorAll('h2 mark').length,answerMarks:e.querySelectorAll('.ask-answer-v2 mark').length}});
  assert.equal(card.playText,'▶ Přehrát');assert(Number(card.moreWeight)>=700&&Number(card.linkWeight)>=700);
  assert(Math.abs(card.link.width-card.actions.width)<1,'Catalog link must fill the whole card action row');assert(Math.abs(card.play.top-card.more.top)<1,'Play and read-more must share the first row');assert(card.link.top>card.play.top);assert(card.titleMarks>0&&card.answerMarks>0);
 }
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await page.evaluate(()=>{document.documentElement.dataset.theme='dark';document.querySelector('.tab-v2[data-view=ask]').scrollIntoView({block:'nearest',inline:'center'})});await new Promise(r=>setTimeout(r,250));
 const darkHit=await page.$eval('.ask-card-v2 mark',e=>({background:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color}));assert.deepEqual(darkHit,{background:'rgb(138, 109, 0)',color:'rgb(255, 244, 179)'});
 await page.click('#theme-toggle-v2');const lightHit=await page.$eval('.ask-card-v2 mark',e=>({background:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color}));assert.deepEqual(lightHit,{background:'rgb(255, 230, 107)',color:'rgb(23, 23, 23)'});await page.click('#theme-toggle-v2');
 fs.mkdirSync('mobile-browser-artifacts',{recursive:true});await page.screenshot({path:'mobile-browser-artifacts/ask-mobile.png',fullPage:false});
 await page.click('.ask-card-v2 [data-ask-answer]');assert.equal(await page.$eval('.ask-card-v2 [data-ask-answer]',e=>e.getAttribute('aria-expanded')),'true');
 await page.$eval('.ask-card-v2 a',e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await page.locator('.ask-card-v2 a').setWaitForStableBoundingBox(true).click();await page.waitForFunction(()=>['questions','nonquestions'].includes(document.querySelector('.tab-v2.active').dataset.view));
 await page.evaluate(()=>document.querySelector('.tab-v2[data-view="ask"]').click());
 assert.equal(await page.$eval('#search-v2',e=>e.value),'kolik váží Slunce');
 await page.$eval('.ask-card-v2 a',e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await page.locator('.ask-card-v2 a').setWaitForStableBoundingBox(true).click();await page.waitForFunction(()=>['questions','nonquestions'].includes(document.querySelector('.tab-v2.active').dataset.view));
 await page.evaluate(()=>document.querySelector('.tab-v2[data-view=ask]').click());
 // Catalog navigation retains a scrolled position. Stabilize the real header
 // control before the physical language-switch click in the production PWA.
 await page.$eval('[data-lang="sk"]',e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
 await page.locator('[data-lang="sk"]').setWaitForStableBoundingBox(true).click();assert.equal(await page.$eval('#ask-submit-v2',e=>e.textContent),'Hľadať');
 await page.evaluate(()=>document.querySelector('.tab-v2[data-view=episodes]').click());
 assert.equal(await page.$eval('#ask-submit-v2',e=>e.classList.contains('hidden')),true);
 const otherTop=await page.$eval('#search-v2',e=>e.getBoundingClientRect().top);
 await page.evaluate(()=>document.querySelector('.tab-v2[data-view=ask]').click());
 const askTop=await page.$eval('#search-v2',e=>e.getBoundingClientRect().top);assert(Math.abs(askTop-otherTop)<1,'Search moves between tabs');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,widths:[320,390,1280],mobileReadMore:true,catalogLink:true,queryRetained:true,languageSwitch:true,errors}));
}finally{await browser.close();await new Promise(r=>server.close(r))}

