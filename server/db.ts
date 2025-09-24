import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from "@shared/schema";

// Supabase database connection - FIXED: Use Supabase DATABASE_URL exclusively
if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Please configure your Supabase connection string.",
  );
}

// Connect directly to Supabase PostgreSQL database with proper SSL configuration
const connectionString = process.env.DATABASE_URL;
const client = postgres(connectionString, { 
  ssl: 'require',
  max: 20, // Connection pool size for Supabase
  idle_timeout: 30,
  connect_timeout: 60,
});

export const db = drizzle(client, { schema });
