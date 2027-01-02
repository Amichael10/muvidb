import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');

import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

async function main() {
  const startedAt = Date.now();
  const force = process.argv.includes('--force');

  console.log('---------------------------------------------------------');
  console.log('YOUTUBE WEBSUB RENEWAL (GITHUB ACTIONS RUNNER)');
  console.log(`Started at: ${new Date().toISOString()} (force=${force})`);
  console.log('---------------------------------------------------------');

  const { supabase } = await import('../api/_lib/supabase.js');
  const { renewYouTubeWebSubSubscriptions } = await import('../api/_lib/youtube_websub.js');

  try {
    const result = await renewYouTubeWebSubSubscriptions({
      force,
      concurrency: 12,
      timeBudgetMs: 240_000,
    });

    const summary = {
      channels: result.channels,
      current: result.current,
      requested: result.requested,
      deferred: result.deferred,
      failed: result.failed,
      failures: result.results.filter((r) => r.status === 'failed').slice(0, 20),
    };

    console.log('WebSub renewal summary:');
    console.log(JSON.stringify(summary, null, 2));

    await supabase.from('sync_logs').insert({
      source: 'youtube_websub_renew',
      status: result.failed > 0 && result.requested === 0 && result.current === 0 ? 'error' : 'success',
      message: `WebSub renew: ${result.requested} requested, ${result.current} current, ${result.deferred} deferred, ${result.failed} failed`,
      details: summary,
      duration_ms: Date.now() - startedAt,
      items_processed: result.channels,
      items_updated: result.requested,
      items_failed: result.failed,
    });

    if (result.failed > 0 && result.failed >= result.channels && result.channels > 0) {
      console.error(`All ${result.failed} YouTube WebSub subscription requests failed.`);
      process.exit(1);
    }
    if (result.failed > 0) {
      console.warn(`${result.failed} out of ${result.channels} YouTube WebSub subscription request(s) failed.`);
    }
  } catch (err: any) {
    console.error('WebSub renewal failed:', err?.message || err);
    try {
      await supabase.from('sync_logs').insert({
        source: 'youtube_websub_renew',
        status: 'error',
        message: err?.message || String(err),
        duration_ms: Date.now() - startedAt,
        items_failed: 1,
      });
    } catch {
      // ignore logging error on fatal exit
    }
    process.exit(1);
  }
}

main();
