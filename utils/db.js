
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema'

// If NEXT_PUBLIC_DRIZZLE_DB_URL is not set, provide a simple in-memory mock
// implementation compatible with the small subset of Drizzle operations used
// in this app (select/insert/from/where/orderBy/returning).
let db;

if (!process.env.NEXT_PUBLIC_DRIZZLE_DB_URL) {
	console.warn('NEXT_PUBLIC_DRIZZLE_DB_URL is not set. Using in-memory mock DB for local development.');

	// Basic in-memory tables based on schema definitions used in the app
	const mockTables = {
		MockInterview: [],
		UserAnswer: []
	};

	// Minimal query builder-like helpers
	const mockDb = {
		select: () => ({
			from: (table) => ({
				_table: table, // store ref for later
				where: function (predicate) {
					// predicate will be a function that uses eq(), but in this mock
					// we assume callers will not rely on complex predicates
					// Instead, return all for now and let callers filter later
					this._where = predicate;
					return this;
				},
				orderBy: function () { return this; },
				then: async function (cb) {
					const name = this._table?.name || this._table;
					return mockTables[name] || [];
				},
				async exec() {
					const name = this._table?.name || this._table;
					return mockTables[name] || [];
				}
			})
		}),
		insert: (table) => ({
			values: function (row) {
				const name = table?.name || table;
				mockTables[name] = mockTables[name] || [];
				mockTables[name].push(row);
				return this;
			},
			returning: function (projection) {
				// return last inserted
				const name = table?.name || table;
				const last = mockTables[name][mockTables[name].length - 1];
				return [last];
			}
		})
	};

	db = mockDb;
} else {
	const sql = neon(process.env.NEXT_PUBLIC_DRIZZLE_DB_URL);
	db = drizzle(sql, { schema });
}

export { db };
