import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {MP3Frames} from '../continuous-audio.mjs';
const catalog=JSON.parse(fs.readFileSync(process.env.EPISODES||'episodes.json')).episodes;
const {entries}=JSON.parse(fs.readFileSync(process.env.INDEX||'audio-seek-index.json'));
const output=process.env.OUTPUT||'batch';
fs.mkdirSync(output,{recursive:true});
const key=u=>createHash('sha256').update(u).digest('hex');
const jobs=new Map();
for(const e of catalog)if(e.enclosure&&!Object.hasOwn(entries,e.enclosure))jobs.set(e.enclosure,e);
const all=[...jobs.entries()];
const shards=Number(process.env.SHARDS)||1, shard=Number(process.env.SHARD)||0;
let list=all.filter((x,i)=>i%shards===shard&&!fs.existsSync(output+'/'+key(x[0])+'.json'));
if(process.env.LIMIT)list=list.slice(0,Number(process.env.LIMIT));
let pos=0,ok=0,fail=0;
const sleep=t=>new Promise(r=>setTimeout(r,t));
async function get(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.hostname!=='mcdn.podbean.com'||!u.pathname.endsWith('.mp3'))throw Error('Nepodporovaný veřejný zdroj');
 const proc=spawn('curl',['--silent','--show-error','--fail','--location','--max-redirs','5','--proto','=https','--proto-redir','=https','--connect-timeout','9','--max-time','240','--speed-time','15','--speed-limit','10000',url],{stdio:['ignore','pipe','pipe']});
 let stderr='';
 proc.stderr.on('data',b=>{stderr=(stderr+b.toString()).slice(-800)});
 const done=new Promise(resolve=>proc.once('close',code=>resolve(code)));
 let size=0;
 const index={anchors:[]},reader=new MP3Frames(index);
 for await(const buf of proc.stdout){reader.feed(buf);size+=buf.length}
 const status=await done;
 if(status!==0)throw Error(stderr.trim()||'curl returned '+status);
 if(!Number.isFinite(reader.time)||reader.time<5||index.anchors.length<10||reader.offset/size<.98||size/reader.time<1800||size/reader.time>55000)throw Error('Nevěrohodné MP3');
 let last=-Infinity;
 const anchors=index.anchors.filter((a,i)=>{if(a.time-last<14&&i!==index.anchors.length-1)return false;last=a.time;return true}).map(a=>[a.offset,Number(a.time.toFixed(6))]);
 if(anchors[0][1]!==0||reader.time-anchors.at(-1)[1]>1||anchors.some(([b,t],i)=>b<0||b>=size||i&&(b<=anchors[i-1][0]||t<=anchors[i-1][1])))throw Error('Vadný index');
 return {size,duration:Number(reader.time.toFixed(6)),anchors};
}
async function worker(){
 for(;;){
   const item=list[pos++];
   if(!item)return;
   const [u,e]=item;
   for(let tries=1;tries<=3;tries++){
     try{
       const r=await get(u);
       const path=output+'/'+key(u);
       fs.writeFileSync(path+'.tmp',JSON.stringify({url:u,episode:e.number,entry:r})+'\n');
       fs.renameSync(path+'.tmp',path+'.json');ok++;console.log('OK',e.number,r.size,r.duration);break;
     }catch(err){
       if(tries===3){fail++;console.warn('FAIL',e.number,u,err.message);}
       else {console.warn('RETRY',e.number,tries,err.message);await sleep(1000*tries+Math.random()*1800);}
     }
   }
 }
}
console.log('START',list.length,'of',all.length);
await Promise.all(Array.from({length:Math.min(Number(process.env.WORKERS)||5,list.length)},worker));
console.log('DONE',{ok,fail});
