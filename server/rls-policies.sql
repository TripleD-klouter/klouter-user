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
--
-- ============================================================================
