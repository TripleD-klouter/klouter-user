# Social Media Scheduler Database Integration Guide

This guide explains how your main social media application should integrate with the enhanced `posts` table that now supports both immediate publishing and scheduled posting via the Social Media Scheduler service.

## Enhanced Posts Table Structure

The `posts` table has been enhanced with scheduler fields while maintaining full backward compatibility with your existing application.

### Core Fields (Existing)
```sql
-- Your existing fields remain unchanged
id                  VARCHAR PRIMARY KEY DEFAULT gen_random_uuid()
tenant_id           VARCHAR NOT NULL              -- Multi-tenant isolation
user_id             TEXT NOT NULL                 -- User who created the post
content             TEXT NOT NULL                 -- Post content
media_urls          TEXT[] DEFAULT '{}'           -- Array of media URLs
platforms           TEXT[] NOT NULL               -- ["linkedin", "x", "facebook", "instagram"]
social_account_ids  TEXT[] NOT NULL               -- UUIDs of connected social accounts
status              TEXT NOT NULL DEFAULT 'draft' -- See status flow below
scheduled_for       TIMESTAMPTZ                   -- NULL = immediate, datetime = scheduled
published_at        TIMESTAMPTZ                   -- When actually published
engagement          TEXT                          -- JSON engagement metrics
post_results        TEXT                          -- JSON platform-specific results  
created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
```

### New Scheduler Fields
```sql
-- New fields added by scheduler service
processing_attempts INTEGER DEFAULT 0             -- Retry count
max_attempts        INTEGER DEFAULT 5             -- Max retries allowed
next_attempt_at     TIMESTAMPTZ                  -- When to retry failed posts
processing_until    TIMESTAMPTZ                  -- Lock timeout for processing
agent_id            TEXT                         -- Which scheduler agent is processing
last_error          TEXT                         -- Last error message
error_type          TEXT                         -- Categorized error type
user_timezone       TEXT DEFAULT 'UTC'           -- User's timezone for scheduling
client_request_id   TEXT                         -- Idempotency key
```

## Integration Patterns

### 1. Creating Immediate Posts (Existing Pattern)
Your application continues to work exactly as before:

```typescript
// Immediate publishing (existing code unchanged)
const immediatePost = await supabase
  .from('posts')
  .insert({
    tenant_id: user.tenant_id,
    user_id: user.id,
    content: "Hello world!",
    platforms: ['linkedin', 'x'],
    social_account_ids: [linkedInAccountId, xAccountId],
    status: 'draft', // Will be processed immediately by scheduler
    // scheduled_for: NULL (immediate processing)
  });
```

### 2. Creating Scheduled Posts (New Pattern)
```typescript
// Scheduled publishing (new functionality)
const scheduledPost = await supabase
  .from('posts')
  .insert({
    tenant_id: user.tenant_id,
    user_id: user.id,
    content: "This will post tomorrow at 9am",
    platforms: ['linkedin', 'facebook'],
    social_account_ids: [linkedInAccountId, facebookAccountId],
    status: 'scheduled', 
    scheduled_for: '2024-01-15T09:00:00Z', // UTC timestamp
    user_timezone: 'America/New_York', // User's timezone for reference
    client_request_id: generateIdempotencyKey(content, platforms) // Prevent duplicates
  });
```

### 3. Idempotent Post Creation (Recommended)
Use `client_request_id` to prevent duplicate posts:

```typescript
// Generate deterministic ID for idempotency
function generateIdempotencyKey(content: string, platforms: string[]): string {
  const data = JSON.stringify({ content, platforms, timestamp: Math.floor(Date.now() / 60000) });
  return crypto.createHash('sha256').update(data).digest('hex').substring(0, 16);
}

const post = await supabase
  .from('posts')
  .insert({
    // ... other fields
    client_request_id: generateIdempotencyKey(content, platforms)
  });
```

## Post Status Flow

### Status Transitions
```
draft → [scheduler] → processing → published ✅
                               → failed ❌ → retrying → processing → published ✅
                                                    → failed (max attempts) ❌

scheduled → [scheduler when time comes] → processing → published ✅
                                                   → failed ❌ → retrying → ...
```

### Status Meanings
- **`draft`**: Ready for immediate processing by scheduler
- **`scheduled`**: Will be processed at `scheduled_for` time
- **`processing`**: Currently being published by scheduler agent
- **`published`**: Successfully published to all platforms
- **`failed`**: Failed after max retry attempts
- **`retrying`**: Failed but will be retried
- **`cancelled`**: Manually cancelled by user

## Querying Posts

### Get User's Posts
```typescript
const userPosts = await supabase
  .from('posts')
  .select('*')
  .eq('tenant_id', user.tenant_id)
  .eq('user_id', user.id)
  .order('created_at', { ascending: false });
```

### Get Scheduled Posts Only
```typescript
const scheduledPosts = await supabase
  .from('posts')
  .select('*')
  .eq('tenant_id', user.tenant_id)
  .eq('status', 'scheduled')
  .gte('scheduled_for', new Date().toISOString())
  .order('scheduled_for', { ascending: true });
```

### Get Failed Posts with Error Details
```typescript
const failedPosts = await supabase
  .from('posts')
  .select('*, last_error, error_type, processing_attempts')
  .eq('tenant_id', user.tenant_id)
  .eq('status', 'failed')
  .order('updated_at', { ascending: false });
```

## Multi-Platform Results

When a post is published, check the `post_results` field for platform-specific data:

```typescript
const publishedPost = await supabase
  .from('posts')
  .select('post_results')
  .eq('id', postId)
  .single();

const results = JSON.parse(publishedPost.post_results || '{}');

// Example results structure:
{
  "linkedin": {
    "id": "linkedin_12345",
    "url": "https://linkedin.com/post/12345",
    "publishedAt": "2024-01-15T09:00:00Z"
  },
  "x": {
    "id": "x_67890", 
    "url": "https://x.com/post/67890",
    "publishedAt": "2024-01-15T09:00:00Z"
  },
  "facebook": {
    "error": "Rate limit exceeded",
    "errorAt": "2024-01-15T09:00:00Z"
  }
}
```

## Error Handling

### Retry Failed Posts
```typescript
// Update a failed post to retry
await supabase
  .from('posts')
  .update({ 
    status: 'draft', // Will be picked up by scheduler
    processing_attempts: 0 // Reset retry count
  })
  .eq('id', postId)
  .eq('status', 'failed');
```

### Cancel Scheduled Posts
```typescript
// Cancel a scheduled post
await supabase
  .from('posts')
  .update({ status: 'cancelled' })
  .eq('id', postId)
  .eq('status', 'scheduled');
```

## Social Accounts Integration

The scheduler retrieves social media tokens from your existing `social_accounts` table:

```sql
-- Your social_accounts table should have:
CREATE TABLE social_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  tenant_id UUID NOT NULL, 
  platform TEXT NOT NULL, -- 'linkedin', 'x', 'facebook', 'instagram'
  account_name TEXT,
  access_token TEXT NOT NULL, -- Platform API token
  refresh_token TEXT,
  expires_at TIMESTAMPTZ,
  is_connected BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Tenant Configuration

### Scheduler Activation
The scheduler only processes posts for tenants listed in the `SCHEDULER_TENANT_IDS` environment variable:

```bash
# Enable scheduler for specific tenants
SCHEDULER_TENANT_IDS=tenant-uuid-1,tenant-uuid-2,tenant-uuid-3

# Or let scheduler discover tenants with scheduled posts automatically
# (requires Supabase configuration)
```

### Performance Considerations

1. **Indexes**: The scheduler adds performance indexes automatically via `POSTS_TABLE_INTEGRATION.md`
2. **Batch Size**: Scheduler processes up to 10 posts per tenant per 15-minute cycle
3. **Row Level Security**: Enable RLS for multi-tenant isolation
4. **Monitoring**: Use the admin interface at `/admin` to monitor scheduler performance

## Migration Notes

### Existing Applications
- ✅ **No breaking changes** - All existing code continues to work
- ✅ **Backward compatible** - New fields have sensible defaults
- ✅ **Gradual rollout** - Add scheduling features incrementally

### Required Steps
1. Run the SQL in `POSTS_TABLE_INTEGRATION.md` to add new fields and indexes
2. Configure `SCHEDULER_TENANT_IDS` environment variable
3. Deploy the scheduler service alongside your main application
4. Update your UI to support scheduled posting (optional)

## Example Integration

```typescript
// Complete example: Create a scheduled social media post
async function createScheduledPost({
  content,
  platforms,
  scheduledFor,
  userTimezone,
  tenantId,
  userId,
  socialAccountIds
}: {
  content: string;
  platforms: string[];
  scheduledFor: Date;
  userTimezone: string;
  tenantId: string;
  userId: string;
  socialAccountIds: string[];
}) {
  // Generate idempotency key
  const clientRequestId = crypto
    .createHash('sha256')
    .update(JSON.stringify({ content, platforms, userId, timestamp: Math.floor(scheduledFor.getTime() / 60000) }))
    .digest('hex')
    .substring(0, 16);

  const post = await supabase
    .from('posts')
    .insert({
      tenant_id: tenantId,
      user_id: userId,
      content,
      platforms,
      social_account_ids: socialAccountIds,
      status: 'scheduled',
      scheduled_for: scheduledFor.toISOString(),
      user_timezone: userTimezone,
      client_request_id: clientRequestId,
      max_attempts: 5 // Allow up to 5 retry attempts
    })
    .select()
    .single();

  return post;
}
```

This integration maintains full compatibility with your existing application while adding powerful scheduling capabilities managed by the dedicated scheduler service.