import type { SocialPlatformAdapter, SocialPublishRequest, SocialPublishResult } from './social-platform-adapter.js';
import { SocialPlatformError } from './platform-errors.js';

export type TikTokAdapterOptions = {
  accessToken: string;
  openId?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

type TikTokApiError = {
  error?: {
    code?: string;
    message?: string;
    log_id?: string;
  };
};

function errorFromResponse(status: number, payload: TikTokApiError, fallback: string): SocialPlatformError {
  const provider = payload?.error;
  const code = provider?.code;
  const reconnectRequired = status === 401 || code === 'access_token_invalid' || code === 'scope_not_authorized';
  return new SocialPlatformError({
    platform: 'tiktok',
    code: reconnectRequired ? 'tiktok_reconnect_required' : `tiktok_http_${status}`,
    message: provider?.message || fallback,
    retryable: status === 429 || status >= 500,
    reconnectRequired,
    details: {
      status,
      provider_code: code,
      provider_log_id: provider?.log_id,
    },
  });
}

export class TikTokPlatformAdapter implements SocialPlatformAdapter {
  private readonly accessToken: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: TikTokAdapterOptions) {
    this.accessToken = options.accessToken;
    this.baseUrl = options.baseUrl || 'https://open.tiktokapis.com/v2';
    this.fetchImpl = options.fetchImpl || fetch;
  }

  private async postJson(path: string, body: Record<string, any>): Promise<Record<string, any>> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error: any) {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: 'tiktok_network_error',
        message: 'TikTok API could not be reached. The post will be retried.',
        retryable: true,
        details: { cause: error?.message || 'network_error' },
      });
    }

    const payload = (await response.json().catch(() => ({}))) as TikTokApiError & Record<string, any>;
    if (!response.ok || payload.error?.code && payload.error.code !== 'ok') {
      throw errorFromResponse(response.status, payload, 'TikTok rejected the upload/publish request.');
    }
    return payload;
  }

  async checkPublishStatus(
    publishId: string,
    deliveryMode: 'DIRECT_POST' | 'MEDIA_UPLOAD' = 'DIRECT_POST',
  ): Promise<SocialPublishResult> {
    const response = await this.postJson('/post/publish/status/fetch/', { publish_id: publishId });
    const data = response.data || {};
    const status = String(data.status || 'PROCESSING_UPLOAD');
    const availablePostIds = data.publicly_available_post_id ?? data.publicaly_available_post_id;
    const publicIds = Array.isArray(availablePostIds)
      ? availablePostIds.map(String).filter(Boolean)
      : [];

    if (status === 'FAILED') {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: `tiktok_publish_${String(data.fail_reason || 'failed').toLowerCase()}`,
        message: `TikTok could not publish this post: ${String(data.fail_reason || 'media processing failed').replace(/_/g, ' ')}.`,
        retryable: false,
        details: { publish_id: publishId, status, fail_reason: data.fail_reason || null },
      });
    }

    const complete = status === 'PUBLISH_COMPLETE';
    const deliveredToInbox = status === 'SEND_TO_USER_INBOX';
    return {
      platform: 'tiktok',
      providerPublishId: publishId,
      externalPostId: publicIds[0] || publishId,
      externalPermalink: null,
      providerResponse: {
        ...response,
        delivery_mode: deliveryMode,
        publish_status: status,
        publicly_available_post_ids: publicIds,
      },
      variantStatus: complete
        ? 'published'
        : deliveredToInbox && deliveryMode === 'MEDIA_UPLOAD'
          ? 'uploaded_as_draft'
          : 'publishing',
    };
  }

  async publish(request: SocialPublishRequest): Promise<SocialPublishResult> {
    if (!request.assetUrl) {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: 'tiktok_media_required',
        message: 'TikTok requires a video or image asset URL.',
      });
    }

    const mediaUrls = (request.assetUrls?.length ? request.assetUrls : [request.assetUrl]).filter(Boolean) as string[];
    if (mediaUrls.length > 35) {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: 'tiktok_photo_carousel_too_large',
        message: 'TikTok photo carousels can contain no more than 35 images.',
      });
    }
    if (mediaUrls.length > 1 && mediaUrls.some(url => /\.(mp4|mov|webm)(\?.*)?$/i.test(url))) {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: 'tiktok_photo_carousel_images_only',
        message: 'TikTok carousel publishing supports images only.',
      });
    }
    const isVideo = /\.(mp4|mov|webm)(\?.*)?$/i.test(request.assetUrl);
    const settings = (request.options?.tiktok || {}) as Record<string, any>;
    const postMode = settings.post_mode === 'MEDIA_UPLOAD' ? 'MEDIA_UPLOAD' : 'DIRECT_POST';
    let creatorInfo: Record<string, any> = {};
    if (postMode === 'DIRECT_POST') {
      const creator = await this.postJson('/post/publish/creator_info/query/', {});
      creatorInfo = creator.data || {};
    }
    const privacyOptions = Array.isArray(creatorInfo.privacy_level_options)
      ? creatorInfo.privacy_level_options
      : [];
    const requestedPrivacy = String(settings.privacy_level || 'PUBLIC_TO_EVERYONE');
    const privacyLevel = privacyOptions.length && !privacyOptions.includes(requestedPrivacy)
      ? (privacyOptions.includes('SELF_ONLY') ? 'SELF_ONLY' : privacyOptions[0])
      : requestedPrivacy;
    const commonDisclosure = {
      brand_content_toggle: Boolean(settings.brand_content_toggle),
      brand_organic_toggle: Boolean(settings.brand_organic_toggle),
    };

    const targetMediaUrls = mediaUrls;
    const targetAssetUrl = request.assetUrl;

    // 1. Direct Video Publish / Upload
    if (isVideo) {
      const isDirectFileUpload = Boolean(settings.force_file_upload);

      const MAX_CHUNK_SIZE = 64 * 1024 * 1024; // 64 MB TikTok ceiling
      const MULTI_CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB chunks for files > 64 MB

      const getChunkPlan = (totalBytes: number) => {
        if (totalBytes <= MAX_CHUNK_SIZE) {
          return { chunkSize: totalBytes, totalChunks: 1 };
        }
        const chunkSize = MULTI_CHUNK_SIZE;
        // Per TikTok API specification: total_chunk_count must be floor(video_size / chunk_size).
        // The final chunk contains any trailing bytes (up to 128 MB).
        const totalChunks = Math.max(1, Math.floor(totalBytes / chunkSize));
        return { chunkSize, totalChunks };
      };

      const uploadBinaryChunks = async (uploadUrl: string, videoBytes: Buffer) => {
        const totalBytes = videoBytes.length;
        const plan = getChunkPlan(totalBytes);
        console.log(`[TikTok Adapter] Uploading ${totalBytes} bytes in ${plan.totalChunks} chunk(s) (chunk_size: ${plan.chunkSize})...`);

        for (let i = 0; i < plan.totalChunks; i++) {
          const start = i * plan.chunkSize;
          // All chunks except the last must be exactly chunkSize; the final chunk includes all remaining trailing bytes
          const end = (i === plan.totalChunks - 1) ? totalBytes : start + plan.chunkSize;
          const chunk = videoBytes.subarray(start, end);
          const contentRange = `bytes ${start}-${end - 1}/${totalBytes}`;

          console.log(`[TikTok Adapter] Uploading chunk ${i + 1}/${plan.totalChunks} (${contentRange}, ${chunk.length} bytes)...`);

          const putRes = await this.fetchImpl(uploadUrl, {
            method: 'PUT',
            headers: {
              'Content-Type': 'video/mp4',
              'Content-Range': contentRange,
              'Content-Length': String(chunk.length),
            },
            body: chunk,
            // @ts-ignore
            duplex: 'half',
            signal: AbortSignal.timeout(180_000),
          });

          if (!putRes.ok) {
            const errBody = await putRes.text().catch(() => '');
            throw new Error(`TikTok video file binary upload failed on chunk ${i + 1}/${plan.totalChunks} (${putRes.status}): ${errBody}`);
          }
        }
        console.log('[TikTok Adapter] All video chunks uploaded to TikTok successfully!');
      };

      let effectivePostMode: 'DIRECT_POST' | 'MEDIA_UPLOAD' = postMode;

      const initVideoPublish = async (
        useFileUpload: boolean,
        videoBytes?: Buffer,
        overrideMode?: 'MEDIA_UPLOAD' | 'DIRECT_POST',
      ) => {
        let sourceInfo: Record<string, any>;
        if (useFileUpload && videoBytes) {
          const plan = getChunkPlan(videoBytes.length);
          sourceInfo = {
            source: 'FILE_UPLOAD',
            video_size: videoBytes.length,
            chunk_size: plan.chunkSize,
            total_chunk_count: plan.totalChunks,
          };
        } else {
          sourceInfo = {
            source: 'PULL_FROM_URL',
            video_url: targetAssetUrl,
          };
        }

        const mode = overrideMode || effectivePostMode;

        const payload = mode === 'MEDIA_UPLOAD'
          ? { source_info: sourceInfo }
          : {
              post_info: {
                title: String(request.caption || request.title || '').slice(0, 2200),
                privacy_level: privacyLevel,
                disable_duet: Boolean(settings.disable_duet || creatorInfo.duet_disabled),
                disable_stitch: Boolean(settings.disable_stitch || creatorInfo.stitch_disabled),
                disable_comment: Boolean(settings.disable_comment || creatorInfo.comment_disabled),
                video_cover_timestamp_ms: Math.max(0, Math.floor(Number(settings.video_cover_timestamp_ms) || 0)),
                ...commonDisclosure,
                is_aigc: Boolean(settings.is_aigc),
              },
              source_info: sourceInfo,
            };

        const endpoint = mode === 'MEDIA_UPLOAD'
          ? '/post/publish/inbox/video/init/'
          : '/post/publish/video/init/';

        return this.postJson(endpoint, payload);
      };

      const safeInitVideo = async (useFileUpload: boolean, videoBytes?: Buffer) => {
        try {
          return await initVideoPublish(useFileUpload, videoBytes);
        } catch (initErr: any) {
          if (initErr?.details?.provider_code === 'unaudited_client_can_only_post_to_private_accounts') {
            // Try private DIRECT_POST (SELF_ONLY) first if possible so the caption stays attached on TikTok;
            // if TikTok still blocks direct post on a public creator account, fall back to MEDIA_UPLOAD inbox draft.
            if (effectivePostMode === 'DIRECT_POST' && privacyLevel !== 'SELF_ONLY') {
              try {
                console.log('[TikTok Adapter] Public Direct Post blocked for unaudited app — retrying as SELF_ONLY Direct Post to preserve caption...');
                const prevPrivacy = settings.privacy_level;
                settings.privacy_level = 'SELF_ONLY';
                const privateEndpoint = '/post/publish/video/init/';
                const sourceInfo = useFileUpload && videoBytes
                  ? {
                      source: 'FILE_UPLOAD',
                      video_size: videoBytes.length,
                      chunk_size: getChunkPlan(videoBytes.length).chunkSize,
                      total_chunk_count: getChunkPlan(videoBytes.length).totalChunks,
                    }
                  : { source: 'PULL_FROM_URL', video_url: targetAssetUrl };
                return await this.postJson(privateEndpoint, {
                  post_info: {
                    title: String(request.caption || request.title || '').slice(0, 2200),
                    privacy_level: 'SELF_ONLY',
                    disable_duet: Boolean(settings.disable_duet || creatorInfo.duet_disabled),
                    disable_stitch: Boolean(settings.disable_stitch || creatorInfo.stitch_disabled),
                    disable_comment: Boolean(settings.disable_comment || creatorInfo.comment_disabled),
                    video_cover_timestamp_ms: Math.max(0, Math.floor(Number(settings.video_cover_timestamp_ms) || 0)),
                    ...commonDisclosure,
                    is_aigc: Boolean(settings.is_aigc),
                  },
                  source_info: sourceInfo,
                });
              } catch {
                // Account itself is public/unaudited — fall back to Creator Inbox Draft below
              }
            }
            console.log('[TikTok Adapter] TikTok app is in unaudited developer mode. Falling back to creator Inbox Draft (MEDIA_UPLOAD)...');
            effectivePostMode = 'MEDIA_UPLOAD';
            return await initVideoPublish(useFileUpload, videoBytes, 'MEDIA_UPLOAD');
          }
          throw initErr;
        }
      };

      let res: Record<string, any>;
      try {
        if (isDirectFileUpload) {
          const videoRes = await this.fetchImpl(targetAssetUrl);
          if (!videoRes.ok) throw new Error(`Failed to fetch video asset (${videoRes.status})`);
          const videoBytes = Buffer.from(await videoRes.arrayBuffer());
          res = await safeInitVideo(true, videoBytes);
          const uploadUrl = res.data?.upload_url;
          if (uploadUrl) {
            await uploadBinaryChunks(uploadUrl, videoBytes);
          }
        } else {
          res = await safeInitVideo(false);
        }
      } catch (err: any) {
        // If TikTok rejects domain verification on PULL_FROM_URL, fallback to direct FILE_UPLOAD automatically!
        if (err?.details?.provider_code === 'url_ownership_unverified' || err?.message?.includes('ownership') || err?.message?.includes('PULL_FROM_URL')) {
          console.log('[TikTok Adapter] PULL_FROM_URL domain unverified. Streaming binary bytes via FILE_UPLOAD...');
          const videoRes = await this.fetchImpl(targetAssetUrl);
          if (!videoRes.ok) throw new Error(`Failed to fetch video asset (${videoRes.status})`);
          const videoBytes = Buffer.from(await videoRes.arrayBuffer());
          res = await safeInitVideo(true, videoBytes);
          const uploadUrl = res.data?.upload_url;
          if (uploadUrl) {
            await uploadBinaryChunks(uploadUrl, videoBytes);
          }
        } else {
          throw err;
        }
      }

      const publishId = res.data?.publish_id;
      if (!publishId) {
        throw new SocialPlatformError({
          platform: 'tiktok',
          code: 'tiktok_publish_id_missing',
          message: 'TikTok accepted the video request but did not return a publish ID.',
        });
      }

      const statusResult = await this.checkPublishStatus(publishId, effectivePostMode);
      statusResult.providerResponse = { ...statusResult.providerResponse, creator_info: creatorInfo };
      return statusResult;
    }

    // 2. Direct Photo / Photo Carousel Post
    const photoPostInfo: Record<string, unknown> = {
      title: String(request.title || '').slice(0, 90),
      description: String(request.caption || '').slice(0, 4000),
    };
    if (postMode === 'DIRECT_POST') {
      Object.assign(photoPostInfo, {
        privacy_level: privacyLevel,
        disable_comment: Boolean(settings.disable_comment || creatorInfo.comment_disabled),
        auto_add_music: Boolean(settings.auto_add_music),
        ...commonDisclosure,
      });
    }

    const rawCoverIndex = Number(settings.photo_cover_index);
    const requestedCoverIndex = Number.isFinite(rawCoverIndex) ? Math.max(0, Math.floor(rawCoverIndex)) : 0;
    const photoCoverIndex = Math.min(Math.max(0, targetMediaUrls.length - 1), requestedCoverIndex);

    const photoPayload = {
      media_type: 'PHOTO',
      post_mode: postMode,
      post_info: photoPostInfo,
      source_info: {
        source: 'PULL_FROM_URL',
        photo_images: targetMediaUrls,
        photo_cover_index: photoCoverIndex,
      },
    };

    let res: Record<string, any>;
    let actualPostMode: 'DIRECT_POST' | 'MEDIA_UPLOAD' = postMode;
    try {
      res = await this.postJson('/post/publish/content/init/', photoPayload);
    } catch (err: any) {
      if (err?.details?.provider_code === 'unaudited_client_can_only_post_to_private_accounts' || err?.message?.includes('unaudited')) {
        console.log('[TikTok Adapter] App unaudited for public direct posts. Falling back to MEDIA_UPLOAD draft mode...');
        actualPostMode = 'MEDIA_UPLOAD';
        photoPayload.post_mode = 'MEDIA_UPLOAD';
        photoPayload.post_info = {
          title: String(request.title || '').slice(0, 90),
          description: String(request.caption || '').slice(0, 4000),
        };
        res = await this.postJson('/post/publish/content/init/', photoPayload);
      } else {
        throw err;
      }
    }
    const publishId = res.data?.publish_id;
    if (!publishId) {
      throw new SocialPlatformError({
        platform: 'tiktok',
        code: 'tiktok_publish_id_missing',
        message: 'TikTok accepted the photo request but did not return a publish ID.',
      });
    }

    const statusResult = await this.checkPublishStatus(publishId, actualPostMode);
    statusResult.providerResponse = { ...statusResult.providerResponse, creator_info: creatorInfo };
    return statusResult;
  }
}
