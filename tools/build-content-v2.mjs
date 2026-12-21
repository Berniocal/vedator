import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

const ROOT=process.cwd();
const FAQ=[362,361,358,350,346,340,337,332,326,319,313,300,295,289,284,278,272,270,263,257,248,244,226,218,211,203,190,179,170,158,143,138,133,128,119,112,100,89,82,75,69,60,51,35,26,17];
const EXTRA_NONQUESTION_EPISODES=[1513,1514,363,360,359,1703,1702,1701,41,40,39,38,37,36,34,33,32,20,21,22,23,24,25,27,28,29,30,31,42,43,44,45,46,47,48,49,50,52,53,54,55,56,57,58,59,61,62,63,64,65,66,67,68,331,333,334,335,336,338,339,341,342,344,345,347,357,19,18,16,14,13,12,15,11,10,9,8,7,6,5,4,3,2,1];

const read=name=>fs.readFileSync(path.join(ROOT,name),'utf8');
const exists=name=>fs.existsSync(path.join(ROOT,name));
const rootFiles=()=>fs.readdirSync(ROOT,{withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>entry.name);

function scanLiteral(source,start){
  let i=start;
  while(/\s/.test(source[i]||''))i++;
  const open=source[i];
  const close=open==='['?']':open==='{'?'}':null;
  if(!close)throw new Error(`Expected object/array literal near ${source.slice(i,i+40)}`);
  let depth=0,quote=null,escape=false,lineComment=false,blockComment=false;
  for(let p=i;p<source.length;p++){
    const ch=source[p],next=source[p+1];
    if(lineComment){if(ch==='\n')lineComment=false;continue}
    if(blockComment){if(ch==='*'&&next==='/'){blockComment=false;p++}continue}
    if(quote){
      if(escape){escape=false;continue}
      if(ch==='\\'){escape=true;continue}
      if(ch===quote){quote=null;continue}
      continue;
    }
    if(ch==='/'&&next==='/'){lineComment=true;p++;continue}
    if(ch==='/'&&next==='*'){blockComment=true;p++;continue}
    if(ch==='"'||ch==="'"||ch==='`'){quote=ch;continue}
    if(ch===open)depth++;
    else if(ch===close){
      depth--;
      if(depth===0)return source.slice(i,p+1);
    }
  }
  throw new Error('Unclosed literal');
}

function assignedLiteral(source,name){
  const patterns=[
    new RegExp(`(?:const|let|var)\\s+${name}\\s*=`),
    new RegExp(`window\\.${name.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')}\\s*=`)
  ];
  for(const re of patterns){
    const m=re.exec(source);
    if(!m)continue;
    return scanLiteral(source,m.index+m[0].length);
  }
  return null;
}

function evalLiteral(literal,label){
  try{return vm.runInNewContext(`(${literal})`,Object.create(null),{timeout:1000})}
  catch(error){throw new Error(`${label}: ${error.message}`)}
}

function seconds(value){
  const parts=String(value||'').match(/\d{1,2}:\d{2}(?::\d{2})?/)?.[0].split(':').map(Number);
  if(!parts)return 0;
  return parts.length===3?parts[0]*3600+parts[1]*60+parts[2]:parts[0]*60+parts[1];
}
function formatSeconds(value){
  const s=Math.max(0,Math.floor(Number(value)||0)),h=Math.floor(s/3600),m=Math.floor((s%3600)/60),r=s%60;
  return h?`${h}:${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}`:`${m}:${String(r).padStart(2,'0')}`;
}
function normalizeQuestion(item,episode,order,lang='cs'){
  if(Array.isArray(item)){
    const [time,title,points]=item;
    const raw=seconds(time),seek=Math.max(0,raw-5);
    return {episode,order,lang,time:formatSeconds(seek),sourceTime:String(time||'0:00'),seconds:seek,title:String(title||`Otázka ${order+1}`),points:Array.isArray(points)?points.map(String):[]};
  }
  const raw=seconds(item?.time),seek=Math.max(0,raw-5);
  return {episode,order,lang,time:formatSeconds(seek),sourceTime:String(item?.time||'0:00'),seconds:seek,title:String(item?.title||item?.question||`Otázka ${order+1}`),points:Array.isArray(item?.points)?item.points.map(String):Array.isArray(item?.items)?item.items.map(String):[]};
}

function parseEpisodeQuestions(episode,indexSummaries){
  if(episode===300){
    const sections=indexSummaries?.[300]?.sections||indexSummaries?.['300']?.sections;
    if(!Array.isArray(sections))throw new Error('Episode 300 sections missing in index SUMMARIES');
    return {cs:sections.map((item,i)=>normalizeQuestion(item,episode,i,'cs'))};
  }
  const file=`episode-${episode}-summary.js`;
  if(!exists(file))throw new Error(`${file} missing`);
  const code=read(file);
  for(const name of ['DATA','QUESTIONS','items']){
    const literal=assignedLiteral(code,name);
    if(!literal)continue;
    const data=evalLiteral(literal,file);
    if(name==='DATA'){
      if(data&&Array.isArray(data.cs))return {
        cs:data.cs.map((x,i)=>normalizeQuestion(x,episode,i,'cs')),
        ...(Array.isArray(data.sk)?{sk:data.sk.map((x,i)=>normalizeQuestion(x,episode,i,'sk'))}:{})
      };
      continue;
    }
    if(Array.isArray(data))return {cs:data.map((x,i)=>normalizeQuestion(x,episode,i,'cs'))};
  }
  throw new Error(`No static question data found in ${file}`);
}

function stripHtml(value){
  return String(value||'')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&')
    .replace(/&quot;/gi,'"')
    .replace(/&#39;/gi,"'")
    .replace(/\s+/g,' ')
    .trim();
}
function cleanDescription(value){
  const text=stripHtml(value);
  const cut=text.search(/Podcast vzniká v spolupráci so SME/i);
  return (cut>=0?text.slice(0,cut):text).trim();
}
function textKey(value){return String(value||'').replace(/\s+/g,' ').trim()}
function titleKey(value){return textKey(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}

function parseBaseNonQuestions(){
  const code=read('nonquestions-data.js');
  const marker='window.__vedatorNonQuestionsDataPayload=';
  const at=code.indexOf(marker);
  if(at<0)throw new Error('nonquestions payload assignment missing');
  return evalLiteral(scanLiteral(code,at+marker.length),'nonquestions-data.js');
}

function parseGlobalArray(file,globalName){
  if(!exists(file))return null;
  const code=read(file);
  const literal=assignedLiteral(code,globalName);
  return literal?evalLiteral(literal,file):null;
}

function parseExtraNonQuestion(episode){
  if(episode===334||episode===335){
    const cs=parseGlobalArray(`episode-${episode}-summary-data-cs.js`,`__vedatorEpisode${episode}SummaryCS`);
    const sk=parseGlobalArray(`episode-${episode}-summary-data-sk.js`,`__vedatorEpisode${episode}SummarySK`);
    if(Array.isArray(cs)||Array.isArray(sk))return {cs:Array.isArray(cs)?cs:[],sk:Array.isArray(sk)?sk:[]};
  }
  const file=`episode-${episode}-summary.js`;
  if(!exists(file))return null;
  const code=read(file);
  const literal=assignedLiteral(code,'DATA');
  if(!literal)return null;
  const data=evalLiteral(literal,file);
  if(data&&Array.isArray(data.cs))return data;
  return null;
}

function episodeTranslationValue(item){
  if(!item||typeof item!=='object')return null;
  const skTitle=String(item.skTitle||'').trim(),csTitle=String(item.csTitle||'').trim();
  const skDescription=String(item.skLead||item.skDescription||'').trim();
  const csDescription=String(item.csLead||item.csDescription||'').trim();
  if(!skTitle&&!csTitle&&!skDescription&&!csDescription)return null;
  return {skTitle,csTitle,skDescription,csDescription};
}

// Translation object keys were historically used as local series ordinals.
// Resolve them to the same stable IDs as the RSS build, not regular podcast 8–15.
const SPECIAL_TRANSLATION_BASES={vesmir:1700,genetika:1800,veda:1900};
function specialTranslationInfo(item){
  for(const title of [item.skTitle,item.csTitle]){
    const value=String(title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
    for(const [re,kind] of [
      [/^rozhovory o vesmir[eu]\s+(\d+)\b/,'vesmir'],
      [/^geneticky special\s+(\d+)\b/,'genetika'],
      [/^(?:zijem vedu|ziji vedu) special\s+(\d+)\b/,'veda']
    ]){
      const m=value.match(re);
      if(m)return {kind,ordinal:Number(m[1]),number:SPECIAL_TRANSLATION_BASES[kind]+Number(m[1])};
    }
  }
  return null;
}
function translationObjectNumber(raw,item,file){
  const value=String(raw||'').trim().toLowerCase();
  const alias=value.match(/^(vesmir|genetika|veda):(\d+)$/);
  const info=specialTranslationInfo(item);
  const fail=message=>{const error=new Error(`${file}: ${message}`);error.code='TRANSLATION_IDENTITY';throw error};
  if(alias){
    const number=SPECIAL_TRANSLATION_BASES[alias[1]]+Number(alias[2]);
    if(!Number.isInteger(number)||number>=2048||Number(alias[2])<1||Number(alias[2])>99)fail(`Invalid special translation reference ${raw}`);
    if(info&&number!==info.number)fail(`Reference ${raw} disagrees with special title ${item.csTitle||item.skTitle}`);
    return number;
  }
  const number=Number(value);
  if(!Number.isInteger(number)||number<=0)return 0;
  if(info){
    if(info.ordinal<1||info.ordinal>99||info.number>=2048)fail(`Invalid special title ${item.csTitle||item.skTitle}`);
    if(number!==info.ordinal&&number!==info.number)fail(`Episode key ${raw} disagrees with special title ${item.csTitle||item.skTitle}`);
    return info.number;
  }
  return number;
}
function collectEpisodeTranslations(){
  const byNumber=new Map(),byTitle=new Map(),files=[];
  for(const file of rootFiles().filter(name=>/^episode-translations-.*\.js$/.test(name)&&name!=='episode-translations-loader.js').sort()){
    const code=read(file);files.push(file);
    try{
      const plural=assignedLiteral(code,'TRANSLATIONS');
      if(plural){
        const value=evalLiteral(plural,file);
        if(Array.isArray(value)){
          for(const raw of value){
            const item=episodeTranslationValue(raw);if(!item)continue;
            if(item.skTitle)byTitle.set(titleKey(item.skTitle),item);
            if(item.csTitle)byTitle.set(titleKey(item.csTitle),item);
          }
        }else if(value&&typeof value==='object'){
          for(const [key,raw] of Object.entries(value)){
            const item=episodeTranslationValue(raw);if(!item)continue;
            const number=translationObjectNumber(key,item,file);
            if(number>0)byNumber.set(number,item);
            if(item.skTitle)byTitle.set(titleKey(item.skTitle),item);
            if(item.csTitle)byTitle.set(titleKey(item.csTitle),item);
          }
        }
      }
      const singular=assignedLiteral(code,'TRANSLATION');
      if(singular){
        const item=episodeTranslationValue(evalLiteral(singular,file));
        if(item){
          const titleNumber=Number((item.skTitle||item.csTitle).match(/Vedátorský podcast\s+(\d+)/i)?.[1]||0);
          const fileNumber=Number(file.match(/^episode-translations-(\d+)\.js$/)?.[1]||0);
          const number=titleNumber||fileNumber;
          if(number)byNumber.set(number,item);
          if(item.skTitle)byTitle.set(titleKey(item.skTitle),item);
          if(item.csTitle)byTitle.set(titleKey(item.csTitle),item);
        }
      }
    }catch(error){if(error.code==='TRANSLATION_IDENTITY')throw error;console.warn(`Translation parse skipped: ${error.message}`)}
  }
  return {byNumber,byTitle,files};
}

function collectQuestionTranslationPairs(){
  const lookup=new Map(),files=[];
  for(const file of rootFiles().filter(name=>/^question-translations-.*\.js$/.test(name)).sort()){
    const code=read(file),literal=assignedLiteral(code,'PAIRS');
    if(!literal)continue;
    try{
      const pairs=evalLiteral(literal,file);
      if(!Array.isArray(pairs))continue;
      files.push(file);
      for(const pair of pairs){
        if(!Array.isArray(pair)||pair.length<2)continue;
        const cs=String(pair[0]??'').trim(),sk=String(pair[1]??'').trim();
        if(!cs&&!sk)continue;
        const value={cs,sk};
        if(cs)lookup.set(textKey(cs),value);
        if(sk)lookup.set(textKey(sk),value);
      }
    }catch(error){console.warn(`Question translation parse skipped: ${error.message}`)}
  }
  return {lookup,files};
}

const SERIES_RULES=[
  [{cs:'FAQ – dobré otázky',sk:'FAQ – dobré otázky'},e=>/\bfaq\b/i.test(e.title)||[138,300,361].includes(Number(e.number))],
  [{cs:'Rozhovory o vesmíru',sk:'Rozhovory o vesmíre'},e=>String(e.title).toLowerCase().includes('rozhovory o vesm')],
  [{cs:'Žiji vědu',sk:'Žijem vedu'},e=>String(e.title).toLowerCase().includes('žijem vedu')||String(e.title).toLowerCase().includes('zijem vedu')],
  [{cs:'Nobelovy ceny',sk:'Nobelove ceny'},e=>/nobel/i.test(e.title)&&!/ig nobel/i.test(e.title)],
  [{cs:'Ig Nobelovy ceny',sk:'Ig Nobelove ceny'},e=>/ig nobel/i.test(e.title)],
  [{cs:'Matematika',sk:'Matematika'},e=>new Set([91,93,98,113,115,116,117,118,156,181,198,201,216,249,282,286,328,329,336]).has(Number(e.number))],
  [{cs:'Teorie her',sk:'Teória hier'},e=>[29,105,120,245,254].includes(Number(e.number))],
  [{cs:'Černé díry',sk:'Čierne diery'},e=>[296,227,173,132,104,68].includes(Number(e.number))],
  [{cs:'Temná hmota a energie',sk:'Tmavá hmota a energia'},e=>[210,182,145,48,2].includes(Number(e.number))],
  [{cs:'Částice',sk:'Častice'},e=>[10,34,163,175,180,187,225].includes(Number(e.number))]
];

const episodePayload=JSON.parse(read('episodes.json'));
const sourceEpisodes=Array.isArray(episodePayload)?episodePayload:episodePayload.episodes;
if(!Array.isArray(sourceEpisodes)||sourceEpisodes.length<300)throw new Error(`Invalid episodes catalog (${sourceEpisodes?.length||0})`);
const episodeTranslationData=collectEpisodeTranslations();
const positiveSourceNumbers=new Set(sourceEpisodes.map(e=>Number(e.number)||0).filter(number=>number>0));
const usedSpecialNumbers=new Set();
// RSS GUID -> fixed playback ID. Stable across reordering, titles, and RSS refreshes.
// These IDs are internal; public episode numbers and titles remain unchanged.
const FIXED_UNNUMBERED_IDS=new Map([
  ["vedatorskypodcast.podbean.com/a21e9635-db31-3d26-a8cc-8e8bfeacd06c", 1501], // Vedátorský špeciál – Dungeon Vedátor
  ["vedatorskypodcast.podbean.com/98733858-4390-30e7-bc2f-332e12e6cef4", 1502], // Posledná šanca (so spoilermi)
  ["vedatorskypodcast.podbean.com/985a02e0-47dc-35f4-85a0-628a788f7bd9", 1503], // Vedátorský labák je spustený 🚀
  ["vedatorskypodcast.podbean.com/81702fb2-8405-32db-92a1-179ed982d47e", 1504], // Tajná pozvánka
  ["vedatorskypodcast.podbean.com/99da7bc3-8ba0-3ea0-aca0-dd3ccf5af41d", 1505], // Vedátorský špeciál – Ako znie vesmír?
  ["vedatorskypodcast.podbean.com/73b4813c-ef03-38d4-8c05-30169394e85b", 1506], // Vedátorský špeciál – Kúsky reality
  ["vedatorskypodcast.podbean.com/48b3b261-64cc-386e-8d32-1a0d4076f39f", 1507], // Vedátorský podcast – Interview with David Eicher
  ["vedatorskypodcast.podbean.com/ee89c25b-9d94-3f84-a412-3ec94f1c59c1", 1508], // Vedátorský špeciál – Zelená energia
  ["vedatorskypodcast.podbean.com/51a7d710-5c52-3c86-a60a-1812fe5a87d9", 1509], // Vedátorský špeciál – Vďaka čomu sú jadrové elektrárne bezpečné?
  ["vedatorskypodcast.podbean.com/d9ef3462-499c-36f2-97d6-561acfa27863", 1510], // Vedátorský špeciál – Obyčajné zázraky (ukážka z knihy)
  ["vedatorskypodcast.podbean.com/4f19a8cb-d5c5-304a-ad61-200f56d0e2b0", 1511], // Vedátorský špeciál  – Prenos signálu vzduchom
  ["vedatorskypodcast.podbean.com/fb9f1ece-e3f1-32a9-9fa3-2d3b0b4fabc0", 1512], // Vedátorský špeciál – Astrológia
  ["vedatorskypodcast.podbean.com/18069dae-6933-35c4-9b1c-5a3a77bd94d5", 1513], // Vedátorský špeciál – Prečo je v nealko pive alkohol?
  ["vedatorskypodcast.podbean.com/1f91b174-a2c1-33c9-9da6-aba875312359", 1514], // Vedátorský špeciál – Udržateľnosť, prípadová štúdia: IKEA
]);
function unlistedSpecialIdentity(episode){
  const guid=String(episode.id||'').trim();
  if(!guid||!episode.enclosure)throw new Error(`Unnumbered episode lacks GUID/audio: ${episode.title}`);
  let number=FIXED_UNNUMBERED_IDS.get(guid);
  if(!number){
    // Future standalones are assigned a stable GUID-based ID in a separate range.
    // On the rare hash collision, fail build instead of linking the wrong audio.
    let hash=2166136261;
    for(let i=0;i<guid.length;i++)hash=Math.imul(hash^guid.charCodeAt(i),16777619);
    number=1515+(hash>>>0)%185; // IDs 1515..1699, below question reference 2048.
  }
  if(positiveSourceNumbers.has(number)||usedSpecialNumbers.has(number))throw new Error(`Unnumbered playback ID collision: ${number} (${episode.title}, ${guid})`);
  usedSpecialNumbers.add(number);
  return {number,unnumbered:true};
}
// RSS accidentally published two different episodes as 142. Keep the old
// reference for the nuclear episode; reserve a stable ID for Webb by RSS GUID.
// Never derive this from feed order: daily refreshes must preserve saved refs.
const DUPLICATE_EPISODE_IDS=new Map([
  ['vedatorskypodcast.podbean.com/16637ee2-55d2-330a-96db-861b1b9f1c10',1642],
  ['vedatorskypodcast.podbean.com/f7a0b29b-66bb-3090-9661-9c2b597593f9',1613] // Reposted episode 113
]);
function specialEpisodeIdentity(title){
  const value=String(title||'').replace(/\s+/g,' ').trim();
  const rules=[
    [/^Rozhovory o vesmíre\s+(\d+)\b/i,1700],
    [/^Genetický špeciál\s+(\d+)\b/i,1800],
    [/^Žijem vedu špeciál\s+(\d+)\b/i,1900]
  ];
  for(const [pattern,base] of rules){
    const match=value.match(pattern);if(!match)continue;
    const displayNumber=Number(match[1]);
    if(!Number.isInteger(displayNumber)||displayNumber<1||displayNumber>99)throw new Error(`Invalid special episode ordinal in ${value}`);
    const number=base+displayNumber;
    if(number>=2048||positiveSourceNumbers.has(number)||usedSpecialNumbers.has(number))throw new Error(`Special episode id collision: ${number} (${value})`);
    usedSpecialNumbers.add(number);
    return {number,displayNumber};
  }
  return null;
}
// Match curated YouTube links by RSS GUID, so numbered specials cannot collide.
const episodeVideos=JSON.parse(read('episode-videos.json'));
const videosByGuid=new Map();
const videoEpisodeNumbersByGuid=new Map();
const captionsByGuid=new Map();
const englishCaptionsByGuid=new Set();
const audioFilesByGuid=new Map();
for(const video of episodeVideos){
  if(!video.guid||!Number.isInteger(video.episode)||!/^[A-Za-z0-9_-]{11}$/.test(video.youtubeId)||videosByGuid.has(video.guid))throw new Error('Invalid/duplicate episode video: '+JSON.stringify(video));
  const source=sourceEpisodes.find(episode=>String(episode.id)===video.guid);
  if(!source)throw new Error('Video does not match RSS GUID: '+video.episode);
  videoEpisodeNumbersByGuid.set(video.guid,video.episode);
  videosByGuid.set(video.guid,video.youtubeId);
  if(video.audioFile){
    if(video.audioFile!=='audio/episode-'+video.episode+'.mp3'||!/^[0-9a-f]{64}$/.test(video.audioSha256||''))throw new Error('Invalid curated MP3 asset');
    const digest=crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,video.audioFile))).digest('hex');
    if(digest!==video.audioSha256)throw new Error('Curated MP3 audio hash mismatch: '+video.episode);
    audioFilesByGuid.set(video.guid,video.audioFile);
  }
  if(video.captionFile){
    if(!/^captions\/episode-[1-9]\d*\.json$/.test(video.captionFile))throw new Error('Invalid caption path');
    const captions=JSON.parse(read(video.captionFile));
    if(captions.version!==1||captions.episode!==video.episode||captions.guid!==video.guid||captions.youtubeId!==video.youtubeId)throw new Error('Captions do not match RSS/YouTube: '+video.episode);
    let end=0;
    const languages=captions.languages===3?['cs','sk','en']:['cs','sk'];
    if(!Array.isArray(captions.cues)||!captions.cues.length)throw new Error('Missing caption cues');
    for(const cue of captions.cues){
      if(!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.start<end||cue.end<=cue.start||!languages.every(lang=>typeof cue.text?.[lang]==='string'&&cue.text[lang].trim()&&cue.text[lang].length<=240))throw new Error('Invalid caption timing/text: '+video.episode);
      end=cue.end;
    }
    if(captions.languages===3)englishCaptionsByGuid.add(video.guid);
    captionsByGuid.set(video.guid,video.captionFile);
  }
}
const episodes=sourceEpisodes.map(e=>{
  const special=Number(e.number)>0?null:specialEpisodeIdentity(e.title);
  const unnumbered=Number(e.number)>0||special?null:unlistedSpecialIdentity(e);
  const duplicateNumber=DUPLICATE_EPISODE_IDS.get(String(e.id||''));
  if(duplicateNumber&&(positiveSourceNumbers.has(duplicateNumber)||usedSpecialNumbers.has(duplicateNumber)))throw new Error(`Duplicate episode id collision: ${duplicateNumber}`);
  if(duplicateNumber)usedSpecialNumbers.add(duplicateNumber);
  const number=duplicateNumber||Number(e.number)||special?.number||unnumbered?.number||0;
  const base={
    number,
    ...(special?{displayNumber:special.displayNumber}:{}),
    ...(unnumbered?{unnumbered:true}:{}),
    ...(duplicateNumber?{displayNumber:Number(e.number),sourceNumber:Number(e.number)}:{}),
    title:String(e.title||''),
    date:String(e.date||''),
    description:cleanDescription(e.description),
    link:String(e.link||''),
    enclosure:String(e.enclosure||''),
    id:String(e.id||''),
    ...(audioFilesByGuid.has(String(e.id))?{audioFile:audioFilesByGuid.get(String(e.id))}:{}),
    ...(videosByGuid.has(String(e.id))?{youtubeId:videosByGuid.get(String(e.id))}:{}),
    ...(captionsByGuid.has(String(e.id))?{captionFile:captionsByGuid.get(String(e.id))}:{}),
    ...(englishCaptionsByGuid.has(String(e.id))?{captionEnglish:true}:{})
  };
  const translated=episodeTranslationData.byNumber.get(number)||episodeTranslationData.byTitle.get(titleKey(base.title));
  if(!translated)return base;
  return {...base,i18n:{
    cs:{title:translated.csTitle||base.title,description:translated.csDescription||base.description},
    sk:{title:translated.skTitle||base.title,description:translated.skDescription||base.description}
  }};
});

// Do not silently route two independent RSS entries to the same player.
const seenEpisodeNumbers=new Set(),seenEpisodeGuids=new Set();
for(const episode of episodes){
  // Validate after resolving stable internal IDs for specials and duplicate RSS numbers.
  if(videoEpisodeNumbersByGuid.has(episode.id)&&videoEpisodeNumbersByGuid.get(episode.id)!==episode.number)throw new Error('Video does not match resolved RSS episode: '+episode.number);
  if(!Number.isInteger(episode.number)||episode.number<=0||episode.number>=2048||seenEpisodeNumbers.has(episode.number))
    throw new Error(`Invalid/duplicate playback number ${episode.number}: ${episode.title}`);
  if(!episode.id||seenEpisodeGuids.has(episode.id)||!episode.enclosure)
    throw new Error(`Missing/duplicate podcast GUID or audio: ${episode.title}`);
  seenEpisodeNumbers.add(episode.number);
  seenEpisodeGuids.add(episode.id);
}
// Episode mentions are curated from speech, not inferred from similar titles.
if(exists('episode-references.json')){
  const doc=JSON.parse(read('episode-references.json'));
  if(doc.version!==1||!Array.isArray(doc.references))throw new Error('Invalid episode references index');
  const byGuid=new Map(episodes.map(e=>[e.id,e])), cueFiles=new Map(), slots=new Map();
  const normalized=value=>String(value??'').replace(/\s+/g,' ').trim();
  for(const entry of doc.references){
    const from=byGuid.get(entry.fromGuid), to=byGuid.get(entry.toGuid);
    const invalid=message=>{throw new Error('Episode reference '+(from?.number??entry.fromGuid)+' → '+(to?.number??entry.toGuid)+': '+message)};
    if(!from||!to||from===to||!(Date.parse(to.date)<Date.parse(from.date)))invalid('target is not a distinct, already released episode');
    if(!Number.isFinite(entry.at)||entry.at<0||!normalized(entry.evidence))invalid('missing speaking time or evidence');
    if(!Number.isInteger(entry.chapterAt)||entry.chapterAt<0||entry.chapterAt>entry.at)invalid('missing or invalid verified chapter start');
    if(!['cs','sk'].every(lang=>typeof entry.topic?.[lang]==='string'&&normalized(entry.topic[lang])&&entry.topic[lang].length<=120))invalid('neither language may lack a topic label');
    const key=from.number+':'+entry.at, slot=slots.get(key)||new Set();
    if(slot.has(to.number))invalid('duplicate reference at the same time');
    slot.add(to.number);slots.set(key,slot);
    if(entry.phrase){
      if(!from.captionFile)invalid('inline wording requires the registered caption file');
      if(!cueFiles.has(from.id))cueFiles.set(from.id,JSON.parse(read(from.captionFile)).cues);
      const cue=cueFiles.get(from.id).find(c=>Math.abs(c.start-entry.at)<.00001);
      if(!cue)invalid('caption start not found');
      for(const lang of entry.phrase.en===undefined?['cs','sk']:['cs','sk','en']){
        const phrase=entry.phrase[lang], line=normalized(cue.text?.[lang]);
        if(typeof phrase!=='string'||normalized(phrase)!==phrase||!phrase||line.split(phrase).length!==2)invalid('caption wording must match exactly once in '+lang);
      }
    }
    (from.references??=[]).push({episode:to.number,at:entry.at,chapterAt:entry.chapterAt,topic:entry.topic,...(entry.phrase?{phrase:entry.phrase}:{})});
  }
  for(const episode of episodes)episode.references?.sort((a,b)=>a.at-b.at||a.episode-b.episode);
}
let indexSummaries={};
try{
  const indexSource=exists('legacy-source-index.html')?'legacy-source-index.html':'index.html';
  const index=read(indexSource);
  const literal=assignedLiteral(index,'SUMMARIES');
  if(literal)indexSummaries=evalLiteral(literal,'legacy source index SUMMARIES');
}catch(error){console.warn(error.message)}

const questionPairData=collectQuestionTranslationPairs();
const questions=[];
const missingQuestions=[];
for(const episode of FAQ){
  try{
    const parsed=parseEpisodeQuestions(episode,indexSummaries);
    const csItems=parsed.cs||[],skItems=parsed.sk||[];
    for(let index=0;index<csItems.length;index++){
      const cs=csItems[index],staticSk=skItems[index]||null;
      const titlePair=questionPairData.lookup.get(textKey(cs.title));
      const skTitle=staticSk?.title||titlePair?.sk||cs.title;
      const skPoints=(staticSk?.points?.length?staticSk.points:cs.points.map(point=>questionPairData.lookup.get(textKey(point))?.sk||point));
      questions.push({...cs,i18n:{
        cs:{title:cs.title,points:[...cs.points]},
        sk:{title:skTitle,points:[...skPoints]}
      }});
    }
  }catch(error){missingQuestions.push({episode,error:error.message})}
}

const nonquestions=parseBaseNonQuestions();
nonquestions.episodes=nonquestions.episodes||{};
for(const episode of EXTRA_NONQUESTION_EPISODES){
  const extra=parseExtraNonQuestion(episode);
  if(extra)nonquestions.episodes[String(episode)]=extra;
}

const series=SERIES_RULES.map(([names,test])=>({
  name:names.cs,
  i18n:{cs:names.cs,sk:names.sk},
  episodes:episodes.filter(test).map(e=>e.number).filter(Boolean)
})).filter(x=>x.episodes.length);

const episodeI18nCount=episodes.filter(e=>e.i18n?.cs&&e.i18n?.sk).length;
const questionI18nCount=questions.filter(q=>q.i18n?.cs&&q.i18n?.sk).length;
const changedQuestionTranslations=questions.filter(q=>q.i18n.sk.title!==q.i18n.cs.title||q.i18n.sk.points.some((point,index)=>point!==q.i18n.cs.points[index])).length;
const output={
  schema:3,
  generatedAt:new Date().toISOString(),
  source:{
    episodesUpdatedAt:episodePayload.updatedAt||null,
    episodeCount:episodes.length,
    faqEpisodes:FAQ,
    expectedQuestionCount:803,
    episodeTranslationFiles:episodeTranslationData.files.length,
    questionTranslationFiles:questionPairData.files.length,
    episodeI18nCount,
    questionI18nCount,
    changedQuestionTranslations
  },
  episodes,
  series,
  questions,
  nonquestions
};
fs.writeFileSync(path.join(ROOT,'content-v2.json'),JSON.stringify(output));

console.log(JSON.stringify({
  episodes:episodes.length,
  series:series.length,
  questions:questions.length,
  questionEpisodes:new Set(questions.map(q=>q.episode)).size,
  nonquestionEpisodes:Object.keys(nonquestions.episodes).length,
  episodeTranslationFiles:episodeTranslationData.files.length,
  questionTranslationFiles:questionPairData.files.length,
  episodeI18nCount,
  questionI18nCount,
  changedQuestionTranslations,
  missingQuestions
},null,2));

if(missingQuestions.length)process.exitCode=2;
