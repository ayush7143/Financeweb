import { connectDatabase, disconnectDatabase } from '../config/database';
import { logger } from '../config/logger';
import { runPhaseAWorkspaceMigration } from '../services/migration.service';

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const dryRun = !apply;

  await connectDatabase();
  const report = await runPhaseAWorkspaceMigration({ dryRun });
  logger.info(dryRun ? 'Phase A Migration Dry-Run Plan' : 'Phase A Migration Executed', report);
  console.log(JSON.stringify(report, null, 2));
  await disconnectDatabase();
}

main().catch(async (err) => {
  logger.error('Phase A migration failed', { err });
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
