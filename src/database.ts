import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import { SqlRow } from './types';
import path from 'path';
import fs from 'fs';

const dataDir = path.join(process.cwd(), 'data');
const dbPath = path.join(dataDir, 'contacts.db');

let db: SqlJsDatabase;
let SQL: SqlJsStatic;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS Contact (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    phoneNumber    TEXT,
    email          TEXT,
    linkedId       INTEGER,
    linkPrecedence TEXT NOT NULL CHECK(linkPrecedence IN ('primary', 'secondary')),
    createdAt      TEXT NOT NULL,
    updatedAt      TEXT NOT NULL,
    deletedAt      TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_contact_email    ON Contact(email);
  CREATE INDEX IF NOT EXISTS idx_contact_phone    ON Contact(phoneNumber);
  CREATE INDEX IF NOT EXISTS idx_contact_linkedId ON Contact(linkedId);
`;

/** Persist in-memory DB to disk */
export function persistDb(): void {
  if (!db) return;
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const data = db.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}

/**
 * Execute a write statement (INSERT / UPDATE / DELETE / CREATE).
 * Returns last_insert_rowid after an INSERT.
 */
export function run(sql: string, params: (string | number | null)[] = []): number {
  db.run(sql, params);
  // Get the last inserted row id (0 if not an INSERT)
  const result = db.exec('SELECT last_insert_rowid() AS id');
  const rowId =
    result.length > 0 && result[0].values.length > 0
      ? (result[0].values[0][0] as number)
      : 0;
  persistDb();
  return rowId;
}

/** Execute a SELECT and return all rows as typed objects */
export function all<T extends SqlRow>(
  sql: string,
  params: (string | number | null)[] = []
): T[] {
  const result = db.exec(sql, params);
  if (!result.length || !result[0].values.length) return [];

  const { columns, values } = result[0];
  return values.map((row) => {
    const obj: SqlRow = {};
    for (let i = 0; i < columns.length; i++) {
      obj[columns[i]] = row[i] as string | number | null;
    }
    return obj as T;
  });
}

/** Execute a SELECT and return the first row, or undefined */
export function get<T extends SqlRow>(
  sql: string,
  params: (string | number | null)[] = []
): T | undefined {
  const rows = all<T>(sql, params);
  return rows[0];
}

/** Initialize the database (async because sql.js loads WASM) */
export async function initDatabase(): Promise<void> {
  SQL = await initSqlJs();

  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
    console.log(`📂 Loaded existing database from ${dbPath}`);
  } else {
    db = new SQL.Database();
    console.log(`🆕 Created new in-memory database`);
  }

  db.run(SCHEMA);
  persistDb();
  console.log(`   Schema applied ✓`);
}

export function getDb(): SqlJsDatabase {
  return db;
}
