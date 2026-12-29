import { drizzle } from 'drizzle-orm/netlify-db'
import * as schema from './schema.js'

// The adapter's type is a union of its two drivers, which makes query results
// uncallable; both share this interface.
export const db = drizzle({ schema }) as ReturnType<typeof drizzle<typeof schema>>
export type Db = typeof db
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
