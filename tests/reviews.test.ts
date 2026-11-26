/* Review rules: the 50-word cap, rating summary and file addresses. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WORDS, checkDraft, mediaUrl, summarize, videoExt, wordCount } from '../lib/reviews.ts';

const words = (n: number) => Array.from({ length: n }, (_, i) => 'w' + i).join(' ');

test('words are counted by spaces, ignoring extra spaces and line breaks', () => {
  assert.equal(wordCount(''), 0);
  assert.equal(wordCount('   '), 0);
  assert.equal(wordCount('Great gloves'), 2);
  assert.equal(wordCount('  Great   gloves,\nfeel premium  '), 4);
});

test('the cap is exactly 50 words: 50 is fine, 51 is refused', () => {
  assert.equal(MAX_WORDS, 50);
  assert.equal(checkDraft(5, words(50)), '');
  assert.match(checkDraft(5, words(51)), /50 words or fewer/);
});

test('a review needs a rating and some text', () => {
  assert.match(checkDraft(0, 'Nice'), /star rating/);
  assert.match(checkDraft(6, 'Nice'), /star rating/);
  assert.match(checkDraft(4, '   '), /few words/);
  assert.equal(checkDraft(1, 'Fell apart'), '');
});

test('the average rating is rounded to one decimal and empty lists are safe', () => {
  assert.deepEqual(summarize([]), { count: 0, average: 0 });
  assert.deepEqual(summarize([{ rating: 5 }, { rating: 4 }, { rating: 4 }]), { count: 3, average: 4.3 });
});

test('file addresses point at the public review-media bucket and are safely encoded', () => {
  assert.equal(mediaUrl('https://x.supabase.co/', 'u1/a b.jpg'), 'https://x.supabase.co/storage/v1/object/public/review-media/u1/a%20b.jpg');
  assert.equal(videoExt('video/webm'), 'webm');
  assert.equal(videoExt('video/quicktime'), 'mov');
  assert.equal(videoExt('video/mp4'), 'mp4');
});
