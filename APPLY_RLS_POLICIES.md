# Quick Guide: Apply RLS Policies to Fix Supabase Linter Errors

## What This Fixes

The Supabase linter is detecting that Row Level Security (RLS) is not enabled on 24 tables in your database. This is a **critical security issue** that could allow cross-tenant data access.

This guide will help you apply the RLS policies we've created to secure your database.

## ⚠️ Important: Backup First

Before applying RLS policies, ensure you have a backup of your database:
1. Go to Supabase Dashboard → Database → Backups
2. Create a manual backup or confirm automatic backups are enabled

## Quick Apply Method (Recommended)

### Via Supabase Dashboard:

1. **Open Supabase Dashboard**
   - Navigate to your Supabase project
   - Go to **SQL Editor** in the left sidebar

2. **Load the RLS Policies**
   - Click **New Query**
   - Open the file: `server/rls-policies.sql`
   - Copy ALL contents (it's a long file - scroll to make sure you get everything)
   - Paste into the SQL Editor

3. **Execute the Policies**
   - Click **Run** button (or press `Ctrl/Cmd + Enter`)
   - Wait for execution to complete
   - You should see "Success. No rows returned"

4. **Verify RLS is Enabled**
   - Run this verification query:
   ```sql
   SELECT tablename, rowsecurity 
   FROM pg_tables 
   WHERE schemaname = 'public'
   ORDER BY tablename;
   ```
   - Check that `rowsecurity` is `t` (true) for all protected tables

5. **Re-run the Linter**
   - Go to Database → Database Linter
   - Refresh to verify all RLS errors are resolved

## What Was Applied

The RLS policies secure **24 tables** with the following protection levels:

### Tenant-Scoped Tables (Strict Isolation)
- Users can only access data for their current tenant
- Tables: posts, social_accounts, brand_profiles, subscriptions, etc.

### User+Tenant-Scoped Tables  
- Users can only access their own data within their tenant
- Tables: user_consents, notification_settings

### Global Read-Only Data
- post_performance_metrics: All authenticated users can read (anonymized benchmarks)

### System Tables (No RLS)
- roles, features, roleFeatures: Global reference data

## Verification Steps

After applying, test that:

1. **Tenant isolation works:**
   ```sql
   -- Set a test tenant context
   SELECT set_config('app.current_tenant_id', 'your-tenant-id-here', true);
   
   -- This should only return data for that tenant
   SELECT * FROM posts LIMIT 5;
   ```

2. **Cross-tenant protection works:**
   ```sql
   -- Try to access another tenant's data
   SELECT * FROM posts WHERE tenant_id = 'different-tenant-id';
   -- Should return 0 rows
   ```

## Troubleshooting

### "Permission denied for table X"
- **Cause:** Session context not set
- **Solution:** The auth middleware sets context automatically. If using direct database queries, set context first:
  ```sql
  SELECT set_config('app.current_tenant_id', 'tenant-id', true);
  SELECT set_config('app.current_user_id', 'user-id', true);
  ```

### "Policy already exists"
- **Cause:** Policies were partially applied
- **Solution:** Drop existing policies first:
  ```sql
  DROP POLICY IF EXISTS "policy-name" ON table_name;
  ```
  Then re-run the full RLS policies file.

### "RLS still showing errors"
- **Cause:** SQL file didn't execute completely
- **Solution:** Check the SQL Editor for error messages. Fix any errors and re-run.

## Need More Details?

See the comprehensive documentation in `server/RLS_SETUP.md` for:
- Detailed security model explanation
- CLI application methods
- Advanced troubleshooting
- Maintenance guidelines

## Security Notes

✅ **Safe to Apply:** These policies only add security - they don't modify or delete data

⚠️ **Important:** After applying RLS:
- Backend services using the service role key bypass RLS (intended behavior)
- Frontend operations enforce RLS (security protection)
- System-level audit events can only be created by service role

## Next Steps

After applying RLS policies:

1. ✅ Verify linter shows no errors
2. ✅ Test your application functionality  
3. ✅ Check that team members can still access appropriate data
4. ✅ Monitor application logs for any permission errors
5. ✅ Update your deployment process to include RLS policy application

---

**Questions?** Check `server/RLS_SETUP.md` for detailed documentation.
