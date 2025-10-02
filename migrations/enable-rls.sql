-- Enable Row Level Security on all tables
-- This file implements comprehensive RLS policies for the multi-tenant SaaS application

-- Helper function to get current user ID from session variable
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS TEXT AS $$
  SELECT current_setting('app.current_user_id', true)::TEXT;
$$ LANGUAGE SQL STABLE;

-- Helper function to check if user belongs to a tenant
CREATE OR REPLACE FUNCTION public.user_has_tenant_access(check_tenant_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM tenant_users
    WHERE user_id = public.current_user_id()
    AND tenant_id = check_tenant_id
    AND is_active = true
  );
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Helper function to get user's current tenant
CREATE OR REPLACE FUNCTION public.current_user_tenant()
RETURNS TEXT AS $$
  SELECT current_tenant_id FROM users
  WHERE id = public.current_user_id()
  LIMIT 1;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Helper function to check if user is tenant admin
CREATE OR REPLACE FUNCTION public.is_tenant_admin(check_tenant_id TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM tenant_users tu
    JOIN roles r ON tu.role_id = r.id
    WHERE tu.user_id = public.current_user_id()
    AND tu.tenant_id = check_tenant_id
    AND r.role_key = 'tenant_admin'
    AND tu.is_active = true
  );
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- =============================================================================
-- TENANTS TABLE
-- =============================================================================
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

-- Users can read tenants they belong to
CREATE POLICY "tenants_select_policy" ON tenants
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM tenant_users
      WHERE tenant_users.tenant_id = tenants.id
      AND tenant_users.user_id = public.current_user_id()
      AND tenant_users.is_active = true
    )
  );

-- Only tenant admins can update their tenant
CREATE POLICY "tenants_update_policy" ON tenants
  FOR UPDATE
  USING (public.is_tenant_admin(id))
  WITH CHECK (public.is_tenant_admin(id));

-- New tenants can be created (for onboarding flow)
CREATE POLICY "tenants_insert_policy" ON tenants
  FOR INSERT
  WITH CHECK (true);

-- =============================================================================
-- USERS TABLE
-- =============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile and other users in their tenants
CREATE POLICY "users_select_policy" ON users
  FOR SELECT
  USING (
    id = public.current_user_id()
    OR EXISTS (
      SELECT 1 FROM tenant_users tu1
      JOIN tenant_users tu2 ON tu1.tenant_id = tu2.tenant_id
      WHERE tu1.user_id = public.current_user_id()
      AND tu2.user_id = users.id
      AND tu1.is_active = true
      AND tu2.is_active = true
    )
  );

-- Users can update their own profile
CREATE POLICY "users_update_policy" ON users
  FOR UPDATE
  USING (id = public.current_user_id())
  WITH CHECK (id = public.current_user_id());

-- New users can be inserted (for onboarding)
CREATE POLICY "users_insert_policy" ON users
  FOR INSERT
  WITH CHECK (id = public.current_user_id());

-- =============================================================================
-- TENANT_USERS TABLE
-- =============================================================================
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;

-- Users can read tenant memberships for their tenants
CREATE POLICY "tenant_users_select_policy" ON tenant_users
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Tenant admins can insert new members
CREATE POLICY "tenant_users_insert_policy" ON tenant_users
  FOR INSERT
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Tenant admins can update member roles
CREATE POLICY "tenant_users_update_policy" ON tenant_users
  FOR UPDATE
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Tenant admins can remove members
CREATE POLICY "tenant_users_delete_policy" ON tenant_users
  FOR DELETE
  USING (public.is_tenant_admin(tenant_id));

-- =============================================================================
-- SOCIAL_ACCOUNTS TABLE
-- =============================================================================
ALTER TABLE social_accounts ENABLE ROW LEVEL SECURITY;

-- Users can read social accounts in their tenants
CREATE POLICY "social_accounts_select_policy" ON social_accounts
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Users can create social accounts in their tenants
CREATE POLICY "social_accounts_insert_policy" ON social_accounts
  FOR INSERT
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- Users can update their own social accounts
CREATE POLICY "social_accounts_update_policy" ON social_accounts
  FOR UPDATE
  USING (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  )
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- Users can delete their own social accounts
CREATE POLICY "social_accounts_delete_policy" ON social_accounts
  FOR DELETE
  USING (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- =============================================================================
-- POSTS TABLE
-- =============================================================================
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

-- Users can read posts in their tenants
CREATE POLICY "posts_select_policy" ON posts
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Users can create posts in their tenants
CREATE POLICY "posts_insert_policy" ON posts
  FOR INSERT
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- Users can update their own posts, admins can update any in tenant
CREATE POLICY "posts_update_policy" ON posts
  FOR UPDATE
  USING (
    public.user_has_tenant_access(tenant_id)
    AND (user_id = public.current_user_id() OR public.is_tenant_admin(tenant_id))
  )
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND (user_id = public.current_user_id() OR public.is_tenant_admin(tenant_id))
  );

-- Users can delete their own posts, admins can delete any in tenant
CREATE POLICY "posts_delete_policy" ON posts
  FOR DELETE
  USING (
    public.user_has_tenant_access(tenant_id)
    AND (user_id = public.current_user_id() OR public.is_tenant_admin(tenant_id))
  );

-- =============================================================================
-- SUBSCRIPTIONS TABLE
-- =============================================================================
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- Users can read subscriptions for their tenants
CREATE POLICY "subscriptions_select_policy" ON subscriptions
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Only tenant admins can manage subscriptions
CREATE POLICY "subscriptions_insert_policy" ON subscriptions
  FOR INSERT
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY "subscriptions_update_policy" ON subscriptions
  FOR UPDATE
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- =============================================================================
-- ROLES TABLE
-- =============================================================================
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;

-- Users can read system roles and roles for their tenants
CREATE POLICY "roles_select_policy" ON roles
  FOR SELECT
  USING (
    is_system_role = true
    OR (tenant_id IS NOT NULL AND public.user_has_tenant_access(tenant_id))
  );

-- Only tenant admins can create custom roles
CREATE POLICY "roles_insert_policy" ON roles
  FOR INSERT
  WITH CHECK (
    tenant_id IS NOT NULL
    AND public.is_tenant_admin(tenant_id)
    AND is_system_role = false
  );

-- Only tenant admins can update custom roles
CREATE POLICY "roles_update_policy" ON roles
  FOR UPDATE
  USING (
    tenant_id IS NOT NULL
    AND public.is_tenant_admin(tenant_id)
    AND is_system_role = false
  )
  WITH CHECK (
    tenant_id IS NOT NULL
    AND public.is_tenant_admin(tenant_id)
    AND is_system_role = false
  );

-- =============================================================================
-- FEATURES TABLE
-- =============================================================================
ALTER TABLE features ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read features
CREATE POLICY "features_select_policy" ON features
  FOR SELECT
  USING (public.current_user_id() IS NOT NULL);

-- =============================================================================
-- ROLE_FEATURES TABLE
-- =============================================================================
ALTER TABLE role_features ENABLE ROW LEVEL SECURITY;

-- Users can read role features
CREATE POLICY "role_features_select_policy" ON role_features
  FOR SELECT
  USING (public.current_user_id() IS NOT NULL);

-- =============================================================================
-- TEAM_INVITATIONS TABLE
-- =============================================================================
ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;

-- Users can read invitations for their tenants
CREATE POLICY "team_invitations_select_policy" ON team_invitations
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Tenant admins can create invitations
CREATE POLICY "team_invitations_insert_policy" ON team_invitations
  FOR INSERT
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- Tenant admins can update invitations
CREATE POLICY "team_invitations_update_policy" ON team_invitations
  FOR UPDATE
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- =============================================================================
-- TENANT_HIERARCHY TABLE
-- =============================================================================
ALTER TABLE tenant_hierarchy ENABLE ROW LEVEL SECURITY;

-- Users can read hierarchy for their tenants
CREATE POLICY "tenant_hierarchy_select_policy" ON tenant_hierarchy
  FOR SELECT
  USING (
    (parent_tenant_id IS NOT NULL AND public.user_has_tenant_access(parent_tenant_id))
    OR (child_tenant_id IS NOT NULL AND public.user_has_tenant_access(child_tenant_id))
  );

-- =============================================================================
-- SUBSCRIPTION_QUOTAS TABLE
-- =============================================================================
ALTER TABLE subscription_quotas ENABLE ROW LEVEL SECURITY;

-- Users can read quotas for their tenants
CREATE POLICY "subscription_quotas_select_policy" ON subscription_quotas
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Only tenant admins can manage quotas
CREATE POLICY "subscription_quotas_insert_policy" ON subscription_quotas
  FOR INSERT
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY "subscription_quotas_update_policy" ON subscription_quotas
  FOR UPDATE
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- =============================================================================
-- CONTENT_REQUESTS TABLE
-- =============================================================================
ALTER TABLE content_requests ENABLE ROW LEVEL SECURITY;

-- Users can read content requests in their tenants
CREATE POLICY "content_requests_select_policy" ON content_requests
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Users can create content requests in their tenants
CREATE POLICY "content_requests_insert_policy" ON content_requests
  FOR INSERT
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- Users can update their own content requests
CREATE POLICY "content_requests_update_policy" ON content_requests
  FOR UPDATE
  USING (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  )
  WITH CHECK (
    public.user_has_tenant_access(tenant_id)
    AND user_id = public.current_user_id()
  );

-- =============================================================================
-- POST_APPROVALS TABLE
-- =============================================================================
ALTER TABLE post_approvals ENABLE ROW LEVEL SECURITY;

-- Users can read approvals for posts in their tenants
CREATE POLICY "post_approvals_select_policy" ON post_approvals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_approvals.post_id
      AND public.user_has_tenant_access(posts.tenant_id)
    )
  );

-- Users can create approvals
CREATE POLICY "post_approvals_insert_policy" ON post_approvals
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_approvals.post_id
      AND public.user_has_tenant_access(posts.tenant_id)
    )
  );

-- Approvers and admins can update approvals
CREATE POLICY "post_approvals_update_policy" ON post_approvals
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_approvals.post_id
      AND public.user_has_tenant_access(posts.tenant_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_approvals.post_id
      AND public.user_has_tenant_access(posts.tenant_id)
    )
  );

-- =============================================================================
-- AUDIT_EVENTS TABLE
-- =============================================================================
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

-- Users can read audit events for their tenants (admins only in practice)
CREATE POLICY "audit_events_select_policy" ON audit_events
  FOR SELECT
  USING (
    tenant_id IS NULL
    OR public.user_has_tenant_access(tenant_id)
  );

-- System can insert audit events
CREATE POLICY "audit_events_insert_policy" ON audit_events
  FOR INSERT
  WITH CHECK (true);

-- =============================================================================
-- DATA_RETENTION_POLICIES TABLE
-- =============================================================================
ALTER TABLE data_retention_policies ENABLE ROW LEVEL SECURITY;

-- Tenant admins can read retention policies
CREATE POLICY "data_retention_policies_select_policy" ON data_retention_policies
  FOR SELECT
  USING (public.user_has_tenant_access(tenant_id));

-- Only tenant admins can manage retention policies
CREATE POLICY "data_retention_policies_insert_policy" ON data_retention_policies
  FOR INSERT
  WITH CHECK (public.is_tenant_admin(tenant_id));

CREATE POLICY "data_retention_policies_update_policy" ON data_retention_policies
  FOR UPDATE
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

-- =============================================================================
-- USER_CONSENTS TABLE
-- =============================================================================
ALTER TABLE user_consents ENABLE ROW LEVEL SECURITY;

-- Users can read their own consents
CREATE POLICY "user_consents_select_policy" ON user_consents
  FOR SELECT
  USING (
    user_id = public.current_user_id()
    OR public.is_tenant_admin(tenant_id)
  );

-- Users can create their own consents
CREATE POLICY "user_consents_insert_policy" ON user_consents
  FOR INSERT
  WITH CHECK (
    user_id = public.current_user_id()
    AND public.user_has_tenant_access(tenant_id)
  );

-- Users can update their own consents
CREATE POLICY "user_consents_update_policy" ON user_consents
  FOR UPDATE
  USING (user_id = public.current_user_id())
  WITH CHECK (user_id = public.current_user_id());

-- =============================================================================
-- NOTIFICATION_SETTINGS TABLE
-- =============================================================================
ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;

-- Users can read their own notification settings
CREATE POLICY "notification_settings_select_policy" ON notification_settings
  FOR SELECT
  USING (
    user_id = public.current_user_id()
    AND public.user_has_tenant_access(tenant_id)
  );

-- Users can create their own notification settings
CREATE POLICY "notification_settings_insert_policy" ON notification_settings
  FOR INSERT
  WITH CHECK (
    user_id = public.current_user_id()
    AND public.user_has_tenant_access(tenant_id)
  );

-- Users can update their own notification settings
CREATE POLICY "notification_settings_update_policy" ON notification_settings
  FOR UPDATE
  USING (
    user_id = public.current_user_id()
    AND public.user_has_tenant_access(tenant_id)
  )
  WITH CHECK (
    user_id = public.current_user_id()
    AND public.user_has_tenant_access(tenant_id)
  );

-- =============================================================================
-- GRANT PERMISSIONS TO AUTHENTICATED USERS
-- =============================================================================

-- Create authenticated role if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated;
  END IF;
END $$;

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO authenticated;

-- Grant permissions on all tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Grant usage on all sequences
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- =============================================================================
-- INDEXES FOR RLS PERFORMANCE
-- =============================================================================

-- Indexes to improve RLS policy performance
CREATE INDEX IF NOT EXISTS idx_tenant_users_user_tenant ON tenant_users(user_id, tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant ON tenant_users(tenant_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_users_current_tenant ON users(current_tenant_id);
CREATE INDEX IF NOT EXISTS idx_social_accounts_tenant ON social_accounts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_posts_tenant ON posts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_content_requests_tenant ON content_requests(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_tenant ON audit_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_roles_tenant ON roles(tenant_id) WHERE tenant_id IS NOT NULL;

-- Composite indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_tenant_users_role_lookup ON tenant_users(user_id, tenant_id, role_id, is_active);
CREATE INDEX IF NOT EXISTS idx_posts_tenant_status ON posts(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_posts_tenant_user ON posts(tenant_id, user_id);

COMMENT ON FUNCTION public.current_user_id IS 'Returns the current user ID from session variable app.current_user_id';
COMMENT ON FUNCTION public.user_has_tenant_access IS 'Checks if the current user has access to the specified tenant';
COMMENT ON FUNCTION public.is_tenant_admin IS 'Checks if the current user is an admin of the specified tenant';

-- =============================================================================
-- CONNECTOR/PROFILE ARCHITECTURE TABLES (NEW)
-- =============================================================================

-- Create social_connectors table
CREATE TABLE IF NOT EXISTS social_connectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamp,
  token_scopes text[],
  is_active boolean NOT NULL DEFAULT true,
  last_refreshed_at timestamp,
  metadata jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  UNIQUE(user_id, platform)
);

-- Create social_profiles table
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
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  UNIQUE(platform, profile_id)
);

-- Create tenant_social_profiles table
CREATE TABLE IF NOT EXISTS tenant_social_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id varchar NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
  can_post boolean NOT NULL DEFAULT true,
  can_view_analytics boolean NOT NULL DEFAULT true,
  shared_by text NOT NULL REFERENCES users(id),
  shared_at timestamp NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, profile_id)
);

-- =============================================================================
-- SOCIAL CONNECTORS TABLE RLS
-- =============================================================================
ALTER TABLE social_connectors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own connectors"
ON social_connectors FOR SELECT
USING (user_id = public.current_user_id());

CREATE POLICY "Users can create their own connectors"
ON social_connectors FOR INSERT
WITH CHECK (user_id = public.current_user_id());

CREATE POLICY "Users can update their own connectors"
ON social_connectors FOR UPDATE
USING (user_id = public.current_user_id());

CREATE POLICY "Users can delete their own connectors"
ON social_connectors FOR DELETE
USING (user_id = public.current_user_id());

-- =============================================================================
-- SOCIAL PROFILES TABLE RLS
-- =============================================================================
ALTER TABLE social_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view profiles from their connectors or shared with their tenant"
ON social_profiles FOR SELECT
USING (
  -- Users can view their own connector profiles
  connector_id IN (
    SELECT id FROM social_connectors WHERE user_id = public.current_user_id()
  )
  OR
  -- Users can view profiles shared with their tenant
  id IN (
    SELECT profile_id FROM tenant_social_profiles tsp
    WHERE tsp.is_active = true
    AND tsp.tenant_id IN (
      SELECT tenant_id FROM tenant_users
      WHERE user_id = public.current_user_id()
      AND is_active = true
    )
  )
);

CREATE POLICY "Users can create profiles via their connectors"
ON social_profiles FOR INSERT
WITH CHECK (
  connector_id IN (
    SELECT id FROM social_connectors WHERE user_id = public.current_user_id()
  )
);

CREATE POLICY "Users can update profiles from their connectors"
ON social_profiles FOR UPDATE
USING (
  connector_id IN (
    SELECT id FROM social_connectors WHERE user_id = public.current_user_id()
  )
);

CREATE POLICY "Users can delete profiles from their connectors"
ON social_profiles FOR DELETE
USING (
  connector_id IN (
    SELECT id FROM social_connectors WHERE user_id = public.current_user_id()
  )
);

-- =============================================================================
-- TENANT SOCIAL PROFILES TABLE RLS
-- =============================================================================
ALTER TABLE tenant_social_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view shared profiles in their tenant"
ON tenant_social_profiles FOR SELECT
USING (
  tenant_id IN (
    SELECT tenant_id FROM tenant_users
    WHERE user_id = public.current_user_id()
    AND is_active = true
  )
);

CREATE POLICY "Users can share profiles to their tenant"
ON tenant_social_profiles FOR INSERT
WITH CHECK (
  shared_by = public.current_user_id()
  AND tenant_id IN (
    SELECT tenant_id FROM tenant_users WHERE user_id = public.current_user_id()
  )
);

CREATE POLICY "Users can update profiles they shared"
ON tenant_social_profiles FOR UPDATE
USING (shared_by = public.current_user_id());

CREATE POLICY "Users can remove profiles they shared"
ON tenant_social_profiles FOR DELETE
USING (shared_by = public.current_user_id());

-- =============================================================================
-- INDEXES FOR CONNECTOR/PROFILE PERFORMANCE
-- =============================================================================

-- Indexes for social_connectors
CREATE INDEX IF NOT EXISTS idx_social_connectors_user ON social_connectors(user_id);
CREATE INDEX IF NOT EXISTS idx_social_connectors_platform ON social_connectors(platform);
CREATE INDEX IF NOT EXISTS idx_social_connectors_active ON social_connectors(user_id, is_active);

-- Indexes for social_profiles
CREATE INDEX IF NOT EXISTS idx_social_profiles_connector ON social_profiles(connector_id);
CREATE INDEX IF NOT EXISTS idx_social_profiles_platform ON social_profiles(platform);
CREATE INDEX IF NOT EXISTS idx_social_profiles_lookup ON social_profiles(platform, profile_id);

-- Indexes for tenant_social_profiles
CREATE INDEX IF NOT EXISTS idx_tenant_social_profiles_tenant ON tenant_social_profiles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_social_profiles_profile ON tenant_social_profiles(profile_id);
CREATE INDEX IF NOT EXISTS idx_tenant_social_profiles_shared_by ON tenant_social_profiles(shared_by);
CREATE INDEX IF NOT EXISTS idx_tenant_social_profiles_active ON tenant_social_profiles(tenant_id, is_active);
