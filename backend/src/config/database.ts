import dns from 'dns';
import fs from 'fs';
import path from 'path';
import mongoose, { ClientSession } from 'mongoose';
import { env } from './env';
import { logger } from './logger';

let localMongoServer: { stop: () => Promise<boolean> } | null = null;

export async function connectDatabase(uri?: string): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!uri && process.env.USE_LOCAL_MEMORY_DB === 'true') {
    const dbPath = path.resolve(process.cwd(), '.local-mongodb');
    if (!fs.existsSync(dbPath)) {
      fs.mkdirSync(dbPath, { recursive: true });
    }
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const mongod = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: 'wiredTiger' },
    });
    localMongoServer = mongod;
    const memUri = mongod.getUri('financeweb');
    await mongoose.connect(memUri);
    logger.info(`Connected to local persistent MongoDB (${dbPath})`);
    return;
  }

  const targetUri = uri || env.DB_CONNECTION_STRING;
  const connectOpts = {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
  };
  try {
    await mongoose.connect(targetUri, connectOpts);
    logger.info('Connected to MongoDB');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (
      targetUri.startsWith('mongodb+srv://') &&
      (msg.includes('querySrv') || msg.includes('ENOTFOUND') || msg.includes('ESERVFAIL'))
    ) {
      logger.warn('OS DNS failed SRV lookup for mongodb+srv; retrying with 8.8.8.8 / 1.1.1.1');
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      await mongoose.connect(targetUri, connectOpts);
      logger.info('Connected to MongoDB (via fallback DNS)');
      return;
    }
    throw err;
  }
}

export async function cleanupLegacyIndexes(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;

  try {
    const collections = await db.listCollections({ name: 'vendors' }).toArray();
    if (collections.length > 0) {
      const idx = await db.collection('vendors').indexes();
      if (idx.some((i) => i.name === 'name_1')) {
        await db.collection('vendors').dropIndex('name_1');
        logger.warn('Dropped stale legacy unique index "name_1" on vendors collection');
      }
    }
  } catch (err) {
    logger.warn('Legacy index cleanup skipped or partial', {
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
  if (localMongoServer) {
    await localMongoServer.stop();
    localMongoServer = null;
  }
}

/**
 * Executes a callback inside a MongoDB ACID transaction when supported (replica set / mongos),
 * and safely falls back to direct execution on standalone dev MongoDB servers.
 */
export async function withTransaction<T>(
  fn: (session: ClientSession | null) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    const isStandaloneError =
      message.includes('Transaction numbers are only allowed on a replica set member') ||
      message.includes('sessions are not supported') ||
      message.includes('does not support retryable writes');

    if (isStandaloneError) {
      return await fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
