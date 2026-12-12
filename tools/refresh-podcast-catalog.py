"""Import new entries from the publisher's RSS without remapping existing audio."""
import argparse
import json
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
import re
import urllib.request
import xml.etree.ElementTree as ET

FEED = 'https://feed.podbean.com/vedatorskypodcast/feed.xml'
NUMBER = re.compile(r'(?:podcast|epiz[oó]da)\s*(\d+)\b', re.I)


def entries(xml):
    seen, episodes = set(), []
    for item in ET.fromstring(xml).findall('./channel/item'):
        def text(key):
            return (item.findtext(key) or '').strip()
        title, guid, date = text('title'), text('guid'), text('pubDate')
        enclosure = item.find('enclosure')
        audio = enclosure.get('url', '') if enclosure is not None else ''
        if not title or not guid or not audio.startswith('https://') or not date:
            raise ValueError(f'RSS entry is missing its title, GUID, date or HTTPS audio: {title!r}')
        if guid in seen:
            raise ValueError(f'Duplicate RSS GUID: {guid}')
        seen.add(guid)
        number = NUMBER.search(title)
        episodes.append(dict(title=title, description=text('description'), date=date,
                             link=text('link') or audio, enclosure=audio,
                             number=int(number.group(1)) if number else 0, id=guid))
    if len(episodes) < 20:
        raise ValueError(f'Only {len(episodes)} RSS entries; the existing catalog was not rewritten')
    return episodes


def merge(current, incoming):
    old = current['episodes']
    by_id = {e['id']: e for e in old}
    if len(by_id) != len(old) or len(old) != current['count']:
        raise ValueError('Existing catalog has inconsistent GUIDs or count')
    occupied = {e['number'] for e in old if e['number']}
    added = []
    for e in incoming:
        if e['id'] in by_id:
            # Archives can change host while retaining the GUID. Exact playback,
            # bookmarks, summaries and captions depend on each registered audio clock.
            continue
        if e['number'] and e['number'] in occupied:
            raise ValueError(f'New GUID for already registered episode {e["number"]}: {e["id"]}')
        if e['number']:
            occupied.add(e['number'])
        added.append(e)
    added.sort(key=lambda e: parsedate_to_datetime(e['date']), reverse=True)
    return added + old, added


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--catalog', type=Path, default=Path('episodes.json'))
    p.add_argument('--rss-input', type=Path)
    args = p.parse_args()
    current = json.loads(args.catalog.read_text(encoding='utf-8'))
    if args.rss_input:
        rss = args.rss_input.read_bytes()
    else:
        req = urllib.request.Request(FEED, headers={'User-Agent': 'Mozilla/5.0 VedatorCatalog/1.0'})
        with urllib.request.urlopen(req, timeout=60) as response:
            rss = response.read()
    result, added = merge(current, entries(rss))
    if not added:
        print(f'RSS checked: {len(result)} registered episodes, no additions.')
        return
    payload = dict(current, updatedAt=datetime.now(timezone.utc).isoformat(), source=FEED,
                   count=len(result), episodes=result)
    temp = args.catalog.with_suffix('.json.tmp')
    temp.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(args.catalog)
    print(f'RSS checked: kept {len(current["episodes"])} episodes, added {len(added)}: '
          + ', '.join(e['title'] for e in added))


if __name__ == '__main__':
    main()
