import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  quota: vi.fn(),
  createR2UploadUrl: vi.fn(),
  uploadToR2: vi.fn(),
}));

vi.mock('./supabase.js', () => ({
  supabase: { auth: { getUser: mocks.getUser } },
}));
vi.mock('./request_quota.js', () => ({
  requireRequestQuota: mocks.quota,
}));
vi.mock('./r2.js', () => ({
  createR2UploadUrl: mocks.createR2UploadUrl,
  uploadToR2: mocks.uploadToR2,
}));

import { handleUserR2Upload } from './user_r2_upload';

function mockRes() {
  const res: any = {
    status: vi.fn(() => res),
    json: vi.fn(() => res),
    end: vi.fn(() => res),
    setHeader: vi.fn(),
  };
  return res;
}

describe('handleUserR2Upload', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('requires authentication', async () => {
    const res = mockRes();
    await handleUserR2Upload({ method: 'POST', headers: {}, body: {} } as any, res, 'r2-presign');
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('presigns Cloudflare R2 upload URL for showreel videos up to 150 MB', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    mocks.quota.mockResolvedValue(true);
    mocks.createR2UploadUrl.mockResolvedValue({
      uploadUrl: 'https://r2.example.com/signed',
      key: 'media/uploads/showreels/videos/user-123/demo.mp4',
      publicUrl: 'https://cdn.muvidb.com/media/uploads/showreels/videos/user-123/demo.mp4',
    });

    const res = mockRes();
    await handleUserR2Upload(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-token' },
        body: {
          scope: 'showreels',
          fileName: 'My Reel 2026.mp4',
          mimeType: 'video/mp4',
          fileSize: 45 * 1024 * 1024,
        },
      } as any,
      res,
      'r2-presign',
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(mocks.createR2UploadUrl).toHaveBeenCalledWith(
      expect.stringMatching(/^media\/uploads\/showreels\/videos\/user-123\/.*my-reel-2026\.mp4$/),
      'video/mp4',
    );
  });

  it('rejects oversized videos above 150 MB', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    mocks.quota.mockResolvedValue(true);

    const res = mockRes();
    await handleUserR2Upload(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-token' },
        body: {
          scope: 'showreels',
          fileName: 'huge.mp4',
          mimeType: 'video/mp4',
          fileSize: 200 * 1024 * 1024,
        },
      } as any,
      res,
      'r2-presign',
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mocks.createR2UploadUrl).not.toHaveBeenCalled();
  });
});
