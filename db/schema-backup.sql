-- klouter.ai Database Schema Backup
-- Generated from shared/schema.ts
-- This file can be used to recreate tables if accidentally deleted
-- 
-- IMPORTANT: Tables must be created in order due to foreign key dependencies
-- Run this script in a PostgreSQL database to recreate the schema
--
-- Usage: psql $DATABASE_URL -f db/schema-backup.sql
-- Or run individual CREATE TABLE statements as needed

-- ============================================================================
-- CORE TABLES (No foreign key dependencies)
-- ============================================================================

-- Tenants table - represents organizations/companies (multi-tenant architecture)
CREATE TABLE IF NOT EXISTS tenants (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    domain TEXT,
    industry TEXT,
    company_size TEXT,
    description TEXT,
    tier TEXT NOT NULL DEFAULT 'basic',
    stripe_customer_id TEXT,
    clerk_org_id VARCHAR UNIQUE,
    auto_approve_ai_posts BOOLEAN NOT NULL DEFAULT true,
    share_data_for_ai_learning BOOLEAN NOT NULL DEFAULT false,
    onboarding_completed BOOLEAN NOT NULL DEFAULT false,
    onboarding_step INTEGER NOT NULL DEFAULT 0,
    onboarding_data JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Users table - stores additional user data beyond Clerk
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    first_name TEXT,
    last_name TEXT,
    avatar_url TEXT,
    current_tenant_id VARCHAR REFERENCES tenants(id),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- ============================================================================
-- PERMISSION SYSTEM TABLES
-- ============================================================================

-- Roles table - Defines user roles with permissions
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_key TEXT NOT NULL UNIQUE,
    role_name TEXT NOT NULL,
    role_description TEXT,
    is_system_role BOOLEAN NOT NULL DEFAULT false,
    tenant_id VARCHAR REFERENCES tenants(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Features table - Defines granular permissions/features
CREATE TABLE IF NOT EXISTS features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_key TEXT NOT NULL UNIQUE,
    feature_name TEXT NOT NULL,
    feature_description TEXT,
    category TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Role Features table - Maps roles to features (many-to-many)
CREATE TABLE IF NOT EXISTS role_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    feature_id UUID NOT NULL REFERENCES features(id) ON DELETE CASCADE,
    is_granted BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(role_id, feature_id)
);

-- Tenant Users table - links users to tenants with role-based permissions
CREATE TABLE IF NOT EXISTS tenant_users (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id),
    permissions_last_updated TIMESTAMP DEFAULT now(),
    is_active BOOLEAN NOT NULL DEFAULT true,
    invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    invited_at TIMESTAMP,
    joined_at TIMESTAMP DEFAULT now(),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(tenant_id, user_id)
);

-- Team Invitations table - tracks pending team invitations via Clerk
CREATE TABLE IF NOT EXISTS team_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    clerk_invitation_id VARCHAR NOT NULL UNIQUE,
    email VARCHAR NOT NULL,
    role_key VARCHAR NOT NULL,
    status VARCHAR DEFAULT 'pending',
    invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT now(),
    expires_at TIMESTAMP,
    accepted_at TIMESTAMP
);

-- ============================================================================
-- BRAND PROFILES
-- ============================================================================

-- Brand Profiles table - stores brand voice, industries, and topics for content generation
CREATE TABLE IF NOT EXISTS brand_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
    website_url TEXT,
    brand_document_urls TEXT[],
    brand_voice_summary TEXT,
    tone_traits TEXT[],
    brand_keywords TEXT[],
    brand_examples TEXT[],
    industries TEXT[],
    topics TEXT[],
    target_audience TEXT,
    communication_goals TEXT[],
    additional_context TEXT,
    firecrawl_analyzed BOOLEAN DEFAULT false,
    last_analyzed_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- ============================================================================
-- SOCIAL MEDIA CONNECTOR TABLES
-- ============================================================================

-- Social Accounts table - DEPRECATED: Being replaced by connector/profile architecture
CREATE TABLE IF NOT EXISTS social_accounts (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    account_name TEXT NOT NULL,
    account_id TEXT NOT NULL,
    access_token TEXT,
    refresh_token TEXT,
    expires_at TIMESTAMP,
    is_connected BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Social Connectors table - OAuth credentials owned by individual team members
CREATE TABLE IF NOT EXISTS social_connectors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at TIMESTAMP,
    token_scopes TEXT[],
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_refreshed_at TIMESTAMP,
    metadata JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Social Profiles table - Individual profiles/pages discovered from connectors
CREATE TABLE IF NOT EXISTS social_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    connector_id UUID NOT NULL REFERENCES social_connectors(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    account_type TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    profile_name TEXT NOT NULL,
    profile_handle TEXT,
    profile_url TEXT,
    avatar_url TEXT,
    follower_count INTEGER,
    can_post BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(platform, profile_id)
);

-- Tenant Social Profiles table - Join table for sharing profiles with tenants
CREATE TABLE IF NOT EXISTS tenant_social_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    profile_id UUID NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
    can_post BOOLEAN NOT NULL DEFAULT true,
    can_view_analytics BOOLEAN NOT NULL DEFAULT true,
    shared_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    shared_at TIMESTAMP NOT NULL DEFAULT now(),
    is_active BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(tenant_id, profile_id)
);

-- ============================================================================
-- CONTENT AND POSTING TABLES
-- ============================================================================

-- Content Requests table - External content integration (AI generation via n8n)
CREATE TABLE IF NOT EXISTS content_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_type TEXT NOT NULL DEFAULT 'single',
    posts_count INTEGER DEFAULT 1,
    criteria_json JSONB NOT NULL,
    external_service_id TEXT,
    status TEXT DEFAULT 'pending',
    requested_at TIMESTAMP DEFAULT now(),
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    generated_at TIMESTAMP,
    content_data JSONB,
    error_message TEXT,
    error_details JSONB,
    batch_id UUID,
    generated_post_ids UUID[],
    progress_detail TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Posts table - One post per profile architecture
CREATE TABLE IF NOT EXISTS posts (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    media_urls TEXT[],
    profile_id UUID REFERENCES social_profiles(id) ON DELETE CASCADE,
    platform TEXT,
    batch_id VARCHAR,
    platforms TEXT[],
    profile_ids UUID[],
    social_account_ids VARCHAR[],
    status TEXT NOT NULL DEFAULT 'draft',
    approval_status TEXT DEFAULT 'approved',
    content_request_id UUID REFERENCES content_requests(id) ON DELETE SET NULL,
    scheduled_for TIMESTAMP,
    published_at TIMESTAMP,
    engagement JSONB,
    post_results JSONB,
    performance_score DECIMAL(5,2),
    engagement_rate DECIMAL(8,6),
    topics_extracted TEXT[],
    industry_tag TEXT,
    content_type TEXT,
    processing_attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 5,
    next_attempt_at TIMESTAMP,
    processing_until TIMESTAMP,
    agent_id TEXT,
    last_error TEXT,
    error_type TEXT,
    user_timezone TEXT DEFAULT 'UTC',
    client_request_id TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Post Approvals table - Staging table for posts awaiting approval
CREATE TABLE IF NOT EXISTS post_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    media_urls TEXT[],
    profile_id UUID REFERENCES social_profiles(id) ON DELETE CASCADE,
    profile_ids UUID[],
    platform TEXT,
    scheduled_for TIMESTAMP,
    approval_status TEXT NOT NULL DEFAULT 'pending_approval',
    content_request_id UUID REFERENCES content_requests(id) ON DELETE SET NULL,
    approver_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMP,
    rejection_reason TEXT,
    batch_id VARCHAR,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- ============================================================================
-- BILLING AND QUOTA TABLES
-- ============================================================================

-- Subscriptions table - now tenant-scoped
CREATE TABLE IF NOT EXISTS subscriptions (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stripe_subscription_id TEXT NOT NULL UNIQUE,
    tier TEXT NOT NULL,
    status TEXT NOT NULL,
    current_period_start TIMESTAMP NOT NULL,
    current_period_end TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Tenant Hierarchy table - Support agency sub-tenants
CREATE TABLE IF NOT EXISTS tenant_hierarchy (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_tenant_id VARCHAR REFERENCES tenants(id) ON DELETE CASCADE,
    child_tenant_id VARCHAR REFERENCES tenants(id) ON DELETE CASCADE,
    allocated_quota INTEGER DEFAULT 0,
    used_quota INTEGER DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(parent_tenant_id, child_tenant_id)
);

-- Subscription Quotas table - Quota management
CREATE TABLE IF NOT EXISTS subscription_quotas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    quota_type TEXT NOT NULL,
    allocated_amount INTEGER DEFAULT 0,
    used_amount INTEGER DEFAULT 0,
    reset_period TEXT DEFAULT 'monthly',
    notification_thresholds INTEGER[] DEFAULT ARRAY[75, 90, 100],
    last_reset_at TIMESTAMP DEFAULT now(),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(tenant_id, quota_type)
);

-- ============================================================================
-- NOTIFICATIONS TABLE
-- ============================================================================

-- Notifications table - In-app notifications for users
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata JSONB,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- ============================================================================
-- AI LEARNING AND PERFORMANCE TABLES
-- ============================================================================

-- Post Performance Metrics table - Aggregated industry/platform benchmarks for AI learning
CREATE TABLE IF NOT EXISTS post_performance_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    industry TEXT NOT NULL,
    platform TEXT NOT NULL,
    topic TEXT,
    content_type TEXT,
    avg_engagement_rate DECIMAL(8,6),
    avg_impressions INTEGER,
    avg_performance_score DECIMAL(5,2),
    sample_size INTEGER NOT NULL DEFAULT 0,
    top_performing_patterns JSONB,
    last_updated TIMESTAMP NOT NULL DEFAULT now(),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(industry, platform, topic, content_type)
);

-- ============================================================================
-- COMPLIANCE AND AUDIT TABLES
-- ============================================================================

-- Audit Events table - Comprehensive logging for security and compliance
CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    old_data JSONB,
    new_data JSONB,
    metadata_json JSONB,
    ip_address TEXT,
    user_agent TEXT,
    compliance_flags TEXT[],
    session_id TEXT,
    timestamp TIMESTAMP NOT NULL DEFAULT now()
);

-- Data Retention Policies table
CREATE TABLE IF NOT EXISTS data_retention_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    data_type TEXT NOT NULL,
    retention_days INTEGER NOT NULL,
    deletion_method TEXT DEFAULT 'soft',
    compliance_basis TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(tenant_id, data_type)
);

-- User Consents table - GDPR/CCPA compliance
CREATE TABLE IF NOT EXISTS user_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    consent_type TEXT NOT NULL,
    granted_at TIMESTAMP,
    withdrawn_at TIMESTAMP,
    legal_basis TEXT,
    consent_version TEXT,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Notification Settings table - For quota and compliance alerts
CREATE TABLE IF NOT EXISTS notification_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_type TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    delivery_methods TEXT[] DEFAULT ARRAY['email'],
    threshold_settings JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE(tenant_id, user_id, notification_type)
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE (Optional but recommended)
-- ============================================================================

-- Tenant isolation indexes
CREATE INDEX IF NOT EXISTS idx_posts_tenant_id ON posts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_scheduled_for ON posts(scheduled_for);
CREATE INDEX IF NOT EXISTS idx_post_approvals_tenant_id ON post_approvals(tenant_id);
CREATE INDEX IF NOT EXISTS idx_post_approvals_status ON post_approvals(approval_status);
CREATE INDEX IF NOT EXISTS idx_content_requests_tenant_id ON content_requests(tenant_id);
CREATE INDEX IF NOT EXISTS idx_content_requests_status ON content_requests(status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_tenant ON notifications(user_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_id ON audit_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_timestamp ON audit_events(timestamp);
CREATE INDEX IF NOT EXISTS idx_social_profiles_connector ON social_profiles(connector_id);
CREATE INDEX IF NOT EXISTS idx_tenant_social_profiles_tenant ON tenant_social_profiles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_users_tenant ON tenant_users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_users_user ON tenant_users(user_id);

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
