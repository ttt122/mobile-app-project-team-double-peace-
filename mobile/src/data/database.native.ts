import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateDatabase } from './schema';
import { databaseName, guestScope, type DataScope } from './scope';

const databases = new Map<string, Promise<SQLiteDatabase>>();

export function getLifeBankDatabase(scope: DataScope = guestScope): Promise<SQLiteDatabase> {
  const name = databaseName(scope);
  let pending = databases.get(name);
  if (!pending) {
    pending = openAndMigrate(name).catch((error: unknown) => {
      databases.delete(name);
      throw error;
    });
    databases.set(name, pending);
  }
  return pending;
}

async function openAndMigrate(name: string): Promise<SQLiteDatabase> {
  const database = await openDatabaseAsync(name);
  try {
    await migrateDatabase(database);
    return database;
  } catch (error) {
    await database.closeAsync().catch(() => {});
    throw error;
  }
}
