-- ============================================================================
-- MIGRATION 001: Enable Row Level Security (RLS)
-- ============================================================================
-- 
-- This migration:
-- 1. Fixes missing ON DELETE CASCADE constraints
-- 2. Enables RLS on all tenant-scoped tables
-- 3. Creates tenant isolation policies with USING and WITH CHECK clauses
-- 
-- ROLLBACK: Run scripts/migrations/001-enable-rls-rollback.sql
-- ============================================================================

BEGIN;

-- ============================================================================
-- STEP 1: Fix Foreign Key Constraints
-- ============================================================================

-- Fix tenant_users.role_id to CASCADE on delete
ALTER TABLE tenant_users 
    DROP CONSTRAINT IF EXISTS tenant_users_role_id_roles_id_fk;
ALTER TABLE tenant_users
    ADD CONSTRAINT tenant_users_role_id_roles_id_fk 
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE;

-- Fix users.current_tenant_id to SET NULL on delete (not CASCADE, as user should persist)
ALTER TABLE users 
    DROP CONSTRAINT IF EXISTS users_current_tenant_id_tenants_id_fk;
ALTER TABLE users
    ADD CONSTRAINT users_current_tenant_id_tenants_id_fk 
    FOREIGN KEY (current_tenant_id) REFERENCES tenants(id) ON DELETE SET NULL;

-- ============================================================================
-- STEP 2: Enable RLS on all tenant-scoped tables
-- ============================================================================

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_connectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_social_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_hierarchy ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_approvals ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- STEP 3: Drop existing conflicting policies
-- ============================================================================

DROP POLICY IF EXISTS "Users can manage their own notifications" ON notifications;
DROP POLICY IF EXISTS "Users can view their own notifications" ON notifications;

-- ============================================================================
-- STEP 4: Create RLS Policies for Tenant Isolation
-- All policies include both USING (for read) and WITH CHECK (for write) clauses
-- ============================================================================

-- Tenants: Users can only access their own tenant
DROP POLICY IF EXISTS tenant_isolation_policy ON tenants;
CREATE POLICY tenant_isolation_policy ON tenants
    FOR ALL
    USING (id = current_setting('app.current_tenant_id', true))
    WITH CHECK (id = current_setting('app.current_tenant_id', true));

-- Users: Can see users in the same tenant or themselves
DROP POLICY IF EXISTS users_tenant_isolation ON users;
CREATE POLICY users_tenant_isolation ON users
    FOR ALL
    USING (
        id IN (
            SELECT user_id FROM tenant_users 
            WHERE tenant_id = current_setting('app.current_tenant_id', true)
        )
        OR id = current_setting('app.current_user_id', true)
    )
    WITH CHECK (id = current_setting('app.current_user_id', true));

-- Roles: System roles visible to all, tenant roles only to their tenant
DROP POLICY IF EXISTS roles_tenant_isolation ON roles;
CREATE POLICY roles_tenant_isolation ON roles
    FOR ALL
    USING (
        is_system_role = true 
        OR tenant_id IS NULL 
        OR tenant_id = current_setting('app.current_tenant_id', true)
    )
    WITH CHECK (
        tenant_id IS NULL 
        OR tenant_id = current_setting('app.current_tenant_id', true)
    );

-- Role Features: Follows role visibility
DROP POLICY IF EXISTS role_features_tenant_isolation ON role_features;
CREATE POLICY role_features_tenant_isolation ON role_features
    FOR ALL
    USING (
        role_id IN (
            SELECT id FROM roles 
            WHERE is_system_role = true 
            OR tenant_id IS NULL 
            OR tenant_id = current_setting('app.current_tenant_id', true)
        )
    )
    WITH CHECK (
        role_id IN (
            SELECT id FROM roles 
            WHERE tenant_id IS NULL 
            OR tenant_id = current_setting('app.current_tenant_id', true)
        )
    );

-- Tenant Users: Only see members of current tenant, validate role belongs to same tenant
DROP POLICY IF EXISTS tenant_users_isolation ON tenant_users;
CREATE POLICY tenant_users_isolation ON tenant_users
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (
        tenant_id = current_setting('app.current_tenant_id', true)
        AND role_id IN (
            SELECT id FROM roles 
            WHERE is_system_role = true 
            OR tenant_id IS NULL 
            OR tenant_id = current_setting('app.current_tenant_id', true)
        )
    );

-- Team Invitations: Only see invitations for current tenant
DROP POLICY IF EXISTS team_invitations_isolation ON team_invitations;
CREATE POLICY team_invitations_isolation ON team_invitations
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Brand Profiles: Only see current tenant's brand profile
DROP POLICY IF EXISTS brand_profiles_isolation ON brand_profiles;
CREATE POLICY brand_profiles_isolation ON brand_profiles
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Social Accounts (legacy): Only see current tenant's accounts
DROP POLICY IF EXISTS social_accounts_isolation ON social_accounts;
CREATE POLICY social_accounts_isolation ON social_accounts
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Social Connectors: Users can only see their own connectors
DROP POLICY IF EXISTS social_connectors_isolation ON social_connectors;
CREATE POLICY social_connectors_isolation ON social_connectors
    FOR ALL
    USING (user_id = current_setting('app.current_user_id', true))
    WITH CHECK (user_id = current_setting('app.current_user_id', true));

-- Social Profiles: Via connector ownership or tenant share
DROP POLICY IF EXISTS social_profiles_isolation ON social_profiles;
CREATE POLICY social_profiles_isolation ON social_profiles
    FOR ALL
    USING (
        connector_id IN (
            SELECT id FROM social_connectors 
            WHERE user_id = current_setting('app.current_user_id', true)
        )
        OR id IN (
            SELECT profile_id FROM tenant_social_profiles 
            WHERE tenant_id = current_setting('app.current_tenant_id', true)
        )
    )
    WITH CHECK (
        connector_id IN (
            SELECT id FROM social_connectors 
            WHERE user_id = current_setting('app.current_user_id', true)
        )
    );

-- Tenant Social Profiles: Only see current tenant's shared profiles
DROP POLICY IF EXISTS tenant_social_profiles_isolation ON tenant_social_profiles;
CREATE POLICY tenant_social_profiles_isolation ON tenant_social_profiles
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Subscriptions: Only see current tenant's subscriptions
DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
CREATE POLICY subscriptions_isolation ON subscriptions
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Subscription Quotas: Only see current tenant's quotas
DROP POLICY IF EXISTS subscription_quotas_isolation ON subscription_quotas;
CREATE POLICY subscription_quotas_isolation ON subscription_quotas
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Tenant Hierarchy: Only see hierarchies involving current tenant
DROP POLICY IF EXISTS tenant_hierarchy_isolation ON tenant_hierarchy;
CREATE POLICY tenant_hierarchy_isolation ON tenant_hierarchy
    FOR ALL
    USING (
        parent_tenant_id = current_setting('app.current_tenant_id', true)
        OR child_tenant_id = current_setting('app.current_tenant_id', true)
    )
    WITH CHECK (
        parent_tenant_id = current_setting('app.current_tenant_id', true)
        OR child_tenant_id = current_setting('app.current_tenant_id', true)
    );

-- Data Retention Policies: Only see current tenant's policies
DROP POLICY IF EXISTS data_retention_policies_isolation ON data_retention_policies;
CREATE POLICY data_retention_policies_isolation ON data_retention_policies
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- User Consents: Only see current tenant's consents
DROP POLICY IF EXISTS user_consents_isolation ON user_consents;
CREATE POLICY user_consents_isolation ON user_consents
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Audit Events: Only see current tenant's events (or null for system events)
DROP POLICY IF EXISTS audit_events_isolation ON audit_events;
CREATE POLICY audit_events_isolation ON audit_events
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true) OR tenant_id IS NULL)
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true) OR tenant_id IS NULL);

-- Notifications: Only see current tenant's notifications
DROP POLICY IF EXISTS notifications_isolation ON notifications;
CREATE POLICY notifications_isolation ON notifications
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Notification Settings: Only see current tenant's settings
DROP POLICY IF EXISTS notification_settings_isolation ON notification_settings;
CREATE POLICY notification_settings_isolation ON notification_settings
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Content Requests: Only see current tenant's requests
DROP POLICY IF EXISTS content_requests_isolation ON content_requests;
CREATE POLICY content_requests_isolation ON content_requests
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Posts: Only see current tenant's posts
DROP POLICY IF EXISTS posts_isolation ON posts;
CREATE POLICY posts_isolation ON posts
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Post Approvals: Only see current tenant's approvals
DROP POLICY IF EXISTS post_approvals_isolation ON post_approvals;
CREATE POLICY post_approvals_isolation ON post_approvals
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

COMMIT;

-- ============================================================================
-- VERIFICATION: Check RLS is enabled
-- ============================================================================
SELECT 
    schemaname, 
    tablename, 
    rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public'
ORDER BY tablename;
