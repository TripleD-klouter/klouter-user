-- Seed connector-related features and permissions
-- Run this after the enable-rls.sql migration

-- Insert connector features if they don't exist
INSERT INTO features (feature_key, feature_name, feature_description, category, is_active)
VALUES 
  ('connect_accounts', 'Connect Social Accounts', 'Ability to connect personal OAuth accounts to the platform', 'accounts', true),
  ('manage_connectors', 'Manage Connectors', 'Ability to delete and manage OAuth connectors', 'accounts', true),
  ('share_profiles', 'Share Profiles', 'Ability to share and unshare profiles with team', 'accounts', true),
  ('view_connectors', 'View Connectors', 'Ability to view connected OAuth accounts', 'accounts', true)
ON CONFLICT (feature_key) DO NOTHING;

-- Get feature IDs (store in temp variables)
DO $$
DECLARE
  connect_accounts_id uuid;
  manage_connectors_id uuid;
  share_profiles_id uuid;
  view_connectors_id uuid;
  tenant_admin_role_id uuid;
  posting_user_role_id uuid;
  connect_only_role_id uuid;
  viewer_role_id uuid;
BEGIN
  -- Get feature IDs
  SELECT id INTO connect_accounts_id FROM features WHERE feature_key = 'connect_accounts';
  SELECT id INTO manage_connectors_id FROM features WHERE feature_key = 'manage_connectors';
  SELECT id INTO share_profiles_id FROM features WHERE feature_key = 'share_profiles';
  SELECT id INTO view_connectors_id FROM features WHERE feature_key = 'view_connectors';
  
  -- Get role IDs
  SELECT id INTO tenant_admin_role_id FROM roles WHERE role_key = 'tenant_admin' AND is_system_role = true;
  SELECT id INTO posting_user_role_id FROM roles WHERE role_key = 'posting_user' AND is_system_role = true;
  SELECT id INTO connect_only_role_id FROM roles WHERE role_key = 'connect_only' AND is_system_role = true;
  SELECT id INTO viewer_role_id FROM roles WHERE role_key = 'viewer' AND is_system_role = true;
  
  -- Tenant Admin gets all connector permissions
  IF tenant_admin_role_id IS NOT NULL THEN
    INSERT INTO role_features (role_id, feature_id, is_granted)
    VALUES 
      (tenant_admin_role_id, connect_accounts_id, true),
      (tenant_admin_role_id, manage_connectors_id, true),
      (tenant_admin_role_id, share_profiles_id, true),
      (tenant_admin_role_id, view_connectors_id, true)
    ON CONFLICT ON CONSTRAINT role_features_role_id_feature_id_key DO NOTHING;
  END IF;
  
  -- Posting User gets connect, share, and view permissions
  IF posting_user_role_id IS NOT NULL THEN
    INSERT INTO role_features (role_id, feature_id, is_granted)
    VALUES 
      (posting_user_role_id, connect_accounts_id, true),
      (posting_user_role_id, share_profiles_id, true),
      (posting_user_role_id, view_connectors_id, true)
    ON CONFLICT ON CONSTRAINT role_features_role_id_feature_id_key DO NOTHING;
  END IF;
  
  -- Connect Only gets connect and view permissions only
  IF connect_only_role_id IS NOT NULL THEN
    INSERT INTO role_features (role_id, feature_id, is_granted)
    VALUES 
      (connect_only_role_id, connect_accounts_id, true),
      (connect_only_role_id, view_connectors_id, true)
    ON CONFLICT ON CONSTRAINT role_features_role_id_feature_id_key DO NOTHING;
  END IF;
  
  -- Viewer gets view permission only
  IF viewer_role_id IS NOT NULL THEN
    INSERT INTO role_features (role_id, feature_id, is_granted)
    VALUES 
      (viewer_role_id, view_connectors_id, true)
    ON CONFLICT ON CONSTRAINT role_features_role_id_feature_id_key DO NOTHING;
  END IF;
END $$;
