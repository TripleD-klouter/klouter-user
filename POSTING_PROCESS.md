# Klouter.ai Posting Process Documentation

This document outlines how posts are created, scheduled, and approved in klouter.ai, including the complete workflow with the approval system and N8n integration.

---

## Table of Contents
1. [Single Posts Flow](#single-posts-flow)
2. [Bulk/Batch Posting Flow](#bulkbatch-posting-flow)
3. [Approval Process](#approval-process)
4. [Content Requests Table Deep Dive](#content-requests-table-deep-dive)
5. [N8n Integration](#n8n-integration)

---

## Single Posts Flow

### Overview
Single posts are created directly by users without AI generation. They can be published immediately or scheduled for later.

### API Endpoint
- **POST /api/posts** - Create a single post for one or more profiles

### Request Body
```json
{
  "content": "Post content text",
  "profileIds": ["profile-uuid-1", "profile-uuid-2"],
  "scheduledFor": "2025-01-20T10:00:00Z",  // Optional - omit for draft
  "mediaUrls": ["https://storage.example.com/image.jpg"],  // Optional
  "clientRequestId": "unique-request-id"  // Required for idempotency
}
```

### Tables Written To (in order)
1. **posts** - One post per profile, all grouped with same `batchId`
   - Fields set: `tenantId`, `userId`, `content`, `profileId`, `platform`, `batchId`, `status`, `scheduledFor`, `clientRequestId`
   - Status: `"draft"` if not scheduled, `"scheduled"` if `scheduledFor` is provided
   - `approvalStatus`: `"approved"` (direct posts skip approval unless overridden)

### Response
```json
{
  "success": true,
  "batchId": "batch-uuid",
  "posts": [
    {
      "id": "post-id",
      "tenantId": "tenant-id",
      "userId": "user-id",
      "content": "...",
      "profileId": "profile-uuid-1",
      "platform": "linkedin",
      "status": "draft",
      "approvalStatus": "approved",
      "clientRequestId": "unique-request-id-profile-uuid-1"
    }
  ]
}
```

### Key Features
- **Idempotency**: If you send the same `clientRequestId`, you get the existing posts back instead of creating duplicates
- **Batch Grouping**: All posts created together share a `batchId` for tracking
- **Profile-Specific**: Creates one post per profile (one-post-per-profile architecture)
- **Immediate/Scheduled**: Can be published right away or scheduled for future date/time

---

## Bulk/Batch Posting Flow

### Overview
Bulk posting is used for AI-generated content. Users select dates and number of posts per date. The system creates `content_requests` entries which N8n processes asynchronously.

### API Endpoint
- **POST /api/posts/schedule-batch** - Schedule batch posts with calendar dates

### Request Body
```json
{
  "dates": ["2025-01-20", "2025-01-21", "2025-01-22"],
  "postsPerDate": 2
}
```

### Tables Written To (in order)
1. **contentRequests** - One entry per post to generate
   - Created with `status: "pending"`
   - `requestType`: `"scheduled"`
   - `batchId`: Shared UUID across all requests in the batch
   - `criteriaJson`: Contains scheduling info, brand context, and tenant metadata
   - Fields: `tenantId`, `userId`, `batchId`, `status`, `criteriaJson`, `requestedAt`

### N8n Webhook Flow
1. Backend calls N8n webhook asynchronously (fire-and-forget)
2. N8n receives payload with all `contentRequests` for batch
3. N8n processes using "Split in Batches" node (10-25 items recommended)
4. For each request, N8n generates AI content
5. N8n updates each `contentRequest` record with:
   - `status`: "processing" → "completed"/"failed"
   - `startedAt`: timestamp when N8n started
   - `completedAt`: timestamp when finished
   - `contentData`: generated post content
   - `generatedPostIds`: if auto-approved, array of post IDs

### Response (Immediate)
```json
{
  "batchId": "batch-uuid",
  "totalRequests": 6,
  "requestIds": ["req-1", "req-2", ...],
  "status": "pending",
  "message": "Batch scheduling request submitted. You'll receive notifications as posts are generated."
}
```

### Key Features
- **Async Processing**: Returns immediately; N8n processes in background
- **Status Tracking**: Frontend polls `/api/ai/requests/:requestId` to track progress
- **Batch Grouping**: All requests share `batchId` for correlation
- **Real-time Notifications**: Users get notified via notifications table when batches complete

---

## Approval Process

### Control: Tenant Setting

The `tenants.autoApproveAIPosts` boolean controls the entire flow:

```typescript
tenants.autoApproveAIPosts = true   // Default: Skip approval, create posts directly
tenants.autoApproveAIPosts = false  // Require manual approval in postApprovals table
```

### When autoApproveAIPosts = TRUE (Default)

**Flow:**
1. N8n generates content
2. Post created directly in `posts` table with `approvalStatus: "approved"`
3. Post is ready to publish immediately
4. No `postApprovals` entries created

**Tables Involved:**
- `contentRequests` (status: pending → processing → completed)
- `posts` (direct creation with approvalStatus: approved)

---

### When autoApproveAIPosts = FALSE

**Flow:**
1. N8n generates content
2. Entry created in `postApprovals` table with `approvalStatus: "pending_approval"`
3. Post NOT created in `posts` table yet
4. User must manually approve or reject
5. On approval: post created in `posts` table
6. On rejection: approval deleted, no post created

**Order of Table Writes:**

| Step | Table | Status | Action |
|------|-------|--------|--------|
| 1 | `contentRequests` | pending | Request created before N8n processes |
| 2 | `contentRequests` | processing | N8n updates when it starts |
| 3 | `postApprovals` | pending_approval | Post staging entry created by N8n webhook |
| 4 | `postApprovals` | approved/rejected | User approves or rejects |
| 5 | `posts` | draft/scheduled | Created ONLY if user approved (step 4) |
| 5 | `contentRequests` | completed | Final status from N8n |

### Post Approval Endpoints

#### Get Approvals Awaiting Action
```
GET /api/post-approvals?status=pending_approval
```

#### Approve a Post
```
PATCH /api/post-approvals/:id/approve

Response:
{
  "success": true,
  "post": { /* newly created post in posts table */ },
  "message": "Post approved and created successfully"
}
```

Creates post in `posts` table with:
- Status: `"draft"` or `"scheduled"` (depends on `scheduledFor`)
- `approvalStatus`: `"approved"`
- All content from `postApprovals` record

#### Reject a Post
```
PATCH /api/post-approvals/:id/reject
{
  "reason": "Content doesn't match brand guidelines"
}
```

Updates `postApprovals` with:
- `approvalStatus`: `"rejected"`
- `rejectionReason`: user's explanation
- **NO post created** in `posts` table

#### Edit Before Approval
```
PATCH /api/post-approvals/:id
{
  "content": "Modified content",
  "mediaUrls": [...],
  "scheduledFor": "2025-01-20T10:00:00Z"
}
```

Updates `postApprovals` and resets `approvalStatus` to `"pending_approval"`

#### Delete Unapproved Post
```
DELETE /api/post-approvals/:id
```

Deletes the approval staging entry

---

## Content Requests Table Deep Dive

### Purpose
Tracks ALL AI generation requests, whether batch or single. This is the primary interface between klouter.ai and N8n.

### Schema
```typescript
contentRequests {
  id: uuid (PRIMARY KEY)
  tenantId: varchar (FOREIGN KEY → tenants)
  userId: text (FOREIGN KEY → users)
  
  // Request Type
  requestType: "single" | "batch"
  postsCount: integer (1 for single, variable for batch)
  
  // Request Details
  criteriaJson: jsonb (contains prompt, tone, topics, scheduling info, brand context)
  batchId: uuid (groups related requests together)
  
  // Processing Status
  status: "pending" | "processing" | "completed" | "failed" | "approved" | "rejected"
  
  // Timestamps
  requestedAt: timestamp (when user created request)
  startedAt: timestamp (when N8n started processing)
  completedAt: timestamp (when N8n finished or failed)
  generatedAt: timestamp (legacy - kept for backward compatibility)
  
  // Results
  contentData: jsonb (generated content object from N8n)
  generatedPostIds: uuid[] (array of post IDs if auto-approved)
  
  // Error Handling
  errorMessage: text (human-readable error)
  errorDetails: jsonb (detailed error payload from N8n)
  
  // UI Support
  progressDetail: text (optional progress message)
  externalServiceId: text (N8n execution ID for tracking)
  
  // Metadata
  createdAt: timestamp
  updatedAt: timestamp
}
```

### Status Values and Lifecycle

| Status | Meaning | Set By | Next State |
|--------|---------|--------|-----------|
| `pending` | User submitted request, awaiting N8n | Backend | `processing` |
| `processing` | N8n is generating content | N8n webhook | `completed` or `failed` |
| `completed` | Content generated successfully | N8n webhook | (terminal) |
| `failed` | N8n encountered an error | N8n webhook | (terminal) |
| `approved` | User approved the generated content | User action | (terminal) |
| `rejected` | User rejected the generated content | User action | (terminal) |

### CriteriaJson Structure
```json
{
  "topics": ["AI", "automation"],
  "tone": "professional",
  "targetAudience": "B2B tech leaders",
  "additionalContext": "Focus on benefits",
  "scheduledFor": "2025-01-20T10:00:00Z",
  "userContext": {
    "companyName": "TechCorp",
    "industry": "SaaS",
    "companySize": "50-100",
    "description": "AI automation platform"
  }
}
```

### Key Relationships

```
contentRequests
  ├── tenantId ──→ tenants
  ├── userId ──→ users
  ├── batchId (groups multiple requests)
  └── generatedPostIds[] ──→ posts (if auto-approved)

postApprovals
  └── contentRequestId ──→ contentRequests (nullable)

posts
  └── contentRequestId ──→ contentRequests (nullable, for AI-generated posts)
```

---

## N8n Integration

### Webhook Endpoints

#### Single Post Generation
- **Endpoint**: `POST /api/ai/generate-post`
- **N8n Webhook**: `N8N_WEBHOOK_GENERATE_SINGLE_POSTS`
- **Trigger**: User requests AI generation for one post

#### Batch Post Generation
- **Endpoint**: `POST /api/posts/schedule-batch`
- **N8n Webhook**: `N8N_WEBHOOK_GENERATE_BATCH_POSTS`
- **Trigger**: User schedules batch posts via calendar

### N8n Workflow: Expected Behavior

**Input from Klouter:**
```json
{
  "batchId": "uuid",
  "requestIds": ["req-1", "req-2", ...],
  "totalRequests": 6,
  "criteriaArray": [
    {
      "requestId": "req-1",
      "criteria": { /* criteriaJson */ },
      "scheduledFor": "2025-01-20T10:00:00Z"
    }
  ]
}
```

**N8n Processing Steps:**

1. **Split in Batches Node** (recommended 10-25 items)
   - Process contentRequests in parallel batches
   - For each request: `requestId`, `criteria`, `scheduledFor`

2. **Generate Content** (LLM API call)
   - Use brand profile and criteria
   - Generate post content

3. **Check Auto-Approve Setting**
   - Query `tenants.autoApproveAIPosts`
   - If TRUE: Create post directly
   - If FALSE: Create postApprovals entry

4. **Update ContentRequest Status**
   - Set `status: "processing"` when starting
   - Set `status: "completed"` on success
   - Set `status: "failed"` with error details on failure

5. **Create Posts/Approvals**
   - **If autoApproveAIPosts = TRUE**: Insert into `posts` table directly
   - **If autoApproveAIPosts = FALSE**: Insert into `postApprovals` table

6. **Webhook Callback** (to update UI)
   - Send status update back to `/api/webhooks/n8n`
   - Include requestId, status, generatedContent, errors

### Environmental Variables Required
```bash
N8N_WEBHOOK_GENERATE_SINGLE_POSTS=https://n8n.example.com/webhook/single
N8N_WEBHOOK_GENERATE_BATCH_POSTS=https://n8n.example.com/webhook/batch
```

### Error Handling

If N8n fails or webhook is not configured:

**With N8n Configured:**
- `contentRequests.status` → `"failed"`
- `contentRequests.errorMessage` → human-readable error
- `contentRequests.errorDetails` → full error payload
- User receives notification with error details

**Without N8n Configured:**
- Requests created with `status: "pending"` indefinitely
- User receives warning notification

---

## API Endpoints Summary

### Single Post Creation
```
POST /api/posts
Request: { content, profileIds, scheduledFor, mediaUrls, clientRequestId }
Tables: posts (one per profile)
```

### Batch Scheduling
```
POST /api/posts/schedule-batch
Request: { dates, postsPerDate }
Tables: contentRequests (one per post to generate)
```

### Get Pending Approvals
```
GET /api/post-approvals?status=pending_approval
Response: Array of postApprovals awaiting user action
```

### Approve Post
```
PATCH /api/post-approvals/:id/approve
Tables: postApprovals (updated), posts (created)
```

### Reject Post
```
PATCH /api/post-approvals/:id/reject
Request: { reason }
Tables: postApprovals (updated), NO posts created
```

### Track Request Progress
```
GET /api/ai/requests/:requestId
Response: Single contentRequest with status and progress
```

### Get All Requests
```
GET /api/ai/requests
Response: Array of all contentRequests for tenant
```

---

## Example Scenarios

### Scenario 1: Single Post, Auto-Approval ON

1. User submits single post via POST /api/posts
2. Post created in `posts` table immediately with `status: "scheduled"` or `"draft"`
3. If scheduled, scheduler processes it at the specified time
4. No `postApprovals` involvement

### Scenario 2: Batch Posts, Auto-Approval OFF

1. User schedules batch: 3 dates × 2 posts = 6 `contentRequests` created
2. Each `contentRequest` has `status: "pending"`
3. N8n receives batch payload, processes all 6 requests
4. For each request:
   - Updates `contentRequests.status` → "processing"
   - Generates content
   - Creates entry in `postApprovals` with `approvalStatus: "pending_approval"`
   - Updates `contentRequests.status` → "completed"
5. User sees 6 items in approvals queue
6. User approves 5, rejects 1
7. For approved requests: 5 posts created in `posts` table
8. For rejected request: entry deleted, no post created

### Scenario 3: Single AI Post, Auto-Approval ON

1. User calls POST /api/ai/generate-post
2. `contentRequest` created with `status: "pending"`
3. N8n processes request
4. Directly creates `post` in `posts` table with `approvalStatus: "approved"`
5. Post is immediately schedulable/publishable
6. `contentRequest.status` → "completed"
7. User gets notification: "Post ready to publish"

---

## Important Notes

- **One Post Per Profile**: Each profile gets its own post record (no multi-profile posts in one row)
- **Batch IDs**: Group related posts together for tracking and bulk operations
- **Idempotency**: Single posts use `clientRequestId` to prevent duplicates
- **Approval Toggle**: `tenants.autoApproveAIPosts` is the master switch for approval workflow
- **N8n Updates**: Always include both table updates AND notifications to keep UI in sync
- **Tenant Isolation**: All queries filter by `tenantId` to ensure multi-tenant data safety
