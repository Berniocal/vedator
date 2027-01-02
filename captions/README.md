# Titulky prvního dílu – doplnění podle nahrávky

První verze vycházela z poškozeného SRT v `Berniocal/vedator-test/titulky` a obsahovala 39 označených mezer a 13 nejasných bloků. Původní SRT zůstává beze změny; jeho původ a hash uchovává `previousSource` v `episode-1.json`.

Nová verze vznikla z úplného nového přepisu původní RSS nahrávky (`podcast_ep1.mp3`, přibližně 20:22,56). Faster Whisper 1.2.1 / CTranslate2 4.9.0, model `large-v3-turbo`, slovenština, CPU int8, beam 5, VAD a slovní časování. Celý výstup má 369 segmentů a 2 837 slov; následovala jazyková redakce celého slovenského znění a český překlad. Text se nedoplňoval pouhým odhadem z okolních vět starého SRT.

- `source/episode-1-asr.sk.json`: úplný nezkrácený nový strojový přepis včetně slovních časů, pravděpodobností a hashe nahrávky.
- `episode-1.json`: 272 upravených dvojjazyčných titulků pro aplikaci, původ, hash zdrojového přepisu a návaznost na všechna slova ASR (`asrWordRange`, polootevřený interval).
- `episode-1.cs.srt`, `episode-1.sk.srt`: stejné opravené titulky ve standardním SRT formátu.

V původně prázdných místech je nyní text zachycený z nahrávky. Značky chybějících/nejasných úseků a falešné opakování jedné věty jsou odstraněné. Při hudbě nebo pauzách se titulky nezobrazují. Krátké sousední fragmenty jsou sloučené a krátké titulky podle dostupné pauzy chvíli podržené, aby se lépe četly. Základem časování jsou nové slovní značky ASR v časové ose MP3, bez jednotného ručního posunu.

Jde o jazykově zkontrolovaný nový strojový přepis, nikoli o nezávislý lidský poslech celé nahrávky. Drobné chyby rozpoznání nebo časování proto mohou přetrvávat. Historická tvrzení, čísla a zjednodušení mluvčích z roku 2019 nejsou nahrazena současnými údaji ani věcně přepracována. Shoda s YouTube nebyla nezávisle ověřena poslechem.

Web načítá titulky až při otevření příslušného videa a ověřuje HTTP cache, aby se po opravě nenačetl starý soubor. Volba automatického jazyka / češtiny / slovenštiny / vypnutí se pamatuje. Text zůstává mimo iframe pod videem; nativní fullscreen samotného YouTube jej nezahrnuje.

## Přehrávač (16. 11. 2026)

V ostré aplikaci se vlastní titulky při YouTube videu překrývají uvnitř videoplochy; při MP3 zůstávají pod ovládáním. Tlačítko Čtečka zobrazí průběžné titulky na černé obrazovce, návrat je klepnutím nebo klávesou Escape. Prohlížeč se pokusí o skutečný fullscreen, jinak použije překryv. Nativní fullscreen samotného iframe YouTube vlastní titulkovou vrstvu nezahrnuje. Díly 1–4 používají při MP3 původní časové značky bez ručních posunů. Přesné indexy MP3 snímků v `audio-seek-index.json` udržují shodu při vzdáleném přeskoku i obnovení pozice; přibližná Xing tabulka se u těchto nahrávek nepoužije. YouTube si ponechává dosavadní časování.

## Stabilita přehrávání a rozsvícená obrazovka

Inline titulky i čtečka čtou aktuální pozici média; čas nepřičítají podle běhu JavaScriptového časovače. Pauza a změna rychlosti tedy nezavádějí samostatnou titulkovou časovou osu. Chybné MP3 přičítání +2 s u dílu 1 bylo odstraněno.

Při zobrazených titulcích zůstává spuštěná malá tichá MP4 smyčka, která se přesouvá do fullscreen čtečky. Samotné video o velikosti 16 px nevyhovuje velikostní podmínce Chromium VideoWakeLock (20 % plochy okna); proto se vedle něj žádá standardní Screen Wake Lock. Žádost se deduplikuje a zámek se uvolní při skrytí stránky, sbalení/zavření přehrávače či vypnutí titulků. Návrat a uživatelské gesto umožňují obnovení po uvolnění systémem. Pokud API není dostupné nebo systém žádost odmítne, tiché video zůstává jako záloha; skutečné zabránění zhasnutí záleží na prohlížeči a systému.

Produkční service worker zahrnuje titulky a pomocné video do verzované offline cache. Změna titulků i indexu MP3 ovlivní verzi cache.

`tools/test-caption-clock-browser.mjs` a příslušná GitHub Actions kontrola používají původní MP3 dílů 1–4, ověřují titulky na začátku/uprostřed/na konci, vzdálené přeskoky, změnu rychlosti, pauzu, čtečku, zachované YouTube časování a životní cyklus pomocného videa i screen zámku. Test používá skutečný dekodér Chrome a simulovaný Screen Wake Lock; nenahrazuje fyzický test zhasnutí displeje na telefonu ani nezávislý poslech všech titulků.

## Díl 5 – Jak zkoumáme vesmír (16. 11. 2026)

Nový úplný slovenský přepis vznikl z původní MP3 (1 131,23 s; SHA-256 `2008fcfd831b8663cdff193610a31cc240f68a98a7bcd666a9686d960dd14667`) pomocí large-v3-turbo. Všech 2 562 rozpoznaných slov bylo jazykově zkontrolováno a celý obsah přeložen do češtiny. Krátké fragmenty jsou spojené do 226 dvojjazyčných titulků. Starý poškozený SRT se jako text nepřebíral.

Nejisté pasáže znovu rozpoznal samostatný plný model large-v3. Tím byla obnovena i vynechaná oprava jednotek „ne kilometry, ale světelné roky“ a navazující poznámka. Mluvčího historické údaje a přeřeknutí se nepřepisují na jiné věcné tvrzení; při označení supernovy je zachováno vyslovené SN 1977A, rozpoznané oběma ASR a nezávislým akustickým modelem, přestože dříve mluví o datu v roce 1987.

Po redakci byl slovenský text zarovnán znak po znaku slovenským CTC modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`. Česká verze používá stejné začátky a konce odpovídajících vět. Index MP3 obsahuje přesné pozice snímků i pro díl 5, bez ručního posunu titulků. Po úpravě označených míst nezůstal žádný blok s průměrným skóre zarovnání pod 0,35.

Původní přepis, kontrolní rozpoznání, upravený text i akustický audit jsou uchované v `captions/source/episode-5-*` a `captions/episode-5.edited.json`. Aplikace načítá `captions/episode-5.json`; obě SRT obsahují stejné titulky. Nejde o nezávislý lidský poslech každé věty a lokální chyby rozpoznání nebo zarovnání mohou přetrvávat. Přímé porovnání YouTube zvuku s MP3 nebylo možné kvůli ochraně proti automatickému stahování; testuje se identita videa a vykreslení na jeho časové ose.


## Díl 7 – Vesmírné právo (17. 11. 2026)

Základem je úplný nový slovenský přepis původní RSS MP3 (1 723,115 s; SHA-256 `602a47266a4ceb0bdfe16129fbd65f572387a443c685835cd124b877800145dc`). Všech 3 614 slov ASR má návaznost v upraveném textu. Celé slovenské znění a český překlad byly redakčně přečteny; dvě vynechané řečové pasáže byly obnoveny z nezávislého rozpoznání modelem large-v3. Krátké navazující útržky jsou spojené do 354 dvojjazyčných titulků. Historické údaje, přeřeknutí a vlastní opravy mluvčích zůstávají zachované.

Původní pracovní postup končil chybou na samostatném slově „aj“: skript neoprávněně požadoval nejméně tři znaky pro CTC zarovnání. Oprava dovoluje skutečná krátká slova a zachovává kontroly všech slov, zdrojového hashe, monotonních časů a akustického skóre. Výsledné slovenské titulky jsou zarovnány modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`; česká verze sdílí stejné časové úseky. Číslovky jsou pro akustický model rozepsané slovy, zatímco viditelné titulky zachovávají číslice. Žádný jednotný ruční posun se nepřidává.

`source/episode-7-extra-checks.sk.json` zachovává prvních 21 nezávislých rozpoznání; `source/episode-7-final-checks.sk.json` dalších osm kontrolních oken (negace, čísla, název výboru, dialogy a nejistá krátká odpověď). `source/episode-7-alignment-checks.sk.json` přidává čtyři širší kontrolní úseky; podle nich bylo vráceno vynechané zopakování otázky a přepracován dialog o raketách. U přibližně 25:06 se nezávislé rozpoznávače neshodují; toto krátké místo zůstává výslovně označené jako nesrozumitelné. Není doplněno odhadem. Nejde o úplný nezávislý lidský poslech každé věty ani přímé akustické porovnání YouTube s MP3.

Aplikace používá `episode-7.json`, jeho české a slovenské SRT mají shodné znění i časování. Původ, upravený text, akustické důkazy a přehled nízkých skóre jsou uchovány vedle výsledku. `tools/validate-episode7-captions.py` kontroluje návaznost všech slov, totožnost upraveného a výsledného textu, audit znaků, shodu obou SRT a přesný snímkový MP3 index. Produkční service worker zahrnuje nový titulkový soubor do verzované offline cache.

## Díl 8 – Pištoľnícke krevety (17. 11. 2026)

Nové titulky vycházejí z původní RSS MP3 `https://mcdn.podbean.com/mf/web/nq2dvm/podcast_ep8.mp3` (941,61 s, SHA-256 `ebb1390d75241b0a5ffb107ffefb4bdd290771c9f18049f1fc5192ae42948cd6`). `faster-whisper large-v3-turbo`, slovenština, VAD a časování slov rozpoznal 2 365 slov v 210 pracovních blocích. Původní staré SRT nebylo považováno za důvěryhodný zdroj – obsahuje mnoho zkomolenin a rozsáhlé chybějící pasáže.

Veškerý slovenský pracovní text byl redakčně přečten, se zvláštními opravami názvů a odborného kontextu (kavitace, Casimirův jev, sonoluminiscence, plazma, krevety a symbiotické rybky); vznikl samostatný český překlad všech bloků, nikoliv přímé převzetí chybujícího strojového překladače. Problémové části se znovu rozpoznaly nezávislým modelem `large-v3` na 18 automaticky vytipovaných a 14 redakčně vytipovaných audio oknech. Takto byla z původní nahrávky obnovená i řeč přibližně 4:22–4:28, kterou původní ASR vynechal. Přípravné redakční opravy jsou archivované v `captions/source/episode-8-*`.

Finální česko-slovenské dvojice v `episode-8.edited.json` jsou rozděleny podle řeči; mobilní čitelnost byla dodatečně upravena rozdělením dlouhých bloků na slovní hranice. Slovenský text se akusticky zarovnává s originálním zvukem CTC modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`; obě jazykové verze používají stejné časy. Akustický audit je v `source/episode-8-alignment.json`, výstupní soubory jsou `episode-8.json`, `.cs.srt` a `.sk.srt`; report v `episode-8.review.json`. Přesný snímkový MP3 seek index má odpovídat původnímu RSS souboru. Browser a PWA kontroly jsou v `.github/workflows/verify-caption-clock.yml` a `.github/workflows/validate-episode8-captions.yml`.

**Rozsah ověření:** automatická akustická kontrola původního MP3 pomocí nezávislých modelů a redakční oprava textu není totéž co nezávislý lidský poslech každého slova. Při krátké nejasné vsuvce kolem 5:40 a neúplné otázce o teplotě kolem 11:07 může přetrvat nejistota; případná věta se nevymýšlela podle okolního kontextu. Přímé akustické porovnání YouTube audio stopy s RSS MP3 nebylo provedeno; samotné ID videa ani automatický browser test toto srovnání nenahrazují.

Výsledek závěrečné redakční úpravy: **210 českých a slovenských titulků**, každý maximálně ve dvou řádcích a žádný s délkou řádku nad 48 znaků. Všech 2 365 rozpoznaných slov je přiřazeno bez mezer v návaznosti a původní akusticky obnovená pasáž je vložená zvlášť. Závěrečná CTC kontrola nehlásí žádný titulek se skóre pod 0,35. Souhrnný soubor `episode-8.review.json` má stav `editorially-reviewed-acoustically-aligned-needs-independent-listening`, nikoli potvrzení úplného lidského poslechu.


## Díly 363, 362 a 361 – dávka podle YouTube (19. 11. 2026)

Dávka zahrnuje Enrica Fermiho (363), dětské FAQ (362) a Opekáčkový speciál (361). Základem jsou archivované původní slovenské titulky YouTube; u rolovaných titulků 363 jsou odstraněna pouze překrývající se opakování. Následovala redakce celého slovenského textu a českého překladu. Obě verze používají stejná akustická časování a nejvýše dva řádky po 48 znacích.

Časy vycházejí z původních RSS MP3 zarovnaných slovenským CTC modelem; anglická dětská otázka v 362 je obnovena ze zvuku, přeložena do obou jazyků a zarovnána anglickým CTC modelem. Sedm rozmístěných kontrolních oken každého dílu ověřuje shodu hodin MP3 a původních YouTube titulků. Přesné snímkové indexy MP3 se ukládají společně s titulky, bez jednotného ručního posunu.

Sporné pasáže jsou doložené nezávislým rozpoznáním large-v3, kontrolou bez VAD a u významových rozdílů i porovnáním alternativ na stejném zvuku. Několik krátkých překřikovaných nebo špatně slyšitelných fragmentů v 361 a dětská nahrávka v 362 zůstávají výslovně označeny jako nesrozumitelné; nejsou doplněné podle následné odpovědi. Věcná tvrzení ani přeřeknutí mluvčích se nepřepisují na jiný význam. Nejde o úplný nezávislý lidský poslech všech tří nahrávek.

`tools/validate-youtube-caption-batch.py` před registrací kontroluje původ zvuku, návaznost všech redigovaných slov v obou jazycích, totožnost SRT s JSON, akustické hranice, doložení nízkých skóre a přesný seek index. Zdrojové přepisy a kontrolní důkazy zůstávají v `captions/source/episode-36*-youtube-*`; aplikace načítá `captions/episode-36*.json` podle `episode-videos.json`. Nové titulky vstupují do verzované offline cache stejným způsobem jako starší díly.


## Video a vlastní titulky přes celou obrazovku (19. 11. 2026)

Tlačítko **⛶ Celá obrazovka** pod videem roztahuje společný panel obsahující YouTube iframe i titulkovou vrstvu. Nativní tlačítko iframe je nahrazené tímto společným ovládáním, aby se titulky při zvětšení neztratily. Video se při vstupu ani návratu nepřesouvá a znovu nenačítá; zůstává čas, stav přehrávání a jazyk titulků. Panel zůstává zvětšený také při přechodu na další dostupné video. Přepnutí na MP3 nebo zavření přehrávače jej ukončí.

Pokud prohlížeč Fullscreen API odmítne nebo nemá, panel pokryje dostupnou plochu aplikace. Zpět, Escape a tlačítko Zmenšit vracejí běžné zobrazení. V obou orientacích zůstává obraz v poměru 16:9 a titulky uvnitř jeho plochy. Testy ověřují zachování iframe, času a titulků, odmítnuté fullscreen oprávnění i návrat zpět; browser kontrola zahrnuje skutečné Fullscreen API v mobilní velikosti na výšku i na šířku.


## Jednodušší ovládání, společný čas a velikost písma (19. 11. 2026)

Pod přehrávačem je jediný řádek **Titulky · Čtečka · Celá obrazovka**. Jazyk titulků se vždy řídí jazykem aplikace; samostatný výběr je odstraněn a dříve uložená volba češtiny/slovenštiny se již nepoužívá. Zapnutí a vypnutí zůstává uložené. Ve fullscreen videu iframe vyplňuje celou plochu bez vyhrazené spodní lišty; návrat zajišťuje malé tlačítko přes obraz. Přirozený poměr stran videa se nemění.

MP3, YouTube, průběžná čtečka i stránkované čtení sdílejí jednu pozici. Požadovaný čas MP3 je zachován i během čekání na metadata a při rychlém přepnutí zdroje; novější posun má přednost. Přepnutí zdroje zachovává pauzu. Listování stránkami aktualizuje společný čas, ale vstup do čtečky, změna písma a přepočet řádků jej neposouvají zpět na začátek stránky. Starší záložka čtení nepřebíjí novější pozici poslechu.

Tlačítka **A− / A+** jsou dostupná v liště čtečky také při běžném poslechu s průběžnými titulky. Velikost průběžných titulků se pamatuje samostatně od velikosti stránkovaného čtení; větší titulky mohou použít více řádků. Změna písma nepřerušuje ani neposouvá přehrávání.


## Díl 364 – Miléniové problémy 4: Hodgeova hypotéza (19. 11. 2026)

Celý archivovaný slovenský přepis YouTube I3IYM37Ko_Q (1 558 původních cue, 442 normalizovaných textových skupin) byl redakčně přečten a úplně přeložen do češtiny. Výsledkem je 692 dvojjazyčných titulků; obě SRT odpovídají JSON a mají nejvýše dva řádky po 48 znacích. Tři vynechané řečové pasáže byly doplněny podle původní RSS MP3; zahrnuté jsou i původně chybějící odpovědi v těchto pasážích.

Časování vychází ze slovenského CTC modelu comodoro/wav2vec2-xls-r-300m-sk-cv8. Překrývající se zdrojová okna s obnovenou řečí zůstávají v jednom monotónním akustickém zarovnání i přes obvyklý limit délky bloku. Sedm rozmístěných kontrolních kotev potvrzuje stejnou časovou osu MP3 a YouTube; přesný MP3 index se registruje pro původní RSS URL. Devět veřejných výroků ve Slibech má čas začátku konkrétní citované věty podle slovních hranic MP3.

Sporné úseky mají nezávislé rozpoznání large-v3, dodatečné kontroly oběma modely bez VAD a u vybraných slov akustické porovnání alternativ. 6 krátkých nesrozumitelných fragmentů zůstává výslovně označených; nepřepisují se odhadem. Nízká skóre zbývajících krátkých nebo překřikovaných úseků mají jednotlivě doložené redakční rozhodnutí. Nejde o úplný nezávislý lidský poslech nahrávky.

Povinná validace je v .github/workflows/validate-episode364-captions.yml; browser kontrola původní MP3, videa, čtečky, jazyků, seeku a offline cache zahrnuje nově i díl 364. Produkční deploy porovnává skutečné živé JSON/SRT soubory podle SHA-256 a kontroluje i aktuální audit Slibů.


## Díl 10 – Higgsův boson (20. 11. 2026)

Dokončený původní přepis RSS MP3 má 3 072 slov a je rozdělený do 296 úplných českých a slovenských titulků. Celé znění obou jazyků prošlo redakční kontrolou; poslední česká oprava odstraňuje i chyby skloňování Higgsova jména. Dvě pasáže původně vynechané ASR kolem 9:46–9:53 jsou obnovené podle nezávislých rozpoznání původní MP3. Původní formulace a negace mluvčích zůstávají zachované.

Slovenské znění je akusticky zarovnané modelem comodoro/wav2vec2-xls-r-300m-sk-cv8; česká verze sdílí stejné časy. Obě SRT odpovídají JSON, nejvýše dva řádky po 48 znacích. Původní MP3 má SHA-256 b4d944a41aa46e581453305f60bde676fd920e5a1bf5262999e2ec417f162c7e a přesný snímkový seek index. Dvě velmi krátké reakce „Fúha“ a „Áno“ mají jednotlivě doložené výjimky pro nízké CTC skóre, nikoli tvrzení o jistotě nebo úplném lidském poslechu. 31 krátkých rychle mluvených titulků přesahuje 25 znaků/s; časování se kvůli tomu neposouvá přes další řeč. Přímé akustické porovnání zvuku YouTube s MP3 nebylo provedeno.

Validator kontroluje návaznost všech slov, zdrojový hash, znakové akustické důkazy, konkrétní výjimky, SRT/JSON a seek index. Stávající browser test automaticky zahrnuje každý registrovaný titulkový díl, tedy i díl 10: původní MP3, seek, video, čtečku, jazyky a offline cache. Produkční kontrola navíc porovnává skutečné nasazené JSON a oba SRT podle hashů.

## Díl 11 – Valentýnský monopól (21. 11. 2026)

Úplný přepis původní RSS MP3 (1 005,218 s; SHA-256 `894ace9292a9bec7a0c8d5f1acc9904e9fd04fe8da2d39bb89a5bb49a1f6f428`) obsahuje 2 231 slov. Celé slovenské znění i úplný český překlad prošly redakční kontrolou. Původní pracovní překlad nebyl převzat bez úprav; schválené dvojice jsou v `source/episode-11-editorial-bilingual.tsv`. Nezávislé rozpoznání large-v3 kontroluje 19 původních a 19 dodatečných oken. Z dodatečné kontroly závěru je doplněno vynechané „Dobre. Toto bolo fajn.“ i začátek poslední věty.

Výsledných **212 dvojjazyčných titulků** je akusticky zarovnaných slovenským CTC modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`; čeština sdílí shodné hranice odpovídajících výpovědí. Žádný blok nemá průměrné CTC skóre pod 0,35. Každá verze má nejvýše dva vyvážené řádky po 48 znacích. JSON a obě SRT mají totožné časování a text. Přesný MP3 index obsahuje 963 snímkových kotev pro původní RSS URL. Krátké rychle vyslovené repliky se neposouvají přes následující řeč.

Původní formulace, negace, hmotnostní odhady, popis indukce a historická přeřeknutí zůstávají zachované; první vyslovené datum obsahuje rok 1972 a pozdější zopakování 1982. Tento rozpor potvrzuje nezávislé rozpoznání a není přepsán podle historických údajů. Kontrolní volné CTC přepisy jsou archivované vedle znakového zarovnání.

Validátor kontroluje zdrojový hash, všechna ASR slova, doložení obnovené řeči, znakové akustické hranice, shodu upraveného a finálního textu, obě SRT, registraci a přesný MP3 index. Browser kontrola zahrnuje MP3, vzdálený seek, rychlost, pauzu, oba jazyky, video a čtečku; u dílu 11 navíc zvětšení písma při šířce 360 px. Produkční nasazení porovnává živé JSON a oba SRT podle SHA-256.

Rozsah ověření: nejde o úplný nezávislý lidský poslech celé nahrávky. Oficiální video `po2qYjYHEEE` je identifikováno metadaty oEmbed; přímá stránka YouTube při ověřování vrátila HTTP 429. Zvuk YouTube nebyl přímo akusticky porovnán s MP3. Browser test s řízeným YouTube přehrávačem ověřuje zobrazení a použití časové osy, nikoli shodu obou skutečných zvukových stop.

Mobilní redakce dílu 11 (22. 11. 2026) měří každou CZ/SK variantu na skutečných prvcích přehrávače při 360/390 px a 100/130 % písma. Konkrétní vybrané zlomy jsou v `source/episode-11-layout-overrides.json`; krátké nezalomitelné dvojice slov na koncích řádků zabraňují vzniku osamoceného slova při dalším přelomení na mobilu. Mění se pouze bílé znaky, všechna slova, význam, návaznost zdroje a akustické hranice zůstávají stejné. Test se neomezuje na počty znaků v SRT.

## Díl 365 – Šedé díry (27. 11. 2026)

Výsledkem je **515 českých a slovenských titulků** z úplných archivovaných YouTube titulků `8Sr2R_DcH9k`: 1 159 původních cue, 325 redakčně přečtených skupin a tři obnovené řečové pasáže. Zahrnutý je mluvený úvod i závěr a veřejná upoutávka. Čistě neřečové anotace zůstávají ve zdrojovém auditu. Celý český překlad byl opraven po strojovém návrhu; skutečné výroky, čísla a vlastní opravy mluvčích se nepřepisují podle věcných očekávání.

Původní RSS MP3 má SHA-256 `6fbdbfabb4bf74bb2061e093722d3e59b969570cf86f50658c874fff29b24961`, 77 121 514 bajtů a délku 2 407,706 s. Sedm rozmístěných kotev má 14–24 shodných slov a podporuje společnou časovou osu s nativními YouTube titulky; žádný jednotný ruční posun není přidán. Slovenské znění je zarovnané CTC modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`, dvě obnovené anglické věty modelem `facebook/wav2vec2-base-960h`. Čeština sdílí odpovídající hranice. JSON a obě SRT mají stejné texty a časy, nejvýše dva řádky po 48 znacích. Je připojen přesný snímkový index původní MP3.

Sporná řeč byla prověřena v 65 oknech nezávislým large-v3, ve 48 kontrolních rozpoznáních bez VAD oběma modely a ve třech porovnáních konkrétních alternativ. Ze zvuku je obnovená chybějící věta kolem 30:46, anglické „And that is pretty cool“ a citace „Three quarks for Master Mark“. Doplňují se i prokazatelně vynechané části dialogu v existujících skupinách. Sedm krátkých nesrozumitelných fragmentů je výslovně označeno.

**Omezení:** krátké zdrojové „Uhm“ ve skupině 156 má CTC skóre pouze 0,0006 a oba kontrolní rozpoznávače zachytily až následující větu. Je ponecháno jako nejistá nelexikální reakce podle nativních titulků; jeho hranice nejsou vydávány za nezávisle potvrzené. Konkrétní výjimku dokládá `source/episode-365-youtube-audio-resolutions.json`. Nejde o úplný nezávislý lidský poslech ani přímé akustické porovnání zvukové stopy YouTube s MP3.

Validace je v `.github/workflows/validate-episode365-captions.yml`; browser kontrola zahrnuje původní MP3, seek, přepínání jazyků, video, čtečku, fullscreen a offline cache. Sedm výroků ve Slibech má zpřesněný čas podle slovních hranic MP3. Produkční kontrola porovnává skutečně nasazené JSON a oba SRT podle SHA-256.


## Epizoda 12 – Ľudstvo vs. epidémie

Kompletní vlastní SK/CZ titulky mají 1 271 společně časovaných bloků. Původní RSS MP3, GUID, SHA-256 a 6 790 slov úplného faster-whisper large-v3-turbo přepisu jsou doloženy v `source/episode-12-*`. Redakčně bylo přečteno celé slovenské znění a celý vlastní český překlad; staré SRT nejsou zdrojem výsledku. Všechna zdrojová slova mají souvislou návaznost. Nejasná místa a chybějící řeč prověřilo 80 různých nezávislých large-v3 oken bez VAD. Dvanáct zdrojových skupin obsahuje stručné značky nesrozumitelnosti; historická tvrzení mluvčích zůstala zachována.

Slovenský znakový CTC model `comodoro/wav2vec2-xls-r-300m-sk-cv8` zarovnal 152 redakčních akustických skupin. Audit zahrnuje všech 75 skutečných mezer a koncových úseků i 17 rozmístěných kotev. Pět jednotlivých nízkých skóre a úvodní samohláska bloku 45 mají konkrétní nezávislé doklady v `episode-12-reviewed-low-score.json`; úvodní samohláska má nejistotu začátku asi 0,5 s, citoslovce Wow asi 0,15 s. Fonetické proxy u nerozpoznané překrývající se řeči slouží jen k časování, nikoliv jako tvrzení o obsahu. Neproběhl nezávislý lidský poslech. Přesný snímkový seek index obsahuje 2 787 kotev pro skutečnou RSS URL.

Všech 1 271 bloků v obou jazycích prošlo skutečným DOM měřením MP3, videa a čtečky při 360/390 px a velikostech písma 100/130 %. Redakční volby zalomení jsou v `episode-12-layout-overrides.json`; normalizovaný text, hranice a návaznost slov zůstaly beze změny. Šest doložených tříslovných frází nemá pevné zalomení: jejich přirozený jednoslovný řádek při větším písmu byl změřen a vizuálně ověřen bez přetečení. Čtečka normalizuje zdrojové bílé znaky, její přirozené řádky tedy nevznikají pevným zlomem SRT. Snímky všech tří ploch a těchto šesti frází jsou v `episode-12-mobile-screenshots/`. U 102 rychlých bloků (152 jazykových variant) audit otevřeně hlásí přes 25 znaků/s; časy nejsou prodlouženy přes další řeč.

Identita celého oficiálního videa `ERy-fP-pcQw` byla ověřena; přímé akustické srovnání YouTube nebylo dostupné. Samostatná časová vazba videa zůstává zachována, shoda střihu ani plošný posun se nepředstírají. Finální registrace vyžaduje shodné hashe skutečného textového, akustického a mobilního auditu; vydání dále vyžaduje úspěšné CI aktuálního head SHA a ověření skutečných produkčních JSON/SRT.


## Epizoda 13 – Slnko, seno a pár faktov

Úplný přepis původní RSS MP3 (`https://mcdn.podbean.com/mf/web/ngtf68/podcast_ep13.mp3`, SHA-256 `84d76d767932cacdd0b038b80693589b70614864dc50eca1db51bf3ae25989df`) pomocí faster-whisper large-v3-turbo obsahuje 4 808 slov ve 494 původních skupinách. Celé slovenské znění i vlastní český překlad byly redakčně přečteny. Výsledných 958 CZ/SK dvojic zachovává souvislou návaznost všech zdrojových slov, původní negace, čísla, historická tvrzení a vlastní opravy mluvčích. Staré poškozené SRT nebylo zdrojem textu. Nejasná místa prověřilo 133 nezávislých large-v3 oken, včetně kontrol bez VAD; u 18 zdrojových skupin zůstává stručné označení neustálené nebo překrývající se řeči. Fonetické proxy těchto míst dokládají časování, nikoli domyšlený obsah.

Slovenský znakový CTC model `comodoro/wav2vec2-xls-r-300m-sk-cv8` zarovnal redigovaný text k původní MP3; čeština sdílí stejné hranice. Osm nízkých průměrných skóre má jednotlivě doložené původní znakové dráhy, nezávislé rozpoznání a konkrétní zbytkovou nejistotu přibližně 0,1–0,3 s. Překrývající se promluvy jsou společné bloky, nikoli uměle sériové časy. Audit zahrnuje 77 skutečných mezer, úvod, rozmístěné kotvy i závěr. Přesný snímkový seek index má 2 051 kotev pro skutečnou RSS URL. JSON a oba SRT mají totožný text i časy.

U 91 rychlých bloků (139 jazykových variant) audit otevřeně uvádí přes 25 znaků/s; řeč se kvůli vzhledu nevynechává a časy se neprodlužují přes další promluvu. Identita celého oficiálního videa `IQO-zk6Uo_c` je doložená; přímé akustické srovnání YouTube s MP3 nebylo dostupné. Samostatná časová vazba videa zůstává zachována, shoda střihu ani jednotný posun se nepředstírají. Neproběhl nezávislý lidský poslech celé nahrávky ani fyzický test telefonu.

Všech 958 bloků v obou jazycích prošlo skutečným DOM měřením MP3, videa a čtečky při 360/390 px a písmu 100/130 % v Chromium 153 i Chrome 158. Rozdíl prostředí odhalil další zalomení; konkrétní vazby byly opraveny a kontrola zopakována, bez oslabení validatoru. Výsledný audit nehlásí přetečení ani osiřelé řádky způsobené pevným zlomem. Dvanáct finálních snímků CZ/SK všech tří ploch pro bloky 728/729 bylo vizuálně zkontrolováno. Čtečka normalizuje bílé znaky a při větším písmu může přirozeně oddělit dlouhé slovo na vlastní řádek; nejde o tvrzení, že každý její řádek obsahuje více slov. Zbývající nevyváženosti mají 37 konkrétních redakčních rozhodnutí v `episode-13-mobile-balance-review.json`; žádná výjimka pro přetečení nebo pevný zlom nebyla přidána. Vybraná zalomení, přesné hashe a výsledky jsou v `episode-13-layout-overrides.json`, `episode-13-prereg-validation.json` a `episode-13-prereg-layout.json`. Registrace vyžaduje shodu těchto důkazů; vydání dále úspěšné CI přesného head SHA, bezpečný merge a kontrolu skutečných produkčních JSON/SRT a verzované offline cache.

## Epizoda 14 – Vesmírny šum

České a slovenské titulky mají 632 společných časových bloků. Výchozí slovenský přepis i překlad prošly redakcí. Časování vychází z původní podcastové MP3; kontrola zahrnula 192 akustických oken, 68 podrobných kontrol hranic a 20 nezávislých rozpoznání sporných míst. Pět krátkých nesrozumitelných míst je označeno přímo v titulcích. JSON a oba SRT sdílejí text i hranice. Přesný snímkový index obsahuje 1 719 kotev pro původní MP3.

Přehrávač a čtečka byly zkontrolovány pro oba jazyky na šířkách 360 a 390 px, s běžným i zvětšeným písmem; proběhlo dvanáct testů přetáčení skutečné MP3. U oficiálního videa je ověřena jeho totožnost a zapojení titulků v přehrávači, nikoli přímá akustická shoda jeho stopy s MP3.

Při první úpravě dílu 14 měla čitelnost přednost před doslovným střídáním titulků při každé krátké pauze. Krátké kusy jedné věty spojujeme do přirozených bloků, běžně na dvou řádcích; nevynucujeme jeden řádek. Čas mezi promluvami se využije k dočtení snímku a případně k nástupu dalšího. U dílu 14 nejsou mezi prvním a posledním titulkem žádné prázdné snímky; nejkratší titulek má 1,04 s a prostřední délka je 2,73 s. Nemění se slova ani pořadí řeči. Dlouhý neřečový úvod a závěr nejsou vyplněny domyšleným textem. Při dalším dílu kontroluj skutečný čas na přečtení a zalomení na mobilu, ne pouze shodu časů s hranicemi slov.

### Oprava časování a dvojřádků u dílů 13 a 14 (11. 12. 2026) – před úpravou dočtení

Dvojřádek není povinný. Spojují se nejvýše dva přirozeně navazující titulky; samostatná věta nebo krátká odpověď může zůstat sama. Základní hranice sloučeného titulku je začátek prvního a konec druhého, vždy z ověřených řečových časů. Až potom se vezme přesný střed každé vnitřní mezery mezi hotovými bloky: předchozí blok končí ve stejném okamžiku, ve kterém další začíná. Je-li střed mezi dvěma milisekundami, zaokrouhlí se nahoru do stejné milisekundy pro oba titulky. Mezera se tak nedělí nerovnoměrně a nepoužívá se žádný plošný posun od zvuku. Neřečový úvod a závěr zůstávají bez titulků.

Díl 13 nyní zobrazuje 926 bloků z 958 akustických časových kotev (32 přirozených spojení), díl 14 zobrazuje 698 bloků ze 703 kotev (5 spojení; mnoho kotev už samo mělo dva řádky). Zbytečné dřívější spojování čtrnáctky, které některé další fráze ukazovalo až několik sekund dopředu, tím bylo odstraněno. Pořadí i znění v obou jazycích zůstalo po normalizaci bílých znaků stejné. Výchozí řečové hranice jsou uložené odděleně v souborech `episode-13-presentation-anchor.json` a `episode-14-presentation-anchor.json`. Kontrola `tools/validate_caption_midpoints.py 13 14` z nich nezávisle přepočte všechny hranice a zkontroluje oba SRT. Shoda zvuku byla hodnocena podle původních MP3; nepředpokládá se žádný neověřený posun YouTube.

### Pauza slouží k dočtení (aktuální pravidlo, 11. 12. 2026)

Oproti předchozí verzi se mezera nedělí napůl. Po přirozeném seskupení zůstává každý titulek zobrazený přes celou následující pauzu až do skutečného řečového začátku dalšího titulku. Další text se neukazuje předem a mezi dvěma titulky nezůstává prázdné místo. Řečové hranice se uchovávají v auditní stopě; neřečový úvod a konec zůstávají beze změny. U dílu 13 jsme přirozeně spojili ještě jedno krátké pokračování, které se vejde na dva řádky při zvětšeném mobilním písmu. Díl 13 nyní zobrazuje 925 bloků, díl 14 nadále 698. Slova ani jejich pořadí se nemění.

## Epizoda 15 – Túlavé vlny

Celý slovenský přepis má 3298 zdrojových slov v 670 segmentech. Česká i slovenská znění prošla společnou redakcí. Časová kotva vychází z původní podcastové MP3. Zvuk byl prověřen znakem CTC ve 158 základních oknech, dále na výsledných titulcích a při 16 nezávislých kontrolách problematických míst. U několika nejistých úseků jsou výslovné značky nesrozumitelné řeči. Přímá akustická shoda YouTube videa s MP3 se netvrdí.

K poslechu je 435 bloků obou jazyků. Dva řádky se používají jen u souvisejících slov; vnitřní pauza slouží výhradně k dočtení předchozího titulku, další se ukáže až s řečí. Časová kotva je oddělená od zobrazovaných intervalů a obě SRT se shodují s JSON. Původní MP3 má přesný index s 1 352 body; přehrávač i čtečka byly zkontrolovány pro češtinu a slovenštinu na 360/390px se zvětšením, včetně přetáčení reálné MP3.

## Epizoda 16 – Gravitačný prak

Obě jazykové verze po společné redakci; 654 zdrojových řečových úseků, 545 zobrazených titulků. Porovnání osmi oken původní MP3 s aktuálním RSS potvrzuje stejnou časovou osu. Slovenskou časovou kotvu prošlo 159 skupin akustického zarovnání; problematická místa, čísla a úvod a konec ověřily nezávislé zvukové kontroly v 34 oknech. Shoda zvuku s YouTube nebyla akusticky ověřena.

Celá vnitřní pauza patří předchozímu titulku. Přirozené jednořádky a dvojřádky prošly kontrolou při šířkách 360 a 390 px a s větším písmem. Obě SRT se shodují s JSON; přetáčení 12 potvrzených pozic původní MP3 a čtečka prošly. Přesný seek index obsahuje 1 424 bodů.


## Díl 17: FAQ dobré otázky

Titulky mají 943 odpovídajících českých a slovenských bloků se stejnými hranicemi. Zdroj je původní podcastový MP3. Jeho identitu hlídá SHA-256 a přesný index obsahuje 2 701 snímkových kotev. Vnitřní pauza patří předchozímu titulku; následující titulek nezačíná s předstihem kvůli delší pauze. Úvod před řečí ani hudba po poslední větě se nevyplňují textem.

Oba jazyky prošly úplnou textovou redakcí. Nejisté části byly kontrolovány na výřezech z původního MP3 nezávislým modelem large-v3. Akustické hranice jsou odvozené slovenským modelem CTC; několik krátkých nerozpoznatelných útržků zůstává označených. Soubor s redakčním podkladem uchovává návaznost na 6 277 původně rozpoznaných slov, původ hlasových doplnění a rozdíl mezi řečovými a zobrazovanými hranicemi. Nejde o úplný nezávislý lidský poslech ani o přímé akustické ověření proti YouTube. Identita oficiálního videa je ověřena samostatně.

Ve skutečné nahrávce se nepodařilo doložit konkrétní odkaz na jiný dřívější díl. Odkazy na otázku položenou v témže FAQ, články a možné budoucí díly proto nejsou přidané mezi epizody. Strukturální test ověřuje shodu JSON a obou SRT, intervaly, zdroj, přesné pozice MP3 a návaznost celého přepisu.

## Díl 18: Newtonova karanténa
České a slovenské titulky vycházejí z původního podcastového MP3, nikoli z automatického posunu vůči YouTube. Úplná dvojjazyčná redakce pokrývá 760 pracovních segmentů a 4 702 zdrojových tokenů. Nezávislé akustické ověření doplnilo chybějící úvod a souvislou pasáž v části o derivaci. Nejasné části se nedoplňují domněnkami. Titulky v pauzách zůstávají na obrazovce do skutečného nástupu další řeči.

Soubor `episode-18.edited.json` uchovává zdrojovou návaznost, akustické hranice a doložené výjimky. Oba SRT a běhové JSON mají stejná slova i časy; původní RSS MP3 má 1 931 přesných kotev pro seek. Ověřená zmínka o 12. dílu je přímo v titulku, čtečce, v úvodní kapitole 02:04 a v „Číst více“. Zmínka o budoucím dílu s Einsteinem odkaz nedostala. Validátor `tools/validate-episode18-captions.py` vyžaduje stejnou vazbu, časy, zdroj i znění všech formátů.

## Díl 19: Základy modelovania epidémie
České a slovenské titulky (800 bloků) jsou načasované podle původního podcastového MP3, nikoliv podle odhadovaného posunu od YouTube. Při pauze zůstává předchozí text až do nástupu další řeči. Redakce pokrývá 1 038 segmentů a 6 074 zdrojových tokenů, včetně samostatně doloženého doplnění mluveného přechodu okolo 02:00.

Původní odkaz na 12. díl v kapitole 00:52 má teď přesnou klikací frázi. Zmínka o rozhovoru o Newtonovi a diferenciálních rovnicích patří do kapitoly 02:46 a míří na 18. díl, který byl zveřejněn dříve. Oba prokliky fungují v titulcích, čtečce, shrnutí i Číst více. Doplňková kontrola vyžaduje shodu obou SRT, přesného 2 367bodového snímkového MP3 indexu, skutečných úseků a příslušných kapitol.

## Díl 20: Veľkonočné tradície
České a slovenské titulky (638 bloků) jsou časované proti originálnímu podcastovému MP3. Titulek v přirozené pauze zůstává až do začátku následující řeči. Redakce pokrývá 961 pracovních segmentů a 4 887 zdrojových tokenů. Samostatně byl doložen a obnoven úvodní přechod o vzdáleném nahrávání a článku, který chyběl v prvním ASR. Obě SRT odpovídají běhovému JSON; přesný seek index má 2 191 snímkových kotev.
Audit neprokázal konkrétní odkaz na už dříve vydaný díl podcastu. Zmínky o tematických článcích, samostatné přednášce a možných budoucích dílech se nezaměňují za epizodové odkazy.


## Díl 21: Mapovanie morského dna
České a slovenské titulky (443 bloků) pokrývají 1 137 pracovních segmentů a 3 783 zdrojových slov. Jsou akusticky zarovnané podle původního podcastového MP3, které přehrává Bernio, s přesným indexem 1 603 snímkových kotev. Řeč z nezávislého ověření doplnila chybějící úvod příkladu se sonarem u zvířat a dvě krátké reakce. Vnitřní pauza slouží k dočtení právě zobrazeného titulku. Obě SRT odpovídají výstupnímu JSON. Identitu oficiálního videa jsme ověřili, neproběhlo samostatné akustické porovnání videa s MP3.

Úplná redakce neprokázala zmínku o konkrétním už vydaném dílu Vedátorského podcastu. Obecné odkazy na starší blog, vědecký článek a dokumentární filmy nejsou odkazy na další epizody.

## Díl 32 – Hledání mimozemského života II: Život ve sluneční soustavě

České a slovenské titulky (988 dvojjazyčných bloků) z redakce úplného přepisu originálního RSS MP3. Zvuk má SHA-256 `83f53d5085d583b5323d3a960f0999404fd8fa99c333b10d672acc2cc60ca3a4`, úplný seek index a CTC zarovnání na jeho čas. Oba jazyky používají stejné začátky; při pauze zůstává předchozí titulek. Oficiální video potvrzuje iframe původního článku Vedátora; zvuk YouTube nebyl přímo porovnán s MP3. Nejde o úplný nezávislý lidský poslech.

Doložené odkazy mají přesnou původní frázi v českých i slovenských titulcích a čtečce, v dané kapitole shrnutí a v soupisu pod Číst více. Dříve registrované článkové vazby jsou zachovány. Doloženo 10 časovaných odkazů na 4 různé starší díly. Titulky původní výroky neaktualizují podle dnešních tvrzení; spekulace mluvčích zůstávají spekulacemi.

## Díl 33 – Fyzika piva

Zdrojem je původní podcastový MP3 z RSS (2 082,415 s dekódovaného zvuku, SHA-256 `b186cbeeaf4445287603701c661d0b836bf80109ec0f88ff8d0c1ed18968b27b`). Nový slovenský přepis pomocí faster-whisper large-v3-turbo a časování po slovech pokrývá všech 18 pracovních bloků, 969 zdrojových segmentů a 5 295 slov. Slovenská redakce i český překlad prošly celý přepis; slabé pasáže se kontrolovaly nezávislým modelem large-v3 bez VAD. V závěru se tak obnovilo mimo jiné poděkování za podporu, které první rozpoznání vynechalo. Přeřeknutí a dobová tvrzení mluvčích se věcně nepřepisovala.

Výsledných **775 českých a slovenských titulků** používá stejné časy z akustického zarovnání slovenským CTC modelem `comodoro/wav2vec2-xls-r-300m-sk-cv8`. Přesný MP3 index má 2 066 kotev; během řečových pauz zůstane vidět předchozí titulek až do skutečného začátku následujícího. Vnitřní mezery se nevyplňují předčasným titulkem a závěrečná hudba je bez titulků. Zalamování se ověřilo v Chromium na 360 a 390 px v obou jazycích, při normálním i větším písmu.

Čtyři doložené zmínky o třech starších dílech (13, 27, 30) jsou v titulcích, čtečce, v seznamu pod Číst více a v příslušných kapitolách. Pro výklad fotosyntézy před kapitolou o kvašení přibyla samostatná krátká kapitola; všech 14 předchozích kapitol zůstává. Zmínky o festivalové přednášce, knize a článcích nejsou podcastové odkazy.

`tools/validate-episode33-captions.py` kontroluje shodu původního MP3, registrace, akustických časů, textu i obou SRT, návaznost na zdrojová slova a přesná přiřazení odkazů. Ověřená je identita zveřejněného YouTube videa; jeho zvuk se přímo s podcastem neporovnával. Akustická kontrola modely ani kontrola v prohlížeči nenahrazují nezávislý lidský poslech celého dílu.

## Díl 34 – Neutrína

Česká i slovenská stopa obsahuje 792 úplných redigovaných dvojjazyčných bloků z původního podcastového MP3, které používá přehrávač. Jeden slovenský strojový přepis se slovními časy prošel úplnou redakcí a překladem do češtiny; nejasné pasáže byly porovnány samostatným rozpoznáním v původním zvuku. Obě stopy používají hranice slovenského akustického CTC zarovnání. Během vnitřních pauz zůstává předchozí titulek do začátku následující řeči, bez vyplňování hudebního úvodu a konce.

Registrace zachovává původní RSS GUID, původní MP3, oficiální video a všech 19 dřívějších kapitol. MP3 má reprodukovatelný snímkový index; české a slovenské SRT mají totožné hranice i text jako aplikace. Odkazy vycházejí ze skutečných zmínek v původním MP3 a jsou ve správných kapitolách, pod Číst více, v titulku i ve čtečce. Nejde o nezávislý lidský poslech celého zvuku. Zvuk na YouTube nebyl přímo akusticky srovnán; ověřena je identita oficiálního videa.

## Díl 35 – FAQ Dobré otázky 3

České a slovenské titulky vycházejí z originálního RSS MP3 (63 451 630 B, SHA-256 `19a35350bcbdb5a3a58e41dabcb3027bee207b52202fbd2f91d7f318cfb48460`). Vazba zachovává všech 6 869 rozpoznaných slov z 25 částí; úplnou redakci doplňuje nezávislé rozpoznání původního zvuku v nejistých úsecích. Výsledných 870 dvojjazyčných titulků používá časovou osu původního MP3, slovenské znakové CTC a 2 951 snímkových kotev. Vnitřní pauza patří předchozímu titulku a následující promluva se neukazuje dřív. Obě SRT odpovídají vydanému JSON.

Ověřené prokliky vedou na ISS v dílu 30 a na dvě zmínky o dílu 32, v kapitolách 7:34 a 36:08. Další skutečná zmínka o neutrínech v úvodu zůstává bez prokliku, protože jí současné FAQ nenabízí odpovídající kapitolu. Žádná z 15 původních otázek ani její odkaz se nemění. Kontrolní přehrání používá originální MP3; přímé akustické porovnání s YouTube ani nezávislý úplný lidský poslech nebyly provedeny.

## Díl 36 – Hledání mimozemského života III: Exoplanety

České a slovenské titulky vycházejí z originálního RSS MP3 (69 225 840 B, SHA-256 `c61820d437353e8ccabcab94f2ea27714f1bb0e642db58b8f1897add59526061`). Původní slovní přepis zachovává návaznost na všech 10 119 rozpoznaných slov v 34 blocích. Nejasné části a chybějící krátké reakce byly znovu ověřeny v původním zvuku nezávislým rozpoznáním bez detekce řeči. Doložené odchylky jsou v redakčním auditu; při slabém rozpoznání se text nedoplňuje odhadem.

Výsledných 1 252 párů českých a slovenských titulků používá časovou osu originálního MP3. Slovenština byla akusticky zarovnaná ve 190 časových oknech, čeština používá odpovídající stejné hranice. Při pauze zůstává předchozí titulek až do nástupu další řeči. JSON a obě SRT používají stejné hranice i text. Přehrávač má pro tento soubor index 4 004 MP3 kotev. Titulky byly zkontrolovány v obou jazycích při 360 a 390 px i se zvětšeným písmem; při nativním MP3 přehrání prošly vzdálený přesun, změna rychlosti, pauza a čtečka.

Sedm skutečných zmínek o dílech 13, 27 a 32 je v příslušných kapitolách, v titulcích a čtečce; pod Číst více je odkaz na každý cíl jednou. Úvodní rekapitulace má vlastní kapitolu a začátek kapitoly o biosignaturách je přesunut k její mluvené úvodní větě. Ověřen je původní podcastový MP3 a totožnost oficiálního videa. Přímé akustické porovnání zvuku s YouTube ani nezávislý úplný lidský poslech nebyly provedeny.

## Díl 37 – Komety, asteroidy, meteoroidy a bolidy

České a slovenské titulky vycházejí z originálního Podbean MP3 přehrávaného na Berniu (60 429 408 B, SHA-256 `419b7fdfa41496b36523d30e0f826b8c0a46651347209b0b32a98ab74456e8cb`). Časování se nevztahuje na novější zrcadlo RSS. Podklady pokrývají 8 522 slov v 30 zdrojových blocích a 170 původních akustických oknech.
  
Všech 960 párů používá časovou osu původního MP3, při pauze zůstává předchozí titulek. Souhlasí časování i obě jazykové stopy SRT. Přesný posun v přehrávači používá 3 484 původních MP3 kotev. Titulky byly zkontrolovány při 360 a 390 px v obou jazycích, při běžné i zvětšené velikosti, v MP3, videu i čtečce. Přehrávač prošel vzdáleným přetočením, změnou rychlosti a pozastavením v původním zvuku. YouTube je ověřený řízeným browserovým testem, bez přímého zvukového porovnání.

V epizodě zazněla zmínka o 18. dílu (Newtonova karanténa) a dvakrát o 32. dílu (hypotéza přenosu života z Marsu a dřívější oprava polohy Ceres). Odkazy směřují přímo z titulků, čtečky a příslušných kapitol. V popisku je každý cíl pouze jednou.

## Díl 38 – Nejkrásnější experiment

Obě jazykové stopy jsou redigované a zarovnané k originálnímu Podbean MP3 přehrávanému na Berniu (29 188 075 B, SHA-256 `e7a4e25e92f4e02c152c801ec868e676e07fe16383c739d18eef406d4a493f27`). Aktuální zrcadlo RSS nebylo zaměněno za původní časovou osu. Redakce pokrývá 4 067 slov v 15 zdrojových blocích, akustická kontrola 78 oken a snímkový index 1 628 kotev.

542 českých a slovenských bloků používá stejné časy. Pauza se nechává na dočtení předchozího titulku, oba SRT odpovídají datům přehrávače. Ověřeno na šířkách 360 a 390 px i při zvětšeném písmu v MP3, videu a čtečce; ověřeno také skutečné vzdálené přetočení originálního MP3. Zvuk YouTube nebyl přímo porovnán.

Po úplné kontrole nebyl doložen jednoznačný odkaz na jiný vydaný díl. Tematicky související zmínky o magnetech nebo Higgsově bosonu se proto nepropojují odhadem.
## Díl 40 – Signál od mimozemšťanů

928 českých a slovenských titulků vychází z redakce 7 415 slov z původního podcastového MP3, s přesným indexem 3 195 snímkových kotev. Slovenskou řeč jsme zarovnali proti původnímu zvuku; krátký anglický vstup má samostatně porovnanou časovou osu. Obě SRT používají stejné hranice jako JSON. Při pauze zůstává předchozí titulek do nástupu další řeči.

Ověřené odkazy vedou na díly 36, 28 a 25. V titulcích a čtečce jsou u původních zmínek a ve shrnutí uvnitř příslušných kapitol. Akustické porovnání s videem na YouTube nebylo provedeno.

## Díl 41 – Je vesmír hologram?

722 českých a slovenských bloků vychází z redakce 5 763 slov a 152 akustických oken originálního Podbean MP3 přehrávaného na Berniu. Obě jazykové stopy mají stejnou časovou osu, přesný index MP3 má 2 567 kotev. Kde se v původním zvuku prokázala chybějící řeč, je obnovená včetně krátké anglické ukázky o kvantovém systému. Další titulek nezačíná během pauzy, ale až s další promluvou; oba SRT odpovídají výstupnímu JSON.

Obě verze prošly kontrolou zalamování ve videu, v MP3 a ve čtečce při 360 a 390 px i se zvětšeným písmem. Audit nenašel jednoznačný odkaz na už vydaný díl. Obecné připomínky Bekensteina a Maxwella zůstávají bez odkazu. Identita oficiálního videa je ověřena, jeho zvuk nebyl přímo porovnán s MP3.

## Díl 42 – Jak velký je vesmír?

České a slovenské titulky vycházejí z původního podcastového MP3, které používá přehrávač (42 365 136 B; SHA-256 `bfbc0d11ad137846d251d28c1bf6547a05862bd73a2593f9d65f422acb7b813d`). Po 5 967 slovech v primárním rozpoznání následovala dvojjazyčná redakce a kontrola nejasných úseků na původní nahrávce. Titulky v obou jazycích mají společné hranice podle akustického zarovnání slovenštiny. Pozice v MP3 podporuje 2 381 kotev. V pauze zůstává předchozí titulek až do další promluvy. Česká i slovenská SRT odpovídají výstupnímu JSON.

Tři ověřené zmínky propojují díly 13 (paralaxa Měsíce), 36 (Dopplerův jev u světla) a 14 (reliktní záření). Každý proklik patří do správné kapitoly a je dostupný v titulku, čtečce a soupisu pod Číst více. Oficiální video je ověřené podle identity. Přímé akustické porovnání zvuku videa ani samostatný lidský poslech celého podcastu neproběhly.

## Díl 43 – Záhada všudypřítomné jedničky

Celých 923 českých a slovenských titulků vychází z původního podcastového MP3, které používá přehrávač (50 166 115 B, SHA-256 `86819459e9acff3c6a6f6002d92ea4972bb7ab5997ee6236d32b2cc73457ad9a`). Primární přepis obsahuje 6 936 rozpoznaných slov. Po dvojjazyčné redakci jsou slovní hranice akusticky zarovnané k originálu; MP3 má 2 773 snímkových kotev. V pauze zůstává předchozí titulek až do další promluvy. Česká i slovenská SRT mají totožné hranice jako titulky v aplikaci.

V kapitole od 12:10 mluvčí výslovně odkazují na předchozí díl o rozpínání vesmíru (#42). Odkaz je v kapitole, v titulku, ve čtečce a v soupisu pod Číst více. Oficiální video je ověřené podle identity. Přímé akustické porovnání zvuku videa ani samostatný lidský poslech celého podcastu neproběhly.

## Díl 44 – Ig Nobelovy ceny (29. 9. 2020)

Původní veřejná podcastová MP3 má 25 697 094 bajtů a SHA-256 `8327f421b97876a816c555e2b2197e930b96daa736c0bfd1e101e5d2aca1b711`. Celý původní přepis (3 440 slovních pozic) byl redakčně zpracován ve slovenštině a přeložen do češtiny. Stopu tvoří 473 společně časovaných dvojic. JSON i obě SRT používají stejné texty a časové hranice. Viditelný titulek zůstává během vnitřní pauzy až do začátku následující promluvy. Přesná registrace MP3 obsahuje 1 441 snímkových kotev.

Slovenský text byl zarovnán k originálu v 84 CTC oknech. Audit využil 45 nezávislých oken large-v3 bez VAD a 31 lokálních porovnání kandidátních formulací. Dvě krátké nesrozumitelné pasáže jsou označeny, nikoli doplněny odhadem. Nejde o nezávislý lidský poslech celé nahrávky. Ověřená identita oficiálního videa je `7Mn73MiJh2E`; přímé akustické porovnání jeho stopy s MP3 nebylo provedeno. Kontrola celého zdroje nepotvrdila žádný odkaz na konkrétní dříve vydanou epizodu.

## Díl 45 – Drakeova rovnice a zpráva pro mimozemšťany (6. 10. 2020)

České a slovenské titulky jsou načasované podle registrovaného původního podcastového MP3 (35 320 906 bajtů, SHA-256 `445360b8b4d020dd14f70d2aa7c8c6e37831a1862109deeae7cf72cb00c812f3`). Vycházejí ze 4 797 slovních pozic prvotního rozpoznání. Redakce a akustická kontrola doplnily také původní krátké anglické vystoupení a několik přehlédnutých replik. Ve vnitřních pauzách je vidět předchozí titulek až do následující promluvy. Česká i slovenská SRT odpovídají výstupnímu JSON. Přesná registrace MP3 má 1 918 snímkových kotev.

Dvanáct samostatných zmínek odkazuje na díly 27, 32, 36 a 40. Prokliky jsou v příslušných kapitolách, v titulcích a ve čtečce; přehled pod Číst více uvádí každý díl jen jednou. Oficiální video `omHmXxgFr5Y` bylo ověřeno podle identity, nikoli přímým porovnáním jeho zvuku. Akustické ověření nahrávky nepředstavuje samostatný lidský poslech celého dílu.

## Díl 46: Nobelovy ceny za rok 2020

- Obě jazykové stopy jsou zpracovány z původního podcastového MP3, s časováním podle zdrojového zvuku.
- Pět doložených zmínek je propojeno s díly 6, 44, 45, 42 a 9, vždy v odpovídající kapitole, v titulcích a ve čtečce.
- Ověřena shoda SRT a webové stopy, přehrávání původního MP3, přetáčení a čitelnost na displejích o šířce 360 a 390 px.

## Díl 47: Fyzika létání

- Obě jazykové stopy jsou zpracovány z původního podcastového MP3, s časováním podle zdrojového zvuku.
- Doplněné ověřené zmínky: 2.
- Ověřena shoda SRT a webové stopy, přehrávání původního MP3, přetáčení a čitelnost na displejích o šířce 360 a 390 px.

## Díl 48: Temná energie

- Obě jazykové stopy jsou zpracovány z původního podcastového MP3, s časováním podle zdrojového zvuku.
- Doplněné ověřené zmínky: 3.
- Ověřena shoda SRT a webové stopy, přehrávání původního MP3, přetáčení a čitelnost na displejích o šířce 360 a 390 px.

## Žijem vedu 2 – Marek Schwendt

- Obě jazykové stopy vycházejí z původního podcastového MP3, s ověřeným snímkovým indexem.
- Dvě doložené zmínky o prvním speciálu s Petrou Hamerlík mají odkazy v příslušných kapitolách, v titulcích a ve čtečce.
- U videa byla ověřena oficiální identita; přímé porovnání zvuku videa s MP3 neproběhlo.

## Díl 49 – Hledání mimozemského života VI: Fermiho paradox

Úplné české a slovenské titulky (1085 dvojic) vycházejí z původní podcastové MP3. Zachovávají význam, číselné údaje i vlastní opravy mluvčích; dvě krátká nejasná slova jsou označena, nikoli doplněna odhadem. Přirozená zalomení a zvukové hranice byly ověřeny v původním přehrávači, videopohledu a čtečce. Nejde o přímé nezávislé srovnání zvuku na YouTube ani o úplný nezávislý lidský poslech.

Šest doložených zmínek vede na pět starších veřejných epizod. Oba odkazy na díl 40 mají vlastní čas i kapitolu; v přehledu pod popisem se zobrazí jen jednou.

## Díl 50 – Udržitelnost: (ne) je to velká věda

1291 dvojic českých a slovenských titulků vychází z původní podcastové MP3. Dvě opravdu nejasná místa jsou označená. Akustické hranice jsou odlišené od doby zobrazení: do další promluvy zůstává na obrazovce předchozí text. Kontroly pokrývají mobilní přehrávač i čtečku. Přímé nezávislé srovnání se zvukem YouTube se neprovedlo.

Odkaz na první díl je doložený původním zvukem a vložený přímo do příslušné kapitoly, titulku i čtečky.

## Veřejný speciál 1514 – Udržateľnosť, prípadová štúdia: IKEA

687 českých a slovenských titulkových dvojic podle původního podcastového MP3, s pěti krátkými označenými nejasnými úseky. Doba zobrazení využívá pauzy na dočtení předchozího titulku, aniž by další předbíhal řeč. Sedm doložených zmínek vede na díly 50, 33 a 30; odkazy jsou přímo v odpovídajících kapitolách, titulcích a čtečce. Nezávislé akustické srovnání s YouTube se neprovedlo.

## Díl 51: Dobré otázky 4

Titulky vznikly z původní podcastové nahrávky MP3. Úplný slovenský přepis je jazykově redigovaný a akusticky zarovnaný k téže nahrávce; česká a slovenská stopa mají společné hranice promluv. Oba SRT se shodují s 988 bloky zobrazenými v aplikaci. Dvě krátká nerozpoznatelná místa jsou označená, místo aby se slova doplnila odhadem. Čas na dočtení v pauze patří předchozímu titulku. Registrace používá přesný MP3 index s 2 673 kotvami. Samostatnou akustickou shodu s obrazem na YouTube tento postup neověřuje. V přehrávači při výchozím písmu jsou nejvýše dva řádky. Při zvětšení mají některé dvou- nebo tříslovné fráze nevyhnutelné přirozené zalomení bez vloženého zlomu; přesné případy jsou doložené v kontrole mobilního vykreslení pro obě jazykové stopy.

Šest odkazů na dřívější pořady je u přesného titulku, ve čtečce a u příslušné otázky ve shrnutí. Tři zmínky z úvodní části nejsou přiřazené k nesouvisející otázce: současná FAQ šablona nemá vlastní kapitolu pro tento úvod.

## Díl 52 – Jaká je maximální teplota ve vesmíru?

Česká a slovenská stopa byly redakčně připraveny podle původního podcastového MP3, nikoli odhadem posunu YouTube. Při dvou průchodech původní nahrávkou byly věty zarovnány slovenským CTC a nejisté pasáže zkontrolovány nezávislým strojovým přepisem. Nejasný zvuk nebo nedoložené slovo je označeno místo odhadu. Uvnitř epizody zůstává předchozí titulek přes pauzu až do skutečného začátku následující promluvy. Český a slovenský SRT a aplikace mají stejný text a časování. Kapitola o Hagedornovi odkazuje na původní díl o kosmickém záření; další neurčitou zmínku o kvantové mechanice nepřiřazujeme naslepo. Přímá akustická shoda s YouTube nebyla nezávisle ověřena.

## Speciál 1513 – Prečo je v nealko pive alkohol?

Česká a slovenská stopa vycházejí z původního podcastového MP3, nikoli z odhadovaného posunu videa. Časová osa má 2 132 přesných kotev, obě jazykové stopy 673 společných bloků. Redigovaný slovenský text je zarovnaný k nahrávce; český překlad zachovává odpovídající promluvy a časy. Pauzy patří předchozímu titulku. Nejistá slova jsou označená, nikoli doplněná odhadem. Přepis s návazností na 4 808 původních rozpoznaných slov a výsledky kontrol jsou v `captions/source/episode-1513-*`. Tři vyslovené zmínky vedou na díl 33 a odkaz se zobrazuje v čase promluvy i v příslušné kapitole.

Při výchozím písmu jsou v přehrávači nejvýše dva řádky; při zvětšení se některé fráze přirozeně zalomí. Dvě delší slovenské řádky se záměrně zalamují automaticky, aby pevný zlom na mobilu nevytvořil samostatné slovo. Původní MP3 byl ověřen akusticky a v přehrávači. Samostatnou akustickou shodu s YouTube ani úplný nezávislý lidský poslech netvrdíme.


## Díl 267 – Jürgen Schukraft

800 českých a slovenských bloků vychází z původního podcastového MP3, se slovenským úvodem a závěrem a anglickým rozhovorem. Zdrojová slova a akustická evidence jsou uloženy v `captions/source/episode-267-*`; neurčitá slova jsou označena, 13 nejistých řečových konců je v auditu ponecháno bez přesného tvrzení. Po ověření širšího písma na mobilu byly některé bloky redakčně přelomeny a patnáct rozděleno na doložené akustické hranici; obsah zůstal zachován. Mezi pořadem a mluvenou upoutávkou na konci je skutečná hudební mezera. Přímé akustické srovnání s YouTube ani nezávislý lidský poslech nebyly provedeny. Odkazy směřují na díly 10, 163 a 225.

## Díl 234 – David Eicher (STARMUS interview)

Dvojjazyčné titulky vycházejí z úplného slovně časovaného anglického rozhovoru a slovenského úvodu/závěru v původním RSS MP3. Uložený audit dokumentuje zdrojový hash, návaznost všech 7 732 slov, 183 původních nativních CTC skupin, 28 nezávislých kontrolních přepisů, redakční opravy, skutečná zobrazovaná a řečová časování, zdrojově podložené rozdělení titulků a dva ověřené odkazy na související epizody. Ověření neznamená nezávislý lidský poslech všech slov ani akustickou shodu YouTube s MP3. Mobilní kontrola je vázána na přesný hash zveřejněné stopy; oba SRT sdílejí časy a text.

### Česká a slovenská terminologie

Na Janovo přání používej v titulcích pro částicová zařízení „urychlovač“ / „urýchľovač“ místo „srážeč“ / „zrážač“ (např. protonový urychlovač). Pojmy označující vlastní srážky částic se nemění.

## Díl 236 – Steven Chu (STARMUS interview)

960 českých a slovenských bloků vychází z doloženého nativního slovního časování anglického rozhovoru a slovenského úvodu/závěru. Audit zahrnuje 7 294 zdrojových slov, 208 nativních skupin, 95 redakčních rozhodnutí, 110 ověřených začátků a 24 konců, sedm rozhodnutí o mezerách (zachovány dvě skutečné programové mezery), přesný MP3 index s 3 139 kotvami a úplnou mobilní kontrolu ve třech fontových sadách. Oba SRT mají totožný text a časy jako JSON. Nezávislé akustické ověření shody YouTube s MP3 ani úplný lidský poslech netvrdíme. Nebyla nalezena jednoznačná zmínka o dříve vydané epizodě, která by opravňovala nový odkaz. Shrnutí zachovává 25 původních kapitol a doplňuje jednu původním zvukem doloženou kapitolu v čase 49:36.

### Epizoda 238 – Kip Thorne (STARMUS)

České a slovenské titulky z původního registrovaného RSS MP3. 593 dvojjazyčných úseků, 4 627 zdrojových slov, nezávislé časování a kontrola skutečného mobilního zobrazení ve třech sadách písem. Původní MP3 má délku 1989,955918 s. YouTube ID je ověřené, shoda zvukových stop nikoli. Odkaz na dřívější rozhovor se Stevenem Chuem (236) je doložen konkrétní pasáží v obou nahrávkách.

## Díl 368 – Fotky černých děr (23. 12. 2026)

Úplné dvojjazyčné titulky vznikly z přesné původní veřejné RSS MP3 (SHA-256 `402d64fbdb3a260bab2344ba1f6d68510eb22d094391d1fb5099ae8c77772f66`), protože standardní veřejná stopa YouTube vrátila prázdný obsah. Nejde o stažené titulky YouTube. Původní slovenská řeč byla redigována a přeložena, 8 015 zdrojových slov zarovnáno ve 209 oknech slovenského CTC; cílené nezávislé ASR ověřilo nejasná místa. Přetrvávající nesrozumitelné zvuky jsou označeny, nejistý text se nedoplňoval odhadem. Přímá akustická shoda YouTube s MP3 není nezávisle ověřena; bez odhadovaného posunu.

Titulkový soubor je samostatně načítán pro konkrétní epizodu. Přesný seek index, zdrojový audit, shoda obou SRT, layout a PWA jsou kontrolovány.

### Epizoda 240 – Carole Mundell (STARMUS)

602 českých a slovenských titulkových bloků vychází z původního registrovaného RSS MP3 (SHA-256 `75bc3d797d33223e7d53a087e8412fa267dfa283a2bd667ee9483c4306060621`). Audit dokumentuje 4 718 zdrojových slov, 97 nativních anglických/slovenských CTC skupin, 59 redakčních a 45 cílených nezávislých ASR přepisů pro časování, obnovené krátké promluvy a 1 419 MP3 seek kotev. Nejistá krátká místa jsou označena, oba SRT sdílejí přesný text a časy s JSON. Ověřeno na skutečném mobilním zobrazení ve třech fontových sadách. Původních deset dvojjazyčných kapitol je zachováno; nebyl doložen žádný konkrétní odkaz na starší veřejný díl. YouTube ID je ověřeno, nezávislá akustická shoda YouTube s MP3 a úplný lidský poslech nikoli.

### Epizoda 242 – Brian Greene (STARMUS)

326 dvojjazyčných titulkových bloků vychází z původního registrovaného RSS MP3 (SHA-256 `49d88cacd0668369f8d3e9c9368078fe1218cc7646bb219b4240e219d46ed85b`). Pokryto je 2 682 původních zdrojových pozic a 2 687 přijatých slov včetně doložených obnovených a odmítnutých ASR artefaktů. Akustické časování bylo ověřeno ve 62 nativních CTC skupinách a 24 cílených nezávislých přepisech; všechny 87 označené hranice byly jednotlivě posouzeny. Přesný seek index má 904 kotev. Oba SRT a JSON sdílejí text a časování. Na úzkých displejích byly ověřeny oba jazyky a dvě velikosti písma ve třech fontových sadách; u zvětšeného písma existuje jediná zdokumentovaná přirozeně zalomená tříslovná fráze v obou jazycích, bez ořezu. Čtečka byla opravena měřením skutečné šířky vykreslených řádků; 60 264 kontrol dílů 240, 242 a 367 prošlo bez ořezu. Přidáno deset dvojjazyčných kapitol. Nebyla doložena konkrétní zmínka o dříve vydaném dílu. Oficiální YouTube ID je ověřeno, nezávislá akustická shoda YouTube s MP3 ani úplný lidský poslech nikoli.
