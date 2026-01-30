# Row Level Security (RLS) Setup Instructions

## Overview

This document explains how to apply Row Level Security (RLS) policies to the Supabase database for the klouter.ai platform. RLS provides defense-in-depth security by enforcing tenant isolation at the database level.

## Quick Fix for Production Issues

If you're experiencing issues like:
- "Only administrators can analyze websites" (403 errors)
- Onboarding wizard showing for existing users
- Permission denied errors

### Step 1: Run the Production Fix Script

Run the **`server/production-fix.sql`** script in your Supabase SQL Editor. This script:
1. Ensures the unique constraint exists on role_features table
2. Populates the `role_features` table with proper permissions for all roles
3. Marks existing tenants as onboarding complete (those with brand profiles, social accounts, or posts)
4. Adds RLS policies for the notifications table
5. Verifies cascade delete constraints and RLS status

This script is **idempotent** - safe to run multiple times.

### Step 2: Apply Full RLS Policies (if needed)

If this is a fresh deployment or you need to ensure all RLS policies are applied, also run:
- **`server/rls-policies.sql`** - Contains the complete set of RLS policies for all tables

**Note:** The rls-policies.sql file is NOT idempotent for existing policies. If you get "policy already exists" errors, those policies are already applied correctly.

## Security Model

**RLS Responsibilities:**
- Enforce tenant data isolation (prevent cross-tenant data access)
- User-scoped access control (users can view their own data)
- Tenant-scoped access control (users can view data within their tenant)

**Application Layer Responsibilities:**
- Role-based access control (admin vs regular user permissions)
- Business logic validation
- API authorization

## Prerequisites

1. Supabase project with PostgreSQL database
2. Database access credentials (available in Supabase dashboard)
3. All database tables created via Drizzle migrations

## Applying RLS Policies

### Option 1: Via Supabase Dashboard (Recommended for Development)

1. Navigate to your Supabase project dashboard
2. Go to **SQL Editor**
3. Copy the contents of `server/rls-policies.sql`
4. Paste into the SQL Editor
5. Click **Run** to execute the policies

### Option 2: Via Database Connection (Production)

```bash
# Using psql
psql $DATABASE_URL < server/rls-policies.sql

# Or using Supabase CLI
supabase db query < server/rls-policies.sql

# Or create a migration file (recommended for version control)
cp server/rls-policies.sql supabase/migrations/$(date +%Y%m%d%H%M%S)_add_rls_policies.sql
supabase db push
```

## RLS Policies Structure

### 1. User-Scoped Tables

**`users` table:**
- ✅ SELECT: Users can view themselves OR other users in their tenant
- ✅ UPDATE: Users can only update their own record

### 2. Tenant Management Tables

**`tenants` table:**
- ✅ SELECT: Users can view tenants they are members of
- ✅ UPDATE: Limited to current tenant (admin validation in backend)

**`tenant_users` table:**
- ✅ SELECT: Users can view members of their tenant
- ✅ INSERT/UPDATE/DELETE: Limited to current tenant (admin validation in backend)

### 3. Tenant-Scoped Tables

All tenant-scoped tables enforce isolation using `app.current_tenant_id`:

- `social_accounts`
- `posts`
- `brand_profiles`
- `tenant_settings`
- `social_connectors`
- `social_profiles`
- `tenant_social_profiles`
- `invitations`
- `subscriptions`
- `post_performance_metrics`

**Policy Pattern:**
```sql
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
```

## How It Works

### Session Context Variables

The authentication middleware (`server/clerk-auth.ts`) sets PostgreSQL session variables:

```typescript
// Set user context
await db.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);

// Set tenant context (with fallback to first tenant membership)
const tenantId = user.currentTenantId || firstTenantMembership;
await db.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`);
```

These context variables are then used by RLS policies to filter data.

### Service Role Bypass

Backend services (like n8n webhooks) use the service role key which bypasses RLS:
- This allows backend operations to access any tenant's data
- Always validate tenant context in backend code when using service role

## Verification

After applying RLS policies, verify they work correctly:

### 1. Check Policies Are Active

```sql
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```

### 2. Test Tenant Isolation

```sql
-- Set test context
SELECT set_config('app.current_tenant_id', 'test-tenant-123', true);

-- This should only return data for test-tenant-123
SELECT * FROM posts;
```

### 3. Test Cross-Tenant Protection

```sql
-- Try to access another tenant's data
SELECT set_config('app.current_tenant_id', 'other-tenant-456', true);

-- Previous tenant's data should not be visible
SELECT * FROM posts WHERE tenant_id = 'test-tenant-123';
-- Should return 0 rows
```

### 4. Test Write Protection

```sql
-- Set context for tenant A
SELECT set_config('app.current_tenant_id', 'tenant-a', true);

-- Try to insert data for tenant B (should fail)
INSERT INTO posts (id, tenant_id, content, status)
VALUES ('test-id', 'tenant-b', 'test', 'draft');
-- Should fail with: new row violates row-level security policy

-- Try to update data from tenant B (should fail)
UPDATE posts SET content = 'hacked' WHERE tenant_id = 'tenant-b';
-- Should return: UPDATE 0 (no rows updated)

-- Try to delete data from tenant B (should fail)
DELETE FROM posts WHERE tenant_id = 'tenant-b';
-- Should return: DELETE 0 (no rows deleted)
```

### 5. Verify RLS is Enabled

```sql
-- Check which tables have RLS enabled
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
-- rowsecurity should be 't' (true) for all protected tables
```

## Common Issues

### Issue: "permission denied for table X"

**Cause:** RLS is enabled but no policies grant access

**Solution:** Ensure `server/rls-policies.sql` has been applied and session context is set

### Issue: "current_setting(...) is null"

**Cause:** Session context variables not set by auth middleware

**Solution:** Verify authentication middleware is running and setting context:
```typescript
// In server/clerk-auth.ts
await db.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`);
```

### Issue: Users can't see team members

**Cause:** Overly restrictive users table policy

**Solution:** Verify users SELECT policy allows viewing users in same tenant:
```sql
-- Should return other users in tenant
SELECT * FROM users WHERE id IN (
  SELECT user_id FROM tenant_users 
  WHERE tenant_id = current_setting('app.current_tenant_id', true)::varchar
);
```

### Issue: "RLS policies not applied"

**Cause:** SQL file executed against wrong schema or database

**Solution:** Verify you're connected to the correct database and schema:
```sql
-- Check current database
SELECT current_database();

-- Check current schema
SELECT current_schema();

-- List all schemas
SELECT schema_name FROM information_schema.schemata;
```

Ensure the connection string points to the correct database and execute:
```bash
psql $DATABASE_URL -f server/rls-policies.sql
```

### Issue: "RLS not enabled on tables"

**Cause:** `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` commands not executed

**Solution:** Verify RLS is enabled and re-apply if needed:
```sql
-- Check RLS status for all tables
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public';

-- If rowsecurity is 'f' (false), manually enable:
ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_name FORCE ROW LEVEL SECURITY;
```

## Rollback Instructions

If you need to remove RLS policies:

```sql
-- Disable RLS on all tables
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenants DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users DISABLE ROW LEVEL SECURITY;
ALTER TABLE social_accounts DISABLE ROW LEVEL SECURITY;
-- ... etc for all tables

-- Drop all policies
DROP POLICY IF EXISTS "Users can view themselves and team members" ON users;
DROP POLICY IF EXISTS "Users can update their own profile" ON users;
-- ... etc for all policies
```

## Maintenance

### Adding New Tables

When adding new tenant-scoped tables:

1. Enable RLS:
```sql
ALTER TABLE new_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE new_table FORCE ROW LEVEL SECURITY;
```

2. Add tenant isolation policy:
```sql
CREATE POLICY "Tenant isolation for new_table"
ON new_table
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);
```

3. Update this documentation

## Security Best Practices

1. **Always use parameterized queries** - Prevent SQL injection
2. **Validate admin permissions in backend** - Don't rely on RLS for role checks
3. **Use service role carefully** - It bypasses RLS, validate tenant context in code
4. **Test cross-tenant isolation** - Regularly verify users can't access other tenants' data
5. **Monitor RLS performance** - Complex policies can impact query performance

## References

- [Supabase RLS Documentation](https://supabase.com/docs/guides/auth/row-level-security)
- [PostgreSQL RLS Documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- Application code: `server/clerk-auth.ts` (context setup)
- RLS policies: `server/rls-policies.sql`
