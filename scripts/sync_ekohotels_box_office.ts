import { supabase } from './lib/db.js';
import { syncEkoHotelsTicketingBoxOffice } from '../api/_lib/theatre_service.js';

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

export async function runEkoHotelsSync() {
  console.log('\n===========================================================');
  console.log('🎭 EKO HOTELS TICKETING BOX OFFICE SYNC');
  console.log(`Started at: ${new Date().toISOString()} | Dry Run: ${DRY_RUN} | Force: ${FORCE}`);
  console.log('===========================================================');

  const summary = await syncEkoHotelsTicketingBoxOffice({
    client: supabase as any,
    dryRun: DRY_RUN,
    force: FORCE,
  });

  for (const r of summary.results) {
    if (r.action === 'window_closed') {
      console.log(`  ⏭️  ${r.slug}: monitoring window closed (${r.message})`);
    } else if (r.action === 'error') {
      console.error(`  ❌ ${r.slug}: ${r.message}`);
    } else {
      console.log(
        `  ✅ ${r.slug} [${r.action}]: ${r.tickets_sold} tickets sold | ₦${r.gross.toLocaleString()} (monitoring through ${r.monitor_until || 'TBA'})`
      );
    }
  }

  console.log(`\nDone — Synced: ${summary.synced}, Skipped: ${summary.skipped}\n`);
  return summary;
}

if (process.argv[1]?.endsWith('sync_ekohotels_box_office.ts')) {
  runEkoHotelsSync()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal error syncing Eko Hotels box office:', err);
      process.exit(1);
    });
}
