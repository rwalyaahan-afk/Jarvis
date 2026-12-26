import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildYouTubeEmbedUrl,
  detectVideoCommand,
  extractYouTubeVideoId,
  parseYouTubeSearchHtml,
} from './video';

test('extractYouTubeVideoId handles standard YouTube URLs and raw IDs', () => {
  assert.equal(extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://example.com/not-youtube'), null);
});

test('buildYouTubeEmbedUrl builds privacy-enhanced autoplay embed URL', () => {
  const url = buildYouTubeEmbedUrl('dQw4w9WgXcQ', true);
  assert.ok(url?.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?'));
  assert.ok(url?.includes('autoplay=1'));
  assert.equal(buildYouTubeEmbedUrl('bad', true), null);
});

test('detectVideoCommand extracts play, next, and close intents', () => {
  assert.deepEqual(detectVideoCommand('play lofi beats'), { kind: 'play', query: 'lofi beats' });
  assert.deepEqual(detectVideoCommand('Hey JARVIS, can you play a video about black holes?'), {
    kind: 'play',
    query: 'black holes',
  });
  assert.deepEqual(detectVideoCommand('put on some relaxing jazz on youtube'), {
    kind: 'play',
    query: 'relaxing jazz',
  });
  assert.deepEqual(detectVideoCommand('koi lofi music chalao'), {
    kind: 'play',
    query: 'lofi music',
  });
  assert.deepEqual(detectVideoCommand('stop video'), { kind: 'close' });
  assert.deepEqual(detectVideoCommand('next video'), { kind: 'next' });
  assert.equal(detectVideoCommand('what time is it?'), null);
  assert.equal(detectVideoCommand('set a timer for 5 minutes'), null);
});

test('parseYouTubeSearchHtml extracts real video entries from ytInitialData', () => {
  const fakePayload = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'jfKfPfyJRdk',
                        title: { runs: [{ text: 'lofi hip hop radio' }] },
                        ownerText: { runs: [{ text: 'Lofi Girl' }] },
                        lengthText: { simpleText: 'LIVE' },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'bad_id',
                        title: { runs: [{ text: 'Should be skipped' }] },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const html = `<script>var ytInitialData = ${JSON.stringify(fakePayload)};</script>`;
  const parsed = parseYouTubeSearchHtml(html, 5);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].videoId, 'jfKfPfyJRdk');
  assert.equal(parsed[0].title, 'lofi hip hop radio');
  assert.equal(parsed[0].channel, 'Lofi Girl');
  assert.equal(parsed[0].duration, 'LIVE');
});
