const { DatabaseSync } = require('node:sqlite');

function openDatabase(filename = ':memory:') {
  const database = new DatabaseSync(filename);
  const connection = {
    async execAsync(sql) {
      database.exec(sql);
    },
    async getFirstAsync(sql, ...params) {
      const row = database.prepare(sql).get(...params);
      return row ? { ...row } : null;
    },
    async getAllAsync(sql, ...params) {
      return database.prepare(sql).all(...params).map((row) => ({ ...row }));
    },
    async runAsync(sql, ...params) {
      const { changes, lastInsertRowid } = database.prepare(sql).run(...params);
      return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
    },
    async withExclusiveTransactionAsync(callback) {
      database.exec('BEGIN IMMEDIATE');
      try {
        await callback(connection);
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
  return connection;
}

module.exports = { openDatabase };
