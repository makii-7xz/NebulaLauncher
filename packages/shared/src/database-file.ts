import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Database, SqlJsStatic } from 'sql.js';

/** Replace only after the complete SQLite image has been written and flushed. */
export function writeDatabaseFile(file: string, bytes: Uint8Array) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temporary, file);
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}

function validImage(SQL: SqlJsStatic, bytes: Uint8Array) {
  const check = new SQL.Database(bytes);
  try {
    const result = check.exec('PRAGMA quick_check')[0]?.values;
    if (result?.length !== 1 || result[0][0] !== 'ok') throw new Error('Banco SQLite inválido.');
  } finally { check.close(); }
}

/** Keep a known-good startup snapshot. Never silently replace a damaged database. */
export function openDatabaseFile(SQL: SqlJsStatic, file?: string): Database {
  if (!file || !existsSync(file)) return new SQL.Database();
  const bytes = readFileSync(file);
  try { validImage(SQL, bytes); }
  catch {
    const backup = `${file}.bak`;
    if (!existsSync(backup)) throw new Error('Banco local danificado e sem backup válido. Preserve os arquivos para recuperação.');
    const previous = readFileSync(backup);
    validImage(SQL, previous);
    renameSync(file, `${file}.corrupt-${randomUUID()}`);
    writeDatabaseFile(file, previous);
    console.error('SQLite: banco danificado preservado; backup restaurado.');
    return new SQL.Database(previous);
  }
  writeDatabaseFile(`${file}.bak`, bytes);
  return new SQL.Database(bytes);
}

export function migrateDatabase(db: Database, scope: string, migrations: Array<(database: Database) => void>) {
  db.run('CREATE TABLE IF NOT EXISTS schema_migrations(scope TEXT NOT NULL, version INTEGER NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(scope, version))');
  const statement = db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations WHERE scope=?');
  statement.bind([scope]);
  const current = statement.step() ? Number(statement.getAsObject().version) : 0;
  statement.free();
  if (current > migrations.length) throw new Error('O banco foi criado por uma versão mais recente do aplicativo.');
  for (let i = current; i < migrations.length; i++) {
    db.run('BEGIN');
    try {
      migrations[i](db);
      db.run('INSERT INTO schema_migrations(scope,version) VALUES(?,?)', [scope, i + 1]);
      db.run('COMMIT');
    } catch (error) { db.run('ROLLBACK'); throw error; }
  }
}
