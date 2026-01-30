-- ============================================================================
-- RLS POLICIES FOR TENANT ISOLATION
-- ============================================================================
-- This file contains Row Level Security (RLS) policies for tenant isolation
-- on post_approvals and content_requests tables.
--
-- IMPORTANT: n8n uses the service_role key which bypasses RLS.
-- This is the correct behavior as n8n needs to write directly to these tables
-- on behalf of users without going through the backend API.
-- ============================================================================

-- ============================================================================
-- CONTENT REQUESTS TABLE RLS POLICIES
-- ============================================================================

-- Enable RLS on content_requests table
ALTER TABLE content_requests ENABLE ROW LEVEL SECURITY;

-- SELECT policy: Users can only see their tenant's content requests
CREATE POLICY "Users can view their tenant's content requests"
ON content_requests
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- INSERT policy: Users can only insert content requests for their tenant
CREATE POLICY "Users can create content requests for their tenant"
ON content_requests
FOR INSERT
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- UPDATE policy: Users can only update their tenant's content requests
CREATE POLICY "Users can update their tenant's content requests"
ON content_requests
FOR UPDATE
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- DELETE policy: Users can only delete their tenant's content requests
CREATE POLICY "Users can delete their tenant's content requests"
ON content_requests
FOR DELETE
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- ============================================================================
-- POST APPROVALS TABLE RLS POLICIES
-- ============================================================================

-- Enable RLS on post_approvals table
ALTER TABLE post_approvals ENABLE ROW LEVEL SECURITY;

-- SELECT policy: Users can only see their tenant's post approvals
CREATE POLICY "Users can view their tenant's post approvals"
ON post_approvals
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- INSERT policy: Users can only insert post approvals for their tenant
CREATE POLICY "Users can create post approvals for their tenant"
ON post_approvals
FOR INSERT
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- UPDATE policy: Users can only update their tenant's post approvals
CREATE POLICY "Users can update their tenant's post approvals"
ON post_approvals
FOR UPDATE
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- DELETE policy: Users can only delete their tenant's post approvals
CREATE POLICY "Users can delete their tenant's post approvals"
ON post_approvals
FOR DELETE
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- ============================================================================
-- USERS TABLE RLS POLICIES
-- ============================================================================

-- Enable RLS on users table
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Users can view their own record OR other users in their tenant
CREATE POLICY "Users can view users in their tenant"
ON users
FOR SELECT
USING (
  id = current_setting('app.current_user_id', true)::varchar 
  OR id IN (
    SELECT user_id FROM tenant_users 
    WHERE tenant_id = current_setting('app.current_tenant_id', true)::varchar
  )
);

-- Users can only update their own record
CREATE POLICY "Users can update their own record"
ON users
FOR UPDATE
USING (id = current_setting('app.current_user_id', true)::varchar)
WITH CHECK (id = current_setting('app.current_user_id', true)::varchar);

-- ============================================================================
-- TENANT AND TENANT_USERS TABLE RLS POLICIES
-- ============================================================================

-- Enable RLS on tenants and tenant_users tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;

-- Users can only view tenants they are members of
CREATE POLICY "Users can view their tenants"
ON tenants
FOR SELECT
USING (
  id IN (
    SELECT tenant_id FROM tenant_users 
    WHERE user_id = current_setting('app.current_user_id', true)::varchar
  )
);

-- Tenants table: tenant isolation only, admin checks at application level
-- Note: Write operations on tenants table handled by backend with proper admin validation
CREATE POLICY "Users can update their tenant"
ON tenants
FOR UPDATE
USING (id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (id = current_setting('app.current_tenant_id', true)::varchar);

-- Users can view tenant_users for their tenant
CREATE POLICY "Users can view their tenant's members"
ON tenant_users
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Tenant_users: tenant isolation only, admin checks at application level
-- Note: Backend validates admin permissions before INSERT/UPDATE/DELETE operations
CREATE POLICY "Tenant isolation for member management"
ON tenant_users
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- ============================================================================
-- TENANT-SCOPED TABLES RLS POLICIES
-- ============================================================================

-- Enable RLS on tenant-scoped tables
ALTER TABLE social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_connectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_social_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- Policies for social_accounts
CREATE POLICY "Users can view their tenant's social accounts"
ON social_accounts
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's social accounts"
ON social_accounts
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for posts
CREATE POLICY "Users can view their tenant's posts"
ON posts
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's posts"
ON posts
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for brand_profiles
CREATE POLICY "Users can view their tenant's brand profile"
ON brand_profiles
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's brand profile"
ON brand_profiles
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for social_connectors
-- Note: social_connectors doesn't have tenant_id, it has user_id
-- Users can view connectors from users in their tenant
CREATE POLICY "Users can view connectors from their tenant members"
ON social_connectors
FOR SELECT
USING (
  user_id IN (
    SELECT user_id FROM tenant_users 
    WHERE tenant_id = current_setting('app.current_tenant_id', true)::varchar
  )
);

CREATE POLICY "Users can manage their own connectors"
ON social_connectors
FOR ALL
USING (user_id = current_setting('app.current_user_id', true)::varchar)
WITH CHECK (user_id = current_setting('app.current_user_id', true)::varchar);

-- Policies for social_profiles
-- Note: social_profiles doesn't have tenant_id, it has connector_id linking to social_connectors
CREATE POLICY "Users can view profiles from their tenant's connectors"
ON social_profiles
FOR SELECT
USING (
  connector_id IN (
    SELECT sc.id FROM social_connectors sc
    INNER JOIN tenant_users tu ON tu.user_id = sc.user_id
    WHERE tu.tenant_id = current_setting('app.current_tenant_id', true)::varchar
  )
);

CREATE POLICY "Users can manage their own profiles"
ON social_profiles
FOR ALL
USING (
  connector_id IN (
    SELECT id FROM social_connectors 
    WHERE user_id = current_setting('app.current_user_id', true)::varchar
  )
)
WITH CHECK (
  connector_id IN (
    SELECT id FROM social_connectors 
    WHERE user_id = current_setting('app.current_user_id', true)::varchar
  )
);

-- Policies for tenant_social_profiles
CREATE POLICY "Users can view their tenant's shared profiles"
ON tenant_social_profiles
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's shared profiles"
ON tenant_social_profiles
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for subscriptions
CREATE POLICY "Users can view their tenant's subscription"
ON subscriptions
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's subscription"
ON subscriptions
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- ============================================================================
-- ADDITIONAL TENANT-SCOPED TABLES
-- ============================================================================

-- Enable RLS on additional tables
ALTER TABLE subscription_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_quotas FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;

ALTER TABLE data_retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_retention_policies FORCE ROW LEVEL SECURITY;

ALTER TABLE user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_consents FORCE ROW LEVEL SECURITY;

ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE tenant_hierarchy ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_hierarchy FORCE ROW LEVEL SECURITY;

ALTER TABLE team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_invitations FORCE ROW LEVEL SECURITY;

ALTER TABLE post_performance_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_performance_metrics FORCE ROW LEVEL SECURITY;

-- Policies for subscription_quotas
CREATE POLICY "Users can view their tenant's quotas"
ON subscription_quotas
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's quotas"
ON subscription_quotas
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for audit_events
-- Note: System-level events (tenant_id IS NULL) can only be inserted by service role
CREATE POLICY "Users can view their tenant's audit events"
ON audit_events
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can create audit events for their tenant"
ON audit_events
FOR INSERT
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for data_retention_policies
CREATE POLICY "Users can view their tenant's retention policies"
ON data_retention_policies
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's retention policies"
ON data_retention_policies
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for user_consents
CREATE POLICY "Users can view their own consents"
ON user_consents
FOR SELECT
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

CREATE POLICY "Users can manage their own consents"
ON user_consents
FOR ALL
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
)
WITH CHECK (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

-- Policies for notification_settings
CREATE POLICY "Users can view their own notification settings"
ON notification_settings
FOR SELECT
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

CREATE POLICY "Users can manage their own notification settings"
ON notification_settings
FOR ALL
USING (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
)
WITH CHECK (
  user_id = current_setting('app.current_user_id', true)::varchar
  AND tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

-- Policies for tenant_hierarchy
CREATE POLICY "Users can view tenant hierarchies involving their tenant"
ON tenant_hierarchy
FOR SELECT
USING (
  parent_tenant_id = current_setting('app.current_tenant_id', true)::varchar
  OR child_tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

CREATE POLICY "Users can manage tenant hierarchies for their tenant"
ON tenant_hierarchy
FOR ALL
USING (
  parent_tenant_id = current_setting('app.current_tenant_id', true)::varchar
)
WITH CHECK (
  parent_tenant_id = current_setting('app.current_tenant_id', true)::varchar
);

-- Policies for team_invitations
CREATE POLICY "Users can view their tenant's team invitations"
ON team_invitations
FOR SELECT
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

CREATE POLICY "Users can manage their tenant's team invitations"
ON team_invitations
FOR ALL
USING (tenant_id = current_setting('app.current_tenant_id', true)::varchar)
WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::varchar);

-- Policies for post_performance_metrics (global aggregated benchmarks)
-- Note: This table contains anonymized cross-tenant performance data for AI learning
-- All authenticated users can read (for AI content generation context)
-- Only service role can write (backend aggregation process)
CREATE POLICY "Authenticated users can view performance benchmarks"
ON post_performance_metrics
FOR SELECT
TO authenticated
USING (true);

-- ============================================================================
-- NOTIFICATIONS TABLE RLS POLICIES
-- ============================================================================

-- Enable RLS on notifications table
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist (idempotent)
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
-- GLOBAL/REFERENCE TABLES (Minimal or No RLS)
-- ============================================================================
-- These tables contain global system data:
-- - roles: System roles (isSystemRole=true) are global; tenant roles handled by application
-- - features: Global feature definitions (no RLS needed)
-- - roleFeatures: Links to roles, access controlled through role system (no RLS needed)
-- - post_performance_metrics: Has RLS enabled with permissive read-only policy for authenticated users

-- ============================================================================
-- NOTES ON SERVICE ROLE KEY USAGE
-- ============================================================================
--
-- The service_role key bypasses RLS policies. This is the intended behavior for:
--
-- 1. **n8n Integration**: n8n uses the service_role key to write AI-generated
--    content directly to the content_requests table. This is necessary because:
--    - n8n operates outside the normal user session context
--    - n8n receives the tenant_id in the webhook payload and writes it correctly
--    - The backend validates tenant_id during initial request creation
--
-- 2. **Backend Operations**: The backend also uses service_role for:
--    - Creating initial content requests with proper tenant_id
--    - Administrative operations that need to bypass RLS
--
-- SECURITY NOTES:
-- - RLS policies protect against misconfigured client applications
-- - The service_role key must be kept secret and only used by trusted services
-- - n8n workflows must validate tenant_id from webhook payload
-- - Frontend uses anon key which enforces RLS policies
-- - Backend sets app.current_user_id and app.current_tenant_id for RLS context
--
-- ============================================================================
