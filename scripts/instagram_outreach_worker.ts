/**
 * Instagram DM Automated Outreach Worker
 *
 * Safely executes targeted Instagram direct message outreach to emerging filmmakers,
 * crew, and actors with humanized keystrokes, strict safety intervals, and automatic
 * 4:5 QR Spotlight Share Card graphic attachment.
 *
 * Usage:
 *   npx tsx scripts/instagram_outreach_worker.ts
 *   npx tsx scripts/instagram_outreach_worker.ts --limit 10
 *   npx tsx scripts/instagram_outreach_worker.ts --person "bimbo-ademoye"
 *   npx tsx scripts/instagram_outreach_worker.ts --person "@lateefadedimeji" --dry-run
 *   npx tsx scripts/instagram_outreach_worker.ts --no-spotlight
 */
import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');

import fs from 'fs';
import { chromium } from 'playwright-extra';
import stealthPlugin from 'puppeteer-extra-plugin-stealth';
import dotenv from 'dotenv';
import { supabase as serviceSupabase } from './lib/db.js';
import { getSessionPath, isSessionSaved, OUTREACH_IG_HANDLE } from './lib/ig_session_manager.js';
import { sendTelegramMessage } from '../api/_lib/telegram.js';
import { extractInstagramHandle } from '../api/_lib/outreach_generator.js';
import { renderSpotlightCardToFile } from './lib/render_spotlight_card.js';

dotenv.config({ path: '.env.local' });
dotenv.config();

chromium.use(stealthPlugin());

const MAX_SAFE_BATCH_LIMIT = 50;
const SPOTLIGHT_OPT_OUT_TAG = '[no_spotlight]';

interface WorkerArgs {
  limit: number;
  dryRun: boolean;
  personTarget: string | null;
  messageOverride: string | null;
  noSpotlight: boolean;
  minDelaySec: number;
  maxDelaySec: number;
}

function parseArgs(): WorkerArgs {
  const args = process.argv.slice(2);
  let limit = 25;
  let dryRun = false;
  let personTarget: string | null = null;
  let messageOverride: string | null = null;
  let noSpotlight = false;
  const minDelaySec = 45;
  const maxDelaySec = 105;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--no-spotlight') noSpotlight = true;
    else if ((arg === '--limit') && args[i + 1]) {
      limit = parseInt(args[i + 1], 10) || 25;
      i++;
    } else if (arg.startsWith('--limit=')) {
      limit = parseInt(arg.split('=')[1], 10) || 25;
    } else if ((arg === '--person' || arg === '--handle') && args[i + 1]) {
      personTarget = args[i + 1].trim();
      i++;
    } else if (arg.startsWith('--person=') || arg.startsWith('--handle=')) {
      personTarget = arg.split('=').slice(1).join('=').trim();
    } else if (arg === '--message' && args[i + 1]) {
      messageOverride = args[i + 1];
      i++;
    } else if (arg.startsWith('--message=')) {
      messageOverride = arg.split('=').slice(1).join('=');
    }
  }

  limit = Math.max(1, Math.min(MAX_SAFE_BATCH_LIMIT, limit));
  return { limit, dryRun, personTarget, messageOverride, noSpotlight, minDelaySec, maxDelaySec };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function honorificFromGender(gender?: string | null): 'Sir' | 'Ma' | 'Sir/Ma' {
  const g = String(gender || '').trim().toLowerCase();
  if (g === 'male' || g === 'm') return 'Sir';
  if (g === 'female' || g === 'f') return 'Ma';
  return 'Sir/Ma';
}

function industryLabelFromNationality(nationality?: string | null): string {
  const nat = String(nationality || '').trim();
  if (!nat || /niger/i.test(nat)) return 'Nollywood';
  return nat;
}

function defaultOutreachPitch(person: { name?: string | null; slug?: string | null; id: string; gender?: string | null; nationality?: string | null }): string {
  const honorific = honorificFromGender(person.gender);
  const industry = industryLabelFromNationality(person.nationality);
  const slug = person.slug || person.id;
  const profileUrl = `https://muvidb.com/people/${encodeURIComponent(slug)}`;
  return `Good day ${honorific},\n\nGreetings from all of us at MuviDB. We hope you're doing well.\n\nWe genuinely appreciate your contributions to ${industry} and African cinema. As part of our work to archive and celebrate the industry's talent, we've put together a dedicated filmography profile for you on MuviDB.\n\nWhenever you have a moment, we'd love to invite you to review your credits and claim your profile here: ${profileUrl}\n\nWarm regards,\nTeam MuviDB`;
}

const PEOPLE_OUTREACH_SELECT = 'id, name, slug, instagram_url, known_for_department, gender, nationality';

async function resolveTargetQueue(args: WorkerArgs) {
  if (!args.personTarget) {
    const { data, error } = await serviceSupabase
      .from('artist_outreach')
      .select(`
        id,
        person_id,
        status,
        last_message,
        notes,
        people:person_id (
          id,
          name,
          slug,
          instagram_url,
          known_for_department,
          gender,
          nationality
        )
      `)
      .eq('status', 'queued')
      .order('created_at', { ascending: true })
      .limit(args.limit);

    if (error) throw error;
    return data || [];
  }

  const target = args.personTarget.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
  const cleanHandle = target.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0];

  let person: any = null;
  if (isUuid) {
    const { data } = await serviceSupabase
      .from('people')
      .select(PEOPLE_OUTREACH_SELECT)
      .eq('id', target)
      .maybeSingle();
    person = data;
  }
  if (!person) {
    const { data } = await serviceSupabase
      .from('people')
      .select(PEOPLE_OUTREACH_SELECT)
      .eq('slug', target)
      .maybeSingle();
    person = data;
  }
  if (!person && cleanHandle) {
    const { data } = await serviceSupabase
      .from('people')
      .select(PEOPLE_OUTREACH_SELECT)
      .ilike('instagram_url', `%${cleanHandle}%`)
      .limit(1)
      .maybeSingle();
    person = data;
  }
  if (!person) {
    const { data } = await serviceSupabase
      .from('people')
      .select(PEOPLE_OUTREACH_SELECT)
      .ilike('name', `%${target}%`)
      .limit(1)
      .maybeSingle();
    person = data;
  }

  if (!person) {
    throw new Error(`Artist "${args.personTarget}" was not found by id, slug, Instagram handle, or name.`);
  }

  const { data: outreachRow } = await serviceSupabase
    .from('artist_outreach')
    .select('id, person_id, status, last_message, notes')
    .eq('person_id', person.id)
    .maybeSingle();

  const resolvedMessage =
    (args.messageOverride && args.messageOverride.trim()) ||
    outreachRow?.last_message ||
    defaultOutreachPitch(person);

  let rowId = outreachRow?.id || null;
  if (!args.dryRun && !rowId) {
    const { data: inserted } = await serviceSupabase
      .from('artist_outreach')
      .upsert(
        {
          person_id: person.id,
          status: 'queued',
          last_message: resolvedMessage,
          notes: 'Instant Send CLI target',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'person_id' },
      )
      .select('id')
      .single();
    rowId = inserted?.id || null;
  }

  return [
    {
      id: rowId,
      person_id: person.id,
      status: outreachRow?.status || 'queued',
      last_message: resolvedMessage,
      notes: outreachRow?.notes || '',
      people: person,
    },
  ];
}

async function typeHumanLike(page: any, input: any, text: string) {
  await input.focus();
  for (const char of text) {
    if (char === '\r') continue;
    if (char === '\n') {
      // Shift+Enter inserts a newline inside Instagram Web DM instead of submitting mid-pitch
      await page.keyboard.press('Shift+Enter');
      await page.waitForTimeout(randomBetween(110, 230));
      continue;
    }
    await page.keyboard.type(char, { delay: randomBetween(35, 95) });
  }
}

async function findExactMessageButton(page: any, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const candidates = [
      page.getByRole('button', { name: 'Message', exact: true }),
      page.getByRole('link', { name: 'Message', exact: true }),
      page.locator('header div[role="button"]').filter({ hasText: /^\s*Message\s*$/ }),
    ];

    for (const candidate of candidates) {
      const count = await candidate.count();
      for (let index = 0; index < count; index++) {
        const element = candidate.nth(index);
        if (await element.isVisible().catch(() => false)) return element;
      }
    }

    await page.waitForTimeout(500);
  }

  return null;
}

async function findMessageInput(page: any) {
  const input = page.locator([
    'div[aria-label="Message"][contenteditable="true"]',
    'div[role="textbox"][contenteditable="true"]',
    'textarea[placeholder*="Message" i]',
  ].join(', ')).filter({ visible: true }).first();

  await input.waitFor({ state: 'visible', timeout: 20000 });
  return input;
}

async function waitForBlobPreviewCount(page: any, minCount: number, timeoutMs = 10000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const count = await page.locator('img[src^="blob:"]').count().catch(() => 0);
    if (count >= minCount) return count;
    await page.waitForTimeout(350);
  }
  return await page.locator('img[src^="blob:"]').count().catch(() => 0);
}

async function attachAndSendSpotlightCard(page: any, cardPath: string, inputElem: any): Promise<boolean> {
  if (!cardPath || !fs.existsSync(cardPath)) return false;

  const beforeBlobs = await page.locator('img[src^="blob:"]').count().catch(() => 0);
  const composerFileSelector = 'input[type="file"][accept*=".jpg"], input[type="file"][accept*="image"], input[type="file"]';

  // Wait up to 8s for Instagram DM's file uploader input to mount inside the active thread
  await page.locator(composerFileSelector).first().waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});

  const fileInput = page.locator(composerFileSelector).last();
  const count = await fileInput.count().catch(() => 0);

  let attachedCount = beforeBlobs;
  if (count > 0) {
    console.log(`🖼️ Attaching 4:5 Spotlight Share Card (${cardPath})...`);
    await fileInput.setInputFiles(cardPath);
    attachedCount = await waitForBlobPreviewCount(page, beforeBlobs + 1, 9000);
  }

  // Fallback: trigger Instagram's native "Add Photo or Video" button via Playwright filechooser
  if (attachedCount <= beforeBlobs) {
    const photoBtn = page.locator('[aria-label="Add Photo or Video"], div[role="button"]:has(svg[aria-label="Add Photo or Video"])').filter({ visible: true }).first();
    if (await photoBtn.isVisible().catch(() => false)) {
      console.log('📎 Retrying image attach via Add Photo or Video file chooser...');
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
        photoBtn.click().catch(() => {}),
      ]);
      if (chooser) {
        await chooser.setFiles(cardPath);
        attachedCount = await waitForBlobPreviewCount(page, beforeBlobs + 1, 9000);
      }
    }
  }

  if (attachedCount <= beforeBlobs) {
    console.warn('⚠️ Spotlight image preview did not appear in DM composer; continuing with text pitch only.');
    return false;
  }

  // Allow thumbnail/upload prep before clicking Send
  await page.waitForTimeout(randomBetween(1500, 2300));

  const exactSendBtn = page
    .locator('div[role="button"][aria-label="Send"], button[aria-label="Send"]')
    .filter({ visible: true })
    .last();
  const roleSendBtn = page
    .getByRole('button', { name: 'Send', exact: true })
    .filter({ visible: true })
    .last();

  if (await exactSendBtn.isVisible().catch(() => false)) {
    await exactSendBtn.click();
  } else if (await roleSendBtn.isVisible().catch(() => false)) {
    await roleSendBtn.click();
  } else {
    if (inputElem) await inputElem.focus().catch(() => {});
    await page.keyboard.press('Enter');
  }

  // Verify attachment preview actually cleared from the composer after clicking Send
  const clearDeadline = Date.now() + 12000;
  while (Date.now() < clearDeadline) {
    const remainingBlobs = await page.locator('img[src^="blob:"]').count().catch(() => 0);
    if (remainingBlobs <= beforeBlobs) {
      await page.waitForTimeout(randomBetween(1200, 1800));
      return true;
    }
    await page.waitForTimeout(400);
  }

  console.warn('⚠️ Spotlight image preview remained stuck in composer after Send; marking imageSent=false.');
  return false;
}

async function runWorker() {
  const args = parseArgs();
  const { limit, dryRun, minDelaySec, maxDelaySec } = args;

  console.log('========================================================');
  console.log(`🚀 MUVIDB INSTAGRAM OUTREACH WORKER (@${OUTREACH_IG_HANDLE})`);
  console.log('========================================================');
  console.log(`Mode: ${dryRun ? '🔍 DRY RUN (Simulating only)' : '⚡ LIVE SENDER'}`);
  console.log(`Target: ${args.personTarget ? `Instant Single (${args.personTarget})` : `Batch Queue (limit ${limit})`}`);
  console.log(`Spotlight Graphic Attachment: ${args.noSpotlight ? 'OFF (--no-spotlight)' : 'ON (4:5 QR Card)'}`);
  console.log(`Sender Account: @${OUTREACH_IG_HANDLE}`);
  console.log(`Delay Range: ${minDelaySec}s - ${maxDelaySec}s between DMs`);
  console.log('--------------------------------------------------------');

  const sessionPath = getSessionPath();
  if (!isSessionSaved() && !dryRun) {
    console.error(`❌ No active Instagram browser session found for @${OUTREACH_IG_HANDLE}!`);
    console.error(`👉 Please run \`npm run ig:login\` and sign into @${OUTREACH_IG_HANDLE} first.`);
    process.exit(1);
  }

  let queue: any[] = [];
  try {
    queue = await resolveTargetQueue(args);
  } catch (fetchErr: any) {
    if (fetchErr?.code === '42501' || fetchErr?.message?.includes('permission denied')) {
      console.error('❌ Supabase Permission Denied: CLI scripts require SUPABASE_SERVICE_ROLE_KEY in .env.local.');
    } else {
      console.error('❌ Error resolving outreach targets:', fetchErr?.message || fetchErr);
    }
    process.exit(1);
  }

  if (!queue || queue.length === 0) {
    console.log('ℹ️ No items currently queued for outreach.');
    return;
  }

  console.log(`📋 Loaded ${queue.length} recipient(s).`);

  let sentCount = 0;
  let failCount = 0;
  let skipCount = 0;
  const processedNames: string[] = [];

  let browser: any = null;
  let context: any = null;
  let page: any = null;

  try {
    const needBrowserForDryRunCard = dryRun && Boolean(args.personTarget) && !args.noSpotlight;
    if (!dryRun || needBrowserForDryRunCard) {
      console.log('🌐 Launching stealth browser context...');
      browser = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
        ],
      });

      context = await browser.newContext(
        dryRun
          ? { viewport: { width: 1280, height: 800 } }
          : { storageState: sessionPath, viewport: { width: 1280, height: 800 } },
      );

      if (!dryRun) {
        page = await context.newPage();
        await page.goto('https://www.instagram.com/', { waitUntil: 'commit', timeout: 15000 }).catch(() => {});
        await page.waitForSelector('main, header, div[role="main"]', { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(3000);

        const currentUrl = page.url();
        if (currentUrl.includes('/accounts/login/')) {
          throw new Error('Session expired or invalidated. Please run `npm run ig:login` again.');
        }
      }
    }

    for (let i = 0; i < queue.length; i++) {
      const item: any = queue[i];
      const person = item.people;
      const personName = person?.name || 'Unknown';
      const igUrl = person?.instagram_url || '';
      const messageText = item.last_message;
      const shouldAttachSpotlight = !args.noSpotlight && !String(item.notes || '').includes(SPOTLIGHT_OPT_OUT_TAG);

      const rawHandle = extractInstagramHandle(igUrl);
      const handle = rawHandle.replace(/^@/, '').trim();
      console.log(`\n--------------------------------------------------------`);
      console.log(`[${i + 1}/${queue.length}] Processing: ${personName} (@${handle || 'missing'})`);

      if (!handle || !messageText) {
        console.warn(`⚠️ Missing handle or pitch text for ${personName}, skipping.`);
        if (!dryRun && item.id) {
          await serviceSupabase
            .from('artist_outreach')
            .update({ status: 'skipped', notes: 'Missing handle or message text' })
            .eq('id', item.id);
        }
        skipCount++;
        continue;
      }

      let spotlightPath: string | null = null;
      if (shouldAttachSpotlight && context) {
        try {
          spotlightPath = await renderSpotlightCardToFile(context, person.id);
          console.log(`🎨 Rendered 4:5 Spotlight Card: ${spotlightPath}`);
        } catch (cardErr: any) {
          console.warn(`⚠️ Failed to render Spotlight Card for ${personName}:`, cardErr?.message || cardErr);
        }
      }

      if (dryRun) {
        console.log(`📝 [SIMULATION] Target: https://www.instagram.com/${handle}/`);
        console.log(`🖼️ Spotlight Attachment: ${shouldAttachSpotlight ? (spotlightPath || 'Enabled (rendered on send)') : 'Disabled'}`);
        console.log(`💬 Message Preview:\n${messageText}`);
        sentCount++;
        processedNames.push(personName);
        continue;
      }

      try {
        console.log(`🔎 Navigating to profile: https://www.instagram.com/${handle}/`);
        await page.goto(`https://www.instagram.com/${handle}/`, { waitUntil: 'commit', timeout: 30000 });
        await page.waitForSelector('body', { state: 'visible', timeout: 10000 });
        await page.waitForTimeout(randomBetween(2500, 4500));

        const pageContent = await page.content();
        if (
          pageContent.includes("Sorry, this page isn't available") ||
          pageContent.includes('The link you followed may be broken')
        ) {
          console.warn(`⚠️ Profile for @${handle} is unavailable or private/suspended.`);
          if (item.id) {
            await serviceSupabase
              .from('artist_outreach')
              .update({ status: 'skipped', notes: 'IG Profile unavailable/broken' })
              .eq('id', item.id);
          }
          skipCount++;
          continue;
        }

        const messageBtn = await findExactMessageButton(page);
        if (!messageBtn) {
          const isPrivate = pageContent.includes('This account is private');
          if (isPrivate) {
            console.log('🔒 Account is private. No direct Message button.');
          }
          console.warn(`⚠️ Could not find Message button for @${handle}.`);
          if (item.id) {
            await serviceSupabase
              .from('artist_outreach')
              .update({ status: 'skipped', notes: 'No message button on profile' })
              .eq('id', item.id);
          }
          skipCount++;
          continue;
        }

        await messageBtn.click();
        await Promise.race([
          page.waitForURL(/\/direct\//, { timeout: 20000 }),
          page.locator('[contenteditable="true"][role="textbox"], textarea[placeholder*="Message" i]')
            .first()
            .waitFor({ state: 'visible', timeout: 20000 }),
        ]).catch(() => {});
        await page.waitForTimeout(randomBetween(1500, 2500));

        const notNowBtn = await page.$('button:has-text("Not Now")');
        if (notNowBtn) {
          await notNowBtn.click();
          await page.waitForTimeout(1000);
        }

        const inputElem = await findMessageInput(page).catch(() => null);
        if (!inputElem) {
          throw new Error(`Message button did not open a DM composer (URL: ${page.url()})`);
        }

        // Send Spotlight 4:5 Graphic first so it sits cleanly above the text pitch
        let imageSent = false;
        if (spotlightPath) {
          imageSent = await attachAndSendSpotlightCard(page, spotlightPath, inputElem).catch((err) => {
            console.warn('⚠️ Spotlight image send failed, continuing with text:', err?.message || err);
            return false;
          });
        }

        const activeInput = await findMessageInput(page).catch(() => inputElem);
        console.log(`✍️ Typing personalized pitch (${messageText.length} chars)...`);
        await typeHumanLike(page, activeInput, messageText);
        await page.waitForTimeout(randomBetween(1000, 2000));

        console.log('📤 Sending DM...');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(randomBetween(2500, 4000));

        const afterSendContent = await page.content();
        if (
          afterSendContent.includes('Action Blocked') ||
          afterSendContent.includes('Try Again Later') ||
          afterSendContent.includes('suspicious activity')
        ) {
          console.error('🚨 INSTAGRAM ACTION BLOCK DETECTED! HALTING WORKER TO PROTECT ACCOUNT.');
          if (item.id) {
            await serviceSupabase
              .from('artist_outreach')
              .update({ status: 'queued', notes: 'Halted: Action Block Detected' })
              .eq('id', item.id);
          }
          failCount++;
          break;
        }

        if (item.id) {
          await serviceSupabase
            .from('artist_outreach')
            .update({
              status: 'sent',
              contacted_at: new Date().toISOString(),
              notes: `Sent via @${OUTREACH_IG_HANDLE} to @${handle}${imageSent ? ' (+ Spotlight 4:5 card)' : ''}`,
            })
            .eq('id', item.id);
        }

        sentCount++;
        processedNames.push(personName);
        console.log(`✅ DM${imageSent ? ' + Spotlight Card' : ''} sent successfully to ${personName} (@${handle})!`);

        if (i < queue.length - 1) {
          const delaySec = randomBetween(minDelaySec, maxDelaySec);
          console.log(`⏳ Cooling down for ${delaySec}s before next contact...`);
          await sleep(delaySec * 1000);
        }
      } catch (itemErr: any) {
        console.error(`❌ Failed to send DM to ${personName}:`, itemErr?.message || itemErr);
        if (item.id) {
          await serviceSupabase
            .from('artist_outreach')
            .update({
              status: 'queued',
              notes: `Send error: ${itemErr?.message || 'Unknown'}`,
            })
            .eq('id', item.id);
        }
        failCount++;
      }
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  const summary = `📊 *Instagram Outreach Batch Completed*
• Mode: ${dryRun ? 'Dry Run' : 'Live'}
• Sent: ${sentCount}
• Skipped: ${skipCount}
• Failed: ${failCount}
• People: ${processedNames.slice(0, 5).join(', ')}${processedNames.length > 5 ? ` and ${processedNames.length - 5} more` : ''}`;

  console.log('\n========================================================');
  console.log(summary);
  console.log('========================================================');

  if (!dryRun && sentCount > 0) {
    try {
      await sendTelegramMessage(summary);
    } catch (tgErr) {
      console.warn('Telegram notification failed:', tgErr);
    }
  }
}

runWorker().catch((err) => {
  console.error('Fatal worker error:', err);
  process.exit(1);
});
