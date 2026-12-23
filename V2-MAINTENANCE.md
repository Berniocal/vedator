# Vedátor V2 – bezpečný postup úprav obsahu

Tento dokument je technický návod pro další úpravy V2. Cíl je nepřidávat další runtime patch soubory do stránky a nerozbít vazby mezi epizodami, FAQ otázkami, neotázkami, překlady a sériemi.

## Základní pravidlo

Kanonickým katalogem veřejné V2 je `content-v2.json`. Běžný úvodní seznam navíc používá menší, při nasazení odvozený `content-v2-start.json` s prvními 20 plnohodnotnými kartami; nejde o další ručně udržovanou kopii. Staré soubory typu `episode-XXX-summary.js`, `episode-translations-*.js`, `question-translations-*.js` a `nonquestions-data.js` jsou zdrojová data pro build; V2 je nesmí za běhu dynamicky připojovat jako další `<script>`.

Po změně zdrojových dat se vždy znovu sestaví `content-v2.json` a musí projít všechny V2 testy.

## Rychlé načítání

Při dočtení archivu neměň již zobrazené karty, jejich rozbalení, zaměření ani pozici v seznamu. Další karty se přidávají po 20. Hledání a ovládání musí pracovat s úplnými výsledky, ne jen se zobrazenou dávkou.

U Slibů je kanonickým zdrojem `sliby/index.html` s plným auditem. Produkční příprava nejprve aplikuje ověřené kategorie a ruční hodnocení. Vytvoří úplný lehčí index skutečných karet a hledání pro stejný iframe, samostatný plný podklad pro export a automatické výsledky pro administraci. První dávku a rozbalení neblokuje dodatečné stažení exportu. Ruční výsledky pro běžný přehled nesmějí přepsat zdroj automatického hodnocení v administraci. Při úpravě projevených údajů karty aktualizuj i projekci v `tools/prepare-production-sliby.cjs` a spouštěj `tools/test-sliby-progressive-browser.mjs` nad produkčně připravenou verzí.

## Nové epizody

Automatický workflow `.github/workflows/update-podcast-feed.yml` denně stáhne RSS do `episodes.json` a pak spustí:

1. `node tools/build-content-v2.mjs`
2. `node tools/augment-v2-episode-descriptions.mjs`
3. `node tools/augment-v2-full-descriptions.mjs`
4. `node tools/augment-v2-parity-content.mjs`
5. `node tools/test-content-v2.mjs`
6. `node tools/test-v2-faq-integrity.mjs`

Teprve potom se mají commitnout `episodes.json` a `content-v2.json`.

### Redakční kontrola před dokončením nového dílu

Samotné přidání z RSS není hotový díl. Ověř celý veřejný přepis a identitu nahrávky, oba jazyky popisu, kapitol a titulků, formát FAQ podle obsahu, relevantní série, oficiální video a skutečné odkazy na starší díly. Odkaz patří přímo do kapitoly, kde zazněl; nejasný cíl nehádej.

Pro každý nový veřejný díl samostatně zaznamenej do **Slibů**:

1. Nové závazné sliby doložené doslovným výrokem a časem v originálním MP3.
2. Nezávazné nápady. Vtip, podmíněnou úvahu ani placený bonus nepočítej jako závazek.
3. Doložená splnění dřívějších příslibů. Projdi relevantní otevřené položky i ze starších epizod. Oprav stav existující karty, zachovej její identitu a připoj číslo a čas původního výroku i dokladu splnění. Pouhé opakování, tematická podobnost nebo avízo nejsou důkaz.

Jestli je veřejný slíbený odkaz už v oficiálním popisu stejného dílu, eviduj jej jednou jako nový a hned splněný slib. Popis videa a popis RSS jsou dva různé zdroje, nezaměňuj je. Nulový výsledek zapiš až po kontrole, nedostupný podklad jako neověřený. Před závěrečným označením dílu za kompletní zkontroluj zveřejněné Sliby a v hlášení vypiš, které starší položky se skutečně splnily.


## Popisek epizody a Číst více

U epizody jsou záměrně dvě různé podoby popisu a nesmí se znovu sloučit do jedné:

- `description` / jazyková `i18n.*.description` je krátký smysluplný popis karty a zdroj pro vyhledávání;
- `fullDescription` je celý popis jako prostý text pro záložní zobrazení;
- `fullDescriptionHtml` / `i18n.*.fullDescriptionHtml` je bezpečný bohatý HTML popis z RSS pro `Číst více`, včetně odstavců a HTTP(S) odkazů.

`tools/augment-v2-full-descriptions.mjs` musí plný HTML popis vytvářet z původního `episodes.json`. U české varianty zachová strukturu HTML a odkazy, ale použije existující překlady prvního odstavce a promo textů ze `episode-translations-*.js`.

Pokud RSS pošle prostý text (například Podigee), build jej převede na odstavce a z HTTP(S) adres vytvoří klikací odkazy. CZ úvod nahrazuje SK úvod, nepřidává ho podruhé. Doložený veřejný odkaz z oficiálního popisku videa, který v RSS chybí, lze doplnit z `episode-description-links.json` s odkazem na původní zdroj. Není to odkaz na jiný díl: ty zůstávají v `episode-references.json` s konkrétní kapitolou a doloženou vazbou.

**Nikdy nepoužívej `fullDescription` ani `fullDescriptionHtml` pro vyhledávání.** Vyhledávání epizod má stejně jako stará verze končit před větou `Podcast vzniká ... spolupráci ... SME`; sponzorské texty a odkazy za ní nesmějí ovlivnit výsledky.

Při změně `Číst více` vždy ověř díl 347 v reálném browser testu `tools/test-v2-real-readmore-browser.mjs`: po rozbalení musí být vidět SME a promo odstavce, odkazy Herohero/Martinus musí být klikací, po sbalení musí zmizet a `herohero` nesmí být v search indexu.

## FAQ / Otázky

Kanonický seznam FAQ dílů je v `tools/build-content-v2.mjs` v poli `FAQ`. Pokud přibude nový FAQ díl:

1. přidej číslo dílu do `FAQ`;
2. dodej jeho zdrojové shrnutí/otázky ve stejném formátu jako ostatní FAQ díly;
3. pokud má díl atypický formát, přidej explicitní parser do `parseEpisodeQuestions()` – nespoléhej jen na název epizody;
4. spusť build a `tools/test-v2-faq-integrity.mjs`;
5. ověř, že díl je současně v sérii `FAQ – dobré otázky` a že všechny jeho otázky jsou v `content-v2.json`.

Díl 300 je důležitý regresní případ: jmenuje se jinak, ale patří do FAQ. Jeho otázky jsou ve `SUMMARIES[300].sections` v `index.html`; `episode-300-chapters.js` obsahuje odpovídající kapitoly/časy. Test musí explicitně hlídat díl 300.

Díl 346 je další speciální FAQ díl a musí zůstat součástí stejné kontroly.

Nikdy neposuzuj FAQ pouze podle toho, zda název obsahuje `FAQ`.

## Překlady epizod

Zdrojové překlady epizod jsou v `episode-translations-*.js`. `tools/build-content-v2.mjs` je sloučí do `episode.i18n.cs` / `episode.i18n.sk` v `content-v2.json`.

Při přidání překladu:

- zachovej existující strukturu `TRANSLATIONS` nebo `TRANSLATION`;
- u samostatně číslovaných sérií musí překlad patřit původní RSS položce (stejné GUID, datum i MP3), nikoliv běžnému Vedátorskému podcastu se stejným číslem;
- pro objekt `TRANSLATIONS` používej klíče `"vesmir:8"`, `"genetika:3"`, `"veda:2"` (čísla v rámci série). Build je převede na 1708/1803/1902. Staré číselné klíče 8–15 s názvem „Rozhovory o vesmíru“ build rozpozná jako čísla *této série*, nikoli běžná čísla podcastu;
- nikdy nevytvářej samostatnou českou položku s novým datem: `i18n.cs` a `i18n.sk` jsou dvě verze téhož záznamu; ověř pro speciály 1–15 v `tools/test-content-v2.mjs`;

- nepřidávej nový runtime loader;
- pokud soubor obsahuje `DESCRIPTION_TEXT_PAIRS` nebo `COMMON_TEXT_PAIRS`, používají se také při sestavení českého plného HTML popisu;
- po buildu ověř počet bilingvních epizod v `tools/test-content-v2.mjs`.

## Překlady otázek

Zdrojové dvojice jsou v `question-translations-*.js`. Build je sloučí do `question.i18n.cs` / `question.i18n.sk`.

Při přidání nové FAQ otázky musí existovat český základ a případný slovenský překlad se doplní přes stávající překladovou vrstvu. V2 nesmí za běhu načítat `question-translations-*.js`.

## Neotázky

Základ je v `nonquestions-data.js`; novější díly mohou být doplněny přes `episode-XXX-summary.js` nebo specializované summary-data soubory podle logiky v `tools/build-content-v2.mjs`.

Při přidání neotázky zkontroluj:

- číslo dílu;
- čas a pětisekundový preroll;
- CZ/SK data;
- že položka je po buildu v `content-v2.json`;
- `tools/test-v2-question-experience.mjs` a `tools/test-content-v2.mjs`.

## Vzorce ve shrnutích a otázkách

Matematické vztahy, mocniny, zlomky a chemické vzorce v obou jazycích zapisuj jako TeX v MathJax delimiterech `\(...\)` nebo `\[...\]`. V JavaScriptových/JSON řetězcích musí být zpětná lomítka escapovaná, například `"\\(E=mc^2\\)"`. Celý vztah patří do stejného matematického bloku; nerozděluj rovnost mezi prostý text a TeX.

`tools/test-content-v2.mjs` automaticky spouští `tools/test-v2-mathjax-data.mjs`, který zachytí běžné prosté vzorce a neúplné delimitery. PR workflow navíc přes `tools/test-v2-mathjax-browser.mjs` ověřuje skutečný MathJax 3, CZ/SK, rozbalená shrnutí a vyhledávání na mobilu. Závislosti tohoto testu jsou pouze pro CI; aplikace dál používá jediný stávající MathJax skript, načtený až při potřebě vykreslení.

## Série

**Jediný ručně editovaný seznam sérií je `series.json` v kořeni repozitáře.** `tools/augment-v2-parity-content.mjs` tento seznam při buildu zkontroluje a převede do `content-v2.json`. Samotná aplikace `series.json` za běhu vůbec nenačítá, takže správa sérií nepřidává žádný runtime request ani prohledávání navíc.

Běžná série má tento tvar:

```json
{
  "cs": "Černé díry",
  "sk": "Čierne diery",
  "episodes": [68, 104, 132, 173, 227, 296]
}
```

- novou sérii vytvoř přidáním dalšího objektu do pole;
- sérii smaž odstraněním celého objektu;
- název změň úpravou `cs` a `sk`;
- díl přidej nebo odeber úpravou pole `episodes`;
- pořadí čísel v `episodes` neurčuje pořadí v aplikaci; build díly seřadí podle skutečného data vydání;
- `"kind": "series"` označuje skutečný cyklus/formát; `"kind": "topic"` tematickou kolekci. Obě se za běhu chovají stejně a jsou stále součástí jediného `content-v2.json`;
- `"legacyNames": ["Starý název"]` používej při přejmenování kolekce, aby zůstaly funkční staré deep-linky, poslední přehrávání a uložený průběh;
- série `Vědci`, `Ženy ve vědě` a `Průkopnice vědy` a téma `Osobnosti vědy` mají `"people": true`, aby se zachovalo speciální formátování jmen.
- do série `Ženy ve vědě` patří kromě tematických dílů o vědkyních také každý veřejný díl, v němž je žena skutečně pozvanou hostkou (i jako jedna z více hostů nebo v jiném cyklu/speciálu). Členství ověř podle oficiálního popisu či představení v nahrávce; pouhá zmínka, předčítačka knihy, moderátorka nebo nedoložené jméno nejsou důvodem k zařazení.
- `Průkopnice vědy` (`Priekopníčky vedy`) jsou výběr dílů o životě a vědeckém díle vědkyň, ať žijí, nebo již zemřely, o nichž se v epizodě mluví. Každý takový díl musí zůstat zároveň v šířeji pojaté sérii `Ženy ve vědě`; běžné tematické rozhovory s hostkami do výběru nepřidávej. Aktuální výchozí sada: 53, 70, 85, 140, 205, 220, 222, 288, 302, 305 a 320. U každého nového životopisného dílu ověř totožnost a zaměření; současný životní status není podmínkou.

Běžné díly zapisuj číslem Vedátorského podcastu. Pro tři samostatně číslované série používej čitelné aliasy, ne interní technická čísla:

- `vesmir:1`, `vesmir:2`, ... pro Rozhovory o vesmíru;
- `genetika:1`, `genetika:2`, ... pro Genetický speciál;
- `veda:1`, `veda:2`, ... pro Žiji vědu.

Build záměrně skončí chybou, pokud `series.json` obsahuje neexistující díl, neznámý alias, duplicitní název série, stejný odkaz dvakrát nebo chybnou strukturu. Tím se chybný seznam nepřepíše do `content-v2.json`.

**Výjimka: `FAQ – dobré otázky` je systémová série.** Musí vždy obsahovat všechny kanonické FAQ díly z `tools/build-content-v2.mjs`, protože ty mají zpracované otázky pro záložku Otázky. Série ale smí navíc obsahovat nový díl, jehož název skutečně obsahuje „FAQ“, i když pro něj ještě není hotové `episode-XXX-summary.js`; takový díl se zobrazí v sérii, ale do záložky Otázky se dostane až po doplnění otázkových dat a kanonického FAQ seznamu. `tools/test-v2-faq-integrity.mjs` hlídá, že žádný z kanonických FAQ dílů ani jejich otázky nezmizí.

Při změně série ověř:

- počet dílů;
- pořadí;
- CZ/SK název;
- pokračování v sérii;
- původní vizuální značení rozposlouchané/dokončené série a jednotlivých položek.

## Kompatibilita s Google Apps Scriptem pro podobné otázky

Současný Apps Script vytváří odkazy ve starém tvaru `#question=<díl>-sheet@<sekundy>`. V2 tento formát **musí zachovat jako podporovaný deep link** i po finálním přepnutí produkce. Nesmí se odstranit parser legacy odkazu v `processDeepLink()`.

Starší verze Apps Scriptu si databázi sestavuje z `episode-*-summary.js`, `episode-*-chapters.js` a `question-translations-*.js`. Dokud tyto zdrojové soubory zůstávají v produkčním repu, funguje beze změny.

Před finálním odstraněním starých zdrojových souborů musí být Apps Script přepnut na `content-v2.json`. Pro každou otázku musí V2 zachovat minimálně:

- `episode`;
- `order`;
- `sourceTime` nebo `time`;
- `seconds` (už s pětisekundovým prerrollem pro přímý odkaz);
- `title` a `i18n.cs.title` / `i18n.sk.title`.

Doporučený Apps Script má nejdřív zkusit stáhnout `content-v2.json` a pouze pokud ještě není v produkčním repu dostupný, použít starý parser souborů. Tím může být nasazen ještě před finálním cutoverem a po přepnutí se automaticky přepne na V2 databázi.

`PUBLIC_BASE` v produkčním Apps Scriptu musí zůstat `https://bernio.cz/vedator/`. Po finálním cutoveru musí hlavní V2 běžet na této adrese, aby odkazy z Google Tabulky zůstaly platné.

## Mobilní typografie

Při mobilním viewportu se nepokoušej texty plošně zmenšovat kvůli prostoru. Referenční hodnoty ze staré aplikace jsou přibližně:

- počet nalezených výsledků a řazení: `1rem` (16 px);
- název epizody: `1.08rem` (17,28 px);
- datum/meta: `.85rem` (13,6 px);
- popisek: `1rem` s `line-height: 1.48`;
- štítky: `.76rem`.

Tyto hodnoty ověřuje mobilní Chromium test, aby se V2 při dalších úpravách znovu nezmenšila.

## Povinné testy před publikováním

Minimálně:

```text
node tools/build-content-v2.mjs
node tools/augment-v2-episode-descriptions.mjs
node tools/augment-v2-full-descriptions.mjs
node tools/augment-v2-parity-content.mjs
node tools/test-content-v2.mjs
node tools/test-v2-faq-integrity.mjs
node tools/test-app-v2.mjs
node tools/test-v2-question-experience.mjs
node tools/test-v2-episode-experience.mjs
node tools/test-v2-full-parity.mjs
node tools/test-v2-playlist-parity.mjs
node tools/test-v2-mobile-deep-polish.mjs
node tools/test-v2-mobile-browser.mjs
node tools/test-v2-mobile-browser-playlist.mjs
node tools/test-v2-real-readmore-browser.mjs
```

Publikovat až po zeleném CI. Produkční repo `Berniocal/vedator` se nesmí měnit při práci na testovací V2, pokud to uživatel výslovně nepožádá.

## Souvislé přehrávání v hlavní aplikaci

Zdroj přehrávače je `continuous-audio.mjs`. Hlavní `app-v2.js` obsahuje jeho vygenerovanou kopii mezi `CONTINUOUS_AUDIO_ENGINE_BEGIN` a `CONTINUOUS_AUDIO_ENGINE_END`, aby spuštění aplikace nevyžadovalo další JavaScriptový request. Tento blok neupravuj ručně; po změně zdroje spusť `node tools/sync-continuous-player.mjs` a ověř `--check`.

Hranice dílů musí zůstat v jednom MediaSource bez změny `audio.src` a bez `ended` mezi díly. Posun mimo načtenou část může založit nový MSE proud, který dál souvisle navazuje. Při posunu nepřepínej na přímé MP3. Uložený průběh, kapitoly a čas aplikace používají čas konkrétní epizody; systémové ovládání sleduje souvislý proud. Zachovej přímé přehrávání jako stávající větev pro samostatný poslední díl a prohlížeče bez podpory MP3 MSE.

Otázky v playlistu mají vlastní počáteční časy a vlastní průběh. Offline soubory řeší stávající `playbackUrl()`; přehrávač nesmí nahradit offline Blob dříve uloženou CDN adresou. Přesná časová mapa `audio-seek-index.json` se ukládá s PWA a za běhu se připravuje až po zahájení poslechu.

Před změnou/nasazením přehrávače navíc spusť:

- `node tools/test-continuous-audio-browser.mjs`
- `node tools/test-main-continuous-browser.mjs`
- `VEDATOR_REAL_EP9_FILE=/path/to/podcast_ep9.mp3 node tools/test-main-continuous-browser.mjs`
- `node tools/prepare-production-index.mjs`
- `node tools/build-production-sw.mjs`
- `node tools/test-production-pwa.mjs`

Test hlavní aplikace ověřuje počet startup requestů, navazování ve skryté záložce, správné speciály, oddělený průběh, obnovení pozice, pauzu, posuvník, MP3 download, smíšené playlisty otázek a offline kopie. Test skutečné epizody 9 zachytí drahé lineární hledání času 26:22 a ověří zachování MSE při následném přechodu.

## Díly zmiňované v epizodě

`episode-references.json` je zdrojové pole ověřených zmínek. Při další dávce nejprve projdi existující přepis zdrojového dílu, včetně kontextu před zmínkou i po ní. Ověř v katalogu, že mluvčí skutečně zmiňuje právě danou už vydanou epizodu. Při nejasném názvu nebo číslu použij původní audio nebo oficiální popis jako druhý podklad. Podobný název sám nestačí. Nepřidávej placené bonusy, nahodilé tematické podobnosti, sliby nových epizod ani samotnou epizodu, kterou právě přehráváme. Stav kontroly přepisů (prošlo bez nálezu, ověřený odkaz, nevyřešená zmínka či chybějící přepis) eviduj mimo runtime.

Jeden záznam je jedna zmínka: `fromGuid`, `toGuid`, `at` (sekundy v uvedeném zdroji), `chapterAt` (přesný začátek kapitoly pokrývající zmínku, v sekundách; u FAQ z `sourceTime`, nikoliv z přehrávacího předstihu), `topic.cs`, `topic.sk`, krátké vlastní `evidence` (který zdroj, jaká indicie a případná oprava čísla). `phrase.cs` a `phrase.sk` jsou volitelné pouze v páru, u již nasazených titulků; musí přesně jednou odpovídat frázím ve stejném titulkovém bloku (normalizována jen mezera a zalomení). `at` s frází je přesný začátek tohoto bloku. U staršího pracovního přepisu bez registrované stopy nedoplňuj `phrase`; taková zmínka patří přímo do ověřené kapitoly a zároveň do seznamu Číst více, bez předstírání synchronizace po titulcích. Pokud zmínku nepokrývá žádná kapitola, ověř a doplň skutečnou CZ/SK kapitolu, nebo nález zatím nezveřejňuj. Při redakční opravě titulku v nové verzi aktualizuj i dotčenou frázi a čas.

Sestavení ověří oba GUIDy, skutečné pořadí vydání, duplicity, existenci titulku a přesnou shodu textu. Nepřidávej souběžnou katalogovou položku a nepoužívej jen viditelné číslo speciálu. App čte krátké značky z hotového `content-v2.json`; nepřidává nový požadavek při spuštění, nepřepisuje SRT ani řečový text či časování. Číst více má jeden odkaz na každý cíl, ve shrnutí je odkaz vždy uvnitř ověřené kapitoly, nikdy v samostatném seznamu na konci. Úplná sestava dat ověřuje, že odkazovaná kapitola existuje v obou jazycích a uvedený čas zmínky patří do jejího intervalu. V přehrávači, plynulé čtečce a knižním režimu je podtržený skutečný úryvek řeči v jazyce aplikace. Kliknutí otevře cílový díl od začátku uvnitř aplikace.

Po buildu spusť `node tools/test-v2-episode-references-browser.mjs`, `node tools/test-v2-real-readmore-browser.mjs` a běžné kontroly V2/PWA. První browser test lze spustit se skutečnou MP3 epizody 15 pomocí `VEDATOR_REFERENCE_TEST_AUDIO`; bez souboru testuje propojení na řízeném čase, ne akustické časování.

## Experimentální lokální dabing videa a MP3

Ovládání Dabing je vedle Titulků a Čtečky u registrované titulkové stopy (MP3 již nepotřebuje YouTube). Předčítání se zapíná jediným stejným přepínačem jako titulky; bez dalších nabídek. Pouze epizoda s ověřenou třetí anglickou stopou nabízí navíc výslovný testovací přepínač Dabing EN. Ten je nezávislý na viditelných titulcích a při přechodu na jiný díl se běžná čeština/slovenština opět řídí aplikací. Češtinu nebo slovenštinu určuje jazyk aplikace, který lze změnit i během dabingu. Použije se dříve vybraný místní hlas nebo výchozí místní hlas s `localService === true`. Případná chyba se zobrazí pod tlačítkem. Pokud místní hlas chybí nebo selže, původní zvuk se obnoví. Text se nikdy neodesílá na vzdálenou řečovou službu. Přepínač si pamatuje výslovnou volbu; titulky mohou zůstat vypnuté. Při změně zdroje se u původního zdroje obnoví stav zvuku a dabing se automaticky připojí k novému. Při skrytí YouTube přejde aplikace na MP3 s ponechaným dabingem, po návratu obnoví video. Explicitní vypnutí obnoví původní zvuk. MP3 používá nativní zvukový čas i události `timeupdate` a dokončení promluvy, na samotné skrytí dokumentu se nevypíná. Při zjištěném selhání systémového hlasu na pozadí MP3 počká na návrat a vrátí se na začátek nepřečtené věty. Při úplném uspání JavaScriptu se zastaralá promluva zkontroluje při návratu ještě před přepnutím zdroje. Prohlížeč nebo operační systém může při zamknutí telefonu přesto pozastavit systémovou řeč nebo JavaScript; skutečné zamčení telefonu vyžaduje fyzický test. Nativní APK s Media3 potřebuje vlastní integraci zvuku, proto se v ní toto webové MP3 ovládání nenabízí.

Sousední titulky tvoří celé věty. Tempo se vyrovnává podle několika následujících vět, obvykle kolem přirozené rychlosti hlasu, v rozmezí 0,88–1,18 a změnou nejvýše 0,04 mezi větami. Běžný náskok je přibližně dvě sekundy, volné místo lze využít do čtyř sekund, delší přirozené pauzy se zachovávají. Při větším zpoždění může video krátce počkat; MP3 hodiny zůstávají v chodu. Pauza, explicitní posun a buffer ruší rozpracovanou promluvu, hranice titulku nikoli. Ověření: `node tools/test-v2-youtube-player.mjs` a `node tools/test-local-dubbing-browser.mjs` (s `VEDATOR_DUBBING_AUDIO` lze použít původní MP3). Aktivní přehrávání s dabingem nyní používá existující Screen Wake Lock a malé ztlumené pomocné video i s vypnutými titulky a sbaleným přehrávačem. Při pauze či vypnutí dabingu se ochrana uvolní, pokud ji stále nepotřebují viditelné titulky. Při skrytí stránky je ochrana uvolněna: ani video nemůže zabránit ručnímu zamknutí telefonu nebo pozastavení aplikace na pozadí. Skutečná kvalita hlasu a Android/iOS se zhasnutou obrazovkou nejsou z emulace doloženy.
