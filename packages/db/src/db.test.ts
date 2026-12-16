import { describe, expect, it } from 'vitest';
import { createDbClient } from './client.js';
import * as schema from './schema/index.js';
import {
  ALL_PERMISSIONS,
  DEFAULT_DOCUMENT_SEQUENCES,
  DEFAULT_ROLE_PERMISSIONS,
} from './seed-data.js';

describe('@repo/db schema & seed integrity', () => {
  it('exports createDbClient and simplified PostgreSQL tables', () => {
    expect(typeof createDbClient).toBe('function');

    const expectedTables = [
      'users',
      'rolePermissions',
      'sessions',
      'appSettings',
      'documentSequences',
      'auditLogs',
      'products',
      'productBatches',
      'inboundEntries',
      'inboundItems',
      'sales',
      'saleItems',
      'saleItemBatches',
      'stockMovements',
      'stockOpnames',
      'mentoringRecords',
      'saleVoids',
      'saleVoidItems',
      'exportJobs',
      'cmsSettings',
      'cmsItems',
    ] as const;

    for (const tableKey of expectedTables) {
      expect(schema[tableKey]).toBeDefined();
    }
  });

  it('has default permissions for all 3 roles and document sequences', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.superadmin.length).toBe(ALL_PERMISSIONS.length);
    expect(DEFAULT_ROLE_PERMISSIONS.pimpinan.length).toBeGreaterThan(0);
    expect(DEFAULT_ROLE_PERMISSIONS.kasir.length).toBeGreaterThan(0);
    expect(DEFAULT_DOCUMENT_SEQUENCES.length).toBe(6);
  });
});
