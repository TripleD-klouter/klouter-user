-- Quick test to verify SQL syntax is valid
-- This is a minimal version to test if the main SQL will work

-- Test 1: Verify all tables exist
DO $$
DECLARE
  missing_tables TEXT[];
BEGIN
  SELECT array_agg(table_name)
  INTO missing_tables
  FROM (
    VALUES 
      ('audit_events'),
      ('brand_profiles'),
      ('content_requests'),
      ('data_retention_policies'),
      ('notification_settings'),
      ('post_approvals'),
      ('post_performance_metrics'),
      ('posts'),
      ('social_accounts'),
      ('social_connectors'),
      ('social_profiles'),
      ('subscription_quotas'),
      ('subscriptions'),
      ('team_invitations'),
      ('tenant_hierarchy'),
      ('tenants'),
      ('tenant_social_profiles'),
      ('tenant_users'),
      ('user_consents'),
      ('users')
  ) AS required(table_name)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' 
      AND table_name = required.table_name
  );
  
  IF array_length(missing_tables, 1) > 0 THEN
    RAISE EXCEPTION 'Missing tables: %', array_to_string(missing_tables, ', ');
  ELSE
    RAISE NOTICE 'All required tables exist!';
  END IF;
END $$;
