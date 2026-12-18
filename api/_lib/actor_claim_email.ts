import { getResend } from './resend.js';
import { WELCOME_EMAIL_ASSETS } from './welcome_email.js';

const SITE = 'https://muvidb.com';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeEmailPhoto(raw?: string | null): string {
  const url = String(raw || '').replace(/[\r\n\t]/g, '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) return '';
  if (/(^|\.)(supabase\.co|tmdb\.org|media-amazon\.com|muvidb\.com)$/i.test(new URL(url).hostname)) {
    return url;
  }
  return `${SITE}/api/media?url=${encodeURIComponent(url)}`;
}

export async function sendActorClaimApprovedEmail(opts: {
  email: string;
  userName?: string | null;
  personName: string;
  personSlug?: string | null;
  personHandle?: string | null;
  personPhotoUrl?: string | null;
  personRole?: string | null;
  dashboardUrl: string;
}) {
  const resend = getResend();
  if (!resend) return { ok: false as const, error: 'RESEND_API_KEY not configured' };

  const firstName = (opts.userName || opts.personName || '').trim().split(/\s+/)[0] || 'there';
  const cleanHandle = opts.personHandle ? String(opts.personHandle).replace(/^@+/, '').trim() : '';
  const publicPath = cleanHandle
    ? `/@${cleanHandle}`
    : opts.personSlug
    ? `/people/${opts.personSlug}`
    : '';
  const publicProfileUrl = publicPath ? `${SITE}${publicPath}` : opts.dashboardUrl;
  const displayProfileUrl = publicPath ? `muvidb.com${publicPath}` : 'muvidb.com/pro-dashboard';
  const shareSep = opts.dashboardUrl.includes('?') ? '&' : '?';
  const spotlightShareUrl = `${opts.dashboardUrl}${shareSep}share=spotlight`;
  const creatorLinkUrl = `${opts.dashboardUrl}${shareSep}tab=creator-link`;
  const safePhoto = normalizeEmailPhoto(opts.personPhotoUrl);

  const safeFirstName = escapeHtml(firstName);
  const safePersonName = escapeHtml(opts.personName);
  const safeRole = escapeHtml((opts.personRole || 'Film Professional').toUpperCase());
  const safeDisplayUrl = escapeHtml(displayProfileUrl);
  const safePublicUrl = escapeHtml(publicProfileUrl);
  const safeDashboardUrl = escapeHtml(opts.dashboardUrl);
  const safeSpotlightUrl = escapeHtml(spotlightShareUrl);
  const safeCreatorLinkUrl = escapeHtml(creatorLinkUrl);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Your MuviDB Pro Profile Is Verified</title>
<style>
  @media only screen and (max-width: 600px) {
    .outer-pad { padding: 16px 8px !important; }
    .pad-x { padding-left: 20px !important; padding-right: 20px !important; }
    .hero-pad { padding: 28px 20px 20px !important; }
    .card-pad { padding: 20px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .dark-header { background-color: #0b0d11 !important; }
    .dark-card { background-color: #0b0d11 !important; border-color: #272b36 !important; }
  }
  [data-ogsc] .dark-header { background-color: #0b0d11 !important; }
  [data-ogsc] .dark-card { background-color: #0b0d11 !important; }
</style>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f6;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="outer-pad" style="background-color:#f4f4f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:20px;overflow:hidden;">
          <!-- Dark Brand Header (White Wordmark so it stays high-contrast across themes) -->
          <tr>
            <td class="dark-header pad-x" style="padding:24px 32px;background-color:#0b0d11;background-image:linear-gradient(#0b0d11,#0b0d11);border-bottom:1px solid #1f2430;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <img src="${escapeHtml(WELCOME_EMAIL_ASSETS.whiteLogoUrl)}" alt="MuviDB" height="30" style="display:block;height:30px;width:auto;color:#ffffff;font-size:18px;font-weight:800;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:#ff5a1f;color:#ffffff;font-size:10px;font-weight:800;letter-spacing:1.4px;padding:6px 12px;border-radius:999px;text-transform:uppercase;white-space:nowrap;">PRO VERIFIED</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Headline & Concise Intro -->
          <tr>
            <td class="hero-pad" style="padding:36px 32px 24px;">
              <p style="margin:0 0 12px;color:#ea4c10;font-size:11px;font-weight:800;letter-spacing:2.2px;text-transform:uppercase;">CONGRATULATIONS</p>
              <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;font-weight:800;color:#0b0d11;">
                Your ${safePersonName} Pro profile is verified
              </h1>
              <p style="margin:0;font-size:15px;line-height:1.7;color:#4b5563;">
                Hi ${safeFirstName}, your official MuviDB Pro page is live. Claim your <strong>Creator Link</strong> for social bios and share your QR Spotlight Card anywhere.
              </p>
            </td>
          </tr>

          <!-- Spotlight Profile Card -->
          <tr>
            <td class="pad-x" style="padding:4px 32px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="dark-card" style="background-color:#0b0d11;background-image:linear-gradient(#0b0d11,#0b0d11);border:1px solid #272b36;border-radius:16px;overflow:hidden;">
                <tr>
                  <td class="card-pad" style="padding:24px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        ${safePhoto ? `
                        <td width="88" valign="top" style="padding-right:18px;">
                          <img src="${escapeHtml(safePhoto)}" alt="${safePersonName}" width="72" height="88" style="display:block;width:72px;height:88px;object-fit:cover;border-radius:12px;border:2px solid #ff5a1f;" />
                        </td>` : ''}
                        <td valign="middle">
                          <div style="font-size:10px;font-weight:800;letter-spacing:1.6px;color:#ff5a1f;text-transform:uppercase;margin-bottom:6px;">${safeRole} · MUVIDB PRO</div>
                          <div style="font-size:20px;font-weight:800;color:#ffffff;line-height:1.2;margin-bottom:6px;">${safePersonName}</div>
                          <div style="font-size:13px;line-height:1.5;color:#cbd5e1;">
                            Ready for casting directors, press &amp; fans.
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top:18px;">
                          <a href="${safePublicUrl}" style="display:inline-block;background-color:#ff5a1f;color:#ffffff;font-size:12.5px;font-weight:800;text-decoration:none;padding:9px 16px;border-radius:999px;white-space:nowrap;">
                            ${safeDisplayUrl}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Spacious Highlight Rows -->
          <tr>
            <td class="pad-x" style="padding:0 32px 28px;">
              <p style="margin:0 0 14px;font-size:11px;font-weight:800;letter-spacing:1.6px;color:#71717a;text-transform:uppercase;">What you unlocked</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="background-color:#f8f9fb;border:1px solid #eceef2;border-radius:12px;padding:14px 16px;">
                    <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:4px;">
                      Creator Link (@handle)
                    </div>
                    <div style="font-size:13px;line-height:1.55;color:#52525b;">
                      Set up a clean link-in-bio page for showreels, top credits &amp; bookings.
                      <a href="${safeCreatorLinkUrl}" style="color:#ea4c10;font-weight:700;text-decoration:none;white-space:nowrap;"> Set up →</a>
                    </div>
                  </td>
                </tr>
                <tr><td style="height:10px;font-size:1px;line-height:1px;">&nbsp;</td></tr>
                <tr>
                  <td style="background-color:#f8f9fb;border:1px solid #eceef2;border-radius:12px;padding:14px 16px;">
                    <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:4px;">
                      4:5 QR Spotlight Card
                    </div>
                    <div style="font-size:13px;line-height:1.55;color:#52525b;">
                      Download your verified portrait card for Instagram Stories, WhatsApp &amp; X.
                    </div>
                  </td>
                </tr>
                <tr><td style="height:10px;font-size:1px;line-height:1px;">&nbsp;</td></tr>
                <tr>
                  <td style="background-color:#f8f9fb;border:1px solid #eceef2;border-radius:12px;padding:14px 16px;">
                    <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:4px;">
                      Industry CV &amp; Casting Calls
                    </div>
                    <div style="font-size:13px;line-height:1.55;color:#52525b;">
                      Export a casting-ready PDF resume and apply directly to open roles.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Stacked Full-Width Single-Line CTAs -->
          <tr>
            <td class="pad-x" style="padding:4px 32px 36px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="padding-bottom:12px;">
                    <a href="${safeSpotlightUrl}" style="display:block;width:100%;box-sizing:border-box;background-color:#ff5a1f;color:#ffffff;font-size:14.5px;font-weight:800;text-decoration:none;text-align:center;padding:15px 20px;border-radius:12px;white-space:nowrap;">
                      Get Your Spotlight Share Card →
                    </a>
                  </td>
                </tr>
                <tr>
                  <td>
                    <a href="${safeDashboardUrl}" style="display:block;width:100%;box-sizing:border-box;background-color:#f4f4f6;border:1px solid #d4d4d8;color:#111827;font-size:14.5px;font-weight:700;text-decoration:none;text-align:center;padding:14px 20px;border-radius:12px;white-space:nowrap;">
                      Open Pro Dashboard
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="pad-x" style="padding:20px 32px;background-color:#fafafa;border-top:1px solid #e4e4e7;font-size:11.5px;line-height:1.7;color:#71717a;">
              <div style="margin-bottom:6px;">
                Public profile: <a href="${safePublicUrl}" style="color:#ea4c10;text-decoration:none;font-weight:600;white-space:nowrap;">${safeDisplayUrl}</a>
              </div>
              <div>
                MuviDB — Every Film. Every Credit. ·
                <a href="${escapeHtml(WELCOME_EMAIL_ASSETS.social.instagram)}" style="color:#52525b;text-decoration:none;">Instagram</a> ·
                <a href="${escapeHtml(WELCOME_EMAIL_ASSETS.social.x)}" style="color:#52525b;text-decoration:none;">X</a> ·
                <a href="${escapeHtml(WELCOME_EMAIL_ASSETS.social.linkedin)}" style="color:#52525b;text-decoration:none;">LinkedIn</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const from = (process.env.RESEND_FROM_EMAIL || '').trim() || 'MuviDB <support@muvidb.com>';
  const replyTo = (process.env.RESEND_REPLY_TO || '').trim() || 'support@muvidb.com';
  const { data, error } = await resend.emails.send({
    from,
    to: opts.email,
    subject: `Congratulations — your ${opts.personName} MuviDB Pro profile is verified`,
    replyTo,
    html,
  });
  if (error) return { ok: false as const, error: error.message || 'Email send failed' };
  return { ok: true as const, emailId: data?.id || null };
}

export async function sendProEditRevertedEmail(opts: {
  email: string;
  userName?: string | null;
  personName: string;
  personSlug?: string | null;
  personHandle?: string | null;
  changeSummary: string;
  reason: string;
  dashboardUrl: string;
}) {
  const resend = getResend();
  if (!resend) return { ok: false as const, error: 'RESEND_API_KEY not configured' };

  const firstName = (opts.userName || opts.personName || '').trim().split(/\s+/)[0] || 'there';
  const cleanHandle = opts.personHandle ? String(opts.personHandle).replace(/^@+/, '').trim() : '';
  const publicPath = cleanHandle
    ? `/@${cleanHandle}`
    : opts.personSlug
    ? `/people/${opts.personSlug}`
    : '';
  const publicProfileUrl = publicPath ? `${SITE}${publicPath}` : opts.dashboardUrl;

  const safeFirstName = escapeHtml(firstName);
  const safePersonName = escapeHtml(opts.personName);
  const safeSummary = escapeHtml(opts.changeSummary || 'Profile update');
  const safeReason = escapeHtml(opts.reason || 'Did not meet editorial verification guidelines.');
  const safeDashboardUrl = escapeHtml(opts.dashboardUrl);
  const safePublicUrl = escapeHtml(publicProfileUrl);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>MuviDB Pro Update Notice</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f6;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:24px 32px;background-color:#0b0d11;border-bottom:1px solid #1f2430;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle">
                    <img src="${escapeHtml(WELCOME_EMAIL_ASSETS.whiteLogoUrl)}" alt="MuviDB" height="30" style="display:block;height:30px;width:auto;color:#ffffff;font-size:18px;font-weight:800;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:#ef4444;color:#ffffff;font-size:10px;font-weight:800;letter-spacing:1.4px;padding:6px 12px;border-radius:999px;text-transform:uppercase;white-space:nowrap;">UPDATE REVERTED</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 32px 20px;">
              <p style="margin:0 0 10px;color:#ea4c10;font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;">EDITORIAL REVIEW NOTICE</p>
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;font-weight:800;color:#0b0d11;">
                A recent update on ${safePersonName} was reverted
              </h1>
              <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#4b5563;">
                Hi ${safeFirstName}, our editorial team reviewed a recent change made to your MuviDB Pro profile and restored the previous verified record.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8f9fb;border:1px solid #e4e4e7;border-radius:14px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#71717a;text-transform:uppercase;margin-bottom:4px;">Change Reviewed</div>
                    <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:14px;">${safeSummary}</div>
                    <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#b91c1c;text-transform:uppercase;margin-bottom:4px;">Reason Provided</div>
                    <div style="font-size:14px;line-height:1.55;color:#111827;">${safeReason}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 32px;">
              <a href="${safeDashboardUrl}" style="display:inline-block;background-color:#ff5a1f;color:#ffffff;font-size:14px;font-weight:800;text-decoration:none;padding:13px 22px;border-radius:12px;">
                Open Pro Dashboard →
              </a>
              <p style="margin:14px 0 0;font-size:12px;line-height:1.6;color:#71717a;">
                If you have supporting verification details or believe this was reverted in error, reply directly to this email or update your entry with a source note in your dashboard.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#fafafa;border-top:1px solid #e4e4e7;font-size:11.5px;color:#71717a;">
              Public profile: <a href="${safePublicUrl}" style="color:#ea4c10;text-decoration:none;font-weight:600;">${safePersonName}</a> · MuviDB Editorial Support
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const from = (process.env.RESEND_FROM_EMAIL || '').trim() || 'MuviDB <support@muvidb.com>';
  const replyTo = (process.env.RESEND_REPLY_TO || '').trim() || 'support@muvidb.com';
  const { data, error } = await resend.emails.send({
    from,
    to: opts.email,
    subject: `MuviDB Pro notice: an update on ${opts.personName} was reverted`,
    replyTo,
    html,
  });
  if (error) return { ok: false as const, error: error.message || 'Email send failed' };
  return { ok: true as const, emailId: data?.id || null };
}
