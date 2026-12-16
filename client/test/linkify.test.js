import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitLinks } from '../src/lib/linkify.js';

const links = (text) => splitLinks(text).filter((p) => p.type === 'link');

describe('splitLinks', () => {
  it('turns http(s) addresses into links and keeps the rest as text, in order', () => {
    assert.deepEqual(splitLinks('Tickets: https://example.com/a?b=1 and http://x.pl too'), [
      { type: 'text', value: 'Tickets: ' },
      { type: 'link', value: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
      { type: 'text', value: ' and ' },
      { type: 'link', value: 'http://x.pl', href: 'http://x.pl/' },
      { type: 'text', value: ' too' },
    ]);
  });

  it('leaves sentence punctuation after an address outside the link', () => {
    assert.deepEqual(
      links('See https://example.com/page. Or (https://example.com/b)!').map((l) => l.value),
      ['https://example.com/page', 'https://example.com/b'],
    );
  });

  it('never makes links from other schemes or text that only looks like HTML', () => {
    for (const text of [
      'javascript:alert(1)',
      'data:text/html,<b>x</b>',
      'ftp://example.com',
      '<a href="https://evil.example">x</a>',
      'www.example.com',
    ]) {
      const parts = splitLinks(text);
      assert.ok(
        parts.every((p) => p.type === 'text' || p.href.startsWith('http')),
        text,
      );
    }
    // Tags stay text; only the http(s) address inside them is a link.
    const html = '<a href="https://evil.example">x</a>';
    assert.equal(
      splitLinks(html)
        .map((p) => p.value)
        .join(''),
      html,
    );
    assert.deepEqual(
      links(html).map((l) => l.href),
      ['https://evil.example/'],
    );
  });

  it('keeps text without links as one part, and empty text as none', () => {
    assert.deepEqual(splitLinks('just words'), [{ type: 'text', value: 'just words' }]);
    assert.deepEqual(splitLinks(''), []);
  });

  it('handles a very long address', () => {
    const long = `https://example.com/${'a'.repeat(2000)}`;
    assert.equal(links(long)[0].value, long);
  });
});
