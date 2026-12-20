/**
 * Send a Telegram message via Bot API.
 * Requires TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID in env.
 */

export type TelegramInlineButton = {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
};

export type TelegramSendOpts = {
  text: string;
  chatId?: string;
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] };
  disablePreview?: boolean;
};

export async function sendTelegramMessage(
  textOrOpts: string | TelegramSendOpts,
): Promise<{ ok: boolean; error?: string; messageId?: number }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !defaultChatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set' };
  }

  const opts: TelegramSendOpts =
    typeof textOrOpts === 'string' ? { text: textOrOpts } : textOrOpts;
  const chatId = (opts.chatId || defaultChatId).trim();
  if (!chatId) return { ok: false, error: 'chat id missing' };

  try {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text: opts.text.slice(0, 3900),
      disable_web_page_preview: opts.disablePreview !== false,
    };
    if (opts.replyMarkup) body.reply_markup = opts.replyMarkup;

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    return { ok: true, messageId: json.result?.message_id };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

export type TelegramPhotoOpts = {
  photo: string | Buffer | Uint8Array;
  caption?: string;
  chatId?: string;
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] };
};

export async function sendTelegramPhoto(
  photoOrOpts: string | Buffer | Uint8Array | TelegramPhotoOpts,
  caption?: string,
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] },
  chatId?: string,
): Promise<{ ok: boolean; error?: string; messageId?: number }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !defaultChatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set' };
  }

  const opts: TelegramPhotoOpts =
    typeof photoOrOpts === 'string' || Buffer.isBuffer(photoOrOpts) || photoOrOpts instanceof Uint8Array
      ? { photo: photoOrOpts, caption, replyMarkup, chatId }
      : photoOrOpts;

  const targetChatId = (opts.chatId || defaultChatId).trim();
  if (!targetChatId) return { ok: false, error: 'chat id missing' };

  try {
    let res: Response;
    if (Buffer.isBuffer(opts.photo) || opts.photo instanceof Uint8Array) {
      const formData = new FormData();
      formData.append('chat_id', targetChatId);
      formData.append('photo', new Blob([opts.photo], { type: 'image/png' }), 'photo.png');
      if (opts.caption) formData.append('caption', opts.caption.slice(0, 1024));
      if (opts.replyMarkup) formData.append('reply_markup', JSON.stringify(opts.replyMarkup));

      res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        body: formData,
      });
    } else {
      const body: Record<string, unknown> = {
        chat_id: targetChatId,
        photo: opts.photo,
      };
      if (opts.caption) body.caption = opts.caption.slice(0, 1024);
      if (opts.replyMarkup) body.reply_markup = opts.replyMarkup;

      res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      // If photo failed (e.g. invalid URL), fallback to message
      if (opts.caption) {
        return sendTelegramMessage({
          text: opts.caption,
          chatId: targetChatId,
          replyMarkup: opts.replyMarkup,
        });
      }
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    return { ok: true, messageId: json.result?.message_id };
  } catch (e: any) {
    if (opts.caption) {
      return sendTelegramMessage({
        text: opts.caption,
        chatId: targetChatId,
        replyMarkup: opts.replyMarkup,
      });
    }
    return { ok: false, error: e?.message || String(e) };
  }
}

export type TelegramMediaItem = {
  photo: Buffer | Uint8Array | string;
  caption?: string;
};

export async function sendTelegramMediaGroup(
  mediaItems: TelegramMediaItem[],
  chatId?: string,
): Promise<{ ok: boolean; error?: string; messageIds?: number[] }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !defaultChatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set' };
  }
  const targetChatId = (chatId || defaultChatId).trim();
  if (!targetChatId) return { ok: false, error: 'chat id missing' };

  try {
    const formData = new FormData();
    formData.append('chat_id', targetChatId);

    const mediaList = mediaItems.map((item, idx) => {
      const attachName = `attach://photo_${idx}`;
      if (Buffer.isBuffer(item.photo) || item.photo instanceof Uint8Array) {
        formData.append(`photo_${idx}`, new Blob([item.photo], { type: 'image/png' }), `photo_${idx}.png`);
        return {
          type: 'photo',
          media: attachName,
          ...(item.caption ? { caption: item.caption.slice(0, 1024) } : {}),
        };
      } else {
        return {
          type: 'photo',
          media: item.photo,
          ...(item.caption ? { caption: item.caption.slice(0, 1024) } : {}),
        };
      }
    });

    formData.append('media', JSON.stringify(mediaList));

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMediaGroup`, {
      method: 'POST',
      body: formData,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    const messageIds = (json.result || []).map((m: any) => m.message_id);
    return { ok: true, messageIds };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'sendMediaGroup failed' };
  }
}

export type TelegramVideoOpts = {
  video: string;
  caption?: string;
  chatId?: string;
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] };
  // Without these Telegram guesses, and a 1080x1920 review clip can render as
  // a small square — which makes a vertical cut impossible to judge.
  width?: number;
  height?: number;
  duration?: number;
};

export async function sendTelegramVideo(
  videoOrOpts: string | TelegramVideoOpts,
  caption?: string,
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] },
  chatId?: string,
): Promise<{ ok: boolean; error?: string; messageId?: number; fileId?: string }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const defaultChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !defaultChatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set' };
  }

  const opts: TelegramVideoOpts =
    typeof videoOrOpts === 'string'
      ? { video: videoOrOpts, caption, replyMarkup, chatId }
      : videoOrOpts;

  const targetChatId = (opts.chatId || defaultChatId).trim();
  if (!targetChatId) return { ok: false, error: 'chat id missing' };

  try {
    const body: Record<string, unknown> = {
      chat_id: targetChatId,
      video: opts.video,
      supports_streaming: true,
    };
    if (opts.caption) body.caption = opts.caption.slice(0, 1024);
    if (opts.replyMarkup) body.reply_markup = opts.replyMarkup;
    if (opts.width) body.width = Math.round(opts.width);
    if (opts.height) body.height = Math.round(opts.height);
    if (opts.duration) body.duration = Math.round(opts.duration);

    const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      // If Telegram's servers cannot directly fetch the external CDN URL, fetch buffer and upload directly
      if (typeof opts.video === 'string' && opts.video.startsWith('http')) {
        try {
          const vidFetch = await fetch(opts.video, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Referer': 'https://www.instagram.com/',
            },
          });
          if (vidFetch.ok) {
            const arrayBuffer = await vidFetch.arrayBuffer();
            const blob = new Blob([arrayBuffer], { type: 'video/mp4' });
            const formData = new FormData();
            formData.append('chat_id', targetChatId);
            formData.append('video', blob, 'video.mp4');
            if (opts.width) formData.append('width', String(Math.round(opts.width)));
            if (opts.height) formData.append('height', String(Math.round(opts.height)));
            if (opts.duration) formData.append('duration', String(Math.round(opts.duration)));
            formData.append('supports_streaming', 'true');
            if (opts.caption) formData.append('caption', opts.caption.slice(0, 1024));
            if (opts.replyMarkup) formData.append('reply_markup', JSON.stringify(opts.replyMarkup));

            const uploadRes = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
              method: 'POST',
              body: formData,
            });
            const uploadJson = await uploadRes.json().catch(() => ({}));
            if (uploadRes.ok && uploadJson.ok) {
              return {
                ok: true,
                messageId: uploadJson.result?.message_id,
                fileId: uploadJson.result?.video?.file_id,
              };
            }
          }
        } catch (uploadErr) {
          console.warn('[sendTelegramVideo] Upload fallback error:', uploadErr);
        }
      }

      if (opts.caption) {
        return sendTelegramMessage({
          text: opts.caption,
          chatId: targetChatId,
          replyMarkup: opts.replyMarkup,
        });
      }
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      messageId: json.result?.message_id,
      fileId: json.result?.video?.file_id,
    };
  } catch (e: any) {
    if (opts.caption) {
      return sendTelegramMessage({
        text: opts.caption,
        chatId: targetChatId,
        replyMarkup: opts.replyMarkup,
      });
    }
    return { ok: false, error: e?.message || String(e) };
  }
}

export async function answerTelegramCallback(
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || !callbackQueryId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: (text || 'OK').slice(0, 180),
        show_alert: false,
      }),
    });
  } catch {
    /* ignore */
  }
}

export function telegramConfigured() {
  return Boolean(
    (process.env.TELEGRAM_BOT_TOKEN || '').trim()
    && (process.env.TELEGRAM_CHAT_ID || '').trim(),
  );
}

/** Only this chat may run ops commands (private chat with you). */
export function isAllowedOpsChat(chatId: string | number | undefined | null): boolean {
  const allowed = (process.env.TELEGRAM_CHAT_ID || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowed.length || chatId == null) return false;
  return allowed.includes(String(chatId).trim());
}

export async function getTelegramFileUrl(fileId: string): Promise<string | null> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || !fileId) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${fileId}`);
    if (!res.ok) return null;
    const json = await res.json();
    if (json.ok && json.result?.file_path) {
      return `https://api.telegram.org/file/bot${token}/${json.result.file_path}`;
    }
    return null;
  } catch {
    return null;
  }
}

export type TelegramEditMessageOpts = {
  chatId: string | number;
  messageId: number;
  text: string;
  replyMarkup?: { inline_keyboard: TelegramInlineButton[][] };
  disablePreview?: boolean;
};

export async function editTelegramMessageText(
  opts: TelegramEditMessageOpts,
): Promise<{ ok: boolean; error?: string }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not set' };

  try {
    const body: Record<string, unknown> = {
      chat_id: opts.chatId,
      message_id: opts.messageId,
      text: opts.text.slice(0, 3900),
      disable_web_page_preview: opts.disablePreview !== false,
    };
    if (opts.replyMarkup) body.reply_markup = opts.replyMarkup;

    const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json?.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}


