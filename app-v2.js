(()=>{
  if(window.__vedatorV2)return;
  window.__vedatorV2=true;

  const PROGRESS_KEY='vedatorPlaybackProgressV1';
  const PLAYLISTS_KEY='vedator-user-playlists-v1';
  const COLLECTION_KEY='vedatorCollectionProgressV1';
  const OFFLINE_INDEX_KEY='vedatorOfflineAudioIndexV1';
  const LANGUAGE_KEY='vedator-ui-language-v1';
  const OFFLINE_CACHE='vedator-offline-audio-v1';
  const VIDEO_ENABLED_KEY='vedator-youtube-enabled-v1';
  const CAPTION_LANGUAGE_KEY='vedator-youtube-caption-language-v1';
  // Edited captions are timestamped in the original MP3 timeline.
  // Read the actual media clock; do not add per-episode guesses or wall-clock drift.
  let youtubeSession=null,youtubeApiPromise=null;
  // Temporary fallback when a video-playing page is hidden/phone is locked.
  // Keep the user's persisted YouTube preference intact.
  let videoBackgroundSuspended=false;
  const youtubeCaptionFiles=new Map();
  let audioCaptionSession=null;
  const REF_ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const LEGACY_FAQ_ORDER=[340,337,332,326,319,313,300,295,289,284,278,272,270,263,257,248,244,226,218,211,203,190,179,170,158,143,133,128,119,112,100,89,82,17,26,35,51,60,69,75,138,346];

  const $=s=>document.querySelector(s);
  const $$=s=>[...document.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const readJson=(key,fallback)=>{try{const raw=localStorage.getItem(key);return raw===null?fallback:JSON.parse(raw)}catch{return fallback}};
  const writeJson=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  let youtubeEnabled=readJson(VIDEO_ENABLED_KEY,false)===true;
  // Existing on/off behavior stays unchanged for episodes without English.
  let captionPreference=readJson(CAPTION_LANGUAGE_KEY,'auto')==='off'?'off':'auto';
  const CAPTION_EPISODE_TRACK_KEY='vedator-caption-extra-track-v1';
  const restoredCaptionModes=readJson(CAPTION_EPISODE_TRACK_KEY,{});
  const episodeCaptionModes=new Map(Object.entries(restoredCaptionModes||{}).filter(([,v])=>['off','en','auto'].includes(v)));
  function captionMode(){
    const episode=state.current?.episode;
    if(episode?.captionEnglish!==true)return captionPreference;
    const mode=episodeCaptionModes.get(episode.id)??captionPreference, data=activeCaptionSession()?.captions;
    // A previous service worker can briefly return the old two-track asset.
    return mode==='en'&&data&&data.languages!==3?'auto':mode;
  }
  const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+Math.random().toString(36).slice(2);
  const initialLanguage=()=>{try{return localStorage.getItem(LANGUAGE_KEY)==='cz'?'cz':'sk'}catch{return'sk'}};

  const state={
    data:null,view:'episodes',query:'',language:initialLanguage(),
    progress:{},playlists:[],collectionProgress:{},offlineIndex:{},
    legacyQuestions:[],questionRefByKey:new Map(),
    current:null,context:null,lastSavedSecond:-1,
    speed:1,blobUrls:new Map(),editor:null
  };

  // A bootstrap exists only on a normal visit to the newest-first episodes view.
  let startCatalog=null,startArchiveRequest=null,queuedArchiveView=null,queuedArchiveReference=null,queuedPlaylistItem=null;
  let handledStartHash='';
  let episodeBatch=null;

  const sk=()=>state.language==='sk';
  const text=(cz,skValue)=>sk()?skValue:cz;
  const contentLang=()=>sk()?'sk':'cs';
  const fmtDate=v=>{try{return new Intl.DateTimeFormat(sk()?'sk-SK':'cs-CZ',{day:'numeric',month:'numeric',year:'numeric'}).format(new Date(v))}catch{return String(v||'')}};
  const fmtTime=value=>{
    const total=Math.max(0,Math.floor(Number(value)||0)),h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60;
    return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`;
  };

  function safeProgress(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
  function safePlaylists(value){return Array.isArray(value)?value:[]}
  function loadUserData(){
    state.progress=safeProgress(readJson(PROGRESS_KEY,{}));
    state.playlists=safePlaylists(readJson(PLAYLISTS_KEY,[]));
    state.collectionProgress=safeProgress(readJson(COLLECTION_KEY,{}));
    state.offlineIndex=safeProgress(readJson(OFFLINE_INDEX_KEY,{}));
  }

  function episodeCopy(episode){
    const copy=episode?.i18n?.[contentLang()];
    return {title:copy?.title||episode?.title||'',description:copy?.description||episode?.description||''};
  }
  function episodeDisplayNumber(episode){return episode?.unnumbered?'–':Number(episode?.displayNumber)||Number(episode?.number)||'–'}
  function episodeDisplayLabel(episode){return episode?.unnumbered?text('Speciál','Špeciál'):`${text('Díl','Diel')} ${episodeDisplayNumber(episode)}`}
  function compareEpisodeOrder(a,b){return (Number(a?.sourceNumber)||Number(a?.number)||0)-(Number(b?.sourceNumber)||Number(b?.number)||0)||new Date(a?.date)-new Date(b?.date)||(Number(a?.number)||0)-(Number(b?.number)||0)}
  function questionCopy(question){
    const copy=question?.i18n?.[contentLang()];
    return {title:copy?.title||question?.title||'',points:Array.isArray(copy?.points)?copy.points:(question?.points||[])};
  }
  function seriesLabel(series){return series?.i18n?.[contentLang()]||series?.name||text('Série','Séria')}
  function seriesKind(series){return series?.kind==='topic'?'topic':'series'}
  function seriesCollectionKeys(series){
    const names=[series?.name,...(Array.isArray(series?.legacyNames)?series.legacyNames:[])].filter(Boolean);
    return [...new Set(names.map(name=>'series:'+norm(name)))];
  }
  function seriesCollectionId(series){
    const keys=seriesCollectionKeys(series),existing=keys.find(key=>state.collectionProgress[key]&&typeof state.collectionProgress[key]==='object');
    return existing||keys[0]||'series:';
  }
  function allEpisodeSearch(episode){
    const cs=episode?.i18n?.cs||{},skCopy=episode?.i18n?.sk||{};
    return norm(`${episodeDisplayLabel(episode)} ${episode?.title||''} ${episode?.description||''} ${cs.title||''} ${cs.description||''} ${skCopy.title||''} ${skCopy.description||''}`);
  }
  function allQuestionSearch(question){
    const cs=question?.i18n?.cs||{},skCopy=question?.i18n?.sk||{};
    return norm(`${question?.episode||''} ${question?.title||''} ${(question?.points||[]).join(' ')} ${cs.title||''} ${(cs.points||[]).join(' ')} ${skCopy.title||''} ${(skCopy.points||[]).join(' ')}`);
  }

  function episodeKey(number){return `episode-${Number(number)||0}`}
  function episodeByNumber(number){return state.data?.episodes?.find(e=>Number(e.number)===Number(number))||null}
  function episodeStatus(number){
    const record=state.progress[episodeKey(number)];
    if(!record)return null;
    if(record.completed)return {kind:'done',label:text('✓ Poslechnuto','✓ Vypočuté')};
    if(Number(record.currentTime)>10){
      const percent=Number(record.duration)>0?Math.min(100,Math.round(Number(record.currentTime)/Number(record.duration)*100)):0;
      return {kind:'progress',label:`▶ ${text('Rozposloucháno','Rozpočúvané')}${percent?` · ${percent} %`:''}`};
    }
    return null;
  }
  function playLabel(number){
    const record=state.progress[episodeKey(number)];
    if(!record)return text('Přehrát','Prehrať');
    if(record.completed)return record.replaying&&Number(record.currentTime)>10?`${text('Pokračovat znovu','Pokračovať znova')} ${fmtTime(record.currentTime)}`:text('Přehrát znovu','Prehrať znova');
    if(Number(record.currentTime)>10)return`${text('Pokračovat','Pokračovať')} ${fmtTime(record.currentTime)}`;
    return text('Přehrát','Prehrať');
  }

  function encodeRef(number){
    const n=Number(number);
    return Number.isInteger(n)&&n>=0&&n<4096?REF_ALPHABET[(n>>6)&63]+REF_ALPHABET[n&63]:'';
  }
  function decodeRef(ref){
    const value=String(ref||'');
    if(value.length!==2)return-1;
    const high=REF_ALPHABET.indexOf(value[0]),low=REF_ALPHABET.indexOf(value[1]);
    return high<0||low<0?-1:(high<<6)|low;
  }
  const isRef=value=>typeof value==='string'&&value.length===2&&decodeRef(value)>=0;
  const epRef=number=>encodeRef(Number(number));
  const qKey=q=>`${Number(q?.episode)||0}:${Number(q?.order)||0}`;
  function buildLegacyQuestionIndex(){
    const byEpisode=new Map();
    for(const question of state.data.questions||[]){
      const episode=Number(question.episode)||0;
      if(!byEpisode.has(episode))byEpisode.set(episode,[]);
      byEpisode.get(episode).push(question);
    }
    for(const list of byEpisode.values())list.sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0));
    state.legacyQuestions=LEGACY_FAQ_ORDER.flatMap(episode=>byEpisode.get(episode)||[]);
    state.questionRefByKey.clear();
    state.legacyQuestions.forEach((question,index)=>state.questionRefByKey.set(qKey(question),encodeRef(2048+index)));
  }
  const qRef=question=>state.questionRefByKey.get(qKey(question))||'';
  function normalizePlaylistRef(value){
    if(isRef(value))return value;
    const match=state.data.episodes.find(e=>String(e.id||'')===String(value)||String(e.number)===String(value)||String(e.title)===String(value));
    return match?epRef(match.number):'';
  }
  function itemInfo(ref){
    const decoded=decodeRef(ref);
    if(decoded<0)return null;
    if(decoded<2048){
      const episode=episodeByNumber(decoded);if(!episode)return null;
      return {type:'e',ref,episode,title:episodeCopy(episode).title,subtitle:episodeDisplayLabel(episode),start:0};
    }
    const question=state.legacyQuestions[decoded-2048];
    if(!question)return null;
    const episode=episodeByNumber(question.episode),copy=questionCopy(question);
    return episode?{type:'q',ref,episode,question,title:copy.title,subtitle:`${text('Díl','Diel')} ${question.episode} • ${question.sourceTime||question.time||''}`,start:Number(question.seconds)||0}:null;
  }

  /* V2_EPISODE_EXPERIENCE_V1 */
  function episodeSummaryItems(number){
    const questions=(state.data?.questions||[]).filter(item=>Number(item.episode)===Number(number)).map(item=>{
      const copy=questionCopy(item);
      return {type:'question',episode:Number(number),order:Number(item.order)||0,time:item.sourceTime||item.time||'',seconds:Number(item.seconds)||0,title:copy.title,points:copy.points,ref:qRef(item)};
    });
    if(questions.length)return questions;
    const languages=state.data?.nonquestions?.episodes?.[String(number)];
    const items=languages?.[contentLang()]||languages?.cs||languages?.sk||[];
    return items.map((item,order)=>({...normalizeNonQuestion(item,number,order),type:'nonquestion',ref:''}));
  }
  function episodeProgress(number){
    const record=state.progress[episodeKey(number)]||{},duration=Number(record.duration)||0,current=Number(record.currentTime)||0;
    const percent=record.completed?100:(duration>0?Math.max(0,Math.min(100,Math.round(current/duration*100))):0);
    return {record,duration,current,percent,active:Boolean(record.completed)||current>10};
  }
  function episodeProgressHtml(number){
    const info=episodeProgress(number);if(!info.active)return'';
    const timeLabel=info.duration>0?fmtTime(info.current)+' / '+fmtTime(info.duration):fmtTime(info.current);
    return '<div class="episode-progress-v2"><progress max="100" value="'+info.percent+'"></progress><span>'+esc(timeLabel)+'</span></div>';
  }
  function summaryMathHtml(value,renderText=esc){
    return String(value||'').split(/(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g).map((part,index)=>index%2?'<span class="math-tex-v2">'+esc(part)+'</span>':renderText(part)).join('');
  }
  const episodeReferenceSelector='a[data-episode-reference]';
  const episodeReferenceLabel=()=>text('Díly zmiňované v epizodě','Diely spomínané v epizóde');
  function episodeReferenceTarget(number){return episodeByNumber(number)||startCatalog?.referenceTitles?.[String(number)]||null}
  function episodeReferenceLink(record,label){
    const target=episodeReferenceTarget(record.episode);if(!target)return '';
    const title=episodeCopy(target).title;
    return '<a class="episode-reference-v2" data-episode-reference="'+target.number+'" href="#episode='+target.number+'" title="'+esc(title)+'" aria-label="'+esc(label===title?title:label+' → '+title)+'">'+esc(label)+'</a>';
  }
  function episodeReferencesHtml(records,kind){
    if(!records?.length)return '';
    const links=[],seen=new Set(),inline=kind==='summary',lang=contentLang();
    for(const record of records){
      const target=episodeReferenceTarget(record.episode);if(!target||seen.has(target.number))continue;
      seen.add(target.number);
      const title=episodeCopy(target).title,topic=record.topic?.[lang]||'';
      links.push('<li>'+(inline&&topic?esc(topic)+' · ':'')+episodeReferenceLink(record,title)+'</li>');
    }
    if(!links.length)return '';
    return '<section class="episode-references-v2 episode-references-'+kind+'-v2"><strong>'+esc(inline?text('Zmíněno v této kapitole','Spomínané v tejto kapitole'):episodeReferenceLabel())+'</strong><ul>'+links.join('')+'</ul></section>';
  }
  function episodeSummaryHtml(episode){
    const items=episodeSummaryItems(episode.number);if(!items.length)return'';
    const assigned=new Map();
    for(const record of episode.references||[]){
      if(!Number.isInteger(record.chapterAt))continue;
      const list=assigned.get(record.chapterAt)||[];list.push(record);assigned.set(record.chapterAt,list);
    }
    const label=items.length===1?text('1 kapitola','1 kapitola'):items.length+' '+text('kapitol','kapitol');
    return '<details class="episode-summary-v2"><summary><span>'+esc(text('Shrnutí dílu','Zhrnutie dielu'))+'</span><small>'+esc(label)+'</small></summary><div class="episode-summary-body-v2">'+items.map(item=>'<section class="episode-chapter-v2"><div class="episode-chapter-head-v2"><button type="button" class="play episode-chapter-play-v2" data-episode="'+item.episode+'" data-seconds="'+item.seconds+'" data-ref="'+esc(item.ref)+'">▶ '+esc(item.time||fmtTime(item.seconds))+'</button><strong>'+summaryMathHtml(item.title)+'</strong></div>'+(item.points?.length?'<ul>'+item.points.map(point=>'<li>'+summaryMathHtml(point)+'</li>').join('')+'</ul>':'')+episodeReferencesHtml(assigned.get(item.time?parseTime(item.time):item.seconds),'summary')+'</section>').join('')+'</div></details>';
  }
  function seriesProgressInfo(series){
    const episodes=(series?.episodes||[]).map(number=>episodeByNumber(number)).filter(Boolean),total=episodes.length;
    const records=episodes.map(episode=>({episode,record:state.progress[episodeKey(episode.number)]||{}}));
    const completed=records.filter(item=>item.record.completed).length;
    let resumeIndex=-1;
    const collection=state.collectionProgress[seriesCollectionId(series)];
    if(collection?.lastItemId){
      const last=records.findIndex(item=>'episode:'+item.episode.number===collection.lastItemId);
      if(last>=0){
        if(!records[last].record.completed)resumeIndex=last;
        else if(last+1<records.length)resumeIndex=last+1;
      }
    }
    if(resumeIndex<0)resumeIndex=records.findIndex(item=>!item.record.completed&&Number(item.record.currentTime)>10);
    if(resumeIndex<0)resumeIndex=records.findIndex(item=>!item.record.completed);
    if(resumeIndex<0)resumeIndex=0;
    const percent=total?Math.round(completed/total*100):0;
    const started=records.some(item=>item.record.completed||Number(item.record.currentTime)>10);
    const finished=total>0&&completed===total;
    return {episodes,records,total,completed,percent,resumeIndex,started,finished};
  }
  function seriesResumeLabel(info,series){
    const topic=seriesKind(series)==='topic';
    if(info.finished)return topic?text('Přehrát téma znovu','Prehrať tému znova'):text('Přehrát znovu','Prehrať znova');
    if(info.started)return topic?text('Pokračovat v tématu','Pokračovať v téme'):text('Pokračovat v sérii','Pokračovať v sérii');
    return topic?text('Začít téma','Začať tému'):text('Začít sérii','Začať sériu');
  }
  function seriesProgressLabel(info){return info.completed+' / '+info.total+' '+text('poslechnuto','vypočuté')}
  function refreshSeriesProgress(){
    $$('#series-v2 .series[data-series-index]').forEach(card=>{
      const index=Number(card.dataset.seriesIndex),series=state.data?.series?.[index];if(!series)return;
      const info=seriesProgressInfo(series),label=card.querySelector('.series-progress-label-v2'),progress=card.querySelector('.series-progress-bar-v2'),resume=card.querySelector('.series-resume-v2');
      if(label)label.textContent=seriesProgressLabel(info);if(progress)progress.value=info.percent;
      if(resume){resume.textContent=seriesResumeLabel(info,series);resume.dataset.itemIndex=String(info.resumeIndex)}
      card.querySelectorAll('.series-item-status-v2[data-episode]').forEach(node=>{const status=episodeStatus(Number(node.dataset.episode));node.textContent=status?.kind==='done'?'✓':status?.kind==='progress'?'▶':'';node.title=status?.label||''});
    });
  }
  function installEpisodeExperienceStyles(){
    if(document.querySelector('style[data-v2-episode-experience]'))return;
    const style=document.createElement('style');style.dataset.v2EpisodeExperience='1';style.textContent='.episode-progress-v2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;margin:.15rem 0 .65rem;color:var(--muted);font-size:.78rem}.episode-progress-v2 progress,.series-progress-bar-v2{width:100%;height:7px;accent-color:var(--accent)}.episode-summary-v2{margin:.55rem 0 .8rem;border:1px solid var(--line);border-radius:12px;background:#fafaff}.episode-summary-v2>summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;cursor:pointer;font-weight:800;list-style:none;color:#392b9b}.episode-summary-v2>summary::-webkit-details-marker{display:none}.episode-summary-v2>summary small{font-weight:600;color:var(--muted)}.episode-summary-body-v2{padding:0 10px 8px}.episode-chapter-v2{padding:9px 0;border-top:1px solid var(--line)}.episode-chapter-head-v2{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:start}.episode-chapter-play-v2{border:0!important;background:var(--accent2)!important;color:#392b9b!important;padding:5px 7px!important;min-width:68px!important;flex:0 0 auto!important}.episode-chapter-v2 ul{margin:.45rem 0 0;padding-left:1.2rem}.episode-chapter-v2 li{margin:.2rem 0;line-height:1.4}.series-progress-summary-v2{display:flex;gap:8px;align-items:center;color:var(--muted);font-size:.78rem;white-space:nowrap}.series-progress-box-v2{padding:0 0 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}.series-progress-main-v2{display:grid;gap:4px}.series-resume-v2{border:0;border-radius:10px;background:var(--accent);color:white;padding:8px 11px;font-weight:800;cursor:pointer}.series-item{display:flex!important;gap:7px;align-items:flex-start}.series-item-status-v2{width:1.1rem;flex:0 0 1.1rem;color:var(--ok);font-weight:900}@media(max-width:700px){.episode-chapter-head-v2{grid-template-columns:1fr}.episode-chapter-play-v2{justify-self:start}.series-progress-box-v2{grid-template-columns:1fr}.series-resume-v2{width:100%}}';document.head.append(style);
  }

  function cardEpisode(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number);
    return `<article class="card searchable" data-episode="${Number(episode.number)||0}" data-search="${esc(allEpisodeSearch(episode))}">
      <div class="meta">${episodeDisplayLabel(episode)} • ${esc(fmtDate(episode.date))}</div>
      <h2>${esc(copy.title)}</h2>
      <div class="listen-status ${status?.kind||''}">${status?esc(status.label):''}</div>
      ${episodeProgressHtml(episode.number)}
      <p>${esc(copy.description)}</p>
      ${episodeSummaryHtml(episode)}
      <div class="actions"><button type="button" class="play" data-episode="${Number(episode.number)||0}" data-seconds="">${esc(playLabel(episode.number))}</button>${episode.link?`<a class="secondary" href="${esc(episode.link)}">${text('Detail','Detail')}</a>`:''}</div>
    </article>`;
  }

  function cardQuestion(question,label=null){
    const ref=qRef(question),copy=questionCopy(question),metaLabel=label||text('Díl','Diel');
    return `<article class="card searchable" data-question="${question.episode}:${question.order}" data-search="${esc(allQuestionSearch(question))}">
      <div class="meta">${metaLabel} ${question.episode} • ${esc(question.sourceTime||question.time||'')}</div>
      <h2>${esc(copy.title)}</h2>
      <ul>${copy.points.map(point=>`<li>${esc(point)}</li>`).join('')}</ul>
      <div class="actions"><button type="button" class="play" data-episode="${question.episode}" data-seconds="${Number(question.seconds)||0}" data-ref="${esc(ref)}">${text('Přehrát','Prehrať')}</button></div>
    </article>`;
  }

  function normalizeNonQuestion(item,episode,order){
    return {episode:Number(episode),order,time:item?.time||'0:00',sourceTime:item?.time||'0:00',seconds:Number(item?.seconds)||parseTime(item?.time),title:item?.title||`${text('Položka','Položka')} ${order+1}`,points:Array.isArray(item?.points)?item.points:[]};
  }
  function flattenNonQuestions(data){
    const out=[];
    for(const [episode,languages] of Object.entries(data?.nonquestions?.episodes||{})){
      const items=languages?.[contentLang()]||languages?.cs||languages?.sk||[];
      items.forEach((item,order)=>out.push(normalizeNonQuestion(item,episode,order)));
    }
    return out.sort((a,b)=>b.episode-a.episode||a.order-b.order);
  }
  function nonQuestionSearch(item,episode,order){
    const languages=state.data?.nonquestions?.episodes?.[String(episode)]||{};
    const csItem=languages.cs?.[order]||{},skItem=languages.sk?.[order]||{};
    return norm(`${episode} ${item.title||''} ${(item.points||[]).join(' ')} ${csItem.title||''} ${(csItem.points||[]).join(' ')} ${skItem.title||''} ${(skItem.points||[]).join(' ')}`);
  }
  function parseTime(value){
    const parts=String(value||'').match(/\d{1,2}:\d{2}(?::\d{2})?/)?.[0].split(':').map(Number);
    if(!parts)return 0;
    return parts.length===3?parts[0]*3600+parts[1]*60+parts[2]:parts[0]*60+parts[1];
  }

  function renderEpisodes(){
    $('#episodes-v2').innerHTML=state.data.episodes.map(cardEpisode).join('');
  }
  function refreshEpisodeCard(number){
    const episode=episodeByNumber(number),old=$(`#episodes-v2 article[data-episode="${Number(number)}"]`);
    if(!episode||!old)return;
    const host=document.createElement('div');host.innerHTML=cardEpisode(episode);old.replaceWith(host.firstElementChild);
  }
  function seriesContext(series,index){
    const items=series.episodes.map(number=>{
      const episode=episodeByNumber(number);
      return episode?{id:`episode:${episode.number}`,episode,start:0,ref:epRef(episode.number)}:null;
    }).filter(Boolean);
    return {type:'series',id:seriesCollectionId(series),label:seriesLabel(series),items,index};
  }
  function renderSeries(){
    const byNumber=new Map(state.data.episodes.map(e=>[Number(e.number),e]));
    $('#series-v2').innerHTML=state.data.series.map((series,seriesIndex)=>{
      const eps=series.episodes.map(n=>byNumber.get(Number(n))).filter(Boolean),label=seriesLabel(series),info=seriesProgressInfo(series);
      const search=norm(`${series.i18n?.cs||series.name} ${series.i18n?.sk||''} ${eps.map(e=>allEpisodeSearch(e)).join(' ')}`);
      return `<details class="series searchable" data-series-index="${seriesIndex}" data-search="${esc(search)}"><summary><strong>${esc(label)}</strong><span class="series-progress-summary-v2"><span>${eps.length} ${text('dílů','dielov')}</span><span class="series-progress-label-v2">${esc(seriesProgressLabel(info))}</span></span></summary><div class="series-progress-box-v2"><div class="series-progress-main-v2"><progress class="series-progress-bar-v2" max="100" value="${info.percent}"></progress><small>${esc(info.finished?text('Série je dokončená.','Séria je dokončená.'):text('Průběh se ukládá automaticky.','Priebeh sa ukladá automaticky.'))}</small></div><button type="button" class="series-resume-v2" data-series-index="${seriesIndex}" data-item-index="${info.resumeIndex}">${esc(seriesResumeLabel(info,series))}</button></div><ol>${eps.map((e,index)=>{const status=episodeStatus(e.number);return `<li><button type="button" class="series-item" data-series-index="${seriesIndex}" data-item-index="${index}"><span class="series-item-status-v2" data-episode="${e.number}" title="${esc(status?.label||'')}">${status?.kind==='done'?'✓':status?.kind==='progress'?'▶':''}</span><span>${episodeDisplayLabel(e)}: ${esc(episodeCopy(e).title)}</span></button></li>`}).join('')}</ol></details>`;
    }).join('');
  }
  function renderQuestions(){$('#questions-v2').innerHTML=state.data.questions.map(question=>cardQuestion(question)).join('')}
  function renderNonQuestions(){
    const items=flattenNonQuestions(state.data);
    $('#nonquestions-v2').innerHTML=items.map(item=>{
      const html=cardQuestion(item,text('Díl','Diel'));
      return html.replace(`data-search="${esc(allQuestionSearch(item))}"`,`data-search="${esc(nonQuestionSearch(item,item.episode,item.order))}"`);
    }).join('');
    $('#nonquestions-v2').dataset.count=String(items.length);
  }

  function playlistRefs(playlist){return (Array.isArray(playlist?.items)?playlist.items:[]).map(normalizePlaylistRef).filter(Boolean)}
  function playlistContext(playlist,index){
    const items=playlistRefs(playlist).map(ref=>{
      const info=itemInfo(ref);
      return info?{id:`ref:${ref}`,ref,episode:info.episode,start:info.start||0,question:info.question||null}:null;
    }).filter(Boolean);
    return {type:'playlist',id:`playlist:${playlist.id}`,label:playlist.name||'Playlist',items,index};
  }
  function renderPlaylists(){
    state.playlists=safePlaylists(readJson(PLAYLISTS_KEY,state.playlists));
    const box=$('#playlists-v2');
    if(!state.playlists.length){
      box.innerHTML=`<div class="playlist-toolbar"><strong>${text('Moje playlisty','Moje playlisty')}</strong><button class="playlist-add" type="button" aria-label="${text('Nový playlist','Nový playlist')}">+</button></div><div class="empty">${text('Zatím nemáte žádný playlist.','Zatiaľ nemáte žiadny playlist.')}</div>`;
      return;
    }
    box.innerHTML=`<div class="playlist-toolbar"><strong>${text('Moje playlisty','Moje playlisty')}</strong><button class="playlist-add" type="button" aria-label="${text('Nový playlist','Nový playlist')}">+</button></div><div class="grid">${state.playlists.map(playlist=>{
      const items=playlistRefs(playlist).map(itemInfo).filter(Boolean);
      const search=norm(`${playlist.name} ${items.map(item=>`${item.title} ${item.subtitle}`).join(' ')}`);
      return `<details class="playlist-card searchable" data-id="${esc(playlist.id)}" data-search="${esc(search)}"><summary><span class="playlist-title">${esc(playlist.name||'Playlist')}</span><span class="playlist-count">${items.length} ${text('položek','položiek')}</span><span class="playlist-actions"><button type="button" class="icon-button edit" title="${text('Upravit','Upraviť')}">✎</button><button type="button" class="icon-button share" title="${text('Sdílet','Zdieľať')}">🔗</button><button type="button" class="icon-button delete" title="${text('Smazat','Zmazať')}">🗑</button></span></summary><ol class="playlist-items">${items.length?items.map((item,index)=>`<li class="playlist-item"><button type="button" class="playlist-open" data-item-index="${index}" data-ref="${esc(item.ref)}"><b>${summaryMathHtml(item.title)}</b><br><small>${esc(item.subtitle)}</small></button></li>`).join(''):`<li class="empty">${text('Playlist je prázdný.','Playlist je prázdny.')}</li>`}</ol></details>`;
    }).join('')}</div>`;
    parityTypeset(box);
  }

  function renderData(){
    const listened=Object.values(state.progress).filter(x=>x?.completed).length;
    const inProgress=Object.values(state.progress).filter(x=>x&&!x.completed&&Number(x.currentTime)>10).length;
    $('#data-v2').innerHTML=`<div class="data-grid">
      <article class="data-card"><h2>${text('Tvoje data','Tvoje dáta')}</h2><p>${listened} ${text('poslechnutých','vypočutých')}, ${inProgress} ${text('rozposlouchaných epizod','rozpočúvaných epizód')} a ${state.playlists.length} ${text('playlistů','playlistov')}.</p><div class="data-actions"><button class="primary-button data-export" type="button">${text('Stáhnout zálohu','Stiahnuť zálohu')}</button><button class="secondary-button data-import" type="button">${text('Načíst zálohu','Načítať zálohu')}</button></div><p class="data-note">${text('V2 používá stejné formáty dat jako původní aplikace. Při samotném otevření této stránky se stará data nepřepisují ani nepřevádějí.','V2 používa rovnaké formáty dát ako pôvodná aplikácia. Pri samotnom otvorení tejto stránky sa staré dáta neprepisujú ani nekonvertujú.')}</p></article>
      <article class="data-card"><h2>${text('Smazání dat','Zmazanie dát')}</h2><p>${text('Odstraní data Vedátoru uložená v tomto zařízení včetně offline kopií.','Odstráni dáta Vedátora uložené v tomto zariadení vrátane offline kópií.')}</p><button class="danger-button data-clear" type="button">${text('Smazat veškerá data','Zmazať všetky dáta')}</button><p class="data-note">${text('Tato akce proběhne pouze po dalším výslovném potvrzení.','Táto akcia prebehne iba po ďalšom výslovnom potvrdení.')}</p></article>
    </div>`;
  }

  function applyStaticUi(){
    document.documentElement.lang=sk()?'sk':'cs';
    document.title=text('Vedátorský podcast – V2','Vedátorský podcast – V2');
    const eyebrow=$('#eyebrow-v2'),heading=$('#heading-v2'),search=$('#search-v2');
    if(eyebrow)eyebrow.textContent=text('Radikální testovací V2','Radikálna testovacia V2');
    if(heading)heading.textContent=text('Vedátorský podcast','Vedátorský podcast');
    if(search)search.placeholder=text('Hledat v právě otevřené záložce…','Hľadať v práve otvorenej záložke…');
    const labels={episodes:text('Epizody','Epizódy'),series:text('Série a témata','Série a témy'),questions:text('Otázky','Otázky'),nonquestions:text('Neotázky','Neotázky'),ask:text('Zeptej se','Spýtaj sa'),playlists:'Playlisty',sliby:text('Sliby','Sľuby'),feedback:text('Zpětná vazba','Spätná väzba'),data:text('Moje data','Moje dáta')};
    $$('.tab-v2').forEach(button=>{if(labels[button.dataset.view])button.textContent=labels[button.dataset.view]});
    $('#feedback-v2')?.setAttribute('aria-label',labels.feedback);
    $('#feedback-frame-v2')?.setAttribute('title',text('Zpětná vazba k aplikaci Vedátor','Spätná väzba k aplikácii Vedátor'));
    if($('#feedback-link-v2'))$('#feedback-link-v2').textContent=text('Otevřít formulář samostatně','Otvoriť formulár samostatne');
    $$('.language-v2 button[data-lang]').forEach(button=>{
      const active=button.dataset.lang===state.language;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
    });
  }
  function rerenderLanguage(){
    readyTabLists.clear(); // Backup import, data refresh and language changes require fresh card labels.
    renderEpisodes();
    if(!startCatalog){renderSeries();renderQuestions();renderNonQuestions();renderPlaylists();renderData()}
    applyStaticUi();filterActive();syncPlayer();
  }
  function setLanguage(next){
    const language=next==='sk'?'sk':'cz';if(state.language===language)return;
    state.language=language;dubbingBlockedSession=null;try{localStorage.setItem(LANGUAGE_KEY,language)}catch{}
    rerenderLanguage();
    window.dispatchEvent(new CustomEvent('vedatorlanguagechange',{detail:{language}}));
  }

  function setView(view){
    state.view=view;
    $$('.tab-v2').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $$('.view-v2').forEach(v=>v.classList.toggle('hidden',v.dataset.view!==view));
    if(view==='playlists')renderPlaylists();
    if(view==='data'){loadUserData();renderData()}
    filterActive();
  }
  function filterActive(){
    const q=norm(state.query.trim()),active=$(`.view-v2[data-view="${state.view}"]`);
    if(!active)return;
    const cards=[...active.querySelectorAll('.searchable')];let shown=0;
    cards.forEach(card=>{const ok=!q||String(card.dataset.search||'').includes(q);card.classList.toggle('filtered-out',!ok);if(ok)shown++});
    if(state.view==='episodes')$('#count-v2').textContent=q?`${shown} ${text('nalezených epizod','nájdených epizód')}`:`${state.data.episodes.length} ${text('epizod','epizód')}`;
    else if(state.view==='questions')$('#count-v2').textContent=q?`${shown} ${text('nalezených otázek','nájdených otázok')}`:`${state.data.questions.length} ${text('otázek','otázok')}`;
    else if(state.view==='nonquestions')$('#count-v2').textContent=q?`${shown} ${text('nalezených položek','nájdených položiek')}`:`${active.dataset.count||shown} ${text('neotázek','neotázok')}`;
    else if(state.view==='series')$('#count-v2').textContent=q?`${shown} ${text('nalezených sérií','nájdených sérií')}`:`${state.data.series.length} ${text('sérií','sérií')}`;
    else if(state.view==='playlists')$('#count-v2').textContent=q?`${shown} ${text('nalezených playlistů','nájdených playlistov')}`:`${state.playlists.length} ${text('playlistů','playlistov')}`;
    else $('#count-v2').textContent=text('Lokální data','Lokálne dáta');
  }

  let continuousPlayer=null,continuousContextOffset=0,playerSeekEditing=false,nativePendingPosition=null;
  const continuousActive=()=>Boolean(continuousPlayer?.session);
  const youtubeActive=()=>Boolean(youtubeSession);
  function playbackIsPlaying(){return youtubeActive()?youtubeSession.wantPlay:continuousActive()?continuousPlayer.session.wantPlay:nativePendingPosition?.sequence===playbackSequence?playbackAutoplayWanted:!playerNodes().audio.paused}
  function playbackClock(){
    if(youtubeActive())return youtubePlaybackClock();
    const audio=playerNodes().audio;
    if(continuousActive()){
      const session=continuousPlayer.session,index=(state.context?.index??continuousContextOffset)-continuousContextOffset;
      const part=session.parts.find(p=>p.index===index),saved=Number(state.progress[state.current?.key]?.duration)||0;
      const duration=part?.end!=null?Math.max(0,part.end-part.start):part?.durationHint||session.indexes.get(session.items[index]?.url)?.duration||saved;
      const pending=index===session.index&&session.seekTo!=null;
      const time=pending?session.seekTo:part?Math.round(Math.max(0,(Number(audio.currentTime)||0)-part.start)*1000)/1000:Math.max(0,Number(session.items[index]?.startAt)||0);
      return {time:duration?Math.min(time,duration):time,duration,available:part?Math.max(time,continuousPlayer.bufferEnd()-part.start):time,ready:!pending&&audio.readyState>0&&Boolean(part?.bytes),pending};
    }
    const pending=nativePendingPosition?.sequence===playbackSequence&&nativePendingPosition.key===state.current?.key?nativePendingPosition:null;
    return {time:pending?pending.time:Number(audio.currentTime)||0,duration:Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:Number(state.progress[state.current?.key]?.duration)||0,available:0,ready:!pending&&audio.readyState>0,pending:Boolean(pending)};
  }
  function stopContinuousPlayback(){
    if(!continuousActive())return;
    playbackSwitchingSource=true;continuousPlayer.stop();playbackSwitchingSource=false;
  }
  function canStartContinuous(){
    const c=state.context;
    return !startCatalog&&ContinuousAudio.supported()&&c&&['series','playlist','episodes','questions','nonquestions'].includes(c.type)&&c.index>=0&&c.index<c.items.length-1&&c.items.slice(c.index).every(item=>item.episode?.enclosure);
  }
  function beginContinuousPlayback(target=0){
    const n=playerNodes(),context=state.context;
    if(!continuousPlayer){
      continuousPlayer=new ContinuousAudio(n.audio,{systemTimeline:'stream',manageEvents:false,installMediaSession:false,diagnostics:false,log:message=>{if(message.startsWith('CHYBA')||message.startsWith('PLAY CHYBA'))console.warn('Vedátor: '+message)}});
      continuousPlayer.addEventListener('beforeseek',()=>saveProgress(true,false));
      continuousPlayer.addEventListener('track',event=>{
        if(!state.context||!continuousActive())return;
        const index=continuousContextOffset+event.detail.index;if(index===state.context.index)return;
        if(event.detail.automatic)saveProgress(true,true);
        const item=state.context.items[index];if(!item)return;
        state.context={...state.context,index};state.current={episode:item.episode,key:episodeKey(item.episode.number),itemRef:item.ref||epRef(item.episode.number)};state.lastSavedSecond=-1;
        syncPlayer();saveProgress(true,false);
      });
      continuousPlayer.addEventListener('update',()=>{if(continuousActive()){syncPlayer();saveProgress(false,false)}});
      continuousPlayer.addEventListener('problem',event=>{n.help.textContent=event.detail.message;playbackNeedsReload=Boolean(continuousPlayer.session?.failed||n.audio.error)});
    }
    continuousContextOffset=context.index;
    const items=context.items.slice(context.index).map((item,index)=>({number:item.episode.number,title:episodeCopy(item.episode).title,url:item.episode.enclosure,startAt:index===0?Math.max(0,Number(target)||0):Math.max(0,Number(item.start)||0),resolveUrl:()=>playbackUrl(item.episode)}));
    n.help.textContent=target>0?text('Načítám od ','Načítavam od ')+fmtTime(target)+'…':text('Pozice se průběžně ukládá do tohoto zařízení.','Pozícia sa priebežne ukladá do tohto zariadenia.');
    continuousPlayer.start(items,{seekTo:target>0?target:null});n.audio.playbackRate=state.speed;n.shell.classList.remove('hidden');syncPlayer();
  }
  function applyNativePosition(){
    const pending=nativePendingPosition,audio=playerNodes().audio;
    if(!pending||pending.sequence!==playbackSequence||pending.key!==state.current?.key||audio.readyState===0)return;
    const end=Number.isFinite(audio.duration)&&audio.duration>0?Math.max(0,audio.duration-.001):Infinity;
    pending.time=Math.min(end,pending.time);
    try{audio.currentTime=pending.time;if(Math.abs(audio.currentTime-pending.time)<.2)nativePendingPosition=null}catch{}
  }
  function seekPlayback(seconds,{restart=true}={}){
    const target=Math.max(0,Number(seconds)||0),audio=playerNodes().audio;
    if(youtubeActive()){
      const session=youtubeSession,wasDubbingHold=dubbing?.holding;resetDubbingSpeech(true);if(wasDubbingHold&&session.wantPlay&&session.ready)try{session.player.playVideo()}catch{}session.time=target;session.pendingSeek=target;session.seekDeadline=Date.now()+2500;
      if(session.ready)session.player.seekTo(target,true);
      saveProgress(true,false);syncPlayer();return;
    }
    if(dubbing&&!dubbing.video)resetDubbingSpeech(true);
    if(continuousActive()){
      if(continuousPlayer.seek(target)){saveProgress(true,false);syncPlayer();return}
      if(restart&&state.current)openPlayback(state.current.episode,{start:target,context:state.context,itemRef:state.current.itemRef,autoplay:playbackIsPlaying()});
      return;
    }
    nativePendingPosition={sequence:playbackSequence,key:state.current?.key,time:target};applyNativePosition();
    saveProgress(true,false);syncPlayer();
  }
  /* CONTINUOUS_AUDIO_ENGINE_BEGIN */
  // Every episode boundary stays within one MSE stream, including after a seek.
  // Sparse MP3 frame positions let a manual seek restart MSE at an exact audio
  // position without falling back to a native source that ends between episodes.
  class MP3Frames {
    constructor(index,{offset=0,time=0}={}){Object.assign(this,{index,offset,time,pending:new Uint8Array(),skip:0})}
    feed(bytes){
      const data=new Uint8Array(this.pending.length+bytes.length);data.set(this.pending);data.set(bytes,this.pending.length);
      let i=0;
      if(this.offset===0&&data.length>=3&&data[0]===73&&data[1]===68&&data[2]===51){
        if(data.length<10){this.pending=data;return}
        this.skip=10;for(let j=6;j<10;j++)this.skip+=(data[j]&127)*2**(7*(9-j));
        if(data[3]===4&&(data[5]&16))this.skip+=10;
      }
      if(this.skip){const take=Math.min(data.length,this.skip);i+=take;this.skip-=take}
      while(i+4<=data.length&&!this.skip){
        const a=data[i+1],b=data[i+2],version=(a>>3)&3,rateIndex=(b>>2)&3;
        if(data[i]!==255||(a&224)!==224||((a>>1)&3)!==1||version===1||rateIndex===3){i++;continue}
        const table=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
        const bitrate=table[b>>4]||0;if(!bitrate){i++;continue}
        const rate=[44100,48000,32000][rateIndex]/(version===3?1:version===2?2:4);
        const length=Math.floor((version===3?144000:72000)*bitrate/rate)+((b>>1)&1);
        if(i+length>data.length)break;
        const offset=this.offset+i,last=this.index.anchors.at(-1);
        if(!last||offset>last.offset&&this.time-last.time>=.5)this.index.anchors.push({offset,time:this.time});
        this.time+=(version===3?1152:576)/rate;i+=length;
      }
      this.offset+=i;this.pending=data.slice(i);
    }
  }

  class ContinuousAudio extends EventTarget {
    constructor(audio,{lead=180,keepBehind=45,chunkSize=262144,fetcher=globalThis.fetch.bind(globalThis),log=()=>{},systemTimeline='episode',seekTimeout=20000,cacheLimit=8*1048576,manageEvents=true,installMediaSession=true,diagnostics=true}={}){
      super();Object.assign(this,{audio,lead,keepBehind,chunkSize,fetcher,log,systemTimeline,seekTimeout,cacheLimit,diagnostics});this.session=null;this.indexes=new Map();this.rangeCache=new Map();this.cacheBytes=0;this.resolvedUrls=new Map();
      const events=['timeupdate','playing','pause','waiting','stalled','ended','error','ratechange'];
      if(systemTimeline==='stream')events.push('loadedmetadata','durationchange');
      if(manageEvents)for(const event of events)audio.addEventListener(event,()=>this.onAudio(event));
      if(manageEvents&&systemTimeline==='stream'){
        document.addEventListener('visibilitychange',()=>{
          if(!this.session)return;
          this.mediaSnapshot('visibility');
          if(!document.hidden)this.updateMediaSession(true);
        });
        globalThis.addEventListener('pageshow',()=>{if(this.session)this.updateMediaSession(true)});
      }
      if(installMediaSession&&globalThis.navigator?.mediaSession){
        const systemSeekBy=delta=>systemTimeline==='stream'?this.seekTimeline(this.audio.currentTime+delta):this.seekBy(delta);
        const handlers={play:()=>this.play(),pause:()=>this.pause(),seekbackward:d=>systemSeekBy(-(d.seekOffset||10)),seekforward:d=>systemSeekBy(d.seekOffset||10),seekto:d=>systemTimeline==='stream'?this.seekTimeline(d.seekTime):this.seek(d.seekTime)};
        for(const [action,handler] of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(action,handler)}catch{}
      }
    }
    emit(type,detail={}){this.dispatchEvent(new CustomEvent(type,{detail}))}
    write(message){this.log(message);this.emit('update')}
    static supported(){return Boolean(globalThis.MediaSource?.isTypeSupported('audio/mpeg'))}
    start(items,{quick=false,tailBytes=524288,initialIndex=0,seekTo=null,autoplay=true,indexes=this.indexes}={}){
      if(!ContinuousAudio.supported())throw Error('Tento prohlížeč nepodporuje souvislé přehrávání MP3 přes MSE. Zkus Chrome.');
      if(!items.length||items.some(item=>!item.url))throw Error('Vyber alespoň jeden dostupný díl.');
      this.stop();
      const media=new MediaSource(),url=URL.createObjectURL(media),controller=new AbortController();
      const s={media,url,controller,items:items.map(item=>({...item})),parts:[],index:initialIndex,loadIndex:initialIndex,offset:0,quick:quick&&initialIndex===0,tailBytes,buffer:null,pumping:false,failed:false,complete:false,wantPlay:autoplay,wake:new Set(),sourceChanges:1,transitionCount:0,indexes,seekTo,locating:seekTo!=null};
      this.session=s;
      if(seekTo!=null)s.seekTimer=setTimeout(()=>{
        if(this.session!==s||s.seekTo==null)return;
        s.controller.abort();for(const wake of s.wake)wake();
        this.fail(s,Error('Načtení zvoleného času trvá příliš dlouho. Zkus posun znovu.'));
      },this.seekTimeout);
      const opened=new Promise((resolve,reject)=>{
        const cleanup=()=>{media.removeEventListener('sourceopen',open);controller.signal.removeEventListener('abort',abort)};
        const open=()=>{cleanup();resolve()};
        const abort=()=>{cleanup();reject(new DOMException('Stopped','AbortError'))};
        media.addEventListener('sourceopen',open,{once:true});controller.signal.addEventListener('abort',abort,{once:true});
      });
      this.audio.src=url;this.audio.preload='auto';this.audio.load();
      this.write('START: jeden MediaSource, '+items.length+' dílů; rychlý test='+quick+'; systemTimeline='+this.systemTimeline);
      this.emit('track',{item:s.items[initialIndex],index:initialIndex,quick:s.quick});
      // Keep play() in the user's click. Awaiting the network first loses activation.
      if(autoplay&&seekTo==null)this.play();
      opened.then(async()=>{
        if(this.session!==s)return;
        if(seekTo!=null){
          const found=await this.locate(s,s.items[initialIndex],seekTo);
          if(this.session!==s||s.controller.signal.aborted)return;
          s.offset=found.offset;s.seekOrigin=found.time;s.seekTo=found.target;s.locating=false;s.seekApproximate=Boolean(found.approximate);s.prefetch=found.prefetch;
        }
        s.buffer=media.addSourceBuffer('audio/mpeg');s.buffer.mode='sequence';
        media.duration=Infinity;
        return this.pump(s);
      }).catch(error=>{if(this.session===s&&!controller.signal.aborted)this.fail(s,error)});
      return s;
    }
    stop(){
      const s=this.session;if(!s)return;
      this.session=null;s.wantPlay=false;clearTimeout(s.seekTimer);s.controller.abort();for(const wake of s.wake)wake();
      this.audio.pause();this.audio.removeAttribute('src');this.audio.load();URL.revokeObjectURL(s.url);
      try{navigator.mediaSession.playbackState='none';navigator.mediaSession.metadata=null;navigator.mediaSession.setPositionState?.()}catch{}
      this.write('STOP: proud ukončen uživatelem');
    }
    play(){
      const s=this.session;if(!s)return;s.wantPlay=true;
      if(s.seekTo!=null)return;
      const token=s.playToken=(s.playToken||0)+1;
      try{Promise.resolve(this.audio.play()).catch(error=>{
        if(this.session!==s||!s.wantPlay||s.playToken!==token)return;
        this.write('PLAY CHYBA '+error.name+': '+error.message);
        this.emit('problem',{message:'Přehrávání se nespustilo: '+error.name+' — '+error.message});
      })}catch(error){this.fail(s,error)}
    }
    pause(){const s=this.session;if(s){s.wantPlay=false;s.playToken=(s.playToken||0)+1}this.audio.pause();this.emit('update')}
    ranges(){const b=this.session?.buffer?.buffered;const ranges=[];if(b)for(let i=0;i<b.length;i++)ranges.push([b.start(i),b.end(i)]);return ranges}
    bufferEnd(){const ranges=this.ranges();return ranges.at(-1)?.[1]||0}
    ahead(){return Math.max(0,this.bufferEnd()-(this.audio.currentTime||0))}
    part(){const s=this.session;return s?.parts.find(part=>part.index===s.index)||null}
    position(){const s=this.session,p=this.part();return s?.seekTo!=null?s.seekTo:p?Math.max(0,this.audio.currentTime-p.start):0}
    indexFor(s,item){let index=s.indexes.get(item.url);if(!index){index={anchors:[],duration:0,size:0};s.indexes.set(item.url,index)}return index}
    async loadSeekIndex(s,item,index){
      // Optional exact indexes are small static data, fetched only when seeking.
      // They never delay initial playback or application startup.
      if(!this.seekIndexPromise)this.seekIndexPromise=(async()=>{
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
        try{
          const response=await this.fetcher(new URL('./audio-seek-index.json',location.href).href,{cache:'no-cache',signal:controller.signal});
          if(!response.ok)return null;const data=await response.json();return data.version===1?data:null;
        }catch{return null}finally{clearTimeout(timer)}
      })();
      const data=await this.seekIndexPromise,entry=data?.entries?.[item.url];
      if(this.session!==s||s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
      if(!entry||!Array.isArray(entry.anchors)||!entry.anchors.length||!(entry.duration>0)||!(entry.size>0))return;
      if(index.size&&index.size!==entry.size||index.duration&&Math.abs(index.duration-entry.duration)>.2)return;
      const anchors=entry.anchors.map(([offset,time])=>({offset,time}));
      if(anchors.some((a,i)=>!Number.isFinite(a.time)||!Number.isSafeInteger(a.offset)||a.offset<0||a.offset>=entry.size||a.time<0||a.time>entry.duration||i&&(a.offset<=anchors[i-1].offset||a.time<=anchors[i-1].time)))return;
      index.anchors=anchors;index.duration=entry.duration;index.size=entry.size;index.complete=entry.duration-anchors.at(-1).time<10;
    }
    seekTable(bytes,total=0){
      const u32=i=>((bytes[i]*16777216)+(bytes[i+1]<<16)+(bytes[i+2]<<8)+bytes[i+3])>>>0;
      for(let i=0;i<Math.min(bytes.length-120,262144);i++){
        const a=bytes[i+1],b=bytes[i+2],version=(a>>3)&3,ri=(b>>2)&3;
        if(bytes[i]!==255||(a&224)!==224||((a>>1)&3)!==1||version===1||ri===3)continue;
        const rate=[44100,48000,32000][ri]/(version===3?1:version===2?2:4),mono=(bytes[i+3]>>6)===3;
        const base=i+4+(version===3?(mono?17:32):(mono?9:17));
        for(const j of [base,base+2]){
          if(j+116>bytes.length)continue;
          const tag=String.fromCharCode(...bytes.subarray(j,j+4)),flags=u32(j+4);
          if((tag!=='Xing'&&tag!=='Info')||(flags&7)!==7)continue;
          const frames=u32(j+8),size=u32(j+12),duration=frames*(version===3?1152:576)/rate,toc=Array.from(bytes.subarray(j+16,j+116));
          if(duration>0&&size>0&&toc.every((v,k)=>!k||v>=toc[k-1]))return {kind:'xing',offset:i,size,duration,toc};
        }
      }
      // Check complete consecutive frames before treating a headerless file as
      // constant bitrate; a Xing duration alone does not establish CBR.
      if(total>0){
        let offset=0;if(bytes[0]===73&&bytes[1]===68&&bytes[2]===51){offset=10;for(let j=6;j<10;j++)offset+=(bytes[j]&127)*2**(7*(9-j));if(bytes[3]===4&&(bytes[5]&16))offset+=10}
        const first=offset;let bitrate=0,signature='',count=0;
        while(offset+4<=bytes.length&&count<64){
          const a=bytes[offset+1],b=bytes[offset+2],version=(a>>3)&3,ri=(b>>2)&3;
          if(bytes[offset]!==255||(a&224)!==224||((a>>1)&3)!==1||version===1||ri===3)break;
          const next=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[b>>4]||0,sig=version+':'+ri;
          if(!next||count&&(next!==bitrate||sig!==signature))return null;
          bitrate=next;signature=sig;
          const rate=[44100,48000,32000][ri]/(version===3?1:version===2?2:4),length=Math.floor((version===3?144000:72000)*bitrate/rate)+((b>>1)&1);
          if(offset+length>bytes.length)break;offset+=length;count++;
        }
        if(count>=12)return {kind:'cbr',offset:first,size:total-first,duration:(total-first)*8/(bitrate*1000)};
      }
      return null;
    }
    async fastSeek(s,item,index,target){
      const table=index.seekTable;if(!table)return null;
      const origin=Math.max(0,target-.75),pct=Math.min(99.999999,100*origin/table.duration);
      const slot=Math.floor(pct),fraction=pct-slot;
      const relative=table.kind==='xing'?((table.toc[slot]+((slot===99?256:table.toc[slot+1])-table.toc[slot])*fraction)/256):origin/table.duration;
      const from=Math.max(table.offset,Math.min(table.offset+table.size-4,table.offset+Math.floor(relative*table.size)));
      this.write('PŘÍMÉ HLEDÁNÍ: '+table.kind+' díl '+item.number+'; byte='+from);
      const probeSize=Math.min(this.chunkSize,65536),result=await this.request(s,item.url,{Range:'bytes='+from+'-'+(from+probeSize-1)});
      if(this.session!==s||s.controller.signal.aborted){await result.response?.body?.cancel();throw new DOMException('Stopped','AbortError')}
      if(result.status!==206){await result.response?.body?.cancel();return null}
      const bytes=result.bytes,header=i=>{
        if(i+4>bytes.length)return null;
        const a=bytes[i+1],b=bytes[i+2],version=(a>>3)&3,ri=(b>>2)&3;
        if(bytes[i]!==255||(a&224)!==224||((a>>1)&3)!==1||version===1||ri===3)return null;
        const bitrate=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[b>>4];if(!bitrate)return null;
        const rate=[44100,48000,32000][ri]/(version===3?1:version===2?2:4);
        return Math.floor((version===3?144000:72000)*bitrate/rate)+((b>>1)&1);
      };
      for(let i=0;i<Math.min(bytes.length-4,8192);i++){
        const first=header(i),second=first&&header(i+first),third=second&&header(i+first+second);
        if(first&&second&&third){
          const offset=from+i,time=origin+i/(table.size/table.duration);
          return {offset,time,target,approximate:table.kind==='xing',prefetch:{...result,bytes:bytes.subarray(i),eof:from+bytes.length>=table.offset+table.size}};
        }
      }
      return null;
    }
    async locate(s,item,target){
      const index=this.indexFor(s,item);
      await this.loadSeekIndex(s,item,index);
      if(index.duration)target=Math.min(target,Math.max(0,index.duration-.1));
      let anchor=index.anchors.findLast(a=>a.time<=Math.max(0,target-.75));
      // Already indexed audio needs just one range request from a nearby frame.
      if(anchor&&(index.complete||index.anchors.at(-1).time>=target))return {...anchor,target};
      if(!index.seekTable){
        const head=await this.request(s,item.url,{Range:'bytes=0-'+(this.chunkSize-1)});
        if(head.status===206)index.seekTable=this.seekTable(head.bytes,head.total||index.size);
        else await head.response?.body?.cancel();
      }
      if(index.seekTable){const fast=await this.fastSeek(s,item,index,target);if(fast)return fast}
      anchor=anchor||{offset:0,time:0};let offset=anchor.offset;
      const scan=new MP3Frames(index,anchor),blockSize=Math.max(this.chunkSize,1048576);let lastReport=0;
      this.write('HLEDÁM POZICI dílu '+item.number+' na '+target.toFixed(1)+' s');
      while(this.session===s&&!s.controller.signal.aborted){
        const result=await this.request(s,item.url,{Range:'bytes='+offset+'-'+(offset+blockSize-1)},false,blockSize);
        if(this.session!==s||s.controller.signal.aborted){await result.response?.body?.cancel();throw new DOMException('Stopped','AbortError')}
        if(result.total)index.size=result.total;
        let eof=result.status===416;
        if(result.status===200){
          // A server ignoring Range must be read from zero, without buffering the
          // whole MP3. Frame positions still remain exact for variable bitrate.
          const reader=result.response.body.getReader(),fresh=new MP3Frames(index);
          const cancel=()=>{void reader.cancel().catch(()=>{})};s.controller.signal.addEventListener('abort',cancel,{once:true});
          try{
            while(!s.controller.signal.aborted){
              let timedOut=false;const timer=setTimeout(()=>{timedOut=true;cancel()},20000);let chunk;try{chunk=await reader.read()}finally{clearTimeout(timer)}
              if(timedOut)throw Error('Server přestal posílat zvuková data při hledání času');
              if(chunk.done){eof=true;break}fresh.feed(chunk.value);
              if(fresh.time>target+.1)break;
            }
            if(eof)index.duration=fresh.time;
          }finally{s.controller.signal.removeEventListener('abort',cancel);await reader.cancel().catch(()=>{})}
          if(s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
          if(eof&&index.duration)target=Math.min(target,Math.max(0,index.duration-.1));
          break;
        }else if(result.bytes.length){
          scan.feed(result.bytes);offset+=result.bytes.length;
          eof=result.bytes.length<blockSize||index.size>0&&offset>=index.size;
        }else eof=true;
        if(eof){index.duration=scan.time;if(index.duration)target=Math.min(target,Math.max(0,index.duration-.1));break}
        if(scan.time>target+.1)break;
        if(Date.now()-lastReport>1000){lastReport=Date.now();this.write('HLEDÁNÍ POZICE: připraveno '+scan.time.toFixed(0)+' / '+target.toFixed(0)+' s')}
      }
      if(!index.anchors.length)throw Error('V MP3 se nepodařilo najít zvukovou pozici.');
      anchor=index.anchors.findLast(a=>a.time<=Math.max(0,target-.75))||index.anchors[0];
      return {...anchor,target};
    }
    seek(seconds){
      const s=this.session,p=this.part();
      if(!s||!Number.isFinite(seconds)||seconds<0||seconds>86400)return false;
      const known=p?.end!=null?p.end-p.start:p?.durationHint||this.indexFor(s,s.items[s.index]).duration;
      if(known&&seconds>known)return false;
      if(p&&s.seekTo==null){
        const absolute=p.start+seconds;
        if(this.ranges().some(([start,end])=>absolute>=start&&absolute<end-.03)){
          this.emit('beforeseek',{position:seconds});this.audio.currentTime=absolute;this.write('POSUN ve stejném proudu na '+seconds.toFixed(1)+' s');this.onAudio('timeupdate');return true;
        }
      }
      return this.seekStream(s.index,seconds);
    }
    seekTimeline(seconds){
      const s=this.session;if(!s||!Number.isFinite(seconds)||seconds<0)return false;
      const destination=s.parts.findLast(p=>seconds>=(p.playStart??p.start)&&(p.end==null||seconds<p.end));
      if(destination&&destination.index!==s.index){s.index=destination.index;this.emit('track',{item:s.items[s.index],index:s.index,quick:false,automatic:false})}
      return this.seek(Math.max(0,seconds-(destination?.start||this.part()?.start||0)));
    }
    seekStream(index,seconds){
      const s=this.session;if(!s)return false;
      this.emit('beforeseek',{position:seconds});
      const speed=this.audio.playbackRate,changes=s.sourceChanges,transitions=s.transitionCount;
      const next=this.start(s.items,{initialIndex:index,seekTo:seconds,autoplay:s.wantPlay,indexes:s.indexes});
      next.sourceChanges=changes+1;next.transitionCount=transitions;
      this.audio.playbackRate=speed;
      this.write('POSUN v MSE: díl '+next.items[index].number+' na '+seconds.toFixed(1)+' s; souvislé navazování zachováno');
      return true;
    }
    seekBy(seconds){return this.seek(Math.max(0,this.position()+seconds))}
    onAudio(event){
      const s=this.session;if(!s)return;
      for(const wake of [...s.wake])wake();
      if(event==='error'){
        const e=this.audio.error;this.fail(s,Error('Dekodér '+(e?.code||'?')+': '+(e?.message||'neznámá chyba')));return;
      }
      const time=this.audio.currentTime||0;
      // The media element keeps playing: only the logical episode and metadata change.
      while(s.seekTo==null&&s.index<s.items.length-1){
        const prior=s.parts.find(part=>part.index===s.index),next=s.parts.find(part=>part.index===s.index+1);
        if(prior?.end==null||!next||time<prior.end)break;
        s.index++;s.transitionCount++;
        this.write('PŘECHOD '+s.items[s.index-1].number+' → '+s.items[s.index].number+'; src beze změny; hidden='+document.hidden);
        this.emit('track',{item:s.items[s.index],index:s.index,quick:false,automatic:true});
      }
      if(event==='playing'||event==='waiting'||event==='stalled'||event==='pause'||event==='ended')this.write(event.toUpperCase()+' t='+time.toFixed(2)+' ahead='+this.ahead().toFixed(1)+' hidden='+document.hidden);
      // User pause is recorded by pause(); an internal source reset must not
      // overwrite playback intent while locating/starting a manual seek.
      if(event==='ended')s.wantPlay=false;
      // Warm the small seek map only once audible playback already has room.
      if(s.seekTo==null&&this.ahead()>3&&!this.seekIndexPromise)void this.loadSeekIndex(s,s.items[s.index],this.indexFor(s,s.items[s.index])).catch(()=>{});
      this.updateMediaSession();
      if(this.systemTimeline==='stream'&&(s.snapshotIndex!==s.index||Date.now()-(s.snapshotTime||0)>30000))this.mediaSnapshot('playback');
      this.emit('update');
    }
    mediaSnapshot(reason){
      const s=this.session;if(!s||!this.diagnostics)return;s.snapshotIndex=s.index;s.snapshotTime=Date.now();
      this.write('MEDIA '+reason+' '+JSON.stringify({episode:s.items[s.index]?.number,hidden:document.hidden,paused:this.audio.paused,ended:this.audio.ended,readyState:this.audio.readyState,time:this.audio.currentTime,duration:String(this.audio.duration),declaredState:globalThis.navigator?.mediaSession?.playbackState,timeline:this.systemTimeline,position:s.lastMediaPosition||null,ahead:this.ahead()}));
    }
    updateMediaSession(force=false){
      const s=this.session,session=globalThis.navigator?.mediaSession;if(!s||!session)return;
      const item=s.items[s.index],p=this.part();
      try{
        // Declare playing after playback actually starts, not before loading audio.
        const playbackState=this.audio.paused||this.audio.ended?'paused':'playing';
        if(this.systemTimeline!=='stream'||force||s.declaredState!==playbackState){session.playbackState=playbackState;s.declaredState=playbackState}
        if((force||s.metadataIndex!==s.index)&&typeof MediaMetadata!=='undefined'){
          session.metadata=new MediaMetadata({title:item.title,artist:'Vedátorský podcast',artwork:[{src:new URL('./icon-512.png',location.href).href,sizes:'512x512',type:'image/png'}]});s.metadataIndex=s.index;
        }
        if(this.systemTimeline==='stream'){
          // The OS controls ONE MSE stream, not a finite episode followed by a reset.
          // Keep its position on the native timeline. Infinity is the standard
          // representation until endOfStream gives the whole queue a finite end.
          const duration=this.audio.duration>0?this.audio.duration:Infinity;
          const position=Math.min(duration,Math.max(0,this.audio.currentTime||0)),playbackRate=this.audio.playbackRate||1;
          session.setPositionState?.({duration,position,playbackRate});
          s.lastMediaPosition={duration:String(duration),position,playbackRate};
        }else{
          if(p?.end!=null){const duration=p.end-p.start;if(duration>0)session.setPositionState?.({duration,position:Math.min(duration,this.position()),playbackRate:this.audio.playbackRate})}
          else session.setPositionState?.();
        }
      }catch(error){
        if(this.systemTimeline==='stream'){
          const key=error.name+': '+error.message;if(key!==s.mediaError){s.mediaError=key;this.write('MEDIA API CHYBA '+key)}
        }
      }
    }
    async mutation(s,operation){
      if(this.session!==s||s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
      return new Promise((resolve,reject)=>{
        const b=s.buffer,signal=s.controller.signal;
        const cleanup=()=>{b.removeEventListener('updateend',done);b.removeEventListener('error',error);signal.removeEventListener('abort',abort)};
        const done=()=>{cleanup();resolve()};
        const error=()=>{cleanup();reject(Error('SourceBuffer odmítl zvuková data'))};
        const abort=()=>{cleanup();reject(new DOMException('Stopped','AbortError'))};
        b.addEventListener('updateend',done,{once:true});b.addEventListener('error',error,{once:true});signal.addEventListener('abort',abort,{once:true});
        try{operation(b)}catch(e){cleanup();reject(e)}
      });
    }
    waitForRoom(s){
      if(s.seekTo!=null||this.ahead()<this.lead)return Promise.resolve();
      return new Promise(resolve=>{
        const check=()=>{if(this.session!==s||s.controller.signal.aborted||s.seekTo!=null||this.ahead()<this.lead){s.wake.delete(check);resolve()}};
        s.wake.add(check);check();
      });
    }
    async prune(s,emergency=false){
      const cut=this.audio.currentTime-(emergency?8:this.keepBehind),first=this.ranges()[0]?.[0];
      if(first!==undefined&&cut>first+5)await this.mutation(s,b=>b.remove(first,cut));
    }
    async append(s,bytes){
      await this.prune(s);
      try{await this.mutation(s,b=>b.appendBuffer(bytes))}catch(error){
        if(error.name!=='QuotaExceededError')throw error;
        await this.prune(s,true);await this.mutation(s,b=>b.appendBuffer(bytes));
      }
      if(s.seekTo!=null&&this.bufferEnd()>s.seekTo-(s.seekOrigin||0)+.05){
        const target=s.seekTo-(s.seekOrigin||0);this.audio.currentTime=Math.max(0,target);s.seekTo=null;clearTimeout(s.seekTimer);
        this.write('POSUN PŘIPRAVEN: souvislý MSE proud');
        if(s.wantPlay)this.play();else this.updateMediaSession(true);
      }
      this.emit('update');
    }
    cachedRange(url,headers){
      const match=headers.Range?.match(/^bytes=(\d+)-(\d+)$/);if(!match)return null;
      const from=Number(match[1]),end=Number(match[2]);
      for(const [key,entry] of this.rangeCache){
        if(entry.url!==url||entry.from>from||entry.from+entry.bytes.length<=from)continue;
        if(Date.now()-entry.time>300000){this.rangeCache.delete(key);this.cacheBytes-=entry.bytes.length;continue}
        const to=Math.min(end+1,entry.from+entry.bytes.length);
        // Do not mistake a cached partial prefix for the end of the file.
        if(to<end+1&&to!==entry.total)continue;
        this.rangeCache.delete(key);this.rangeCache.set(key,entry);
        const bytes=entry.bytes.subarray(from-entry.from,to-entry.from);
        return {status:206,bytes,total:entry.total,eof:entry.total>0&&to>=entry.total};
      }
      return null;
    }
    rememberRange(url,headers,bytes,total){
      const match=headers.Range?.match(/^bytes=(\d+)-(\d+)$/);if(!match||!bytes.length||bytes.length>this.cacheLimit)return;
      const key=url+'|'+match[1],prior=this.rangeCache.get(key);
      if(prior)this.cacheBytes-=prior.bytes.length;
      const stored=bytes.slice();this.rangeCache.delete(key);this.rangeCache.set(key,{url,from:Number(match[1]),bytes:stored,total,time:Date.now()});this.cacheBytes+=stored.length;
      while(this.cacheBytes>this.cacheLimit||this.rangeCache.size>128){const [oldKey,entry]=this.rangeCache.entries().next().value;this.cacheBytes-=entry.bytes.length;this.rangeCache.delete(oldKey)}
    }
    async request(s,url,headers={},headersOnly=false,maxBytes=this.chunkSize,onChunk=null){
      if(s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
      const item=s.items.find(item=>item.url===url);
      if(item?.resolveUrl){item.sourceUrl=await item.resolveUrl()||url;if(this.session!==s||s.controller.signal.aborted)throw new DOMException('Stopped','AbortError')}
      const mediaUrl=item?.sourceUrl||url,rangeKey=mediaUrl.startsWith('blob:')?mediaUrl:url;
      const cached=!headersOnly&&this.cachedRange(rangeKey,headers);
      if(cached){
        if(onChunk){await onChunk(cached.bytes,cached.total);return {...cached,bytes:new Uint8Array(),streamed:true,received:cached.bytes.length}}
        return cached;
      }
      let last;
      for(let attempt=0;attempt<3;attempt++){
        if(s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
        const controller=new AbortController(),abort=()=>controller.abort();
        s.controller.signal.addEventListener('abort',abort,{once:true});
        let timeout=setTimeout(()=>controller.abort(),20000),delivered=0;
        try{
          const direct=mediaUrl===url?this.resolvedUrls.get(url):null,target=direct&&direct.until>Date.now()?direct.url:mediaUrl;
          const options={method:headersOnly?'HEAD':'GET',mode:'cors',cache:'default',headers,signal:controller.signal};
          let response=await this.fetcher(target,options);
          // CDN URLs may be signed. An expired/rejected direct URL is resolved
          // again through the original enclosure, never left stuck in the cache.
          if(!response.ok&&response.status!==416&&target!==mediaUrl){await response.body?.cancel();this.resolvedUrls.delete(url);response=await this.fetcher(mediaUrl,options)}
          if(response.status===416){await response.body?.cancel();return {status:416,bytes:new Uint8Array()}}
          if(!response.ok)throw Error('HTTP '+response.status);
          if(response.url&&response.url!==url&&/^https?:/.test(response.url))this.resolvedUrls.set(url,{url:response.url,until:Date.now()+120000});
          if(headersOnly){const size=Number(response.headers.get('content-length'))||0;await response.body?.cancel();return {size}}
          if(response.status===200)return {status:200,response,total:Number(response.headers.get('content-length'))||0};
          const range=response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
          if(range&&headers.Range&&Number(range[1])!==Number(headers.Range.match(/bytes=(\d+)/)?.[1]))throw Error('Server vrátil jinou část MP3, než byla požadována');
          const total=range?Number(range[3]):this.indexes.get(url)?.size||0;
          if(onChunk&&response.body){
            const reader=response.body.getReader(),chunks=[];let received=0;
            try{
              while(true){
                const {done,value}=await reader.read();if(done)break;
                clearTimeout(timeout);timeout=setTimeout(()=>controller.abort(),20000);
                received+=value.length;if(received>maxBytes)throw Error('Server vrátil příliš velký MP3 blok');
                chunks.push(value);delivered+=value.length;
                await onChunk(value,total);
              }
            }finally{await reader.cancel().catch(()=>{})}
            const bytes=new Uint8Array(received);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
            const fullSize=total||this.indexes.get(url)?.size||0;this.rememberRange(rangeKey,headers,bytes,fullSize);
            return {status:206,bytes:new Uint8Array(),total:fullSize,streamed:true,received};
          }
          const bytes=new Uint8Array(await response.arrayBuffer());
          if(bytes.length>maxBytes)throw Error('Server vrátil příliš velký MP3 blok');
          this.rememberRange(rangeKey,headers,bytes,total);
          return {status:response.status,bytes,total};
        }catch(error){
          if(s.controller.signal.aborted)throw error;
          // Appended bytes must never be appended a second time by an automatic
          // retry. pump has advanced its offset so the explicit retry can resume.
          if(delivered)throw error;
          last=error;this.write('SÍŤ pokus '+(attempt+1)+'/3: '+error.name+' '+error.message);
        }finally{clearTimeout(timeout);s.controller.signal.removeEventListener('abort',abort)}
      }
      throw last;
    }
    async tailOffset(s,item){
      // Content-Length is CORS-safelisted. Content-Range usually is not exposed by Podbean.
      const index=this.indexFor(s,item),size=index.size||(await this.request(s,item.url,{},true)).size;
      if(!size)throw Error('Server nesdělil velikost MP3 pro rychlý test. Zvol přehrání celého dílu.');
      const offset=Math.max(0,size-s.tailBytes);s.firstSize=size;this.write('RYCHLÝ TEST: posledních '+(size-offset)+' B prvního dílu');return offset;
    }
    durationHint(bytes,total=0){
      // Xing/Info headers contain a frame count. Reading this first-buffer hint
      // avoids another audio element or a metadata network request at startup.
      const u32=i=>((bytes[i]*16777216)+(bytes[i+1]<<16)+(bytes[i+2]<<8)+bytes[i+3])>>>0;
      for(let i=0;i<Math.min(bytes.length-48,262144);i++){
        if(bytes[i]!==255||(bytes[i+1]&224)!==224||((bytes[i+1]>>1)&3)!==1)continue;
        const version=(bytes[i+1]>>3)&3,rateIndex=(bytes[i+2]>>2)&3;if(version===1||rateIndex===3)continue;
        const rate=[44100,48000,32000][rateIndex]/(version===3?1:version===2?2:4),mono=(bytes[i+3]>>6)===3;
        const base=i+4+(version===3?(mono?17:32):(mono?9:17));
        for(const j of [base,base+2]){
          if(j+12>bytes.length)continue;
          const tag=String.fromCharCode(...bytes.subarray(j,j+4));
          if((tag==='Info'||tag==='Xing')&&(u32(j+4)&1)){
            const duration=u32(j+8)*(version===3?1152:576)/rate;
            if(duration>0&&duration<604800)return duration;
          }
        }
      }
      // Some newer CBR exports have no Xing header. Use the response's existing
      // size only after checking consecutive MP3 frames with the same bitrate.
      let offset=0;
      if(bytes[0]===73&&bytes[1]===68&&bytes[2]===51){
        offset=10;for(let i=6;i<10;i++)offset+=(bytes[i]&127)*2**(7*(9-i));
        if(bytes[3]===4&&(bytes[5]&16))offset+=10;
      }
      const first=offset;let count=0,bitrate=0,signature='';
      while(offset+4<=bytes.length&&count<64){
        const a=bytes[offset+1],b=bytes[offset+2],version=(a>>3)&3,rateIndex=(b>>2)&3;
        if(bytes[offset]!==255||(a&224)!==224||((a>>1)&3)!==1||version===1||rateIndex===3)break;
        const table=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
        const nextBitrate=table[b>>4]||0,nextSignature=version+':'+rateIndex;
        if(!nextBitrate||(count&&(nextBitrate!==bitrate||nextSignature!==signature)))return 0;
        bitrate=nextBitrate;signature=nextSignature;
        const rate=[44100,48000,32000][rateIndex]/(version===3?1:version===2?2:4);
        offset+=Math.floor((version===3?144000:72000)*bitrate/rate)+((b>>1)&1);count++;
      }
      const duration=(total-first)*8/(bitrate*1000);
      return count>=12&&duration>0&&duration<604800?duration:0;
    }
    readDurationHint(s,part,bytes){
      // Streaming reads can split a large ID3 tag before the first MP3 frame.
      const prior=part.headerBytes||new Uint8Array(),take=Math.min(bytes.length,262144-prior.length);
      const header=new Uint8Array(prior.length+take);header.set(prior);header.set(bytes.subarray(0,take),prior.length);part.headerBytes=header;
      part.durationHint=this.durationHint(header,part.sourceSize);
      const index=this.indexFor(s,s.items[part.index]);index.seekTable=this.seekTable(header,part.sourceSize)||index.seekTable;
      if(index.seekTable)index.size=index.seekTable.offset+index.seekTable.size;
      if(part.durationHint)this.indexFor(s,s.items[part.index]).duration=part.durationHint;
      if(part.durationHint){part.headerBytes=null;return}
      // Podbean's CORS policy can hide Content-Range. A background HEAD provides
      // the full size for headerless CBR exports without delaying audio or startup.
      if(part.sourceSize||part.durationRequested)return;
      part.durationRequested=true;
      void this.request(s,part.url,{},true).then(({size})=>{
        if(this.session!==s||s.controller.signal.aborted||!size)return;
        part.sourceSize=size;const index=this.indexFor(s,s.items[part.index]);index.size=size;index.seekTable=this.seekTable(part.headerBytes||header,size)||index.seekTable;part.durationHint=this.durationHint(part.headerBytes||header,size);
        if(part.durationHint){part.headerBytes=null;this.indexFor(s,s.items[part.index]).duration=part.durationHint}this.emit('update');
      }).catch(()=>{});
    }
    async pump(s){
      if(s.pumping||this.session!==s||s.complete)return;s.pumping=true;s.failed=false;
      try{
        while(s.loadIndex<s.items.length&&this.session===s&&!s.controller.signal.aborted){
          const item=s.items[s.loadIndex];let part=s.parts.find(p=>p.index===s.loadIndex);
          if(!part){
            if(s.loadIndex===0&&s.quick)s.offset=await this.tailOffset(s,item);
            const index=this.indexFor(s,item),boundary=this.bufferEnd();
            let origin=s.parts.length===0?s.seekOrigin||0:0,playStart=boundary,clockStart=boundary-origin,approximate=s.parts.length===0&&s.seekApproximate;
            const startAt=s.parts.length?Math.max(0,Number(item.startAt)||0):0;
            if(startAt){
              const found=await this.locate(s,item,startAt);if(this.session!==s||s.controller.signal.aborted)return;
              origin=found.time;s.offset=found.offset;s.prefetch=found.prefetch;approximate=Boolean(found.approximate);clockStart=boundary-found.target;
              s.buffer.abort();s.buffer.timestampOffset=boundary-(found.target-origin);s.buffer.appendWindowStart=boundary;
            }else if(s.buffer.appendWindowStart)s.buffer.appendWindowStart=0;
            part={index:s.loadIndex,approximate,url:item.url,start:clockStart,playStart,end:null,bytes:0,sourceOffset:s.offset,sourceSize:index.size||(s.loadIndex===0?s.firstSize||0:0),durationHint:index.duration};
            if(!s.quick||s.loadIndex!==0)part.scanner=new MP3Frames(part.approximate?{anchors:[]}:index,{offset:s.offset,time:origin});
            s.parts.push(part);
            this.write('NAČÍTÁM díl '+item.number+'; timeline='+part.start.toFixed(3)+'; byte='+s.offset);
          }
          await this.waitForRoom(s);if(this.session!==s||s.controller.signal.aborted)return;
          const consume=async(bytes,total=0)=>{
            if(this.session!==s||s.controller.signal.aborted)throw new DOMException('Stopped','AbortError');
            if(total)part.sourceSize=total;
            if(!part.durationHint&&part.sourceOffset===0&&part.bytes<262144)this.readDurationHint(s,part,bytes);
            part.scanner?.feed(bytes);await this.append(s,bytes);s.offset+=bytes.length;part.bytes+=bytes.length;
          };
          const from=s.offset,result=s.prefetch||await this.request(s,item.url,{Range:'bytes='+from+'-'+(from+this.chunkSize-1)},false,this.chunkSize,consume);s.prefetch=null;
          if(this.session!==s||s.controller.signal.aborted){await result.response?.body?.cancel();return}
          let eof=result.status===416;
          if(result.status===200){
            const reader=result.response.body.getReader();
            const cancel=()=>{reader.cancel().catch(()=>{})};s.controller.signal.addEventListener('abort',cancel,{once:true});
            let skipped=0;
            try{
              while(this.session===s&&!s.controller.signal.aborted){
                await this.waitForRoom(s);
                if(this.session!==s||s.controller.signal.aborted)return;
                let timedOut=false;
                const readTimer=setTimeout(()=>{timedOut=true;void reader.cancel()},20000);
                let chunk;try{chunk=await reader.read()}finally{clearTimeout(readTimer)}
                if(timedOut)throw Error('Server přestal posílat zvuková data');
                let {done,value}=chunk;if(done){eof=true;break}
                if(skipped<from){const take=Math.min(value.length,from-skipped);value=value.subarray(take);skipped+=take;if(!value.length)continue}
                if(!part.durationHint&&part.sourceOffset===0&&part.bytes<262144)this.readDurationHint(s,part,value);
                part.scanner?.feed(value);await this.append(s,value);s.offset+=value.length;part.bytes+=value.length;
              }
            }finally{s.controller.signal.removeEventListener('abort',cancel);await reader.cancel().catch(()=>{})}
          }else if(result.streamed){
            eof=result.eof??(result.received<this.chunkSize||(part.sourceSize>0&&s.offset>=part.sourceSize));
          }else if(result.bytes.length){
            if(result.total)part.sourceSize=result.total;
            if(!part.durationHint&&part.sourceOffset===0&&part.bytes<262144)this.readDurationHint(s,part,result.bytes);
            part.scanner?.feed(result.bytes);await this.append(s,result.bytes);s.offset+=result.bytes.length;part.bytes+=result.bytes.length;
            eof=result.eof??(result.bytes.length<this.chunkSize||(part.sourceSize>0&&s.offset>=part.sourceSize));
          }else eof=true;
          if(this.session!==s||s.controller.signal.aborted)return;
          if(eof){
            if(!part.bytes)throw Error('MP3 neobsahuje žádná zvuková data');
            if(part.scanner){if(!part.approximate){const index=this.indexFor(s,item);index.duration=part.scanner.time;index.size=s.offset;index.complete=true}part.scanner=null}
            part.end=this.bufferEnd();this.write('PŘIPRAVEN KONEC dílu '+item.number+' na '+part.end.toFixed(3)+' s');
            s.loadIndex++;s.offset=0;this.emit('update');
          }
        }
        if(this.session===s&&!s.controller.signal.aborted&&s.loadIndex===s.items.length){
          s.complete=true;s.media.endOfStream();this.write('CELÝ PLAYLIST PŘIPOJEN; endOfStream až po posledním dílu');
        }
      }catch(error){if(this.session===s&&!s.controller.signal.aborted)this.fail(s,error)}
      finally{s.pumping=false}
    }
    fail(s,error){
      if(this.session!==s)return;clearTimeout(s.seekTimer);s.failed=true;
      this.write('CHYBA '+error.name+': '+error.message+'; src zachován; byte='+s.offset+'; hidden='+document.hidden);
      this.emit('problem',{message:error.message+' Načtená část může dohrát. Tlačítko „Zkusit načítání znovu“ zachová stejný proud.'});
    }
    retry(){const s=this.session;if(s?.seekTo!=null){this.seekStream(s.index,s.seekTo);return}if(s&&!this.audio.error&&s.media.readyState==='open'){this.write('OBNOVUJI NAČÍTÁNÍ bez změny zdroje');void this.pump(s);if(s.wantPlay)this.play()}}
  }
  /* CONTINUOUS_AUDIO_ENGINE_END */

  function currentOfflineRecord(){const key=state.current?episodeKey(state.current.episode.number):'';return key?state.offlineIndex[key]||null:null}
  async function offlineBlobUrl(record){
    if(!record?.cacheUrl||!('caches'in window))return'';
    if(state.blobUrls.has(record.key))return state.blobUrls.get(record.key);
    const cache=await caches.open(OFFLINE_CACHE),response=await cache.match(record.cacheUrl);if(!response)return'';
    const url=URL.createObjectURL(await response.blob());state.blobUrls.set(record.key,url);return url;
  }
  function episodeAudioSource(episode){
    const file=String(episode?.audioFile||'');
    return /^audio\/episode-[1-9]\d*\.mp3$/.test(file)?new URL('./'+file,location.href).href:episode.enclosure;
  }
  async function playbackUrl(episode){
    const record=state.offlineIndex[episodeKey(episode.number)];
    if(record){try{const blob=await offlineBlobUrl(record);if(blob)return blob}catch{}}
    return episodeAudioSource(episode);
  }

  function episodeYoutubeId(episode){const id=String(episode?.youtubeId||'');return /^[A-Za-z0-9_-]{11}$/.test(id)?id:''}
  function episodeCaptionFile(episode){
    // Episode 2 is registered in episode-videos.json. Until the next content
    // bundle regeneration, allow its caption file directly as a fallback.
    const fallback=Number(episode?.number)===2?'captions/episode-2.json':'';
    const file=String(episode?.captionFile||fallback);
    return /^captions\/episode-[1-9]\d*\.json$/.test(file)?file:'';
  }
  function activeCaptionSession(){
    if(youtubeSession)return youtubeSession;
    const episode=state.current?.episode,captionFile=episodeCaptionFile(episode);
    if(!episode||!captionFile){audioCaptionSession=null;return null}
    if(!audioCaptionSession||audioCaptionSession.captionFile!==captionFile||audioCaptionSession.captionGuid!==episode.id){
      audioCaptionSession={
        captionFile,captionGuid:episode.id,videoId:episodeYoutubeId(episode),captionEnglish:episode.captionEnglish===true,
        captions:null,captionLoadStarted:false,captionError:false
      };
    }
    return audioCaptionSession;
  }
  function validateYoutubeCaptions(data,session){
    if(data?.version!==1||data.guid!==session.captionGuid||data.youtubeId!==session.videoId||!Array.isArray(data.cues)||!data.cues.length||data.cues.length>5000)throw new Error('Invalid caption identity');
    let end=0;
    const languages=session.captionEnglish&&data.languages===3?['cs','sk','en']:['cs','sk'];
    for(const cue of data.cues){
      if(!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.start<end||cue.end<=cue.start||!languages.every(lang=>typeof cue.text?.[lang]==='string'&&cue.text[lang].trim()&&cue.text[lang].length<=240))throw new Error('Invalid caption cue');
      end=cue.end;
    }
    return data;
  }
  function ensureYoutubeCaptions(session,forDubbing=false){
    if(!session?.captionFile||!forDubbing&&captionMode()==='off'||session.captionLoadStarted)return;
    session.captionLoadStarted=true;
    let pending=youtubeCaptionFiles.get(session.captionFile);
    if(!pending){
      pending=fetch('./'+session.captionFile,{cache:'no-cache'}).then(response=>{if(!response.ok)throw new Error('Captions HTTP '+response.status);return response.json()});
      youtubeCaptionFiles.set(session.captionFile,pending);
      pending.catch(()=>{if(youtubeCaptionFiles.get(session.captionFile)===pending)youtubeCaptionFiles.delete(session.captionFile)});
    }
    pending.then(data=>{
      // A source switch can temporarily hide this session while the cached
      // caption promise settles. Retain the result for a later return to MP3.
      session.captions=validateYoutubeCaptions(data,session);
      if(activeCaptionSession()===session)syncYoutubeCaptions();
    }).catch(()=>{
      if(youtubeCaptionFiles.get(session.captionFile)===pending)youtubeCaptionFiles.delete(session.captionFile);
      session.captionError=true;
      if(activeCaptionSession()===session)syncYoutubeCaptions();
    });
  }
  let captionReaderActive=false,captionReaderTimer=null,captionReaderWasFullscreen=false;
  let captionReaderControlsVisible=false,captionReaderHistory=false,captionReaderValue='',captionReaderReferenceMarks=[],captionReaderReferenceKey='';
  const CAPTION_READER_SIZE_KEY='vedator-caption-listening-size-v1';
  let captionReaderScale=Math.min(2,Math.max(.6,Number(readJson(CAPTION_READER_SIZE_KEY,1))||1));
  const CAPTION_BOOKMARKS_KEY='vedator-caption-bookmarks-v1',CAPTION_BOOK_SIZE_KEY='vedator-caption-book-size-v1';
  let captionBookMode=false,captionBook=null,captionBookScale=Math.min(1.5,Math.max(.75,Number(readJson(CAPTION_BOOK_SIZE_KEY,1))||1));
  let captionGesture=null,captionHoldTimer=null,captionTapTimer=null,captionLastTap=null,captionSuppressClickUntil=0,captionFeedbackTimer=null;
  const captionBookLanguage=()=>captionMode()==='en'?'en':sk()?'sk':'cs';
  const captionSpace=value=>String(value||'').replace(/\s+/g,' ').trim();
  function captionReferenceMarks(cue,lang,value=captionSpace(cue?.text?.[lang])){
    if(!cue||!value)return [];
    const marks=[];
    for(const record of state.current?.episode?.references||[]){
      const phrase=record.phrase?.[lang];
      if(!phrase||Math.abs(cue.start-record.at)>.00001||!episodeByNumber(record.episode))continue;
      // Match the exact words without removing any line breaks from the displayed cue.
      const escaped=phrase.split(' ').map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+');
      const match=new RegExp(escaped,'u').exec(value);
      if(match)marks.push({from:match.index,to:match.index+match[0].length,record});
    }
    return marks.sort((a,b)=>a.from-b.from);
  }
  function appendReferencedCaption(node,value,marks,from=0,to=value.length){
    let pos=from;
    for(const mark of marks){
      const a=Math.max(mark.from,from),b=Math.min(mark.to,to);
      if(a>=b||a<pos)continue;
      const title=episodeCopy(episodeByNumber(mark.record.episode)).title;
      if(a>pos)node.append(document.createTextNode(value.slice(pos,a)));
      const anchor=document.createElement('a');
      anchor.className='episode-reference-v2 caption-reference-v2';
      anchor.dataset.episodeReference=String(mark.record.episode);anchor.href='#episode='+mark.record.episode;
      anchor.textContent=value.slice(a,b);anchor.title=title;anchor.setAttribute('aria-label',captionSpace(anchor.textContent)+' → '+title);
      node.append(anchor);pos=b;
    }
    if(pos<to)node.append(document.createTextNode(value.slice(pos,to)));
  }
  function captionBookDocument(cues,lang){
    let value='';const ranges=[],marks=[];
    for(const cue of cues){
      const start=value.length,normalized=captionSpace(cue.text[lang]);
      for(const mark of captionReferenceMarks(cue,lang,normalized))marks.push({...mark,from:mark.from+start,to:mark.to+start});
      value+=normalized+' ';ranges.push({start,end:value.length,time:cue.start});
    }
    return {value,ranges,marks};
  }
  // Page ranges address the original normalized text, including across cue and
  // sentence boundaries. No word is dropped when the font or orientation changes.
  function wrapCaptionBook(value,from,limit,width,maxLines,measure){
    const lines=[];let cursor=from;
    while(cursor<limit&&lines.length<maxLines){
      let lo=1,hi=Math.min(512,limit-cursor),fit=0;
      while(lo<=hi){const mid=(lo+hi)>>>1;if(measure(value.slice(cursor,cursor+mid))<=width){fit=mid;lo=mid+1}else hi=mid-1}
      let end=cursor+Math.max(1,fit);
      if(end<limit&&/[\uDC00-\uDFFF]/.test(value[end]))end--;
      if(end<=cursor)end=Math.min(limit,cursor+2);
      if(end<limit&&!/\s/.test(value[end])){const space=value.lastIndexOf(' ',end-1);if(space>cursor)end=space}
      const visibleEnd=end;while(end<limit&&/\s/.test(value[end]))end++;
      lines.push({from:cursor,to:visibleEnd,next:end});cursor=end;
    }
    return {lines,to:cursor};
  }
  function paginateCaptionBook(document,width,maxLines,measure){
    const {value}=document,pages=[];let from=0;
    while(from<value.length){
      let wrapped=wrapCaptionBook(value,from,value.length,width,maxLines,measure);
      if(wrapped.to<value.length){
        const sample=value.slice(from,wrapped.to),minimum=sample.length*.85;
        let boundary=0;
        for(const match of sample.matchAll(/[.!?…][»”"')\]]*(?=\s|$)/g))if(match.index+match[0].length>=minimum)boundary=from+match.index+match[0].length;
        if(boundary>from){while(boundary<value.length&&/\s/.test(value[boundary]))boundary++;wrapped=wrapCaptionBook(value,from,boundary,width,maxLines,measure)}
      }
      const range=document.ranges.find(r=>r.end>from)||document.ranges.at(-1);
      pages.push({from,to:wrapped.to,lines:wrapped.lines,time:range?.time||0});from=wrapped.to;
    }
    return pages;
  }
  function captionBookStorageKey(session,lang){return session.captionFile+'|'+session.captionGuid+'|'+lang}
  function saveCaptionBookPlace(){
    const page=captionBook?.pages[captionBook.index];if(!page)return;
    const stored=readJson(CAPTION_BOOKMARKS_KEY,{}),marks=stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:{};
    marks[captionBook.storageKey]={offset:page.from,time:playbackClock().time,updatedAt:Date.now()};
    const recent=Object.entries(marks).sort((a,b)=>(Number(b[1]?.updatedAt)||0)-(Number(a[1]?.updatedAt)||0)).slice(0,100);
    writeJson(CAPTION_BOOKMARKS_KEY,Object.fromEntries(recent));
  }
  function renderCaptionBook(){
    const node=$('#player-caption-reader-text-v2'),overlay=$('#player-caption-reader-overlay-v2'),session=activeCaptionSession();
    if(!captionReaderActive||!captionBookMode||!node||!session?.captions)return;
    const lang=captionBookLanguage(),storageKey=captionBookStorageKey(session,lang);
    syncCaptionReaderControls();
    node.style.fontSize='';
    const availableWidth=Math.max(1,node.clientWidth||overlay.clientWidth-44||300);
    const base=Math.max(18,Math.min(26,availableWidth/18)),font=base*captionBookScale;
    const overlayStyle=getComputedStyle(overlay);
    // The book's grid reserves the measured toolbar and page counter even when
    // controls are hidden, so tapping cannot move the passage to another page.
    const barHeight=$('#caption-reader-controls-v2').getBoundingClientRect().height||56;
    const footerHeight=$('#caption-book-progress-v2').getBoundingClientRect().height||20;
    const fallbackHeight=(overlay.clientHeight||window.innerHeight)-(parseFloat(overlayStyle.paddingTop)||16)-(parseFloat(overlayStyle.paddingBottom)||16)-barHeight-footerHeight-2*(parseFloat(overlayStyle.rowGap)||16);
    const height=node.clientHeight||fallbackHeight;
    const maxLines=Math.max(1,Math.floor((height-1)/(font*1.6)));
    const layoutKey=[storageKey,availableWidth,font,maxLines].join('|');
    node.style.fontSize=font+'px';
    if(captionBook?.layoutKey!==layoutKey||captionBook.cues!==session.captions.cues){
      const sameBook=captionBook?.storageKey===storageKey;
      const saved=readJson(CAPTION_BOOKMARKS_KEY,{})?.[storageKey];
      const offset=sameBook?captionBook.pages[captionBook.index]?.from:Number.isFinite(saved?.offset)&&Math.abs(saved.time-playbackClock().time)<.5?Math.max(0,saved.offset):null;
      const currentTime=captionBook?captionBook.pages[captionBook.index]?.time:playbackClock().time;
      const document=captionBookDocument(session.captions.cues,lang);
      const canvas=window.document.createElement('canvas'),context=canvas.getContext('2d');
      if(context)context.font=getComputedStyle(node).font;
      const measure=value=>context?context.measureText(value).width:Array.from(value).length*font*.6;
      const pages=paginateCaptionBook(document,Math.max(1,availableWidth-2),maxLines,measure);
      let anchor=offset;
      if(anchor===null||anchor===undefined){anchor=document.ranges.findLast(r=>r.time<=(currentTime||0))?.start||0}
      let index=pages.findIndex(p=>anchor>=p.from&&anchor<p.to);if(index<0)index=Math.max(0,pages.length-1);
      captionBook={...document,cues:session.captions.cues,storageKey,layoutKey,pages,index,font,maxLines};
      delete node.dataset.bookPage;
    }
    const page=captionBook.pages[captionBook.index];if(!page)return;
    const renderKey=captionBook.layoutKey+'|'+page.from;
    if(node.dataset.bookPage!==renderKey){
      node.replaceChildren();
      for(const line of page.lines){
        const span=document.createElement('span');span.className='caption-book-line-v2';appendReferencedCaption(span,captionBook.value,captionBook.marks,line.from,line.to);node.append(span);
        if(line.next>line.to)node.append(document.createTextNode(captionBook.value.slice(line.to,line.next)));
      }
      node.dataset.bookPage=renderKey;node.lang=lang;saveCaptionBookPlace();
    }
    const progress=$('#caption-book-progress-v2');
    if(progress)progress.textContent=text('Strana ','Strana ')+(captionBook.index+1)+' / '+captionBook.pages.length;
    syncCaptionReaderControls();
  }
  function showCaptionReaderFeedback(value){
    const node=$('#caption-reader-feedback-v2');if(!node)return;
    clearTimeout(captionFeedbackTimer);node.textContent=value;node.hidden=false;
    captionFeedbackTimer=setTimeout(()=>{node.hidden=true},1100);
  }
  function turnCaptionBook(delta){
    if(!captionBookMode||!captionBook)return;
    const next=Math.max(0,Math.min(captionBook.pages.length-1,captionBook.index+delta));
    if(next===captionBook.index){showCaptionReaderFeedback(delta>0?text('Poslední strana','Posledná strana'):text('První strana','Prvá strana'));return}
    captionBook.index=next;seekPlayback(captionBook.pages[next].time);renderCaptionBook();
  }
  function setCaptionBookMode(enabled){
    if(!captionReaderActive)return;
    clearCaptionReaderGesture();
    const resumeTime=playbackClock().time;
    if(captionBookMode)saveCaptionBookPlace();
    captionBookMode=enabled;
    const overlay=$('#player-caption-reader-overlay-v2'),node=$('#player-caption-reader-text-v2');
    overlay?.classList.toggle('caption-book-mode-v2',enabled);delete node.dataset.bookPage;
    if(enabled){captionBook=null;pausePlayback();renderCaptionBook()}
    else{
      captionBook=null;captionReaderValue='';node.style.fontSize='';
      // Page turns already update the shared position. Keep its exact time when
      // returning to listening instead of rewinding to the top of the page.
      if(Number.isFinite(resumeTime)&&state.current){const {episode,itemRef}=state.current;void openPlayback(episode,{start:resumeTime,context:state.context,itemRef,autoplay:true})}
      syncYoutubeCaptions();layoutCaptionReader();
    }
    syncCaptionReaderControls();
  }
  function changeCaptionBookSize(delta){
    if(!captionReaderActive)return;
    if(!captionBookMode){captionReaderScale=Math.round(Math.max(.6,Math.min(2,captionReaderScale+delta))*100)/100;writeJson(CAPTION_READER_SIZE_KEY,captionReaderScale);layoutCaptionReader();syncCaptionReaderControls();showCaptionReaderFeedback(Math.round(captionReaderScale*100)+' %');return}
    captionBookScale=Math.round(Math.max(.75,Math.min(1.5,captionBookScale+delta))*100)/100;
    writeJson(CAPTION_BOOK_SIZE_KEY,captionBookScale);renderCaptionBook();
  }
  function toggleCaptionReaderPlayback(){
    if(captionBookMode)return;
    $('#player-play-v2')?.click();syncCaptionReaderControls();
    showCaptionReaderFeedback(playbackIsPlaying()?text('Přehrávání','Prehrávanie'):text('Pauza','Pauza'));
  }
  function finishCaptionReaderHold(gesture){
    if(!gesture?.held||!gesture.resumeAfterHold)return;
    gesture.resumeAfterHold=false;
    // Resume only the playback that this finger paused. A source change, book
    // mode or leaving the foreground must never start another episode by surprise.
    if(!captionReaderActive||captionBookMode||document.hidden||state.current?.key!==gesture.playbackKey||playbackSequence!==gesture.playbackSequence)return;
    if(!playbackIsPlaying())$('#player-play-v2')?.click();
    syncCaptionReaderControls();
    showCaptionReaderFeedback(playbackIsPlaying()?text('Přehrávání','Prehrávanie'):text('Pauza','Pauza'));
  }
  function clearCaptionReaderGesture(resumeHold=false){
    const gesture=captionGesture;
    clearTimeout(captionHoldTimer);clearTimeout(captionTapTimer);captionHoldTimer=null;captionTapTimer=null;captionLastTap=null;captionGesture=null;
    if(resumeHold)finishCaptionReaderHold(gesture);
  }
  function captionReaderTap(x,y,keyboard=false){
    if(!captionReaderActive)return;
    const now=Date.now();
    if(!keyboard&&captionLastTap&&now-captionLastTap.time<320&&Math.hypot(x-captionLastTap.x,y-captionLastTap.y)<48){clearCaptionReaderGesture();exitCaptionReader();return}
    const single=()=>{
      captionTapTimer=null;captionLastTap=null;if(!captionReaderActive)return;
      setCaptionReaderControls(!captionReaderControlsVisible,true);
    };
    if(keyboard){single();return}
    clearTimeout(captionTapTimer);captionLastTap={x,y,time:now};captionTapTimer=setTimeout(single,320);
  }
  const captionReadingCues=new WeakMap();
  function readerCues(cues,lang){
    let languages=captionReadingCues.get(cues);
    if(!languages){languages={};captionReadingCues.set(cues,languages)}
    if(languages[lang])return languages[lang];
    // Only presentation windows change. Preserve the original acoustic timestamps
    // for video/inline captions, and never extend across another spoken cue.
    const result=cues.map((cue,i)=>{
      const value=cue.text[lang].replace(/\s+/g,' ').trim();
      const minimum=Math.min(6,Math.max(1.5,value.length/17));
      const nextStart=cues[i+1]?.start??Infinity;
      let end=Math.min(nextStart,cue.end+2.5,Math.max(cue.end,cue.start+minimum));
      if(nextStart-end<=.8&&nextStart-cue.end<=2.5)end=nextStart;
      const previousEnd=i?cues[i-1].end:0;
      const start=Math.max(previousEnd,cue.start-Math.min(.35,Math.max(0,minimum-(end-cue.start))));
      return {start,end,value,sourceCue:cue};
    });
    // Earlier windows may use some of the same silence. Give that silence to the
    // previous caption first; seeking always produces the same nonoverlapping cue.
    for(let i=1;i<result.length;i++)result[i].start=Math.max(result[i].start,result[i-1].end);
    languages[lang]=result;return result;
  }
  function readerCaptionWindowAt(cues,lang,time){
    const windows=readerCues(cues,lang);let lo=0,hi=windows.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(windows[mid].start<=time)lo=mid+1;else hi=mid}
    const cue=windows[lo-1];return cue&&time<cue.end?cue:null;
  }
  function readerCaptionAt(cues,lang,time){return readerCaptionWindowAt(cues,lang,time)?.value||''}
  function layoutCaptionReader(){
    const node=$('#player-caption-reader-text-v2');if(!captionReaderActive||!node)return;
    if(captionBookMode){renderCaptionBook();return}
    const words=captionReaderValue.replace(/\s+/g,' ').trim().split(' ').filter(Boolean);
    node.style.fontSize='';node.replaceChildren();if(!words.length)return;
    const style=getComputedStyle(node),base=parseFloat(style.fontSize)||Math.max(26,Math.min(56,(window.innerWidth||390)*.06));
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    if(!context){appendReferencedCaption(node,words.join(' '),captionReaderReferenceMarks);return}
    context.font=style.font;
    const measure=value=>context.measureText(value).width;
    const width=node.clientWidth||node.parentElement.clientWidth-44;
    const value=words.join(' ');let lines=[value];
    if(measure(value)>width&&words.length>1){
      let best=Infinity;
      for(let i=1;i<words.length;i++){
        const pair=[words.slice(0,i).join(' '),words.slice(i).join(' ')];
        const a=measure(pair[0]),b=measure(pair[1]);
        // Keep the lines balanced and avoid a single-letter preposition at a break.
        const score=Math.max(a,b)+Math.abs(a-b)*.15+(/(?:^| )[aikosuvz]$/i.test(pair[0])?base*2:0);
        if(score<best){best=score;lines=pair}
      }
    }
    const widest=Math.max(...lines.map(measure));
    const controlsHeight=$('#caption-reader-controls-v2')?.getBoundingClientRect().height||0;
    const height=node.parentElement.clientHeight-Math.max(160,2*(controlsHeight+24));
    let size=Math.min(base,base*width/Math.max(width,widest),Math.max(1,height)/(1.35*lines.length))*captionReaderScale;
    if(captionReaderScale>1){
      // Larger text may use more rows; never shrink it back to the old two-row
      // limit just because the user deliberately enlarged it.
      for(let attempt=0;attempt<4;attempt++){
        context.font=style.fontWeight+' '+size+'px '+style.fontFamily;
        lines=[];let line='';
        for(const word of words){const joined=line?line+' '+word:word;if(line&&measure(joined)>width){lines.push(line);line=word}else line=joined}
        if(line)lines.push(line);
        const factor=Math.min(1,width/Math.max(width,...lines.map(measure)),Math.max(1,height)/(1.35*size*lines.length));
        if(factor>=.999)break;size*=factor;
      }
    }
    node.style.fontSize=size+'px';
    let offset=0;
    for(let i=0;i<lines.length;i++){
      if(i)node.append(document.createTextNode('\n'));
      const line=document.createElement('span');line.className='caption-reader-line-v2';
      appendReferencedCaption(line,value,captionReaderReferenceMarks,offset,offset+lines[i].length);node.append(line);
      offset+=lines[i].length+1;
    }
  }
  function syncCaptionReaderControls(){
    if(!captionReaderActive)return;
    const play=$('#caption-reader-play-v2');
    if(play){play.hidden=captionBookMode;const playing=playbackIsPlaying(),symbol=playing?'❚❚':'▶';if(play.textContent!==symbol)play.textContent=symbol;play.title=playing?text('Pauza','Pauza'):text('Přehrát','Prehrať');play.setAttribute('aria-label',play.title)}
    const back=$('#caption-reader-back-v2'),forward=$('#caption-reader-forward-v2'),close=$('#caption-reader-close-v2');
    if(back){back.hidden=captionBookMode;back.textContent=captionBookMode?'←':'−10 s';back.title=captionBookMode?text('Předchozí strana','Predchádzajúca strana'):text('Zpět o 10 sekund','Späť o 10 sekúnd');back.setAttribute('aria-label',back.title);back.disabled=captionBookMode&&(!captionBook||captionBook.index===0)}
    if(forward){forward.hidden=captionBookMode;forward.textContent=captionBookMode?'→':'+10 s';forward.title=captionBookMode?text('Další strana','Ďalšia strana'):text('Vpřed o 10 sekund','Vpred o 10 sekúnd');forward.setAttribute('aria-label',forward.title);forward.disabled=captionBookMode&&(!captionBook||captionBook.index>=captionBook.pages.length-1)}
    if(close){close.title=text('Zrušit celou obrazovku','Zrušiť celú obrazovku');close.setAttribute('aria-label',close.title)}
    const mode=$('#caption-reader-mode-v2');if(mode){mode.textContent=captionBookMode?text('Poslech','Počúvanie'):text('Čtení','Čítanie');mode.setAttribute('aria-pressed',String(captionBookMode));mode.title=captionBookMode?text('Pokračovat v poslechu od této strany','Pokračovať v počúvaní od tejto strany'):text('Číst jako knížku','Čítať ako knihu');mode.setAttribute('aria-label',mode.title)}
    for(const [id,cs,sl,disabled] of [['caption-book-smaller-v2','Menší písmo','Menšie písmo',captionBookMode?captionBookScale<=.75:captionReaderScale<=.6],['caption-book-larger-v2','Větší písmo','Väčšie písmo',captionBookMode?captionBookScale>=1.5:captionReaderScale>=2]]){const b=$('#'+id);if(b){b.hidden=false;b.title=text(cs,sl);b.setAttribute('aria-label',b.title);b.disabled=disabled}}
    const progress=$('#caption-book-progress-v2');if(progress)progress.hidden=!captionBookMode;
  }
  function setCaptionReaderControls(visible,gesture=false){
    captionReaderControlsVisible=visible;
    const bar=$('#caption-reader-controls-v2');if(bar)bar.hidden=!visible;
    const overlay=$('#player-caption-reader-overlay-v2');overlay?.setAttribute('aria-label',text('Titulky přes celou obrazovku. Klepnutím zobrazíte nebo skryjete ovládání.','Titulky cez celú obrazovku. Ťuknutím zobrazíte alebo skryjete ovládanie.'));
    syncCaptionReaderControls();
    // The browser decides whether it can reveal Android's system navigation.
    if(gesture&&document.fullscreenElement===overlay){
      try{overlay.requestFullscreen?.({navigationUI:visible?'show':'hide'}).catch(()=>{})}catch(_){}
    }
  }
  function addCaptionReaderHistory(){
    if(!captionReaderActive||captionReaderHistory)return;
    history.pushState({...history.state,vedatorCaptionReader:true},'');captionReaderHistory=true;
  }
  // The inline MP3 caption display used to depend on audio timeupdate,
  // which Android may dispatch less often than the fullscreen reader's timer.
  // Poll the exact same playback clock in both modes; never modify YouTube timing.
  let captionInlineTimer=null;
  function updateCaptionInlineTimer(available){
    const shouldRun=available&&Boolean(state.current)&&captionMode()!=='off';
    if(!shouldRun){
      if(captionInlineTimer!==null){clearInterval(captionInlineTimer);captionInlineTimer=null}
      return;
    }
    if(captionInlineTimer!==null)return;
    captionInlineTimer=setInterval(()=>{
      if(document.hidden||!state.current||captionReaderActive||youtubeActive()||captionMode()==='off')return;
      syncYoutubeCaptions();
    },160);
  }
  // Keep the tiny silent loop as a fallback. Chromium does not grant a video
  // screen lock to a 16px muted element, so request the screen lock explicitly.
  // Both are scoped to visible captions/reader or active foreground dubbing.
  // Dubbing alone keeps the screen awake even when the player is collapsed.
  let captionScreenLock=null,captionScreenRequest=null,captionScreenGeneration=0,captionScreenAttempt=0;
  function releaseCaptionScreenLock(){
    captionScreenGeneration++;
    const lock=captionScreenLock;captionScreenLock=null;
    if(lock||captionScreenRequest)captionScreenAttempt=0;
    if(lock)void lock.release().catch(()=>{});
  }
  function requestCaptionScreenLock(force=false){
    if(!captionsNeedAwakeScreen()||!navigator.wakeLock?.request||captionScreenLock||captionScreenRequest)return;
    const now=Date.now();
    if(!force&&now-captionScreenAttempt<15000)return;
    captionScreenAttempt=now;
    const generation=captionScreenGeneration;
    const pending=Promise.resolve().then(()=>navigator.wakeLock.request('screen')).then(lock=>{
      if(generation!==captionScreenGeneration||!captionsNeedAwakeScreen()){
        void lock.release().catch(()=>{});return;
      }
      captionScreenLock=lock;
      lock.addEventListener('release',()=>{if(captionScreenLock===lock)captionScreenLock=null},{once:true});
    }).catch(()=>{}).finally(()=>{if(captionScreenRequest===pending)captionScreenRequest=null});
    captionScreenRequest=pending;
  }
  let captionWakeVideo=null,captionWakeLastRetry=0,captionWakeTimer=null,captionWakeFrameAt=0;
  function captionsNeedAwakeScreen(){
    const shell=$('#player-v2');
    if(document.hidden||!state.current||!episodeCaptionFile(state.current.episode)||!shell||shell.classList.contains('hidden'))return false;
    const visibleCaptions=captionMode()!=='off'&&(captionReaderActive||!shell.classList.contains('player-collapsed-v2'));
    const session=activeCaptionSession();
    const activeDubbing=dubbingWanted&&Boolean(session)&&dubbingBlockedSession!==session&&
      (Boolean(youtubeSession)||dubbingAudioAvailable())&&!dubbing?.suspended&&!session.captionError&&
      (playbackIsPlaying()||playbackAutoplayWanted||Boolean(dubbing?.finishedVideo));
    return visibleCaptions||activeDubbing;
  }
  function playCaptionWakeVideo(force=false){
    const video=captionWakeVideo;
    if(!video||!captionsNeedAwakeScreen())return;
    const now=Date.now();
    if(!force&&now-captionWakeLastRetry<1700)return;
    if(!video.paused&&!video.ended&&!video.error)return;
    captionWakeLastRetry=now;
    if(video.error){
      video.src='./wake-loop.mp4';video.load();
    }
    try{
      const attempted=video.play();
      if(attempted&&typeof attempted.catch==='function')attempted.catch(err=>{
        // A foreground user gesture may be needed on restrictive browsers.
        console.debug('Vedátor: pomocné video čeká na povolení přehrávání',err?.name||err);
      });
    }catch(err){console.debug('Vedátor: pomocné video nepovoleno',err)}
  }
  function moveCaptionWakeVideo(){
    if(!captionWakeVideo)return;
    const overlay=captionReaderActive?$('#player-caption-reader-overlay-v2'):null;
    const parent=overlay||document.body;
    if(captionWakeVideo.parentElement!==parent)parent.appendChild(captionWakeVideo);
    playCaptionWakeVideo(true);
  }
  function startCaptionWakeVideo(){
    if(!captionsNeedAwakeScreen())return;
    if(captionWakeVideo){playCaptionWakeVideo();return}
    const video=document.createElement('video');
    video.className='vedator-caption-wake-video';
    video.setAttribute('aria-hidden','true');
    video.setAttribute('tabindex','-1');
    video.setAttribute('playsinline','');
    video.setAttribute('webkit-playsinline','');
    video.setAttribute('muted','');
    video.setAttribute('autoplay','');
    video.setAttribute('loop','');
    video.muted=true;video.defaultMuted=true;
    video.loop=true;video.autoplay=true;video.playsInline=true;
    video.preload='auto';video.controls=false;
    video.disablePictureInPicture=true;
    // Tiny but actually rendered. Browsers often freeze opacity:0 or display:none videos.
    video.style.cssText='position:fixed;left:0;bottom:0;width:16px;height:16px;opacity:0.025;pointer-events:none;z-index:2147483000;';
    video.src='./wake-loop.mp4';
    captionWakeVideo=video;
    captionWakeFrameAt=Date.now();
    video.addEventListener('timeupdate',()=>{captionWakeFrameAt=Date.now()});
    video.addEventListener('playing',()=>{captionWakeFrameAt=Date.now()});
    video.addEventListener('pause',()=>{
      if(captionWakeVideo===video&&captionsNeedAwakeScreen())setTimeout(()=>playCaptionWakeVideo(true),200);
    });
    video.addEventListener('ended',()=>{
      if(captionWakeVideo===video&&captionsNeedAwakeScreen())playCaptionWakeVideo(true);
    });
    video.addEventListener('error',()=>{
      if(captionWakeVideo===video)console.warn('Vedátor: pomocné video se nepodařilo načíst');
    });
    moveCaptionWakeVideo();
    playCaptionWakeVideo(true);
    captionWakeTimer=setInterval(()=>{
      if(captionWakeVideo!==video||!captionsNeedAwakeScreen())return;
      if(video.error){
        video.src='./wake-loop.mp4';video.load();
      }else if(!video.paused&&video.readyState>=2&&Date.now()-captionWakeFrameAt>6500){
        // A suspended decoder may report "playing" without advancing frames.
        video.pause();video.load();captionWakeFrameAt=Date.now();
      }
      playCaptionWakeVideo();
    },1900);
  }
  function stopCaptionWakeVideo(){
    if(captionWakeTimer!==null){clearInterval(captionWakeTimer);captionWakeTimer=null}
    if(!captionWakeVideo)return;
    const video=captionWakeVideo;
    captionWakeVideo=null;
    video.pause();
    video.removeAttribute('src');
    video.remove();
    video.load();
  }
  function releaseCaptionWake(){releaseCaptionScreenLock();stopCaptionWakeVideo()}
  function refreshCaptionWake(){
    if(captionsNeedAwakeScreen()){startCaptionWakeVideo();requestCaptionScreenLock()}
    else releaseCaptionWake();
  }
  // Try to resume in a real user gesture if autoplay was denied.
  // Capturing lets the retry happen before a button's default handling.
  const retryCaptionWake=()=>{
    if(!captionsNeedAwakeScreen())return;
    if(captionWakeVideo)playCaptionWakeVideo(true);
    requestCaptionScreenLock(true);
  };
  document.addEventListener('pointerdown',retryCaptionWake,{capture:true,passive:true});
  document.addEventListener('keydown',retryCaptionWake,{capture:true});
  document.addEventListener('fullscreenchange',()=>{moveCaptionWakeVideo();refreshCaptionWake()});
  function updateCaptionReader(value,marks=[]){
    if(!captionReaderActive)return;
    if(captionBookMode){if(activeCaptionSession()?.captions)renderCaptionBook();else{const node=$('#player-caption-reader-text-v2');delete node.dataset.bookPage;node.textContent=value}syncCaptionReaderControls();return}
    const key=marks.map(mark=>[mark.from,mark.to,mark.record.episode].join(':')).join(',');
    if(captionReaderValue!==value||captionReaderReferenceKey!==key){
      captionReaderReferenceMarks=marks;captionReaderReferenceKey=key;captionReaderValue=value;layoutCaptionReader();
    }
    syncCaptionReaderControls();
  }
  function exitCaptionReader(fromHistory=false,resumeHold=true){
    if(!captionReaderActive)return;
    if(captionBookMode)saveCaptionBookPlace();
    clearCaptionReaderGesture(resumeHold);clearTimeout(captionFeedbackTimer);$('#caption-reader-feedback-v2').hidden=true;
    captionReaderActive=false;captionReaderWasFullscreen=false;captionReaderValue='';captionBookMode=false;captionBook=null;
    $('#player-caption-reader-overlay-v2')?.classList.remove('caption-book-mode-v2');
    if(captionReaderTimer!==null){clearInterval(captionReaderTimer);captionReaderTimer=null}
    const overlay=$('#player-caption-reader-overlay-v2');
    if(overlay){
      overlay.hidden=true;overlay.setAttribute('aria-hidden','true');
      if(document.fullscreenElement===overlay)document.exitFullscreen?.().catch(()=>{});
    }
    document.body.classList.remove('vedator-caption-reading');
    if(captionReaderHistory){captionReaderHistory=false;if(!fromHistory&&history.state?.vedatorCaptionReader)history.back()}
    moveCaptionWakeVideo();
    $('#player-caption-reader-button-v2')?.focus({preventScroll:true});
  }
  function enterCaptionReader(){
    if(captionReaderActive||captionMode()==='off'||!activeCaptionSession()?.captionFile)return;
    const overlay=$('#player-caption-reader-overlay-v2');if(!overlay)return;
    clearCaptionReaderGesture();captionSuppressClickUntil=0;
    captionReaderActive=true;captionReaderWasFullscreen=false;captionReaderValue='';captionBookMode=false;captionBook=null;
    $('#player-caption-reader-text-v2').style.fontSize='';
    delete $('#player-caption-reader-text-v2').dataset.bookPage;
    overlay.hidden=false;overlay.setAttribute('aria-hidden','false');
    document.body.classList.add('vedator-caption-reading');
    setCaptionReaderControls(false);
    moveCaptionWakeVideo();
    syncYoutubeCaptions();
    captionReaderTimer=setInterval(syncYoutubeCaptions,160);
    overlay.focus({preventScroll:true});
    // Fullscreen Back is handled by fullscreenchange. The fixed-overlay fallback
    // needs its own history entry so Back closes it without leaving the app.
    try{
      if(overlay.requestFullscreen)overlay.requestFullscreen({navigationUI:'hide'}).catch(addCaptionReaderHistory);
      else addCaptionReaderHistory();
    }catch(_){addCaptionReaderHistory()}
  }
  // Opt-in local dubbing. Read contiguous sentences, not individual caption cards.
  const DUBBING_LEAD=2,DUBBING_MAX_LAG=6,DUBBING_MAX_LEAD=4;
  const DUBBING_RATE_MIN=.88,DUBBING_RATE_MAX=1.18,DUBBING_RATE_STEP=.04;
  const DUBBING_ENABLED_KEY='vedator-local-dubbing-enabled-v1',DUBBING_ENGLISH_KEY='vedator-local-dubbing-english-episode-v1';
  let dubbingEnglishEpisode=readJson(DUBBING_ENGLISH_KEY,'');
  function dubbingLanguage(){const episode=state.current?.episode;return episode?.captionEnglish===true&&episode.id===dubbingEnglishEpisode?'en':sk()?'sk':'cs'}
  let dubbing=null,dubbingWanted=readJson(DUBBING_ENABLED_KEY,false)===true,dubbingBlockedSession=null,dubbingTransition=false,dubbingBackgroundPaused=false,dubbingVoiceChoices=readJson('vedator-local-dubbing-voices-v1',{})||{};
  const dubbingVoiceId=v=>String(v.voiceURI||v.name+'|'+v.lang);
  function localDubbingVoices(lang){
    const voices=window.speechSynthesis?.getVoices?.()||[];
    return voices.filter(v=>v.localService===true&&String(v.lang).toLowerCase().split(/[-_]/)[0]===lang)
      .sort((a,b)=>Number(b.default)-Number(a.default)||a.name.localeCompare(b.name));
  }
  function localDubbingVoice(lang){const voices=localDubbingVoices(lang);return voices.find(v=>dubbingVoiceId(v)===dubbingVoiceChoices[lang])||voices[0]||null}
  function dubbingMessage(cs='',slovak=''){const node=$('#video-dubbing-status-v2');if(node){node.textContent=text(cs,slovak);node.hidden=!node.textContent}}
  function syncDubbingButton(){
    const button=$('#video-dubbing-toggle-v2'),english=$('#video-dubbing-english-v2');if(!button)return;
    const selected=dubbingLanguage()==='en',active=dubbingWanted&&!selected;
    button.setAttribute('aria-pressed',String(active));button.textContent=active?'✓ Dabing':'Dabing';button.title=active?text('Vypnout dabing','Vypnúť dabing'):text('Zapnout dabing podle jazyka aplikace','Zapnúť dabing podľa jazyka aplikácie');button.setAttribute('aria-label',button.title);
    if(english){const on=dubbingWanted&&selected;english.setAttribute('aria-pressed',String(on));english.textContent=on?'✓ Dabing EN':'Dabing EN';english.title=on?text('Vypnout anglický dabing','Vypnúť anglický dabing'):text('Vyzkoušet anglický dabing','Vyskúšať anglický dabing');english.setAttribute('aria-label',english.title)}
  }
  function dubbingGroups(cues,lang){
    const groups=[];let current=null;
    for(const cue of cues){
      const value=String(cue.text?.[lang]||'').replace(/\s+/gu,' ').trim();if(!value)continue;
      if(!current)current={start:cue.start,end:cue.end,text:value,parts:[{offset:0,cue}]};
      else{current.parts.push({offset:current.text.length+1,cue});current.text+=' '+value;current.end=cue.end}
      // A sentence may span several cues. Never lose an unfinished fragment.
      if(/[.!?…][”’»"')\]]*$/u.test(value)||current.text.length>=700){groups.push(current);current=null}
    }
    if(current)groups.push(current);return groups;
  }
  // A sentence is still spoken as one utterance at the existing rate. Each
  // original multilingual cue has an offset in that utterance, so captions
  // can follow the spoken voice rather than the (muted) MP3/video clock.
  function dubbingCaptionCue(session,now=performance.now()){
    const d=dubbing;
    if(!d||d.session!==session||!dubbingWanted)return undefined;
    const progress=d.captionProgress;
    if(!d.utterance||!progress||d.suspended)return null;
    if(progress.startedAt===null){
      // Some local engines report speaking but never emit onstart.
      if(window.speechSynthesis?.speaking!==true||window.speechSynthesis?.pending===true)return null;
      progress.startedAt=now;
    }
    let position=progress.charIndex;
    const sinceBoundary=now-(progress.boundaryAt??progress.startedAt);
    // Real word boundaries take precedence. Engines without word events use
    // the same measured voice speed as the existing dubbing scheduler. A
    // sparse event stream can recover by extrapolating from its last event.
    if(!progress.sawWord||sinceBoundary>2500){
      position+=Math.max(0,sinceBoundary)*progress.charsPerSecond/1000;
    }
    const parts=progress.group.parts;
    let lo=0,hi=parts.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(parts[mid].offset<=position)lo=mid+1;else hi=mid}
    return parts[Math.max(0,lo-1)]?.cue||null;
  }
  function dubbingIndex(groups,time){let lo=0,hi=groups.length;while(lo<hi){const mid=(lo+hi)>>>1;if(groups[mid].end<=time)lo=mid+1;else hi=mid}return lo}
  // Use several upcoming sentences, not each cue's deadline, to keep the
  // selected voice near its natural tempo. Changes are small and continuous.
  function dubbingRate(d,time,speed){
    let chars=0,required=0;
    for(let i=d.next;i<Math.min(d.next+12,d.groups.length);i++){
      const g=d.groups[i];if(i>d.next&&g.start>d.groups[i-1].end+4)break;
      if(i>d.next&&g.start-time>35*speed)break;
      chars+=g.text.length;
      const available=(g.end-time)/speed+DUBBING_LEAD;
      if(available>=8||i===d.groups.length-1||i===d.next+11)required=Math.max(required,chars/(Math.max(8,available)*d.charsPerSecond));
    }
    const target=Math.max(DUBBING_RATE_MIN,Math.min(DUBBING_RATE_MAX,required||1));
    const rate=d.rate+Math.max(-DUBBING_RATE_STEP,Math.min(DUBBING_RATE_STEP,(target-d.rate)*.35));
    return d.rate=Math.max(DUBBING_RATE_MIN,Math.min(DUBBING_RATE_MAX,rate));
  }
  function dubbingAudioAvailable(){return !(window.VedatorNative&&typeof window.VedatorNative.postMessage==='function')}
  function dubbingMute(d,value){if(d.video){if(value)d.session.player.mute();else d.session.player.unMute()}else d.audio.muted=value}
  function dubbingMuted(d){return d.video?d.session.player.isMuted():d.audio.muted}
  function dubbingTime(d){return d.video?d.session.player.getCurrentTime():playbackClock().time}
  function releaseDubbingHold(d,resume){
    if(!d.holding)return;d.holding=false;
    if(resume&&d.video&&youtubeSession===d.session&&d.session.wantPlay&&!document.hidden)try{d.session.player.playVideo()}catch{}
  }
  function resetDubbingSpeech(resetCue=false){
    if(!dubbing)return;const d=dubbing;d.token++;d.captionProgress=null;
    if(d.utterance){d.utterance=null;try{window.speechSynthesis.cancel()}catch{}}
    releaseDubbingHold(d,false);
    if(resetCue)d.next=null;
    d.lastClock=null;d.lastWall=null;
  }
  function stopDubbing(message=null){
    if(!dubbing){syncDubbingButton();if(message)dubbingMessage(...message);else dubbingMessage();refreshCaptionWake();return}
    const d=dubbing;const wasHolding=d.holding;resetDubbingSpeech();dubbing=null;clearInterval(d.timer);
    try{dubbingMute(d,d.wasMuted);if(d.video&&wasHolding&&d.session.wantPlay&&!document.hidden)d.session.player.playVideo()}catch{}
    syncDubbingButton();
    if(message)dubbingMessage(...message);else dubbingMessage();
    refreshCaptionWake();
  }
  // When the platform suspends the voice, do not advance a muted MP3.
  // Replay the unfinished sentence rather than treating silence as listening.
  function dubbingRecoveryTime(d){
    let time=d.lastClock??0;try{time=dubbingTime(d)}catch{}
    const group=d.next===null?null:d.groups[d.next];
    return Math.max(0,group?group.start:Number.isFinite(time)?time:0);
  }
  function dubbingVoiceStalled(d,now=performance.now()){
    if(!d.utterance)return false;
    const elapsed=now-d.utteranceStarted;
    return elapsed>Math.max(8000,d.utteranceExpected*2000+3000)||
      elapsed>2500&&window.speechSynthesis?.speaking===false;
  }
  function suspendFailedBackgroundDubbing(d){
    const target=dubbingRecoveryTime(d),wantPlay=playbackAutoplayWanted||playbackIsPlaying();
    d.suspended=true;d.suspendedAt=target;resetDubbingSpeech(true);
    // YouTube normally hands over to MP3 before this path. If an exceptional
    // video failure happens instead, use the existing audible fallback.
    if(d.video)return false;
    dubbingBackgroundPaused=wantPlay;
    if(continuousActive())continuousPlayer.pause();else d.audio.pause();
    playbackAutoplayWanted=wantPlay;
    seekPlayback(target,{restart:false});
    dubbingMessage('Telefon pozastavil dabing. Přehrávání počká, aby nepřeskočilo nepřečtenou část.','Telefón pozastavil dabing. Prehrávanie počká, aby nepreskočilo neprečítanú časť.');
    return true;
  }
  function prepareDubbingForeground(){
    const d=dubbing;
    if(!d||!d.backgroundSeen||document.hidden)return;
    d.backgroundSeen=false;
    // If all JavaScript was frozen, the watchdog could not run. Restore the
    // last unfinished sentence before switching back to video or resuming.
    if(!d.suspended&&dubbingVoiceStalled(d)){
      const target=dubbingRecoveryTime(d);
      resetDubbingSpeech(true);seekPlayback(target,{restart:false});
    }
  }
  function failDubbing(){
    const d=dubbing;if(!d)return;
    if(document.hidden&&suspendFailedBackgroundDubbing(d))return;
    dubbingBlockedSession=d.session;stopDubbing(['Předčítání se zastavilo. Původní zvuk je obnoven; zkus dabing vypnout a zapnout.','Predčítanie sa zastavilo. Pôvodný zvuk je obnovený; skús dabing vypnúť a zapnúť.']);
  }
  function resumeDubbingWhenVisible(){
    if(document.hidden||!dubbingWanted)return;
    dubbingBlockedSession=null;
    const d=dubbing;if(d){
      try{if(window.speechSynthesis?.paused)window.speechSynthesis.resume()}catch{}
      if(d.suspended||d.utterance&&window.speechSynthesis?.speaking===false){d.suspended=false;resetDubbingSpeech(true);dubbingMessage()}
      dubbingTick();
    }
    syncDubbingControls(activeCaptionSession());
  }
  function dubbingTick(){
    const d=dubbing;if(!d)return;const s=d.session;
    if(!dubbingWanted||dubbingTransition||activeCaptionSession()!==s||s.captionError||(d.video&&s.ended&&!d.finishedVideo)){stopDubbing();return}
    if(d.suspended){
      if(document.hidden){
        if(!d.video&&!d.audio.paused){
          if(continuousActive())continuousPlayer.pause();else d.audio.pause();
          seekPlayback(d.suspendedAt,{restart:false});
        }
        return;
      }
      d.suspended=false;resetDubbingSpeech(true);dubbingMessage();
    }
    if(d.backgroundSeen&&!document.hidden)prepareDubbingForeground();
    const clock=d.video?null:playbackClock();
    if(d.video?(!s.ready||(!s.wantPlay&&!d.finishedVideo)||s.pendingSeek!==null):(!clock.ready||clock.pending||d.audio.seeking||d.audio.paused&&!d.finishedVideo||d.buffering)){
      resetDubbingSpeech(d.video?s.pendingSeek!==null:Boolean(clock?.pending||d.audio.seeking));return;
    }
    let time;try{
      if(d.video&&!d.finishedVideo&&!d.holding&&(s.playbackState!==1||typeof s.player.getPlayerState==='function'&&s.player.getPlayerState()!==1)){resetDubbingSpeech();return}
      time=d.finishedVideo?Math.max(d.video?s.duration||0:clock.duration||0,d.groups.at(-1)?.end||0):dubbingTime(d);if(!dubbingMuted(d))dubbingMute(d,true);
    }catch{failDubbing();return}
    if(!Number.isFinite(time)||time<0)return;
    const speed=Number(state.speed)||1,now=performance.now();
    if(!d.finishedVideo&&d.lastClock!==null){const diff=time-d.lastClock,expected=(now-d.lastWall)/1000*speed;if(diff<-.12||diff>Math.max(.7,expected+.55))resetDubbingSpeech(true)}
    d.lastClock=time;d.lastWall=now;
    if(d.next===null)d.next=dubbingIndex(d.groups,time);
    // Let every sentence finish, even if a new subtitle is already visible.
    // A very slow voice may need a temporary video hold rather than lost words.
    if(d.utterance){
      if(document.hidden?dubbingVoiceStalled(d,now):now-d.utteranceStarted>Math.max(60000,d.utteranceExpected*3000)){failDubbing();return}
      if(d.video&&!d.finishedVideo&&!d.holding&&time>d.groups[d.next].end+DUBBING_MAX_LAG){d.holding=true;try{s.player.pauseVideo()}catch{failDubbing()}}
      return;
    }
    const group=d.groups[d.next];if(!group){releaseDubbingHold(d,true);if(d.finishedVideo){dubbingBlockedSession=s;stopDubbing();advancePlaybackContext()}return}
    // Fill short gaps when a sentence has just finished, while keeping
    // intentional long pauses and a maximum four-second anticipation.
    const lead=d.next>0&&group.start-d.groups[d.next-1].end<4?DUBBING_MAX_LEAD:DUBBING_LEAD;
    if(time+lead*speed<group.start){releaseDubbingHold(d,true);return}
    const utterance=new SpeechSynthesisUtterance(group.text);
    utterance.voice=d.voice;utterance.lang=d.voice.lang;
    utterance.rate=dubbingRate(d,time,speed);
    const token=++d.token,started=performance.now();d.utterance=utterance;d.utteranceStarted=started;d.utteranceExpected=group.text.length/(d.charsPerSecond*utterance.rate);
    const progress=d.captionProgress={group,startedAt:null,boundaryAt:null,charIndex:0,sawWord:false,charsPerSecond:d.charsPerSecond*utterance.rate};
    utterance.onstart=()=>{if(dubbing===d&&d.token===token&&progress.startedAt===null)progress.startedAt=performance.now()};
    utterance.onboundary=event=>{
      if(dubbing!==d||d.token!==token)return;
      const index=Number(event.charIndex),now=performance.now();
      if(progress.startedAt===null)progress.startedAt=now;
      if(!Number.isFinite(index)||index<0||index>=group.text.length||index<progress.charIndex)return;
      if(event.name==='word'||index>progress.charIndex){
        progress.sawWord=progress.sawWord||event.name==='word'||!event.name;
        progress.charIndex=index;progress.boundaryAt=now;
      }
    };
    utterance.onend=()=>{
      if(dubbing!==d||d.token!==token)return;d.utterance=null;d.captionProgress=null;d.next++;
      const seconds=(performance.now()-started)/1000;if(seconds>.25){const observed=group.text.length/(seconds*utterance.rate);if(observed>=5&&observed<=35)d.charsPerSecond=.8*d.charsPerSecond+.2*observed}
      // Hold until the oldest queued sentence is within the allowed lag;
      // normally the two-second lead avoids any interruption.
      if(d.holding&&(!d.groups[d.next]||s.player.getCurrentTime()-d.groups[d.next].start<=DUBBING_MAX_LAG))releaseDubbingHold(d,true);
      dubbingTick();
    };
    utterance.onerror=()=>{if(dubbing===d&&d.token===token)failDubbing()};
    try{window.speechSynthesis.speak(utterance)}catch{failDubbing()}
  }
  function toggleDubbing(mode='auto'){
    const episode=state.current?.episode;if(mode==='en'&&episode?.captionEnglish!==true)return;
    const wasEnglish=dubbingLanguage()==='en',english=mode==='en';
    dubbingWanted=!(dubbingWanted&&wasEnglish===english);
    dubbingEnglishEpisode=dubbingWanted&&english?episode.id:'';
    writeJson(DUBBING_ENABLED_KEY,dubbingWanted);writeJson(DUBBING_ENGLISH_KEY,dubbingEnglishEpisode);dubbingBlockedSession=null;
    dubbingMessage();syncDubbingButton();
    if(!dubbingWanted){stopDubbing();return}
    const s=activeCaptionSession();if(s?.captionError){s.captionError=false;s.captionLoadStarted=false}
    // Start the tiny video within the actual button gesture, before a cold caption fetch.
    refreshCaptionWake();requestCaptionScreenLock(true);
    syncDubbingControls(s);refreshCaptionWake();
  }
  function startDubbing(s){
    const video=Boolean(youtubeSession),audio=playerNodes().audio,lang=dubbingLanguage();
    if(!dubbingWanted||!s||!video&&!dubbingAudioAvailable()||(video?!s.ready:!playbackClock().ready)||!s.captions?.cues?.length)return;
    if(!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'){dubbingBlockedSession=s;dubbingMessage('Tento prohlížeč místní předčítání nepodporuje.','Tento prehliadač miestne predčítanie nepodporuje.');return}
    if(lang==='en'&&s.captions.languages!==3){dubbingBlockedSession=s;dubbingMessage('Anglická stopa zatím není dostupná.','Anglická stopa zatiaľ nie je dostupná.');return}
    const voice=localDubbingVoice(lang);
    if(!voice){dubbingBlockedSession=s;dubbingMessage(lang==='en'?'Chybí místní anglický hlas. Nainstalujte jej v nastavení telefonu.':'Chybí místní hlas. V nastavení telefonu otevřete Převod textu na řeč → Nainstalovat hlasová data (CZ/SK).',lang==='en'?'Chýba miestny anglický hlas. Nainštalujte ho v nastaveniach telefónu.':'Chýba miestny hlas. V nastaveniach telefónu otvorte Prevod textu na reč → Inštalovať hlasové dáta (CZ/SK).');return}
    const d={session:s,video,audio,lang,voice,groups:dubbingGroups(s.captions.cues,lang),next:null,holding:false,utterance:null,token:0,lastClock:null,lastWall:null,charsPerSecond:14,rate:1,timer:null,buffering:false,backgroundSeen:document.hidden};
    try{d.wasMuted=dubbingMuted(d);dubbingMute(d,true)}catch{dubbingBlockedSession=s;dubbingMessage('Původní zvuk se nepodařilo bezpečně vypnout.','Pôvodný zvuk sa nepodarilo bezpečne vypnúť.');return}
    dubbing=d;
    syncDubbingButton();dubbingMessage();
    dubbing.timer=setInterval(dubbingTick,100);dubbingTick();refreshCaptionWake();
  }
  function syncDubbingControls(session){
    const video=youtubeSession,host=$('#player-media-controls-v2'),episode=state.current?.episode;if(!host)return;
    const show=Boolean(episodeCaptionFile(episode)&&(video||dubbingAudioAvailable()));
    let box=$('#video-dubbing-v2');if(!box&&!show)return;
    if(!box){
      box=document.createElement('div');box.id='video-dubbing-v2';box.className='player-dubbing-extra-v2';box.hidden=true;
      box.innerHTML='<button id="video-dubbing-toggle-v2" type="button" aria-pressed="false" hidden>Dabing</button><button id="video-dubbing-english-v2" type="button" aria-pressed="false" hidden>Dabing EN</button><p id="video-dubbing-status-v2" role="status" hidden></p>';
      host.after(box);host.insertBefore(box.querySelector('#video-dubbing-toggle-v2'),$('#player-video-fullscreen-v2'));$('#video-dubbing-toggle-v2').addEventListener('click',()=>toggleDubbing());$('#video-dubbing-english-v2').addEventListener('click',()=>toggleDubbing('en'));
      window.speechSynthesis?.addEventListener?.('voiceschanged',()=>{dubbingBlockedSession=null;syncDubbingControls(activeCaptionSession())});
    }
    const button=$('#video-dubbing-toggle-v2'),english=$('#video-dubbing-english-v2');button.hidden=!show;
    const offersEnglish=show&&episode?.captionEnglish===true;english.hidden=!offersEnglish;english.disabled=Boolean(session?.captions&&session.captions.languages!==3);
    if(!show){stopDubbing();box.hidden=true;return}
    // Keep the existing caption selector and reader in their own row on the English pilot.
    const separate=offersEnglish;
    if(separate){if(button.parentElement!==box)box.prepend(button)}else if(button.parentElement!==host)host.insertBefore(button,$('#player-video-fullscreen-v2'));
    box.hidden=false;
    if(dubbing&&(dubbing.session!==session||Boolean(video)!==dubbing.video||session?.captionError||!dubbingWanted))stopDubbing();
    if(dubbingTransition){button.disabled=false;syncDubbingButton();return}
    if(dubbingWanted&&session&&!session.captions&&!session.captionError)ensureYoutubeCaptions(session,true);
    if(dubbingWanted&&session?.captionError&&dubbingBlockedSession!==session){dubbingBlockedSession=session;dubbingMessage('Titulky pro dabing se nepodařilo načíst.','Titulky pre dabing sa nepodarilo načítať.')}
    const clock=video?null:playbackClock(),ready=Boolean(session?.captions?.cues?.length&&(video?video.ready&&!video.ended:clock.ready&&!clock.pending&&!playerNodes().audio.ended));
    if(dubbing&&dubbing.lang!==dubbingLanguage()){stopDubbing();dubbingBlockedSession=null}
    if(dubbingWanted&&!dubbing&&ready&&dubbingBlockedSession!==session)startDubbing(session);
    button.disabled=false;
    syncDubbingButton();refreshCaptionWake();
  }

  function syncYoutubeCaptions(){
    const box=$('#player-captions-v2'),display=$('#player-caption-text-v2'),videoDisplay=$('#player-video-caption-v2');
    const controls=$('#player-media-controls-v2'),note=$('#player-caption-note-v2'),session=activeCaptionSession();
    if(!box||!display||!controls||!note)return;
    const available=Boolean(session?.captionFile),showVideo=youtubeActive()&&Boolean(videoDisplay);
    syncDubbingControls(session);
    updateCaptionInlineTimer(available);
    refreshCaptionWake();
    const target=showVideo?videoDisplay:display;
    controls.classList.toggle('hidden',!available&&!showVideo);
    box.classList.toggle('hidden',!available||showVideo||captionMode()==='off');
    const toggle=$('#player-caption-toggle-v2'),track=$('#player-caption-track-v2'),readerButton=$('#player-caption-reader-button-v2');
    const offersEnglish=available&&state.current?.episode?.captionEnglish===true;
    if(track){
      track.hidden=!offersEnglish;
      if(offersEnglish){
        const mode=captionMode(),label=text('Jazyk titulků','Jazyk titulkov');
        const oldTracks=Boolean(session?.captions&&session.captions.languages!==3);
        if(track.options[1].disabled!==oldTracks)track.options[1].disabled=oldTracks;
        if(track.value!==mode)track.value=mode;
        if(track.title!==label){
          track.title=label;
          track.setAttribute('aria-label',label);
          track.options[0].textContent=text('Titulky: podle aplikace','Titulky: podľa aplikácie');
          track.options[2].textContent='Titulky: vypnuté';
        }
      }
    }
    if(toggle){
      toggle.hidden=!available||offersEnglish;
      toggle.setAttribute('aria-pressed',String(captionMode()!=='off'));
      setCaptionToggleLabel(toggle);
    }
    if(readerButton){
      readerButton.hidden=!available;
      readerButton.disabled=!available||captionMode()==='off';
      readerButton.textContent=text('▣ Čtečka','▣ Čítačka');
      readerButton.title=text('Titulky přes celou obrazovku; klepnutím zobrazíte ovládání','Titulky cez celú obrazovku; ťuknutím zobrazíte ovládanie');
    }
    if(!available){
      display.textContent='';if(videoDisplay)videoDisplay.textContent='';
      if(captionReaderActive)exitCaptionReader();
      return;
    }
    const setText=(node,value)=>{if(node&&node.textContent!==value)node.textContent=value};
    const setCaptionText=(value,reader=true,marks=[])=>{
      const key=marks.map(mark=>[mark.from,mark.to,mark.record.episode].join(':')).join(',');
      if(target.textContent!==value||target.dataset.referenceKey!==key){
        if(marks.length){
          const line=document.createElement('span');
          appendReferencedCaption(line,value,marks);
          target.replaceChildren(line);
        }else target.textContent=value;
        target.dataset.referenceKey=key;
      }
      if(target!==display)setText(display,'');
      if(videoDisplay&&target!==videoDisplay)setText(videoDisplay,'');
      if(reader)updateCaptionReader(value);
    };
    const enabled=captionMode()!=='off';
    display.classList.toggle('hidden',!enabled||showVideo);
    videoDisplay?.classList.toggle('hidden',!enabled||!showVideo);
    note.classList.toggle('hidden',!enabled||showVideo);
    if(!enabled){
      setCaptionText('');
      if(captionReaderActive)exitCaptionReader();
      return;
    }
    setText(note,session.captions?.quality==='audio-repaired'?
      text('Upravené titulky • nový přepis nahrávky','Upravené titulky • nový prepis nahrávky'):
      text('Upravený strojový přepis • může obsahovat nepřesnosti','Upravený strojový prepis • môže obsahovať nepresnosti'));
    ensureYoutubeCaptions(session);
    if(session.captionError){setCaptionText(text('Titulky se nepodařilo načíst.','Titulky sa nepodarilo načítať.'));return}
    if(!session.captions){setCaptionText(text('Načítám titulky…','Načítavam titulky…'));return}
    const seconds=youtubeActive()?youtubePlaybackClock().time:playbackClock().time;
    const time=Math.max(0,Number(seconds)||0);
    const cues=session.captions.cues,lang=captionBookLanguage();
    let lo=0,hi=cues.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(cues[mid].start<=time)lo=mid+1;else hi=mid}
    const cue=cues[lo-1],dubbed=dubbingCaptionCue(session),visible=dubbed===undefined?(cue&&time<cue.end?cue:null):dubbed,value=visible?.text?.[lang]||'';
    setCaptionText(value,false,captionReferenceMarks(visible,lang,value));
    if(captionReaderActive){
      if(captionBookMode){if(playbackIsPlaying())pausePlayback();renderCaptionBook()}
      else {
        if(dubbed!==undefined)updateCaptionReader(captionSpace(dubbed?.text?.[lang]),captionReferenceMarks(dubbed,lang));
        else{const window=readerCaptionWindowAt(cues,lang,time);updateCaptionReader(window?.value||'',captionReferenceMarks(window?.sourceCue,lang))}
      }
    }
    target.lang=lang;
    const readerText=$('#player-caption-reader-text-v2');if(readerText)readerText.lang=lang;
  }
  function setCaptionToggleLabel(button){
    if(!button)return;
    const on=captionMode()!=='off';
    button.textContent=on?text('✓ Titulky','✓ Titulky'):text('Titulky','Titulky');
    button.title=on?text('Vypnout titulky','Vypnúť titulky'):text('Zapnout titulky','Zapnúť titulky');
    button.setAttribute('aria-label',button.title);
  }
  function setEpisodeCaptionMode(mode){
    const episode=state.current?.episode;
    if(episode?.captionEnglish!==true||!['auto','en','off'].includes(mode))return;
    episodeCaptionModes.set(episode.id,mode);
    writeJson(CAPTION_EPISODE_TRACK_KEY,Object.fromEntries(episodeCaptionModes));
    const session=activeCaptionSession();
    if(mode!=='off'&&session?.captionError){session.captionError=false;session.captionLoadStarted=false}
    syncYoutubeCaptions();
  }
  function toggleCaptions(){
    if(!state.current||!episodeCaptionFile(state.current.episode)||state.current.episode.captionEnglish===true)return;
    captionPreference=captionPreference==='off'?'auto':'off';
    const session=activeCaptionSession();
    if(captionMode()!=='off'&&session?.captionError){session.captionError=false;session.captionLoadStarted=false}
    writeJson(CAPTION_LANGUAGE_KEY,captionPreference);
    syncYoutubeCaptions();
  }
  function youtubePlaybackClock(){
    const session=youtubeSession;
    if(session.ready){
      try{
        const time=Number(session.player.getCurrentTime()),duration=Number(session.player.getDuration());
        if(duration>0)session.duration=duration;
        if(Number.isFinite(time)&&time>=0){
          if(session.pendingSeek===null||Math.abs(time-session.pendingSeek)<1.5||Date.now()>session.seekDeadline&&time>0){session.time=time;session.pendingSeek=null}
        }
      }catch{}
    }
    return {time:session.time,duration:session.duration,available:session.duration,ready:session.ready,pending:session.pendingSeek!==null};
  }
  function youtubeStatus(message='',withLink=false){
    const node=$('#player-video-status-v2');if(!node)return;
    node.textContent=message;
    if(withLink&&youtubeSession){
      const link=document.createElement('a');link.textContent=text('Otevřít na YouTube','Otvoriť na YouTube');
      link.href='https://www.youtube.com/watch?v='+youtubeSession.videoId+'&t='+Math.floor(youtubeSession.time);link.target='_blank';link.rel='noopener';
      node.append(' ',link);
    }
  }
  let videoFullscreenActive=false,videoFullscreenNative=false,videoFullscreenHistory=false,videoFullscreenRequest=0;
  function syncVideoFullscreenButton(){
    const button=$('#player-video-fullscreen-v2');if(!button)return;
    button.textContent=text('⛶ Celá obrazovka','⛶ Celá obrazovka');
    button.hidden=!youtubeActive();
    const close=$('#player-video-fullscreen-close-v2');
    if(close){close.title=text('Zmenšit video','Zmenšiť video');close.setAttribute('aria-label',close.title)}
    button.setAttribute('aria-pressed',String(videoFullscreenActive));
    button.setAttribute('aria-label',text('Video s titulky přes celou obrazovku','Video s titulkami na celú obrazovku'));
  }
  function addVideoFullscreenHistory(request){
    if(!videoFullscreenActive||request!==videoFullscreenRequest||videoFullscreenHistory)return;
    history.pushState({...history.state,vedatorVideoFullscreen:true},'');videoFullscreenHistory=true;
  }
  function exitVideoFullscreen(fromHistory=false){
    if(!videoFullscreenActive)return;
    videoFullscreenActive=false;videoFullscreenNative=false;++videoFullscreenRequest;
    const panel=$('#player-video-panel-v2');
    panel?.classList.remove('video-fullscreen-v2');document.body.classList.remove('vedator-video-fullscreen');
    if(document.fullscreenElement===panel)document.exitFullscreen?.().catch(()=>{});
    if(videoFullscreenHistory){videoFullscreenHistory=false;if(!fromHistory&&history.state?.vedatorVideoFullscreen)history.back()}
    syncVideoFullscreenButton();$('#player-video-fullscreen-v2')?.focus({preventScroll:true});
  }
  function toggleVideoFullscreen(){
    if(videoFullscreenActive){exitVideoFullscreen();return}
    const panel=$('#player-video-panel-v2');if(!panel||!youtubeActive())return;
    const request=++videoFullscreenRequest;videoFullscreenActive=true;videoFullscreenNative=false;
    panel.classList.add('video-fullscreen-v2');document.body.classList.add('vedator-video-fullscreen');
    syncVideoFullscreenButton();
    // Fullscreen the persistent parent, not the cross-origin iframe. Its caption
    // sibling stays visible and the iframe is never moved or reloaded.
    try{
      if(panel.requestFullscreen){
        Promise.resolve(panel.requestFullscreen({navigationUI:'hide'})).then(()=>{
          if(request!==videoFullscreenRequest){if(document.fullscreenElement===panel)document.exitFullscreen?.().catch(()=>{});return}
          videoFullscreenNative=document.fullscreenElement===panel;
          if(!videoFullscreenNative)addVideoFullscreenHistory(request);
        },()=>addVideoFullscreenHistory(request));
      }else addVideoFullscreenHistory(request);
    }catch(_){addVideoFullscreenHistory(request)}
  }
  document.addEventListener('fullscreenchange',()=>{
    if(document.fullscreenElement===$('#player-video-panel-v2'))videoFullscreenNative=true;
    else if(videoFullscreenNative)exitVideoFullscreen();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&videoFullscreenActive){event.preventDefault();exitVideoFullscreen()}
  });
  window.addEventListener('popstate',()=>{if(videoFullscreenActive&&videoFullscreenHistory)exitVideoFullscreen(true)});
  function loadYoutubeApi(){
    if(window.YT?.Player)return Promise.resolve(window.YT);
    if(youtubeApiPromise)return youtubeApiPromise;
    youtubeApiPromise=new Promise((resolve,reject)=>{
      const previous=window.onYouTubeIframeAPIReady,script=document.createElement('script');let settled=false;
      const finish=error=>{
        if(settled)return;settled=true;clearTimeout(timer);
        if(window.onYouTubeIframeAPIReady===onReady)window.onYouTubeIframeAPIReady=previous;
        if(error){script.remove();youtubeApiPromise=null;reject(error)}else resolve(window.YT);
      };
      const onReady=()=>{try{previous?.()}finally{finish()}};
      const timer=setTimeout(()=>finish(new Error('YouTube API timeout')),15000);
      window.onYouTubeIframeAPIReady=onReady;script.src='https://www.youtube.com/iframe_api';script.async=true;
      script.onerror=()=>finish(new Error('YouTube API unavailable'));document.head.appendChild(script);
    });
    return youtubeApiPromise;
  }
  function stopYoutubePlayback(preserveFullscreen=false){
    if(!preserveFullscreen)exitVideoFullscreen();
    const session=youtubeSession;if(!session)return;
    stopDubbing();
    // Invalidate callbacks before destroy() can emit a final pause/ended event.
    youtubeSession=null;clearInterval(session.timer);clearInterval(session.captionTimer);clearTimeout(session.readyTimer);
    try{session.player?.destroy()}catch{}
    $('#player-video-host-v2')?.replaceChildren();if(!preserveFullscreen)$('#player-video-panel-v2')?.classList.add('hidden');
    youtubeStatus();
    syncYoutubeCaptions();
  }
  function pausePlayback(){
    playbackAutoplayWanted=false;dubbingBackgroundPaused=false;
    if(youtubeActive()){youtubeSession.wantPlay=false;resetDubbingSpeech();if(youtubeSession.ready)youtubeSession.player.pauseVideo();saveProgress(true,false);syncPlayer()}
    else if(continuousActive())continuousPlayer.pause();else playerNodes().audio.pause();
  }
  function syncYoutubeButton(){
    syncVideoFullscreenButton();
    const button=$('#player-video-v2');if(!button)return;
    button.disabled=!episodeYoutubeId(state.current?.episode);button.setAttribute('aria-pressed',String(youtubeActive()));
    button.title=button.disabled?text('YouTube video zatím není přiřazené','YouTube video zatiaľ nie je priradené'):youtubeActive()?text('Skrýt video a přepnout na MP3','Skryť video a prepnúť na MP3'):text('Pustit YouTube video od aktuálního času','Pustiť YouTube video od aktuálneho času');
    button.setAttribute('aria-label',button.title);
  }
  function beginYoutubePlayback(episode,target,autoplay,sequence){
    const videoId=episodeYoutubeId(episode),audio=playerNodes().audio;
    playbackSwitchingSource=true;audio.pause();audio.removeAttribute('src');audio.load();playbackSwitchingSource=false;
    const session={videoId,sequence,time:Math.max(0,Number(target)||0),duration:Number(state.progress[state.current.key]?.duration)||0,ready:false,wantPlay:Boolean(autoplay),player:null,pendingSeek:Math.max(0,Number(target)||0),seekDeadline:Infinity,ended:false};
    session.captionFile=episodeCaptionFile(episode);session.captionGuid=episode.id;session.captionEnglish=episode.captionEnglish===true;
    youtubeSession=session;playbackAutoplayWanted=false;
    const alive=()=>youtubeSession===session&&playbackSequence===sequence;
    const panel=$('#player-video-panel-v2'),host=$('#player-video-host-v2'),frame=document.createElement('iframe');
    frame.id='player-youtube-frame-v2';frame.title=episodeCopy(episode).title;
    frame.allow="autoplay; encrypted-media; picture-in-picture; fullscreen 'none'";frame.referrerPolicy='strict-origin-when-cross-origin';
    const url=new URL('https://www.youtube.com/embed/'+videoId);
    url.search=new URLSearchParams({enablejsapi:'1',origin:location.origin,playsinline:'1',autoplay:autoplay?'1':'0',start:String(Math.floor(session.time)),rel:'0',fs:'0'}).toString();
    frame.src=url.href;
    const captionLayer=document.createElement('div');
    captionLayer.id='player-video-caption-v2';
    captionLayer.className='player-video-caption-v2';
    captionLayer.setAttribute('aria-live','off');
    host.replaceChildren(frame,captionLayer);panel.classList.remove('hidden');
    youtubeStatus(text('Načítám YouTube…','Načítavam YouTube…'));syncPlayer();
    if(session.captionFile)session.captionTimer=setInterval(()=>{if(alive())syncYoutubeCaptions()},250);
    const blocked=()=>{if(!alive())return;dubbingBlockedSession=session;stopDubbing();session.wantPlay=false;youtubeStatus(text('Video spustíte klepnutím na ▶ ve videu.','Video spustíte klepnutím na ▶ vo videu.'));syncPlayer()};
    const failed=()=>{if(!alive())return;dubbingBlockedSession=session;stopDubbing();session.wantPlay=false;try{session.player?.pauseVideo()}catch{}youtubeStatus(text('Video se nepodařilo načíst. Zkuste YouTube nebo přepněte zpět na MP3.','Video sa nepodarilo načítať. Skúste YouTube alebo prepnite späť na MP3.'),true);syncPlayer()};
    session.readyTimer=setTimeout(failed,20000);
    loadYoutubeApi().then(YT=>{
      if(!alive())return;
      session.player=new YT.Player(frame,{
        events:{
          onReady:event=>{
            if(!alive())return;clearTimeout(session.readyTimer);session.player=event.target;session.ready=true;
            session.seekDeadline=Date.now()+2500;session.player.seekTo(session.time,true);
            session.player.setPlaybackRate(state.speed);youtubeStatus();
            if(session.wantPlay)session.player.playVideo();else session.player.pauseVideo();
            session.timer=setInterval(()=>{if(!alive())return;syncPlayer();saveProgress(false,false);followPlayerChapterTick()},500);
            syncPlayer();saveProgress(true,false);
          },
          onStateChange:event=>{
            if(!alive())return;
            session.playbackState=event.data;
            if(event.data!==1&&!(dubbing?.session===session&&(event.data===0||event.data===2&&dubbing.holding)))resetDubbingSpeech();
            if(event.data===1){session.wantPlay=true;session.ended=false;if(dubbingBlockedSession===session)dubbingBlockedSession=null;youtubeStatus()}
            else if(event.data===2&&!(dubbing?.session===session&&dubbing.holding))session.wantPlay=false;
            else if(event.data===3)youtubeStatus(text('Načítám video…','Načítavam video…'));
            else if(event.data===0){
              if(session.ended)return;session.ended=true;session.wantPlay=false;saveProgress(true,true);syncPlayer();
              if(dubbing?.session===session){dubbing.finishedVideo=true;dubbingTick();return}
              if(state.context&&state.context.index<state.context.items.length-1)navigateContext(1);
              return;
            }
            syncPlayer();saveProgress(true,false);
          },
          onPlaybackRateChange:event=>{if(alive()&&Number(event.data)>0){state.speed=Number(event.data);syncPlayer()}},
          onAutoplayBlocked:blocked,onError:failed
        }
      });
    }).catch(failed);
  }
  function toggleYoutubePlayback(){
    if(!state.current||!episodeYoutubeId(state.current.episode))return;
    const active=youtubeActive(),clock=playbackClock(),current=state.current,context=state.context,autoplay=playbackIsPlaying();
    videoBackgroundSuspended=false; // A deliberate switch cancels a pending automatic restore.
    youtubeEnabled=!active;writeJson(VIDEO_ENABLED_KEY,youtubeEnabled);
    openPlayback(current.episode,{start:clock.time,context,itemRef:current.itemRef,autoplay});
  }
  function suspendYoutubeForBackground(){
    if(!document.hidden||videoBackgroundSuspended||!youtubeActive()||!state.current)return;
    const current=state.current,time=youtubePlaybackClock().time,autoplay=playbackIsPlaying();
    videoBackgroundSuspended=true;
    // Start the MP3 source immediately inside visibilitychange. The browser
    // may still refuse background autoplay; the foreground fallback recovers.
    void openPlayback(current.episode,{start:time,context:state.context,itemRef:current.itemRef,autoplay});
  }
  function restoreYoutubeWhenVisible(){
    if(document.hidden||!videoBackgroundSuspended||$('#player-v2').classList.contains('player-collapsed-v2'))return;
    videoBackgroundSuspended=false;
    if(!youtubeEnabled||!state.current||!episodeYoutubeId(state.current.episode))return;
    const current=state.current,time=playbackClock().time;
    const autoplay=playbackIsPlaying()||Boolean(playbackAutoplayWanted);
    void openPlayback(current.episode,{start:time,context:state.context,itemRef:current.itemRef,autoplay});
  }

  function playerNodes(){return{shell:$('#player-v2'),audio:$('#audio-v2'),title:$('#player-title-v2'),sub:$('#player-sub-v2'),play:$('#player-play-v2'),prev:$('#player-prev-v2'),next:$('#player-next-v2'),speed:$('#player-speed-v2'),seek:$('#player-seek-v2'),current:$('#player-current-v2'),duration:$('#player-duration-v2'),help:$('#player-help-v2'),download:$('#player-download-v2'),offline:$('#player-offline-v2')}}
  let playerTitleMarqueeFrame=0,playerTitleResizeObserver=null;
  function updatePlayerTitleMarquee(){
    playerTitleMarqueeFrame=0;const title=$('#player-title-v2');if(!title)return;const value=title.dataset.marqueeText??title.textContent;
    title.classList.remove('player-title-scroll');title.style.removeProperty('--player-title-distance');title.style.removeProperty('--player-title-duration');
    if(title.querySelector('.player-title-track'))title.textContent=value;
    if(!value||title.clientWidth<=0||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches))return;
    const overflow=Math.ceil(title.scrollWidth-title.clientWidth);if(overflow<=2)return;
    const track=document.createElement('span');track.className='player-title-track';track.textContent=value;title.textContent='';title.appendChild(track);
    const distance=Math.max(0,Math.ceil(track.scrollWidth-title.clientWidth));if(distance<=2){title.textContent=value;return}
    const speed=34,duration=Math.max(12,(2*distance/speed)/.76);
    title.style.setProperty('--player-title-distance',distance+'px');title.style.setProperty('--player-title-duration',duration.toFixed(2)+'s');title.classList.add('player-title-scroll');
  }
  function queuePlayerTitleMarquee(){
    if(playerTitleMarqueeFrame)cancelAnimationFrame(playerTitleMarqueeFrame);playerTitleMarqueeFrame=requestAnimationFrame(updatePlayerTitleMarquee);
  }
  function syncPlayerTitle(value){
    const title=$('#player-title-v2');if(!title)return;const next=String(value||''),changed=title.dataset.marqueeText!==next;
    title.dataset.marqueeText=next;title.title=next;
    if(changed){title.textContent=next;title.classList.remove('player-title-scroll');queuePlayerTitleMarquee()}
    if(!playerTitleResizeObserver&&'ResizeObserver'in window){playerTitleResizeObserver=new ResizeObserver(queuePlayerTitleMarquee);playerTitleResizeObserver.observe(title)}
  }
  function syncPlayer(){
    const n=playerNodes(),audio=n.audio,current=state.current;
    if(!current){n.shell.classList.add('hidden');return}
    n.shell.classList.remove('hidden');syncPlayerTitle(episodeCopy(current.episode).title);
    if(continuousActive()){
      const s=continuousPlayer.session,item=s.items[s.index],title=episodeCopy(current.episode).title;
      if(item&&s.index===(state.context?.index??continuousContextOffset)-continuousContextOffset&&item.title!==title){item.title=title;s.metadataIndex=-1;continuousPlayer.updateMediaSession(true)}
    }
    n.sub.textContent=state.context?`${state.context.type==='series'?text('Série','Séria'):'Playlist'}: ${state.context.label}`:episodeDisplayLabel(current.episode);
    const playing=playbackIsPlaying();syncYoutubeButton();syncYoutubeCaptions();
    const playSymbol=playing?'❚❚':'▶';
    if(n.play.textContent!==playSymbol)n.play.textContent=playSymbol;
    const playTitle=playing?text('Pauza','Pauza'):text('Přehrát','Prehrať');
    if(n.play.title!==playTitle){n.play.title=playTitle;n.play.setAttribute('aria-label',playTitle)}
    n.prev.title=text('Předchozí','Predchádzajúca');n.next.title=text('Další','Ďalšia');
    n.speed.textContent=`${String(state.speed).replace('.',',')}×`;n.prev.disabled=!state.context||state.context.index<=0;n.next.disabled=!state.context||state.context.index>=state.context.items.length-1;
    if(!n.download.dataset.busy)n.download.textContent=text('⇩ MP3','⇩ MP3');n.download.removeAttribute('href');n.download.setAttribute('role','button');
    if(!n.offline.dataset.busy)n.offline.textContent=currentOfflineRecord()?text('✓ Offline','✓ Offline'):text('📱 Offline','📱 Offline');
    const clock=playbackClock(),duration=clock.duration,time=clock.time;
    if(!playerSeekEditing){n.seek.max=String(Math.max(1,Math.floor(duration||clock.available||1)));n.seek.value=String(Math.min(Number(n.seek.max),Math.max(0,Math.floor(time))))}
    n.current.textContent=fmtTime(n.seek.value);n.duration.textContent=duration?fmtTime(duration):'–:––';
    $('#player-playlist-v2').textContent=text('＋ Playlist','＋ Playlist');
  }
  function saveCollectionProgress(time,duration,completed){
    const context=state.context,item=context?.items?.[context.index];if(!context||!item)return;
    const collection=state.collectionProgress[context.id]&&typeof state.collectionProgress[context.id]==='object'?state.collectionProgress[context.id]:{type:context.type,label:context.label,lastItemId:'',updatedAt:0,items:{}};
    collection.items=collection.items&&typeof collection.items==='object'?collection.items:{};
    const start=Math.max(0,Number(item.start)||0),end=duration>start?duration:0,span=end>start?end-start:0;
    const percent=completed?100:(span?Math.max(0,Math.min(100,(time-start)/span*100)):0),id=item.id,previous=collection.items[id]||{};
    collection.items[id]={title:item.question?questionCopy(item.question).title:episodeCopy(item.episode).title,currentTime:time,duration,start,end:end||null,percent:Math.max(Number(previous.percent)||0,percent),completed:Boolean(previous.completed)||completed,updatedAt:Date.now()};
    collection.lastItemId=id;collection.label=context.label;collection.type=context.type;collection.updatedAt=Date.now();state.collectionProgress[context.id]=collection;writeJson(COLLECTION_KEY,state.collectionProgress);
  }
  function saveProgress(force=false,ended=false){
    const n=playerNodes(),audio=n.audio,current=state.current,clock=playbackClock();if(!current||!clock.ready&&!(force&&clock.pending))return;
    const duration=clock.duration||Number(state.progress[current.key]?.duration)||0,time=ended&&duration>0?duration:clock.time,second=Math.floor(time);
    if(!force&&state.lastSavedSecond>=0&&Math.abs(second-state.lastSavedSecond)<5)return;state.lastSavedSecond=second;
    const previous=state.progress[current.key]||{},completed=Boolean(previous.completed)||(ended||(duration>0&&(time/duration>=.9||duration-time<=120)));
    state.progress[current.key]={currentTime:time,duration,completed,replaying:Boolean(previous.completed)&&!ended,title:episodeCopy(current.episode).title,updatedAt:Date.now()};
    writeJson(PROGRESS_KEY,state.progress);saveCollectionProgress(time,duration,completed);refreshEpisodeCard(current.episode.number);if(force||completed!==Boolean(previous.completed)){refreshSeriesProgress();refreshPlaylistProgress()}
  }
  // Playback changes must stay on the same audio element (Android background media session).
  // Keep a request id so a slow offline MP3 lookup cannot replace a newer episode.
  let playbackSequence=0,playbackMetadataHandler=null,playbackAutoplayWanted=false,playbackNeedsReload=false,playbackSourcePending=false;
  let playbackSwitchingSource=false;
  function playbackFailure(error){
    console.warn('Vedátor: audio playback could not start',error);
    playerNodes().help.textContent=text('Přehrávání se nepodařilo spustit. Klepněte na Přehrát pro obnovení.','Prehrávanie sa nepodarilo spustiť. Klepnite na Prehrať pre obnovenie.');
  }
  function startCurrentAudio(sequence){
    if(sequence!==playbackSequence||playbackSourcePending||!state.current||youtubeActive())return;
    const audio=playerNodes().audio;
    try{
      Promise.resolve(audio.play()).then(()=>{
        if(sequence!==playbackSequence)return;
        playbackNeedsReload=false;syncPlayer();
      },error=>{
        if(sequence!==playbackSequence||!playbackAutoplayWanted)return;
        playbackNeedsReload=true;playbackFailure(error);syncPlayer();
      });
    }catch(error){
      if(sequence!==playbackSequence||!playbackAutoplayWanted)return;
      playbackNeedsReload=true;playbackFailure(error);syncPlayer();
    }
  }
  function restartCurrentAudio(){
    const audio=playerNodes().audio;
    if(!state.current)return;
    if(youtubeActive()){
      const session=youtubeSession;
      if(session.wantPlay)pausePlayback();
      else{
        session.wantPlay=true;
        if(session.ended){session.ended=false;seekPlayback(0)}
        if(session.ready)session.player.playVideo();
        syncPlayer();
      }
      return;
    }
    if(continuousActive()&&audio.ended){
      openPlayback(state.current.episode,{start:Number(state.context?.items[state.context.index]?.start)||0,context:state.context,itemRef:state.current.itemRef});return;
    }
    if(continuousActive()){
      if(continuousPlayer.session.wantPlay){playbackAutoplayWanted=false;continuousPlayer.pause()}
      else{playbackAutoplayWanted=true;if(continuousPlayer.session.failed)continuousPlayer.retry();continuousPlayer.play()}
      syncPlayer();return;
    }
    if(audio.paused&&canStartContinuous()){
      openPlayback(state.current.episode,{start:playbackClock().time||Number(state.progress[state.current.key]?.currentTime)||0,context:state.context,itemRef:state.current.itemRef});return;
    }
    if(!audio.paused){
      playbackAutoplayWanted=false;dubbingBackgroundPaused=false;audio.pause();syncPlayer();return;
    }
    playbackAutoplayWanted=true;
    if(!playbackSourcePending&&audio.getAttribute('src')&&(playbackNeedsReload||audio.error||audio.readyState===0||!audio.currentSrc)){
      // Unlike play() alone, load() can recover a suspended/failed MP3 request.
      const sequence=playbackSequence,resume=Number(audio.currentTime)||0;
      if(resume>1&&!audio.ended)audio.addEventListener('loadedmetadata',()=>{
        if(sequence!==playbackSequence)return;
        try{audio.currentTime=Math.min(resume,Math.max(0,(audio.duration||resume)-1))}catch{}
      },{once:true});
      audio.load();
    }
    startCurrentAudio(playbackSequence);syncPlayer();
  }
  function resumePendingAudioWhenVisible(){
    if(youtubeActive())return;
    if(continuousActive()){if(!document.hidden){if(dubbingWanted&&dubbingBackgroundPaused&&playbackAutoplayWanted){dubbingBackgroundPaused=false;continuousPlayer.play()}continuousPlayer.updateMediaSession(true)}return}
    if(document.hidden||!playbackAutoplayWanted||playbackSourcePending||!state.current)return;
    const audio=playerNodes().audio;
    const recoverDubbingPause=dubbingWanted&&dubbingBackgroundPaused;dubbingBackgroundPaused=false;
    if(!audio.paused||(!recoverDubbingPause&&!playbackNeedsReload&&!audio.error&&audio.readyState!==0))return;
    if(audio.error||audio.readyState===0)audio.load();
    startCurrentAudio(playbackSequence);
  }
  async function openPlayback(episode,{start=null,context=null,itemRef='',autoplay=true}={}){
    if(!episode?.enclosure)return;
    saveProgress(true,false);
    dubbingTransition=true;dubbingBlockedSession=null;dubbingBackgroundPaused=false;stopDubbing();
    const sequence=++playbackSequence;
    stopYoutubePlayback(videoFullscreenActive&&youtubeEnabled&&!videoBackgroundSuspended&&Boolean(episodeYoutubeId(episode)));
    stopContinuousPlayback();
    const n=playerNodes(),audio=n.audio,key=episodeKey(episode.number),record=state.progress[key]||{};
    let target=start;
    if(target===null&&Number(record.currentTime)>10&&(!record.completed||record.replaying))target=Number(record.currentTime);
    if(target===null&&record.completed){state.progress[key]={...record,currentTime:0,replaying:true,updatedAt:Date.now()};writeJson(PROGRESS_KEY,state.progress);target=0}
    if(playbackMetadataHandler)audio.removeEventListener('loadedmetadata',playbackMetadataHandler);
    // Do not explicitly pause at the end of a track: it can release the Android media session.
    playbackSwitchingSource=true;
    if(!audio.ended)audio.pause();
    playbackSwitchingSource=false;
    state.context=context;
    state.current={episode,key,itemRef:itemRef||epRef(episode.number)};
    state.lastSavedSecond=-1;
    playbackAutoplayWanted=Boolean(autoplay);
    playbackNeedsReload=false;
    playbackSourcePending=false; // Clear a cancelled/older offline lookup before the synchronous path.
    nativePendingPosition=null;
    if(youtubeEnabled&&!videoBackgroundSuspended&&episodeYoutubeId(episode)){beginYoutubePlayback(episode,target||0,autoplay,sequence);dubbingTransition=false;syncPlayer();return}
    if(autoplay&&canStartContinuous()){beginContinuousPlayback(target||0);dubbingTransition=false;syncPlayer();return}
    // Online episodes already have their MP3 URL in the data bundle.
    // Avoid *any* await when a track ends: Android can suspend audio between tasks.
    // Offline MP3s likewise switch synchronously if their Blob URL is already cached.
    nativePendingPosition={sequence,key,time:Math.max(0,Number(target)||0)};
    let source=episodeAudioSource(episode);
    const offlineRecord=state.offlineIndex[key];
    const cachedOfflineUrl=offlineRecord?state.blobUrls.get(key):null;
    if(cachedOfflineUrl)source=cachedOfflineUrl;
    else if(offlineRecord){
      playbackSourcePending=true;
      try{source=await playbackUrl(episode)}catch(error){
        if(sequence===playbackSequence){dubbingTransition=false;playbackSourcePending=false;playbackNeedsReload=true;playbackFailure(error)}
        return;
      }
      if(sequence!==playbackSequence)return;
      playbackSourcePending=false;
    }
    if(sequence!==playbackSequence)return;
    audio.src=source;audio.playbackRate=state.speed;
    n.help.textContent=target>0?text('Načítám od ','Načítavam od ')+fmtTime(target)+'…':text('Pozice se průběžně ukládá do tohoto zařízení.','Pozícia sa priebežne ukladá do tohto zariadenia.');
    playbackMetadataHandler=()=>{
      if(sequence!==playbackSequence)return;
      playbackMetadataHandler=null;
      applyNativePosition();
      const readyTime=playbackClock().time;
      if(!autoplay)n.help.textContent=readyTime>0?text('Pozice ','Pozícia ')+fmtTime(readyTime)+text(' je připravená. Klepněte na Přehrát.',' je pripravená. Klepnite na Prehrať.'):text('Klepněte na Přehrát.','Klepnite na Prehrať.');
      syncPlayer();
    };
    audio.addEventListener('loadedmetadata',playbackMetadataHandler,{once:true});
    audio.load();dubbingTransition=false;n.shell.classList.remove('hidden');syncPlayer();
    if(autoplay)startCurrentAudio(sequence);
  }
  function closePlayer(){
    exitCaptionReader(false,false);
    saveProgress(true,false);
    dubbingTransition=true;stopDubbing();
    ++playbackSequence;nativePendingPosition=null;playbackAutoplayWanted=false;playbackNeedsReload=false;playbackSourcePending=false;
    stopYoutubePlayback();
    stopContinuousPlayback();
    const n=playerNodes();
    if(playbackMetadataHandler)n.audio.removeEventListener('loadedmetadata',playbackMetadataHandler);
    playbackMetadataHandler=null;
    n.audio.pause();n.audio.removeAttribute('src');n.audio.load();
    state.current=null;state.context=null;videoBackgroundSuspended=false;dubbingTransition=false;dubbingBackgroundPaused=false;n.shell.classList.add('hidden');
    refreshCaptionWake();
  }
  function navigateContext(delta){const context=state.context;if(!context)return;const index=context.index+delta;if(index<0||index>=context.items.length)return;const next={...context,index},item=next.items[index];openPlayback(item.episode,{start:item.start||0,context:next,itemRef:item.ref||epRef(item.episode.number),keepPlayerCollapsed:playerNodes().shell.classList.contains('player-collapsed-v2')})}
  function changeSpeed(){const speeds=[1,1.25,1.5,1.75,2,.75],i=speeds.indexOf(state.speed);state.speed=speeds[(i+1)%speeds.length];if(youtubeActive()){if(youtubeSession.ready)youtubeSession.player.setPlaybackRate(state.speed)}else playerNodes().audio.playbackRate=state.speed;syncPlayer()}

  function playlistEditorHtml(){
    const editor=state.editor,mode=editor.mode,q=norm(editor.query),selected=new Set(editor.draft);
    const draftRows=editor.draft.map((ref,index)=>{const item=itemInfo(ref);if(!item)return'';return `<div class="editor-row" data-ref="${esc(ref)}"><span class="editor-move"><button type="button" class="move-up" ${index?'':'disabled'}>▲</button><button type="button" class="move-down" ${index===editor.draft.length-1?'disabled':''}>▼</button></span><span><b>${summaryMathHtml(item.title)}</b><br><small>${esc(item.subtitle)}</small></span><button type="button" class="editor-remove">✕</button></div>`}).join('')||`<div class="empty">${text('Playlist je prázdný.','Playlist je prázdny.')}</div>`;
    let source;
    if(mode==='e')source=state.data.episodes.map(episode=>({ref:epRef(episode.number),title:episodeCopy(episode).title,sub:episodeDisplayLabel(episode),search:allEpisodeSearch(episode)}));
    else source=state.legacyQuestions.map(question=>({ref:qRef(question),title:questionCopy(question).title,sub:`${text('Díl','Diel')} ${question.episode} • ${question.sourceTime||question.time}`,search:allQuestionSearch(question)}));
    source=source.filter(x=>!q||norm(x.search).includes(q)).slice(0,350);
    return `<div class="modal-box"><div class="modal-head"><strong>${text('Upravit playlist','Upraviť playlist')}</strong><button type="button" class="icon-button editor-close">✕</button></div><div class="modal-body"><div class="editor-switch"><button type="button" data-mode="e" class="${mode==='e'?'active':''}">${text('Epizody','Epizódy')}</button><button type="button" data-mode="q" class="${mode==='q'?'active':''}">${text('Otázky','Otázky')}</button></div><div class="editor-columns"><section><h3>${text('Přidané položky','Pridané položky')}</h3><div class="editor-list draft-list">${draftRows}</div></section><section><h3>${mode==='e'?text('Přidat epizody','Pridať epizódy'):text('Přidat otázky','Pridať otázky')}</h3><input class="modal-search editor-search" value="${esc(editor.query)}" placeholder="${text('Hledat…','Hľadať…')}"><div class="editor-list source-list">${source.map(x=>`<label class="editor-choice" data-ref="${esc(x.ref)}"><input type="checkbox" ${selected.has(x.ref)?'checked':''}><span><b>${summaryMathHtml(x.title)}</b><br><small>${esc(x.sub)}</small></span></label>`).join('')||`<div class="empty">${text('Nic nenalezeno.','Nič nenájdené.')}</div>`}</div></section></div></div><div class="modal-foot"><button type="button" class="secondary-button editor-cancel">${text('Zrušit','Zrušiť')}</button><button type="button" class="primary-button editor-save">${text('Uložit','Uložiť')}</button></div></div>`;
  }
  function openPlaylistEditor(id){const playlist=state.playlists.find(p=>String(p.id)===String(id));if(!playlist)return;state.editor={id:String(id),draft:playlistRefs(playlist),mode:'e',query:''};const modal=$('#playlist-editor-v2');modal.innerHTML=playlistEditorHtml();modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');parityTypeset(modal)}
  function closePlaylistEditor(){state.editor=null;const modal=$('#playlist-editor-v2');modal.classList.add('hidden');window.MathJax?.typesetClear?.([modal]);modal.innerHTML='';modal.setAttribute('aria-hidden','true')}
  function rerenderEditor(){const modal=$('#playlist-editor-v2');if(!state.editor)return;window.MathJax?.typesetClear?.([modal]);modal.innerHTML=playlistEditorHtml();parityTypeset(modal)}
  function savePlaylistEditor(){const index=state.playlists.findIndex(p=>String(p.id)===String(state.editor?.id));if(index>=0){state.playlists[index]={...state.playlists[index],items:[...state.editor.draft]};writeJson(PLAYLISTS_KEY,state.playlists)}closePlaylistEditor();renderPlaylists()}
  function newPlaylist(){const name=prompt(text('Název nového playlistu:','Názov nového playlistu:'))?.trim();if(!name)return;if(state.playlists.some(p=>norm(p.name)===norm(name)))return alert(text('Playlist s tímto názvem už existuje.','Playlist s týmto názvom už existuje.'));const playlist={id:uid(),name,items:[]};state.playlists.push(playlist);writeJson(PLAYLISTS_KEY,state.playlists);renderPlaylists();openPlaylistEditor(playlist.id)}

  function b64e(value){const bytes=new TextEncoder().encode(value);let binary='';bytes.forEach(byte=>binary+=String.fromCharCode(byte));return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
  function b64d(value){let textValue=String(value).replace(/-/g,'+').replace(/_/g,'/');while(textValue.length%4)textValue+='=';return new TextDecoder().decode(Uint8Array.from(atob(textValue),c=>c.charCodeAt(0)))}
  async function sharePlaylist(playlist){
    const items=playlistRefs(playlist).join(''),payload=b64e(JSON.stringify({v:3,n:playlist.name,x:items})),url=new URL(location.href);url.hash=`playlist=${payload}`;
    try{if(navigator.share)await navigator.share({url:url.href});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url.href);alert(text('Odkaz byl zkopírován.','Odkaz bol skopírovaný.'))}else prompt(text('Zkopírujte odkaz:','Skopírujte odkaz:'),url.href)}catch(error){if(error?.name!=='AbortError')prompt(text('Zkopírujte odkaz:','Skopírujte odkaz:'),url.href)}
  }
  function importSharedPlaylist(){
    const match=location.hash.match(/(?:^#|&)playlist=([^&]+)/);if(!match)return;
    try{
      const data=JSON.parse(b64d(match[1]));let items=[];
      if(data?.v===3&&typeof data.x==='string'&&data.x.length%2===0)for(let i=0;i<data.x.length;i+=2)items.push(data.x.slice(i,i+2));
      else if(data?.v===2&&typeof data.e==='string')for(let i=0;i<data.e.length;i+=2)items.push(data.e.slice(i,i+2));
      else if(Array.isArray(data?.i))items=data.i.map(normalizePlaylistRef).filter(Boolean);else return;
      const base=String(data.n||text('Sdílený playlist','Zdieľaný playlist')).trim();if(!confirm(`${text('Uložit sdílený playlist','Uložiť zdieľaný playlist')} „${base}“?`))return;
      let name=base,n=2;while(state.playlists.some(p=>norm(p.name)===norm(name)))name=`${base} (${n++})`;state.playlists.push({id:uid(),name,items});writeJson(PLAYLISTS_KEY,state.playlists);history.replaceState(null,'',location.pathname+location.search);setView('playlists');
    }catch(error){console.warn('Neplatný playlistový odkaz',error)}
  }

  function openPlaylistPicker(){
    if(!state.current)return;const ref=state.current.itemRef||epRef(state.current.episode.number),modal=$('#playlist-picker-v2');
    if(startCatalog){queuedPlaylistItem=ref;requestArchiveForControl();return}
    modal.innerHTML=`<div class="modal-box" style="width:min(480px,100%)"><div class="modal-head"><strong>${text('Přidat do playlistu','Pridať do playlistu')}</strong><button type="button" class="icon-button picker-close">✕</button></div><div class="modal-body picker-list">${state.playlists.length?state.playlists.map(p=>`<label class="picker-row"><input type="checkbox" data-id="${esc(p.id)}" ${playlistRefs(p).includes(ref)?'checked':''}><span>${esc(p.name)}</span></label>`).join(''):`<div class="empty">${text('Zatím nemáte žádný playlist.','Zatiaľ nemáte žiadny playlist.')}</div>`}</div><div class="modal-foot"><button type="button" class="secondary-button picker-new">＋ ${text('Nový playlist','Nový playlist')}</button><button type="button" class="secondary-button picker-cancel">${text('Zrušit','Zrušiť')}</button><button type="button" class="primary-button picker-save">${text('Uložit','Uložiť')}</button></div></div>`;
    modal.dataset.ref=ref;modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');
  }
  function closePlaylistPicker(){const modal=$('#playlist-picker-v2');modal.classList.add('hidden');modal.innerHTML='';delete modal.dataset.ref;modal.setAttribute('aria-hidden','true')}
  function savePlaylistPicker(){const modal=$('#playlist-picker-v2'),ref=modal.dataset.ref;if(!ref)return closePlaylistPicker();const chosen=new Set([...modal.querySelectorAll('input[data-id]:checked')].map(input=>String(input.dataset.id)));for(const playlist of state.playlists){let items=playlistRefs(playlist).filter(item=>item!==ref);if(chosen.has(String(playlist.id)))items.push(ref);playlist.items=items}writeJson(PLAYLISTS_KEY,state.playlists);closePlaylistPicker();if(state.view==='playlists')renderPlaylists()}

  async function toggleOffline(){
    const current=state.current;if(!current)return;const key=episodeKey(current.episode.number),record=state.offlineIndex[key],n=playerNodes();
    if(record){
      if(!confirm(text('Smazat offline kopii této epizody?','Zmazať offline kópiu tejto epizódy?')))return;
      try{const cache=await caches.open(OFFLINE_CACHE);await cache.delete(record.cacheUrl);const blobUrl=state.blobUrls.get(key);if(blobUrl)URL.revokeObjectURL(blobUrl);state.blobUrls.delete(key);delete state.offlineIndex[key];writeJson(OFFLINE_INDEX_KEY,state.offlineIndex);n.help.textContent=text('Offline kopie byla smazána.','Offline kópia bola zmazaná.')}catch{n.help.textContent=text('Offline kopii se nepodařilo smazat.','Offline kópiu sa nepodarilo zmazať.')}syncPlayer();return;
    }
    if(!('caches'in window)){n.help.textContent=text('Offline ukládání tento prohlížeč nepodporuje.','Offline ukladanie tento prehliadač nepodporuje.');return}
    const url=episodeAudioSource(current.episode);if(!url)return;n.offline.disabled=true;n.offline.dataset.busy='1';n.offline.textContent=text('Offline 0 %','Offline 0 %');n.help.textContent=text('Ukládám epizodu offline…','Ukladám epizódu offline…');
    try{
      try{await navigator.storage?.persist?.()}catch{}
      const response=await fetch(url,{mode:'cors',cache:'no-store'});if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const total=Number(response.headers.get('content-length'))||0,type=response.headers.get('content-type')||'audio/mpeg',reader=response.body?.getReader();let blob,loaded=0;
      if(reader){const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);loaded+=value.byteLength;if(total){const percent=Math.min(99,Math.floor(loaded/total*100));n.offline.textContent='Offline '+percent+' %';n.help.textContent=text('Ukládám offline: ','Ukladám offline: ')+finalFormatMb(loaded)+' / '+finalFormatMb(total)}else{n.offline.textContent=text('Ukládám…','Ukladám…');n.help.textContent=text('Ukládám offline: ','Ukladám offline: ')+finalFormatMb(loaded)}}blob=new Blob(chunks,{type})}else blob=await response.blob();n.offline.textContent='Offline 100 %';
      const cacheUrl=new URL(`./__vedator_offline_audio__/${encodeURIComponent(key)}.mp3`,location.href).href,cache=await caches.open(OFFLINE_CACHE);
      await cache.put(cacheUrl,new Response(blob,{status:200,headers:{'Content-Type':type||blob.type||'audio/mpeg','Content-Length':String(blob.size),'Accept-Ranges':'bytes','X-Vedator-Original-Url':url}}));
      state.offlineIndex[key]={key,title:episodeCopy(current.episode).title,number:Number(current.episode.number),originalUrl:url,cacheUrl,size:blob.size,type:blob.type||'audio/mpeg',savedAt:Date.now()};writeJson(OFFLINE_INDEX_KEY,state.offlineIndex);n.help.textContent=`${text('Epizoda je uložená offline','Epizóda je uložená offline')} (${(blob.size/1048576).toFixed(1).replace('.',',')} MB).`;
    }catch(error){console.warn(error);n.help.textContent=text('Offline uložení se nepodařilo. Zkontrolujte připojení a zkuste to znovu.','Offline uloženie sa nepodarilo. Skontrolujte pripojenie a skúste to znova.')}finally{delete n.offline.dataset.busy;n.offline.disabled=false;syncPlayer()}
  }

  function exportData(){
    const payload={app:'vedator',formatVersion:1,exportedAt:new Date().toISOString(),data:{playbackProgress:safeProgress(readJson(PROGRESS_KEY,{})),playlists:safePlaylists(readJson(PLAYLISTS_KEY,[]))}};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`vedator-zaloha-${new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')}.json`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function validateBackup(value){if(!value||typeof value!=='object'||value.app!=='vedator'||value.formatVersion!==1)throw new Error(text('Tento soubor není podporovaná záloha Vedátoru.','Tento súbor nie je podporovaná záloha Vedátora.'));if(!value.data||typeof value.data!=='object'||!value.data.playbackProgress||typeof value.data.playbackProgress!=='object'||Array.isArray(value.data.playbackProgress)||!Array.isArray(value.data.playlists))throw new Error(text('Záloha nemá platná data.','Záloha nemá platné dáta.'));return value.data}
  async function importBackup(file){
    try{const data=validateBackup(JSON.parse(await file.text())),progressCount=Object.keys(data.playbackProgress).length,playlistCount=data.playlists.length;if(!confirm(`${text('Načíst zálohu','Načítať zálohu')} ${text('s','s')} ${progressCount} ${text('epizodami','epizódami')} ${text('a','a')} ${playlistCount} ${text('playlisty','playlistami')}?\n\n${text('Současný průběh poslechu a playlisty budou nahrazeny.','Súčasný priebeh počúvania a playlisty budú nahradené.')}`))return;writeJson(PROGRESS_KEY,data.playbackProgress);writeJson(PLAYLISTS_KEY,data.playlists);loadUserData();rerenderLanguage();$('#status-v2').textContent=text('Záloha byla načtena.','Záloha bola načítaná.')}catch(error){$('#status-v2').textContent=error instanceof SyntaxError?text('Soubor není platný JSON.','Súbor nie je platný JSON.'):error.message;$('#status-v2').classList.add('error')}finally{$('#data-file-v2').value=''}
  }
  async function clearAllData(){
    if(!confirm(text('Opravdu chcete smazat veškerá data aplikace Vedátor v tomto zařízení?\n\nTuto akci nelze vrátit zpět.','Naozaj chcete zmazať všetky dáta aplikácie Vedátor v tomto zariadení?\n\nTúto akciu nemožno vrátiť späť.')))return;closePlayer();
    try{const keys=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.toLowerCase().startsWith('vedator'))keys.push(key)}keys.forEach(key=>localStorage.removeItem(key))}catch{}
    try{const keys=[];for(let i=0;i<sessionStorage.length;i++){const key=sessionStorage.key(i);if(key?.toLowerCase().startsWith('vedator'))keys.push(key)}keys.forEach(key=>sessionStorage.removeItem(key))}catch{}
    try{await caches.delete(OFFLINE_CACHE)}catch{}state.language='sk';applyTheme(systemPreferredTheme(),false);loadUserData();rerenderLanguage();$('#status-v2').textContent=text('Veškerá data aplikace byla smazána.','Všetky dáta aplikácie boli zmazané.');
  }

  function followEpisodeReference(number){
    const episode=episodeByNumber(number);if(!episode)return;
    const fromReader=Boolean(history.state?.vedatorCaptionReader);
    if(captionReaderActive)exitCaptionReader(true,false);
    const url='#episode='+episode.number;
    if(fromReader)history.replaceState(null,'',url);
    else if(location.hash!==url)history.pushState(null,'',url);
    openPlayback(episode,{start:0,itemRef:epRef(episode.number)});
    void processDeepLink();
  }

  function bind(){
    document.addEventListener('click',event=>{
      const link=event.target.closest?.(episodeReferenceSelector);
      if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const number=Number(link.dataset.episodeReference);
      const episode=episodeByNumber(number);
      if(!episode&&!startCatalog)return;
      event.preventDefault();event.stopPropagation();
      if(startCatalog&&!episode){queuedArchiveReference=number;requestArchiveForControl();return}
      followEpisodeReference(number);
    },true);
    $$('.tab-v2').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
    $$('.language-v2 button[data-lang]').forEach(button=>button.addEventListener('click',()=>setLanguage(button.dataset.lang)));
    $('#search-v2').addEventListener('input',event=>{if(state.view==='ask'){askUi.draft=event.target.value;if(!askUi.draft)submitAsk();return}state.query=event.target.value;filterActive()});
    $('#search-v2').addEventListener('keydown',event=>{if(state.view==='ask'&&event.key==='Enter'){event.preventDefault();submitAsk()}});
    $('#ask-submit-v2').addEventListener('click',submitAsk);
    document.addEventListener('click',event=>{
      const play=event.target.closest?.('.play');
      if(play){const episode=episodeByNumber(Number(play.dataset.episode)),seconds=play.dataset.seconds===''?null:Number(play.dataset.seconds)||0;if(episode)openPlayback(episode,{start:seconds,itemRef:play.dataset.ref||epRef(episode.number)});return}
      const seriesResume=event.target.closest?.('.series-resume-v2');
      if(seriesResume){const series=state.data.series[Number(seriesResume.dataset.seriesIndex)],index=Number(seriesResume.dataset.itemIndex)||0,context=seriesContext(series,index),item=context.items[index];if(item)openPlayback(item.episode,{start:null,context,itemRef:item.ref});return}
      const seriesItem=event.target.closest?.('.series-item');
      if(seriesItem){const series=state.data.series[Number(seriesItem.dataset.seriesIndex)],index=Number(seriesItem.dataset.itemIndex)||0,context=seriesContext(series,index),item=context.items[index];if(item)openPlayback(item.episode,{start:item.start,context,itemRef:item.ref});return}
      if(event.target.closest?.('.playlist-add'))return newPlaylist();
      const playlistCard=event.target.closest?.('.playlist-card');
      if(playlistCard){
        const playlist=state.playlists.find(p=>String(p.id)===String(playlistCard.dataset.id));if(!playlist)return;
        if(event.target.closest('.edit')){event.preventDefault();openPlaylistEditor(playlist.id);return}
        if(event.target.closest('.share')){event.preventDefault();sharePlaylist(playlist);return}
        if(event.target.closest('.delete')){event.preventDefault();if(confirm(`${text('Smazat playlist','Zmazať playlist')} „${playlist.name}“?`)){state.playlists=state.playlists.filter(p=>String(p.id)!==String(playlist.id));writeJson(PLAYLISTS_KEY,state.playlists);renderPlaylists()}return}
        const itemButton=event.target.closest('.playlist-open');if(itemButton){event.preventDefault();const index=Number(itemButton.dataset.itemIndex)||0,context=playlistContext(playlist,index),item=context.items[index];if(item)openPlayback(item.episode,{start:item.start,context,itemRef:item.ref});return}
      }
      if(event.target.closest?.('.data-export'))return exportData();if(event.target.closest?.('.data-import'))return $('#data-file-v2').click();if(event.target.closest?.('.data-clear'))return clearAllData();
    });

    const editorModal=$('#playlist-editor-v2');
    editorModal.addEventListener('click',event=>{
      if(event.target===editorModal||event.target.closest('.editor-close')||event.target.closest('.editor-cancel'))return closePlaylistEditor();if(!state.editor)return;
      const mode=event.target.closest('[data-mode]');if(mode){state.editor.mode=mode.dataset.mode;state.editor.query='';rerenderEditor();return}
      const row=event.target.closest('.editor-row[data-ref]');if(row){const index=state.editor.draft.indexOf(row.dataset.ref);if(index<0)return;if(event.target.closest('.editor-remove'))state.editor.draft.splice(index,1);else if(event.target.closest('.move-up')&&index>0)[state.editor.draft[index-1],state.editor.draft[index]]=[state.editor.draft[index],state.editor.draft[index-1]];else if(event.target.closest('.move-down')&&index<state.editor.draft.length-1)[state.editor.draft[index+1],state.editor.draft[index]]=[state.editor.draft[index],state.editor.draft[index+1]];rerenderEditor();return}
      if(event.target.closest('.editor-save'))return savePlaylistEditor();
    });
    editorModal.addEventListener('input',event=>{if(event.target.matches('.editor-search')&&state.editor){state.editor.query=event.target.value;rerenderEditor()}});
    editorModal.addEventListener('change',event=>{const choice=event.target.closest('.editor-choice[data-ref]');if(!choice||!state.editor)return;const ref=choice.dataset.ref;if(event.target.checked){if(!state.editor.draft.includes(ref))state.editor.draft.push(ref)}else state.editor.draft=state.editor.draft.filter(item=>item!==ref);rerenderEditor()});

    const picker=$('#playlist-picker-v2');picker.addEventListener('click',event=>{if(event.target===picker||event.target.closest('.picker-close')||event.target.closest('.picker-cancel'))return closePlaylistPicker();if(event.target.closest('.picker-save'))return savePlaylistPicker();if(event.target.closest('.picker-new')){closePlaylistPicker();newPlaylist()}});
    const n=playerNodes();
    for(const event of ['pointerdown','keydown'])n.seek.addEventListener(event,()=>{playerSeekEditing=true});
    for(const event of ['pointerup','keyup'])n.seek.addEventListener(event,()=>{playerSeekEditing=false});
    for(const event of ['pointercancel','blur'])n.seek.addEventListener(event,()=>{playerSeekEditing=false;syncPlayer()});
    for(const event of ['play','playing','pause','timeupdate','durationchange','loadedmetadata','ended','error','ratechange','waiting','stalled'])n.audio.addEventListener(event,()=>{if(continuousActive())continuousPlayer.onAudio(event)});
    // Timeupdate and speech onend supplement throttled background timers. Never
    // require a visible document for MP3; platform speech may still suspend.
    for(const event of ['play','playing','pause','timeupdate','seeking','seeked','waiting','stalled','error'])n.audio.addEventListener(event,()=>{
      const d=dubbing;if(!d||d.video)return;
      if(event==='error'){failDubbing();return}
      if(event==='seeking'||event==='seeked'){resetDubbingSpeech(true);if(event==='seeking')return}
      if(event==='waiting'||event==='stalled'){d.buffering=true;resetDubbingSpeech();return}
      if(event==='play'||event==='playing'||event==='timeupdate')d.buffering=false;
      if(event==='pause'){if(!d.audio.ended)resetDubbingSpeech();return}
      dubbingTick();
    });
    n.play.addEventListener('click',restartCurrentAudio);n.prev.addEventListener('click',()=>navigateContext(-1));n.next.addEventListener('click',()=>navigateContext(1));n.speed.addEventListener('click',changeSpeed);$('#player-playlist-v2').addEventListener('click',openPlaylistPicker);n.offline.addEventListener('click',toggleOffline);$('#player-close-v2').addEventListener('click',()=>setInteractivePlayerCollapsed(true));n.seek.addEventListener('input',()=>{n.current.textContent=fmtTime(n.seek.value)});n.seek.addEventListener('change',()=>{playerSeekEditing=false;if(state.current)seekPlayback(Number(n.seek.value)||0)});n.audio.addEventListener('playing',()=>{playbackNeedsReload=false});n.audio.addEventListener('stalled',()=>{playbackNeedsReload=true});n.audio.addEventListener('error',()=>{playbackNeedsReload=true;if(playbackAutoplayWanted&&state.current)playbackFailure(n.audio.error)});document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        if(dubbing)dubbing.backgroundSeen=true;
        releaseCaptionWake();
        suspendYoutubeForBackground();
      }else{
        prepareDubbingForeground();restoreYoutubeWhenVisible();
        resumePendingAudioWhenVisible();
        refreshCaptionWake();requestCaptionScreenLock(true);resumeDubbingWhenVisible();
      }
    });window.addEventListener('pageshow',()=>{
      dubbingTransition=false;prepareDubbingForeground();restoreYoutubeWhenVisible();
      resumePendingAudioWhenVisible();
      refreshCaptionWake();requestCaptionScreenLock(true);resumeDubbingWhenVisible();
    });n.audio.addEventListener('play',syncPlayer);n.audio.addEventListener('pause',()=>{if(!continuousActive()&&!playbackSwitchingSource&&!playbackSourcePending&&!n.audio.ended&&n.audio.paused){if(document.hidden&&dubbingWanted&&playbackAutoplayWanted)dubbingBackgroundPaused=true;else playbackAutoplayWanted=false}saveProgress(true,false);syncPlayer()});n.audio.addEventListener('timeupdate',()=>{syncPlayer();saveProgress(false,false)});n.audio.addEventListener('seeked',()=>{const pending=nativePendingPosition;if(pending?.sequence===playbackSequence&&pending.key===state.current?.key&&Math.abs(n.audio.currentTime-pending.time)<.2)nativePendingPosition=null;syncPlayer()});n.audio.addEventListener('durationchange',syncPlayer);n.audio.addEventListener('loadeddata',syncPlayer);n.audio.addEventListener('ended',finishNativePlayback);window.addEventListener('pagehide',()=>{dubbingTransition=true;stopDubbing();releaseCaptionWake();saveProgress(true,false)});document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProgress(true,false)});$('#data-file-v2').addEventListener('change',()=>{const file=$('#data-file-v2').files?.[0];if(file)importBackup(file)});
  }


  /* V2_QUESTION_EXPERIENCE_V1 */
  const QUESTION_TOPICS={
    all:{cs:'Vše',sk:'Všetko',keys:[]},
    space:{cs:'Vesmír',sk:'Vesmír',keys:['vesmir','hvezd','hviezd','planet','galaxi','slunce','slnko','mesic','mesiac','jupiter','kosmolog','rozpin']},
    blackholes:{cs:'Černé díry',sk:'Čierne diery',keys:['cerna dira','cierna diera','hawking','singularit']},
    quantum:{cs:'Kvantová fyzika',sk:'Kvantová fyzika',keys:['kvant','superpoz','spleten','previazan','orbital','wimp','vakuu','vakua']},
    relativity:{cs:'Relativita a gravitace',sk:'Relativita a gravitácia',keys:['relativ','gravit','casoprostor','casopriestor','rychlost svetla']},
    math:{cs:'Matematika',sk:'Matematika',keys:['matemat','prvocisl','nekonec','paradox','entrop','laplace','tri teles']},
    bio:{cs:'Biologie a medicína',sk:'Biológia a medicína',keys:['vitamin','gen','gmo','mozek','mozog','spanek','zrcadlov','cvicit']},
    tech:{cs:'Technologie',sk:'Technológie',keys:['pocitac','mikrovln','gps','bater','vodik','auto','klavesnic','tiktok','kryptom','teleskop','webb']},
    earth:{cs:'Země a příroda',sk:'Zem a príroda',keys:['zeme','ocean','ledovec','sopk','tornado','pocasi','vzduch','mrak','atmosfer']},
    chemistry:{cs:'Chemie',sk:'Chémia',keys:['atom','molekul','prvek','prvok','helium','deuter','voda','jogurt','zlato','metan','oxid uhlicity']},
    other:{cs:'Ostatní',sk:'Ostatné',keys:['podcast','jazyk','wikipedia','anime','videohry','recept','motiv','pravo','plochozem']}
  };
  const questionUi={qTopic:'all',nTopic:'all',qSort:'new',nSort:'new',qOpen:new Set(),nOpen:new Set(),installed:false,deepProcessing:false};
  const currentTopic=view=>{const series=activeFilterSeries(view);return series?{cs:series.i18n?.cs||series.name,sk:series.i18n?.sk||series.name,keys:[]}:QUESTION_TOPICS.all};
  const viewSort=view=>view==='questions'?questionUi.qSort:questionUi.nSort;
  const itemId=(item,prefix='q')=>prefix+':'+Number(item.episode)+':'+Number(item.order);
  const copyForViewItem=(item,view)=>view==='questions'?questionCopy(item):{title:String(item.title||''),points:Array.isArray(item.points)?item.points:[]};
  const itemSearchText=(item,view)=>view==='questions'?allQuestionSearch(item):nonQuestionSearch(item,item.episode,item.order);
  function summarySearchText(value){
    const symbols={pi:'π',epsilon:'ε',nu:'ν',lambda:'λ',infty:'∞',times:'×',cdots:'…',ldots:'…'};
    const digits=Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉'].map((ch,index)=>[ch,String(index%10)]));
    return norm(String(value||'').replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g,'$1/$2').replace(/\\(?:mathrm|text)\{([^{}]*)\}/g,'$1').replace(/\\(pi|epsilon|nu|lambda|infty|times|cdots|ldots)\b/g,(_,name)=>symbols[name]).replace(/\\(?:cos|sin|log)\b/g,match=>match.slice(1)).replace(/\\(?:[()[\],;!]|left|right)/g,'').replace(/[{}^_]/g,'').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/g,ch=>digits[ch]));
  }
  const queryTerms=()=>summarySearchText(state.query.trim()).split(/\s+/).filter(Boolean);
  function itemMatchLevel(item,view){
    const terms=queryTerms();if(!terms.length)return 0;
    const copy=copyForViewItem(item,view),title=summarySearchText(copy.title),answer=summarySearchText(copy.points.join(' ')),episode=String(item.episode);
    if(terms.every(term=>title.includes(term)||episode.includes(term)))return 0;
    if(terms.some(term=>title.includes(term)||episode.includes(term)))return 1;
    if(terms.every(term=>answer.includes(term)))return 2;
    if(terms.every(term=>(title+' '+answer).includes(term)||episode.includes(term)))return 3;
    return 99;
  }
  function itemMatchesTopic(item,view){
    return collectionFilterMatches(item.episode,view);
  }
  function topicKeysForItem(item,view){
    const content=itemSearchText(item,view);
    return Object.entries(QUESTION_TOPICS).filter(([key,t])=>key!=='all'&&t.keys.some(term=>content.includes(norm(term)))).slice(0,3).map(([key])=>key);
  }
  function visibleItems(view){
    const all=view==='questions'?state.data.questions:flattenNonQuestions(state.data),mode=viewSort(view);
    return all.filter(item=>itemMatchesTopic(item,view)&&itemMatchLevel(item,view)<99).map(item=>({item,match:itemMatchLevel(item,view)})).sort((a,b)=>a.match-b.match||(mode==='old'?a.item.episode-b.item.episode:b.item.episode-a.item.episode)||a.item.order-b.item.order).map(x=>x.item);
  }
  function repairMathText(value){
    return String(value||'')
      .replace(/\(0,\^\)/g,'0 °C')
      .replace(/\(0,\^=273\{,\}15,\)/g,'0 °C = 273,15 K')
      .replace(/\(546\{,\}3,\)/g,'546,3 K')
      .replace(/\(273,\^\)/g,'273 °C')
      .replace(/\(0,\)/g,'0 K')
      .replace(/\(-273\{,\}15,\^\)/g,'−273,15 °C')
      .replace(/\(-459\{,\}67,\^\)/g,'−459,67 °F')
      .replace(/\(-300\^\)/g,'−300 °F');
  }
  function highlightHtml(value,topic){
    const raw=repairMathText(value),terms=[...new Set([...queryTerms(),...(topic?.keys||[]).map(norm)])].filter(Boolean).sort((a,b)=>b.length-a.length);
    return summaryMathHtml(raw,plain=>{
    if(!terms.length)return esc(plain);
    const normalized=norm(plain),ranges=[];
    for(const term of terms){let at=0;while((at=normalized.indexOf(term,at))>=0){ranges.push([at,at+term.length]);at+=Math.max(1,term.length)}}
    ranges.sort((a,b)=>a[0]-b[0]||b[1]-a[1]);const merged=[];
    for(const range of ranges){const last=merged.at(-1);if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push([...range])}
    let out='',pos=0;for(const [a,b] of merged){out+=esc(plain.slice(pos,a))+'<mark>'+esc(plain.slice(a,b))+'</mark>';pos=b}out+=esc(plain.slice(pos));
    return out;
    });
  }
  function topicLabel(key){const t=QUESTION_TOPICS[key]||QUESTION_TOPICS.all;return sk()?t.sk:t.cs}
  function questionToolbar(view){
    const selected=view==='questions'?questionUi.qTopic:questionUi.nTopic,sort=viewSort(view);
    return '<div class="question-tools" data-tools="'+view+'"><div class="question-topics">'+Object.keys(QUESTION_TOPICS).map(key=>'<button type="button" class="question-topic '+(key===selected?'active':'')+'" data-topic="'+key+'">'+esc(topicLabel(key))+'</button>').join('')+'</div><select class="question-sort" aria-label="'+esc(text('Řazení','Zoradenie'))+'"><option value="new" '+(sort==='new'?'selected':'')+'>'+esc(text('Nejnovější','Najnovšie'))+'</option><option value="old" '+(sort==='old'?'selected':'')+'>'+esc(text('Nejstarší','Najstaršie'))+'</option></select></div>';
  }
  function shareButton(kind,value){return '<button type="button" class="deep-share" data-kind="'+kind+'" data-value="'+esc(value)+'" title="'+esc(text('Sdílet odkaz','Zdieľať odkaz'))+'" aria-label="'+esc(text('Sdílet odkaz','Zdieľať odkaz'))+'">🔗</button>'}
  function enhancedQuestionCard(item,view){
    const prefix=view==='questions'?'q':'n',id=itemId(item,prefix),open=(view==='questions'?questionUi.qOpen:questionUi.nOpen).has(id),copy=copyForViewItem(item,view),topic=currentTopic(view),ref=view==='questions'?qRef(item):'',deep=view==='questions'?Number(item.episode)+':'+Number(item.order):Number(item.episode)+':'+Number(item.order);
    const tags=topicKeysForItem(item,view).map(key=>'<span class="tag">'+esc(topicLabel(key))+'</span>').join('');
    const searchTerms=searchHighlightTerms(),titleHasSearch=searchTerms.length&&searchHighlightRanges(copy.title,searchTerms).ranges.length>0;
    const searchExcerptText=!open&&searchTerms.length&&!titleHasSearch?searchExcerpt(copy.points.join(' • '),searchTerms):'';
    const searchExcerptHtml=searchExcerptText?'<div class="question-search-excerpt">'+searchHighlightHtml(searchExcerptText,searchTerms)+'</div>':'';
    return '<article class="card searchable question-card '+(open?'open':'')+'" data-item="'+esc(id)+'" data-search="'+esc(itemSearchText(item,view))+'"><div class="meta">'+text('Díl','Diel')+' '+item.episode+' • '+esc(item.sourceTime||item.time||'')+'</div><h2>'+highlightHtml(copy.title,topic)+'</h2>'+searchExcerptHtml+'<div class="question-answer"><ul>'+copy.points.map(point=>'<li>'+highlightHtml(point,topic)+'</li>').join('')+'</ul></div><div class="tags">'+tags+'</div><div class="actions"><button type="button" class="play" data-episode="'+item.episode+'" data-seconds="'+(Number(item.seconds)||0)+'" data-ref="'+esc(ref)+'">'+text('Přehrát','Prehrať')+'</button><button type="button" class="question-more">'+(open?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac'))+'</button>'+shareButton(view==='questions'?'question':'nonquestion',deep)+'</div></article>';
  }
  function renderQuestions(){
    const items=visibleItems('questions');$('#questions-v2').innerHTML=questionToolbar('questions')+items.map(item=>enhancedQuestionCard(item,'questions')).join('');$('#questions-v2').dataset.visible=String(items.length);queueQuestionMoreCheck('questions');
  }
  function renderNonQuestions(){
    const all=flattenNonQuestions(state.data),items=visibleItems('nonquestions');$('#nonquestions-v2').innerHTML=questionToolbar('nonquestions')+items.map(item=>enhancedQuestionCard(item,'nonquestions')).join('');$('#nonquestions-v2').dataset.count=String(all.length);$('#nonquestions-v2').dataset.visible=String(items.length);queueQuestionMoreCheck('nonquestions');
  }
  function questionCountLabel(view,count,filtered){
    if(view==='questions')return filtered?count+' '+text('nalezených otázek','nájdených otázok'):count+' '+text('otázek','otázok');
    return filtered?count+' '+text('nalezených neotázek','nájdených neotázok'):count+' '+text('neotázek','neotázok');
  }
  function filterActive(){
    const q=norm(state.query.trim()),active=$('.view-v2[data-view="'+state.view+'"]');if(!active)return;
    if(state.view==='questions'||state.view==='nonquestions'){
      if(state.view==='questions')renderQuestions();else renderNonQuestions();
      const selected=currentTopic(state.view),filtered=Boolean(q)||selected!==QUESTION_TOPICS.all,count=Number(active.dataset.visible)||0,total=state.view==='questions'?state.data.questions.length:Number(active.dataset.count)||0;
      $('#count-v2').textContent=questionCountLabel(state.view,filtered?count:total,filtered);return;
    }
    const cards=[...active.querySelectorAll('.searchable')];let shown=0;cards.forEach(card=>{const ok=!q||String(card.dataset.search||'').includes(q);card.classList.toggle('filtered-out',!ok);if(ok)shown++});
    if(state.view==='episodes')$('#count-v2').textContent=q?shown+' '+text('nalezených epizod','nájdených epizód'):state.data.episodes.length+' '+text('epizod','epizód');
    else if(state.view==='series')$('#count-v2').textContent=q?shown+' '+text('nalezených sérií','nájdených sérií'):state.data.series.length+' '+text('sérií','sérií');
    else if(state.view==='playlists')$('#count-v2').textContent=q?shown+' '+text('nalezených playlistů','nájdených playlistov'):state.playlists.length+' '+text('playlistů','playlistov');
    else $('#count-v2').textContent=text('Lokální data','Lokálne dáta');
  }
  function queueQuestionMoreCheck(view){
    requestAnimationFrame(()=>{const root=view==='questions'?$('#questions-v2'):$('#nonquestions-v2');root?.querySelectorAll('.question-card').forEach(card=>{const answer=card.querySelector('.question-answer'),button=card.querySelector('.question-more');if(!answer||!button)return;const hasSearchExcerpt=Boolean(card.querySelector('.question-search-excerpt'));button.classList.toggle('hidden',!card.classList.contains('open')&&!hasSearchExcerpt&&answer.scrollHeight<=answer.clientHeight+2)})});
  }
  function hashText(value){let hash=2166136261;for(const char of String(value||'')){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619)}return(hash>>>0).toString(36)}
  function slug(value){return norm(value).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
  function oldEpisodeKey(episode){return Number(episode?.number||0)+'-'+hashText(episode?.id||episode?.link||episode?.enclosure||episode?.title||'')}
  function oldSeriesKey(series){const signature=(series?.episodes||[]).map(number=>oldEpisodeKey(episodeByNumber(number))).sort().join('|');return hashText(signature)+'.'+slug(series?.name||'serie')}
  async function shareDeep(kind,value){
    const url=new URL(location.href);url.hash=kind+'='+encodeURIComponent(value);
    try{if(navigator.share){await navigator.share({url:url.href});return}if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url.href);alert(text('Odkaz byl zkopírován.','Odkaz bol skopírovaný.'));return}}catch(error){if(error?.name==='AbortError')return}
    prompt(text('Zkopírujte odkaz:','Skopírujte odkaz:'),url.href);
  }
  function enhanceDeepShareButtons(){
    $('#episodes-v2')?.querySelectorAll('article[data-episode]').forEach(card=>{const actions=card.querySelector('.actions'),number=Number(card.dataset.episode);if(actions&&!actions.querySelector('.deep-share'))actions.insertAdjacentHTML('beforeend',shareButton('episode',String(number)))});
    $('#series-v2')?.querySelectorAll('.series[data-series-index]').forEach(card=>{const summary=card.querySelector('summary'),index=Number(card.dataset.seriesIndex),series=state.data.series[index];if(summary&&series&&!summary.querySelector('.deep-share'))summary.insertAdjacentHTML('beforeend',shareButton('series',slug(series.name)))});
  }
  function markDeepTarget(element){if(!element)return false;$$('.deep-target').forEach(node=>node.classList.remove('deep-target'));element.classList.add('deep-target');element.open=true;try{element.scrollIntoView({behavior:'smooth',block:'center'})}catch{}setTimeout(()=>element.classList.remove('deep-target'),3600);return true}
  function findEpisodeFromDeep(value){const raw=String(value||''),number=Number(/^\d+$/.test(raw)?raw:raw.split('-')[0]);return episodeByNumber(number)}
  async function processDeepLink(){
    if(handledStartHash&&handledStartHash===location.hash)return;
    handledStartHash='';
    if(startCatalog){
      const params=new URLSearchParams(location.hash.slice(1)),target=parityDeepIndex('episodes',state.data.episodes);
      const episode=target>=0?state.data.episodes[target]:null;
      if(params.has('episode')&&episode&&markDeepTarget($('#episodes-v2 article[data-episode="'+episode.number+'"]'))){
        handledStartHash=location.hash;return;
      }
      requestArchiveForControl();return;
    }
    if(questionUi.deepProcessing)return;if(location.hash==='#ask'){setView('ask');return}const raw=location.hash.replace(/^#/,'');if(!raw)return;const params=new URLSearchParams(raw),entry=[...params.entries()].find(([key])=>['episode','question','nonquestion','series'].includes(key));if(!entry)return;
    questionUi.deepProcessing=true;try{
      const [kind,value]=entry;
      if(kind==='episode'){
        const episode=findEpisodeFromDeep(value);if(!episode)return;setView('episodes');state.query='';$('#search-v2').value='';readyTabLists.delete('episodes');filterActive();markDeepTarget($('#episodes-v2 article[data-episode="'+episode.number+'"]'));return;
      }
      if(kind==='question'||kind==='nonquestion'){
        const view=kind==='question'?'questions':'nonquestions';let episode=0,order=-1,secondsValue=-1;const direct=String(value).match(/^(\d+):(\d+)$/),legacy=String(value).match(/^(.+)@(\d+)$/);
        if(direct){episode=Number(direct[1]);order=Number(direct[2])}else if(legacy){episode=Number(String(legacy[1]).split('-')[0]);secondsValue=Number(legacy[2])}else return;
        setView(view);state.query='';$('#search-v2').value='';if(view==='questions')questionUi.qTopic='all';else questionUi.nTopic='all';readyTabLists.delete(view);filterActive();
        let item;if(view==='questions')item=state.data.questions.find(x=>Number(x.episode)===episode&&(order>=0?Number(x.order)===order:Number(x.seconds)===secondsValue));else item=flattenNonQuestions(state.data).find(x=>Number(x.episode)===episode&&(order>=0?Number(x.order)===order:Number(x.seconds)===secondsValue));
        if(item)markDeepTarget($("[data-item='"+itemId(item,view==='questions'?'q':'n')+"']"));return;
      }
      if(kind==='series'){
        const target=decodeURIComponent(value),index=state.data.series.findIndex(series=>slug(series.name)===target||(series.legacyNames||[]).some(name=>slug(name)===target)||oldSeriesKey(series)===target||oldSeriesKey(series).split('.')[0]===target.split('.')[0]);if(index<0)return;setView('series');state.query='';$('#search-v2').value='';readyTabLists.delete('series');filterActive();markDeepTarget($('#series-v2 .series[data-series-index="'+index+'"]'));
      }
    }finally{questionUi.deepProcessing=false}
  }
  function installEnhancedQuestionUi(){
    if(questionUi.installed)return;questionUi.installed=true;
    const style=document.createElement('style');style.dataset.v2QuestionExperience='1';style.textContent='.question-tools{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:2px}.question-topics{display:flex;gap:7px;overflow:auto;padding:2px 0}.question-topic{white-space:nowrap;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);padding:7px 10px;cursor:pointer}.question-topic.active{background:var(--accent2);border-color:#8b7ee8;color:#392b9b;font-weight:800}.question-sort{border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);padding:8px;flex:0 0 auto}.question-answer{line-height:1.48;max-height:7.7em;overflow:hidden}.question-card.open .question-answer{max-height:none}.question-answer ul{margin:.4rem 0;padding-left:1.15rem}.question-answer li{margin:.22rem 0}.question-more,.deep-share{border:1px solid var(--line)!important;background:#fff!important;color:var(--ink)!important;flex:0 0 auto!important}.deep-share{min-width:42px!important}.question-card mark{background:#ffe56b;color:#171717;border-radius:3px;padding:0 .08em}.question-card sup{font-size:.75em}.deep-target{outline:3px solid var(--accent)!important;outline-offset:4px;animation:v2DeepPulse 1.2s ease-in-out 2}@keyframes v2DeepPulse{50%{box-shadow:0 0 0 9px rgba(91,75,219,.2)}}@media(max-width:700px){.question-tools{align-items:flex-start;flex-direction:column}.question-sort{width:100%}}';document.head.append(style);
    document.addEventListener('click',event=>{
      const topicButton=event.target.closest?.('.question-topic');if(topicButton){const tools=topicButton.closest('.question-tools'),view=tools?.dataset.tools;if(view==='questions')questionUi.qTopic=topicButton.dataset.topic;else if(view==='nonquestions')questionUi.nTopic=topicButton.dataset.topic;filterActive();return}
      const more=event.target.closest?.('.question-more');if(more){const card=more.closest('.question-card'),id=card?.dataset.item,set=state.view==='questions'?questionUi.qOpen:questionUi.nOpen;if(!id)return;if(set.has(id))set.delete(id);else set.add(id);card.classList.toggle('open',set.has(id));more.textContent=set.has(id)?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac');queueQuestionMoreCheck(state.view);return}
      const share=event.target.closest?.('.deep-share');if(share){event.preventDefault();event.stopPropagation();shareDeep(share.dataset.kind,share.dataset.value);return}
    });
    document.addEventListener('change',event=>{const sort=event.target.closest?.('.question-sort');if(!sort)return;const view=sort.closest('.question-tools')?.dataset.tools;if(view==='questions')questionUi.qSort=sort.value;else if(view==='nonquestions')questionUi.nSort=sort.value;filterActive()});
    window.addEventListener('hashchange',processDeepLink);window.addEventListener('vedatorlanguagechange',()=>{enhanceDeepShareButtons();filterActive()});enhanceDeepShareButtons();processDeepLink();
  }
  window.addEventListener('vedator-v2-ready',()=>{installEnhancedQuestionUi();enhanceDeepShareButtons();processDeepLink()});


  /* V2_UI_EXPERIENCE_V1 */
  const THEME_KEY='vedator-ui-theme-v1';
  function systemPreferredTheme(){return'dark'}
  function storedTheme(){
    try{const saved=localStorage.getItem(THEME_KEY);return saved==='dark'||saved==='light'?saved:''}catch{return''}
  }
  function currentTheme(){
    const html=document.documentElement.dataset.theme;
    return html==='dark'||html==='light'?html:(storedTheme()||systemPreferredTheme());
  }
  function updateThemeButton(){
    const button=$('#theme-toggle-v2');if(!button)return;
    const dark=currentTheme()==='dark';
    const label=dark?text('Přepnout na světlý režim','Prepnúť na svetlý režim'):text('Přepnout na tmavý režim','Prepnúť na tmavý režim');
    button.textContent=dark?'☀':'☾';button.title=label;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(dark));
  }
  function updateBackTopLabel(){
    const button=$('#back-top-v2');if(!button)return;
    const label=text('Nahoru','Nahor');button.title=label;button.setAttribute('aria-label',label);
  }
  function applyTheme(theme,persist=true){
    const next=theme==='dark'?'dark':'light';document.documentElement.dataset.theme=next;
    const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=next==='dark'?'#0b0e16':'#151b2f';
    if(persist){try{localStorage.setItem(THEME_KEY,next)}catch{}}
    updateThemeButton();
    window.dispatchEvent(new CustomEvent('vedatorthemechange',{detail:{theme:next}}));
  }
  function updateBackTopVisibility(){
    const button=$('#back-top-v2');if(!button)return;
    button.classList.toggle('hidden',Number(window.scrollY||0)<650);
  }
  function installUiExperience(){
    if(document.documentElement.dataset.v2UiInstalled==='1')return;
    document.documentElement.dataset.v2UiInstalled='1';
    applyTheme(storedTheme()||currentTheme(),false);updateBackTopLabel();updateBackTopVisibility();
    $('#theme-toggle-v2')?.addEventListener('click',()=>applyTheme(currentTheme()==='dark'?'light':'dark',true));
    $('#back-top-v2')?.addEventListener('click',()=>{
      let behavior='smooth';try{if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)behavior='auto'}catch{}
      try{window.scrollTo({top:0,behavior})}catch{window.scrollTo?.(0,0)}
    });
    window.addEventListener('scroll',updateBackTopVisibility,{passive:true});
    window.addEventListener('vedatorlanguagechange',()=>{updateThemeButton();updateBackTopLabel()});
    try{
      const media=window.matchMedia?.('(prefers-color-scheme: dark)');
      // Explicit theme choices remain stored; the default stays dark regardless of OS appearance.
    }catch{}
  }


  /* V2_FULL_PARITY_V1 */
  // Index and initial lists are built once; switching tabs must not rebuild them.
  // The key includes the data generation and every filter that changes a list.
  const readyTabLists=new Map();
  function alreadyRenderedTab(view,key,container){
    const prior=readyTabLists.get(view);
    if(prior?.data===state.data&&prior.key===key&&container?.dataset.listReady==='1')return true;
    readyTabLists.set(view,{data:state.data,key});
    if(container)container.dataset.listReady='1';
    return false;
  }
  const PARITY_BATCH=20;
  const PARITY_SORT_KEY='vedatorSortPreferencesV1';
  const EPISODE_FILTER_HISTORY_KEY='vedator-episode-filter-history-v1';
  const savedEpisodeFilterHistory=readJson(EPISODE_FILTER_HISTORY_KEY,[]);
  let recentEpisodeFilters=Array.isArray(savedEpisodeFilterHistory)?[...new Set(savedEpisodeFilterHistory.filter(key=>typeof key==='string'))].slice(0,500):[];
  const PARITY_MATH_EPISODES=new Set([91,93,98,113,115,116,117,118,156,181,198,201,216,249,282,286,328,329,336]);
  const EPISODE_TOPICS={
    all:{cs:'Vše',sk:'Všetko',keys:[]},
    faq:{cs:'FAQ',sk:'FAQ',keys:['faq','dobre otazky']},
    alien:{cs:'Mimozemský život',sk:'Mimozemský život',keys:['mimozem','astrobiolog','exoplanet','civiliz','biosignat']},
    cosmology:{cs:'Kosmologie',sk:'Kozmológia',keys:['kozmolog','kosmolog','velky tresk','rozpin','casopriestor']},
    darkenergy:{cs:'Temná energie',sk:'Tmavá energia',keys:['tmava energia','temna energie','dark energy']},
    blackholes:{cs:'Černé díry',sk:'Čierne diery',keys:['cierna diera','cerna dira','cierne diery','cerne diry','black hole']},
    quantum:{cs:'Kvantová fyzika',sk:'Kvantová fyzika',keys:['kvant','superpoz','previazan','provazan']},
    relativity:{cs:'Relativita',sk:'Relativita',keys:['relativit','dilatacia casu','rychlost svetla']},
    astronomy:{cs:'Astronomie',sk:'Astronómia',keys:['hviezd','hvezd','planet','galaxi','teleskop','slnko','slunce','mesiac','mesic','mars','jupiter']},
    bio:{cs:'Biologie a medicína',sk:'Biológia a medicína',keys:['bunk','mozog','mozek','gen','evol','virus','bakter','sperm','vajic','alzheimer','dopamin']},
    math:{cs:'Matematika',sk:'Matematika',keys:['matemat','geometri','fraktal','nekonec','chaos','pravdepodob']},
    tech:{cs:'Technologie a AI',sk:'Technológie a AI',keys:['umela inteligencia','umela inteligence','internet','pocitac','robot','algoritm']},
    earth:{cs:'Země a příroda',sk:'Zem a príroda',keys:['zemetrasen','sopk','tornad','hurikan','klima','ocean','geolog']},
    chemistry:{cs:'Chemie a materiály',sk:'Chémia a materiály',keys:['chem','molekul','atom','prvok','prvek','helium','material']},
    society:{cs:'Společnost a psychologie',sk:'Spoločnosť a psychológia',keys:['socialne siete','socialni site','psychol','spolocnost','spolecnost','moral','radikaliz','ekonom','peniaz','penez']}
  };
  const EPISODE_QUERY_EQUIV=[['cerna dira','cierna diera'],['cerne diry','cierne diery'],['cernych der','ciernych dier'],['temna energie','tmava energia'],['temna hmota','tmava hmota'],['umela inteligence','umela inteligencia'],['slunce','slnko'],['mesic','mesiac'],['hvezda','hviezda'],['hvezdy','hviezdy'],['mozek','mozog'],['zivot ve vesmiru','zivot vo vesmire'],['casoprostor','casopriestor'],['spolecnost','spolocnost'],['socialni site','socialne siete'],['penize','peniaze']];
  const parityPrefs=readJson(PARITY_SORT_KEY,{});
  const parityUi={episodeTopic:'all',episodeSort:parityPrefs.episode||'new',seriesSort:parityPrefs.series||'count',observers:new Map(),generations:new Map(),mediaTick:0,installed:false};

  function parityTopicLabel(topic){return esc(sk()?topic.sk:topic.cs)}
  function expandedEpisodeQuery(value){
    const base=norm(value);if(!base)return[];const out=new Set([base]);
    for(let pass=0;pass<3;pass++)for(const current of [...out])for(const group of EPISODE_QUERY_EQUIV)for(const sourceValue of group){
      const src=norm(sourceValue),at=current.indexOf(src);if(at<0)continue;
      for(const target of group)out.add(current.slice(0,at)+norm(target)+current.slice(at+src.length));
    }
    return [...out];
  }
  function episodeSearchParts(episode){
    const cs=episode?.i18n?.cs||{},skCopy=episode?.i18n?.sk||{};
    return {titles:norm([episode?.title,cs.title,skCopy.title].filter(Boolean).join(' ')),descriptions:norm([episode?.description,cs.description,skCopy.description].filter(Boolean).join(' '))};
  }
  function episodeMatchLevel(episode,queries){
    if(!queries.length)return 0;const parts=episodeSearchParts(episode);
    if(queries.some(query=>parts.titles.includes(query)))return 0;
    if(queries.some(query=>query.split(' ').every(word=>parts.titles.includes(word))))return 1;
    if(queries.some(query=>parts.descriptions.includes(query)))return 2;
    if(queries.some(query=>query.split(' ').every(word=>parts.descriptions.includes(word))))return 3;
    return 99;
  }
  function episodeCategoryKeys(episode){
    const content=allEpisodeSearch(episode),result=[];
    for(const [key,topic] of Object.entries(EPISODE_TOPICS)){
      if(key==='all')continue;
      if(topic.keys.some(value=>content.includes(norm(value))))result.push(key);
    }
    if(PARITY_MATH_EPISODES.has(Number(episode.number))&&!result.includes('math'))result.push('math');
    return result;
  }
  function episodeTagHtml(episode){const keys=episodeCategoryKeys(episode);const labels=keys.length?keys.map(key=>parityTopicLabel(EPISODE_TOPICS[key])):[esc(text('Ostatní','Ostatné'))];return '<div class="tags parity-tags">'+labels.map(label=>'<span class="tag">'+label+'</span>').join('')+'</div>'}
  function shortParityDescription(value){const raw=String(value||'').trim();if(raw.length<=440)return raw;return raw.slice(0,437).replace(/\s+\S*$/,'')+'…'}
  function listenRank(episode,sort){
    const status=episodeStatus(episode.number)?.kind||'unheard';
    const orders={started:{progress:0,unheard:1,done:2},completed:{done:0,progress:1,unheard:2},unheard:{unheard:0,progress:1,done:2}};
    return orders[sort]?.[status]??0;
  }
  function sortedParityEpisodes(){
    const queries=expandedEpisodeQuery(state.query.trim()),sort=parityUi.episodeSort;
    const items=(state.data?.episodes||[]).filter(episode=>collectionFilterMatches(episode.number,'episodes')).map(episode=>({episode,searchMatch:episodeMatchLevel(episode,queries)})).filter(item=>!queries.length||item.searchMatch<99);
    items.sort((a,b)=>{
      if(queries.length&&a.searchMatch!==b.searchMatch)return a.searchMatch-b.searchMatch;
      if(['started','completed','unheard'].includes(sort)){
        const difference=listenRank(a.episode,sort)-listenRank(b.episode,sort);if(difference)return difference;
      }
      if(sort==='old')return new Date(a.episode.date)-new Date(b.episode.date);
      if(sort==='number')return(Number(episodeDisplayNumber(b.episode))||0)-(Number(episodeDisplayNumber(a.episode))||0);
      return new Date(b.episode.date)-new Date(a.episode.date)||(Number(b.episode.number)||0)-(Number(a.episode.number)||0);
    });
    return items.map(item=>item.episode);
  }

  function cardEpisode(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number);
    return '<article class="card searchable episode-card-v2" data-episode="'+(Number(episode.number)||0)+'" data-search="'+esc(allEpisodeSearch(episode))+'">'+
      '<div class="meta">'+episodeDisplayLabel(episode)+' • '+esc(fmtDate(episode.date))+'</div><h2>'+esc(copy.title)+'</h2>'+
      '<div class="listen-status '+(status?.kind||'')+'">'+(status?esc(status.label):'')+'</div>'+episodeProgressHtml(episode.number)+
      '<p class="desc-v2">'+esc(shortParityDescription(copy.description))+'</p>'+episodeTagHtml(episode)+episodeSummaryHtml(episode)+
      '<div class="actions"><button type="button" class="play" data-episode="'+(Number(episode.number)||0)+'" data-seconds="">'+esc(playLabel(episode.number))+'</button>'+
      (episode.link?'<a class="secondary" href="'+esc(episode.link)+'">'+text('Detail','Detail')+'</a>':'')+shareButton('episode',String(episode.number))+'</div></article>';
  }

  let playerTitleJumpTarget=0;
  function parityDeepIndex(view,items){
    if(view==='episodes'&&playerTitleJumpTarget){
      const index=items.findIndex(item=>Number(item.number)===playerTitleJumpTarget);
      if(index>=0)return index;
    }
    const raw=location.hash.replace(/^#/,'');if(!raw)return-1;const params=new URLSearchParams(raw);
    if(view==='episodes'&&params.has('episode')){const number=Number(String(params.get('episode')).split('-')[0]);return items.findIndex(item=>Number(item.number)===number)}
    if(view==='questions'&&params.has('question')){const match=String(params.get('question')).match(/^(\d+):(\d+)$/);return match?items.findIndex(item=>Number(item.episode)===Number(match[1])&&Number(item.order)===Number(match[2])):-1}
    if(view==='nonquestions'&&params.has('nonquestion')){const match=String(params.get('nonquestion')).match(/^(\d+):(\d+)$/);return match?items.findIndex(item=>Number(item.episode)===Number(match[1])&&Number(item.order)===Number(match[2])):-1}
    return-1;
  }
  function disconnectParityObserver(view){const observer=parityUi.observers.get(view);if(observer)observer.disconnect();parityUi.observers.delete(view)}
  function mountParityBatch(view,container,items,renderer,afterAppend,archivePending=false){
    disconnectParityObserver(view);const generation=(parityUi.generations.get(view)||0)+1;parityUi.generations.set(view,generation);window.MathJax?.typesetClear?.([container]);container.replaceChildren();
    if(!items.length){container.innerHTML='<div class="empty parity-empty">'+text('Nic jsem nenašel.','Nič som nenašiel.')+'</div>';return}
    let rendered=0,wantsMore=false;const deepIndex=parityDeepIndex(view,items),firstCount=Math.max(PARITY_BATCH,deepIndex>=0?deepIndex+1:0);
    const sentinel=document.createElement('button');sentinel.type='button';sentinel.className='parity-sentinel';
    const current=()=>parityUi.generations.get(view)===generation;
    const updateSentinel=()=>{
      if(rendered>=items.length&&!archivePending){sentinel.remove();disconnectParityObserver(view);return}
      sentinel.textContent=text('Zobrazeno','Zobrazené')+' '+rendered+' / '+(archivePending?startCatalog.total:items.length)+' · '+text('načíst další','načítať ďalšie');
    };
    const append=(amount=PARITY_BATCH)=>{
      if(!current())return;const end=Math.min(rendered+(rendered===0?firstCount:amount),items.length);
      const html=items.slice(rendered,end).map((item,index)=>renderer(item,rendered+index)).join('');sentinel.insertAdjacentHTML('beforebegin',html);rendered=end;
      afterAppend?.(container);applySearchHighlights(container);updateSentinel();
    };
    const more=(explicit=false)=>{
      if(!current())return;
      if(archivePending&&rendered>=items.length){
        wantsMore=true;
        if(explicit){sentinel.textContent=text('Načítám další epizody…','Načítavam ďalšie epizódy…');void finishBackgroundArchive()}
        return;
      }
      append();
    };
    container.appendChild(sentinel);sentinel.addEventListener('click',()=>more(true));append();
    if((archivePending||rendered<items.length)&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))more()},{rootMargin:'650px 0px'});observer.observe(sentinel);parityUi.observers.set(view,observer)}
    return {extend(next){
      if(!current())return;
      // The visible prefix is the authoritative order for this visit. A deploy
      // between requests must not swap a card under the reader or duplicate it.
      const existing=new Set(items.map(item=>Number(item.number)));
      items=[...items,...next.filter(item=>!existing.has(Number(item.number)))];
      archivePending=false;container.dataset.visible=String(items.length);
      if(wantsMore)append();else updateSentinel();
    },failed(){
      if(current()&&archivePending)sentinel.textContent=text('Další epizody se nepodařilo načíst. Zkusit znovu','Ďalšie epizódy sa nepodarilo načítať. Skúsiť znova');
    }};
  }

  const episodeListKey=()=>JSON.stringify([state.language,state.query.trim(),parityUi.episodeTopic,parityUi.episodeSort]);
  function renderEpisodes(){
    const container=$('#episodes-v2');if(!container)return;
    const key=episodeListKey(),total=startCatalog?.total??state.data.episodes.length;
    const showCount=count=>{if(state.view==='episodes')$('#count-v2').textContent=(state.query.trim()||parityUi.episodeTopic!=='all')?
      text('Nalezeno ','Nájdených ')+count+' / '+total:total+' '+text('epizod','epizód')};
    if(startCatalog&&(state.query.trim()||parityUi.episodeTopic!=='all'||parityUi.episodeSort!=='new')){requestArchiveForControl();return}
    if(alreadyRenderedTab('episodes',key,container)){
      if(state.view==='episodes')parityTypeset(container);
      showCount(Number(container.dataset.visible)||0);
      return;
    }
    const items=sortedParityEpisodes();
    container.dataset.visible=String(items.length);
    episodeBatch=mountParityBatch('episodes',container,items,item=>cardEpisode(item),root=>parityTypeset(root),Boolean(startCatalog));
    showCount(items.length);
  }
  function refreshEpisodeCard(number){
    // Keep the followed summary mounted: progress updates otherwise replace its
    // entire DOM (or the entire list for status sorts) every five seconds.
    if(state.view==='episodes'&&playerChapterFollow.number===Number(number))return;
    if(state.view==='episodes'&&['started','completed','unheard'].includes(parityUi.episodeSort)){readyTabLists.delete('episodes');renderEpisodes();return}
    const episode=episodeByNumber(number),old=$('#episodes-v2 article[data-episode="'+Number(number)+'"]');if(!episode||!old)return;const open=old.querySelector('.episode-summary-v2')?.open,host=document.createElement('div');host.innerHTML=cardEpisode(episode);const card=host.firstElementChild;window.MathJax?.typesetClear?.([old]);old.replaceWith(card);const summary=card.querySelector('.episode-summary-v2');if(summary&&open)summary.open=true;parityTypeset(card);
  }

  function questionToolbar(){return''}
  function renderQuestions(){
    const container=$('#questions-v2');
    const key=JSON.stringify([state.language,state.query.trim(),questionUi.qTopic,questionUi.qSort]);
    if(alreadyRenderedTab('questions',key,container)){
      if(state.view==='questions'){queueQuestionMoreCheck('questions');parityTypeset(container)}
      return;
    }
    const items=visibleItems('questions');container.dataset.visible=String(items.length);
    mountParityBatch('questions',container,items,item=>enhancedQuestionCard(item,'questions'),root=>{queueQuestionMoreCheck('questions');parityTypeset(root)});
  }
  function renderNonQuestions(){
    const container=$('#nonquestions-v2');
    const key=JSON.stringify([state.language,state.query.trim(),questionUi.nTopic,questionUi.nSort]);
    if(alreadyRenderedTab('nonquestions',key,container)){
      if(state.view==='nonquestions'){queueQuestionMoreCheck('nonquestions');parityTypeset(container)}
      return;
    }
    const all=flattenNonQuestions(state.data),items=visibleItems('nonquestions');container.dataset.count=String(all.length);container.dataset.visible=String(items.length);
    mountParityBatch('nonquestions',container,items,item=>enhancedQuestionCard(item,'nonquestions'),root=>{queueQuestionMoreCheck('nonquestions');parityTypeset(root)});
  }

  function seriesFirstDate(series){return Math.min(...series.episodes.map(number=>new Date(episodeByNumber(number)?.date||0).getTime()).filter(Number.isFinite))}
  function seriesListenRank(series,sort){
    const info=seriesProgressInfo(series),status=info.finished?'done':info.started?'progress':'unheard';
    const orders={started:{progress:0,unheard:1,done:2},completed:{done:0,progress:1,unheard:2},unheard:{unheard:0,progress:1,done:2}};
    return orders[sort]?.[status]??0;
  }
  function sortedParitySeries(){
    const query=norm(state.query.trim()),sort=parityUi.seriesSort;let groups=(state.data?.series||[]).map((series,index)=>({series,index}));
    if(query)groups=groups.filter(({series})=>norm(seriesLabel(series)+' '+series.episodes.map(number=>allEpisodeSearch(episodeByNumber(number))).join(' ')).includes(query));
    groups.sort((a,b)=>{
      if(['started','completed','unheard'].includes(sort)){const difference=seriesListenRank(a.series,sort)-seriesListenRank(b.series,sort);if(difference)return difference}
      if(sort==='alpha')return seriesLabel(a.series).localeCompare(seriesLabel(b.series),sk()?'sk':'cs');
      if(sort==='first')return seriesFirstDate(a.series)-seriesFirstDate(b.series);
      return b.series.episodes.length-a.series.episodes.length||seriesLabel(a.series).localeCompare(seriesLabel(b.series),sk()?'sk':'cs');
    });
    return groups;
  }
  function parityPersonName(episode){return episodeCopy(episode).title.replace(/^Vedátorský podcast\s*\d+\s*[–—-]?\s*/i,'').trim()}
  function ensureParitySeriesBody(card){
    if(!card||card.dataset.bodyLoaded==='1')return;const index=Number(card.dataset.seriesIndex),series=state.data.series[index];if(!series)return;card.dataset.bodyLoaded='1';
    const list=series.episodes.map((number,itemIndex)=>{const episode=episodeByNumber(number);if(!episode)return'';const status=episodeStatus(number),copy=episodeCopy(episode);return '<li><button type="button" class="series-item" data-series-index="'+index+'" data-item-index="'+itemIndex+'"><span class="series-item-status-v2" data-episode="'+number+'" title="'+esc(status?.label||'')+'">'+(status?.kind==='done'?'✓':status?.kind==='progress'?'▶':'')+'</span><span>'+(series.people?'<strong class="person-name-v2">'+esc(parityPersonName(episode))+'</strong><small class="episode-title-v2">'+esc(copy.title)+'</small>':episodeDisplayLabel(episode)+': '+esc(copy.title))+'</span></button></li>'}).join('');
    const body=document.createElement('ol');body.className='parity-series-body';body.innerHTML=list;card.appendChild(body);
  }
  function ensureSeriesTopicStyles(){
    if(document.querySelector('style[data-v2-series-topics]'))return;
    const style=document.createElement('style');style.dataset.v2SeriesTopics='1';
    style.textContent='#series-v2 .series-group-v2{grid-column:1/-1;min-width:0;margin:0 0 20px}#series-v2 .series-group-title-v2{margin:16px 2px 10px;font-size:.9rem;line-height:1.2;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}#series-v2 .series-group-v2:first-child .series-group-title-v2{margin-top:2px}#series-v2 .series-group-grid-v2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;width:100%}#series-v2 .series-group-grid-v2 .series[open]{grid-column:1/-1}@media(max-width:700px){#series-v2 .series-group-grid-v2{grid-template-columns:minmax(0,1fr)}#series-v2 .series-group-grid-v2 .series,#series-v2 .series-group-grid-v2 .series[open]{grid-column:auto}}';
    document.head.appendChild(style);
  }
  function renderSeries(){
    const box=$('#series-v2');
    const key=JSON.stringify([state.language,state.query.trim(),parityUi.seriesSort]);
    if(alreadyRenderedTab('series',key,box)){
      $('#count-v2').textContent=box.dataset.seriesCount||'';
      return;
    }
    const groups=sortedParitySeries();box.replaceChildren();ensureSeriesTopicStyles();
    const sections=[['series',text('Série','Série')],['topic',text('Témata','Témy')]];
    for(const [kind,label] of sections){
      const items=groups.filter(({series})=>seriesKind(series)===kind);if(!items.length)continue;
      const section=document.createElement('section');section.className='series-group-v2';section.dataset.seriesKind=kind;
      const heading=document.createElement('h2');heading.className='series-group-title-v2';heading.textContent=label;section.appendChild(heading);
      const grid=document.createElement('div');grid.className='series-group-grid-v2';section.appendChild(grid);
      for(const {series,index} of items){
        const info=seriesProgressInfo(series),details=document.createElement('details');details.className='series searchable';details.dataset.seriesIndex=String(index);details.dataset.seriesKind=kind;details.dataset.search=norm(seriesLabel(series));
        const progressHint=info.finished?(kind==='topic'?text('Téma je dokončené.','Téma je dokončená.'):text('Série je dokončená.','Séria je dokončená.')):text('Průběh se ukládá automaticky.','Priebeh sa ukladá automaticky.');
        details.innerHTML='<summary><strong>'+esc(seriesLabel(series))+'</strong><span class="series-progress-summary-v2"><span>'+series.episodes.length+' '+text('dílů','dielov')+'</span><span class="series-progress-label-v2">'+esc(seriesProgressLabel(info))+'</span></span>'+shareButton('series',slug(series.name))+'</summary><div class="series-progress-box-v2"><div class="series-progress-main-v2"><progress class="series-progress-bar-v2" max="100" value="'+info.percent+'"></progress><small>'+esc(progressHint)+'</small></div><button type="button" class="series-resume-v2" data-series-index="'+index+'" data-item-index="'+info.resumeIndex+'">'+esc(seriesResumeLabel(info,series))+'</button></div>';
        grid.appendChild(details);
      }
      box.appendChild(section);
    }
    const seriesCount=groups.filter(({series})=>seriesKind(series)==='series').length,topicCount=groups.length-seriesCount;
    box.dataset.seriesCount=seriesCount+' '+text('sérií','sérií')+' · '+topicCount+' '+text('témat','tém');
    $('#count-v2').textContent=box.dataset.seriesCount;
  }

  function parityQuestionTopics(view){return QUESTION_TOPICS}
  function activeParityTopic(view){return view==='episodes'?parityUi.episodeTopic:view==='questions'?questionUi.qTopic:view==='nonquestions'?questionUi.nTopic:'all'}
  function setActiveParityTopic(view,key){if(view==='episodes')parityUi.episodeTopic=key;else if(view==='questions')questionUi.qTopic=key;else if(view==='nonquestions')questionUi.nTopic=key}
  const collectionFilterSets=new WeakMap();
  function activeFilterSeries(view){
    const key=activeParityTopic(view);if(!key.startsWith('collection:'))return null;
    return state.data?.series?.[Number(key.slice(11))]||null;
  }
  function collectionFilterMatches(number,view){
    const series=activeFilterSeries(view);if(!series)return true;
    let members=collectionFilterSets.get(series);
    if(!members){members=new Set((series.episodes||[]).map(Number));collectionFilterSets.set(series,members)}
    return members.has(Number(number));
  }
  function parityTopicSet(view){
    const set={all:{cs:'Vše',sk:'Všetko'}};
    for(const [index,series] of (state.data?.series||[]).entries())set['collection:'+index]={cs:series.i18n?.cs||series.name,sk:series.i18n?.sk||series.name};
    return set;
  }
  function rememberEpisodeFilter(key){
    if(!key.startsWith('collection:'))return;
    const series=state.data?.series?.[Number(key.slice(11))],aliases=seriesCollectionKeys(series);
    if(!aliases.length)return;
    recentEpisodeFilters=[aliases[0],...recentEpisodeFilters.filter(value=>!aliases.includes(value))].slice(0,500);
    writeJson(EPISODE_FILTER_HISTORY_KEY,recentEpisodeFilters);
  }
  function episodeFilterEntries(set){
    const ranks=new Map(recentEpisodeFilters.map((key,index)=>[key,index]));
    return Object.entries(set).map(([key,topic],index)=>{
      const series=key.startsWith('collection:')?state.data?.series?.[Number(key.slice(11))]:null;
      const rank=key==='all'?-1:Math.min(...seriesCollectionKeys(series).map(alias=>ranks.get(alias)??Infinity));
      return {key,topic,index,rank};
    }).sort((a,b)=>(a.rank===b.rank?a.index-b.index:a.rank-b.rank)).map(({key,topic})=>[key,topic]);
  }
  // Short captions belong only to the episode filter row; collection names stay canonical.
  const episodeFilterShortLabels={
  "FAQ – dobré otázky": [
    "FAQ",
    "FAQ"
  ],
  "Rozhovory v angličtině": [
    "Anglické rozhovory",
    "Anglické rozhovory"
  ],
  "Hledání mimozemského života": [
    "Mimozemský život",
    "Mimozemský život"
  ],
  "Udržitelnost: (ne) je to velká věda": [
    "Udržitelnost",
    "Udržateľnosť"
  ],
  "Umělá inteligence": [
    "AI",
    "AI"
  ],
  "Nové řešení Fermiho paradoxu": [
    "Fermiho paradox",
    "Fermiho paradox"
  ],
  "Budoucnost zdravotnictví": [
    "Zdravotnictví",
    "Zdravotníctvo"
  ],
  "Vesmír a kosmologie": [
    "Kosmologie",
    "Kozmológia"
  ],
  "Kosmonautika a vesmírné mise": [
    "Kosmonautika",
    "Kozmonautika"
  ],
  "Částice a částicová fyzika": [
    "Částice",
    "Častice"
  ],
  "Ekonomie, peníze a riziko": [
    "Ekonomie",
    "Ekonomika"
  ],
  "Klima a životní prostředí": [
    "Klima a prostředí",
    "Klíma a prostredie"
  ],
  "Energie a energetika": [
    "Energetika",
    "Energetika"
  ],
  "Země, počasí a oceány": [
    "Země a počasí",
    "Zem a počasie"
  ],
  "Jak funguje věda": [
    "Fungování vědy",
    "Fungovanie vedy"
  ]
};
  function episodeFilterButtonLabel(key,topic){
    const series=key.startsWith('collection:')?state.data?.series?.[Number(key.slice(11))]:null;
    const labels=series?episodeFilterShortLabels[series.name]:null;
    return labels?labels[sk()?1:0]:parityControlLabel(topic);
  }
  function parityControlLabel(topic){return sk()?(topic.sk||topic.cs):(topic.cs||topic.sk)}
  function paritySortOptions(view){
    if(view==='episodes')return[['new',text('Nejnovější','Najnovšie')],['old',text('Nejstarší','Najstaršie')],['number',text('Podle čísla dílu','Podľa čísla dielu')],['started',text('Rozposlouchané první','Rozpočúvané prvé')],['completed',text('Poslechnuté první','Vypočuté prvé')],['unheard',text('Neposlechnuté první','Nevypočuté prvé')]];
    if(view==='series')return[['count',text('Podle počtu dílů','Podľa počtu dielov')],['alpha',text('Podle abecedy','Podľa abecedy')],['first',text('Podle stáří prvního dílu','Podľa veku prvého dielu')],['started',text('Rozposlouchané první','Rozpočúvané prvé')],['completed',text('Poslechnuté první','Vypočuté prvé')],['unheard',text('Neposlechnuté první','Nevypočuté prvé')]];
    if(view==='questions'||view==='nonquestions')return[['new',text('Nejnovější','Najnovšie')],['old',text('Nejstarší','Najstaršie')]];
    return[];
  }
  function currentParitySort(view){return view==='episodes'?parityUi.episodeSort:view==='series'?parityUi.seriesSort:view==='questions'?questionUi.qSort:view==='nonquestions'?questionUi.nSort:''}
  function setParitySort(view,value){
    if(view==='episodes')parityUi.episodeSort=value;else if(view==='series')parityUi.seriesSort=value;else if(view==='questions')questionUi.qSort=value;else if(view==='nonquestions')questionUi.nSort=value;
    writeJson(PARITY_SORT_KEY,{episode:parityUi.episodeSort,series:parityUi.seriesSort,question:questionUi.qSort,nonquestion:questionUi.nSort});
  }
  function syncParityControls(){
    const topics=$('#parity-topics-v2'),sort=$('#parity-sort-v2');if(!topics||!sort)return;const view=state.view,set=parityTopicSet(view),showTopics=view==='episodes'||view==='ask';
    topics.classList.toggle('hidden',!showTopics);topics.replaceChildren();
    if(view==='ask'){
      for(const [value,label] of [['all',text('Vše','Všetko')],['question','Otázky'],['nonquestion','Neotázky']]){const button=document.createElement('button');button.type='button';button.className='topic-v2 ask-filter-v2'+(askUi.filter===value?' active':'');button.dataset.askFilter=value;button.setAttribute('aria-pressed',String(askUi.filter===value));button.textContent=label;topics.appendChild(button)}
      const aiButton=document.createElement('button');
      aiButton.type='button';aiButton.className='topic-v2 ask-ai-toggle-v2'+(askAi.enabled&&askAi.installed?' active':'');
      aiButton.dataset.askAiToggle='1';
      aiButton.setAttribute('aria-pressed',String(askAi.enabled&&askAi.installed));
      aiButton.textContent='✦ AI';aiButton.title=text('Lokální AI pro přesnější vyhledávání','Lokálna AI pre presnejšie vyhľadávanie');
      topics.appendChild(aiButton);
    }else if(showTopics)for(const [key,topic] of episodeFilterEntries(set)){const button=document.createElement('button');button.type='button';button.className='topic-v2'+(activeParityTopic(view)===key?' active':'');button.dataset.topic=key;button.textContent=episodeFilterButtonLabel(key,topic);button.title=parityControlLabel(topic);topics.appendChild(button)}
    const options=paritySortOptions(view);sort.classList.toggle('hidden',!options.length);sort.innerHTML=options.map(([value,label])=>'<option value="'+value+'">'+esc(label)+'</option>').join('');if(options.length){const current=currentParitySort(view),valid=options.some(([value])=>value===current),selected=valid?current:options[0][0];if(!valid)setParitySort(view,selected);sort.value=selected}
  }

  function filterActive(){
    const active=$('.view-v2[data-view="'+state.view+'"]');if(!active)return;
    syncParityControls();
    syncAskSearchControls();
    if(state.view==='sliby'||state.view==='feedback'){$('#count-v2').textContent='';return}
    if(state.view==='ask'){renderAsk();return}
    if(state.view==='episodes'){renderEpisodes();return}
    if(state.view==='questions'){renderQuestions();const filtered=Boolean(state.query.trim())||questionUi.qTopic!=='all',count=Number(active.dataset.visible)||0;$('#count-v2').textContent=questionCountLabel('questions',filtered?count:state.data.questions.length,filtered);return}
    if(state.view==='nonquestions'){renderNonQuestions();const filtered=Boolean(state.query.trim())||questionUi.nTopic!=='all',count=Number(active.dataset.visible)||0,total=Number(active.dataset.count)||0;$('#count-v2').textContent=questionCountLabel('nonquestions',filtered?count:total,filtered);return}
    if(state.view==='series'){renderSeries();applySearchHighlights(active);return}
    const query=norm(state.query.trim()),cards=[...active.querySelectorAll('.searchable')];let shown=0;cards.forEach(card=>{const ok=!query||String(card.dataset.search||'').includes(query);card.classList.toggle('filtered-out',!ok);if(ok)shown++});
    if(state.view==='playlists')$('#count-v2').textContent=query?shown+' '+text('nalezených playlistů','nájdených playlistov'):state.playlists.length+' '+text('playlistů','playlistov');else $('#count-v2').textContent=text('Lokální data','Lokálne dáta');applySearchHighlights(active);
  }
  function setView(view){
    if(startCatalog){
      queuedArchiveView=view==='episodes'?null:view;
      if(queuedArchiveView){requestArchiveForControl();return}
    }
    if(state.view==='ask')askUi.draft=$('#search-v2').value;
    $('#search-v2').value=view==='ask'?askUi.draft:state.query;
    state.view=view;document.body.classList.toggle('vedator-sliby-active',view==='sliby');$$('.tab-v2').forEach(button=>button.classList.toggle('active',button.dataset.view===view));$$('.view-v2').forEach(node=>node.classList.toggle('hidden',node.dataset.view!==view));
    document.body.classList.toggle('vedator-feedback-active',view==='feedback');
    if(view==='feedback'){const frame=$('#feedback-frame-v2');if(frame&&!frame.hasAttribute('src'))frame.src=frame.dataset.src}
    if(view==='playlists')renderPlaylists();if(view==='data'){loadUserData();renderData()}if(view==='questions'||view==='nonquestions')ensureParityMathJax();filterActive();
    window.dispatchEvent(new CustomEvent('vedatorviewchange',{detail:{view}}));
  }

  let parityMathQueue=Promise.resolve();
  const parityPendingMath=new Set();
  function visibleMathNode(node){
    const summary=node.closest('.episode-summary-v2,.playlist-card');
    return node.isConnected&&!node.closest('.view-v2.hidden,.modal-v2.hidden')&&(!summary||summary.open)&&!node.querySelector('mjx-container');
  }
  function parityTypeset(root){
    if(!root)return;
    for(const node of root.querySelectorAll('.math-tex-v2'))if(visibleMathNode(node))parityPendingMath.add(node);
    if(!parityPendingMath.size)return;
    if(!window.MathJax?.typesetPromise){ensureParityMathJax();return}
    parityMathQueue=parityMathQueue.then(()=>window.MathJax.startup?.promise).then(()=>{
      const nodes=[...parityPendingMath].filter(visibleMathNode);parityPendingMath.clear();
      if(nodes.length)return window.MathJax.typesetPromise(nodes).then(()=>{if(state.view==='questions'||state.view==='nonquestions')queueQuestionMoreCheck(state.view)});
    }).catch(error=>console.warn('MathJax typesetting failed',error));
  }
  function ensureParityMathJax(){
    if(window.MathJax?.typesetPromise||document.querySelector('script[data-v2-mathjax]'))return;
    window.MathJax={startup:{typeset:false},tex:{inlineMath:[['\\(','\\)']],displayMath:[['\\[','\\]']],processEscapes:true},options:{skipHtmlTags:['script','noscript','style','textarea','pre','code']}};
    const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js';script.async=true;script.dataset.v2Mathjax='1';script.onload=()=>parityTypeset($('.view-v2:not(.hidden)'));document.head.appendChild(script);
  }
  document.addEventListener('toggle',event=>{const summary=event.target;if(summary.matches?.('.episode-summary-v2,.playlist-card')&&summary.open)parityTypeset(summary)},true);

  function seekParity(delta,restart=true){if(!state.current)return;const clock=playbackClock();seekPlayback(Math.max(0,Math.min(clock.duration||Infinity,clock.time+delta)),{restart})}
  function installParityMediaSession(){
    if(!('mediaSession'in navigator))return;const audio=$('#audio-v2');if(!audio)return;
    try{navigator.mediaSession.setActionHandler('play',()=>{if(!playbackIsPlaying())restartCurrentAudio()})}catch{}
    try{navigator.mediaSession.setActionHandler('pause',pausePlayback)}catch{}
    try{navigator.mediaSession.setActionHandler('seekbackward',details=>seekParity(-(details.seekOffset||10),false))}catch{}
    try{navigator.mediaSession.setActionHandler('seekforward',details=>seekParity(details.seekOffset||10,false))}catch{}
    try{navigator.mediaSession.setActionHandler('previoustrack',()=>seekParity(-10,false))}catch{}
    try{navigator.mediaSession.setActionHandler('nexttrack',()=>seekParity(10,false))}catch{}
    try{navigator.mediaSession.setActionHandler('seekto',details=>{if(typeof details.seekTime==='number'){if(continuousActive())continuousPlayer.seekTimeline(details.seekTime);else seekPlayback(details.seekTime)}})}catch{}
    const update=()=>{
      if(continuousActive()){continuousPlayer.updateMediaSession();return}
      if(!state.current)return;try{navigator.mediaSession.playbackState=playbackIsPlaying()?'playing':'paused'}catch{}
      try{if(typeof MediaMetadata!=='undefined')navigator.mediaSession.metadata=new MediaMetadata({title:episodeCopy(state.current.episode).title,artist:'Vedátorský podcast',album:text('Vedátorský podcast','Vedátorský podcast')})}catch{}
      try{if(audio.duration>0&&Number.isFinite(audio.duration))navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate||1,position:Math.min(audio.duration,Math.max(0,audio.currentTime||0))})}catch{}
    };
    audio.addEventListener('play',update);audio.addEventListener('pause',update);audio.addEventListener('ended',update);audio.addEventListener('loadedmetadata',update);audio.addEventListener('durationchange',update);audio.addEventListener('timeupdate',()=>{const now=Date.now();if(now-parityUi.mediaTick>3000){parityUi.mediaTick=now;update()}});
  }

  function installParitySwipe(){
    const MIN_DISTANCE=85,MAX_DURATION=900,RATIO=1.55,interactive='a,button,input,select,textarea,label,audio,video,[contenteditable="true"],[role="button"],[data-no-swipe]';let start=null;
    const blocked=target=>{const element=target instanceof Element?target:null;if(!element||element.closest(interactive)||element.closest('.tabs,.parity-topics-v2,.actions,.episode-summary-v2,.modal-v2'))return true;for(let node=element;node&&node!==document.body;node=node.parentElement){const style=getComputedStyle(node);if((style.overflowX==='auto'||style.overflowX==='scroll')&&node.scrollWidth>node.clientWidth+4)return true}return false};
    document.addEventListener('touchstart',event=>{if(event.touches.length!==1||blocked(event.target)){start=null;return}const touch=event.touches[0];start={x:touch.clientX,y:touch.clientY,time:performance.now(),id:touch.identifier}},{passive:true});
    document.addEventListener('touchend',event=>{if(!start||event.changedTouches.length!==1){start=null;return}const gesture=start,touch=event.changedTouches[0];start=null;if(touch.identifier!==gesture.id)return;const dx=touch.clientX-gesture.x,dy=touch.clientY-gesture.y;if(performance.now()-gesture.time>MAX_DURATION||Math.abs(dx)<MIN_DISTANCE||Math.abs(dx)<Math.abs(dy)*RATIO)return;const tabs=$$('.tab-v2').filter(tab=>!tab.disabled&&!tab.classList.contains('hidden'));const index=tabs.findIndex(tab=>tab.classList.contains('active')),next=index+(dx<0?1:-1);if(next<0||next>=tabs.length)return;tabs[next].click();tabs[next].scrollIntoView({block:'nearest',inline:'center'})},{passive:true});
    document.addEventListener('touchcancel',()=>{start=null},{passive:true});
  }

  async function refreshParityContent(){
    const button=$('#parity-refresh-v2'),status=$('#status-v2');if(button)button.disabled=true;status.textContent=text('Kontroluji nová data…','Kontrolujem nové dáta…');
    try{const response=await fetch('./content-v2.json?v='+Date.now(),{cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);const next=await response.json();if(!Array.isArray(next.episodes)||!Array.isArray(next.questions))throw new Error('Neplatný datový balík');state.data=next;buildLegacyQuestionIndex();loadUserData();rerenderLanguage();setView(state.view);status.textContent=text('Data jsou aktuální.','Dáta sú aktuálne.')}catch(error){status.textContent=text('Aktualizace se nepodařila: ','Aktualizácia sa nepodarila: ')+error.message}finally{if(button)button.disabled=false}
  }

  function installFullParityUi(){
    if(parityUi.installed)return;parityUi.installed=true;
    const style=document.createElement('style');style.dataset.v2FullParity='1';style.textContent='.controls{grid-template-columns:minmax(0,1fr) auto!important}.parity-refresh-v2{border:0;border-radius:12px;background:var(--accent);color:#fff;padding:0 15px;font-weight:800;cursor:pointer}.parity-topics-v2{display:flex;gap:8px;overflow-x:auto;padding:10px 0 1px;scrollbar-width:thin}.topic-v2{white-space:nowrap;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:8px 12px;cursor:pointer}.topic-v2.active{background:var(--accent2);border-color:#8b7ee8;color:#392b9b;font-weight:800}html.theme-dark .topic-v2.active{color:#c4b5fd}.parity-sort-v2{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px;max-width:240px}.tags{display:flex!important;flex-wrap:wrap!important;gap:6px!important;margin:12px 0!important;min-height:0!important}.tag{display:inline-flex!important;align-items:center!important;width:auto!important;font-size:.76rem!important;background:#eef2ff!important;color:#3730a3!important;border:1px solid #c7d2fe!important;border-radius:999px!important;padding:4px 8px!important;line-height:1.2!important}html.theme-dark .tag{background:rgba(91,75,219,.24)!important;color:#c4b5fd!important;border-color:rgba(167,139,250,.5)!important}.desc-v2{line-height:1.48;color:var(--text-soft);display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}.episode-card-v2{min-height:260px}.parity-sentinel{grid-column:1/-1;width:100%;border:1px dashed var(--line);border-radius:12px;background:var(--card-soft);color:var(--muted);padding:13px;cursor:pointer}.parity-empty{grid-column:1/-1}.parity-series-body{margin:.2rem 0 .9rem;padding-left:1.35rem}.parity-series-body li{padding:.28rem 0}.person-name-v2{display:block}.episode-title-v2{display:block;color:var(--muted);font-size:.8rem}.skip-ten-v2{min-width:48px}.series>summary .deep-share{margin-left:4px}.series>summary{align-items:center}.series-progress-summary-v2{margin-left:auto}.question-card .tags{margin-top:auto}.question-card .actions{margin-top:0}@media(max-width:700px){.controls{grid-template-columns:1fr!important}.parity-refresh-v2{padding:11px}.parity-sort-v2{width:100%;max-width:none}.status-row{align-items:stretch}.series-progress-summary-v2{flex-direction:column;align-items:flex-end;gap:1px}}';document.head.appendChild(style);
    const panel=$('.panel'),tabs=panel?.querySelector('.tabs');if(tabs&&!$('#parity-topics-v2')){const topics=document.createElement('div');topics.id='parity-topics-v2';topics.className='parity-topics-v2';tabs.insertAdjacentElement('afterend',topics)}
    if(panel&&!$('#ask-intro-v2')){const intro=document.createElement('p');intro.id='ask-intro-v2';intro.className='ask-intro-v2 hidden';panel.insertAdjacentElement('afterend',intro)}
    const statusRow=$('.status-row');if(statusRow&&!$('#parity-sort-v2')){const sort=document.createElement('select');sort.id='parity-sort-v2';sort.className='parity-sort-v2';statusRow.appendChild(sort)}
    const controls=$('.controls');if(controls&&!$('#parity-refresh-v2')){const button=document.createElement('button');button.id='parity-refresh-v2';button.type='button';button.className='parity-refresh-v2';button.textContent=text('Znovu načíst','Znovu načítať');controls.appendChild(button)}
    const playerControls=$('.player-controls');if(playerControls&&!$('#player-back10-v2')){const back=document.createElement('button');back.id='player-back10-v2';back.type='button';back.className='skip-ten-v2';back.textContent='−10';const forward=document.createElement('button');forward.id='player-forward10-v2';forward.type='button';forward.className='skip-ten-v2';forward.textContent='+10';const play=$('#player-play-v2');play?.insertAdjacentElement('beforebegin',back);play?.insertAdjacentElement('afterend',forward)}
    $('#parity-topics-v2')?.addEventListener('click',event=>{
      if(event.target.closest('.topic-v2[data-ask-ai-toggle]')){void askAiOpenDialog();return}
      const askFilter=event.target.closest('.topic-v2[data-ask-filter]');if(askFilter){
        askAiStopRanking();
        askUi.filter=askFilter.dataset.askFilter;
        if(askUi.query&&askUi.ready)askUi.ranked=askEngine().search(askUi.query,askUi.filter);
        askUi.visible=30;syncParityControls();renderAskResults();
        if(askAi.enabled&&askAi.installed&&askUi.query)void askAiRerank();
        return
      }
      const button=event.target.closest('.topic-v2[data-topic]');if(!button)return;
      const key=button.dataset.topic,focused=document.activeElement===button;
      if(state.view==='episodes'&&!event.detail?.restoreTopic)rememberEpisodeFilter(key);
      setActiveParityTopic(state.view,key);filterActive();
      if(state.view==='episodes'){
        const topics=$('#parity-topics-v2');topics.scrollLeft=0;
        if(focused)[...topics.querySelectorAll('[data-topic]')].find(item=>item.dataset.topic===key)?.focus({preventScroll:true});
      }
    });
    $('#parity-sort-v2')?.addEventListener('change',event=>{setParitySort(state.view,event.target.value);filterActive()});
    $('#parity-refresh-v2')?.addEventListener('click',refreshParityContent);$('#player-back10-v2')?.addEventListener('click',()=>seekParity(-10));$('#player-forward10-v2')?.addEventListener('click',()=>seekParity(10));
    document.addEventListener('toggle',event=>{const card=event.target.closest?.('#series-v2 .series[data-series-index]');if(card?.open)ensureParitySeriesBody(card)},true);
    window.addEventListener('vedatorlanguagechange',()=>{const refresh=$('#parity-refresh-v2');if(refresh)refresh.textContent=text('Znovu načíst','Znovu načítať');syncParityControls()});
    window.addEventListener('storage',event=>{if(event.key===PARITY_SORT_KEY){const prefs=readJson(PARITY_SORT_KEY,{});parityUi.episodeSort=prefs.episode||parityUi.episodeSort;parityUi.seriesSort=prefs.series||parityUi.seriesSort;filterActive()}else if(event.key===PROGRESS_KEY&&state.view==='episodes'&&['started','completed','unheard'].includes(parityUi.episodeSort)){loadUserData();renderEpisodes()}});
    installParityMediaSession();installParitySwipe();syncParityControls();
  }


  /* V2_PLAYLIST_PARITY_V1 */
  const playlistParity={installed:false,drag:null};
  function playlistProgressInfo(playlist){
    const refs=playlistRefs(playlist),items=refs.map((ref,index)=>({ref,index,info:itemInfo(ref),id:'ref:'+ref})).filter(item=>item.info),total=items.length;
    const collection=state.collectionProgress['playlist:'+playlist.id]||{},records=collection.items&&typeof collection.items==='object'?collection.items:{};
    const recordFor=item=>records[item.id]||{};
    const completed=items.filter(item=>recordFor(item).completed).length;
    const heard=items.filter(item=>{const record=recordFor(item);return record.completed||Number(record.percent)>0||Number(record.currentTime)>Number(record.start||item.info.start||0)+3}).length;
    const progressSum=items.reduce((sum,item)=>{const record=recordFor(item);return sum+(record.completed?100:Math.max(0,Math.min(100,Number(record.percent)||0)))},0);
    const percent=total?Math.round(progressSum/total):0;
    let resumeIndex=-1;
    if(collection.lastItemId){const last=items.findIndex(item=>item.id===collection.lastItemId);if(last>=0){if(!recordFor(items[last]).completed)resumeIndex=last;else if(last+1<items.length)resumeIndex=items.slice(last+1).findIndex(item=>!recordFor(item).completed)+last+1}}
    if(resumeIndex<0||resumeIndex>=items.length||recordFor(items[resumeIndex])?.completed)resumeIndex=items.findIndex(item=>!recordFor(item).completed&&Number(recordFor(item).currentTime)>Number(recordFor(item).start||item.info.start||0)+3);
    if(resumeIndex<0)resumeIndex=items.findIndex(item=>!recordFor(item).completed);
    if(resumeIndex<0)resumeIndex=0;
    const started=heard>0,finished=total>0&&completed===total;
    return {items,records,total,completed,heard,percent,resumeIndex,started,finished};
  }
  function playlistResumeLabel(info){if(info.finished)return text('Přehrát playlist znovu','Prehrať playlist znova');if(info.started)return text('Pokračovat v playlistu','Pokračovať v playliste');return text('Začít playlist','Začať playlist')}
  function playlistItemStatus(info,item){const record=info.records[item.id]||{};if(record.completed)return{symbol:'✓',kind:'done',label:text('Poslechnuto','Vypočuté'),percent:100};const percent=Math.max(0,Math.min(100,Number(record.percent)||0));if(percent>0||Number(record.currentTime)>Number(record.start||item.info.start||0)+3)return{symbol:'▶',kind:'progress',label:text('Rozposloucháno','Rozpočúvané'),percent};return{symbol:'',kind:'',label:'',percent:0}}
  function playlistResumeStart(playlist,context,index){const collection=state.collectionProgress['playlist:'+playlist.id]||{},item=context.items[index],record=collection.items?.[item?.id]||{};if(item&&!record.completed&&Number(record.currentTime)>Number(item.start||0)+1)return Number(record.currentTime);return Number(item?.start)||0}
  function renderPlaylists(){
    state.playlists=safePlaylists(readJson(PLAYLISTS_KEY,state.playlists));const box=$('#playlists-v2');
    window.MathJax?.typesetClear?.([box]);
    if(!state.playlists.length){box.innerHTML='<div class="playlist-toolbar"><strong>'+text('Moje playlisty','Moje playlisty')+'</strong><button class="playlist-add" type="button" aria-label="'+text('Nový playlist','Nový playlist')+'">+</button></div><div class="empty">'+text('Zatím nemáte žádný playlist.','Zatiaľ nemáte žiadny playlist.')+'</div>';return}
    box.innerHTML='<div class="playlist-toolbar"><strong>'+text('Moje playlisty','Moje playlisty')+'</strong><button class="playlist-add" type="button" aria-label="'+text('Nový playlist','Nový playlist')+'">+</button></div><div class="grid">'+state.playlists.map(playlist=>{
      const refs=playlistRefs(playlist),items=refs.map(itemInfo).filter(Boolean),progress=playlistProgressInfo(playlist),search=norm(playlist.name+' '+items.map(item=>item.title+' '+item.subtitle).join(' '));
      const stateClass=progress.finished?' complete':progress.started?' active':'';
      return '<details class="playlist-card searchable'+stateClass+'" data-id="'+esc(playlist.id)+'" data-search="'+esc(search)+'"><summary><span class="playlist-title">'+esc(playlist.name||'Playlist')+'</span><span class="playlist-count">'+items.length+' '+text('položek','položiek')+'</span><span class="playlist-actions"><button type="button" class="icon-button edit" title="'+text('Upravit','Upraviť')+'">✎</button><button type="button" class="icon-button share" title="'+text('Sdílet','Zdieľať')+'">🔗</button><button type="button" class="icon-button delete" title="'+text('Smazat','Zmazať')+'">🗑</button></span></summary>'+
        (progress.total?'<div class="playlist-progress-box-v2"><div class="playlist-progress-main-v2"><progress max="100" value="'+progress.percent+'"></progress><small>'+progress.completed+' / '+progress.total+' '+text('poslechnuto','vypočuté')+' · '+progress.percent+' %</small></div><button type="button" class="playlist-resume-v2" data-id="'+esc(playlist.id)+'" data-item-index="'+progress.resumeIndex+'">'+esc(playlistResumeLabel(progress))+'</button></div>':'')+
        '<ol class="playlist-items">'+(items.length?refs.map((ref,index)=>{const item=itemInfo(ref);if(!item)return'';const status=playlistItemStatus(progress,progress.items.find(x=>x.ref===ref)||{id:'ref:'+ref,info:item});return '<li class="playlist-item '+status.kind+'"><button type="button" class="playlist-open" data-item-index="'+index+'" data-ref="'+esc(ref)+'"><span class="playlist-item-status-v2" title="'+esc(status.label)+'">'+status.symbol+'</span><span class="playlist-item-copy-v2" style="--playlist-item-progress:'+status.percent+'%"><b>'+summaryMathHtml(item.title)+'</b><br><small>'+esc(item.subtitle)+'</small></span></button></li>'}).join(''):'<li class="empty">'+text('Playlist je prázdný.','Playlist je prázdny.')+'</li>')+'</ol></details>';
    }).join('')+'</div>';
    parityTypeset(box);
  }
  function refreshPlaylistProgress(){if(state.view==='playlists')renderPlaylists()}
  function enhancePlaylistEditorMobile(){
    const modal=$('#playlist-editor-v2'),box=modal?.querySelector('.modal-box'),columns=box?.querySelector('.editor-columns');if(!box||!columns)return;
    box.classList.add('playlist-editor-mobile-v2');let tabs=box.querySelector('.playlist-editor-work-tabs-v2');
    if(!tabs){tabs=document.createElement('div');tabs.className='playlist-editor-work-tabs-v2';tabs.innerHTML='<button type="button" data-editor-section="added"></button><button type="button" data-editor-section="add"></button>';columns.before(tabs)}
    const count=state.editor?.draft?.length||0,mode=state.editor?.mode==='q'?'q':'e';
    tabs.querySelector('[data-editor-section="added"]').textContent=text('Přidané','Pridané')+' ('+count+')';tabs.querySelector('[data-editor-section="add"]').textContent=mode==='q'?text('Přidat otázky','Pridať otázky'):text('Přidat epizody','Pridať epizódy');
    if(!box.dataset.editorSection)box.dataset.editorSection=count?'added':'add';tabs.querySelectorAll('button').forEach(button=>button.classList.toggle('active',button.dataset.editorSection===box.dataset.editorSection));
  }
  function playlistDragTarget(clientY,row){const rows=[...row.parentElement.querySelectorAll('.editor-row[data-ref]')].filter(candidate=>candidate!==row);let target=rows.length;for(let index=0;index<rows.length;index++){const rect=rows[index].getBoundingClientRect();if(clientY<rect.top+rect.height/2){target=index;break}}return target}
  function installPlaylistParity(){
    if(playlistParity.installed)return;playlistParity.installed=true;
    const style=document.createElement('style');style.dataset.v2PlaylistParity='1';style.textContent='.playlist-card.active>.playlist-title,.playlist-card.active summary .playlist-title{color:#d97706}.playlist-card.complete>.playlist-title,.playlist-card.complete summary .playlist-title{color:var(--ok)}.playlist-progress-box-v2{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:0 0 12px}.playlist-progress-main-v2{display:grid;gap:4px;color:var(--muted)}.playlist-progress-main-v2 progress{width:100%;height:7px;accent-color:var(--accent)}.playlist-resume-v2{border:0;border-radius:10px;background:var(--accent);color:#fff;padding:9px 12px;font-weight:800;cursor:pointer}.playlist-open{display:grid!important;grid-template-columns:1.2rem minmax(0,1fr);gap:7px;align-items:start}.playlist-item-status-v2{font-weight:900;color:var(--ok);padding-top:1px}.playlist-item.progress .playlist-item-status-v2{color:#d97706}.playlist-item-copy-v2{min-width:0}.playlist-item.progress .playlist-item-copy-v2 b{background:linear-gradient(90deg,var(--ok) 0 var(--playlist-item-progress),var(--ink) var(--playlist-item-progress) 100%);-webkit-background-clip:text;background-clip:text;color:transparent}.playlist-editor-work-tabs-v2{display:none}.editor-row.dragging-v2{opacity:.92;border-color:var(--accent);box-shadow:0 10px 30px rgba(0,0,0,.3)}@media(max-width:700px){.playlist-progress-box-v2{grid-template-columns:1fr}.playlist-resume-v2{width:100%}.playlist-editor-work-tabs-v2{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:0 0 10px}.playlist-editor-work-tabs-v2 button{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px;font-weight:800}.playlist-editor-work-tabs-v2 button.active{background:var(--accent2);border-color:var(--accent);color:var(--accent)}.playlist-editor-mobile-v2[data-editor-section="added"] .editor-columns>section:nth-child(2),.playlist-editor-mobile-v2[data-editor-section="add"] .editor-columns>section:nth-child(1){display:none}.playlist-editor-mobile-v2 .editor-columns{grid-template-columns:1fr}.playlist-editor-mobile-v2 .editor-move{position:relative;width:32px;height:34px;cursor:grab;touch-action:none}.playlist-editor-mobile-v2 .editor-move button{display:none}.playlist-editor-mobile-v2 .editor-move:before,.playlist-editor-mobile-v2 .editor-move:after{content:"";position:absolute;left:7px;width:18px;height:2px;background:var(--muted);border-radius:999px}.playlist-editor-mobile-v2 .editor-move:before{top:12px}.playlist-editor-mobile-v2 .editor-move:after{top:20px}}';document.head.appendChild(style);
    const modal=$('#playlist-editor-v2');if(modal){document.addEventListener('click',event=>{if(event.target.closest?.('.playlist-card .edit'))setTimeout(enhancePlaylistEditorMobile,0)});modal.addEventListener('input',()=>setTimeout(enhancePlaylistEditorMobile,0));modal.addEventListener('change',()=>setTimeout(enhancePlaylistEditorMobile,0));modal.addEventListener('click',event=>{const tab=event.target.closest('[data-editor-section]');if(tab){const box=modal.querySelector('.playlist-editor-mobile-v2');if(box){box.dataset.editorSection=tab.dataset.editorSection;enhancePlaylistEditorMobile()}return}});modal.addEventListener('pointerdown',event=>{const handle=event.target.closest('.editor-move'),row=handle?.closest('.editor-row[data-ref]');if(!row||!state.editor)return;if(event.pointerType==='mouse'&&event.button!==0)return;const rows=[...row.parentElement.querySelectorAll('.editor-row[data-ref]')],from=rows.indexOf(row);if(from<0)return;playlistParity.drag={ref:row.dataset.ref,from,row};row.classList.add('dragging-v2');try{handle.setPointerCapture(event.pointerId)}catch{}});window.addEventListener('pointerup',event=>{const drag=playlistParity.drag;if(!drag||!state.editor)return;playlistParity.drag=null;drag.row.classList.remove('dragging-v2');const target=playlistDragTarget(event.clientY,drag.row),draft=[...state.editor.draft],from=draft.indexOf(drag.ref);if(from<0)return;const [ref]=draft.splice(from,1);draft.splice(Math.max(0,Math.min(target,draft.length)),0,ref);state.editor.draft=draft;rerenderEditor();enhancePlaylistEditorMobile()})}
    document.addEventListener('click',event=>{const resume=event.target.closest('.playlist-resume-v2');if(!resume)return;event.preventDefault();const playlist=state.playlists.find(item=>String(item.id)===String(resume.dataset.id));if(!playlist)return;const index=Number(resume.dataset.itemIndex)||0,context=playlistContext(playlist,index),item=context.items[index];if(item)openPlayback(item.episode,{start:playlistResumeStart(playlist,context,index),context,itemRef:item.ref})});
    window.addEventListener('vedatorlanguagechange',()=>{refreshPlaylistProgress();enhancePlaylistEditorMobile()});
  }

  /* V2_MOBILE_DEEP_POLISH_V2 */
  const mobileHighlightWordChar=char=>/[a-z0-9]/.test(char||'');
  function mobileNormalizedTextWithMap(value){
    const textValue=String(value||'');let normalized='';const map=[];
    for(let i=0;i<textValue.length;i++){const part=norm(textValue[i]);normalized+=part;for(let j=0;j<part.length;j++)map.push(i)}
    return {textValue,normalized,map};
  }
  function mobileValidOccurrence(textValue,index,term){
    const before=textValue[index-1]||'',after=textValue[index+term.length]||'';
    if(mobileHighlightWordChar(before))return false;
    if(term.includes(' ')||term.length<=3)return !mobileHighlightWordChar(after);
    return true;
  }
  function mobileHighlightRanges(value,terms){
    const {textValue,normalized,map}=mobileNormalizedTextWithMap(value),ranges=[];
    for(const rawTerm of terms){
      const term=norm(rawTerm).trim();if(term.length<2)continue;let from=0;
      while(from<normalized.length){
        const index=normalized.indexOf(term,from);if(index<0)break;
        if(mobileValidOccurrence(normalized,index,term)){
          const start=map[index],end=(map[index+term.length-1]??start)+1;
          if(!ranges.some(range=>start<range.end&&end>range.start))ranges.push({start,end});
        }
        from=index+Math.max(1,term.length);
      }
    }
    return {textValue,ranges:ranges.sort((a,b)=>a.start-b.start)};
  }
  function mobileHighlightHtml(value,terms){
    return summaryMathHtml(repairMathText(value),plain=>{
    const {textValue,ranges}=mobileHighlightRanges(plain,terms);
    if(!ranges.length)return esc(textValue);
    let out='',position=0;
    for(const range of ranges){
      if(range.start>position)out+=esc(textValue.slice(position,range.start));
      out+='<mark class="vedator-match">'+esc(textValue.slice(range.start,range.end))+'</mark>';position=range.end;
    }
    if(position<textValue.length)out+=esc(textValue.slice(position));
    return out;
    });
  }
  /* V2_SEARCH_HIGHLIGHT_CONSISTENCY_V1 */
  function searchHighlightTerms(){
    const query=norm(state.query.trim());
    return query?[...new Set([query,...query.split(/\s+/)].filter(Boolean))].sort((a,b)=>b.length-a.length):[];
  }
  function searchHighlightRanges(value,terms){
    const {textValue,normalized,map}=mobileNormalizedTextWithMap(value),ranges=[];
    for(const rawTerm of terms){
      const term=norm(rawTerm).trim();if(!term)continue;let from=0;
      while(from<normalized.length){
        const index=normalized.indexOf(term,from);if(index<0)break;
        const start=map[index],end=(map[index+term.length-1]??start)+1;
        if(!ranges.some(range=>start<range.end&&end>range.start))ranges.push({start,end});
        from=index+Math.max(1,term.length);
      }
    }
    return {textValue,ranges:ranges.sort((a,b)=>a.start-b.start)};
  }
  function ensureSearchHighlightStyles(){
    if(document.querySelector('style[data-v2-search-highlight]'))return;
    const style=document.createElement('style');style.dataset.v2SearchHighlight='1';
    style.textContent='mark.vedator-match{background:#ffe66b!important;color:#171717!important;border-radius:.28em;padding:.02em .12em;box-decoration-break:clone;-webkit-box-decoration-break:clone}html[data-theme="dark"] mark.vedator-match{background:#8a6d00!important;color:#fff4b3!important}.question-search-excerpt{line-height:1.48;max-height:7.7em;overflow:hidden;margin:.4rem 0}.question-card:not(.open):has(.question-search-excerpt) .question-answer{display:none!important}.question-card.open .question-search-excerpt{display:none!important}.search-hit-v2{display:block;margin-top:4px;font-size:.76rem;line-height:1.35;color:var(--muted);font-weight:550;white-space:normal}.episode-search-hit-v2{margin:.15rem 0 .65rem}.playlist-title:has(.search-hit-v2){white-space:normal;overflow:visible;text-overflow:clip}';
    document.head.appendChild(style);
  }
  function clearSearchHighlights(root){
    if(!root)return;const parents=new Set();
    root.querySelectorAll('.search-hit-v2').forEach(node=>node.remove());
    root.querySelectorAll('mark.vedator-search-dom').forEach(mark=>{if(mark.parentNode)parents.add(mark.parentNode);mark.replaceWith(document.createTextNode(mark.textContent||''))});
    parents.forEach(parent=>parent.normalize?.());
    root.querySelectorAll('.search-match-expanded-v2').forEach(card=>card.classList.remove('search-match-expanded-v2')); // legacy cleanup
  }
  function searchHighlightHtml(value,terms=searchHighlightTerms()){
    return summaryMathHtml(value,plain=>{
    const {textValue,ranges}=searchHighlightRanges(plain,terms);if(!ranges.length)return esc(textValue);
    let out='',position=0;
    for(const range of ranges){
      if(range.start>position)out+=esc(textValue.slice(position,range.start));
      out+='<mark class="vedator-match">'+esc(textValue.slice(range.start,range.end))+'</mark>';position=range.end;
    }
    if(position<textValue.length)out+=esc(textValue.slice(position));return out;
    });
  }
  function searchExcerpt(value,terms){
    const raw=String(value||'').replace(/\s+/g,' ').trim();if(!raw)return'';
    const {ranges}=searchHighlightRanges(raw,terms);if(!ranges.length)return'';
    const first=ranges[0];let start=Math.max(0,first.start-70),end=Math.min(raw.length,first.end+150);
    while(start>0&&!/\s/.test(raw[start-1]))start--;while(end<raw.length&&!/\s/.test(raw[end]))end++;
    for(const match of raw.matchAll(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)){const stop=match.index+match[0].length;if(start>match.index&&start<stop)start=match.index;if(end>match.index&&end<stop)end=stop}
    return (start>0?'…':'')+raw.slice(start,end).trim()+(end<raw.length?'…':'');
  }
  function firstEpisodeSearchHit(episode,terms){
    if(!episode||!terms.length)return null;
    const current=contentLang(),cs=episode?.i18n?.cs||{},skCopy=episode?.i18n?.sk||{};
    const candidates=[
      {lang:'',title:episodeCopy(episode).title,description:episodeCopy(episode).description},
      {lang:current==='cs'?'':'CZ',title:cs.title,description:cs.description},
      {lang:current==='sk'?'':'SK',title:skCopy.title,description:skCopy.description},
      {lang:'',title:episode?.title,description:episode?.description}
    ],seen=new Set();
    for(const candidate of candidates){
      const key=String(candidate.title||'')+'\n'+String(candidate.description||'');if(seen.has(key))continue;seen.add(key);
      if(searchHighlightRanges(candidate.title,terms).ranges.length)return{lang:candidate.lang,text:String(candidate.title||'')};
      const excerpt=searchExcerpt(candidate.description,terms);if(excerpt)return{lang:candidate.lang,text:excerpt};
    }
    return null;
  }
  function ensureSearchFallback(card,terms){
    if(card.matches('.episode-card-v2')){
      if(card.querySelector('mark.vedator-match'))return;
      const episode=episodeByNumber(Number(card.dataset.episode)),hit=firstEpisodeSearchHit(episode,terms);if(!hit)return;
      const node=document.createElement('div');node.className='search-hit-v2 episode-search-hit-v2';
      node.innerHTML=(hit.lang?esc(hit.lang)+' · ':'')+searchHighlightHtml(hit.text,terms);
      (card.querySelector('.actions')||card.lastElementChild)?.before(node);return;
    }
    if(card.matches('.series')){
      const summary=card.querySelector(':scope>summary');if(!summary||summary.querySelector('mark.vedator-match'))return;
      const series=state.data?.series?.[Number(card.dataset.seriesIndex)];if(!series)return;
      for(const number of series.episodes||[]){
        const hit=firstEpisodeSearchHit(episodeByNumber(number),terms);if(!hit)continue;
        const node=document.createElement('small');node.className='search-hit-v2';
        node.innerHTML=esc(text('Díl','Diel')+' '+number)+(hit.lang?' · '+esc(hit.lang):'')+' · '+searchHighlightHtml(hit.text,terms);
        summary.querySelector('strong')?.appendChild(node);return;
      }
      return;
    }
    if(card.matches('.playlist-card')){
      const summary=card.querySelector(':scope>summary');if(!summary||summary.querySelector('mark.vedator-match'))return;
      const playlist=state.playlists.find(item=>String(item.id)===String(card.dataset.id));if(!playlist)return;
      for(const ref of playlistRefs(playlist)){
        const item=itemInfo(ref);if(!item)continue;
        const value=String(item.title||'')+' '+String(item.subtitle||'');if(!searchHighlightRanges(value,terms).ranges.length)continue;
        const shown=searchHighlightRanges(item.title,terms).ranges.length?item.title:item.subtitle;
        const node=document.createElement('small');node.className='search-hit-v2';node.innerHTML=searchHighlightHtml(shown,terms);
        summary.querySelector('.playlist-title')?.appendChild(node);return;
      }
    }
  }

  function applySearchHighlights(root){
    if(!root)return;clearSearchHighlights(root);
    const terms=searchHighlightTerms();if(!terms.length)return;ensureSearchHighlightStyles();
    const cards=[...root.querySelectorAll('.searchable')].filter(card=>!card.classList.contains('filtered-out'));
    for(const card of cards){
      const walker=document.createTreeWalker(card,NodeFilter.SHOW_TEXT,{acceptNode(node){
        const parent=node.parentElement;
        if(!parent||!node.nodeValue?.trim())return NodeFilter.FILTER_REJECT;
        if(parent.closest('mark.vedator-match,script,style,noscript,textarea,input,select,option,svg,mjx-container,.math-tex-v2,.actions,.listen-status,.episode-progress-v2,.series-progress-summary-v2,.series-progress-box-v2,.playlist-actions,.playlist-count,.episode-summary-slot-v2'))return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }});
      const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
      for(const node of nodes){
        const {textValue,ranges}=searchHighlightRanges(node.nodeValue,terms);if(!ranges.length)continue;
        const fragment=document.createDocumentFragment();let position=0;
        for(const range of ranges){
          if(range.start>position)fragment.append(document.createTextNode(textValue.slice(position,range.start)));
          const mark=document.createElement('mark');mark.className='vedator-match vedator-search-dom';mark.textContent=textValue.slice(range.start,range.end);fragment.append(mark);position=range.end;
        }
        if(position<textValue.length)fragment.append(document.createTextNode(textValue.slice(position)));
        node.replaceWith(fragment);
      }
      ensureSearchFallback(card,terms);
    }
  }

  function mobileQuestionHighlightTerms(topic){
    const query=norm(state.query.trim());
    if(query)return [...new Set([query,...query.split(/\s+/)].filter(term=>term.length>=2))].sort((a,b)=>b.length-a.length);
    return [];
  }
  highlightHtml=function(value,topic){return mobileHighlightHtml(value,mobileQuestionHighlightTerms(topic))};

  function mobileEpisodeHighlightTerms(){
    const query=state.query.trim();
    if(query){
      const variants=expandedEpisodeQuery(query);
      return [...new Set(variants.flatMap(value=>[value,...value.split(/\s+/)]).map(norm).filter(term=>term.length>=2))].sort((a,b)=>b.length-a.length);
    }
    return [];
  }
  function mobileEpisodeExcerpt(value,terms){
    const raw=String(value||'').replace(/\s+/g,' ').trim();if(!raw)return'';
    if(!terms.length)return shortParityDescription(raw);
    const activeSearch=Boolean(state.query.trim());
    const {ranges}=activeSearch?searchHighlightRanges(raw,terms):mobileHighlightRanges(raw,terms);
    if(!ranges.length)return shortParityDescription(raw);
    const first=ranges[0];let start=Math.max(0,first.start-115),end=Math.min(raw.length,Math.max(first.end+185,start+440));
    while(start>0&&!/\s/.test(raw[start-1]))start--;while(end<raw.length&&!/\s/.test(raw[end]))end++;
    return (start>0?'…':'')+raw.slice(start,end).trim()+(end<raw.length?'…':'');
  }
  cardEpisode=function(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number),terms=mobileEpisodeHighlightTerms(),description=mobileEpisodeExcerpt(copy.description,terms);
    return '<article class="card searchable episode-card-v2" data-episode="'+(Number(episode.number)||0)+'" data-search="'+esc(allEpisodeSearch(episode))+'">'+
      '<div class="meta">'+episodeDisplayLabel(episode)+' • '+esc(fmtDate(episode.date))+'</div><h2>'+mobileHighlightHtml(copy.title,terms)+'</h2>'+
      '<div class="listen-status '+(status?.kind||'')+'">'+(status?esc(status.label):'')+'</div>'+episodeProgressHtml(episode.number)+
      '<p class="desc-v2">'+mobileHighlightHtml(description,terms)+'</p>'+episodeTagHtml(episode)+episodeSummaryHtml(episode)+
      '<div class="actions"><button type="button" class="play" data-episode="'+(Number(episode.number)||0)+'" data-seconds="">'+esc(playLabel(episode.number))+'</button>'+
      (episode.link?'<a class="secondary" href="'+esc(episode.link)+'">'+text('Detail','Detail')+'</a>':'')+shareButton('episode',String(episode.number))+'</div></article>';
  };

  const mobileOriginalSyncPlayer=syncPlayer;
  syncPlayer=function(){
    mobileOriginalSyncPlayer();const n=playerNodes();
    if(state.current&&state.context?.type==='episodes')n.sub.textContent=state.context.label;
    if(state.current){n.download.removeAttribute('href');n.download.setAttribute('role','button');n.download.title=text('Stáhnout MP3','Stiahnuť MP3')}
  };
  const mobileOriginalSaveCollectionProgress=saveCollectionProgress;
  saveCollectionProgress=function(time,duration,completed){if(state.context?.type==='episodes')return;return mobileOriginalSaveCollectionProgress(time,duration,completed)};

  function mobileEpisodePlaybackContext(episode){
    const episodes=parityUi.episodeTopic==='all'&&!state.query.trim()?sortedParityEpisodes().slice().sort((a,b)=>compareEpisodeOrder(a,b)):sortedParityEpisodes();
    const items=episodes.map(item=>({id:'episode:'+item.number,episode:item,start:0,ref:epRef(item.number)}));
    const index=items.findIndex(item=>Number(item.episode.number)===Number(episode.number));if(index<0)return null;
    const topic=parityTopicSet('episodes')[parityUi.episodeTopic]||EPISODE_TOPICS.all;
    const label=state.query.trim()?text('Hledání','Hľadanie')+': '+state.query.trim():parityUi.episodeTopic!=='all'?text('Téma','Téma')+': '+parityControlLabel(topic):text('Epizody','Epizódy');
    return {type:'episodes',id:'episodes',label,items,index};
  }

  function mobileSafeMp3Filename(title){return (title||'vedatorsky-podcast').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()+'.mp3'}
  const mobileFormatMb=bytes=>((Number(bytes)||0)/1048576).toFixed(1).replace('.',',')+' MB';
  async function downloadCurrentMp3(){
    const current=state.current,n=playerNodes();if(!current||n.download.dataset.busy)return;const url=continuousActive()?await playbackUrl(current.episode):(n.audio.currentSrc||current.episode.enclosure);if(!url)return;
    n.download.dataset.busy='1';n.download.setAttribute('aria-disabled','true');n.download.textContent=text('Připravuji…','Pripravujem…');n.help.textContent=text('Připravuji stažení MP3…','Pripravujem stiahnutie MP3…');
    try{
      const response=await fetch(url,{mode:'cors',cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);
      const total=Number(response.headers.get('content-length'))||0,type=response.headers.get('content-type')||'audio/mpeg',reader=response.body?.getReader();let loaded=0,blob;
      if(reader){
        const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);loaded+=value.byteLength;if(total){const percent=Math.min(99,Math.floor(loaded/total*100));n.download.textContent=text('Stahuji ','Sťahujem ')+percent+' %';n.help.textContent=text('Staženo ','Stiahnuté ')+mobileFormatMb(loaded)+' '+text('z','z')+' '+mobileFormatMb(total)+'.'}else{n.download.textContent=text('Stahuji…','Sťahujem…');n.help.textContent=text('Staženo ','Stiahnuté ')+mobileFormatMb(loaded)+'.'}}
        blob=new Blob(chunks,{type});
      }else blob=await response.blob();
      n.download.textContent=text('Ukládám…','Ukladám…');const objectUrl=URL.createObjectURL(blob),link=document.createElement('a');link.href=objectUrl;link.download=mobileSafeMp3Filename(episodeCopy(current.episode).title);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);n.help.textContent=text('MP3 bylo staženo','MP3 bolo stiahnuté')+' ('+mobileFormatMb(blob.size)+').'
    }catch(error){console.warn('MP3 download failed',error);n.help.textContent=text('Stažení MP3 se nepodařilo. Zkontrolujte připojení a zkuste to znovu.','Stiahnutie MP3 sa nepodarilo. Skontrolujte pripojenie a skúste to znova.')}finally{delete n.download.dataset.busy;n.download.removeAttribute('aria-disabled');syncPlayer()}
  }

  document.addEventListener('click',event=>{
    const play=event.target.closest?.('.episode-card-v2 > .actions .play');if(!play)return;const episode=episodeByNumber(Number(play.dataset.episode));if(!episode)return;
    event.preventDefault();event.stopImmediatePropagation();const seconds=play.dataset.seconds===''?null:Number(play.dataset.seconds)||0;openPlayback(episode,{start:seconds,context:mobileEpisodePlaybackContext(episode),itemRef:play.dataset.ref||epRef(episode.number)});
  },true);
  $('#player-download-v2')?.addEventListener('click',event=>{event.preventDefault();downloadCurrentMp3()});
  $('#player-video-v2')?.addEventListener('click',toggleYoutubePlayback);
  $('#player-video-fullscreen-v2')?.addEventListener('click',toggleVideoFullscreen);
  $('#player-video-fullscreen-close-v2')?.addEventListener('click',()=>exitVideoFullscreen());
  $('#player-caption-toggle-v2')?.addEventListener('click',toggleCaptions);
  $('#player-caption-track-v2')?.addEventListener('change',event=>setEpisodeCaptionMode(event.target.value));
  $('#player-caption-reader-button-v2')?.addEventListener('click',enterCaptionReader);
  const captionReaderOverlay=$('#player-caption-reader-overlay-v2');
  captionReaderOverlay?.addEventListener('pointerdown',event=>{
    if(event.target.closest?.('#caption-reader-controls-v2,'+episodeReferenceSelector))return;
    if(event.isPrimary===false||event.button>0){clearCaptionReaderGesture(true);captionSuppressClickUntil=Date.now()+600;return}
    captionGesture={id:event.pointerId,x:event.clientX,y:event.clientY,at:Date.now(),moved:false,held:false};
    const rect=captionReaderOverlay.getBoundingClientRect(),part=rect.width?(event.clientX-rect.left)/rect.width:.5;
    try{captionReaderOverlay.setPointerCapture(event.pointerId)}catch(_){}
    if(!captionBookMode&&part>=1/3&&part<=2/3)captionHoldTimer=setTimeout(()=>{
      if(!captionGesture||captionGesture.moved)return;
      const gesture=captionGesture;
      gesture.held=true;gesture.resumeAfterHold=playbackIsPlaying();
      gesture.playbackKey=state.current?.key;gesture.playbackSequence=playbackSequence;
      clearTimeout(captionTapTimer);captionLastTap=null;
      if(gesture.resumeAfterHold)pausePlayback();
      syncCaptionReaderControls();showCaptionReaderFeedback(text('Pauza při podržení','Pauza pri podržaní'));
    },500);
  });
  captionReaderOverlay?.addEventListener('pointermove',event=>{
    const g=captionGesture;if(!g||g.id!==event.pointerId)return;
    if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>12){g.moved=true;clearTimeout(captionHoldTimer)}
  });
  captionReaderOverlay?.addEventListener('pointerup',event=>{
    const g=captionGesture;if(!g||g.id!==event.pointerId)return;
    clearTimeout(captionHoldTimer);captionGesture=null;
    finishCaptionReaderHold(g);
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    if(g.held||g.moved||Math.hypot(dx,dy)>12){captionSuppressClickUntil=Date.now()+600;clearTimeout(captionTapTimer);captionLastTap=null}
    if(captionBookMode&&!g.held&&Math.abs(dx)>=48&&Math.abs(dx)>Math.abs(dy)*1.4)turnCaptionBook(dx<0?1:-1);
  });
  captionReaderOverlay?.addEventListener('pointercancel',()=>{clearCaptionReaderGesture(true);captionSuppressClickUntil=Date.now()+600});
  captionReaderOverlay?.addEventListener('lostpointercapture',()=>{if(captionGesture){clearCaptionReaderGesture(true);captionSuppressClickUntil=Date.now()+600}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearCaptionReaderGesture()});
  window.addEventListener('blur',()=>clearCaptionReaderGesture());
  captionReaderOverlay?.addEventListener('contextmenu',event=>{if(!event.target.closest?.('#caption-reader-controls-v2'))event.preventDefault()});
  captionReaderOverlay?.addEventListener('click',event=>{
    if(event.target.closest?.('#caption-reader-controls-v2')||Date.now()<captionSuppressClickUntil)return;
    captionReaderTap(event.clientX,event.clientY,event.detail===0);
  });
  captionReaderOverlay?.addEventListener('dblclick',event=>{
    if(event.target.closest?.('#caption-reader-controls-v2')||Date.now()<captionSuppressClickUntil)return;
    event.preventDefault();exitCaptionReader();
  });
  $('#caption-reader-controls-v2')?.addEventListener('click',event=>{event.stopPropagation();clearTimeout(captionTapTimer);captionLastTap=null});
  $('#caption-reader-play-v2')?.addEventListener('click',toggleCaptionReaderPlayback);
  $('#caption-reader-back-v2')?.addEventListener('click',()=>captionBookMode?turnCaptionBook(-1):seekParity(-10));
  $('#caption-reader-forward-v2')?.addEventListener('click',()=>captionBookMode?turnCaptionBook(1):seekParity(10));
  $('#caption-reader-mode-v2')?.addEventListener('click',()=>setCaptionBookMode(!captionBookMode));
  $('#caption-book-smaller-v2')?.addEventListener('click',()=>changeCaptionBookSize(-.1));
  $('#caption-book-larger-v2')?.addEventListener('click',()=>changeCaptionBookSize(.1));
  $('#caption-reader-close-v2')?.addEventListener('click',()=>exitCaptionReader());
  captionReaderOverlay?.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();exitCaptionReader();return}
    if(event.key==='Tab'){
      setCaptionReaderControls(true);
      const controls=[...captionReaderOverlay.querySelectorAll('button,'+episodeReferenceSelector)].filter(b=>!b.hidden&&!b.disabled);
      if(event.shiftKey&&(event.target===controls[0]||event.target===captionReaderOverlay)){event.preventDefault();controls.at(-1)?.focus()}
      else if(!event.shiftKey&&(event.target===controls.at(-1)||event.target===captionReaderOverlay)){event.preventDefault();controls[0]?.focus()}
      return;
    }
    if(event.target!==captionReaderOverlay)return;
    if(['Enter',' '].includes(event.key)){event.preventDefault();captionReaderTap(0,0,true)}
    if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();const delta=event.key==='ArrowLeft'?-1:1;if(captionBookMode)turnCaptionBook(delta);else seekParity(delta*10)}
  });
  window.addEventListener('popstate',()=>{if(captionReaderActive&&captionReaderHistory)exitCaptionReader(true)});
  document.addEventListener('fullscreenchange',()=>{
    if(document.fullscreenElement===captionReaderOverlay)captionReaderWasFullscreen=true;
    else if(captionReaderWasFullscreen&&captionReaderActive)exitCaptionReader();
    layoutCaptionReader();
  });
  if(window.ResizeObserver&&captionReaderOverlay)new ResizeObserver(layoutCaptionReader).observe(captionReaderOverlay);
  window.addEventListener('resize',layoutCaptionReader);
  document.fonts?.ready.then(layoutCaptionReader);
  function advancePlaybackContext(){if(state.context&&state.context.index<state.context.items.length-1)navigateContext(1);else playbackAutoplayWanted=false}
  // One owner for native MP3 completion. Save the finished item before any
  // synchronous source switch; dubbed playback must drain its final sentence.
  function finishNativePlayback(){
    if(youtubeActive())return;
    saveProgress(true,true);syncPlayer();
    if(continuousActive()){playbackAutoplayWanted=false;return}
    const d=dubbing;if(d&&!d.video){d.finishedVideo=true;d.buffering=false;dubbingTick();return}
    advancePlaybackContext();
  }

  /* V2_FINAL_UI_FAQ_GUIDE_V1 */
  const finalFormatMb=bytes=>((Number(bytes)||0)/1048576).toFixed(1).replace('.',',')+' MB';
  let finalInstallPrompt=null;
  function finalIsStandalone(){return window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true}
  function finalInstallLabel(){return text('Instalovat','Inštalovať')}
  function finalSyncInstallButton(){const button=$('#install-v2');if(!button)return;button.textContent=finalInstallLabel();button.classList.toggle('hidden',finalIsStandalone())}
  async function finalInstallV2(){
    if(finalIsStandalone())return;
    if(finalInstallPrompt){const prompt=finalInstallPrompt;finalInstallPrompt=null;await prompt.prompt();try{await prompt.userChoice}catch{}finalSyncInstallButton();return}
    const ios=/iphone|ipad|ipod/i.test(navigator.userAgent||'');
    alert(ios?text('V Safari klepni na Sdílet a potom Přidat na plochu.','V Safari klepni na Zdieľať a potom Pridať na plochu.'):text('Pokud se instalační dialog neotevře, použij nabídku prohlížeče a zvol Nainstalovat aplikaci nebo Přidat na plochu.','Ak sa inštalačný dialóg neotvorí, použi ponuku prehliadača a zvoľ Nainštalovať aplikáciu alebo Pridať na plochu.'));
  }
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();finalInstallPrompt=event;finalSyncInstallButton()});
  window.addEventListener('appinstalled',()=>{finalInstallPrompt=null;finalSyncInstallButton()});

  function finalCollectionNorm(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/Hledání mimozemského života/gi,'Hľadanie mimozemského života').replace(/Rozhovory o vesmíru/gi,'Rozhovory o vesmíre').replace(/(?:Žiji|Žiju) vědu/gi,'Žijem vedu').replace(/Genetický speciál/gi,'Genetický špeciál').replace(/Vedátorský speciál/gi,'Vedátorský špeciál').replace(/Nobelovy ceny/gi,'Nobelove ceny').replace(/[^a-z0-9]+/g,' ').trim()}
  function finalCollectionRecord(ids){for(const id of ids){const record=state.collectionProgress[id];if(record&&typeof record==='object')return record}return null}
  function finalSeriesCollection(series){const names=[series?.name,...(Array.isArray(series?.legacyNames)?series.legacyNames:[]),seriesLabel(series)].filter(Boolean),ids=[...seriesCollectionKeys(series),...names.map(name=>'series:'+finalCollectionNorm(name))];return finalCollectionRecord([...new Set(ids)])}
  function finalSeriesItemRecord(collection,episode){if(!collection)return null;let absolute='';try{absolute=new URL(episode.enclosure,location.href).href}catch{}return collection.items?.['episode:'+episode.number]||collection.items?.['audio:'+absolute]||null}
  function finalHeard(record,start=0){return Boolean(record&&(record.completed||Number(record.percent)>0||Number(record.currentTime)>Number(record.start??start)+3))}
  function finalPercent(record,start=0){if(!record)return 0;if(record.completed)return 100;const direct=Number(record.percent);if(Number.isFinite(direct)&&direct>0)return Math.max(1,Math.min(99,Math.round(direct)));const duration=Number(record.duration)||0,current=Number(record.currentTime)||0,from=Number(record.start??start)||0;return duration>from?Math.max(1,Math.min(99,Math.round((current-from)/(duration-from)*100))):1}
  function finalClearCollectionNode(node){if(!node)return;node.classList.remove('v2-collection-progress-text','v2-collection-complete-text');node.style.removeProperty('--vedator-progress')}
  function finalApplyCollectionNode(node,record,start=0){finalClearCollectionNode(node);if(!finalHeard(record,start))return;if(record.completed){node.classList.add('v2-collection-complete-text');return}node.classList.add('v2-collection-progress-text');node.style.setProperty('--vedator-progress',finalPercent(record,start)+'%')}
  function finalSetCollectionTitle(title,items,recordFor){if(!title)return;title.classList.remove('v2-collection-title-active','v2-collection-title-complete');const heard=items.filter(item=>finalHeard(recordFor(item)));const complete=items.length>0&&items.every(item=>recordFor(item)?.completed);if(complete)title.classList.add('v2-collection-title-complete');else if(heard.length)title.classList.add('v2-collection-title-active')}
  function decorateLegacyCollectionsV2(){
    $$('#series-v2 .series[data-series-index]').forEach(card=>{const series=state.data?.series?.[Number(card.dataset.seriesIndex)];if(!series)return;const collection=finalSeriesCollection(series),items=(series.episodes||[]).map(number=>episodeByNumber(number)).filter(Boolean),recordFor=episode=>finalSeriesItemRecord(collection,episode);finalSetCollectionTitle(card.querySelector('summary strong'),items,recordFor);card.querySelectorAll('.series-item[data-item-index]').forEach(button=>{const episode=items[Number(button.dataset.itemIndex)];if(!episode)return;const copy=button.querySelector('span:last-child'),nodes=copy?.querySelectorAll('.person-name-v2,.episode-title-v2')||[];if(nodes.length)nodes.forEach(node=>finalApplyCollectionNode(node,recordFor(episode)));else finalApplyCollectionNode(copy,recordFor(episode))})});
    $$('#playlists-v2 .playlist-card[data-id]').forEach(card=>{const playlist=state.playlists.find(item=>String(item.id)===String(card.dataset.id));if(!playlist)return;const collection=state.collectionProgress['playlist:'+playlist.id]||null,refs=playlistRefs(playlist),recordFor=ref=>collection?.items?.['ref:'+ref]||null;finalSetCollectionTitle(card.querySelector('.playlist-title'),refs,recordFor);card.querySelectorAll('.playlist-open[data-ref]').forEach(button=>finalApplyCollectionNode(button.querySelector('b'),recordFor(button.dataset.ref),itemInfo(button.dataset.ref)?.start||0))});
  }
  const finalRenderSeries=renderSeries;renderSeries=function(...args){const result=finalRenderSeries(...args);queueMicrotask(decorateLegacyCollectionsV2);return result};
  const finalEnsureSeriesBody=ensureParitySeriesBody;ensureParitySeriesBody=function(...args){const result=finalEnsureSeriesBody(...args);queueMicrotask(decorateLegacyCollectionsV2);return result};
  const finalRenderPlaylists=renderPlaylists;renderPlaylists=function(...args){const result=finalRenderPlaylists(...args);queueMicrotask(decorateLegacyCollectionsV2);return result};
  const finalRefreshSeries=refreshSeriesProgress;refreshSeriesProgress=function(...args){const result=finalRefreshSeries(...args);queueMicrotask(decorateLegacyCollectionsV2);return result};
  const finalRefreshPlaylists=refreshPlaylistProgress;refreshPlaylistProgress=function(...args){const result=finalRefreshPlaylists(...args);queueMicrotask(decorateLegacyCollectionsV2);return result};
  document.addEventListener('toggle',()=>queueMicrotask(decorateLegacyCollectionsV2),true);
  window.addEventListener('vedatorlanguagechange',()=>{finalSyncInstallButton();queueMicrotask(decorateLegacyCollectionsV2)});
  function installFinalUiV2(){document.querySelector('#parity-refresh-v2')?.remove();$('#install-v2')?.addEventListener('click',finalInstallV2);finalSyncInstallButton();queueMicrotask(decorateLegacyCollectionsV2)}

  function createAskSearchEngine(){
    // Bundled from Berniocal/faq: synonyms.js, synonyms-extra.js, app-core.js.
    // An isolated map object keeps the FAQ engine out of the global namespace.
    const searchScope={};
'use strict';

/*
  Mapy významově stejných formulací pro vyhledávání Vedátoru.
  Vychází z opakujících se formulací v otázkách i neotázkách:
  lidová otázka -> odborný pojem v názvu nebo odpovědi.
*/
searchScope.VEDATOR_SEARCH_MAPS = {
  equivalents: [
    // --- Veličiny a číselné dotazy ---
    ['hmotnost', ['hmotnost','hmotnosti','hmotnostní','hmotnostny','hmotnosť','hmotnosti','váha','vaha','váží','vazi','vážit','vazit','váži','vazi','vážia','vazia','kg','kilogram','kilogramy','kilogramů','kilogramu','kilogramov','mass']],
    ['trvani', ['trvání','trvani','trvanie','doba','trvá','trva','trvají','trvaji','trvajú','trvaju','doba trvání','doba trvania','čas trvání','cas trvani','čas trvania','cas trvania','duration']],
    ['vzdalenost', ['vzdálenost','vzdalenost','vzdialenosť','vzdialenost','daleko','vzdálený','vzdaleny','vzdialený','vzdialeny','distance']],
    ['rychlost', ['rychlost','rýchlosť','rychlostí','rychlosti','rýchlosťou','rychle','rýchlo','speed','velocity']],
    ['vek', ['věk','vek','stáří','stari','starý','stary','stará','stara','staré','stare','vek člověka','vek cloveka','age']],
    ['velikost', ['velikost','veľkosť','velkost','velký','velky','velká','velka','velké','velke','rozměr','rozmer','rozměry','rozmery','rozměrech','rozmeroch','size','dimensions']],
    ['delka', ['délka','delka','dĺžka','dlzka','dlouhý','dlouhy','dlouhá','dlouha','dlhý','dlhy','length']],
    ['vyska', ['výška','vyska','výšce','vysce','vysoký','vysoky','vysoká','vysoka','height']],
    ['hloubka', ['hloubka','hĺbka','hlbka','hluboký','hluboky','hlboký','hlboky','depth']],
    ['sirka', ['šířka','sirka','šířce','sirce','široký','siroky','width']],
    ['plocha', ['plocha','rozloha','povrchová plocha','povrchova plocha','area']],
    ['objem', ['objem','objemu','litr','litry','litrů','litru','liter','litrov','volume']],
    ['teplota', ['teplota','teploty','teplotě','teplote','stupně','stupne','stupňů','stupnu','celsius','celsia','temperature']],
    ['pocet', ['počet','pocet','množství','mnozstvi','množstvo','mnozstvo','number','amount']],
    ['frekvence', ['frekvence','frekvencia','četnost','cetnost','často','casto','hertz','hz','frequency']],
    ['cena', ['cena','ceny','náklady','naklady','cost','price']],
    ['spotreba', ['spotřeba','spotreba','spotřebuje','spotrebuje','spotřebují','spotrebuju','consumption']],
    ['produkce', ['produkce','produkcia','produkovať','produkovat','produkuje','vyprodukuje','vyprodukují','vyprodukuju','production']],

    // --- Typ informace / význam otázky ---
    ['slozeni', ['složení','slozeni','zloženie','zlozenie','součást','soucast','součásti','soucasti','súčasť','sucast','část','cast','části','casti','častí','casti','složka','slozka','skládá','sklada','skladajú','skladaju','tvoří','tvori','obsahuje','komponenta','component','composition']],
    ['material', ['materiál','material','materiálu','materialu','vyrobený','vyrobeny','vyrobená','vyrobena','made of']],
    ['princip', ['princip','principem','mechanismus','mechanizmus','funguje','fungování','fungovani','fungovanie','pracuje','working principle']],
    ['ucel', ['účel','ucel','slouží','slouzi','slúži','sluzi','funkce','funkcia','využití','vyuziti','využitie','vyuzitie','použití','pouziti','purpose']],
    ['definice', ['definice','definícia','definicia','znamená','znamena','význam','vyznam','definition','meaning']],
    ['pricina', ['příčina','pricina','príčina','důvod','duvod','dôvod','zpusobuje','způsobuje','spôsobuje','cause','reason']],
    ['vznik', ['vznik','vzniká','vznika','vznikají','vznikaji','vznikajú','vznikaju','vytvoření','vytvoreni','formování','formovani','formation','origin process']],
    ['poloha', ['poloha','umístění','umisteni','umiestnenie','nachází','nachazi','nachádza','nachadza','location']],
    ['rozdil', ['rozdíl','rozdil','rozdiel','liší','lisi','líši','odlišnost','odlisnost','porovnání','porovnani','srovnání','srovnani','difference','comparison']],
    ['moznost', ['možnost','moznost','možné','mozne','lze','dokáže','dokaze','dokážu','dokazu','possible','possibility']],
    ['dusledek', ['důsledek','dusledek','dôsledok','následek','nasledek','následok','nasledok','consequence','result']],
    ['mereni', ['měření','mereni','meranie','změřit','zmerit','merať','merat','measurement']],
    ['vypocet', ['výpočet','vypocet','výpočet','spočítat','spocitat','vypočítat','vypocitat','počítať','pocitat','calculation']],
    ['nazev', ['název','nazev','názov','nazov','jmenuje','volá','vola','pojmenování','pojmenovani','name']],
    ['puvod', ['původ','puvod','pôvod','pochází','pochazi','pochádza','pochadza','origin']],
    ['vliv', ['vliv','vplyv','ovlivňuje','ovlivnuje','ovplyvňuje','ovplyvnuje','působí','pusobi','effect','influence']],
    ['metoda', ['metoda','způsob','zpusob','spôsob','sposob','postup','method','procedure']],

    // --- Odborné a jazykové ekvivalence ---
    ['cerna dira', ['černá díra','cerna dira','černé díry','cerne diry','černých děr','cernych der','čierna diera','cierna diera','čierne diery','cierne diery','black hole','black holes']],
    ['vesmir', ['vesmír','vesmir','kosmos','kozmos','universe','cosmos']],
    ['hvezda', ['hvězda','hvezda','hvězdy','hvezdy','hviezda','hviezdy','star','stars']],
    ['slunce', ['slunce','sluneční','slunecni','slnko','slnečný','slnecny','sun','solar']],
    ['mesic', ['měsíc','mesic','měsíční','mesicni','mesiac','mesačný','mesacny','moon','lunar']],
    ['zeme', ['země','zeme','zemský','zemsky','zem','earth','terrestrial']],
    ['casoprostor', ['časoprostor','casoprostor','časopriestor','casopriestor','spacetime']],
    ['umela inteligence', ['umělá inteligence','umela inteligence','umelá inteligencia','umela inteligencia','AI','artificial intelligence']],
    ['svetlo', ['světlo','svetlo','světelný','svetelny','svetelný','light']],
    ['foton', ['foton','fotony','fotonový','fotonovy','fotón','fotóny','photon','photons']],
    ['kvantum', ['kvantum','kvanta','kvantový','kvantovy','kvantová fyzika','kvantova fyzika','quantum']],
    ['gravitace', ['gravitace','gravitační','gravitacni','gravitácia','gravitacia','gravitačný','gravitacny','gravity']],
    ['relativita', ['relativita','relativistický','relativisticky','relativity']],
    ['elektromagneticke zareni', ['elektromagnetické záření','elektromagneticke zareni','elektromagnetické vlnění','elektromagneticke vlneni','elektromagnetické žiarenie','elektromagneticke ziarenie','electromagnetic radiation']],
    ['zareni', ['záření','zareni','žiarenie','ziarenie','radiation']],
    ['optika', ['optika','optický','opticky','optics']],
    ['vlna', ['vlna','vlny','vlnová','vlnova','vlnenie','vlnění','wave','waves']],
    ['energie', ['energie','energia','energy']],
    ['elektron', ['elektron','elektrony','elektrón','elektróny','electron','electrons']],
    ['proton', ['proton','protony','protón','protóny','protons']],
    ['neutron', ['neutron','neutrony','neutrón','neutróny','neutrons']],
    ['kvark', ['kvark','kvarky','quark','quarks']],
    ['atom', ['atom','atomy','atóm','atómy','atoms']],
    ['molekula', ['molekula','molekuly','molekulární','molekularni','molecule','molecules']],
    ['castice', ['částice','castice','častica','castica','particle','particles']],
    ['jadro', ['jádro','jadro','jaderný','jaderny','jadrový','jadrovy','nucleus','nuclear']],
    ['magnet', ['magnet','magnetický','magneticky','magnetic']],
    ['elektrina', ['elektřina','elektrina','elektrický','elektricky','electricity','electric']],
    ['zvuk', ['zvuk','zvukový','zvukovy','sound']],
    ['evoluce', ['evoluce','evoluční','evolucni','evolúcia','evolucia','evolution']],
    ['gen', ['gen','geny','genetický','geneticky','gene','genes','genetics']],
    ['dna', ['DNA','deoxyribonukleová kyselina','deoxyribonukleova kyselina']],
    ['bunka', ['buňka','bunka','buňky','bunky','cell','cells']],
    ['klima', ['klima','klimatický','klimaticky','klimatická změna','klimaticka zmena','climate']],
    ['sklenikovy efekt', ['skleníkový efekt','sklenikovy efekt','skleníkový plyn','sklenikovy plyn','greenhouse effect']],
    ['co2', ['CO2','oxid uhličitý','oxid uhlicity','carbon dioxide']],
    ['pocitac', ['počítač','pocitac','počítače','pocitace','computer','computers']],
    ['algoritmus', ['algoritmus','algoritmy','algorithm','algorithms']],
    ['neuronova sit', ['neuronová síť','neuronova sit','neurónová sieť','neuronova siet','neural network']],
    ['laser', ['laser','lasery','laserový','laserovy']],
    ['horizont udalosti', ['horizont událostí','horizont udalosti','horizont udalostí','event horizon']],
    ['singularita', ['singularita','singularity']],
    ['hawkingovo zareni', ['Hawkingovo záření','hawkingovo zareni','Hawkingovo žiarenie','hawking radiation']],
    ['galaxie', ['galaxie','galaxia','galaxy','galaxies']],
    ['planeta', ['planeta','planety','planetární','planetarni','planetárny','planetarny','planet','planets']],
    ['orbita', ['oběžná dráha','obezna draha','orbita','orbitální dráha','orbitalni draha','obežná dráha','orbit']],
    ['rychlost svetla', ['rychlost světla','rychlost svetla','rýchlosť svetla','speed of light']],
    ['velky tresk', ['velký třesk','velky tresk','veľký tresk','big bang']],
    ['temna hmota', ['temná hmota','temna hmota','tmavá hmota','tmava hmota','dark matter']],
    ['temna energie', ['temná energie','temna energie','tmavá energia','tmava energia','dark energy']],
    ['slunecni soustava', ['sluneční soustava','slunecni soustava','slnečná sústava','slnecna sustava','solar system']],
    ['mlecna draha', ['Mléčná dráha','mlecna draha','Mliečna cesta','mliecna cesta','Milky Way']],
    ['druzice', ['družice','druzice','satelit','satelity','satellite','satellites']],
    ['exoplaneta', ['exoplaneta','exoplanety','extrasolární planeta','extrasolarni planeta','exoplanet']]
  ],

  // Fráze se vyhodnocují především u dotazu. Díky nim se nemíchá např. "jak dlouho" s "jak dlouhý".
  queryPhrases: [
    ['hmotnost', ['kolik váží','kolik vazi','koľko váži','kolko vazi','jakou má hmotnost','jakou ma hmotnost','akú má hmotnosť','aku ma hmotnost','jaká je hmotnost','jaka je hmotnost']],
    ['trvani', ['jak dlouho','ako dlho','za jak dlouho','za ako dlho','jakou dobu','akú dobu','kolik času','kolko casu']],
    ['vzdalenost', ['jak daleko','ako ďaleko','ako daleko','v jaké vzdálenosti','v jake vzdalenosti','v akej vzdialenosti']],
    ['rychlost', ['jak rychle','ako rýchlo','ako rychlo','jakou rychlostí','jakou rychlosti','akou rýchlosťou','akou rychlostou']],
    ['vek', ['jak starý','jak stary','jak stará','jak stara','ako starý','ako stary','ako stará','ako stara','jaký má věk','jaky ma vek','aký má vek','aky ma vek']],
    ['velikost', ['jak velký','jak velky','jak velká','jak velka','jak velké','jak velke','ako veľký','ako velky','ako veľká','ako velka','jaké má rozměry','jake ma rozmery']],
    ['delka', ['jak dlouhý','jak dlouhy','jak dlouhá','jak dlouha','ako dlhý','ako dlhy','ako dlhá','ako dlha','jakou má délku','jakou ma delku','akú má dĺžku','aku ma dlzku']],
    ['vyska', ['jak vysoký','jak vysoky','jak vysoká','jak vysoka','ako vysoký','ako vysoky','ako vysoká','ako vysoka','jakou má výšku','jakou ma vysku']],
    ['hloubka', ['jak hluboký','jak hluboky','jak hluboká','jak hluboka','ako hlboký','ako hlboky','jaká je hloubka','jaka je hloubka']],
    ['sirka', ['jak široký','jak siroky','jak široká','jak siroka','ako široký','ako siroky','jakou má šířku','jakou ma sirku']],
    ['plocha', ['jak velkou plochu','jaká je plocha','jaka je plocha','jaká je rozloha','jaka je rozloha','aká je rozloha','aka je rozloha']],
    ['objem', ['jaký má objem','jaky ma objem','aký má objem','aky ma objem','kolik litrů','kolik litru','koľko litrov','kolko litrov']],
    ['teplota', ['jakou má teplotu','jakou ma teplotu','jaká je teplota','jaka je teplota','akú má teplotu','aku ma teplotu','aká je teplota','aka je teplota','kolik stupňů','kolik stupnu','koľko stupňov','kolko stupnov']],
    ['pocet', ['kolik je','koľko je','kolko je','kolik existuje','koľko existuje','kolko existuje','jaký je počet','jaky je pocet','aký je počet','aky je pocet']],
    ['frekvence', ['jak často','ako často','ako casto','s jakou frekvencí','s jakou frekvenci','s akou frekvenciou']],
    ['cena', ['kolik stojí','kolik stoji','koľko stojí','kolko stoji','jaká je cena','jaka je cena','aká je cena','aka je cena']],
    ['spotreba', ['kolik spotřebuje','kolik spotrebuje','koľko spotrebuje','jaká je spotřeba','jaka je spotreba','aká je spotreba','aka je spotreba']],
    ['produkce', ['kolik vyprodukuje','kolik vyrobí','kolik vyrobi','koľko vyprodukuje','koľko vyrobí','kolko vyrobi']],
    ['slozeni', ['z jakých částí','z jakych casti','z akých častí','z akych casti','z čeho se skládá','z ceho se sklada','z čoho sa skladá','z coho sa sklada','co obsahuje','čo obsahuje','co je součástí','co je soucasti','čo je súčasťou','co tvori','co tvoří']],
    ['material', ['z čeho je','z ceho je','z čoho je','z coho je','z jakého materiálu','z jakeho materialu','z akého materiálu','z akeho materialu','z čeho je vyroben','z ceho je vyroben']],
    ['princip', ['jak funguje','jak fungují','jak funguji','ako funguje','ako fungujú','ako funguju','na jakém principu','na jakem principu','na akom princípe','na akom principe']],
    ['ucel', ['k čemu slouží','k cemu slouzi','na co slouží','na co slouzi','na čo slúži','na co sluzi','k čemu se používá','k cemu se pouziva','na čo sa používa','na co sa pouziva']],
    ['definice', ['co je','co je to','čo je','co znamena','co znamená','čo znamená','co se rozumí','co se rozumi']],
    ['pricina', ['proč','prečo','z jakého důvodu','z jakeho duvodu','z akého dôvodu','z akeho dovodu','co způsobuje','co zpusobuje','čo spôsobuje','co je příčinou','co je pricinou']],
    ['vznik', ['jak vzniká','jak vznika','jak vznikají','jak vznikaji','ako vzniká','ako vznika','ako vznikajú','ako vznikaju','jak se vytvoří','jak se vytvori','ako sa vytvorí']],
    ['poloha', ['kde je','kde se nachází','kde se nachazi','kde sa nachádza','kde sa nachadza','kde leží','kde lezi']],
    ['rozdil', ['jaký je rozdíl','jaky je rozdil','aký je rozdiel','aky je rozdiel','rozdíl mezi','rozdil mezi','rozdiel medzi','v čem se liší','v cem se lisi','v čom sa líši','v com sa lisi']],
    ['moznost', ['je možné','je mozne','je možné aby','dá se','da se','dá sa','da sa','může','môže','moze','lze']],
    ['dusledek', ['co se stane','co se stane když','co se stane kdyz','co by se stalo','čo sa stane','co sa stane','co by sa stalo','jaký bude následek','jaky bude nasledek']],
    ['mereni', ['jak se měří','jak se meri','ako sa meria','jak změřit','jak zmerit','ako zmerať','ako zmerat']],
    ['vypocet', ['jak se počítá','jak se pocita','ako sa počíta','ako sa pocita','jak spočítat','jak spocitat','jak vypočítat','jak vypocitat']],
    ['nazev', ['jak se jmenuje','jak se to jmenuje','ako sa volá','ako sa vola','jaký je název','jaky je nazev','aký je názov','aky je nazov']],
    ['puvod', ['odkud pochází','odkud pochazi','odkiaľ pochádza','odkial pochadza','jaký má původ','jaky ma puvod','aký má pôvod','aky ma povod']],
    ['vliv', ['jak ovlivňuje','jak ovlivnuje','ako ovplyvňuje','ako ovplyvnuje','jaký má vliv','jaky ma vliv','aký má vplyv','aky ma vplyv']],
    ['metoda', ['jak se dá','jak se da','ako sa dá','ako sa da','jak lze','jak můžeme','jak muzeme','ako môžeme','ako mozeme']]
  ],

  // Příbuzné, ale ne totožné pojmy. Používají se až jako slabší fallback.
  semanticEdges: [
    ['foton','svetlo',.78],['foton','elektromagneticke zareni',.68],['foton','kvantum',.64],['foton','zareni',.62],['foton','energie',.50],['foton','vlna',.46],['foton','optika',.54],
    ['svetlo','optika',.78],['svetlo','elektromagneticke zareni',.72],['svetlo','vlna',.68],['svetlo','laser',.63],['svetlo','rychlost svetla',.58],
    ['cerna dira','gravitace',.86],['cerna dira','relativita',.82],['cerna dira','casoprostor',.80],['cerna dira','horizont udalosti',.94],['cerna dira','singularita',.91],['cerna dira','hawkingovo zareni',.82],['cerna dira','galaxie',.50],['cerna dira','hvezda',.56],
    ['gravitace','relativita',.79],['gravitace','casoprostor',.78],['gravitace','orbita',.68],['gravitace','planeta',.58],['gravitace','hvezda',.55],
    ['relativita','casoprostor',.88],['relativita','rychlost svetla',.72],
    ['kvantum','castice',.78],['kvantum','atom',.67],['kvantum','elektron',.68],['kvantum','foton',.64],['kvantum','vlna',.60],
    ['castice','elektron',.80],['castice','proton',.80],['castice','neutron',.80],['castice','kvark',.78],['castice','foton',.62],['castice','jadro',.55],
    ['atom','elektron',.80],['atom','proton',.73],['atom','neutron',.73],['atom','molekula',.72],['atom','jadro',.68],
    ['elektromagneticke zareni','zareni',.92],['elektromagneticke zareni','vlna',.82],['elektromagneticke zareni','svetlo',.72],
    ['vesmir','galaxie',.78],['vesmir','hvezda',.75],['vesmir','planeta',.70],['vesmir','velky tresk',.62],['vesmir','temna hmota',.58],['vesmir','temna energie',.58],
    ['galaxie','hvezda',.72],['planeta','orbita',.72],['planeta','hvezda',.58],['slunecni soustava','planeta',.82],['slunecni soustava','slunce',.84],['mlecna draha','galaxie',.95],['druzice','orbita',.68],['exoplaneta','planeta',.90],
    ['evoluce','gen',.68],['evoluce','dna',.60],['gen','dna',.88],['gen','bunka',.62],['dna','bunka',.66],
    ['klima','sklenikovy efekt',.78],['klima','co2',.70],['klima','teplota',.60],['sklenikovy efekt','co2',.80],
    ['umela inteligence','algoritmus',.80],['umela inteligence','neuronova sit',.78],['umela inteligence','pocitac',.62],['algoritmus','pocitac',.58],
    // blízké veličiny / formulace, které nejsou totožné
    ['velikost','delka',.72],['velikost','vyska',.66],['velikost','sirka',.66],['velikost','plocha',.48],['velikost','objem',.48],
    ['frekvence','trvani',.24],['pricina','vliv',.55],['slozeni','material',.78],['princip','metoda',.42]
  ]
};

'use strict';
/* Velké rozšíření odborných synonym, jazykových ekvivalentů a významů dotazů. */
(()=>{
  const M=searchScope.VEDATOR_SEARCH_MAPS;if(!M)return;
  const parseEq=text=>text.trim().split(/\n+/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')).map(line=>{const [key,forms='']=line.split('|');return[key.trim(),forms.split(';').map(x=>x.trim()).filter(Boolean)]});
  const parseEdges=text=>text.trim().split(/\n+/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')).map(line=>{const [a,b,w]=line.split('|');return[a.trim(),b.trim(),Number(w)]});

  M.equivalents.push(...parseEq(`
# mechanika a veličiny
zrychleni|zrychlení;zrýchlenie;akcelerace;acceleration
sila|síla;force
prace|práce;mechanická práce;mechanická práca;work
vykon|výkon;příkon;príkon;power
hybnost|hybnost;momentum
moment hybnosti|moment hybnosti;úhlová hybnost;angular momentum
tlak|tlak;pressure;pascal
hustota|hustota;měrná hmotnost;density
vztlak|vztlak;vztlaková síla;buoyancy
treni|tření;trenie;friction
pruznost|pružnost;elasticita;elasticity
setrvacnost|setrvačnost;zotrvačnosť;inertia
rotace|rotace;otáčení;rotácia;rotation
moment sily|moment síly;krouticí moment;točivý moment;torque
teziste|těžiště;ťažisko;centrum hmotnosti;center of mass
volny pad|volný pád;voľný pád;free fall
odpor prostredi|odpor prostředí;odpor vzduchu;aerodynamický odpor;drag;air resistance
terminalni rychlost|terminální rychlost;ustálená pádová rychlost;terminal velocity
kineticka energie|kinetická energie;pohybová energie;kinetic energy
potencialni energie|potenciální energie;polohová energie;potential energy
mechanicka energie|mechanická energie;mechanical energy
zakon zachovani energie|zákon zachování energie;zachování energie;conservation of energy
zakon zachovani hybnosti|zákon zachování hybnosti;zachování hybnosti;conservation of momentum

# kmity, vlny a optika
perioda|perioda;doba kmitu;period
kmitani|kmitání;oscilace;oscilácia;vibrace;oscillation
rezonance|rezonance;resonance
amplituda|amplituda;výchylka;amplitude
vlnova delka|vlnová délka;vlnová dĺžka;wavelength
interference|interference;skládání vln;interference vln
difrakce|difrakce;ohyb vln;ohyb světla;diffraction
polarizace|polarizace;polarizácia;polarization
odraz|odraz;reflexe;reflection
lom|lom;refrakce;refraction
index lomu|index lomu;refrakční index;refractive index
disperze|disperze;rozklad světla;dispersion
spektrum|spektrum;spektroskopie;spectrum;spectroscopy
doppleruv jev|Dopplerův jev;Dopplerov jev;doppler effect

# elektřina a magnetismus
elektricky proud|elektrický proud;elektrický prúd;proud;prúd;current;ampér
napeti|napětí;napätie;voltage;volt
odpor|elektrický odpor;odpor vodiče;rezistence;resistance;ohm
vodivost|vodivost;konduktivita;conductivity
elektricky naboj|elektrický náboj;náboj;charge;coulomb
elektricke pole|elektrické pole;electric field
magneticke pole|magnetické pole;magnetic field
elektromagnetismus|elektromagnetismus;elektromagnetizmus;electromagnetism
indukce|elektromagnetická indukce;indukce;indukcia;electromagnetic induction
kapacita|kapacita;elektrická kapacita;capacitance;farad
kondenzator|kondenzátor;capacitor
civka|cívka;induktor;inductor;coil
transformator|transformátor;transformer
stridavy proud|střídavý proud;striedavý prúd;AC;alternating current
stejnosmerny proud|stejnosměrný proud;jednosmerný prúd;DC;direct current

# moderní a jaderná fyzika
radioaktivita|radioaktivita;radioaktivní rozpad;radioactivity
izotop|izotop;isotope
polo cas|poločas rozpadu;half-life
jadrena stepeni|jaderné štěpení;jadrové štiepenie;nuclear fission;fission
jadrena fuze|jaderná fúze;jadrová fúzia;nuclear fusion;fusion
neutrino|neutrino;neutríno;neutrinos
antihmota|antihmota;antimatter
hmota|hmota;materie;matter
higgsuv boson|Higgsův boson;Higgsov bozón;Higgs boson
standardni model|standardní model;štandardný model;standard model
boson|boson;bozón;bosons
fermion|fermion;fermions
supervodivost|supravodivost;supervodivost;superconductivity
plazma|plazma;plasma
vakuum|vakuum;vacuum
entropie|entropie;entropy
termodynamika|termodynamika;thermodynamics
skupenske teplo|skupenské teplo;latent heat
fazovy prechod|fázový přechod;phase transition

# astronomie a kosmologie
supernova|supernova;výbuch supernovy
neutronova hvezda|neutronová hvězda;neutrónová hviezda;neutron star
bily trpaslik|bílý trpaslík;biely trpaslík;white dwarf
cerveny obr|červený obr;červený gigant;red giant
pulsar|pulsar;pulzar
kvazar|kvazar;quasar
kosmicke zareni|kosmické záření;kozmické žiarenie;cosmic rays;cosmic radiation
slunecni vitr|sluneční vítr;slnečný vietor;solar wind
polarni zare|polární záře;severní záře;aurora;aurora borealis
zatmeni|zatmění;zatmenie;eclipse
kometa|kometa;comet
asteroid|asteroid;planetka;minor planet
meteoroid|meteoroid;meteoroidy
meteor|meteor;padající hvězda;shooting star
meteorit|meteorit;meteorite
teleskop|teleskop;dalekohled;ďalekohľad;telescope
radioteleskop|radioteleskop;rádiový dalekohled;radio telescope
cerveny posuv|červený posuv;rudý posuv;redshift
gravitacni vlna|gravitační vlna;gravitačná vlna;gravitational wave
kosmologie|kosmologie;kozmológia;cosmology
astronomie|astronomie;astronómia;astronomy
astrofyzika|astrofyzika;astrophysics
svetelny rok|světelný rok;svetelný rok;light-year;light year
parsek|parsek;parsec

# Země, klima a energetika
atmosfera|atmosféra;ovzduší;atmosphere
pocasi|počasí;počasie;weather
klimaticka zmena|klimatická změna;klimatická zmena;climate change
globalni oteplovani|globální oteplování;globálne otepľovanie;global warming
ozon|ozon;ozón;ozonová vrstva;ozone
ocean|oceán;moře;more;sea;ocean
ledovec|ledovec;ľadovec;glacier
sopka|sopka;vulkán;volcano
zemetreseni|zemětřesení;zemetrasenie;earthquake
deskovatektonika|desková tektonika;tektonika desek;plate tectonics
geotermalni energie|geotermální energie;geotermálna energia;geothermal energy
fosilni paliva|fosilní paliva;fossil fuels
obnovitelne zdroje|obnovitelné zdroje;renewables;renewable energy
solarni energie|solární energie;sluneční energie;solar energy
vetrna energie|větrná energie;wind energy
jadrena energie|jaderná energie;jadrová energia;nuclear energy

# chemie
chemicky prvek|chemický prvek;prvek;prvok;element;chemical element
periodicka tabulka|periodická tabulka;periodická soustava;periodic table
chemicka vazba|chemická vazba;chemical bond
ion|ion;iont;ión;ions
kyselina|kyselina;acid
zasada|zásada;báze;base;alkali
ph|pH;kyselost;acidita;alkalita
oxidace|oxidace;oxidácia;oxidation
redukce|redukce;redukcia;reduction
redox|redox;redoxní reakce;oxidačně redukční
katalyzator|katalyzátor;catalyst
chemicka reakce|chemická reakce;reakce;reaction
roztok|roztok;solution
rozpoustedlo|rozpouštědlo;solvent
rozpustena latka|rozpuštěná látka;solute
koncentrace|koncentrace;molarita;concentration;molarity
vodik|vodík;hydrogen;H2
kyslik|kyslík;oxygen;O2
dusik|dusík;nitrogen;N2
uhlik|uhlík;carbon
voda|voda;H2O;water
metan|metan;methane;CH4

# biologie, genetika a medicína
rna|RNA;ribonukleová kyselina
chromozom|chromozom;chromosom;chromosome
genom|genom;genome
mutace|mutace;mutácia;mutation
prirodni vyber|přírodní výběr;přirozený výběr;natural selection
protein|protein;bílkovina;proteín
 enzyma|enzym;enzyme
mitochondrie|mitochondrie;mitochondria
ribozom|ribozom;ribosom;ribosome
bakterie|bakterie;baktérie;bacteria
virus|virus;viry;vírus;viruses
houba|houba;plíseň;fungus;fungi
imunita|imunita;imunitní systém;imunitný systém;immune system
vakcina|vakcína;očkování;očkovanie;vaccination;vaccine
protilatka|protilátka;antibody
hormon|hormon;hormone
mozek|mozek;mozog;brain
neuron|neuron;neurón;nerve cell
nervova soustava|nervová soustava;nervový systém;nervous system
krev|krev;krv;blood
srdce|srdce;heart
plice|plíce;pľúca;lungs
ledvina|ledvina;ledviny;oblička;kidney
jatra|játra;pečeň;liver
traveni|trávení;trávenie;digestion
metabolismus|metabolismus;metabolizmus;metabolism
spermie|spermie;spermatozoid;sperm cell
vajicko|vajíčko;oocyt;ovum;egg cell
oplodneni|oplodnění;fertilizace;fertilization
tehotenstvi|těhotenství;gravidita;pregnancy
plodnost|plodnost;fertilita;fertility
rakovina|rakovina;nádorové onemocnění;cancer
nador|nádor;tumor;tumour
infekce|infekce;infection
nemoc|nemoc;choroba;onemocnění;disease;illness
antibiotikum|antibiotikum;antibiotika;antibiotic
mikrobiom|mikrobiom;mikroflóra;microbiome
fotosynteza|fotosyntéza;photosynthesis
bunecne dychani|buněčné dýchání;cellular respiration
organismus|organismus;organizmus;organism
druh|biologický druh;species
ekosystem|ekosystém;ecosystem
spanek|spánek;spánok;sleep
vedomi|vědomí;vedomie;consciousness
pamet|paměť;pamäť;memory
stres|stres;stress
deprese|deprese;depresia;depression
uzkost|úzkost;anxiety
placebo|placebo;placebo efekt;placebo effect
bolest|bolest;pain
horecka|horečka;horúčka;fever
zanet|zánět;zápal;inflammation
prevence|prevence;prevencia;prevention
lecba|léčba;liečba;terapie;therapy;treatment
diagnoza|diagnóza;diagnosis
priznak|příznak;symptom

# technologie a AI
strojove uceni|strojové učení;machine learning;ML
hluboke uceni|hluboké učení;deep learning
generativni ai|generativní AI;generative AI
jazykovy model|jazykový model;velký jazykový model;LLM;large language model
robot|robot;robotika;robotics
internet|internet;internetová síť
web|web;WWW;world wide web;webová stránka
blockchain|blockchain;blokový řetězec
kvantovy pocitac|kvantový počítač;quantum computer;quantum computing
tranzistor|tranzistor;transistor
polovodic|polovodič;semiconductor
dioda|dioda;diode
baterie|baterie;akumulátor;battery
solarni clanek|solární článek;fotovoltaický článek;solar cell
fotovoltaika|fotovoltaika;fotovoltaický jev;photovoltaics;PV
fotoelektricky jev|fotoelektrický jev;photoelectric effect
senzor|senzor;čidlo;sensor
gps|GPS;globální polohový systém;Global Positioning System
raketa|raketa;nosná raketa;rocket;launch vehicle
kosmicka lod|kosmická loď;vesmírná loď;spacecraft;spaceship
sonda|sonda;kosmická sonda;space probe
dezinformace|dezinformace;misinformation;disinformation
konspirace|konspirace;konspirační teorie;conspiracy theory
socialni site|sociální sítě;sociálne siete;social media

# další typy významu dotazu
historie|historie;dějiny;history
objevitel|objevitel;vynálezce;discoverer;inventor
priklad|příklad;example
vyhoda|výhoda;benefit;advantage
nevyhoda|nevýhoda;drawback;disadvantage
riziko|riziko;nebezpečí;risk;danger
dukaz|důkaz;evidence;proof
pozorovani|pozorování;detekce;observation;detection
zdroj|zdroj;source
struktura|struktura;stavba;structure
funkce|funkce;role;function
`));

  M.queryPhrases.push(...parseEq(`
zrychleni|jaké má zrychlení;jak rychle zrychluje;ako rýchlo zrýchľuje
hustota|jakou má hustotu;jaká je hustota;aká je hustota
tlak|jaký je tlak;jaký tlak;aký je tlak
vykon|jaký má výkon;kolik má wattů;jaký je příkon
energie|kolik má energie;jaká je energie
elektricky proud|jaký teče proud;jak velký proud;kolik ampér
napeti|jaké je napětí;kolik voltů
odpor|jaký má odpor;kolik ohmů
perioda|jaká je perioda;jak dlouho trvá jeden kmit
vlnova delka|jaká je vlnová délka;jakou má vlnovou délku
koncentrace|jaká je koncentrace;kolik látky je v roztoku
ph|jaké má pH;jak je kyselé;jaká je kyselost
lecba|jak se léčí;ako sa lieči;jaká je léčba
prevence|jak tomu předejít;jak se tomu vyhnout;jak tomu zabránit
priznak|jaké jsou příznaky;jak se to projevuje;jaké má symptomy
diagnoza|jak se to pozná;jak se diagnostikuje;jak zjistit jestli
historie|kdy vznikl;kdy vznikla;kdy bylo objeveno;kdy byla objevena;od kdy existuje
objevitel|kdo objevil;kdo vynalezl;kdo přišel na;kto objavil
priklad|uveď příklad;jaký je příklad;například
vyhoda|jaké jsou výhody;v čem je výhoda
nevyhoda|jaké jsou nevýhody;v čem je nevýhoda
riziko|jaké je riziko;jak nebezpečné;je to nebezpečné
dukaz|jaký je důkaz;jak to víme;čím je to doloženo
pozorovani|jak to pozorovat;jak to vidět;jak se to sleduje;jak to detekovat
zdroj|odkud se bere;jaký je zdroj;z čeho pochází
struktura|jakou má strukturu;jak je uspořádaný;jak je stavěný
funkce|jakou má funkci;co dělá;jaká je jeho role
rychlost svetla|jak rychlé je světlo;jakou rychlost má světlo
svetelny rok|kolik je světelný rok;jak dlouhý je světelný rok
`));

  M.semanticEdges.push(...parseEdges(`
sila|zrychleni|0.75
sila|hmotnost|0.58
sila|prace|0.60
prace|energie|0.86
prace|vykon|0.76
vykon|energie|0.66
rotace|moment sily|0.72
rotace|moment hybnosti|0.72
volny pad|gravitace|0.86
volny pad|zrychleni|0.72
terminalni rychlost|odpor prostredi|0.84
kineticka energie|energie|0.92
potencialni energie|energie|0.92
mechanicka energie|kineticka energie|0.82
mechanicka energie|potencialni energie|0.82
kmitani|perioda|0.82
kmitani|frekvence|0.82
kmitani|amplituda|0.74
kmitani|rezonance|0.68
vlna|vlnova delka|0.84
vlna|frekvence|0.80
vlna|perioda|0.72
vlna|interference|0.70
vlna|difrakce|0.68
svetlo|interference|0.68
svetlo|difrakce|0.68
svetlo|polarizace|0.68
svetlo|odraz|0.64
svetlo|lom|0.70
lom|index lomu|0.90
svetlo|disperze|0.62
svetlo|spektrum|0.66
doppleruv jev|frekvence|0.72
doppleruv jev|vlna|0.76
elektricky proud|napeti|0.82
elektricky proud|odpor|0.78
napeti|odpor|0.70
elektricky naboj|elektricke pole|0.84
elektricky proud|magneticke pole|0.62
elektromagnetismus|elektricke pole|0.82
elektromagnetismus|magneticke pole|0.82
indukce|magneticke pole|0.86
indukce|elektricky proud|0.68
kondenzator|kapacita|0.92
civka|indukce|0.70
transformator|stridavy proud|0.86
radioaktivita|izotop|0.82
radioaktivita|polo cas|0.84
jadrena stepeni|jadro|0.82
jadrena fuze|jadro|0.80
jadrena fuze|hvezda|0.72
higgsuv boson|standardni model|0.86
supervodivost|kvantum|0.66
termodynamika|entropie|0.82
termodynamika|teplota|0.72
supernova|hvezda|0.90
supernova|neutronova hvezda|0.74
neutronova hvezda|pulsar|0.88
cerveny obr|hvezda|0.86
bily trpaslik|hvezda|0.86
kvazar|cerna dira|0.72
kosmicke zareni|zareni|0.82
slunecni vitr|slunce|0.86
polarni zare|slunecni vitr|0.76
polarni zare|magneticke pole|0.70
zatmeni|slunce|0.60
zatmeni|mesic|0.70
kometa|slunecni soustava|0.72
asteroid|slunecni soustava|0.72
meteor|meteoroid|0.84
meteorit|meteoroid|0.84
teleskop|astronomie|0.74
radioteleskop|teleskop|0.90
cerveny posuv|vesmir|0.70
cerveny posuv|doppleruv jev|0.62
gravitacni vlna|gravitace|0.84
gravitacni vlna|relativita|0.74
kosmologie|vesmir|0.88
astrofyzika|astronomie|0.86
svetelny rok|vzdalenost|0.90
parsek|vzdalenost|0.90
chemicky prvek|periodicka tabulka|0.90
chemicky prvek|atom|0.82
chemicka vazba|atom|0.76
ion|elektron|0.72
kyselina|ph|0.84
zasada|ph|0.84
oxidace|redukce|0.90
redox|oxidace|0.92
redox|redukce|0.92
katalyzator|chemicka reakce|0.84
roztok|rozpoustedlo|0.78
roztok|rozpustena latka|0.78
roztok|koncentrace|0.72
dna|rna|0.82
dna|chromozom|0.84
dna|genom|0.80
gen|chromozom|0.84
gen|mutace|0.78
evoluce|prirodni vyber|0.88
protein|gen|0.72
protein|enzyma|0.76
mitochondrie|bunka|0.82
ribozom|protein|0.72
bakterie|mikrobiom|0.72
virus|infekce|0.80
bakterie|infekce|0.74
imunita|vakcina|0.82
imunita|protilatka|0.86
mozek|neuron|0.86
neuron|nervova soustava|0.86
srdce|krev|0.78
traveni|metabolismus|0.68
spermie|vajicko|0.72
spermie|oplodneni|0.80
vajicko|oplodneni|0.82
oplodneni|tehotenstvi|0.80
plodnost|spermie|0.72
rakovina|nador|0.92
nemoc|diagnoza|0.68
nemoc|lecba|0.68
nemoc|priznak|0.70
infekce|zanet|0.66
antibiotikum|bakterie|0.82
fotosynteza|energie|0.58
fotosynteza|co2|0.60
atmosfera|pocasi|0.80
atmosfera|klima|0.74
klimaticka zmena|klima|0.94
globalni oteplovani|klimaticka zmena|0.90
globalni oteplovani|sklenikovy efekt|0.78
ozon|atmosfera|0.72
ocean|klima|0.68
ledovec|klimaticka zmena|0.72
deskovatektonika|zemetreseni|0.82
deskovatektonika|sopka|0.80
fosilni paliva|co2|0.72
obnovitelne zdroje|solarni energie|0.72
obnovitelne zdroje|vetrna energie|0.72
jadrena energie|jadrena stepeni|0.82
strojove uceni|umela inteligence|0.90
hluboke uceni|strojove uceni|0.92
neuronova sit|hluboke uceni|0.86
generativni ai|umela inteligence|0.90
jazykovy model|generativni ai|0.84
jazykovy model|umela inteligence|0.82
robot|umela inteligence|0.62
internet|web|0.82
kvantovy pocitac|kvantum|0.82
tranzistor|polovodic|0.88
dioda|polovodic|0.86
baterie|elektrina|0.64
solarni clanek|fotovoltaika|0.94
fotovoltaika|fotoelektricky jev|0.76
fotoelektricky jev|foton|0.82
gps|druzice|0.86
raketa|kosmicka lod|0.62
sonda|kosmicka lod|0.76
dezinformace|konspirace|0.64
socialni site|dezinformace|0.58
`));
})();

'use strict';

const MAPS = searchScope.VEDATOR_SEARCH_MAPS || {equivalents:[],queryPhrases:[],semanticEdges:[]};
const state = {index:[],df:new Map(),postings:new Map(),corpusSize:1,filter:'all',buildVersion:0,formTrigrams:new Map(),formCache:new Map()};

const norm = value => String(value??'')
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();

const STOP = new Set(norm(`
a aby aj ale anebo ani ano asi az bez bude budou byl byla byli bylo by bych bychom byste
co coz ci do ho i jak jako je jej jeho jejich jen jenom ji jich jim jimi jinak jiz k kam kde kdy kdo
ktera ktere ktery kterou kterym kterych jaky jaka jake jakou jakem jakeho jakych kolik ku ma maji mezi mi mit mne mnou muze na nad nam nami ne nebo nech neni nez nic
o od on ona oni ono pak po pod podle pokud pro proc proto pri pred pres se si sice svoji sve svuj
ta tak take tam ten tento te tim to toto tu ty u uz v vam vami ve velmi vy z za ze priblizne zhruba asi
a ako ano bez bude budu bol bola boli bolo byt som sme ste co ci ich im inak jej jeho len medzi
ma maju moct moze nie alebo podla pokial pre preco preto pri pred cez sa svoj svoje vo zo aky aka ake aku akou akom akeho ktory ktora ktore kolko približne priblizne
`).split(/\s+/).filter(Boolean));

const SUFFIXES = `
ovymi evymi ovych evych oveho eveho ovemu evemu ovami evami ovou evou
ami emi imi omi ach ech ich och iach iami atami enami
ovani anie enie enia eniu ujeji ujici ujuci
ujeme ujete ujem uje aju ali ala alo ate eti ity oti eni ena eno ily ila ilo ete ite
skymi ckymi skeho ckeho skemu ckemu skych ckych
nosti nostiach eho iho ymi imi omu ych ou em am ym im om um
ovy ova ove ovi ovu ev sk ck y i a e u o
`.trim().split(/\s+/).map(norm).filter(Boolean).sort((a,b)=>b.length-a.length);

function stem(word){
  let w=norm(word);
  if(w.length<5)return w;
  for(const s of SUFFIXES){
    if(w.endsWith(s) && w.length-s.length>=4){w=w.slice(0,-s.length);break;}
  }
  return w;
}

const alias=new Map();
const phraseAliases=[];
for(const [canonicalRaw,forms] of MAPS.equivalents){
  const canonical=norm(canonicalRaw);
  const all=[canonicalRaw,...forms];
  alias.set(canonical,canonical);
  alias.set(stem(canonical),canonical);
  for(const formRaw of all){
    const form=norm(formRaw);
    if(!form)continue;
    if(form.includes(' ')) phraseAliases.push([form,canonical]);
    else {
      alias.set(form,canonical);
      alias.set(stem(form),canonical);
    }
  }
}
phraseAliases.sort((a,b)=>b[0].length-a[0].length);

// V2_ASK_VERB_FAMILY_CANON_V1
// Konzervativní slovesná normalizace: rodiny se učí pouze z již schválených
// ekvivalentů (např. "změřit" -> "měření"), nikoli z libovolných slov v katalogu.
const askMorphNorm=value=>String(value??'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const ASK_VERB_INFINITIVE_ENDINGS=['ovat','ovať','nout','nuť','out','ať','at','iť','it','eť','et','ět','uť','ut'].sort((a,b)=>b.length-a.length);
const ASK_VERB_FORM_ENDINGS=[
  'ovali','ovaly','ovala','ovalo','oval',
  'ili','ily','ila','ilo','il',
  'eli','ely','ela','elo','el',
  'ali','aly','ala','alo','al',
  ...ASK_VERB_INFINITIVE_ENDINGS
].sort((a,b)=>b.length-a.length);
const ASK_VERB_PREFIXES=['pře','pre','roz','pro','vy','na','od','do','za','po','u','z','s'].sort((a,b)=>b.length-a.length);

function askVerbFamilyCores(value,{infinitiveOnly=false}={}){
  const word=askMorphNorm(value);
  if(!word||word.includes(' ')||word.length<5)return[];
  const endings=infinitiveOnly?ASK_VERB_INFINITIVE_ENDINGS:ASK_VERB_FORM_ENDINGS;
  let base='';
  for(const ending of endings){
    if(word.endsWith(ending)&&word.length-ending.length>=3){base=word.slice(0,-ending.length);break;}
  }
  if(!base)return[];
  const cores=new Set([base]);
  for(const prefix of ASK_VERB_PREFIXES){
    if(base.startsWith(prefix)&&base.length-prefix.length>=3)cores.add(base.slice(prefix.length));
  }
  return [...cores];
}

const askVerbFamilyBuckets=new Map();
for(const [canonicalRaw,forms] of MAPS.equivalents||[]){
  const canonical=norm(canonicalRaw);
  for(const formRaw of [canonicalRaw,...(forms||[])]){
    // Seedujeme jen skutečně česko/slovensky zapsané infinitivy.
    // Tím se např. anglické "orbit" omylem nepovažuje za sloveso.
    if(!/[^\x00-\x7F]/.test(String(formRaw)))continue;
    for(const core of askVerbFamilyCores(formRaw,{infinitiveOnly:true})){
      if(!askVerbFamilyBuckets.has(core))askVerbFamilyBuckets.set(core,new Set());
      askVerbFamilyBuckets.get(core).add(canonical);
    }
  }
}
const askVerbFamilyAlias=new Map();
for(const [core,canonicals] of askVerbFamilyBuckets){
  // Nejednoznačné kořeny raději úplně ignorujeme.
  if(canonicals.size===1)askVerbFamilyAlias.set(core,[...canonicals][0]);
}
function askVerbFamilyCanon(value){
  const matches=new Set();
  for(const core of askVerbFamilyCores(value)){
    const canonical=askVerbFamilyAlias.get(core);
    if(canonical)matches.add(canonical);
  }
  return matches.size===1?[...matches][0]:'';
}

const queryPhrases=[];
for(const [canonicalRaw,forms] of MAPS.queryPhrases){
  const canonical=norm(canonicalRaw);
  for(const formRaw of forms){
    const form=norm(formRaw);
    if(form)queryPhrases.push([form,canonical]);
  }
}
queryPhrases.sort((a,b)=>b[0].length-a[0].length);

const semanticGraph=new Map();
function addSemantic(a,b,w){
  a=canon(a);b=canon(b);
  if(!semanticGraph.has(a))semanticGraph.set(a,new Map());
  const m=semanticGraph.get(a);
  m.set(b,Math.max(m.get(b)||0,w));
}
for(const [a,b,w] of MAPS.semanticEdges){addSemantic(a,b,w);addSemantic(b,a,w*.94);}

function canon(value){
  const n=norm(value),exact=alias.get(n);
  if(exact)return exact;
  const verb=askVerbFamilyCanon(value);
  if(verb)return verb;
  return alias.get(stem(n))||stem(n);
}

// V2_ASK_WORD_FORM_SIMILARITY_V1
// Lehká morfologická vrstva pro tvary typu "meril" <-> "zmeril".
// Nepřepisuje stávající synonyma ani semantiku; jen přidává slabší signál pro významová slova.
const FORM_SIM_MIN=.72,FORM_SIM_WEIGHT=.84,FORM_SIM_LIMIT=12;
function formEligible(key){
  key=norm(key);
  return key.length>=5&&!key.includes(' ')&&!STOP.has(key)&&/^[a-z0-9]+$/.test(key);
}
function formTrigramSet(key){
  key=norm(key);const grams=new Set();
  for(let i=0;i<=key.length-3;i++)grams.add(key.slice(i,i+3));
  return grams;
}
function formDice(a,b){
  const A=formTrigramSet(a),B=formTrigramSet(b);
  if(!A.size||!B.size)return 0;
  let common=0;for(const g of A)if(B.has(g))common++;
  return 2*common/(A.size+B.size);
}
function rebuildFormIndex(df){
  const index=new Map();
  for(const key of df.keys()){
    if(!formEligible(key))continue;
    for(const gram of formTrigramSet(key)){
      if(!index.has(gram))index.set(gram,new Set());
      index.get(gram).add(key);
    }
  }
  state.formTrigrams=index;state.formCache=new Map();
}
function similarForms(key){
  key=canon(key);
  if(!formEligible(key))return[];
  if(state.formCache.has(key))return state.formCache.get(key);
  const candidates=new Set();
  for(const gram of formTrigramSet(key))for(const other of state.formTrigrams.get(gram)||[])candidates.add(other);
  const matches=[];
  for(const other of candidates){
    if(other===key||Math.abs(other.length-key.length)>3)continue;
    const similarity=formDice(key,other);
    if(similarity>=FORM_SIM_MIN)matches.push([other,similarity]);
  }
  matches.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const result=matches.slice(0,FORM_SIM_LIMIT);state.formCache.set(key,result);return result;
}

function hasPhrase(haystack,phrase){
  return (` ${haystack} `).includes(` ${phrase} `);
}

function extractTerms(text,{query=false}={}){
  const normalized=norm(text);
  if(!normalized)return[];
  const out=[],seen=new Set();
  const add=(key,label,kind='word')=>{
    key=canon(key);
    if(!key||seen.has(key))return;
    seen.add(key);out.push({key,label:label||key,kind});
  };

  // Nejprve víceslovné odborné ekvivalence.
  for(const [phrase,key] of phraseAliases){
    if(hasPhrase(normalized,phrase))add(key,phrase,'phrase');
  }

  // Potom význam otázky: „kolik váží“ = hmotnost, „jak dlouho“ = trvání atd.
  if(query){
    for(const [phrase,key] of queryPhrases){
      if(hasPhrase(normalized,phrase))add(key,phrase,'intent');
    }
  }

  const tokens=String(text??'').match(/[\p{L}\p{N}]+/gu)||[];
  for(const rawToken of tokens){
    const token=norm(rawToken);
    if(token.length<2||STOP.has(token))continue;
    const key=canon(rawToken);
    if(!key||STOP.has(key))continue;
    add(key,token,'word');
  }
  return out;
}

function parseTime(value){
  const p=String(value||'').match(/\d{1,2}:\d{2}(?::\d{2})?/)?.[0].split(':').map(Number);
  if(!p)return 0;
  return p.length===3?p[0]*3600+p[1]*60+p[2]:p[0]*60+p[1];
}

function flattenData(data){
  const items=[];
  for(const q of data.questions||[]){
    const cs=q.i18n?.cs||{title:q.title||'',points:Array.isArray(q.points)?q.points:[]};
    const sk=q.i18n?.sk||{title:q.title||'',points:Array.isArray(q.points)?q.points:[]};
    items.push({
      id:`q:${q.episode}:${q.order}`,type:'question',episode:Number(q.episode)||0,order:Number(q.order)||0,
      seconds:Number(q.seconds)||0,time:q.sourceTime||q.time||'',
      cs:{title:String(cs.title||q.title||''),points:Array.isArray(cs.points)?cs.points.map(String):[]},
      sk:{title:String(sk.title||q.title||''),points:Array.isArray(sk.points)?sk.points.map(String):[]}
    });
  }
  for(const [episode,languages] of Object.entries(data.nonquestions?.episodes||{})){
    const cs=Array.isArray(languages?.cs)?languages.cs:[];
    const sk=Array.isArray(languages?.sk)?languages.sk:[];
    const count=Math.max(cs.length,sk.length);
    for(let i=0;i<count;i++){
      const a=cs[i]||sk[i]||{},b=sk[i]||cs[i]||{};
      items.push({
        id:`n:${episode}:${i}`,type:'nonquestion',episode:Number(episode)||0,order:i,
        seconds:Number(a.seconds??b.seconds)||parseTime(a.time||b.time||'0:00'),
        time:a.sourceTime||a.time||b.sourceTime||b.time||'',
        cs:{title:String(a.title||b.title||''),points:Array.isArray(a.points)?a.points.map(String):[]},
        sk:{title:String(b.title||a.title||''),points:Array.isArray(b.points)?b.points.map(String):[]}
      });
    }
  }
  return items;
}

function makeIndexEntry(item,idx,df,postings,index){
  const title=[item.cs.title,item.sk.title].join(' ');
  const full=[item.cs.title,...item.cs.points,item.sk.title,...item.sk.points].join(' ');
  const titleTerms=extractTerms(title,{query:true});
  const bodyTerms=extractTerms(full);
  const byKey=new Map();
  for(const t of [...titleTerms,...bodyTerms])if(!byKey.has(t.key))byKey.set(t.key,t);
  const terms=[...byKey.values()];
  const termSet=new Set(terms.map(t=>t.key));
  const titleSet=new Set(titleTerms.map(t=>t.key));
  for(const key of termSet){
    df.set(key,(df.get(key)||0)+1);
    if(!postings.has(key))postings.set(key,[]);
    postings.get(key).push(idx);
  }
  const entry={item,title,full,normTitle:norm(title),normFull:norm(full),terms,termSet,titleSet};
  index[idx]=entry;
  return entry;
}
function installIndex(index,df,postings){
  state.index=index;state.df=df;state.postings=postings;state.corpusSize=Math.max(1,index.length);
  rebuildFormIndex(df);
  return state.index;
}
function buildIndex(items){
  const version=++state.buildVersion,df=new Map(),postings=new Map(),index=new Array(items.length);
  items.forEach((item,idx)=>makeIndexEntry(item,idx,df,postings,index));
  if(version!==state.buildVersion)return state.index;
  return installIndex(index,df,postings);
}
function buildIndexAsync(items,onProgress){
  const version=++state.buildVersion,total=items.length,df=new Map(),postings=new Map(),index=new Array(total);let position=0;
  if(onProgress)onProgress(0,total);
  return new Promise((resolve,reject)=>{
    const now=()=>typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();
    const step=()=>{
      try{
        if(version!==state.buildVersion){resolve(null);return}
        const started=now();let processed=0;
        while(position<total){
          makeIndexEntry(items[position],position,df,postings,index);position++;processed++;
          if(processed>=32||now()-started>=8)break;
        }
        if(onProgress)onProgress(total?Math.round(position/total*100):100,total);
        if(version!==state.buildVersion){resolve(null);return}
        if(position<total)setTimeout(step,0);else resolve(installIndex(index,df,postings));
      }catch(error){reject(error)}
    };
    setTimeout(step,0);
  });
}
function idf(key){
  const df=state.df.get(key)||0;
  return Math.max(1,Math.min(5.2,Math.log((state.corpusSize+1)/(df+1))+1));
}

const INTENT_IMPORTANCE=new Map([
  ['hmotnost',.95],['trvani',.92],['vzdalenost',.92],['rychlost',.92],['vek',.90],
  ['velikost',.90],['delka',.92],['vyska',.92],['hloubka',.92],['sirka',.92],['plocha',.90],['objem',.90],
  ['teplota',.92],['pocet',.88],['frekvence',.90],['cena',.90],['spotreba',.90],['produkce',.88],
  ['slozeni',.72],['material',.72],['princip',.72],['ucel',.66],['definice',.45],['pricina',.66],['vznik',.70],
  ['poloha',.66],['rozdil',.72],['moznost',.52],['dusledek',.64],['mereni',.68],['vypocet',.68],
  ['nazev',.55],['puvod',.62],['vliv',.68],['metoda',.62]
]);
function queryWeight(term){
  return idf(term.key)*(term.kind==='intent'?(INTENT_IMPORTANCE.get(term.key)??.70):1);
}

function queryCandidates(qTerms,qNorm){
  const ids=new Set();
  const keys=qTerms.map(t=>t.key);
  for(const key of keys){
    for(const id of state.postings.get(key)||[])ids.add(id);
    for(const [related] of semanticGraph.get(key)||[]){
      for(const id of state.postings.get(related)||[])ids.add(id);
    }
    for(const [related] of similarForms(key)){
      for(const id of state.postings.get(related)||[])ids.add(id);
    }
  }

  // Přesná fráze má absolutní prioritu, proto ji dohledáme i mimo postings.
  if(qNorm.length>=3){
    state.index.forEach((e,i)=>{
      if(e.normTitle.includes(qNorm)||e.normFull.includes(qNorm))ids.add(i);
    });
  }

  // U velmi krátkého/obecného dotazu raději zkontrolujeme vše.
  if(!ids.size || ids.size<8){
    for(let i=0;i<state.index.length;i++)ids.add(i);
  }
  return ids;
}

function formScore(qTerms,entry){
  let weighted=0,titleWeighted=0,total=0;const matches=[];
  for(const q of qTerms){
    const qw=queryWeight(q);total+=qw;
    if(q.kind!=='word'||entry.termSet.has(q.key))continue;
    let best=0,bestKey='',bestTitle=0;
    for(const [related,similarity] of similarForms(q.key)){
      if(!entry.termSet.has(related))continue;
      if(similarity>best){best=similarity;bestKey=related;}
      if(entry.titleSet.has(related)&&similarity>bestTitle)bestTitle=similarity;
    }
    if(best){
      weighted+=qw*best*FORM_SIM_WEIGHT;
      if(bestTitle)titleWeighted+=qw*bestTitle*FORM_SIM_WEIGHT;
      matches.push(`${q.label} ~ ${bestKey}`);
    }
  }
  return {score:total?weighted/total:0,titleScore:total?titleWeighted/total:0,matches};
}

function semanticScore(qTerms,entry){
  let weighted=0,total=0;const matches=[];
  for(const q of qTerms){
    const qw=queryWeight(q);total+=qw;
    if(entry.termSet.has(q.key))continue;
    let best=0,bestKey='';
    for(const [related,w] of semanticGraph.get(q.key)||[]){
      if(entry.termSet.has(related)&&w>best){best=w;bestKey=related;}
    }
    if(best){weighted+=qw*best;matches.push(`${q.label} → ${bestKey}`);}
  }
  return {score:total?weighted/total:0,matches};
}

// Quoted phrases act as hard constraints on adjacent words, not as synonyms.
// No quotes => the original search and ranking remain untouched.
// Quotes: adjacent words in the original order, with morphology and synonyms.
const ASK_QUOTE_EQUIVALENTS=[
  ['jadro','stred','centr','nitr'],
  ['zeme','zemi','zemekoul'],
  ['dira','diry','dire','dirou','diram','der','deru','deram']
];
function askQuotedPhrases(query){
  return [...String(query??'').matchAll(/"([^"]+)"|„([^“”]+)[“”]|“([^”]+)”/g)]
    .map(match=>norm(match[1]||match[2]||match[3]).split(' ').filter(Boolean))
    .filter(words=>words.length);
}
function askQuoteWordEquivalent(queryWord,textWord,memo){
  if(queryWord===textWord)return true;
  const id=queryWord+'\u0000'+textWord;
  if(memo.has(id))return memo.get(id);
  const a=canon(queryWord),b=canon(textWord);
  let matches=a===b;
  if(!matches&&!STOP.has(queryWord)&&!STOP.has(textWord)){
    matches=ASK_QUOTE_EQUIVALENTS.some(group=>group.includes(a)&&group.includes(b));
    if(!matches)matches=a.length>=3&&b.length>=3&&
      (semanticGraph.get(a)?.get(b)>=.84||semanticGraph.get(b)?.get(a)>=.84);
    if(!matches)matches=similarForms(a).some(([word,similarity])=>word===b&&similarity>=.80);
    // Permit conservative grammatical suffix variations, not loose substring matches.
    if(!matches&&a.length>=4&&b.length>=4){
      let prefix=0;
      while(prefix<Math.min(a.length,b.length)&&a[prefix]===b[prefix])prefix++;
      matches=prefix>=3&&a.length-prefix<=2&&b.length-prefix<=2;
    }
  }
  memo.set(id,matches);
  return matches;
}
function askMatchesAllQuotedPhrases(item,phrases,memo){
  if(!phrases.length)return true;
  const fields=[item.cs?.title,...(item.cs?.points||[]),item.sk?.title,...(item.sk?.points||[])];
  const tokens=fields.filter(Boolean).map(field=>norm(field).split(' ').filter(Boolean));
  return phrases.every(phrase=>tokens.some(words=>{
    if(words.length<phrase.length)return false;
    for(let offset=0;offset<=words.length-phrase.length;offset++){
      let matched=true;
      for(let i=0;i<phrase.length;i++){
        if(!askQuoteWordEquivalent(phrase[i],words[offset+i],memo)){matched=false;break;}
      }
      if(matched)return true;
    }
    return false;
  }));
}
function rank(query){
  const quotedPhrases=askQuotedPhrases(query);
  const qNorm=norm(query);
  if(!qNorm)return[];
  const qTerms=extractTerms(query,{query:true});
  if(!qTerms.length)return[];
  // Only quoted searches scan all entries; plain searches remain unchanged.
  const candidates=quotedPhrases.length?new Set(state.index.map((_,i)=>i)):queryCandidates(qTerms,qNorm);
  const quoteMemo=quotedPhrases.length?new Map():null;
  const qWeightTotal=qTerms.reduce((s,t)=>s+queryWeight(t),0)||1;
  const results=[];

  for(const idx of candidates){
    const entry=state.index[idx],item=entry.item;
    if(state.filter!=='all'&&item.type!==state.filter)continue;
    // Phrase must occur in one title or one bullet, not across bullet boundaries.
    if(quotedPhrases.length&&!askMatchesAllQuotedPhrases(item,quotedPhrases,quoteMemo))continue;

    const exactTitle=entry.normTitle.includes(qNorm);
    const exactAny=entry.normFull.includes(qNorm);
    let directWeight=0,titleWeight=0,directCount=0;
    const matched=[];
    for(const q of qTerms){
      const w=queryWeight(q);
      if(entry.termSet.has(q.key)){
        directWeight+=w;directCount++;matched.push(q.label);
        if(entry.titleSet.has(q.key))titleWeight+=w;
      }
    }
    const coverage=directWeight/qWeightTotal;
    const titleCoverage=titleWeight/qWeightTotal;
    const form=formScore(qTerms,entry);
    const semantic=semanticScore(qTerms,entry);
    const effectiveCoverage=Math.min(1,coverage+form.score);
    const effectiveTitleCoverage=Math.min(1,titleCoverage+form.titleScore);

    let tier=99,reason='';
    if(exactTitle){tier=0;reason='exact-title';}
    else if(exactAny){tier=1;reason='exact-any';}
    else if(effectiveCoverage>=.78){tier=2;reason='same-meaning';}
    else if(coverage>=.42 && directCount>=1){tier=3;reason='direct';}
    else if(form.score>=.42){tier=4;reason='similar-form';}
    else if(semantic.score>=.42){tier=5;reason='semantic';}
    else if(coverage>=.18 && directCount>=1){tier=6;reason='weak-direct';}
    else if(form.score>=.18){tier=7;reason='similar-form';}
    else if(semantic.score>=.20){tier=8;reason='distant-semantic';}
    // A synonym phrase can match without any literal keyword match.
    if(tier===99&&quotedPhrases.length){tier=5;reason='semantic';}
    if(tier===99)continue;

    let score=.68*effectiveCoverage+.20*effectiveTitleCoverage+.12*semantic.score;
    if(exactAny)score=Math.max(score,.86);
    if(exactTitle)score=Math.max(score,.97);
    if(reason==='same-meaning')score=Math.max(score,.72+.18*effectiveTitleCoverage);
    score=Math.min(1,score);
    results.push({entry,score,tier,reason,coverage,titleCoverage,effectiveCoverage,effectiveTitleCoverage,form,semantic,matchedDirect:[...new Set(matched)]});
  }

  return results.sort((a,b)=>
    a.tier-b.tier || b.score-a.score || b.titleCoverage-a.titleCoverage ||
    b.coverage-a.coverage || b.entry.item.episode-a.entry.item.episode || a.entry.item.order-b.entry.item.order
  );
}

// Same highlighting terms as Berniocal/faq/highlight.js, rendered as escaped HTML.
const formsByKey=new Map();
for(const [canonicalRaw,forms] of MAPS.equivalents||[]){
  const key=canon(canonicalRaw);
  if(!formsByKey.has(key))formsByKey.set(key,new Set());
  const values=formsByKey.get(key);values.add(String(canonicalRaw));
  for(const form of forms||[])values.add(String(form));
}
function highlightKeys(query,result){
  const keys=new Set(),tokens=new Set(),qTerms=extractTerms(query,{query:true});
  for(const q of qTerms){
    if(result.entry.termSet.has(q.key))keys.add(q.key);
    for(const [related] of similarForms(q.key))if(result.entry.termSet.has(related))keys.add(related);
    for(const [related] of semanticGraph.get(q.key)||[])if(result.entry.termSet.has(related))keys.add(related);
  }
  const addToken=token=>{const n=norm(token);if(!n||n.length<2)return;tokens.add(canon(n));tokens.add(n)};
  for(const key of keys){
    addToken(key);
    for(const form of formsByKey.get(key)||[key])for(const token of String(form).match(/[\p{L}\p{N}]+/gu)||[])addToken(token);
  }
  for(const q of qTerms)addToken(q.label);
  // A quoted phrase may match a neighboring synonym or inflected word.
  // Highlight exactly those matching words, without changing normal queries.
  tokens.quotedPhrases=askQuotedPhrases(query);
  return tokens;
}
function highlightText(value,keys){
  const raw=String(value??'');let out='',position=0;
  const quotes=keys.quotedPhrases||[];
  const words=[...raw.matchAll(/[\p{L}\p{N}]+/gu)];
  const quotedIndices=new Set();
  if(quotes.length&&words.length){
    const normalized=words.map(match=>norm(match[0])),memo=new Map();
    for(const phrase of quotes){
      for(let offset=0;offset+phrase.length<=normalized.length;offset++){
        let matched=true;
        for(let i=0;i<phrase.length;i++){
          if(!askQuoteWordEquivalent(phrase[i],normalized[offset+i],memo)){
            matched=false;break;
          }
        }
        if(matched)for(let i=0;i<phrase.length;i++)quotedIndices.add(offset+i);
      }
    }
  }
  for(let i=0;i<words.length;i++){
    const match=words[i],token=match[0];
    if(token.length<2||!(quotedIndices.has(i)||keys.has(canon(token))||keys.has(norm(token))))continue;
    const at=match.index;
    out+=esc(raw.slice(position,at))+'<mark class="vedator-match ask-search-hit">'+esc(token)+'</mark>';
    position=at+token.length;
  }
  return out+esc(raw.slice(position));
}
return {load(data){state.items=flattenData(data);state.index=buildIndex(state.items)},loadAsync(data,onProgress){state.items=flattenData(data);return buildIndexAsync(state.items,onProgress)},search(query,filter='all'){state.filter=filter;return rank(query)},highlightKeys,highlightText};
  }



  /* ASK_LOCAL_AI_V1 – optional small on-device semantic re-ranking only.
     Existing Ask engine remains authoritative; no generative AI or API. */
  const ASK_AI_MODEL='Xenova/multilingual-e5-small';
  const ASK_AI_RERANK_LIMIT=30;
  const ASK_AI_ENABLED_KEY='vedator-ask-ai-enabled-v1';
  const ASK_AI_CACHE_NAMES=['transformers-cache','vedator-ai-model-v1'];
  const askAi={enabled:false,installed:false,busy:false,extractor:null,library:null,loading:null,sequence:0,dialog:null,progress:0,checked:false,lastError:''};
  function askAiModelFile(request){
    let url=String(request?.url||request||'').toLowerCase();
    try{url=decodeURIComponent(url)}catch{}
    return url.includes('/xenova/multilingual-e5-small/');
  }
  function askAiWeightFile(request){return askAiModelFile(request)&&/\/onnx\/model_(?:quantized|int8|uint8|q8)\.onnx(?:[?#]|$)/.test(String(request.url).toLowerCase())}
  async function askAiCached(){
    if(!('caches' in window))return false;
    const names=await caches.keys(),files=[];
    for(const name of ASK_AI_CACHE_NAMES){
      if(!names.includes(name))continue;
      const cache=await caches.open(name);files.push(...(await cache.keys()).filter(askAiModelFile));
    }
    // A cached weight file alone is not a complete installation. Tokenizer and
    // configuration must survive reopening too; never silently re-download them.
    return files.some(askAiWeightFile)&&['config.json','tokenizer.json','tokenizer_config.json'].every(file=>
      files.some(request=>{try{return new URL(request.url).pathname.endsWith('/'+file)}catch{return false}}));
  }
  function askAiSaveEnabled(value){
    askAi.enabled=Boolean(value&&askAi.installed);
    try{localStorage.setItem(ASK_AI_ENABLED_KEY,askAi.enabled?'1':'0')}catch{}
    if(state.view==='ask')syncParityControls();
  }
  function askAiStatus(value,processed=null,total=ASK_AI_RERANK_LIMIT){
    const node=$('#ask-ai-running-v2');if(!node)return;
    const label=$('#ask-ai-progress-label-v2'),track=$('#ask-ai-progress-track-v2'),fill=$('#ask-ai-progress-fill-v2');
    if(label)label.textContent=value||'';
    node.classList.toggle('hidden',!value);
    const active=Boolean(value)&&Number.isFinite(processed)&&total>0;
    if(track){
      track.classList.toggle('hidden',!active);
      if(active){
        const percent=Math.max(0,Math.min(100,Math.round(processed/total*100)));
        track.setAttribute('aria-valuenow',String(percent));
        if(fill)fill.style.width=percent+'%';
      }
    }
  }
  function askAiStopRanking(){
    askAi.sequence++;askAiStatus('');
  }
  function askAiBaseResults(){
    if(!askUi.ready)return;
    askAiStopRanking();
    askUi.ranked=askUi.query?askEngine().search(askUi.query,askUi.filter):[];
    if(state.view==='ask')renderAskResults();
  }
  function askAiStyle(){
    if(document.querySelector('style[data-ask-local-ai]'))return;
    const style=document.createElement('style');style.dataset.askLocalAi='1';
    style.textContent='.ask-ai-toggle-v2{font-weight:850}.ask-ai-toggle-v2.active{background:var(--accent)!important;color:#fff!important;border-color:var(--accent)!important}.ask-ai-backdrop-v2{position:fixed;inset:0;z-index:16000;display:flex;justify-content:center;align-items:center;padding:16px;background:rgba(3,7,18,.72)}.ask-ai-panel-v2{width:min(440px,100%);border:1px solid var(--line);border-radius:18px;padding:20px;background:var(--card);color:var(--ink);box-shadow:var(--shadow-strong);max-height:90dvh;overflow:auto}.ask-ai-panel-v2 h2{font-size:1.22rem;margin:0 0 10px}.ask-ai-panel-v2 p{margin:8px 0 14px;line-height:1.5}.ask-ai-actions-v2{display:flex;flex-wrap:wrap;gap:8px}.ask-ai-actions-v2 button{border:1px solid var(--line);border-radius:11px;padding:10px 12px;min-height:42px;background:var(--raised);color:var(--ink);font:inherit;font-weight:750;cursor:pointer;flex:1 1 120px}.ask-ai-actions-v2 button.primary{background:var(--accent);color:white;border-color:var(--accent)}.ask-ai-actions-v2 button.danger{color:var(--danger)}.ask-ai-actions-v2 button:disabled{opacity:.5}.ask-ai-panel-v2 progress{width:100%;height:10px;accent-color:var(--accent)}#ask-ai-dialog-status-v2{font-size:.86rem;color:var(--muted);overflow-wrap:anywhere}#ask-ai-running-v2{padding:12px 14px;margin:8px 1px 14px;color:var(--ink);font-size:.88rem;border:1px solid var(--accent);background:var(--accent2);border-radius:12px}#ask-ai-progress-label-v2{display:block;line-height:1.5;font-weight:700}#ask-ai-progress-track-v2{display:block;height:9px;margin-top:10px;background:var(--line);border-radius:999px;overflow:hidden}#ask-ai-progress-track-v2.hidden{display:none!important}#ask-ai-progress-fill-v2{display:block;width:0;height:100%;background:var(--accent);border-radius:999px;transition:width .15s ease}';
    document.head.append(style);
  }
  function askAiDialog(){
    if(askAi.dialog)return askAi.dialog;
    askAiStyle();
    const overlay=document.createElement('div');overlay.className='ask-ai-backdrop-v2 hidden';
    overlay.setAttribute('role','presentation');
    overlay.innerHTML='<section class="ask-ai-panel-v2" role="dialog" aria-modal="true" aria-labelledby="ask-ai-dialog-title-v2"><h2 id="ask-ai-dialog-title-v2"></h2><p id="ask-ai-dialog-desc-v2"></p><progress id="ask-ai-dialog-progress-v2" max="100" value="0" class="hidden"></progress><p id="ask-ai-dialog-status-v2" role="status" aria-live="polite"></p><div class="ask-ai-actions-v2" id="ask-ai-dialog-actions-v2"></div></section>';
    document.body.append(overlay);
    overlay.addEventListener('click',event=>{if(event.target===overlay&&!askAi.busy)askAiCloseDialog()});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!overlay.classList.contains('hidden')&&!askAi.busy)askAiCloseDialog()});
    askAi.dialog=overlay;return overlay;
  }
  function askAiCloseDialog(){
    if(!askAi.dialog||askAi.busy)return;
    askAi.dialog.classList.add('hidden');
  }
  function askAiDialogMessage(value){
    const target=$('#ask-ai-dialog-status-v2');if(target)target.textContent=value||'';
  }
  function askAiDialogAction(label,fn,variant=''){
    const button=document.createElement('button');button.type='button';button.textContent=label;
    if(variant)button.classList.add(variant);
    button.addEventListener('click',fn);return button;
  }
  async function askAiOpenDialog(){
    const overlay=askAiDialog();
    overlay.classList.remove('hidden');
    const title=$('#ask-ai-dialog-title-v2'),desc=$('#ask-ai-dialog-desc-v2'),actions=$('#ask-ai-dialog-actions-v2');
    title.textContent=text('AI – chytré vyhledávání','AI – inteligentné vyhľadávanie');
    desc.textContent=text('Malá AI (přibližně 140 MB + databáze pasáží) hledá podle významu v popiscích, kapitolách, otázkách a dostupných titulcích. Zpracovává pouze dotaz, nikoli celý archiv. Negeneruje vlastní odpovědi. Model se stahuje pouze na vyžádání.',
      'Malá AI (približne 140 MB + databáza pasáží) hľadá podľa významu v popisoch, kapitolách, otázkach a dostupných titulkoch. Spracúva iba dotaz, nie celý archív. Nevytvára vlastné odpovede. Model sa sťahuje iba na vyžiadanie.');
    actions.replaceChildren();
    askAiDialogMessage(text('Kontroluji uložený model…','Kontrolujem uložený model…'));
    try{
      askAi.installed=await askAiCached();askAi.checked=true;
      if(!askAi.installed&&askAi.enabled)askAiSaveEnabled(false);
      askAiDialogMessage(askAi.lastError?text('Poslední chyba AI: ','Posledná chyba AI: ')+askAi.lastError:(askAi.installed?text('Model je uložený v tomto prohlížeči.','Model je uložený v tomto prehliadači.'):text('Model zatím není stažený.','Model ešte nie je stiahnutý.')));
    }catch(e){askAiDialogMessage(String(e?.message||e))}
    if(overlay.classList.contains('hidden'))return;
    const cancel=askAiDialogAction(text('Zrušit','Zrušiť'),askAiCloseDialog);
    actions.append(cancel);
    if(!askAi.installed){
      actions.append(askAiDialogAction(text('Stáhnout AI','Stiahnuť AI'),()=>{void askAiDownload()},'primary'));
    }else{
      actions.append(askAiDialogAction(askAi.enabled?text('Vypnout AI','Vypnúť AI'):text('Zapnout AI','Zapnúť AI'),()=>{
        if(askAi.enabled){askAiSaveEnabled(false);askAiBaseResults()}else{
          askAiSaveEnabled(true);
          if(askUi.query&&askUi.ready&&state.view==='ask'){askAiBaseResults();void askAiRerank()}
        }
        askAiCloseDialog();
      },'primary'));
      if(askAi.lastError&&askUi.query&&askUi.ready)actions.append(askAiDialogAction(text('Zkusit hledání znovu','Skúsiť hľadanie znova'),()=>{askAiCloseDialog();askAiBaseResults();void askAiRerank()},'primary'));
      actions.append(askAiDialogAction(text('Smazat model','Zmazať model'),()=>{void askAiDelete()},'danger'));
    }
  }
  async function askAiLibrary(){
    if(askAi.library)return askAi.library;
    const lib=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
    lib.env.useBrowserCache=true;lib.env.allowLocalModels=false;lib.env.allowRemoteModels=true;
    if(lib.env.backends?.onnx?.wasm)lib.env.backends.onnx.wasm.numThreads=1;
    askAi.library=lib;return lib;
  }
  async function askAiExtractor(download=false){
    if(askAi.extractor)return askAi.extractor;
    if(askAi.loading)return askAi.loading;
    askAi.loading=(async()=>{
      const lib=await askAiLibrary();
      const create=()=>lib.pipeline('feature-extraction',ASK_AI_MODEL,{
        // Browser Cache Storage remains the first source. When reopening a cached
        // model, allow remote resolution of a missing asset instead of failing
        // the entire search on local_files_only (especially in Android WebView).
        dtype:'q8',device:'wasm',local_files_only:false,
        progress_callback:p=>{
          if(!download||!askAi.dialog||askAi.dialog.classList.contains('hidden'))return;
          if(p.status==='progress'&&Number.isFinite(p.progress)){
            askAi.progress=Math.max(0,Math.min(100,p.progress));
            const bar=$('#ask-ai-dialog-progress-v2');bar.classList.remove('hidden');bar.value=askAi.progress;
            askAiDialogMessage(text('Stahuji: ','Sťahujem: ')+String(p.file||'model')+' · '+Math.round(p.progress)+' %');
          }else if(p.status==='initiate'||p.status==='done'){
            askAiDialogMessage((p.status==='done'?text('Staženo: ','Stiahnuté: '):text('Připravuji: ','Pripravujem: '))+String(p.file||'model'));
          }
        }
      });
      let extractor;
      try{extractor=await create()}catch(error){
        // Retry one transient connection failure. Transformers reuses files
        // already cached by the first attempt, including the large weights.
        if(!download||!/fetch|network|connection|timeout|HTTP (?:408|429|5\d\d)/i.test(String(error?.message||error)))throw error;
        askAiDialogMessage(text('Spojení se přerušilo. Zkouším pokračovat ze stažených souborů…','Spojenie sa prerušilo. Skúšam pokračovať zo stiahnutých súborov…'));
        await new Promise(resolve=>setTimeout(resolve,250));extractor=await create();
      }
      askAi.extractor=extractor;return extractor;
    })().finally(()=>{askAi.loading=null});
    return askAi.loading;
  }
  async function askAiDownload(){
    if(askAi.busy)return;
    askAi.busy=true;
    $('#ask-ai-dialog-actions-v2')?.querySelectorAll('button').forEach(b=>b.disabled=true);
    askAiDialogMessage(text('Připravuji stahování…','Pripravujem sťahovanie…'));
    try{
      try{await navigator.storage?.persist?.()}catch{}
      await askAiExtractor(true);
      askAi.installed=await askAiCached();
      if(!askAi.installed)throw Error(text('Model se načetl, ale nepodařilo se ověřit jeho uložení.','Model sa načítal, ale nepodarilo sa overiť jeho uloženie.'));
      askAiSaveEnabled(true);askAi.lastError='';
      askAiDialogMessage(text('AI je stažená a zapnutá.','AI je stiahnutá a zapnutá.'));
      if(askUi.query&&askUi.ready&&state.view==='ask'){askAiBaseResults();void askAiRerank()}
    }catch(error){
      console.warn('Ask AI download',error);
      askAiDialogMessage(text('Stažení se nepodařilo: ','Stiahnutie sa nepodarilo: ')+String(error?.message||error));
    }finally{
      askAi.busy=false;
      $('#ask-ai-dialog-progress-v2')?.classList.add('hidden');
      // Rebuild actions for success/failure while keeping the explanation visible.
      const actions=$('#ask-ai-dialog-actions-v2');actions.replaceChildren();
      actions.append(askAiDialogAction(text('Zavřít','Zavrieť'),askAiCloseDialog));
      if(!askAi.installed)actions.append(askAiDialogAction(text('Zkusit znovu','Skúsiť znova'),()=>{void askAiDownload()},'primary'));
    }
  }
  async function askAiDelete(){
    if(askAi.busy)return;
    askAi.busy=true;askAiStopRanking();
    askAiSaveEnabled(false);
    const actions=$('#ask-ai-dialog-actions-v2');actions.querySelectorAll('button').forEach(b=>b.disabled=true);
    askAiDialogMessage(text('Mažu uložený model…','Mažem uložený model…'));
    try{
      if(askAi.loading)await askAi.loading.catch(()=>{});
      if(askAi.extractor?.dispose)await askAi.extractor.dispose();
      askAi.extractor=null;
      const names=await caches.keys();
      for(const name of ASK_AI_CACHE_NAMES){
        if(!names.includes(name))continue;
        const cache=await caches.open(name);
        for(const request of (await cache.keys()).filter(askAiModelFile))await cache.delete(request);
      }
      askSemanticIndex=null;try{await caches.delete(ASK_SEMANTIC_CACHE)}catch{}
      askAi.installed=await askAiCached();
      if(askAi.installed)throw Error(text('Některé soubory modelu zůstaly uložené.','Niektoré súbory modelu zostali uložené.'));
      askAiBaseResults();
      askAiDialogMessage(text('Model byl smazán. Zeptej se funguje dál.','Model bol zmazaný. Spýtaj sa funguje ďalej.'));
    }catch(error){askAiDialogMessage(text('Smazání se nepodařilo: ','Mazanie sa nepodarilo: ')+String(error?.message||error))}
    finally{
      askAi.busy=false;
      actions.replaceChildren(askAiDialogAction(text('Zavřít','Zavrieť'),askAiCloseDialog));
      if(state.view==='ask')syncParityControls();
    }
  }
  async function askAiVectors(texts){
    const result=await askAi.extractor(texts,{pooling:'mean',normalize:true});
    const size=result.data.length/texts.length;
    if(!Number.isInteger(size)||size<8)throw Error('Neplatný výstup AI modelu');
    const vectors=texts.map((_,i)=>new Float32Array(result.data.slice(i*size,(i+1)*size)));
    if(typeof result.dispose==='function')result.dispose();
    return vectors;
  }
  // The same E5-small model now encodes only the spoken/written query. The
  // public corpus is embedded once during deployment, never on a user's phone.
  const ASK_SEMANTIC_CACHE='vedator-semantic-index-v1';
  let askSemanticIndex=null,askSemanticLoading=null;
  async function askSemanticFetch(path,refresh=false){
    const url=new URL('./semantic/'+path,location.href);let cache=null;
    try{if('caches' in window)cache=await caches.open(ASK_SEMANTIC_CACHE)}catch{}
    const cached=async()=>cache&&await cache.match(url.href);
    if(!refresh){const prior=await cached();if(prior)return prior}
    try{const response=await fetch(url.href,{cache:refresh?'no-cache':'default'});if(!response.ok)throw Error('HTTP '+response.status);if(cache)try{await cache.put(url.href,response.clone())}catch{}return response}catch(error){const prior=await cached();if(prior)return prior;throw error}
  }
  async function askSemanticLoad(){
    if(askSemanticIndex)return askSemanticIndex;
    if(askSemanticLoading)return askSemanticLoading;
    askSemanticLoading=(async()=>{
      const manifest=await (await askSemanticFetch('manifest.json',true)).json();
      if(manifest.version!==1||manifest.model!==ASK_AI_MODEL||manifest.dimension!==384||manifest.count<1||manifest.count>50000||!/^rows-[a-f0-9]{16}\.json$/.test(manifest.rows)||!/^vectors-[a-f0-9]{16}\.bin$/.test(manifest.vectors))throw Error('Neplatný index AI');
      const [rows,buffer]=await Promise.all([askSemanticFetch(manifest.rows).then(r=>r.json()),askSemanticFetch(manifest.vectors).then(r=>r.arrayBuffer())]);
      if(!Array.isArray(rows)||rows.length!==manifest.count||buffer.byteLength!==manifest.count*manifest.dimension)throw Error('Neúplný index AI');
      const vectors=new Int8Array(buffer),norms=new Float32Array(rows.length),d=manifest.dimension;
      for(let i=0;i<rows.length;i++){let norm=0;for(let j=0;j<d;j++){const v=vectors[i*d+j];norm+=v*v}norms[i]=Math.sqrt(norm)||1}
      // Remove only stale files in this dedicated cache after a complete fetch.
      try{const cache=await caches.open(ASK_SEMANTIC_CACHE);for(const request of await cache.keys()){if(![manifest.rows,manifest.vectors,'manifest.json'].includes(new URL(request.url).pathname.split('/').pop()))await cache.delete(request)}}catch{}
      return askSemanticIndex={manifest,rows,vectors,norms};
    })().finally(()=>{askSemanticLoading=null});return askSemanticLoading;
  }
  function askSemanticRank(index,query,filter,original){
    const {manifest,rows,vectors,norms}=index,d=manifest.dimension,ranked=[];
    const validEpisodes=new Set((state.data?.episodes||[]).map(e=>Number(e.number)));let qnorm=0;for(const value of query)qnorm+=value*value;qnorm=Math.sqrt(qnorm)||1;
    for(let i=0;i<rows.length;i++){
      const item=rows[i];if(!validEpisodes.has(Number(item.episode))||filter!=='all'&&item.type!==filter)continue;
      let dot=0,offset=i*d;for(let j=0;j<d;j++)dot+=query[j]*vectors[offset+j];const score=dot/(qnorm*norms[i])-(item.type==='caption'?.022:item.type==='episode'?.009:0);
      if(score>=.75)ranked.push({item,score});
    }
    ranked.sort((a,b)=>b.score-a.score);const best=ranked[0]?.score||0,cutoff=Math.max(.75,best-.08);
    const ids=new Set(),perEpisode=new Map(),bestSemantic=[];
    for(const result of ranked){if(result.score<cutoff||bestSemantic.length>=24)break;const item=result.item;if(ids.has(item.id))continue;const count=perEpisode.get(item.episode)||0;if(count>=3)continue;perEpisode.set(item.episode,count+1);ids.add(item.id);bestSemantic.push({entry:{item,termSet:new Set()},reason:'e5-semantic',score:result.score,tier:5,aiSemantic:true})}
    // Exact phrase hits retain absolute priority. Keep the complete lexical set,
    // adding genuinely novel semantic candidates even when the lexical set is empty.
    const exact=original.filter(r=>r.tier<=1),rest=original.filter(r=>r.tier>1);const seen=new Set(exact.map(r=>r.entry.item.id));
    return [...exact,...bestSemantic.filter(r=>!seen.has(r.entry.item.id)&&(seen.add(r.entry.item.id),true)),...rest.filter(r=>!seen.has(r.entry.item.id)&&(seen.add(r.entry.item.id),true))];
  }
  async function askAiRerank(){
    if(!askAi.enabled||!askAi.installed||!askUi.ready||!askUi.query||state.view!=='ask')return;
    const token=++askAi.sequence,query=askUi.query,filter=askUi.filter,original=askEngine().search(query,filter);
    // A quoted query is a deliberate hard phrase constraint; no AI expansion.
    if(/["„“”]/.test(query)){askAiStatus(text('Hledání přesné fráze.','Hľadanie presnej frázy.'));return}
    const active=()=>token===askAi.sequence&&askAi.enabled&&askUi.query===query&&askUi.filter===filter&&state.view==='ask';
    askAiStatus(text('Vyhledávám podle významu…','Vyhľadávam podľa významu…'));
    try{
      const [index]=await Promise.all([askSemanticLoad(),askAiExtractor(false)]);if(!active())return;
      const question=(await askAiVectors(['query: '+query]))[0];if(!active())return;
      if(question.length!==index.manifest.dimension)throw Error('Rozměr modelu a indexu nesouhlasí');
      askUi.ranked=askSemanticRank(index,question,filter,original);askAi.lastError='';renderAskResults();
      const newHits=askUi.ranked.length-original.length;
      askAiStatus(text('AI: prohledáno ','AI: prehľadaných ')+index.manifest.count.toLocaleString(sk()?'sk-SK':'cs-CZ')+text(' pasáží · titulky ',' pasáží · titulky ')+index.manifest.captionEpisodes+text(' dílů · nové shody: ',' dielov · nové zhody: ')+Math.max(0,newHits)+((index.manifest.stale||index.manifest.catalogGeneratedAt&&state.data?.generatedAt&&index.manifest.catalogGeneratedAt!==state.data.generatedAt)?text(' · starší index',' · starší index'):''));
    }catch(error){if(!active())return;askAi.lastError=String(error?.message||error).slice(0,160);askUi.ranked=original;renderAskResults();askAiStatus(text('AI momentálně nedostupná. Původní výsledky zůstávají.','AI momentálne nedostupná. Pôvodné výsledky zostávajú.'))}
  }

  const askUi={engine:null,data:null,draft:'',query:'',filter:'all',ranked:[],visible:30,open:new Set(),ready:false,loading:false,progress:0,error:'',loadPromise:null,loadToken:0};
  function askEngine(){
    if(!askUi.engine)askUi.engine=createAskSearchEngine();
    return askUi.engine;
  }
  function updateAskLoadingStatus(){
    const status=$('#ask-status-v2');if(!status)return;
    if(askUi.loading){
      const progress=Math.max(0,Math.min(100,Math.round(askUi.progress||0)));
      status.classList.remove('hidden');
      status.innerHTML='<span class="ask-loading-v2"><span class="ask-loading-label-v2">'+text('Připravuji vyhledávání','Pripravujem vyhľadávanie')+' <strong data-ask-percent>'+progress+' %</strong></span><span class="ask-progress-track-v2" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+progress+'"><span class="ask-progress-fill-v2" style="width:'+progress+'%"></span></span></span>';
      if(state.view==='ask')$('#count-v2').textContent=progress+' %';
      return;
    }
    if(askUi.error){
      status.textContent=text('Vyhledávání se nepodařilo připravit. Zkus stránku znovu načíst.','Vyhľadávanie sa nepodarilo pripraviť. Skús stránku znovu načítať.');
      status.classList.remove('hidden');
    }
  }
  function ensureAskEngine(){
    if(askUi.data===state.data&&askUi.ready)return Promise.resolve(askEngine());
    if(askUi.data===state.data&&askUi.loading&&askUi.loadPromise)return askUi.loadPromise;
    askUi.data=state.data;askUi.ready=false;askUi.loading=true;askUi.progress=0;askUi.error='';askUi.ranked=[];
    const token=++askUi.loadToken;
    document.documentElement.dataset.vedatorAskLoading='1';delete document.documentElement.dataset.vedatorAskReady;
    updateAskLoadingStatus();
    askUi.loadPromise=new Promise((resolve,reject)=>{
      setTimeout(()=>{
        try{
          const engine=askEngine();
          engine.loadAsync(state.data,progress=>{
            if(token!==askUi.loadToken)return;
            askUi.progress=progress;
            if(state.view==='ask')updateAskLoadingStatus();
          }).then(()=>resolve(engine),reject);
        }catch(error){reject(error)}
      },0);
    }).then(engine=>{
      if(token!==askUi.loadToken)return engine;
      askUi.loading=false;askUi.ready=true;askUi.progress=100;askUi.error='';
      delete document.documentElement.dataset.vedatorAskLoading;document.documentElement.dataset.vedatorAskReady='1';
      if(askUi.query)askUi.ranked=engine.search(askUi.query,askUi.filter);
      if(state.view==='ask'){renderAskResults();if(askAi.enabled&&askAi.installed&&askUi.query)void askAiRerank()}
      return engine;
    }).catch(error=>{
      if(token===askUi.loadToken){
        askUi.loading=false;askUi.ready=false;askUi.error=String(error?.message||error||'error');
        delete document.documentElement.dataset.vedatorAskLoading;
        if(state.view==='ask'){updateAskLoadingStatus();$('#count-v2').textContent=''}
      }
      console.error('Ask index failed',error);throw error;
    });
    return askUi.loadPromise;
  }
  function askReason(result){
    const labels={
      'e5-semantic':text('AI · významová shoda','AI · významová zhoda'),
      'exact-title':text('Přesná shoda v názvu','Presná zhoda v názve'),
      'exact-any':text('Přesná shoda v textu','Presná zhoda v texte'),
      'same-meaning':text('Stejný význam / synonymum','Rovnaký význam / synonymum'),
      'direct':text('Přímá věcná shoda','Priama vecná zhoda'),
      'semantic':text('Příbuzné téma','Príbuzné téma'),
      'weak-direct':text('Slabší přímá shoda','Slabšia priama zhoda'),
      'similar-form':text('Podobný tvar slova','Podobný tvar slova'),
      'distant-semantic':text('Vzdálenější souvislost','Vzdialenejšia súvislosť')
    };return labels[result.reason]||'';
  }
  function syncAskIntro(){
    const intro=$('#ask-intro-v2');if(!intro)return;
    intro.textContent=text('Zkuste se na něco zeptat a zjistěte, jestli už na to Vedátoři neodpověděli. Uvozovky vyžadují slova vedle sebe, ale uznávají i skloňování a synonyma, např. "jádro Země" najde i střed Země.','Skúste sa na niečo opýtať a zistite, či na to už Vedátori neodpovedali. Úvodzovky vyžadujú slová vedľa seba, ale uznávajú aj skloňovanie a synonymá, napr. "jadro Zeme" nájde aj stred Zeme.');
    intro.classList.toggle('hidden',state.view!=='ask'||Boolean(askUi.query));
  }
  function syncAskSearchControls(){
    const ask=state.view==='ask',search=$('#search-v2'),controls=search.closest('.controls');
    controls.classList.remove('hidden');controls.classList.toggle('ask-controls-v2',ask);
    $('#ask-submit-v2').classList.toggle('hidden',!ask);
    $('#ask-submit-v2').textContent=text('Hledat','Hľadať');
    search.placeholder=ask?text('Může světlo uniknout z černé díry?','Môže svetlo uniknúť z čiernej diery?'):text('Hledat v právě otevřené záložce…','Hľadať v práve otvorenej záložke…');
    search.setAttribute('aria-label',ask?text('Tvoje otázka','Tvoja otázka'):text('Vyhledávání','Vyhľadávanie'));
    syncAskIntro();
  }
  function renderAsk(){
    const root=$('#ask-v2');if(!root)return;
    if(!root.querySelector('#ask-results-v2')){
      root.innerHTML='<p id="ask-status-v2" class="hidden" role="status" aria-live="polite"></p><div id="ask-ai-running-v2" class="hidden" role="status" aria-live="polite"><span id="ask-ai-progress-label-v2"></span><div id="ask-ai-progress-track-v2" class="hidden" role="progressbar" aria-label="Postup AI řazení" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="ask-ai-progress-fill-v2"></span></div></div><div id="ask-results-v2" class="grid"></div><button id="ask-more-v2" class="secondary hidden" type="button"></button>';
      root.addEventListener('click',event=>{
        const catalog=event.target.closest('a[href]');
        if(catalog&&catalog.getAttribute('href')===location.hash){event.preventDefault();processDeepLink().catch(error=>console.warn('Ask catalog navigation failed',error));return}
        const more=event.target.closest('[data-ask-answer]');
        if(more){const id=more.dataset.askAnswer;if(askUi.open.has(id))askUi.open.delete(id);else askUi.open.add(id);renderAskResults();return}
        if(event.target.closest('#ask-more-v2')){askUi.visible+=30;renderAskResults()}
      });
    }
    renderAskResults();
    ensureAskEngine().catch(()=>{});
  }
  function renderAskResults(){
    syncAskIntro();
    const results=$('#ask-results-v2'),moreButton=$('#ask-more-v2'),status=$('#ask-status-v2');if(!results||!moreButton||!status)return;
    if(askUi.loading||!askUi.ready){
      results.innerHTML='';moreButton.classList.add('hidden');updateAskLoadingStatus();return;
    }
    if(askUi.error){
      results.innerHTML='';moreButton.classList.add('hidden');updateAskLoadingStatus();return;
    }
    const noMatch=Boolean(askUi.query)&&!askUi.ranked.length;
    status.textContent=noMatch?text('Nenašel jsem použitelnou shodu. Zkus otázku přeformulovat.','Nenašiel som použiteľnú zhodu. Skús otázku preformulovať.'):'';
    status.classList.toggle('hidden',!noMatch);
    results.innerHTML=askUi.ranked.slice(0,askUi.visible).map(result=>{
      const item=result.entry.item,copy=sk()?item.sk:item.cs,open=askUi.open.has(item.id),kind=item.type;
      const q=kind==='question'?state.data.questions.find(q=>Number(q.episode)===item.episode&&Number(q.order)===item.order):null;
      const ref=q?qRef(q):'',keys=askEngine().highlightKeys(askUi.query,result);
      const highlight=value=>summaryMathHtml(value,plain=>askUi.engine.highlightText(plain,keys));
      const percent=Math.max(1,Math.round(Math.min(result.reason==='semantic'?.69:result.reason==='distant-semantic'?.49:1,result.score)*100));
      return '<article class="card ask-card-v2 '+(open?'ask-open-v2':'')+'" data-ask-id="'+esc(item.id)+'"><div class="meta">'+text('Díl','Diel')+' '+episodeDisplayNumber(episodeByNumber(item.episode))+' · '+(kind==='question'?'Otázka':kind==='caption'?text('Titulky','Titulky'):kind==='episode'?text('Popisek','Popis'):'Neotázka')+((item.time||item.seconds)?' · '+esc(item.time||Math.floor(item.seconds/60)+':'+String(Math.floor(item.seconds%60)).padStart(2,'0')):'')+'</div><h2>'+highlight(copy.title)+'</h2><div class="ask-answer-v2"><ul>'+copy.points.map(point=>'<li>'+highlight(point)+'</li>').join('')+'</ul></div><div class="tags"><span class="tag">'+esc(askReason(result))+'</span>'+(result.aiSemantic?'':'<span class="tag">'+text('Podobnost','Podobnosť')+' '+percent+' %</span>')+'</div><div class="ask-actions-v2"><button type="button" class="play" data-episode="'+item.episode+'" data-seconds="'+item.seconds+'" data-ref="'+esc(ref)+'">▶ '+text('Přehrát','Prehrať')+'</button>'+(copy.points.length?'<button type="button" class="secondary" data-ask-answer="'+esc(item.id)+'" aria-expanded="'+open+'">'+(open?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac'))+'</button>':'')+'<a class="secondary" href="#'+((kind==='caption'||kind==='episode')?'episode='+item.episode:kind+'='+item.episode+':'+item.order)+'">'+text('Zobrazit v katalogu','Zobraziť v katalógu')+'</a></div></article>';
    }).join('');
    parityTypeset(results);
    moreButton.textContent=text('Zobrazit další','Zobraziť ďalšie');
    moreButton.classList.toggle('hidden',askUi.visible>=askUi.ranked.length);
    if(state.view==='ask')$('#count-v2').textContent=askUi.query?askUi.ranked.length+' '+text('výsledků','výsledkov'):'';
  }
  function submitAsk(){
    if(state.view!=='ask')return;
    askAiStopRanking();
    askUi.draft=$('#search-v2').value;askUi.query=askUi.draft.trim();askUi.visible=30;askUi.open.clear();
    if(!askUi.ready){askUi.ranked=[];renderAskResults();ensureAskEngine().catch(()=>{});return}
    askUi.ranked=askEngine().search(askUi.query,askUi.filter);renderAskResults();
    if(askAi.enabled&&askAi.installed&&askUi.query)void askAiRerank();
  }


  async function askAiInitialize(){
    askAiStyle();
    let enabled=false;
    try{enabled=localStorage.getItem(ASK_AI_ENABLED_KEY)==='1'}catch{}
    try{askAi.installed=await askAiCached()}catch(error){console.warn('Ask AI cache check',error);askAi.installed=false}
    askAi.enabled=Boolean(enabled&&askAi.installed);
    askAi.checked=true;
    if(enabled&&!askAi.installed)askAiSaveEnabled(false);
    if(state.view==='ask')syncParityControls();
  }

  // Prepare the normal (non-AI) Ask search index while other tabs are open.
  // requestIdleCallback yields to the first visible tab; ensureAskEngine deduplicates
  // the job if the user opens Ask before background preparation starts.
  let backgroundAskScheduled=false;
  function prewarmAskIndex(){
    if(backgroundAskScheduled||!state.data)return;
    backgroundAskScheduled=true;
    const run=()=>{
      if(!state.data)return;
      ensureAskEngine().catch(error=>console.warn('Background Ask index preparation failed',error));
    };
    if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:1500});
    else setTimeout(run,250);
  }
  window.addEventListener('vedator-v2-ready',prewarmAskIndex,{once:true});

  function downloadV2CatalogWithProgress(showProgress=true){
    return new Promise((resolve,reject)=>{
      const xhr=new XMLHttpRequest();
      const firstVisit='serviceWorker' in navigator&&!navigator.serviceWorker.controller&&'caches' in window;
      xhr.open('GET','./content-v2.json',true);
      xhr.responseType='text';
      xhr.onprogress=event=>{
        if(!showProgress)return;
        window.VedatorSetLoadingProgress?.('status-v2',text('Načítám epizody a katalog','Načítavam epizódy a katalóg'),
          event.lengthComputable&&event.total>0?Math.min(99,Math.floor(100*event.loaded/event.total)):null);
      };
      xhr.onerror=()=>reject(new Error('Stažení katalogu se nezdařilo'));
      xhr.onload=()=>{
        if(xhr.status<200||xhr.status>=300){reject(new Error('HTTP '+xhr.status));return}
        if(showProgress)window.VedatorSetLoadingProgress?.('status-v2',text('Připravuji epizody','Pripravujem epizódy'),99);
        try{
          const data=JSON.parse(xhr.responseText);
          if(!Array.isArray(data.episodes)||!Array.isArray(data.questions)||!Array.isArray(data.series))throw new Error('Neplatný datový balík');
          resolve(data);
          // The first page may finish before the service worker controls it.
          // Keep the response for offline use without downloading a second copy.
          if(firstVisit)void caches.open('vedator-v3-data-v1').then(cache=>
            cache.put('./content-v2.json',new Response(xhr.responseText,{headers:{'Content-Type':'application/json; charset=utf-8'}}))
          ).catch(()=>{});
        }catch(error){reject(error)}
      };
      xhr.send();
    });
  }

  function startCatalogUrl(){
    const preload=$('#vedator-start-catalog');
    if(!preload||parityUi.episodeSort!=='new')return '';
    if(location.hash){
      const params=new URLSearchParams(location.hash.slice(1)),episode=String(params.get('episode')||'').split('-')[0];
      return /^\d+$/.test(episode)&&preload.dataset.episodes?.split(',').includes(episode)?preload.href:'';
    }
    try{
      const previousTab=localStorage.getItem('vedator-last-tab-v1');
      if(previousTab&&previousTab!=='episodes')return '';
    }catch{}
    return preload.href;
  }

  async function downloadStartCatalog(url){
    if(!url)return null;
    // The full archive is also the fallback for an older deployment or offline cache.
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok)return null;
      const data=await response.json();
      return data.version===1&&Number.isInteger(data.total)&&data.total>=data.episodes?.length&&data.episodes?.length===Math.min(data.total,PARITY_BATCH)&&
        data.episodes.length&&Array.isArray(data.questions)&&Array.isArray(data.series)&&data.nonquestions?.episodes?data:null;
    }catch{return null}
    finally{clearTimeout(timeout)}
  }

  function announceCatalogReady(){
    document.documentElement.dataset.vedatorV2Ready='1';
    window.dispatchEvent(new CustomEvent('vedator-v2-ready',{detail:{episodes:state.data.episodes.length,
      questions:state.data.questions.length,playlists:state.playlists.length,language:state.language}}));
    setTimeout(importSharedPlaylist,0);
  }

  function installCatalogUi(){
    buildLegacyQuestionIndex();loadUserData();installEpisodeExperienceStyles();installUiExperience();installFullParityUi();
    installPlaylistParity();installFinalUiV2();applyStaticUi();bind();setView('episodes');void askAiInitialize();
  }

  function requestArchiveForControl(){
    const count=$('#count-v2');
    if(count)count.textContent=text('Načítám celý archiv…','Načítavam celý archív…');
    void finishBackgroundArchive();
  }

  function finishBackgroundArchive(){
    if(!startCatalog)return Promise.resolve();
    if(startArchiveRequest)return startArchiveRequest;
    startArchiveRequest=downloadV2CatalogWithProgress(false).then(data=>{
      const first=state.data;
      // Keep the original episode objects as well as their DOM. There is no
      // reload or rerender of the list just because the background request ends.
      const firstEpisodes=new Map(first.episodes.map(episode=>[Number(episode.number),episode]));
      const seen=new Set(data.episodes.map(episode=>Number(episode.number)));
      data.episodes=data.episodes.map(episode=>firstEpisodes.get(Number(episode.number))||episode);
      data.episodes.push(...first.episodes.filter(episode=>!seen.has(Number(episode.number))));
      const currentList=readyTabLists.get('episodes');
      Object.assign(first,data);
      startCatalog=null;buildLegacyQuestionIndex();
      if(currentList?.data===first&&currentList.key===episodeListKey()){
        episodeBatch?.extend(sortedParityEpisodes());
        if(state.view==='episodes')$('#count-v2').textContent=first.episodes.length+' '+text('epizod','epizód');
      }else renderEpisodes(); // An explicit search or sort occurred while loading.
      if(state.current&&state.context?.type==='episodes'&&!continuousActive()){
        const fullContext=mobileEpisodePlaybackContext(state.current.episode);
        if(fullContext){state.context=fullContext;syncPlayer()}
      }
      const view=queuedArchiveView,reference=queuedArchiveReference,playlistItem=queuedPlaylistItem;
      queuedArchiveView=null;queuedArchiveReference=null;queuedPlaylistItem=null;
      announceCatalogReady();
      if(view)setView(view);
      if(reference)followEpisodeReference(reference);
      else if(playlistItem&&playlistItem===state.current?.itemRef)openPlaylistPicker();
    }).catch(error=>{
      console.warn('Vedátor archive download failed',error);
      if(!startCatalog)return;
      episodeBatch?.failed();
      const count=$('#count-v2');
      if(count)count.textContent=startCatalog.total+' '+text('epizod','epizód');
    }).finally(()=>{startArchiveRequest=null});
    return startArchiveRequest;
  }

  async function start(){
    const status=$('#status-v2');
    try{
      window.VedatorSetLoadingProgress?.('status-v2',text('Načítám epizody a katalog','Načítavam epizódy a katalóg'),0);
      const seedUrl=startCatalogUrl();
      startCatalog=seedUrl?await downloadStartCatalog(seedUrl):null;
      if(startCatalog){
        state.data={episodes:startCatalog.episodes,questions:startCatalog.questions,series:startCatalog.series,nonquestions:startCatalog.nonquestions};
        status.textContent='';installCatalogUi();
        if(location.hash)void processDeepLink();
        // Yield until the first cards paint. Never put archive progress above them.
        let started=false;
        const background=()=>{if(!started){started=true;void finishBackgroundArchive()}};
        requestAnimationFrame(()=>requestAnimationFrame(background));setTimeout(background,400);
        window.addEventListener('online',()=>{if(startCatalog)void finishBackgroundArchive()});
      }else{
        state.data=await downloadV2CatalogWithProgress();
        installCatalogUi();renderSeries();renderQuestions();renderNonQuestions();renderPlaylists();renderData();
        window.VedatorSetLoadingProgress?.('status-v2',text('Epizody jsou připravené','Epizódy sú pripravené'),100);
        announceCatalogReady();requestAnimationFrame(()=>{status.textContent=''});
      }
    }catch(error){status.textContent=`${text('V2 se nepodařilo načíst','V2 sa nepodarilo načítať')}: ${error.message}`;status.classList.add('error');console.error(error)}
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();

  /* V2_CARD_PLAYER_POLISH_V1 */
  const cardPolishEpisodeOpen=new Set();
  function cardPolishCutDescription(value){
    const raw=String(value||'');
    const cut=raw.search(/Podcast vzniká\s+(?:v|ve)\s+spolupráci\s+(?:so|se)\s+SME\.?/i);
    return (cut>=0?raw.slice(0,cut):raw).trim();
  }
  function cardPolishCollapsedDescription(value,terms){
    const raw=String(value||'').replace(/\s+/g,' ').trim();if(!raw)return'';
    if(state.query.trim()&&terms.length)return mobileEpisodeExcerpt(raw,terms);
    if(raw.length<=240)return raw;
    let end=240;
    while(end>180&&!/\s/.test(raw[end]||''))end--;
    if(end<=180)end=240;
    return raw.slice(0,end).trimEnd()+'…';
  }
  playLabel=function(number){
    const record=state.progress[episodeKey(number)];
    if(record&&!record.completed&&Number(record.currentTime)>10)return text('Pokračovat','Pokračovať');
    return text('Přehrát','Prehrať');
  };
  seriesResumeLabel=function(info){return info.started&&!info.finished?text('Pokračovat','Pokračovať'):text('Přehrát','Prehrať')};
  playlistResumeLabel=function(info){return info.started&&!info.finished?text('Pokračovat','Pokračovať'):text('Přehrát','Prehrať')};
  allEpisodeSearch=function(episode){
    const cs=episode?.i18n?.cs||{},skCopy=episode?.i18n?.sk||{};
    return norm(String(episodeDisplayNumber(episode))+' '+String(episode?.title||'')+' '+cardPolishCutDescription(episode?.description)+' '+String(cs.title||'')+' '+cardPolishCutDescription(cs.description)+' '+String(skCopy.title||'')+' '+cardPolishCutDescription(skCopy.description));
  };
  cardEpisode=function(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number),terms=mobileEpisodeHighlightTerms(),full=cardPolishCutDescription(copy.description),open=cardPolishEpisodeOpen.has(Number(episode.number)),short=cardPolishCollapsedDescription(full,terms),shown=open?full:short,canExpand=full.length>short.replace(/…$/,'').length+2;
    return '<article class="card searchable episode-card-v2 '+(open?'episode-open-v2':'')+'" data-episode="'+(Number(episode.number)||0)+'" data-search="'+esc(allEpisodeSearch(episode))+'">'+
      '<div class="meta">'+episodeDisplayLabel(episode)+' • '+esc(fmtDate(episode.date))+'</div><h2>'+mobileHighlightHtml(copy.title,terms)+'</h2>'+              
      '<div class="listen-status '+(status?.kind||'')+'">'+(status?esc(status.label):'')+'</div>'+episodeProgressHtml(episode.number)+
      '<p class="desc-v2">'+mobileHighlightHtml(shown,terms)+'</p>'+episodeTagHtml(episode)+
      '<div class="episode-summary-slot-v2">'+episodeSummaryHtml(episode)+'</div>'+ 
      '<div class="actions"><button type="button" class="play" data-episode="'+(Number(episode.number)||0)+'" data-seconds="">'+esc(playLabel(episode.number))+'</button>'+ 
      (canExpand?'<button type="button" class="secondary episode-more-v2" data-episode="'+(Number(episode.number)||0)+'">'+(open?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac'))+'</button>':'')+shareButton('episode',String(episode.number))+'</div></article>';
  };
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('.episode-more-v2');if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();
    const number=Number(button.dataset.episode)||0,episode=episodeByNumber(number),oldCard=button.closest('.episode-card-v2');
    if(!episode||!oldCard)return;
    if(cardPolishEpisodeOpen.has(number))cardPolishEpisodeOpen.delete(number);else cardPolishEpisodeOpen.add(number);
    const host=document.createElement('div');host.innerHTML=cardEpisode(episode);const nextCard=host.firstElementChild;if(nextCard)oldCard.replaceWith(nextCard);
  },true);
  function installCardPlayerPolishStyles(){
    if(document.querySelector('style[data-v2-card-player-polish]'))return;
    const style=document.createElement('style');style.dataset.v2CardPlayerPolish='1';
    style.textContent='.player-shell{background:color-mix(in srgb,var(--card) 88%,var(--accent) 12%)!important}'+
      '.episode-summary-slot-v2{margin-top:auto;padding-top:.65rem}.episode-summary-slot-v2:empty{display:none}'+
      '.episode-summary-slot-v2 .episode-summary-v2{margin:.35rem 0 .75rem!important}.episode-card-v2 .actions{margin-top:.15rem}'+
      '#player-play-v2{letter-spacing:0!important;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif!important}'+
      '@media(max-width:700px){#series-v2:not(.hidden){grid-template-columns:minmax(0,1fr)!important;gap:10px!important}#series-v2 .series,#series-v2 .series[open]{grid-column:auto!important}#series-v2 .series>summary{padding:14px 0!important;display:flex!important;gap:10px!important}#series-v2 .series>summary strong{font-size:.92rem!important;line-height:1.25!important}#series-v2 .series-progress-summary-v2{font-size:.76rem!important;white-space:nowrap!important}#series-v2 .series>summary .deep-share{width:auto!important;min-width:38px!important;height:auto!important;min-height:38px!important}}';
    document.head.appendChild(style);
  }
  installCardPlayerPolishStyles();


  /* V2_LEGACY_VISUAL_PARITY_V1 */
  const legacyVisualApplyStaticUi=applyStaticUi;
  applyStaticUi=function(){
    legacyVisualApplyStaticUi();
    document.title=text('Vedátorský podcast – podle témat','Vedátorský podcast – podľa tém');
    const eyebrow=$('#eyebrow-v2'),heading=$('#heading-v2');
    if(eyebrow)eyebrow.textContent=text('Neoficiální tematický katalog','Neoficiálny tematický katalóg');
    if(heading)heading.textContent=text('Vedátorský podcast podle témat','Vedátorský podcast podľa tém');
  };

  episodeProgressHtml=function(){return''};

  function legacyVisualSyncCollapseButton(){
    for(const button of [$('#player-grip-v2'),$('#player-close-v2')]){
      if(button){button.title=text('Sbalit přehrávač','Zbaliť prehrávač');button.setAttribute('aria-label',button.title)}
    }
  }

  function legacyVisualSetPlayerCollapsed(collapsed){
    const shell=$('#player-v2'),expand=$('#player-expand-v2');
    if(!shell)return;
    const next=Boolean(collapsed)&&!shell.classList.contains('hidden');
    shell.classList.toggle('player-collapsed-v2',next);
    document.body.classList.toggle('player-collapsed-v2',next);
    if(expand)expand.hidden=!next;
    const bottomGrip=$('#player-bottom-grip-v2');if(bottomGrip)bottomGrip.hidden=!next;
    refreshCaptionWake();if(!next)requestCaptionScreenLock(true);
  }

  function installLegacyVisualParity(){
    if(document.querySelector('style[data-v2-legacy-visual-parity]'))return;
    const style=document.createElement('style');
    style.dataset.v2LegacyVisualParity='1';
    style.textContent=[
      '.tab-v2.active,.topic-v2.active,.question-topic.active{background:linear-gradient(180deg,#55449a,#3f307b)!important;color:#fff!important;border-color:#8f80ff!important;font-weight:800!important;box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),0 3px 10px rgba(91,75,219,.22)!important}',
      'html[data-theme="dark"] .tab-v2.active,html[data-theme="dark"] .topic-v2.active,html[data-theme="dark"] .question-topic.active{background:linear-gradient(180deg,#51408f,#3a2c70)!important;color:#fff!important;border-color:#9788ff!important}',
      '.listen-status{display:none!important;width:max-content;max-width:100%;min-height:0!important;margin:.08rem 0 .55rem!important;padding:4px 10px!important;border-radius:999px!important;border:1px solid transparent!important;font-size:.78rem!important;font-weight:850!important;line-height:1.15!important}',
      '.listen-status.done,.listen-status.progress{display:inline-flex!important;align-items:center!important;align-self:flex-start!important;gap:4px!important}',
      '.listen-status.done{background:#dcfce7!important;color:#166534!important;border-color:#bbf7d0!important}',
      '.listen-status.progress{background:#ede9fe!important;color:#5145b5!important;border-color:#c4b5fd!important}',
      'html[data-theme="dark"] .listen-status.done{background:#dcfce7!important;color:#166534!important;border-color:#bbf7d0!important}',
      'html[data-theme="dark"] .listen-status.progress{background:#ede9fe!important;color:#5145b5!important;border-color:#c4b5fd!important}',
      '.tags{display:flex!important;flex-wrap:wrap!important;gap:7px!important;margin:12px 0!important}',
      '.tag{display:inline-flex!important;align-items:center!important;width:auto!important;padding:4px 9px!important;border-radius:999px!important;border:1px solid #c4b5fd!important;background:#ede9fe!important;color:#5145b5!important;font-size:.76rem!important;line-height:1.2!important}',
      'html[data-theme="dark"] .tag{background:#2b2649!important;color:#c4b5fd!important;border-color:#5f50bd!important}',
      '.series>summary>strong{display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:2!important;overflow:hidden!important;text-overflow:ellipsis!important;max-height:2.8em!important}',
      '#player-v2.player-collapsed-v2{display:none!important}',
      '#player-expand-v2{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));z-index:5200;width:48px;height:48px;border-radius:50%;border:1px solid var(--accent);background:var(--accent);color:#fff;box-shadow:var(--shadow-strong);font-size:1.35rem;font-weight:900;cursor:pointer;align-items:center;justify-content:center;padding:0}',
      '#player-expand-v2:not([hidden]){display:flex!important}',
      'body.player-collapsed-v2{padding-bottom:72px!important}',
      'body.player-collapsed-v2 .back-top-v2{bottom:76px!important}',
      '#player-close-v2{font-size:1.15rem!important;font-weight:900!important}',
      '@media(max-width:700px){#player-expand-v2{right:12px;bottom:12px;width:46px;height:46px}.series>summary>strong{max-height:2.8em!important}}'
    ].join('');
    document.head.appendChild(style);
    if(!$('#player-expand-v2')){
      const expand=document.createElement('button');
      expand.id='player-expand-v2';expand.type='button';expand.hidden=true;expand.setAttribute('aria-controls','player-v2');
      const speaker=document.createElement('span');speaker.textContent='🔊';speaker.setAttribute('aria-hidden','true');expand.append(speaker);
      expand.title=text('Rozbalit přehrávač','Rozbaliť prehrávač');expand.setAttribute('aria-label',expand.title);
      document.body.appendChild(expand);
    }
    legacyVisualSyncCollapseButton();
  }

  const legacyVisualSyncPlayer=syncPlayer;
  syncPlayer=function(...args){
    const result=legacyVisualSyncPlayer(...args);
    legacyVisualSyncCollapseButton();
    const shell=$('#player-v2');
    if(shell&&shell.classList.contains('hidden')&&shell.classList.contains('player-collapsed-v2'))legacyVisualSetPlayerCollapsed(false);
    return result;
  };

  const legacyVisualOpenPlayback=openPlayback;
  openPlayback=function(episode,options){
    if(!options?.keepPlayerCollapsed)legacyVisualSetPlayerCollapsed(false);
    return legacyVisualOpenPlayback(episode,options);
  };

  const legacyVisualClosePlayer=closePlayer;
  closePlayer=function(...args){
    legacyVisualSetPlayerCollapsed(false);
    const result=legacyVisualClosePlayer(...args);
    // Keep progress per episode, but do not reopen a player explicitly closed.
    writeJson(LAST_PLAYBACK_KEY,{version:1,dismissed:true});
    return result;
  };

  function setInteractivePlayerCollapsed(collapsed){
    if(!state.current||videoFullscreenActive)return;
    legacyVisualSetPlayerCollapsed(collapsed);
    if(collapsed&&youtubeActive()){
      // The mini player has no video surface. Continue with the podcast MP3
      // at the same time and restore the chosen video when expanded again.
      const current=state.current,time=playbackClock().time,autoplay=playbackIsPlaying();
      videoBackgroundSuspended=true;
      void openPlayback(current.episode,{start:time,context:state.context,itemRef:current.itemRef,autoplay,keepPlayerCollapsed:true});
    }else if(!collapsed)restoreYoutubeWhenVisible();
  }

  function bindPlayerGrip(grip,surface,collapse){
    if(!grip||!surface)return;
    let drag=null,skipClick=false;
    const setOffset=value=>surface.style.setProperty('--player-drag-y',value+'px');
    grip.addEventListener('pointerdown',event=>{
      if(!event.isPrimary||event.button!==0||videoFullscreenActive)return;
      skipClick=false;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY};
      grip.setPointerCapture?.(event.pointerId);
      surface.dataset.playerSwipeV2='dragging';
    });
    grip.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      const delta=event.clientY-drag.y;
      setOffset(collapse?Math.max(0,delta):Math.max(-110,Math.min(0,delta)));
    });
    function finish(event,allowCommit){
      if(drag?.id!==event.pointerId)return;
      const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      drag=null;
      const moved=allowCommit&&Math.hypot(dx,dy)>9;
      const commit=moved&&(collapse?dy:-dy)>=32&&Math.abs(dy)>Math.abs(dx);
      skipClick=moved;
      surface.dataset.playerSwipeV2='settling';
      setOffset(0);
      if(commit)setInteractivePlayerCollapsed(collapse);
    }
    grip.addEventListener('pointerup',event=>finish(event,true));
    grip.addEventListener('pointercancel',event=>finish(event,false));
    grip.addEventListener('lostpointercapture',event=>finish(event,false));
    grip.addEventListener('click',event=>{
      if(skipClick&&event.detail!==0){skipClick=false;event.preventDefault();return}
      skipClick=false;setInteractivePlayerCollapsed(collapse);
    });
  }

  window.addEventListener('vedatorlanguagechange',()=>{
    legacyVisualSyncCollapseButton();
    syncCollapsedPlayerIcon();
  });

  installLegacyVisualParity();
  bindPlayerGrip($('#player-grip-v2'),$('#player-v2'),true);
  bindPlayerGrip($('#player-bottom-grip-v2'),$('#player-bottom-grip-v2'),false);
  $('#player-expand-v2')?.addEventListener('click',()=>setInteractivePlayerCollapsed(false));


  /* V2_LAST_UX_FIXES_V1 */
  function lastUxFullDescription(episode){
    const lang=contentLang(),bundle=episode?.i18n?.[lang];
    return String(bundle?.fullDescription||episode?.fullDescription||episodeCopy(episode).description||'').trim();
  }
  function lastUxShortDescription(episode,terms){
    const copy=episodeCopy(episode),shortBase=cardPolishCutDescription(copy.description);
    return cardPolishCollapsedDescription(shortBase,terms);
  }
  cardEpisode=function(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number),terms=mobileEpisodeHighlightTerms(),open=cardPolishEpisodeOpen.has(Number(episode.number));
    const short=lastUxShortDescription(episode,terms),full=lastUxFullDescription(episode),shown=open?(full||short):short;
    const shownHtml=mobileHighlightHtml(shown,terms).replace(/\n/g,'<br>');
    return '<article class="card searchable episode-card-v2 '+(open?'episode-open-v2':'')+'" data-episode="'+(Number(episode.number)||0)+'" data-search="'+esc(allEpisodeSearch(episode))+'">'+
      '<div class="meta">'+episodeDisplayLabel(episode)+' • '+esc(fmtDate(episode.date))+'</div><h2>'+mobileHighlightHtml(copy.title,terms)+'</h2>'+              
      '<div class="listen-status '+(status?.kind||'')+'">'+(status?esc(status.label):'')+'</div>'+episodeProgressHtml(episode.number)+
      '<p class="desc-v2">'+shownHtml+'</p>'+episodeTagHtml(episode)+
      '<div class="episode-summary-slot-v2">'+episodeSummaryHtml(episode)+'</div>'+ 
      '<div class="actions"><button type="button" class="play" data-episode="'+(Number(episode.number)||0)+'" data-seconds="">'+esc(playLabel(episode.number))+'</button>'+ 
      '<button type="button" class="secondary episode-more-v2" data-episode="'+(Number(episode.number)||0)+'" aria-expanded="'+String(open)+'">'+(open?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac'))+'</button>'+shareButton('episode',String(episode.number))+'</div></article>';
  };

  function lastUxSyncFloatingButtons(){
    const expand=$('#player-expand-v2'),back=$('#back-top-v2');
    if(expand){expand.title=text('Rozbalit přehrávač','Rozbaliť prehrávač');expand.setAttribute('aria-label',expand.title)}
    if(back){back.textContent='↑';back.title=text('Nahoru','Nahor');back.setAttribute('aria-label',back.title)}
  }
  const lastUxSyncPlayer=syncPlayer;
  syncPlayer=function(...args){const result=lastUxSyncPlayer(...args);lastUxSyncFloatingButtons();return result};
  window.addEventListener('vedatorlanguagechange',lastUxSyncFloatingButtons);

  function installLastUxStyles(){
    if(document.querySelector('style[data-v2-last-ux-fixes]'))return;
    const style=document.createElement('style');style.dataset.v2LastUxFixes='1';
    style.textContent=[
      '.series>summary>strong{display:block!important;flex:1 1 auto!important;min-width:0!important;max-width:100%!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;-webkit-line-clamp:unset!important;-webkit-box-orient:initial!important;max-height:none!important}',
      '#player-expand-v2{width:auto!important;min-width:62px!important;padding:0 12px!important;border-radius:999px!important;font-size:1.08rem!important;letter-spacing:.03em!important}',
      '@media(max-width:700px){.status-row{font-size:1rem!important;margin:18px 2px 10px!important}.parity-sort-v2{font-size:1rem!important;min-height:46px!important;padding:10px 12px!important}.card h2{font-size:1.08rem!important}.meta{font-size:.85rem!important}#series-v2 .series>summary>strong{font-size:16px!important;line-height:1.3!important}.card p,.card li,.episode-description-v2{font-size:1rem!important;line-height:1.48!important}}'
    ].join('');
    document.head.appendChild(style);
  }
  installLastUxStyles();
  lastUxSyncFloatingButtons();


  /* V2_REAL_EPISODE_READMORE_V1 */
  function realReadMoreSanitizeHtml(value){
    const template=document.createElement('template');
    template.innerHTML=String(value||'');
    const allowed=new Set(['P','BR','A','UL','OL','LI','STRONG','B','EM','I','BLOCKQUOTE','H2','H3','H4']);
    [...template.content.querySelectorAll('*')].forEach(node=>{
      if(!allowed.has(node.tagName)){
        node.replaceWith(...node.childNodes);
        return;
      }
      const href=node.tagName==='A'?String(node.getAttribute('href')||'').trim():'';
      [...node.attributes].forEach(attr=>node.removeAttribute(attr.name));
      if(node.tagName==='A'){
        if(/^https?:\/\//i.test(href)){
          node.setAttribute('href',href);
          node.setAttribute('target','_blank');
          node.setAttribute('rel','noopener noreferrer');
        }else node.replaceWith(...node.childNodes);
      }
    });
    return template.innerHTML;
  }
  function realReadMoreRichHtml(episode){
    const lang=contentLang(),bundle=episode?.i18n?.[lang];
    return realReadMoreSanitizeHtml(bundle?.fullDescriptionHtml||episode?.fullDescriptionHtml||'');
  }
  cardEpisode=function(episode){
    const copy=episodeCopy(episode),status=episodeStatus(episode.number),terms=mobileEpisodeHighlightTerms(),open=cardPolishEpisodeOpen.has(Number(episode.number));
    const short=lastUxShortDescription(episode,terms),full=lastUxFullDescription(episode),rich=open?realReadMoreRichHtml(episode):'';
    const shownHtml=open?(rich||(mobileHighlightHtml(full||short,terms).replace(/\n/g,'<br>'))):mobileHighlightHtml(short,terms);
    return '<article class="card searchable episode-card-v2 '+(open?'episode-open-v2':'')+'" data-episode="'+(Number(episode.number)||0)+'" data-search="'+esc(allEpisodeSearch(episode))+'">'+
      '<div class="meta">'+episodeDisplayLabel(episode)+' • '+esc(fmtDate(episode.date))+'</div><h2>'+mobileHighlightHtml(copy.title,terms)+'</h2>'+              
      '<div class="listen-status '+(status?.kind||'')+'">'+(status?esc(status.label):'')+'</div>'+episodeProgressHtml(episode.number)+
      '<div class="desc-v2 episode-description-v2">'+shownHtml+(open?episodeReferencesHtml(episode.references,'description'):'')+'</div>'+episodeTagHtml(episode)+
      '<div class="episode-summary-slot-v2">'+episodeSummaryHtml(episode)+'</div>'+ 
      '<div class="actions"><button type="button" class="play" data-episode="'+(Number(episode.number)||0)+'" data-seconds="">'+esc(playLabel(episode.number))+'</button>'+ 
      '<button type="button" class="secondary episode-more-v2" data-episode="'+(Number(episode.number)||0)+'" aria-expanded="'+String(open)+'">'+(open?text('Číst méně','Čítať menej'):text('Číst více','Čítať viac'))+'</button>'+shareButton('episode',String(episode.number))+'</div></article>';
  };

  (function installRealReadMoreStyles(){
    if(document.querySelector('style[data-v2-real-readmore]'))return;
    const style=document.createElement('style');style.dataset.v2RealReadmore='1';
    style.textContent='.episode-reference-v2{color:var(--accent);text-decoration:underline;text-underline-offset:.16em}.episode-references-v2{margin:.75rem 0;padding-top:.45rem;border-top:1px solid var(--line);font-size:.875rem;line-height:1.55}.episode-references-v2 ul{padding-left:1.35em;margin:.2rem 0}.episode-references-summary-v2{border:0;padding:0;margin:.45rem 0}.caption-reference-v2{color:#b6d6ff;text-decoration:underline;text-underline-offset:.13em;pointer-events:auto}.episode-card-v2.episode-open-v2 .desc-v2{display:block!important;-webkit-line-clamp:unset!important;-webkit-box-orient:initial!important;overflow:visible!important;max-height:none!important}.episode-card-v2.episode-open-v2 .episode-description-v2 p{margin:.8em 0}.episode-card-v2.episode-open-v2 .episode-description-v2 p:first-child{margin-top:0}.episode-card-v2.episode-open-v2 .episode-description-v2 a{color:var(--accent);text-decoration:underline;overflow-wrap:anywhere}.episode-card-v2.episode-open-v2 .episode-description-v2 ul,.episode-card-v2.episode-open-v2 .episode-description-v2 ol{padding-left:1.35em}';
    document.head.appendChild(style);
  })();


  /* V2_PLAYER_NAVIGATION_CONTROLS_V1 */
  const playerNavOriginalEpisodeContext=mobileEpisodePlaybackContext;
  mobileEpisodePlaybackContext=function(episode){
    const context=playerNavOriginalEpisodeContext(episode);if(!context)return context;
    const currentNumber=Number(episode?.number)||0,items=[...(context.items||[])].sort((a,b)=>compareEpisodeOrder(a.episode,b.episode));
    const index=items.findIndex(item=>Number(item.episode?.number)===currentNumber);
    return {...context,items,index:index>=0?index:0};
  };

  // Series already follow release dates in content-v2.json. Keep that order for
  // row/resume indices, navigation and restore; special IDs are not episode order.

  function playerNavQuestionCardItem(card,view){
    const match=String(card?.dataset.item||'').match(/^[qn]:(\d+):(\d+)$/);if(!match)return null;
    const episode=Number(match[1]),order=Number(match[2]),items=view==='questions'?(state.data?.questions||[]):flattenNonQuestions(state.data);
    return items.find(item=>Number(item.episode)===episode&&Number(item.order)===order)||null;
  }
  function playerNavFilteredEpisodeContext(view,currentItem){
    const source=visibleItems(view).slice().sort((a,b)=>(Number(a.episode)||0)-(Number(b.episode)||0)||(Number(a.seconds)||0)-(Number(b.seconds)||0)||(Number(a.order)||0)-(Number(b.order)||0));
    const items=[],seen=new Set();
    for(const item of source){
      const number=Number(item.episode)||0;if(!number||seen.has(number))continue;const episode=episodeByNumber(number);if(!episode)continue;seen.add(number);
      items.push({id:view+':episode:'+number,episode,start:Math.max(0,Number(item.seconds)||0),ref:view==='questions'?qRef(item):epRef(number)});
    }
    items.sort((a,b)=>compareEpisodeOrder(a.episode,b.episode));
    const currentNumber=Number(currentItem?.episode)||0,index=items.findIndex(item=>Number(item.episode?.number)===currentNumber),topic=currentTopic(view),topicName=topic===QUESTION_TOPICS.all?'':(sk()?(topic.sk||topic.cs):(topic.cs||topic.sk));
    let label=view==='questions'?text('Otázky','Otázky'):text('Neotázky','Neotázky');if(topicName)label+=' · '+topicName;if(state.query.trim())label+=' · '+text('Hledání','Hľadanie')+': '+state.query.trim();
    return {type:view,id:'navigation:'+view,label,items,index:index>=0?index:0};
  }

  document.addEventListener('click',event=>{
    const play=event.target.closest?.('#questions-v2 .question-card .play,#nonquestions-v2 .question-card .play');if(!play)return;
    const card=play.closest('.question-card'),view=card?.closest('#questions-v2')?'questions':'nonquestions',item=playerNavQuestionCardItem(card,view),episode=episodeByNumber(Number(item?.episode));if(!item||!episode)return;
    event.preventDefault();event.stopImmediatePropagation();const context=playerNavFilteredEpisodeContext(view,item);
    openPlayback(episode,{start:Math.max(0,Number(item.seconds)||0),context,itemRef:view==='questions'?qRef(item):epRef(episode.number)});
  },true);

  const playerNavOriginalSaveCollectionProgress=saveCollectionProgress;
  saveCollectionProgress=function(...args){if(state.context?.type==='questions'||state.context?.type==='nonquestions')return;return playerNavOriginalSaveCollectionProgress(...args)};

  function playerQuestionStops(){
    const number=Number(state.current?.episode?.number)||0;if(!number)return[];
    return (state.data?.questions||[]).filter(item=>Number(item.episode)===number&&Number.isFinite(Number(item.seconds))).map(item=>({item,seconds:Math.max(0,Number(item.seconds)||0),order:Number(item.order)||0})).sort((a,b)=>a.seconds-b.seconds||a.order-b.order);
  }
  function playerQuestionCurrentIndex(stops){
    const time=playbackClock().time;let index=-1;for(let i=0;i<stops.length;i++){if(stops[i].seconds<=time+0.75)index=i;else break}return index;
  }
  function playerQuestionControlsHtml(){return '<button type="button" id="player-prev-question-v2" class="player-question-jump-v2" data-question-delta="-1"></button><button type="button" id="player-next-question-v2" class="player-question-jump-v2" data-question-delta="1"></button>'}
  function syncPlayerQuestionControls(){
    const n=playerNodes(),help=n.help;if(!help||!state.current)return;const stops=playerQuestionStops(),busy=Boolean(n.download?.dataset.busy||n.offline?.dataset.busy);
    if(stops.length<2){if(help.dataset.questionNav==='1'){help.classList.remove('player-question-nav-v2');delete help.dataset.questionNav}return}
    if(busy)return;
    if(help.dataset.questionNav!=='1'||!help.querySelector('#player-prev-question-v2')){help.dataset.questionNav='1';help.classList.add('player-question-nav-v2');help.innerHTML=playerQuestionControlsHtml()}
    const previous=help.querySelector('#player-prev-question-v2'),next=help.querySelector('#player-next-question-v2'),index=playerQuestionCurrentIndex(stops),previousLabel=text('Předchozí otázka','Predchádzajúca otázka'),nextLabel=text('Další otázka','Ďalšia otázka');
    previous.textContent=previousLabel;previous.title=previousLabel;previous.setAttribute('aria-label',previousLabel);previous.disabled=index<=0;
    next.textContent=nextLabel;next.title=nextLabel;next.setAttribute('aria-label',nextLabel);next.disabled=index>=stops.length-1;
  }
  function jumpPlayerQuestion(delta){
    const stops=playerQuestionStops();if(stops.length<2)return;const current=playerQuestionCurrentIndex(stops),targetIndex=delta<0?current-1:current+1;if(targetIndex<0||targetIndex>=stops.length)return;
    seekPlayback(stops[targetIndex].seconds);
  }

  let playerFloatingFrame=0;
  function syncCollapsedPlayerIcon(){
    const label=text('Rozbalit přehrávač','Rozbaliť prehrávač');
    for(const button of [$('#player-expand-v2'),$('#player-bottom-grip-v2')]){
      if(button){button.title=label;button.setAttribute('aria-label',label)}
    }
  }
  function syncPlayerFloatingPositions(){
    playerFloatingFrame=0;const back=$('#back-top-v2'),shell=$('#player-v2'),expand=$('#player-expand-v2');if(!back)return;
    let bottom='max(14px, env(safe-area-inset-bottom))';
    if(shell&&!shell.classList.contains('hidden')&&!shell.classList.contains('player-collapsed-v2')){bottom=Math.max(14,Math.ceil(shell.getBoundingClientRect().height)+10)+'px'}
    else if(expand&&!expand.hidden){const rect=expand.getBoundingClientRect(),style=getComputedStyle(expand),base=Math.max(0,parseFloat(style.bottom)||0);bottom=Math.max(14,Math.ceil(base+rect.height+9))+'px'}
    back.style.setProperty('--vedator-back-bottom',bottom);
  }
  function queuePlayerFloatingPositions(){if(playerFloatingFrame)return;playerFloatingFrame=requestAnimationFrame(syncPlayerFloatingPositions)}

  const playerNavOriginalSetPlayerCollapsed=legacyVisualSetPlayerCollapsed;
  legacyVisualSetPlayerCollapsed=function(collapsed){
    const result=playerNavOriginalSetPlayerCollapsed(collapsed);
    queuePlayerFloatingPositions();
    requestAnimationFrame(queuePlayerFloatingPositions);
    return result;
  };

  const playerNavOriginalSyncPlayer=syncPlayer;
  syncPlayer=function(...args){
    const result=playerNavOriginalSyncPlayer(...args),n=playerNodes();
    if(n.prev){n.prev.textContent='|◀';n.prev.title=text('Předchozí díl','Predchádzajúci diel');n.prev.setAttribute('aria-label',n.prev.title)}
    if(n.next){n.next.textContent='▶|';n.next.title=text('Další díl','Ďalší diel');n.next.setAttribute('aria-label',n.next.title)}
    if(state.current&&(state.context?.type==='questions'||state.context?.type==='nonquestions'))n.sub.textContent=state.context.label;
    syncCollapsedPlayerIcon();syncPlayerQuestionControls();queuePlayerFloatingPositions();return result;
  };

  function installPlayerNavigationControls(){
    if(document.documentElement.dataset.playerNavigationControls==='1')return;document.documentElement.dataset.playerNavigationControls='1';
    const style=document.createElement('style');style.dataset.v2PlayerNavigationControls='1';style.textContent=[
      '.player-inner{position:relative!important}',
      '#player-prev-v2,#player-next-v2{font-weight:900!important;letter-spacing:-.08em!important}',
      '.player-help.player-question-nav-v2{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:6px!important;height:26px!important;min-height:26px!important;overflow:visible!important;-webkit-line-clamp:unset!important;-webkit-box-orient:initial!important}',
      '.player-question-jump-v2{height:26px!important;min-height:26px!important;min-width:0!important;border:1px solid var(--line)!important;border-radius:8px!important;background:var(--raised)!important;color:var(--ink)!important;font-size:.7rem!important;font-weight:800!important;padding:2px 5px!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;cursor:pointer!important}',
      '.player-question-jump-v2:disabled{opacity:.38!important;cursor:default!important}',
      '#player-expand-v2{width:48px!important;min-width:48px!important;height:48px!important;min-height:48px!important;padding:0!important;border-radius:50%!important;font-size:1.2rem!important;letter-spacing:0!important}',
      '#back-top-v2{bottom:var(--vedator-back-bottom,max(14px,env(safe-area-inset-bottom)))!important;background:linear-gradient(180deg,#55449a,#3f307b)!important;color:#fff!important;border-color:#8f80ff!important;box-shadow:0 6px 18px rgba(31,22,69,.34)!important}',
      '#back-top-v2:hover{background:linear-gradient(180deg,#5f4da7,#49378a)!important;border-color:#a99fff!important}',
      'html[data-theme="dark"] #back-top-v2{background:linear-gradient(180deg,#51408f,#3a2c70)!important;border-color:#9788ff!important;color:#fff!important}',
      '@media(max-width:700px){#player-expand-v2{width:46px!important;min-width:46px!important;height:46px!important;min-height:46px!important}.player-help.player-question-nav-v2{height:26px!important;min-height:26px!important}.player-question-jump-v2{font-size:.68rem!important;padding:2px 4px!important}}'
    ].join('');document.head.appendChild(style);
    $('#player-help-v2')?.addEventListener('click',event=>{const button=event.target.closest?.('[data-question-delta]');if(!button)return;event.preventDefault();jumpPlayerQuestion(Number(button.dataset.questionDelta)||0)});
    window.addEventListener('resize',queuePlayerFloatingPositions,{passive:true});
    if('ResizeObserver'in window){const observer=new ResizeObserver(queuePlayerFloatingPositions);const shell=$('#player-v2'),expand=$('#player-expand-v2');if(shell)observer.observe(shell);if(expand)observer.observe(expand)}
    if('MutationObserver'in window){const observer=new MutationObserver(queuePlayerFloatingPositions),shell=$('#player-v2'),expand=$('#player-expand-v2');observer.observe(document.body,{attributes:true,attributeFilter:['class']});if(shell)observer.observe(shell,{attributes:true,attributeFilter:['class']});if(expand)observer.observe(expand,{attributes:true,attributeFilter:['hidden']})}
    syncCollapsedPlayerIcon();syncPlayer();queuePlayerFloatingPositions();
  }
  window.addEventListener('vedatorlanguagechange',()=>{syncCollapsedPlayerIcon();syncPlayerQuestionControls()});
  installPlayerNavigationControls();


  /* V2_LAYOUT_SERIES_STATE_FIX_V1 */
  function seriesCollectionProgressInfoV2(series){
    const episodes=(series?.episodes||[]).map(number=>episodeByNumber(number)).filter(Boolean),total=episodes.length;
    const collection=finalSeriesCollection(series)||{},items=collection.items&&typeof collection.items==='object'?collection.items:{};
    const entries=episodes.map(episode=>{
      let absolute='';try{absolute=new URL(episode.enclosure,location.href).href}catch{}
      const ids=['episode:'+episode.number,absolute?'audio:'+absolute:''].filter(Boolean),id=ids.find(value=>items[value])||ids[0];
      return {episode,id,record:finalSeriesItemRecord(collection,episode)||{}};
    });
    const completed=entries.filter(entry=>entry.record.completed).length;
    const heard=entries.filter(entry=>finalHeard(entry.record)).length;
    const progressSum=entries.reduce((sum,entry)=>sum+(entry.record.completed?100:Math.max(0,Math.min(100,Number(entry.record.percent)||0))),0);
    const percent=total?Math.round(progressSum/total):0;
    let resumeIndex=-1;
    if(collection.lastItemId){
      const last=entries.findIndex(entry=>entry.id===collection.lastItemId);
      if(last>=0){
        if(!entries[last].record.completed)resumeIndex=last;
        else if(last+1<entries.length){const relative=entries.slice(last+1).findIndex(entry=>!entry.record.completed);if(relative>=0)resumeIndex=last+1+relative}
      }
    }
    if(resumeIndex<0)resumeIndex=entries.findIndex(entry=>!entry.record.completed&&finalHeard(entry.record));
    if(resumeIndex<0)resumeIndex=entries.findIndex(entry=>!entry.record.completed);
    if(resumeIndex<0)resumeIndex=0;
    const started=Boolean(collection.lastItemId)||heard>0;
    const finished=total>0&&completed===total;
    return {episodes,records:entries,total,completed,heard,percent,resumeIndex,started,finished};
  }
  seriesProgressInfo=seriesCollectionProgressInfoV2;

  function installCompactCountSortAndCollapsedTop(){
    if(document.querySelector('style[data-v2-layout-series-state-fix]'))return;
    const style=document.createElement('style');style.dataset.v2LayoutSeriesStateFix='1';style.textContent=[
      '.status-row{align-items:center!important;flex-wrap:nowrap!important;gap:10px!important}',
      '.status-row #count-v2{margin-right:0!important;flex:1 1 auto!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}',
      '.status-row .parity-sort-v2{width:auto!important;max-width:min(50vw,220px)!important;flex:0 1 220px!important}',
      'body.player-collapsed-v2 #back-top-v2{bottom:calc(max(14px,env(safe-area-inset-bottom)) + 57px)!important;right:max(14px,env(safe-area-inset-right))!important}',
      '@media(max-width:700px){.status-row{font-size:.88rem!important;margin:10px 2px!important}.status-row .parity-sort-v2{width:auto!important;max-width:50vw!important;flex:0 1 50vw!important;min-height:40px!important;font-size:.9rem!important;padding:7px 30px 7px 10px!important}body.player-collapsed-v2 #back-top-v2{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 55px)!important;right:12px!important}}'
    ].join('');document.head.appendChild(style);
  }
  installCompactCountSortAndCollapsedTop();


  /* V2_LAST_PLAYBACK_RESTORE_V1 */
  const LAST_PLAYBACK_KEY='vedatorLastPlaybackV1';

  function lastPlaybackContextSnapshot(context){
    if(!context||!Array.isArray(context.items)||!context.items.length)return null;
    return {
      type:String(context.type||''),
      id:String(context.id||''),
      label:String(context.label||''),
      index:Math.max(0,Number(context.index)||0),
      items:context.items.map(item=>({
        n:Number(item?.episode?.number)||0,
        s:Math.max(0,Number(item?.start)||0),
        r:String(item?.ref||''),
        i:String(item?.id||'')
      })).filter(item=>item.n>0)
    };
  }

  function rememberLastPlayback(preferredTime=null){
    const current=state.current;if(!current?.episode)return;
    const audio=playerNodes().audio,record=state.progress[current.key]||{};
    let time=preferredTime===null||preferredTime===undefined?NaN:Number(preferredTime);
    if(!Number.isFinite(time)){
      const live=youtubeActive()||audio&&audio.readyState>0?playbackClock().time:NaN;
      time=Number.isFinite(live)?live:Number(record.currentTime)||0;
    }
    const contextItem=state.context?.items?.[state.context.index];
    writeJson(LAST_PLAYBACK_KEY,{
      version:1,
      episode:Number(current.episode.number)||0,
      time:Math.max(0,time||0),
      itemRef:String(current.itemRef||contextItem?.ref||epRef(current.episode.number)||''),
      context:lastPlaybackContextSnapshot(state.context),
      updatedAt:Date.now()
    });
  }

  function rebuildLastPlaybackContext(snapshot,episodeNumber,itemRef){
    if(!snapshot||typeof snapshot!=='object')return null;
    const type=String(snapshot.type||'');
    if(type==='series'){
      const series=(state.data?.series||[]).find(item=>seriesCollectionKeys(item).includes(snapshot.id)||'series:'+finalCollectionNorm(item.name)===snapshot.id||(item.legacyNames||[]).some(name=>'series:'+finalCollectionNorm(name)===snapshot.id))||null;
      if(!series)return null;
      const context=seriesContext(series,0);
      let index=context.items.findIndex(item=>String(item.ref||'')===String(itemRef||'')&&Number(item.episode?.number)===Number(episodeNumber));
      if(index<0)index=context.items.findIndex(item=>Number(item.episode?.number)===Number(episodeNumber));
      if(index<0)index=Math.min(Math.max(0,Number(snapshot.index)||0),Math.max(0,context.items.length-1));
      context.index=index;return context;
    }
    if(type==='playlist'){
      const id=String(snapshot.id||'').replace(/^playlist:/,'');
      const playlist=state.playlists.find(item=>String(item.id)===id)||null;
      if(!playlist)return null;
      const context=playlistContext(playlist,0);
      let index=context.items.findIndex(item=>String(item.ref||'')===String(itemRef||'')&&Number(item.episode?.number)===Number(episodeNumber));
      if(index<0)index=context.items.findIndex(item=>Number(item.episode?.number)===Number(episodeNumber));
      if(index<0)index=Math.min(Math.max(0,Number(snapshot.index)||0),Math.max(0,context.items.length-1));
      context.index=index;return context;
    }
    if(!['episodes','questions','nonquestions'].includes(type)||!Array.isArray(snapshot.items))return null;
    const items=snapshot.items.map(saved=>{
      const episode=episodeByNumber(Number(saved?.n));if(!episode)return null;
      return {id:String(saved?.i||type+':episode:'+episode.number),episode,start:Math.max(0,Number(saved?.s)||0),ref:String(saved?.r||epRef(episode.number))};
    }).filter(Boolean);
    if(!items.length)return null;
    let index=items.findIndex(item=>String(item.ref||'')===String(itemRef||'')&&Number(item.episode?.number)===Number(episodeNumber));
    if(index<0)index=items.findIndex(item=>Number(item.episode?.number)===Number(episodeNumber));
    if(index<0)index=Math.min(Math.max(0,Number(snapshot.index)||0),items.length-1);
    return {type,id:String(snapshot.id||'navigation:'+type),label:String(snapshot.label||''),items,index};
  }

  const lastPlaybackOriginalOpenPlayback=openPlayback;
  openPlayback=async function(episode,options={}){
    const result=await lastPlaybackOriginalOpenPlayback(episode,options);
    const requested=options&&options.start!==null&&options.start!==undefined?Number(options.start):null;
    rememberLastPlayback(Number.isFinite(requested)?requested:null);
    return result;
  };

  const lastPlaybackOriginalSaveProgress=saveProgress;
  saveProgress=function(...args){
    const result=lastPlaybackOriginalSaveProgress(...args);
    rememberLastPlayback();
    return result;
  };

  /* V2_LAST_PLAYBACK_LEGACY_MIGRATION_V1 */
  function inferLegacyLastPlayback(){
    let latest=null;
    for(const [key,record] of Object.entries(state.progress||{})){
      const match=String(key).match(/^episode-(\d+)$/),updatedAt=Number(record?.updatedAt)||0;if(!match||!updatedAt)continue;
      if(!latest||updatedAt>latest.updatedAt)latest={episode:Number(match[1]),record,updatedAt};
    }
    if(!latest)return null;
    const episode=episodeByNumber(latest.episode);if(!episode)return null;
    let context=null,itemRef=epRef(episode.number),best=null;
    for(const [id,record] of Object.entries(state.collectionProgress||{})){
      if(!record||!['series','playlist'].includes(record.type))continue;
      const updatedAt=Number(record.updatedAt)||0;if(!updatedAt||Math.abs(updatedAt-latest.updatedAt)>10000)continue;
      if(!best||updatedAt>best.updatedAt)best={id,record,updatedAt};
    }
    if(best?.record?.type==='series'){
      const series=(state.data?.series||[]).find(item=>finalSeriesCollection(item)===best.record)||null;
      if(series){const candidate=seriesContext(series,0),index=candidate.items.findIndex(item=>Number(item.episode?.number)===Number(episode.number));if(index>=0){candidate.index=index;context=candidate;itemRef=candidate.items[index].ref||itemRef}}
    }else if(best?.record?.type==='playlist'){
      const id=String(best.id||'').replace(/^playlist:/,'');const playlist=state.playlists.find(item=>String(item.id)===id)||null;
      if(playlist){const candidate=playlistContext(playlist,0);let index=candidate.items.findIndex(item=>item.id===best.record.lastItemId);if(index<0)index=candidate.items.findIndex(item=>Number(item.episode?.number)===Number(episode.number));if(index>=0){candidate.index=index;context=candidate;itemRef=candidate.items[index].ref||itemRef}}
    }
    return {version:1,episode:Number(episode.number),time:Math.max(0,Number(latest.record?.currentTime)||0),itemRef:String(itemRef||''),context:lastPlaybackContextSnapshot(context),updatedAt:latest.updatedAt};
  }

  async function restoreLastPlayback(){
    if(state.current||!state.data)return false;
    let saved=readJson(LAST_PLAYBACK_KEY,null);if(!saved){saved=inferLegacyLastPlayback();if(saved)writeJson(LAST_PLAYBACK_KEY,saved)}if(!saved||Number(saved.version)!==1||saved.dismissed)return false;
    const episode=episodeByNumber(Number(saved.episode));if(!episode)return false;
    const context=rebuildLastPlaybackContext(saved.context,episode.number,saved.itemRef);
    const record=state.progress[episodeKey(episode.number)]||{};
    const savedTime=Number(saved.time),time=savedTime>0?savedTime:Math.max(0,Number(record.currentTime)||0);
    await openPlayback(episode,{start:time,context,itemRef:String(saved.itemRef||epRef(episode.number)),autoplay:false});
    const audio=playerNodes().audio;if(audio&&!audio.paused)audio.pause();
    legacyVisualSetPlayerCollapsed(true);syncCollapsedPlayerIcon();queuePlayerFloatingPositions();
    return true;
  }

  /* V2_PLAYER_TITLE_EPISODE_LINK_V2 */
  // Open the summary chapter corresponding to the current playback position.
  // Never change the source, paused state, or playhead when following the title.
  function playerTitleChapter(summary,seconds){
    const chapters=[...summary.querySelectorAll('.episode-chapter-v2')];
    if(!chapters.length)return summary;
    const time=Math.max(0,Number(seconds)||0);
    let selected=chapters[0],best=-Infinity;
    for(const chapter of chapters){
      const value=chapter.querySelector('.episode-chapter-play-v2[data-seconds]')?.dataset.seconds;
      const start=Number(value);
      if(value===undefined||!Number.isFinite(start)||start>time+0.25||start<best)continue;
      best=start;selected=chapter;
    }
    return selected;
  }
  function playerTitlePlaybackPosition(){
    const clock=playbackClock(),currentKey=state.current?.key;
    if(clock.ready&&Number.isFinite(clock.time))return Math.max(0,clock.time);
    const saved=Number(state.progress[currentKey]?.currentTime);
    if(Number.isFinite(saved)&&saved>=0)return saved;
    return Math.max(0,Number(readJson(LAST_PLAYBACK_KEY,null)?.time)||0);
  }
  // Follow chapter changes in live player time, without rebuilding the open card.
  // A deliberate manual page scroll ends following; the title re-enables it.
  const playerChapterFollow={number:0,index:-1};
  let playerChapterFollowTimer=0;
  function stopPlayerChapterFollow(){
    playerChapterFollow.number=0;
    playerChapterFollow.index=-1;
    if(playerChapterFollowTimer){clearInterval(playerChapterFollowTimer);playerChapterFollowTimer=0}
  }
  function startPlayerChapterFollow(number,index){
    stopPlayerChapterFollow();
    playerChapterFollow.number=number;
    playerChapterFollow.index=index;
    // Some Android audio/MSE paths throttle HTMLAudioElement timeupdate. Poll
    // the same clock shown in the player, only while following is enabled.
    playerChapterFollowTimer=setInterval(()=>{
      if(!document.hidden)followPlayerChapterTick();
    },450);
  }
  function playerChapterIndex(summary,chapter){
    return [...summary.querySelectorAll('.episode-chapter-v2')].indexOf(chapter);
  }
  function highlightPlayerChapter(target){
    $$('.deep-target,.player-title-current-chapter-v2').forEach(node=>{
      node.classList.remove('deep-target','player-title-current-chapter-v2');
    });
    if(!target)return;
    target.classList.add('player-title-current-chapter-v2');
  }
  function followPlayerChapterTick(){
    const number=playerChapterFollow.number;
    if(!number)return;
    if(state.view!=='episodes'||Number(state.current?.episode?.number)!==number){
      stopPlayerChapterFollow();
      return;
    }
    const card=$('#episodes-v2 article[data-episode="'+number+'"]');
    if(!card)return; // A batched rerender can temporarily replace the card.
    const summary=card.querySelector('.episode-summary-v2');
    if(!summary?.open){
      stopPlayerChapterFollow();
      return;
    }
    const clock=playbackClock();
    // The MSE player may report ready=false while its episode-relative time
    // still advances normally. That flag is not a condition for following.
    if(!Number.isFinite(clock.time))return;
    const chapter=playerTitleChapter(summary,clock.time);
    if(!chapter.classList.contains('episode-chapter-v2'))return;
    const index=playerChapterIndex(summary,chapter);
    if(index<0)return;
    const changed=index!==playerChapterFollow.index;
    const highlighted=chapter.classList.contains('player-title-current-chapter-v2');
    if(!changed&&highlighted)return;
    highlightPlayerChapter(chapter);
    playerChapterFollow.index=index;
    // A routine card refresh only needs the highlight restored, not a new scroll.
    if(changed&&document.visibilityState==='visible'){
      chapter.scrollIntoView({behavior:'smooth',block:'center'});
    }
  }
  function installPlayerChapterFollowing(){
    const audio=$('#audio-v2');
    if(!audio||audio.dataset.chapterFollowReady==='1')return;
    audio.dataset.chapterFollowReady='1';
    audio.addEventListener('timeupdate',followPlayerChapterTick);
    audio.addEventListener('seeked',followPlayerChapterTick);
    audio.addEventListener('loadedmetadata',followPlayerChapterTick);
    audio.addEventListener('playing',followPlayerChapterTick);
    if(continuousPlayer)continuousPlayer.addEventListener('update',followPlayerChapterTick);
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)followPlayerChapterTick();
    });
    let touchOrigin=null;
    document.addEventListener('touchstart',event=>{
      const target=event.target;
      if(!playerChapterFollow.number||state.view!=='episodes'||event.touches.length!==1||
         (target instanceof Element&&target.closest('#player-v2,#player-expand-v2,#player-bottom-grip-v2'))){
        touchOrigin=null;return;
      }
      const touch=event.touches[0];
      touchOrigin={id:touch.identifier,x:touch.clientX,y:touch.clientY};
    },{passive:true});
    document.addEventListener('touchmove',event=>{
      if(!touchOrigin||!playerChapterFollow.number)return;
      const touch=[...event.changedTouches].find(t=>t.identifier===touchOrigin.id);
      if(!touch)return;
      const dx=touch.clientX-touchOrigin.x,dy=touch.clientY-touchOrigin.y;
      if(Math.abs(dy)>22&&Math.abs(dy)>Math.abs(dx)*0.8){
        touchOrigin=null;
        stopPlayerChapterFollow();
      }
    },{passive:true});
    document.addEventListener('touchend',()=>{touchOrigin=null},{passive:true});
    document.addEventListener('touchcancel',()=>{touchOrigin=null},{passive:true});
    document.addEventListener('wheel',event=>{
      if(!playerChapterFollow.number||state.view!=='episodes')return;
      if(event.target instanceof Element&&event.target.closest('#player-v2,#player-expand-v2,#player-bottom-grip-v2'))return;
      stopPlayerChapterFollow();
    },{passive:true});
    document.addEventListener('keydown',event=>{
      if(!playerChapterFollow.number||event.target?.closest?.('input,textarea,select'))return;
      if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(event.key))stopPlayerChapterFollow();
    });
  }
  function showCurrentEpisodeFromPlayerTitle(){
    const number=Number(state.current?.episode?.number);
    if(!state.data||!number||!episodeByNumber(number))return;
    const playbackSeconds=playerTitlePlaybackPosition();
    stopPlayerChapterFollow();
    // Release the prior search/series filter so the requested episode can appear.
    state.query='';
    parityUi.episodeTopic='all';
    playerTitleJumpTarget=number;
    try{
      setView('episodes');
      const container=$('#episodes-v2');
      let card=container?.querySelector('article[data-episode="'+number+'"]');
      if(!card){
        readyTabLists.delete('episodes');
        renderEpisodes();
        card=container?.querySelector('article[data-episode="'+number+'"]');
      }
      if(!card)return;
      // The description stays collapsed. Open just the chapter summary.
      const summary=card.querySelector('.episode-summary-v2');
      if(summary){summary.open=true;parityTypeset(summary)}
      // Resolve the card again after the layout update in case tab rendering
      // replaced the original node during the first tap.
      requestAnimationFrame(()=>{
        try{
          if(state.view!=='episodes')return;
          let currentCard=$('#episodes-v2 article[data-episode="'+number+'"]');
          if(!currentCard){
            readyTabLists.delete('episodes');
            renderEpisodes();
            currentCard=$('#episodes-v2 article[data-episode="'+number+'"]');
          }
          if(!currentCard)return;
          const currentSummary=currentCard.querySelector('.episode-summary-v2');
          if(currentSummary){currentSummary.open=true;parityTypeset(currentSummary)}
          const target=currentSummary?playerTitleChapter(currentSummary,playbackSeconds):currentCard;
          highlightPlayerChapter(target);
          target.classList.add('deep-target');
          // Following starts only after the chapter summary is opened explicitly.
          if(currentSummary?.open&&target.classList.contains('episode-chapter-v2')){
            startPlayerChapterFollow(number,playerChapterIndex(currentSummary,target));
          }
          // Immediate scrolling avoids a lengthy smooth animation on older episodes.
          target.scrollIntoView({behavior:'auto',block:'center'});
          setTimeout(()=>target.classList.remove('deep-target'),3600);
        }finally{
          playerTitleJumpTarget=0;
        }
      });
    }catch(error){
      playerTitleJumpTarget=0;
      console.warn('Could not show the current episode summary',error);
    }
  }
  function installPlayerTitleEpisodeLink(){
    const title=$('#player-title-v2');
    if(!title||title.dataset.episodeLinkReady==='2')return;
    title.dataset.episodeLinkReady='2';
    title.setAttribute('role','button');
    title.tabIndex=0;
    const syncLabel=()=>{
      const name=title.dataset.marqueeText||title.textContent||'';
      title.setAttribute('aria-label',text('Přejít na aktuální kapitolu: ','Prejsť na aktuálnu kapitolu: ')+name);
    };
    let touchStart=null,lastHandledTouch=-Infinity;
    // On touchscreens the first tap can be consumed by a CSS hover/marquee
    // change. Handle the released pointer directly, but ignore swipes.
    title.addEventListener('pointerdown',event=>{
      if(event.isPrimary&&(event.pointerType==='touch'||event.pointerType==='pen'))
        touchStart={id:event.pointerId,x:event.clientX,y:event.clientY};
    },{passive:true});
    title.addEventListener('pointercancel',()=>{touchStart=null},{passive:true});
    title.addEventListener('pointerup',event=>{
      const start=touchStart;touchStart=null;
      if(!start||event.pointerId!==start.id||Math.abs(event.clientX-start.x)>12||Math.abs(event.clientY-start.y)>12)return;
      lastHandledTouch=performance.now();
      showCurrentEpisodeFromPlayerTitle();
    },{passive:true});
    title.addEventListener('click',()=>{
      if(performance.now()-lastHandledTouch<800)return;
      showCurrentEpisodeFromPlayerTitle();
    });
    title.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){
        event.preventDefault();
        showCurrentEpisodeFromPlayerTitle();
      }
    });
    window.addEventListener('vedatorlanguagechange',syncLabel);
    const style=document.createElement('style');
    style.dataset.v2PlayerTitleEpisodeLink='2';
    style.textContent=[
      '#player-title-v2[role="button"]{cursor:pointer;touch-action:manipulation}',
      '@media(hover:hover) and (pointer:fine){#player-title-v2[role="button"]:hover{text-decoration:underline}}',
      '#player-title-v2[role="button"]:focus-visible{outline:2px solid var(--accent);outline-offset:3px}',
      '.episode-chapter-v2.player-title-current-chapter-v2{border-radius:9px;background:color-mix(in srgb,var(--accent) 12%,transparent);outline:2px solid var(--accent);outline-offset:2px}',
      '.episode-chapter-v2{scroll-margin-top:100px;scroll-margin-bottom:210px}',
      '.episode-summary-v2.deep-target{scroll-margin-top:100px;scroll-margin-bottom:210px}'
    ].join('');
    document.head.appendChild(style);
    syncLabel();
  }
  const playerTitleOriginalSync=syncPlayerTitle;
  syncPlayerTitle=function(value){
    playerTitleOriginalSync(value);
    const title=$('#player-title-v2');
    if(title?.dataset.episodeLinkReady==='2')
      title.setAttribute('aria-label',text('Přejít na aktuální kapitolu: ','Prejsť na aktuálnu kapitolu: ')+String(value||''));
  };
  window.addEventListener('vedator-v2-ready',()=>{installPlayerTitleEpisodeLink();installPlayerChapterFollowing()});

  window.addEventListener('vedator-v2-ready',()=>{setTimeout(()=>{restoreLastPlayback().catch(error=>console.warn('Last playback restore failed',error))},0)},{once:true});

})();

