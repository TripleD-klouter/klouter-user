-- ============================================================================
-- ROLLBACK MIGRATION 001: Disable Row Level Security (RLS)
-- ============================================================================
-- 
-- This rollback:
-- 1. Drops all RLS policies
-- 2. Disables RLS on all tables
-- 3. Reverts foreign key constraints
-- ============================================================================

BEGIN;

-- ============================================================================
-- STEP 1: Drop all RLS policies
-- ============================================================================

DROP POLICY IF EXISTS tenant_isolation_policy ON tenants;
DROP POLICY IF EXISTS users_tenant_isolation ON users;
DROP POLICY IF EXISTS roles_tenant_isolation ON roles;
DROP POLICY IF EXISTS role_features_tenant_isolation ON role_features;
DROP POLICY IF EXISTS tenant_users_isolation ON tenant_users;
DROP POLICY IF EXISTS team_invitations_isolation ON team_invitations;
DROP POLICY IF EXISTS brand_profiles_isolation ON brand_profiles;
DROP POLICY IF EXISTS social_accounts_isolation ON social_accounts;
DROP POLICY IF EXISTS social_connectors_isolation ON social_connectors;
DROP POLICY IF EXISTS social_profiles_isolation ON social_profiles;
DROP POLICY IF EXISTS tenant_social_profiles_isolation ON tenant_social_profiles;
DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
DROP POLICY IF EXISTS subscription_quotas_isolation ON subscription_quotas;
DROP POLICY IF EXISTS tenant_hierarchy_isolation ON tenant_hierarchy;
DROP POLICY IF EXISTS data_retention_policies_isolation ON data_retention_policies;
DROP POLICY IF EXISTS user_consents_isolation ON user_consents;
DROP POLICY IF EXISTS audit_events_isolation ON audit_events;
DROP POLICY IF EXISTS notifications_isolation ON notifications;
DROP POLICY IF EXISTS notification_settings_isolation ON notification_settings;
DROP POLICY IF EXISTS content_requests_isolation ON content_requests;
DROP POLICY IF EXISTS posts_isolation ON posts;
DROP POLICY IF EXISTS post_approvals_isolation ON post_approvals;

-- ============================================================================
-- STEP 2: Disable RLS on all tables
-- ============================================================================

ALTER TABLE tenants DISABLE ROW LEVEL SECURITY;
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE roles DISABLE ROW LEVEL SECURITY;
ALTER TABLE role_features DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users DISABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations DISABLE ROW LEVEL SECURITY;
ALTER TABLE brand_profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE social_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE social_connectors DISABLE ROW LEVEL SECURITY;
ALTER TABLE social_profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_social_profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions DISABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_quotas DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_hierarchy DISABLE ROW LEVEL SECURITY;
ALTER TABLE data_retention_policies DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_consents DISABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events DISABLE ROW LEVEL SECURITY;
ALTER TABLE notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE content_requests DISABLE ROW LEVEL SECURITY;
ALTER TABLE posts DISABLE ROW LEVEL SECURITY;
ALTER TABLE post_approvals DISABLE ROW LEVEL SECURITY;

-- ============================================================================
-- STEP 3: Revert foreign key constraints to NO ACTION
-- ============================================================================

ALTER TABLE tenant_users 
    DROP CONSTRAINT IF EXISTS tenant_users_role_id_roles_id_fk;
ALTER TABLE tenant_users
    ADD CONSTRAINT tenant_users_role_id_roles_id_fk 
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE NO ACTION;

ALTER TABLE users 
    DROP CONSTRAINT IF EXISTS users_current_tenant_id_tenants_id_fk;
ALTER TABLE users
    ADD CONSTRAINT users_current_tenant_id_tenants_id_fk 
    FOREIGN KEY (current_tenant_id) REFERENCES tenants(id) ON DELETE NO ACTION;

COMMIT;

-- ============================================================================
-- VERIFICATION: Check RLS is disabled
-- ============================================================================
SELECT 
    schemaname, 
    tablename, 
    rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public'
ORDER BY tablename;
