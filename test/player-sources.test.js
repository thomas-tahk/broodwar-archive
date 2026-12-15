import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceOf, stateOf } from '../src/lib/player-sources.js';

const copy = (url, segment = null) => ({ url, segment });

test('adapters: youtube with segment start, archive.org, everything else external', () => {
  const yt = sourceOf(copy('https://www.youtube.com/watch?v=AAAAAAAAAAA', { start: '00:10:00', end: '00:20:00' }));
  assert.equal(yt.adapter, 'youtube');
  assert.match(yt.embed, /embed\/AAAAAAAAAAA\?start=600$/);
  assert.equal(sourceOf(copy('https://archive.org/details/x')).adapter, 'archive-org');
  const ext = sourceOf(copy('https://example.com/v'));
  assert.deepEqual([ext.adapter, ext.embed], ['external', null]);
});

test('stateOf: playable, external, none, lost', () => {
  const yt = sourceOf(copy('https://www.youtube.com/watch?v=AAAAAAAAAAA'));
  const ext = sourceOf(copy('https://example.com/v'));
  assert.equal(stateOf({ lost: false }, [ext, yt]), 'playable');
  assert.equal(stateOf({ lost: false }, [ext]), 'external');
  assert.equal(stateOf({ lost: false }, []), 'none');
  assert.equal(stateOf({ lost: true }, []), 'lost');
});

test('every YouTube host is labelled YouTube, not its host name', () => {
  for (const url of ['https://www.youtube.com/watch?v=AAAAAAAAAAA', 'https://m.youtube.com/watch?v=AAAAAAAAAAA', 'https://music.youtube.com/watch?v=AAAAAAAAAAA', 'https://youtu.be/AAAAAAAAAAA']) {
    const s = sourceOf(copy(url));
    assert.deepEqual([s.site, s.label], ['YouTube', 'Plays from YouTube'], url);
  }
  assert.equal(sourceOf(copy('https://notyoutube.com/v')).site, 'notyoutube.com');
});
