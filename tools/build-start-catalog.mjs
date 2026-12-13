import fs from 'node:fs';

const newestFirst=(a,b)=>new Date(b.date)-new Date(a.date)||Number(b.number)-Number(a.number);

export function buildStartCatalog(data){
  const episodes=[...data.episodes].sort(newestFirst).slice(0,20);
  const numbers=new Set(episodes.map(episode=>Number(episode.number)));
  const targets=new Set(episodes.flatMap(episode=>(episode.references||[]).map(record=>Number(record.episode))));
  const referenceTitles=Object.fromEntries(data.episodes.filter(episode=>targets.has(Number(episode.number))&&!numbers.has(Number(episode.number))).map(episode=>
    [String(episode.number),{number:episode.number,title:episode.title,i18n:{cs:{title:episode.i18n?.cs?.title},sk:{title:episode.i18n?.sk?.title}}}]));
  // Include all question identities, so the existing legacy playlist and chapter
  // reference algorithm gives exactly the same indices before and after the handoff.
  const questions=data.questions.map(q=>numbers.has(Number(q.episode))?q:{episode:q.episode,order:q.order});
  const nonquestions={...data.nonquestions,episodes:Object.fromEntries(Object.entries(data.nonquestions?.episodes||{}).filter(([number])=>numbers.has(Number(number))))};
  return {version:1,total:data.episodes.length,referenceTitles,episodes,questions,nonquestions,series:data.series};
}

export function writeStartCatalog(){
  const data=JSON.parse(fs.readFileSync('content-v2.json','utf8'));
  const contents=JSON.stringify(buildStartCatalog(data));
  fs.writeFileSync('content-v2-start.json',contents);
  return contents;
}
