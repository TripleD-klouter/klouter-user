import { createClient } from '@supabase/supabase-js';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from "@shared/schema";

// Database connection using Supabase
if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// For server-side database operations, use direct PostgreSQL connection
const connectionString = process.env.DATABASE_URL;
const client = postgres(connectionString, { ssl: 'require' });
export const db = drizzle(client, { schema });

// For real-time features and auth (if needed), export Supabase client
export const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY 
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY)
  : null;
