import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from './schema';

let databasePromise: Promise<SQLiteDatabase> | undefined;

export function getLifeBankDatabase(): Promise<SQLiteDatabase> {
  databasePromise ??= openAndMigrate().catch((error: unknown) => {
    databasePromise = undefined;
    throw error;
  });
  return databasePromise;
}

async function openAndMigrate(): Promise<SQLiteDatabase> {
  const database = await openDatabaseAsync('life-bank.db');
  try {
    await migrateDatabase(database);
    return database;
  } catch (error) {
    await database.closeAsync().catch(() => {});
    throw error;
  }
}
