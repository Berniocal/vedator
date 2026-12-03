import fs from 'node:fs';
import path from 'node:path';
const file='audio-seek-index.json';
const current=JSON.parse(fs.readFileSync(file,'utf8'));
if(current.version!==1)throw Error('Neočekávaná verze zvukového indexu');
const catalog=JSON.parse(fs.readFileSync('episodes.json','utf8')).episodes;
const urls=new Set(catalog.map(x=>x.enclosure).filter(Boolean));
const directory=process.argv[2]||'batch';
let added=0;
for(const name of fs.readdirSync(directory).sort()){
  if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
  const {url,entry}=JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
  if(!urls.has(url)||Object.hasOwn(current.entries,url))continue;
  const {size,duration,anchors}=entry;
  if(!Number.isSafeInteger(size)||size<=0||!Number.isFinite(duration)||duration<5||!Array.isArray(anchors)||!anchors.length||
    anchors[0]?.[1]!==0||duration-anchors.at(-1)?.[1]>1||anchors.some(([b,t],i)=>!Number.isSafeInteger(b)||b<0||b>=size||!Number.isFinite(t)||t<0||t>duration||
      (i>0&&(b<=anchors[i-1][0]||t<=anchors[i-1][1]||t-anchors[i-1][1]>15))))throw Error('Vadný časový index: '+url);
  current.entries[url]=entry;added++;
}
if(added)fs.writeFileSync(file,JSON.stringify(current)+'\n');
const missing=[...urls].filter(u=>!Object.hasOwn(current.entries,u));
console.log(JSON.stringify({added,total:urls.size,covered:urls.size-missing.length,missing},null,2));
