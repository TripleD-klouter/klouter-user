import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Please configure your Supabase connection string.",
  );
}

const connectionString = process.env.DATABASE_URL;

const poolSize = parseInt(process.env.DB_POOL_SIZE || '100', 10);
const idleTimeout = parseInt(process.env.DB_IDLE_TIMEOUT || '20', 10);
const connectTimeout = parseInt(process.env.DB_CONNECT_TIMEOUT || '30', 10);
const maxLifetime = parseInt(process.env.DB_MAX_LIFETIME || '1800', 10);

const client = postgres(connectionString, { 
  ssl: 'require',
  max: poolSize,
  idle_timeout: idleTimeout,
  connect_timeout: connectTimeout,
  max_lifetime: maxLifetime,
  prepare: true,
});

export const db = drizzle(client, { schema });
