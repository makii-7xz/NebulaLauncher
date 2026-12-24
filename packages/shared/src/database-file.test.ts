import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { migrateDatabase, openDatabaseFile, writeDatabaseFile } from './database-file';

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
function temporaryFile() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nebula-db-test-'));
  dirs.push(dir);
  return path.join(dir, 'test.sqlite');
}
describe('persistência SQLite', () => {
  it('preserva e recupera uma imagem válida sem apagar o arquivo danificado', async () => {
    const SQL = await initSqlJs();
    const file = temporaryFile();
    const db = openDatabaseFile(SQL, file);
    db.run('CREATE TABLE example(value TEXT)');
    db.run("INSERT INTO example VALUES('salvo')");
    writeDatabaseFile(file, db.export());
    db.close();
    openDatabaseFile(SQL, file).close();
    writeFileSync(file, 'danificado');
    const restored = openDatabaseFile(SQL, file);
    expect(restored.exec('SELECT value FROM example')[0].values).toEqual([['salvo']]);
    expect(readdirSync(path.dirname(file)).some(n => n.includes('.corrupt-'))).toBe(true);
    expect(readFileSync(file).subarray(0, 6).toString()).toBe('SQLite');
    restored.close();
  });
  it('recusa banco danificado sem backup e migração de versão futura', async () => {
    const SQL = await initSqlJs();
    const file = temporaryFile();
    writeFileSync(file, 'danificado');
    expect(() => openDatabaseFile(SQL, file)).toThrow();
    const db = new SQL.Database();
    migrateDatabase(db, 'test', [d => d.run('CREATE TABLE example(id INTEGER)')]);
    expect(() => migrateDatabase(db, 'test', [])).toThrow();
    db.close();
  });
  it('desfaz migrações com falha', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    expect(() => migrateDatabase(db, 'test', [d => { d.run('CREATE TABLE example(id INTEGER)'); throw Error('falha'); }])).toThrow();
    expect(db.exec("SELECT name FROM sqlite_master WHERE name='example'")).toEqual([]);
    db.close();
  });
});
