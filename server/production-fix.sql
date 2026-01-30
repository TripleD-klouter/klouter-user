-- ============================================================================
-- PRODUCTION DATABASE FIX SCRIPT
-- ============================================================================
-- Run this script in your Supabase SQL Editor to fix:
-- 1. Role permissions (role_features table missing entries)
-- 2. Onboarding status for existing users
-- 3. RLS policies and cascade delete verification
--
-- INSTRUCTIONS:
-- 1. Go to your Supabase Dashboard
-- 2. Navigate to SQL Editor
-- 3. Paste this entire script
-- 4. Click "Run" to execute
--
-- NOTE: This script is idempotent - safe to run multiple times
-- ============================================================================

-- ============================================================================
-- PART 0: ENSURE REQUIRED CONSTRAINTS EXIST
-- ============================================================================
-- Create unique constraint on role_features if it doesn't exist
-- This is needed for ON CONFLICT to work properly

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'role_features_role_id_feature_id_key'
  ) THEN
    ALTER TABLE role_features ADD CONSTRAINT role_features_role_id_feature_id_key 
    UNIQUE (role_id, feature_id);
  END IF;
END $$;

-- ============================================================================
-- PART 1: FIX ROLE PERMISSIONS
-- ============================================================================
-- This adds all the missing role_features entries so users have proper permissions

-- First, ensure all role-feature combinations exist for tenant_admin and admin (full access)
INSERT INTO role_features (id, role_id, feature_id, is_granted)
SELECT 
  gen_random_uuid(),
  r.id,
  f.id,
  true
FROM roles r
CROSS JOIN features f
WHERE r.role_key IN ('tenant_admin', 'admin')
ON CONFLICT (role_id, feature_id) DO NOTHING;

-- Add permissions for posting_user role
INSERT INTO role_features (id, role_id, feature_id, is_granted)
SELECT gen_random_uuid(), r.id, f.id, true
FROM roles r, features f
WHERE r.role_key = 'posting_user' 
  AND f.feature_key IN ('connect_accounts', 'create_posts', 'share_profiles', 'view_connectors', 'view_analytics')
ON CONFLICT (role_id, feature_id) DO NOTHING;

-- Add permissions for connect_only role
INSERT INTO role_features (id, role_id, feature_id, is_granted)
SELECT gen_random_uuid(), r.id, f.id, true
FROM roles r, features f
WHERE r.role_key = 'connect_only' 
  AND f.feature_key IN ('connect_accounts', 'view_connectors')
ON CONFLICT (role_id, feature_id) DO NOTHING;

-- Add permissions for viewer role
INSERT INTO role_features (id, role_id, feature_id, is_granted)
SELECT gen_random_uuid(), r.id, f.id, true
FROM roles r, features f
WHERE r.role_key = 'viewer' 
  AND f.feature_key IN ('view_connectors', 'view_analytics')
ON CONFLICT (role_id, feature_id) DO NOTHING;

-- Verify role_features were created correctly
SELECT r.role_key, f.feature_key, rf.is_granted 
FROM role_features rf 
JOIN roles r ON rf.role_id = r.id 
JOIN features f ON rf.feature_id = f.id
ORDER BY r.role_key, f.feature_key;

-- ============================================================================
-- PART 2: FIX ONBOARDING STATUS FOR EXISTING TENANTS
-- ============================================================================
-- This marks onboarding as complete for tenants that already have data configured

-- Mark onboarding complete for all tenants that have brand profiles (meaning they've already set up)
UPDATE tenants 
SET 
  onboarding_completed = true,
  onboarding_step = 4  -- Final step
WHERE id IN (
  SELECT DISTINCT tenant_id FROM brand_profiles WHERE tenant_id IS NOT NULL
)
AND onboarding_completed = false;

-- Also mark complete for tenants that have social accounts connected
UPDATE tenants 
SET 
  onboarding_completed = true,
  onboarding_step = 4
WHERE id IN (
  SELECT DISTINCT tenant_id FROM social_accounts WHERE tenant_id IS NOT NULL
)
AND onboarding_completed = false;

-- Also mark complete for tenants that have posts
UPDATE tenants 
SET 
  onboarding_completed = true,
  onboarding_step = 4
WHERE id IN (
  SELECT DISTINCT tenant_id FROM posts WHERE tenant_id IS NOT NULL
)
AND onboarding_completed = false;

-- Verify which tenants are now marked as onboarding complete
SELECT id, name, onboarding_completed, onboarding_step FROM tenants;

-- ============================================================================
-- PART 3: RLS POLICIES FOR NOTIFICATIONS TABLE
-- ============================================================================
-- Enable RLS on notifications table (if not already enabled)

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "Users can view their own notifications" ON notifications;
DROP POLICY IF EXISTS "Users can manage their own notifications" ON notifications;

-- SELECT policy: Users can only see their own notifications in their tenant
CREATE POLICY "Users can view their own notifications"
ON notifications
FOR SELECT
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

-- ALL policy: Users can manage their own notifications
CREATE POLICY "Users can manage their own notifications"
ON notifications
FOR ALL
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
)
WITH CHECK (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

-- ============================================================================
-- PART 4: VERIFY CASCADE DELETE CONSTRAINTS
-- ============================================================================
-- This query shows all foreign key constraints with their delete rules
-- You should see 'CASCADE' for tenant-related foreign keys

SELECT
    tc.table_name AS child_table,
    kcu.column_name AS child_column,
    ccu.table_name AS parent_table,
    ccu.column_name AS parent_column,
    rc.delete_rule
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
    AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
    AND ccu.table_schema = tc.table_schema
JOIN information_schema.referential_constraints AS rc
    ON rc.constraint_name = tc.constraint_name
    AND rc.constraint_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
    AND tc.table_schema = 'public'
    AND ccu.table_name = 'tenants'
ORDER BY child_table, child_column;

-- ============================================================================
-- PART 5: VERIFY RLS IS ENABLED ON ALL TABLES
-- ============================================================================

SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- ============================================================================
-- PART 6: LIST ALL RLS POLICIES
-- ============================================================================

SELECT schemaname, tablename, policyname, permissive, roles, cmd
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- ============================================================================
-- SUCCESS MESSAGE
-- ============================================================================
-- If you've reached here without errors, all fixes have been applied.
-- The fixes include:
-- 1. Role permissions populated in role_features table
-- 2. Existing tenants marked as onboarding complete
-- 3. Notifications table RLS policies added
-- 4. Cascade delete constraints verified
-- ============================================================================
