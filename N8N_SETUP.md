# n8n AI Content Generation Setup Guide

This document describes how to configure n8n workflows for AI-powered social media post generation with klouter.ai using **direct Supabase database writes**.

## Overview

klouter.ai integrates with n8n using a **direct Supabase write architecture**. The application sends generation requests to n8n, and n8n writes results directly to the Supabase database using real-time subscriptions for instant user feedback.

**Supported Features:**
- **Single Post Generation**: Generate one post based on topics, tone, and context
- **Batch Post Generation**: Generate multiple posts for scheduling (up to 30 posts)
- **Real-time Updates**: Users see updates instantly via Supabase real-time subscriptions
- **Approval Workflow**: Posts can require manual approval before publishing

---

## Architecture Flow

### Direct Supabase Write Pattern

```
1. User Request → klouter.ai creates contentRequest (status: "pending")
2. klouter.ai → n8n Webhook (fire-and-forget with requestId, tenantId, userId, criteria)
3. klouter.ai → User (returns immediately with requestId)
4. User's frontend subscribes to Supabase real-time updates for that requestId
5. n8n processes in background → Generates content with AI
6. n8n → Supabase UPDATE content_requests (direct database write using service_role key)
7. Supabase → Frontend (real-time notification via subscription)
8. User sees generated content instantly
```

**Key Points:**
- ✅ klouter.ai does NOT wait for n8n response
- ✅ n8n writes directly to Supabase database (NO HTTP callback)
- ✅ Use Supabase node in n8n (NOT HTTP Request)
- ✅ Frontend receives instant real-time updates (NO polling)

---

## Required Environment Variables

Add these to your Replit project Secrets:

```bash
# Webhook URLs for triggering generation
N8N_WEBHOOK_GENERATE_SINGLE_POST=https://your-n8n-instance.com/webhook/generate-single-post
N8N_WEBHOOK_GENERATE_BATCH_POSTS=https://your-n8n-instance.com/webhook/generate-batch-posts

# Supabase Configuration
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Frontend Environment Variables (auto-populated from above)
VITE_SUPABASE_URL=${SUPABASE_URL}
VITE_SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY}
```

⚠️ **CRITICAL**: The `SUPABASE_SERVICE_ROLE_KEY` is required for n8n to bypass Row Level Security (RLS) policies and write directly to the database.

---

## Supabase Setup

### Row Level Security (RLS) Policies

The following RLS policies are already configured in `server/rls-policies.sql`:

**content_requests table:**
- SELECT: Users can only see their tenant's content requests
- INSERT: Users can only insert for their tenant
- UPDATE: Users can only update their tenant's requests
- DELETE: Users can only delete their tenant's requests

**post_approvals table:**
- SELECT: Users can only see their tenant's post approvals
- INSERT: Users can only insert for their tenant
- UPDATE: Users can only update their tenant's approvals
- DELETE: Users can only delete their tenant's approvals

**Important:** The `service_role` key bypasses RLS. This is the correct behavior for n8n to write on behalf of users.

### Apply RLS Policies

Run this command in your Replit console:

```bash
psql $DATABASE_URL -f server/rls-policies.sql
```

---

## n8n Workflow Configuration

### Step 1: Install Supabase Integration in n8n

1. In n8n, go to **Settings** → **Community Nodes**
2. Install `n8n-nodes-supabase` (if not already installed)
3. Create a new credential:
   - **Name**: klouter.ai Supabase
   - **Host**: Your `SUPABASE_URL`
   - **Service Role Secret**: Your `SUPABASE_SERVICE_ROLE_KEY`

### Step 2: Webhook Node Setup

**Settings:**
- **HTTP Method**: `POST`
- **Path**: `/webhook/generate-single-post` (or your preferred path)
- **Authentication**: None (or JWT if you prefer)
- **Response Mode**: Return when last node finishes
- **Response Data**: First Entry JSON

**Get your webhook URL from n8n:**
1. Click "Listen for test event" button
2. Copy the Test URL or Production URL shown
3. Use this as your `N8N_WEBHOOK_GENERATE_SINGLE_POST` or `N8N_WEBHOOK_GENERATE_BATCH_POSTS`

---

## Incoming Request Payload

### Single Post Generation

**Endpoint**: Your configured webhook URL  
**Method**: POST  
**Content-Type**: application/json

```json
{
  "requestId": "uuid-of-content-request",
  "tenantId": "tenant-uuid",
  "userId": "user-uuid",
  "criteria": {
    "topics": ["Product Launch", "Industry Trends"],
    "tone": "professional",
    "targetAudience": "Tech professionals",
    "additionalContext": "Focus on innovation and practical benefits"
  }
}
```

**Field Descriptions:**
- `requestId`: Unique ID for tracking this request (use this to update the database)
- `tenantId`: Tenant context for multi-tenancy
- `userId`: User who created the request
- `criteria.topics`: Array of topics to cover (user-provided)
- `criteria.tone`: professional | casual | friendly | authoritative | conversational
- `criteria.targetAudience`: Who the post is aimed at
- `criteria.additionalContext`: Extra instructions

### Batch Posts Generation

Same structure, but includes:

```json
{
  "requestId": "uuid-of-content-request",
  "tenantId": "tenant-uuid",
  "userId": "user-uuid",
  "postsCount": 5,
  "criteria": {
    "timeframe": "week",
    "topics": ["Product Updates", "Customer Success"],
    "tone": "professional",
    "targetAudience": "Business professionals",
    "additionalContext": "Keep posts under 280 characters"
  }
}
```

**Additional Fields:**
- `postsCount`: Number of posts to generate (1-30)
- `criteria.timeframe`: day | week | 2weeks | month

### Batch Scheduling with Specific Dates (Calendar Feature)

The Calendar page "Schedule Post" button allows batch scheduling for specific dates.

**Endpoint**: Your configured `N8N_WEBHOOK_GENERATE_BATCH_POSTS`  
**Method**: POST  
**Content-Type**: application/json

```json
{
  "requestType": "batch",
  "batchId": "batch-uuid",
  "totalRequests": 9,
  "requests": [
    {
      "requestId": "req-uuid-1",
      "scheduledFor": "2025-10-25T00:00:00.000Z",
      "tenantId": "tenant-uuid",
      "userId": "user-uuid",
      "criteria": {
        "scheduledFor": "2025-10-25T00:00:00.000Z",
        "topics": [],
        "tone": "professional",
        "targetAudience": "",
        "additionalContext": "",
        "userContext": {
          "companyName": "Acme Corp",
          "industry": "Technology",
          "companySize": "50-200",
          "description": "Enterprise software company..."
        }
      }
    },
    {
      "requestId": "req-uuid-2",
      "scheduledFor": "2025-10-27T00:00:00.000Z",
      "tenantId": "tenant-uuid",
      "userId": "user-uuid",
      "criteria": { /* same structure */ }
    }
    // ... more requests (up to 100+)
  ]
}
```

**Payload Structure:**
- `requestType`: Always "batch" for batch scheduling
- `batchId`: Unique UUID grouping all requests in this batch
- `totalRequests`: Total number of content requests to generate
- `requests[]`: Array of individual generation requests
  - Each request has its own `requestId` for independent tracking
  - `scheduledFor`: ISO 8601 timestamp for when this post should be published
  - All other fields same as single post generation

---

## Processing Batch Requests in n8n

### Recommended: Split in Batches Node

For optimal performance and error handling, use n8n's "Split in Batches" node to process requests in parallel batches.

**Why Use Split in Batches:**
- ✅ Prevents timeout on large batches (100+ posts)
- ✅ Better error handling (one failure doesn't stop all)
- ✅ Rate limit compliance (OpenAI, Claude, etc.)
- ✅ Progress tracking per batch

**Configuration:**

```
1. Webhook (receive batch payload)
   ↓
2. Extract Requests Array
   Expression: {{ $json.body.requests }}
   ↓
3. Split in Batches Node
   Batch Size: 10-15 items (recommended)
   Options: 
     - Reset: After workflow completes
     - Continue on Error: true
   ↓
4. Loop Node (processes each batch)
   ├─ For each request in batch:
   │  ├─ Generate AI content (OpenAI/Claude)
   │  ├─ Update Supabase (status: "processing")
   │  ├─ Generate media if needed
   │  └─ Update Supabase (status: "completed")
   └─ Return to Split in Batches
   ↓
5. All Batches Complete
   ↓
6. Send Notification (via notification system)
   "All 45 posts generated successfully"
```

**Split in Batches Settings:**
- **Batch Size**: 10-15 (optimal for AI generation)
  - Smaller batches (5-10): Better for rate limits, slower overall
  - Larger batches (15-25): Faster but may hit rate limits
- **Continue on Fail**: ✅ Enabled (don't stop entire batch on one error)
- **Reset**: "After workflow completes"

**Processing Each Request:**

For each request in the batch, you must:
1. Update its individual `content_requests` row (using `requestId`)
2. Set status to "processing" before starting
3. Generate unique content (don't duplicate across batch)
4. Update with "completed" or "failed" status
5. Include `scheduledFor` date in generated content

**Example Supabase Update Node (inside loop):**

```json
{
  "id": "{{ $item('0').$node['Split in Batches'].json.requestId }}",
  "status": "completed",
  "content_data": {
    "text": "{{ $('OpenAI').json.choices[0].message.content }}",
    "mediaUrls": [],
    "scheduledFor": "{{ $item('0').$node['Split in Batches'].json.scheduledFor }}"
  },
  "completed_at": "{{ new Date().toISOString() }}",
  "updated_at": "{{ new Date().toISOString() }}"
}
```

**Error Handling in Batch:**

```json
{
  "id": "{{ $item('0').$node['Split in Batches'].json.requestId }}",
  "status": "failed",
  "error_message": "{{ $error.message }}",
  "completed_at": "{{ new Date().toISOString() }}"
}
```

### Notification Integration

After batch completion, create a notification:

**Success Notification:**
```typescript
POST /api/notifications
{
  "tenantId": "{{ $('Webhook').json.body.requests[0].tenantId }}",
  "userId": "{{ $('Webhook').json.body.requests[0].userId }}",
  "type": "batch_completed",
  "title": "Batch Generation Complete",
  "message": "Successfully generated {{ $('Webhook').json.body.totalRequests }} posts",
  "metadata": {
    "batchId": "{{ $('Webhook').json.body.batchId }}",
    "successCount": {{ $('Webhook').json.body.totalRequests }},
    "failedCount": 0
  }
}
```

**Partial Success Notification:**
```typescript
{
  "type": "batch_partial",
  "title": "Batch Generation Completed with Errors",
  "message": "Generated 42 of 45 posts. 3 posts failed.",
  "metadata": {
    "batchId": "batch-uuid",
    "successCount": 42,
    "failedCount": 3
  }
}
```

---

## Supabase Update Configuration

### Required: Supabase Node (NOT HTTP Request)

Add a **Supabase** node at the end of your workflow to update the database.

**Node Configuration:**

**Operation**: Update
**Table**: `content_requests`
**Update Key**: `id`
**Update Key Value**: `{{ $('Webhook').json.body.requestId }}`

**Fields to Update (on successful completion):**

```json
{
  "status": "completed",
  "content_data": {
    "text": "{{ $('AI Generator').json.content }}",
    "mediaUrls": []
  },
  "completed_at": "{{ new Date().toISOString() }}",
  "updated_at": "{{ new Date().toISOString() }}"
}
```

**Fields to Update (on failure):**

```json
{
  "status": "failed",
  "error_message": "{{ $error.message }}",
  "error_details": {
    "code": "{{ $error.code }}",
    "stack": "{{ $error.stack }}"
  },
  "completed_at": "{{ new Date().toISOString() }}",
  "updated_at": "{{ new Date().toISOString() }}"
}
```

**Fields to Update (optional progress update):**

```json
{
  "status": "processing",
  "progress_detail": "Analyzing topics and generating outline...",
  "started_at": "{{ new Date().toISOString() }}",
  "updated_at": "{{ new Date().toISOString() }}"
}
```

---

## Workflow Structure

### Single Post Workflow

```
1. Webhook (receive request)
   ↓
2. Set Progress Status (Supabase UPDATE)
   status: "processing"
   progress_detail: "Starting generation..."
   ↓
3. Extract Topics & Context (Set node)
   ↓
4. Generate Post Content (OpenAI/Claude)
   ↓
5. Optional: Generate Image (DALL-E)
   ↓
6. Format Response (Set node)
   ↓
7. Supabase UPDATE (write result)
   status: "completed"
   content_data: { generated content }
```

### Batch Posts Workflow

```
1. Webhook (receive request)
   ↓
2. Set Progress Status (Supabase UPDATE)
   ↓
3. Extract Criteria (Set node)
   ↓
4. Loop: For each post (postsCount times)
   ├─ Generate unique content (OpenAI)
   ├─ Optional: Generate image
   ├─ Calculate scheduled date
   └─ Update progress (Supabase UPDATE)
   ↓
5. Combine Posts (Set node)
   ↓
6. Supabase UPDATE (write array of posts)
   status: "completed"
   content_data: [ array of posts ]
```

---

## Content Data Formats

### Single Post Success Format

```json
{
  "text": "The generated post content goes here...\n\nInclude multiple paragraphs, hashtags, and calls-to-action as appropriate.",
  "content": "Alternative field name for text content",
  "mediaUrls": ["https://url-to-generated-image.jpg"],
  "metadata": {
    "model": "gpt-4-turbo",
    "tokens": 245,
    "generatedAt": "2025-10-06T10:30:00Z"
  }
}
```

### Batch Posts Success Format

```json
[
  {
    "content": "First post content...",
    "text": "First post content (alternative field)",
    "mediaUrls": ["https://url-to-image-1.jpg"],
    "scheduledFor": "2025-10-07T10:00:00Z",
    "platform": "linkedin",
    "profileId": "profile-uuid-1"
  },
  {
    "content": "Second post content...",
    "mediaUrls": ["https://url-to-image-2.jpg"],
    "scheduledFor": "2025-10-08T10:00:00Z",
    "platform": "twitter",
    "profileId": "profile-uuid-2"
  }
]
```

---

## Status Lifecycle

```
pending → processing → completed
                    ↓
                  failed
```

**Status Values:**
- `pending`: Request created, waiting for n8n to start
- `processing`: n8n is actively generating content
- `completed`: Content generated successfully
- `failed`: Generation failed with error

---

## Security & Authentication

### Service Role Key Usage

**n8n uses the `service_role` key which bypasses RLS policies.**

This is the correct behavior because:
- n8n operates outside normal user session context
- n8n receives `tenantId` in webhook payload and writes it correctly
- Backend validates `tenantId` during initial request creation
- RLS policies protect against misconfigured client applications

**Security Notes:**
- ✅ RLS policies enforce tenant isolation for normal users
- ✅ `service_role` key must be kept secret and only used by trusted services (n8n, backend)
- ✅ n8n workflows must validate `tenantId` from webhook payload
- ✅ Frontend uses `anon` key which enforces RLS policies

---

## Testing Your Workflow

### Step 1: Test Webhook Reception

1. Set up your webhook in n8n
2. Click "Listen for test event"
3. Copy the webhook URL
4. Add it to Replit Secrets as `N8N_WEBHOOK_GENERATE_SINGLE_POST`
5. In klouter.ai, click "Generate with AI"
6. Check n8n execution logs to see if request was received

### Step 2: Test Database Write

1. Add Supabase node to your workflow
2. Configure with your `SUPABASE_SERVICE_ROLE_KEY`
3. Test UPDATE operation with status: "processing"
4. Check Supabase dashboard to verify row was updated
5. Verify frontend receives real-time update

### Step 3: Test End-to-End

1. Generate a single post in klouter.ai
2. Watch n8n execution logs
3. Verify Supabase row is updated with status: "completed"
4. Verify user sees generated content instantly (no page refresh)

### Step 4: Test Progress Updates (Optional)

1. Add multiple Supabase UPDATE nodes in your workflow
2. Set `status: "processing"` with different `progress_detail` values
3. Verify user sees real-time progress notifications

---

## Common Issues & Troubleshooting

### Issue: "Supabase connection failed" error

**Cause**: Invalid `SUPABASE_SERVICE_ROLE_KEY` or wrong Supabase URL  
**Fix**: Verify credentials in n8n Supabase credential configuration

### Issue: Database update returns "permission denied"

**Cause**: Using `anon` key instead of `service_role` key  
**Fix**: Ensure n8n uses `service_role` key which bypasses RLS

### Issue: Frontend doesn't receive real-time updates

**Possible Causes:**
1. Real-time not enabled on Supabase project
2. Wrong `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY`
3. Browser blocked WebSocket connection

**Debug Steps:**
1. Check Supabase dashboard → Database → Replication → Enable real-time
2. Verify frontend environment variables
3. Check browser console for WebSocket errors
4. Test Supabase connection with `supabase.channel().subscribe()`

### Issue: Content stays in "pending" forever

**Possible Causes:**
1. n8n workflow failed silently
2. Supabase UPDATE node not configured correctly
3. Wrong `requestId` used in UPDATE

**Debug Steps:**
1. Check n8n execution logs for errors
2. Verify Supabase UPDATE node uses correct `requestId`
3. Check Supabase dashboard to see if row exists
4. Verify `status` field is being updated

### Issue: User sees "Generation Timeout" after 3 minutes

**Cause**: n8n didn't update database or update failed  
**Fix**: 
1. Check n8n workflow has Supabase UPDATE node
2. Verify `service_role` key is correct
3. Check n8n execution logs for Supabase errors

---

## Database Schema Reference

### content_requests Table

```typescript
{
  id: uuid PRIMARY KEY,
  tenant_id: varchar NOT NULL REFERENCES tenants(id),
  user_id: text NOT NULL REFERENCES users(id),
  request_type: "single" | "batch",
  posts_count: integer,
  criteria_json: jsonb,
  status: "pending" | "processing" | "completed" | "failed",
  requested_at: timestamp,
  started_at: timestamp,
  completed_at: timestamp,
  content_data: jsonb,        // Stored result from n8n
  error_message: text,
  error_details: jsonb,
  batch_id: uuid,
  generated_post_ids: uuid[],
  progress_detail: text,      // Latest progress message
  created_at: timestamp DEFAULT now(),
  updated_at: timestamp DEFAULT now()
}
```

### post_approvals Table (for manual approval workflow)

```typescript
{
  id: uuid PRIMARY KEY,
  tenant_id: varchar NOT NULL REFERENCES tenants(id),
  user_id: text NOT NULL REFERENCES users(id),
  content: text NOT NULL,
  media_urls: text[],
  profile_id: uuid REFERENCES social_profiles(id),
  platform: text,
  scheduled_for: timestamp,
  approval_status: "pending_approval" | "approved" | "rejected",
  content_request_id: uuid REFERENCES content_requests(id),
  approver_id: text REFERENCES users(id),
  approved_at: timestamp,
  rejection_reason: text,
  batch_id: varchar,
  created_at: timestamp DEFAULT now(),
  updated_at: timestamp DEFAULT now()
}
```

---

## Approval Workflow Integration

### Auto-Approve vs Manual Approval

Tenants can configure whether AI-generated posts require approval:

**Setting Location**: Settings page → "Require approval for AI-generated posts"

**Behavior:**
- ✅ **Auto-Approve** (default): Posts are created directly in `posts` table with `approval_status: "approved"`
- ⏸️ **Manual Approval**: Posts are created in `post_approvals` table with `approval_status: "pending_approval"`

### How It Works

1. n8n writes `content_data` to `content_requests` table
2. Frontend receives real-time update via Supabase subscription
3. Frontend calls `/api/posts/create-from-request/:requestId` endpoint
4. Backend checks tenant's `autoApproveAIPosts` setting:
   - **If TRUE**: Creates posts directly in `posts` table
   - **If FALSE**: Creates entries in `post_approvals` table
5. User sees posts in Calendar (auto-approve) or Approval Queue (manual)

### Approval Queue Actions

When manual approval is enabled:
1. Generated posts appear in Approval Queue
2. User can review each post
3. Actions available:
   - ✅ **Approve** → Moves to `posts` table, sets `approval_status: "approved"`
   - ❌ **Reject** → Sets `approval_status: "rejected"`, stores reason
   - ✏️ **Edit** → Updates content/media/schedule, keeps `approval_status: "pending_approval"`
   - 🗑️ **Delete** → Removes from approval queue

---

## Best Practices

### 1. Always Write to Database Directly
- Use Supabase node, NOT HTTP Request callback
- Use `service_role` key for bypassing RLS
- Always include `updated_at` timestamp

### 2. Handle Errors Gracefully
- Catch all errors in n8n workflow
- Always update database even on failure
- Set `status: "failed"` with detailed error message

### 3. Provide Progress Updates
- Update `status: "processing"` at workflow start
- Update `progress_detail` at key stages
- Users see real-time feedback via subscriptions

### 4. Validate Input Data
- Check `requestId` exists
- Validate `tenantId` and `userId`
- Ensure `criteria` has required fields

### 5. Optimize for Speed
- Use faster models (gpt-3.5-turbo) when possible
- Cache common contexts
- Parallelize image generation if possible

---

## Support & Resources

- **n8n Documentation**: https://docs.n8n.io/
- **Supabase Documentation**: https://supabase.com/docs
- **OpenAI API Docs**: https://platform.openai.com/docs
- **klouter.ai Issues**: Check Replit console logs for errors
- **Debug Mode**: Check n8n execution logs for detailed request/response data

---

## Quick Checklist

Before going live, verify:

- [ ] `N8N_WEBHOOK_GENERATE_SINGLE_POST` configured
- [ ] `N8N_WEBHOOK_GENERATE_BATCH_POSTS` configured  
- [ ] `SUPABASE_URL` configured
- [ ] `SUPABASE_ANON_KEY` configured
- [ ] `SUPABASE_SERVICE_ROLE_KEY` configured
- [ ] `VITE_SUPABASE_URL` configured
- [ ] `VITE_SUPABASE_ANON_KEY` configured
- [ ] RLS policies applied (`psql $DATABASE_URL -f server/rls-policies.sql`)
- [ ] n8n Supabase credential created with `service_role` key
- [ ] n8n webhook receives test requests
- [ ] Supabase UPDATE node configured (NOT HTTP Request)
- [ ] Real-time enabled on Supabase project
- [ ] Test single post generation end-to-end
- [ ] Test batch post generation end-to-end
- [ ] Error handling tested (Supabase failures, missing fields)
- [ ] Real-time updates work in frontend
- [ ] Approval workflow configured if needed

---

**Last Updated**: October 2025  
**Version**: 3.0 (Direct Supabase Write Architecture)
