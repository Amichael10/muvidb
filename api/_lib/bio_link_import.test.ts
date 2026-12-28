import { describe, it, expect } from 'vitest';
import {
  isDisallowedHostname,
  parseBioLinkHtml,
  parsePastedLinksText,
} from './bio_link_import.js';

describe('bio_link_import', () => {
  it('blocks private and localhost hosts for SSRF protection', () => {
    expect(isDisallowedHostname('localhost')).toBe(true);
    expect(isDisallowedHostname('127.0.0.1')).toBe(true);
    expect(isDisallowedHostname('10.0.0.5')).toBe(true);
    expect(isDisallowedHostname('192.168.1.10')).toBe(true);
    expect(isDisallowedHostname('169.254.169.254')).toBe(true);
    expect(isDisallowedHostname('::1')).toBe(true);
    expect(isDisallowedHostname('metadata.google.internal')).toBe(true);
    expect(isDisallowedHostname('linktr.ee')).toBe(false);
    expect(isDisallowedHostname('beacons.ai')).toBe(false);
  });

  it('parses Linktree __NEXT_DATA__ into MuviDB Creator Link buckets', () => {
    const nextData = {
      props: {
        pageProps: {
          account: {
            username: 'adefilms',
            pageTitle: 'Ade Films',
            description: 'Lagos film director & storyteller.',
            profilePictureUrl: 'https://cdn.example.com/ade.jpg',
          },
          socialLinks: [
            { type: 'INSTAGRAM', url: 'https://instagram.com/adefilms' },
            { type: 'TIKTOK', url: 'https://tiktok.com/@adefilms' },
            { type: 'EMAIL', url: 'mailto:booking@adefilms.com' },
            { type: 'WHATSAPP', url: 'https://wa.me/2348012345678' },
          ],
          links: [
            { type: 'HEADER', title: 'Watch My Work', active: true },
            { type: 'CLASSIC', title: '2026 Director Showreel', url: 'https://youtu.be/abc123', active: true },
            { type: 'CLASSIC', title: 'Read My Substack', url: 'https://adefilms.substack.com', active: true },
            { type: 'CLASSIC', title: 'Hidden Draft', url: 'https://hidden.example.com', active: false },
          ],
        },
      },
    };
    const html = `<html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script></head><body></body></html>`;
    const res = parseBioLinkHtml(html, 'https://linktr.ee/adefilms');

    expect(res.source).toBe('linktree');
    expect(res.profile.name).toBe('Ade Films');
    expect(res.profile.bio).toBe('Lagos film director & storyteller.');
    expect(res.profile.avatarUrl).toBe('https://cdn.example.com/ade.jpg');
    expect(res.contact.email).toBe('booking@adefilms.com');
    expect(res.contact.whatsapp).toBe('https://wa.me/2348012345678');
    expect(res.reel?.url).toBe('https://youtu.be/abc123');
    expect(res.socials.map((s) => s.platform)).toEqual(['instagram', 'tiktok', 'whatsapp']);
    expect(res.links).toEqual([
      { title: 'Read My Substack', url: 'https://adefilms.substack.com/', platform: 'substack' },
    ]);
  });

  it('falls back to generic HTML parsing and skips boilerplate links', () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Amaka Reviews" />
          <meta property="og:description" content="Honest Nollywood reviews." />
          <meta property="og:image" content="https://example.com/avatar.jpg" />
        </head>
        <body>
          <a href="https://x.com/amakareviews">Twitter</a>
          <a href="https://youtube.com/watch?v=xyz">Latest Movie Review</a>
          <a href="https://privacy.example.com">Privacy Policy</a>
          <a href="mailto:press@amaka.ng">Email Me</a>
          <a href="tel:+2348099999999">Call</a>
        </body>
      </html>
    `;
    const res = parseBioLinkHtml(html, 'https://beacons.ai/amakareviews');

    expect(res.source).toBe('html');
    expect(res.profile.name).toBe('Amaka Reviews');
    expect(res.contact.email).toBe('press@amaka.ng');
    expect(res.contact.phone).toBe('+2348099999999');
    expect(res.socials.map((s) => s.platform)).toEqual(['x']);
    expect(res.links.length).toBe(1);
    expect(res.links[0].title).toBe('Latest Movie Review');
  });

  it('parses pasted links including plain URLs, Title - URL, and Markdown', () => {
    const text = [
      'Instagram - https://instagram.com/nollycritic',
      '[My Showreel](https://youtube.com/watch?v=reel1)',
      'https://nollycritic.substack.com',
      'booking@nollycritic.com',
    ].join('\n');

    const res = parsePastedLinksText(text);
    expect(res.source).toBe('pasted');
    expect(res.socials.map((s) => s.platform)).toEqual(['instagram']);
    expect(res.reel?.url).toBe('https://youtube.com/watch?v=reel1');
    expect(res.contact.email).toBe('booking@nollycritic.com');
    expect(res.links[0].platform).toBe('substack');
  });
});
