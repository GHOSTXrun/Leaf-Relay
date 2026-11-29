import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function openDB(filename) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS schema_versions (tag TEXT PRIMARY KEY)');
  const journal = JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url)));
  for (const {tag} of journal.entries) {
    if (db.prepare('SELECT tag FROM schema_versions WHERE tag=?').get(tag)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
      db.prepare('INSERT INTO schema_versions VALUES(?)').run(tag);
      db.exec('COMMIT');
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  const prepare = sql => {
    const statement = db.prepare(sql);
    const withArgs = (...args) => ({
      bind: withArgs,
      first: async () => statement.get(...args) || null,
      all: async () => ({results: statement.all(...args)}),
      run: async () => ({meta:statement.run(...args)})
    });
    return withArgs();
  };
  return {prepare, close:()=>db.close()};
}
