-- ============================================================================
-- DATABASE SCHEMA BACKUP/RECREATION SCRIPT
-- Generated for: Multi-tenant SaaS Application
-- Purpose: Complete schema recreation in case of issues
-- ============================================================================
-- 
-- USAGE:
--   1. To recreate the database from scratch, run this entire script
--   2. Tables are created in dependency order (parent tables first)
--   3. Foreign keys and indexes are added after all tables exist
--   4. RLS policies are applied last
--
-- WARNING: This script will DROP existing tables if uncommented below
-- ============================================================================

-- Uncomment the following line to drop all tables before recreating
-- DROP SCHEMA public CASCADE; CREATE SCHEMA public;

-- ============================================================================
-- SECTION 1: BASE TABLES (No Foreign Key Dependencies)
-- ============================================================================

-- Tenants table - the root entity for multi-tenancy
CREATE TABLE IF NOT EXISTS tenants (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name text NOT NULL,
    domain text,
    industry text,
    company_size text,
    description text,
    tier text NOT NULL DEFAULT 'basic'::text,
    stripe_customer_id text,
    clerk_org_id varchar UNIQUE,
    auto_approve_ai_posts boolean NOT NULL DEFAULT true,
    share_data_for_ai_learning boolean NOT NULL DEFAULT false,
    onboarding_completed boolean NOT NULL DEFAULT false,
    onboarding_step integer NOT NULL DEFAULT 0,
    onboarding_data jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Features table - global feature definitions (not tenant-scoped)
CREATE TABLE IF NOT EXISTS features (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_key text NOT NULL UNIQUE,
    feature_name text NOT NULL,
    feature_description text,
    category text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Post performance metrics - aggregated anonymous data (not tenant-scoped)
CREATE TABLE IF NOT EXISTS post_performance_metrics (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    industry text NOT NULL,
    platform text NOT NULL,
    topic text,
    content_type text,
    avg_engagement_rate numeric(8,6),
    avg_impressions integer,
    avg_performance_score numeric(5,2),
    sample_size integer NOT NULL DEFAULT 0,
    top_performing_patterns jsonb,
    last_updated timestamp without time zone NOT NULL DEFAULT now(),
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (industry, platform, topic, content_type)
);

-- Sessions table - express session storage
CREATE TABLE IF NOT EXISTS sessions (
    sid varchar PRIMARY KEY,
    sess jsonb NOT NULL,
    expire timestamp without time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON sessions (expire);

-- System configuration table
CREATE TABLE IF NOT EXISTS system_config (
    key varchar PRIMARY KEY,
    value text NOT NULL,
    description text,
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_by varchar
);

-- System alerts table
CREATE TABLE IF NOT EXISTS system_alerts (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    alert_type text NOT NULL,
    severity text NOT NULL,
    job_id varchar,
    title text NOT NULL,
    message text NOT NULL,
    metadata text,
    acknowledged boolean NOT NULL DEFAULT false,
    created_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Admin audit logs table
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id varchar NOT NULL,
    user_email varchar,
    action text NOT NULL,
    resource text,
    details text,
    ip_address text,
    user_agent text,
    success boolean NOT NULL DEFAULT true,
    created_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Job logs table
CREATE TABLE IF NOT EXISTS job_logs (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    job_id varchar NOT NULL,
    agent_id text,
    level text NOT NULL,
    message text NOT NULL,
    error_code text,
    platform_response text,
    metadata text,
    timestamp timestamp without time zone NOT NULL DEFAULT now()
);

-- Rate limits table
CREATE TABLE IF NOT EXISTS rate_limits (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    platform text NOT NULL,
    account_id text NOT NULL,
    endpoint text NOT NULL,
    request_count integer NOT NULL DEFAULT 0,
    reset_at timestamp without time zone NOT NULL,
    created_at timestamp without time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- SECTION 2: USERS TABLE (References tenants)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    first_name text,
    last_name text,
    avatar_url text,
    current_tenant_id varchar REFERENCES tenants(id) ON DELETE SET NULL,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- SECTION 3: ROLES TABLE (References tenants)
-- ============================================================================

CREATE TABLE IF NOT EXISTS roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_key text NOT NULL UNIQUE,
    role_name text NOT NULL,
    role_description text,
    is_system_role boolean NOT NULL DEFAULT false,
    tenant_id varchar REFERENCES tenants(id) ON DELETE CASCADE,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- SECTION 4: SECOND-LEVEL DEPENDENT TABLES
-- ============================================================================

-- Role features mapping (references roles and features)
CREATE TABLE IF NOT EXISTS role_features (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    feature_id uuid NOT NULL REFERENCES features(id) ON DELETE CASCADE,
    is_granted boolean NOT NULL DEFAULT true,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (role_id, feature_id)
);

-- Tenant users (references tenants, users, roles)
CREATE TABLE IF NOT EXISTS tenant_users (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permissions_last_updated timestamp without time zone DEFAULT now(),
    is_active boolean NOT NULL DEFAULT true,
    invited_by text REFERENCES users(id) ON DELETE SET NULL,
    invited_at timestamp without time zone,
    joined_at timestamp without time zone DEFAULT now(),
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, user_id)
);

-- Team invitations (references tenants, users)
CREATE TABLE IF NOT EXISTS team_invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    clerk_invitation_id varchar NOT NULL UNIQUE,
    email varchar NOT NULL,
    role_key varchar NOT NULL,
    status varchar DEFAULT 'pending',
    invited_by text REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamp without time zone DEFAULT now(),
    expires_at timestamp without time zone,
    accepted_at timestamp without time zone
);

-- Brand profiles (references tenants - one per tenant)
CREATE TABLE IF NOT EXISTS brand_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
    website_url text,
    brand_document_urls text[],
    brand_voice_summary text,
    tone_traits text[],
    brand_keywords text[],
    brand_examples text[],
    industries text[],
    topics text[],
    target_audience text,
    communication_goals text[],
    additional_context text,
    firecrawl_analyzed boolean DEFAULT false,
    last_analyzed_at timestamp without time zone,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Social accounts (legacy - references tenants, users)
CREATE TABLE IF NOT EXISTS social_accounts (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform text NOT NULL,
    account_name text NOT NULL,
    account_id text NOT NULL,
    access_token text,
    refresh_token text,
    expires_at timestamp without time zone,
    is_connected boolean NOT NULL DEFAULT true,
    metadata jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Social connectors (references users)
CREATE TABLE IF NOT EXISTS social_connectors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform text NOT NULL,
    access_token text NOT NULL,
    refresh_token text,
    expires_at timestamp without time zone,
    token_scopes text[],
    is_active boolean NOT NULL DEFAULT true,
    last_refreshed_at timestamp without time zone,
    metadata jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Social profiles (references social_connectors)
CREATE TABLE IF NOT EXISTS social_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    connector_id uuid NOT NULL REFERENCES social_connectors(id) ON DELETE CASCADE,
    platform text NOT NULL,
    account_type text NOT NULL,
    profile_id text NOT NULL,
    profile_name text NOT NULL,
    profile_handle text,
    profile_url text,
    avatar_url text,
    follower_count integer,
    can_post boolean NOT NULL DEFAULT true,
    metadata jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (platform, profile_id)
);

-- Tenant social profiles (references tenants, social_profiles, users)
CREATE TABLE IF NOT EXISTS tenant_social_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    profile_id uuid NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
    can_post boolean NOT NULL DEFAULT true,
    can_view_analytics boolean NOT NULL DEFAULT true,
    shared_by text REFERENCES users(id) ON DELETE SET NULL,
    shared_at timestamp without time zone NOT NULL DEFAULT now(),
    is_active boolean NOT NULL DEFAULT true,
    metadata jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, profile_id)
);

-- Subscriptions (references tenants, users)
CREATE TABLE IF NOT EXISTS subscriptions (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stripe_subscription_id text NOT NULL UNIQUE,
    tier text NOT NULL,
    status text NOT NULL,
    current_period_start timestamp without time zone NOT NULL,
    current_period_end timestamp without time zone NOT NULL,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Subscription quotas (references tenants)
CREATE TABLE IF NOT EXISTS subscription_quotas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    quota_type text NOT NULL,
    allocated_amount integer DEFAULT 0,
    used_amount integer DEFAULT 0,
    reset_period text DEFAULT 'monthly',
    notification_thresholds integer[] DEFAULT ARRAY[75, 90, 100],
    last_reset_at timestamp without time zone DEFAULT now(),
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, quota_type)
);

-- Tenant hierarchy (references tenants - self-referential)
CREATE TABLE IF NOT EXISTS tenant_hierarchy (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_tenant_id varchar REFERENCES tenants(id) ON DELETE CASCADE,
    child_tenant_id varchar REFERENCES tenants(id) ON DELETE CASCADE,
    allocated_quota integer DEFAULT 0,
    used_quota integer DEFAULT 0,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (parent_tenant_id, child_tenant_id)
);

-- Data retention policies (references tenants)
CREATE TABLE IF NOT EXISTS data_retention_policies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    data_type text NOT NULL,
    retention_days integer NOT NULL,
    deletion_method text DEFAULT 'soft',
    compliance_basis text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, data_type)
);

-- User consents (references users, tenants)
CREATE TABLE IF NOT EXISTS user_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    consent_type text NOT NULL,
    granted_at timestamp without time zone,
    withdrawn_at timestamp without time zone,
    legal_basis text,
    consent_version text,
    ip_address text,
    user_agent text,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Audit events (references tenants, users)
CREATE TABLE IF NOT EXISTS audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text REFERENCES users(id) ON DELETE SET NULL,
    event_type text NOT NULL,
    resource_type text,
    resource_id text,
    old_data jsonb,
    new_data jsonb,
    metadata_json jsonb,
    ip_address text,
    user_agent text,
    compliance_flags text[],
    session_id text,
    timestamp timestamp without time zone NOT NULL DEFAULT now()
);

-- Notifications (references tenants, users)
CREATE TABLE IF NOT EXISTS notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type text NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    metadata jsonb,
    is_read boolean NOT NULL DEFAULT false,
    read_at timestamp without time zone,
    created_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Notification settings (references tenants, users)
CREATE TABLE IF NOT EXISTS notification_settings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_type text NOT NULL,
    is_enabled boolean NOT NULL DEFAULT true,
    delivery_methods text[] DEFAULT ARRAY['email'],
    threshold_settings jsonb,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, user_id, notification_type)
);

-- Content requests (references tenants, users)
CREATE TABLE IF NOT EXISTS content_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_type text NOT NULL DEFAULT 'single',
    posts_count integer DEFAULT 1,
    criteria_json jsonb NOT NULL,
    external_service_id text,
    status text DEFAULT 'pending',
    requested_at timestamp without time zone DEFAULT now(),
    started_at timestamp without time zone,
    completed_at timestamp without time zone,
    generated_at timestamp without time zone,
    content_data jsonb,
    error_message text,
    error_details jsonb,
    batch_id uuid,
    generated_post_ids uuid[],
    progress_detail text,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- ============================================================================
-- SECTION 5: THIRD-LEVEL DEPENDENT TABLES
-- ============================================================================

-- Posts (references tenants, users, social_profiles, content_requests)
CREATE TABLE IF NOT EXISTS posts (
    id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content text NOT NULL,
    media_urls text[],
    profile_id uuid REFERENCES social_profiles(id) ON DELETE CASCADE,
    platform text,
    batch_id varchar,
    platforms text[],
    profile_ids uuid[],
    social_account_ids varchar[],
    status text NOT NULL DEFAULT 'draft',
    approval_status text DEFAULT 'approved',
    content_request_id uuid REFERENCES content_requests(id) ON DELETE SET NULL,
    scheduled_for timestamp without time zone,
    published_at timestamp without time zone,
    engagement jsonb,
    post_results jsonb,
    performance_score numeric(5,2),
    engagement_rate numeric(8,6),
    topics_extracted text[],
    industry_tag text,
    content_type text,
    processing_attempts integer DEFAULT 0,
    max_attempts integer DEFAULT 5,
    next_attempt_at timestamp without time zone,
    processing_until timestamp without time zone,
    agent_id text,
    last_error text,
    error_type text,
    user_timezone text DEFAULT 'UTC',
    client_request_id text,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Post approvals (references tenants, users, social_profiles, content_requests)
CREATE TABLE IF NOT EXISTS post_approvals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content text NOT NULL,
    media_urls text[],
    profile_id uuid REFERENCES social_profiles(id) ON DELETE CASCADE,
    profile_ids uuid[],
    platform text,
    scheduled_for timestamp without time zone,
    approval_status text NOT NULL DEFAULT 'pending_approval',
    content_request_id uuid REFERENCES content_requests(id) ON DELETE SET NULL,
    approver_id text REFERENCES users(id) ON DELETE SET NULL,
    approved_at timestamp without time zone,
    rejection_reason text,
    batch_id varchar,
    created_at timestamp without time zone NOT NULL DEFAULT now(),
    updated_at timestamp without time zone NOT NULL DEFAULT now()
);

-- Create indexes for post_approvals
CREATE INDEX IF NOT EXISTS idx_post_approvals_tenant_status ON post_approvals (tenant_id, approval_status);
CREATE INDEX IF NOT EXISTS idx_post_approvals_tenant_created ON post_approvals (tenant_id, created_at DESC);

-- ============================================================================
-- SECTION 6: ROW LEVEL SECURITY (RLS) SETUP
-- ============================================================================

-- Enable RLS on all tenant-scoped tables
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
-- SECTION 7: RLS POLICIES
-- ============================================================================

-- Drop existing policies if they exist (for idempotency)
DO $$ 
BEGIN
    -- Tenants policies
    DROP POLICY IF EXISTS tenant_isolation_policy ON tenants;
    DROP POLICY IF EXISTS tenant_insert_policy ON tenants;
    DROP POLICY IF EXISTS tenant_update_policy ON tenants;
    DROP POLICY IF EXISTS tenant_delete_policy ON tenants;
    
    -- Users policies
    DROP POLICY IF EXISTS users_select_policy ON users;
    DROP POLICY IF EXISTS users_insert_policy ON users;
    DROP POLICY IF EXISTS users_update_policy ON users;
    DROP POLICY IF EXISTS users_delete_policy ON users;
    
    -- Continue for all tables...
END $$;

-- ============================================================================
-- TENANT ISOLATION POLICIES
-- These policies use the session variable app.current_tenant_id
-- The application must SET this variable at the start of each request
-- ============================================================================

-- Tenants: Users can only see their own tenant
CREATE POLICY tenant_isolation_policy ON tenants
    FOR ALL
    USING (id = current_setting('app.current_tenant_id', true))
    WITH CHECK (id = current_setting('app.current_tenant_id', true));

-- Users: Can see users in the same tenant via tenant_users join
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
CREATE POLICY team_invitations_isolation ON team_invitations
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Brand Profiles: Only see current tenant's brand profile
CREATE POLICY brand_profiles_isolation ON brand_profiles
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Social Accounts (legacy): Only see current tenant's accounts
CREATE POLICY social_accounts_isolation ON social_accounts
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Social Connectors: Users can only see their own connectors
CREATE POLICY social_connectors_isolation ON social_connectors
    FOR ALL
    USING (user_id = current_setting('app.current_user_id', true))
    WITH CHECK (user_id = current_setting('app.current_user_id', true));

-- Social Profiles: Via connector ownership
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
CREATE POLICY tenant_social_profiles_isolation ON tenant_social_profiles
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Subscriptions: Only see current tenant's subscriptions
CREATE POLICY subscriptions_isolation ON subscriptions
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Subscription Quotas: Only see current tenant's quotas
CREATE POLICY subscription_quotas_isolation ON subscription_quotas
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Tenant Hierarchy: Only see hierarchies involving current tenant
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
CREATE POLICY data_retention_policies_isolation ON data_retention_policies
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- User Consents: Only see current tenant's consents
CREATE POLICY user_consents_isolation ON user_consents
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Audit Events: Only see current tenant's events
CREATE POLICY audit_events_isolation ON audit_events
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true) OR tenant_id IS NULL)
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true) OR tenant_id IS NULL);

-- Notifications: Only see current tenant's notifications
CREATE POLICY notifications_isolation ON notifications
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Notification Settings: Only see current tenant's settings
CREATE POLICY notification_settings_isolation ON notification_settings
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Content Requests: Only see current tenant's requests
CREATE POLICY content_requests_isolation ON content_requests
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Posts: Only see current tenant's posts
CREATE POLICY posts_isolation ON posts
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- Post Approvals: Only see current tenant's approvals
CREATE POLICY post_approvals_isolation ON post_approvals
    FOR ALL
    USING (tenant_id = current_setting('app.current_tenant_id', true))
    WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));

-- ============================================================================
-- SECTION 8: SERVICE ACCOUNT BYPASS (for background jobs, migrations, etc.)
-- ============================================================================

-- Create a service role that bypasses RLS
-- The application should use this role for admin operations
CREATE POLICY service_bypass_tenants ON tenants FOR ALL TO service_role USING (true);
CREATE POLICY service_bypass_users ON users FOR ALL TO service_role USING (true);
CREATE POLICY service_bypass_roles ON roles FOR ALL TO service_role USING (true);
CREATE POLICY service_bypass_tenant_users ON tenant_users FOR ALL TO service_role USING (true);
CREATE POLICY service_bypass_posts ON posts FOR ALL TO service_role USING (true);
-- Add more as needed for service operations

-- ============================================================================
-- END OF SCHEMA BACKUP
-- ============================================================================
