from pathlib import Path
import runpy
import unittest
import xml.etree.ElementTree as ET

M = runpy.run_path(str(Path(__file__).with_name('refresh-podcast-catalog.py')))


def followup_feed():
    old = [dict(id=f'prior-{i}', number=i, enclosure=f'https://old.example/{i}.mp3',
                date='Mon, 14 Apr 2025 06:00:00 +0000') for i in range(1, 21)]
    rss = ET.Element('rss')
    channel = ET.SubElement(rss, 'channel')
    for e in [dict(id='new-21', number=21), *old]:
        item = ET.SubElement(channel, 'item')
        for k, v in [('title', f'Vedátorský podcast {e["number"]} – Fyzika'),
                     ('guid', e['id']), ('link', 'https://new.example/page'),
                     ('pubDate', 'Tue, 15 Apr 2025 06:00:00 +0000')]:
            ET.SubElement(item, k).text = v
        ET.SubElement(item, 'enclosure', url=f'https://new.example/{e["number"]}.mp3')
    return dict(count=len(old), episodes=old), ET.tostring(rss)


class CatalogTest(unittest.TestCase):
    def test_move_retains_all_old_audio_and_ids(self):
        old, rss = followup_feed()
        feed = M['entries'](rss)
        merged, added = M['merge'](old, feed)
        self.assertEqual(merged[1:], old['episodes'])
        self.assertEqual([(i['number'], i['id'], i['enclosure']) for i in added],
                         [(21, 'new-21', 'https://new.example/21.mp3')])
        self.assertEqual(M['merge'](dict(count=len(merged), episodes=merged), feed), (merged, []))

    def test_changed_guid_cannot_take_over_existing_episode_number(self):
        old, rss = followup_feed()
        feed = M['entries'](rss)
        feed[0]['number'] = 1
        with self.assertRaisesRegex(ValueError, 'already registered'):
            M['merge'](old, feed)

    def test_short_feed_is_not_imported(self):
        with self.assertRaisesRegex(ValueError, 'Only 0 RSS'):
            M['entries'](b'<rss><channel/></rss>')


if __name__ == '__main__':
    unittest.main()
