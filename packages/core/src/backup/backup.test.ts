import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ZipArchive } from 'archiver';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertSafeArchiveEntry,
  assertZipMagicHeader,
  buildSafeUploadedBackupFileName,
  escapeSqlLiteral,
  evaluateBackupScheduleDue,
  extractBackupDatabaseSqlStreaming,
  extractBackupStorageEntriesStreaming,
  sanitizeAndReorderNativeSql,
  sortTablesTopologically,
  validateBackupZipFileStreaming,
} from './index.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'pos-backup-test-'));
  tempDirs.push(dir);
  return dir;
}

async function createZipFile(
  zipPath: string,
  entries: Array<{ name: string; content: string | Buffer }>,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(zipPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    out.on('close', () => resolve());
    out.on('error', reject);
    archive.on('error', reject);
    archive.pipe(out);
    for (const entry of entries) {
      archive.append(entry.content, { name: entry.name });
    }
    void archive.finalize();
  });
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('@repo/core backup schedule evaluator (WIB)', () => {
  it('returns disabled when schedule.enabled is false', () => {
    const res = evaluateBackupScheduleDue(
      { enabled: false, frequency: 'daily', timeWib: '02:30', mode: 'db_only', retentionDays: 14 },
      new Date('2026-12-15T19:30:00Z'), // 02:30 WIB
      null,
    );
    expect(res.shouldRun).toBe(false);
    expect(res.reason).toBe('disabled');
  });

  it('triggers daily schedule inside the 15-minute WIB window and skips outside window', () => {
    const schedule = {
      enabled: true,
      frequency: 'daily' as const,
      timeWib: '02:30',
      mode: 'db_only' as const,
      retentionDays: 14,
    };

    // 2026-12-16 02:35 WIB = 2026-12-15T19:35:00Z
    const inside = evaluateBackupScheduleDue(schedule, new Date('2026-12-15T19:35:00Z'), null);
    expect(inside.shouldRun).toBe(true);
    expect(inside.slotKey).toBe('2026-12-16|daily|02:30');

    // 2026-12-16 02:50 WIB = 2026-12-15T19:50:00Z (20 mins after 02:30 -> outside 15m window)
    const outside = evaluateBackupScheduleDue(schedule, new Date('2026-12-15T19:50:00Z'), null);
    expect(outside.shouldRun).toBe(false);
    expect(outside.reason).toBe('outside_schedule_window');
  });

  it('handles midnight wraparound (23:55 WIB evaluated at 00:05 WIB next day)', () => {
    const schedule = {
      enabled: true,
      frequency: 'daily' as const,
      timeWib: '23:55',
      mode: 'full' as const,
      retentionDays: 7,
    };
    // 2026-12-16 00:05 WIB = 2026-12-15T17:05:00Z (10 minutes after 23:55 of 2026-12-15)
    const wrap = evaluateBackupScheduleDue(schedule, new Date('2026-12-15T17:05:00Z'), null);
    expect(wrap.shouldRun).toBe(true);
    expect(wrap.slotKey).toBe('2026-12-15|daily|23:55');
  });

  it('prevents duplicate execution for the same slotKey (idempotent)', () => {
    const schedule = {
      enabled: true,
      frequency: 'daily' as const,
      timeWib: '02:30',
      mode: 'db_only' as const,
      retentionDays: 14,
    };
    const res = evaluateBackupScheduleDue(schedule, new Date('2026-12-15T19:35:00Z'), {
      slotKey: '2026-12-16|daily|02:30',
      runDateWib: '2026-12-16',
      executedAt: '2026-12-15T19:31:00.000Z',
      fileName: 'backup-pos-db_only-2026-12-15T19-31-00.zip',
      mode: 'db_only',
    });
    expect(res.shouldRun).toBe(false);
    expect(res.reason).toBe('already_ran_for_slot');
  });

  it('only triggers weekly schedule on Sunday WIB', () => {
    const schedule = {
      enabled: true,
      frequency: 'weekly' as const,
      timeWib: '02:30',
      mode: 'full' as const,
      retentionDays: 30,
    };

    // 2026-12-20 is Sunday in WIB (02:35 WIB = 2026-12-19T19:35:00Z)
    const sunday = evaluateBackupScheduleDue(schedule, new Date('2026-12-19T19:35:00Z'), null);
    expect(sunday.shouldRun).toBe(true);

    // 2026-12-21 is Monday in WIB (02:35 WIB = 2026-12-20T19:35:00Z)
    const monday = evaluateBackupScheduleDue(schedule, new Date('2026-12-20T19:35:00Z'), null);
    expect(monday.shouldRun).toBe(false);
    expect(monday.reason).toBe('not_scheduled_day');
  });
});

describe('@repo/core backup security & SQL helpers', () => {
  it('blocks Zip-Slip, hidden dotfiles, null bytes, and double-extension payloads', () => {
    expect(() => assertSafeArchiveEntry('storage/products/item.webp')).not.toThrow();
    expect(() => assertSafeArchiveEntry('../etc/passwd')).toThrow();
    expect(() => assertSafeArchiveEntry('/etc/passwd')).toThrow();
    expect(() => assertSafeArchiveEntry('C:\\windows\\system32\\cmd.exe')).toThrow();
    expect(() => assertSafeArchiveEntry('storage/.env')).toThrow();
    expect(() => assertSafeArchiveEntry('storage/shell.php.pdf')).toThrow();
    expect(() => assertSafeArchiveEntry('storage/bad\0name.jpg')).toThrow();
  });

  it('escapes SQL literals safely for PostgreSQL fallback dump', () => {
    expect(escapeSqlLiteral(null, 'text')).toBe('NULL');
    expect(escapeSqlLiteral(true, 'bool')).toBe('TRUE');
    expect(escapeSqlLiteral(42, 'int4')).toBe('42');
    expect(escapeSqlLiteral("O'Brien", 'text')).toBe("'O''Brien'");
    expect(escapeSqlLiteral(Buffer.from('ab'), 'bytea')).toBe("'\\x6162'::bytea");
    expect(escapeSqlLiteral({ a: 1 }, 'jsonb')).toBe('\'{"a":1}\'::jsonb');
    expect(escapeSqlLiteral(['x', 'y'], '_text')).toBe('\'{"x","y"}\'::text[]');
  });

  it('normalizes uploaded backup filenames safely', () => {
    const name = buildSafeUploadedBackupFileName('My Old Server Backup (2026)!!.zip', 'full');
    expect(name).toMatch(
      /^backup-pos-full-upload-My-Old-Server-Backup-2026-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.zip$/,
    );
  });
});

describe('@repo/core backup streaming ZIP validation & extraction', () => {
  it('validates db_only and full archives and extracts SQL + storage safely', async () => {
    const dir = await makeTempDir();
    const zipPath = join(dir, 'backup-pos-full.zip');
    await createZipFile(zipPath, [
      { name: 'database.sql', content: 'SELECT 1;\n' },
      { name: 'manifest.json', content: JSON.stringify({ mode: 'full' }) },
      { name: 'storage/products/bibit-dura.txt', content: 'sample-image-bytes' },
    ]);

    const info = await validateBackupZipFileStreaming(zipPath);
    expect(info.inferredMode).toBe('full');
    expect(info.hasDatabaseSql).toBe(true);
    expect(info.storageFileCount).toBe(1);

    const outSqlPath = join(dir, 'extracted.sql');
    await extractBackupDatabaseSqlStreaming(zipPath, outSqlPath);
    expect(await readFile(outSqlPath, 'utf8')).toBe('SELECT 1;\n');

    const storageRoot = join(dir, 'restored-storage');
    const restoredCount = await extractBackupStorageEntriesStreaming(zipPath, storageRoot, 1);
    expect(restoredCount).toBe(1);
    expect(await readFile(join(storageRoot, 'products', 'bibit-dura.txt'), 'utf8')).toBe(
      'sample-image-bytes',
    );
  });

  it('rejects non-ZIP magic bytes and archives missing database.sql', async () => {
    const dir = await makeTempDir();

    const fakeZip = join(dir, 'fake.zip');
    await writeFile(fakeZip, 'not a zip file', 'utf8');
    await expect(assertZipMagicHeader(fakeZip)).rejects.toThrow();

    const noSqlZip = join(dir, 'no-sql.zip');
    await createZipFile(noSqlZip, [{ name: 'manifest.json', content: '{}' }]);
    await expect(validateBackupZipFileStreaming(noSqlZip)).rejects.toThrow(/database\.sql/i);
  });

  it('strips superuser session_replication_role and reorders native SQL inserts by FK topology', async () => {
    const ordered = sortTablesTopologically(
      ['sale_items', 'sales', 'products', 'users'],
      [
        { childTable: 'sales', parentTable: 'users' },
        { childTable: 'sale_items', parentTable: 'sales' },
        { childTable: 'sale_items', parentTable: 'products' },
      ],
    );
    expect(ordered.indexOf('users')).toBeLessThan(ordered.indexOf('sales'));
    expect(ordered.indexOf('sales')).toBeLessThan(ordered.indexOf('sale_items'));
    expect(ordered.indexOf('products')).toBeLessThan(ordered.indexOf('sale_items'));

    const legacyAlphabeticalSql = [
      '-- POS Sawit & Pupuk Native SQL Data Dump',
      'SET session_replication_role = replica;',
      '',
      'TRUNCATE TABLE "products", "sale_items", "sales", "users" RESTART IDENTITY CASCADE;',
      '',
      'INSERT INTO "sale_items" ("id", "sale_id") VALUES (\'si-1\', \'s-1\');',
      '',
      'INSERT INTO "sales" ("id", "created_by", "notes") VALUES (\'s-1\', \'u-1\', \'baris 1',
      "baris 2');",
      '',
      'INSERT INTO "users" ("id", "email") VALUES (\'u-1\', \'admin@test.local\');',
      '',
      "SELECT setval('seq', 1, true);",
      'SET session_replication_role = DEFAULT;',
    ].join('\n');

    const rewritten = sanitizeAndReorderNativeSql(legacyAlphabeticalSql, ordered);
    expect(rewritten).not.toMatch(/session_replication_role/i);
    expect(rewritten).toContain("'baris 1\nbaris 2'");
    expect(rewritten.indexOf('INSERT INTO "users"')).toBeLessThan(
      rewritten.indexOf('INSERT INTO "sales"'),
    );
    expect(rewritten.indexOf('INSERT INTO "sales"')).toBeLessThan(
      rewritten.indexOf('INSERT INTO "sale_items"'),
    );
    expect(rewritten.indexOf('TRUNCATE TABLE')).toBeLessThan(
      rewritten.indexOf('INSERT INTO "users"'),
    );
    expect(rewritten.indexOf('INSERT INTO "sale_items"')).toBeLessThan(
      rewritten.indexOf('SELECT setval'),
    );

    const dir = await makeTempDir();
    const zipPath = join(dir, 'legacy-native.zip');
    await createZipFile(zipPath, [{ name: 'database.sql', content: legacyAlphabeticalSql }]);
    const outSqlPath = join(dir, 'sanitized.sql');
    await extractBackupDatabaseSqlStreaming(zipPath, outSqlPath, { orderedTables: ordered });
    const extracted = await readFile(outSqlPath, 'utf8');
    expect(extracted).not.toMatch(/session_replication_role/i);
    expect(extracted.indexOf('INSERT INTO "users"')).toBeLessThan(
      extracted.indexOf('INSERT INTO "sales"'),
    );
  });
});
