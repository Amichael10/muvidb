import { describe, expect, it, vi } from 'vitest';
import { LinkedInPlatformAdapter } from './linkedin-adapter';

function request(overrides: Record<string, unknown> = {}) {
  return {
    jobId: 'job-li-1',
    variantId: 'variant-li-1',
    platform: 'linkedin' as any,
    caption: 'Discover Nigerian cinema heritage on MuviDB: https://muvidb.com/films/agogo-ewo',
    scheduledFor: new Date().toISOString(),
    ...overrides,
  };
}

describe('LinkedInPlatformAdapter', () => {
  it('publishes a post with an article link card', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'urn:li:share:987654321' }), {
        status: 201,
        headers: {
          'x-restli-id': 'urn:li:share:987654321',
          'Content-Type': 'application/json',
        },
      })
    );

    const adapter = new LinkedInPlatformAdapter({
      accessToken: 'li-access-token',
      authorUrn: 'urn:li:organization:123456',
      fetchImpl,
    });

    const result = await adapter.publish(request({ title: 'Agogo Ewo on MuviDB' }));

    expect(result.platform).toBe('linkedin');
    expect(result.externalPostId).toBe('urn:li:share:987654321');
    expect(result.externalPermalink).toBe('https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A987654321/');
    expect(result.variantStatus).toBe('published');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.linkedin.com/rest/posts');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer li-access-token');

    const body = JSON.parse(init.body as string);
    expect(body.author).toBe('urn:li:organization:123456');
    expect(body.content?.article?.source).toBe('https://muvidb.com/films/agogo-ewo');
  });

  it('rejects an empty post commentary', async () => {
    const adapter = new LinkedInPlatformAdapter({
      accessToken: 'li-access-token',
      authorUrn: 'urn:li:person:123',
    });
    await expect(adapter.publish(request({ caption: '' }))).rejects.toThrow('Cannot publish a LinkedIn post without text commentary');
  });

  it('identifies 401 unauthorized as reconnect required', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Expired access token', status: 401 }), { status: 401 })
    );

    const adapter = new LinkedInPlatformAdapter({
      accessToken: 'bad-token',
      authorUrn: 'urn:li:person:123',
      fetchImpl,
    });

    await expect(adapter.publish(request())).rejects.toMatchObject({
      reconnectRequired: true,
      platform: 'linkedin',
    });
  });

  it('uploads an image graphic via LinkedIn Images API and attaches media URN', async () => {
    const fetchImpl = vi
      .fn()
      // 1. Download source graphic
      .mockResolvedValueOnce(
        new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
      )
      // 2. initializeUpload
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            value: {
              uploadUrl: 'https://api.linkedin.com/dmsUpload/C4D22',
              image: 'urn:li:image:D4E10AQFtest123',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      // 3. PUT binary
      .mockResolvedValueOnce(new Response('', { status: 201 }))
      // 4. POST /rest/posts
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'urn:li:share:555000111' }), {
          status: 201,
          headers: { 'x-restli-id': 'urn:li:share:555000111', 'Content-Type': 'application/json' },
        }),
      );

    const adapter = new LinkedInPlatformAdapter({
      accessToken: 'li-access-token',
      authorUrn: 'urn:li:organization:123456',
      fetchImpl,
    });

    const result = await adapter.publish(
      request({
        title: 'Nollywood Box Office Card',
        assetUrl: 'https://cdn.muvidb.com/social/linkedin-1200x675.png',
      }),
    );

    expect(result.externalPostId).toBe('urn:li:share:555000111');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(fetchImpl.mock.calls[1][0]).toBe('https://api.linkedin.com/rest/images?action=initializeUpload');
    expect(fetchImpl.mock.calls[2][0]).toBe('https://api.linkedin.com/dmsUpload/C4D22');
    const postBody = JSON.parse(fetchImpl.mock.calls[3][1].body as string);
    expect(postBody.content).toEqual({
      media: {
        title: 'Nollywood Box Office Card',
        id: 'urn:li:image:D4E10AQFtest123',
      },
    });
  });

  it('assembles multi-slide carousels into a PDF and publishes via LinkedIn Documents API', async () => {
    const sharp = (await import('sharp')).default;
    const pngA = await sharp({ create: { width: 100, height: 125, channels: 3, background: '#111111' } }).png().toBuffer();
    const pngB = await sharp({ create: { width: 100, height: 125, channels: 3, background: '#222222' } }).png().toBuffer();

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(pngA, { status: 200, headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(new Response(pngB, { status: 200, headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            value: {
              uploadUrl: 'https://api.linkedin.com/dmsUpload/doc123',
              document: 'urn:li:document:D4E10AQFpdf789',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response('', { status: 201 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'urn:li:share:888999000' }), {
          status: 201,
          headers: { 'x-restli-id': 'urn:li:share:888999000', 'Content-Type': 'application/json' },
        }),
      );

    const adapter = new LinkedInPlatformAdapter({
      accessToken: 'li-access-token',
      authorUrn: 'urn:li:organization:123456',
      fetchImpl,
    });

    const result = await adapter.publish(
      request({
        title: 'Actor Spotlight: Lateef Adedimeji',
        assetUrls: ['https://cdn.muvidb.com/slide-1.png', 'https://cdn.muvidb.com/slide-2.png'],
      }),
    );

    expect(result.externalPostId).toBe('urn:li:share:888999000');
    expect(fetchImpl.mock.calls[2][0]).toBe('https://api.linkedin.com/rest/documents?action=initializeUpload');
    expect(fetchImpl.mock.calls[3][1].headers['Content-Type']).toBe('application/pdf');
    const uploadedPdf = fetchImpl.mock.calls[3][1].body as Buffer;
    expect(uploadedPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    const postBody = JSON.parse(fetchImpl.mock.calls[4][1].body as string);
    expect(postBody.content).toEqual({
      media: {
        title: 'Actor Spotlight: Lateef Adedimeji',
        id: 'urn:li:document:D4E10AQFpdf789',
      },
    });
  });
});
