import { createApp } from './app';
import { env } from './config/env';
import { connectDatabase, cleanupLegacyIndexes } from './config/database';
import { logger } from './config/logger';
import { syncRbacCatalog } from './modules/rbac/rbac.service';
import { runOrganizationAutomations } from './modules/automation/automation.service';

async function bootstrap() {
  await connectDatabase();
  await cleanupLegacyIndexes();
  await syncRbacCatalog();

  const app = createApp();
  app.listen(env.PORT, () => {
    logger.info(`FinCore Enterprise API listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  // Run recurring templates, overdue invoice reminders, and SLA escalations hourly
  const timer = setInterval(() => {
    runOrganizationAutomations().catch((err) => {
      logger.error('Background automation runner error', { err });
    });
  }, 60 * 60 * 1000);
  timer.unref();
}

bootstrap().catch((err) => {
  logger.error('Fatal server startup error', { err });
  process.exit(1);
});
