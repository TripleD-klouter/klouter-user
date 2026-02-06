# klouter.ai - Multi-Platform Social Media Management

## Overview
klouter.ai is a comprehensive social media management platform designed to help businesses manage social media accounts across LinkedIn, X (Twitter), Instagram, and Facebook from a single interface. It provides advanced scheduling, analytics, team collaboration, and billing management. The platform aims to enhance user engagement and provide actionable insights for businesses through efficient social media presence management, content optimization, and performance tracking.

## User Preferences
- Preferred communication style: Simple, everyday language.
- Database: Always use Supabase (external) - never use Replit's internal PostgreSQL database.

## System Architecture

### UI/UX Design Decisions
- **Framework**: React with TypeScript (Vite)
- **UI**: Radix UI components with shadcn/ui design system, Tailwind CSS
- **Theme**: Dark mode primary with optional light mode
- **Color Palette**: Modern blue primary with dark mode focus.
- **Typography**: Inter font family, JetBrains Mono for technical data.
- **Layout**: Collapsible sidebar navigation, mobile-first, adaptive layouts, Material Design patterns.

### Technical Implementations
- **Backend**: Express.js with TypeScript, RESTful endpoints.
- **State Management**: TanStack Query
- **Routing**: Wouter
- **Database**: PostgreSQL with Drizzle ORM.
- **Authentication**: Clerk SDK for user and session management, JWT for API security.
- **Authorization**: Role-based (tier-based) and resource ownership validation.
- **Multi-Tenant Social Architecture**: Connector-based system for managing and sharing social accounts across teams, with OAuth abstraction.
- **Batch-Based Posts Architecture**: Supports granular scheduling and status tracking for posts, allowing one post per social profile within a batch.
- **AI Content Generation**: Asynchronous content generation via n8n webhooks with status tracking.
- **Agentic AI Learning System**: Tracks post performance (engagement, reach) to provide insights and improve AI content generation, with anonymized cross-tenant learning.
- **Brand Profile System**: Comprehensive brand profile management, including automated website analysis using Firecrawl for extracting brand voice, tone, and audience.
- **GDPR-Compliant Account Management**: Features for data export, multi-stage account deletion, and Clerk organization management.
- **Real-Time Notification System**: Supabase-powered notifications for user alerts and system events, with strict tenant and user isolation.
- **Batch Post Scheduling System**: Calendar-based scheduling with presets, enabling creation of multiple content requests grouped by a `batchId`.
- **Approval Workflow**: Posts can require approval based on tenant settings before being published.

### Database Schema Highlights
- **Core Entities**: Users (company profiles), Social Accounts, Posts, Subscriptions, Brand Profiles, Notifications, Content Requests.
- **Multi-Tenant Social**: `social_connectors`, `social_profiles`, `tenant_social_profiles`.
- **AI Learning**: `posts` table includes performance metrics; `tenants` table has `shareDataForAILearning` opt-in; `postPerformanceMetrics` for benchmarks.
- **Brand Profiles**: Stores website URL, brand voice, tone, target audience, and other marketing contexts.
- **Notifications**: Stores alerts with `tenantId`, `userId`, type, title, message, and status.
- **Content Requests**: Tracks AI content generation status, progress, and associates requests with `batchId`.

## External Dependencies

### Authentication
- **Clerk**: User authentication, session management, user profiles, and JWT verification.

### Payment Processing
- **Stripe via Replit Connector**: Subscription billing, automatic data synchronization, and webhook handling.

### Database & Storage
- **Supabase**: PostgreSQL database hosting and real-time features for notifications.
- **Drizzle ORM**: Type-safe database operations.

### Social Media APIs
- **LinkedIn API**: Content publishing and profile management.
- **X (Twitter) API**: Content publishing and profile management.
- **Instagram API**: Content publishing and profile management.
- **Facebook API**: Content publishing and page management.

### AI & Content Analysis
- **Firecrawl**: Website scraping and AI-powered content extraction for brand profile analysis.

### N8N Workflow Integration

The platform uses N8N workflows for AI-powered content generation. There are two distinct workflows with different purposes and data flows.

#### Environment Variables
- `N8N_WEBHOOK_GENERATE_SINGLE_POST`: Webhook URL for single post generation
- `N8N_WEBHOOK_GENERATE_BATCH_POSTS`: Webhook URL for batch post scheduling

---

#### Single Post Generation (`/api/ai/generate-post`)

**Purpose**: Generate one AI post immediately for user review.

**Trigger**: User clicks "Generate Post" in the UI.

**Payload sent to N8N**:
```json
{
  "requestId": "uuid",
  "tenantId": "uuid",
  "userId": "uuid",
  "criteria": {
    "topics": ["topic1", "topic2"],
    "tone": "professional",
    "targetAudience": "description",
    "additionalContext": "optional context",
    "brandProfile": {
      "brandVoiceSummary": "Brief summary of brand voice",
      "toneTraits": ["authoritative", "playful", "professional"],
      "brandKeywords": ["innovation", "quality"],
      "brandExamples": ["Example phrase 1", "Example phrase 2"],
      "industries": ["SaaS", "Technology"],
      "topics": ["AI", "automation"],
      "targetAudience": "B2B decision makers",
      "communicationGoals": ["awareness", "leads"],
      "additionalContext": "Additional brand context",
      "websiteUrl": "https://example.com"
    },
    "userContext": {
      "companyName": "Company",
      "industry": "Technology",
      "companySize": "50-100",
      "description": "Company description"
    }
  }
}
```

**Note**: The `brandProfile` object is automatically populated from the tenant's Brand Profile settings. If no brand profile exists, `brandProfile` will be `null`. N8N workflows should use this data to generate contextually relevant content.

**Flow**:
1. Frontend calls `/api/ai/generate-post`
2. Backend creates a `contentRequest` record with `requestType: "single"` and `status: "pending"`
3. Backend calls N8N webhook (fire-and-forget) and updates status to `"processing"`
4. N8N generates content and writes directly to `contentRequests.contentData` in database
5. N8N updates `contentRequests.status` to `"completed"`
6. Frontend polls `/api/content/requests/:id` for status updates
7. When completed, user can create posts from the generated content

**Output destination**: Single `contentRequest` record is updated with generated content.

---

#### Batch Post Scheduling (`/api/posts/schedule-batch`)

**Purpose**: Schedule multiple AI-generated posts across selected calendar dates.

**Trigger**: User selects dates in ScheduleBatchDialog and confirms.

**Payload sent to N8N**:
```json
{
  "requestType": "batch",
  "batchId": "uuid",
  "totalRequests": 15,
  "autoApproveAIPosts": true,
  "requests": [
    {
      "requestId": "uuid-1",
      "scheduledFor": "2026-01-15T09:00:00Z",
      "tenantId": "uuid",
      "userId": "uuid",
      "criteria": {
        "scheduledFor": "2026-01-15T09:00:00.000Z",
        "topics": [],
        "tone": "professional",
        "targetAudience": "",
        "additionalContext": "",
        "brandProfile": {
          "brandVoiceSummary": "Brief summary of brand voice",
          "toneTraits": ["authoritative", "playful", "professional"],
          "brandKeywords": ["innovation", "quality"],
          "brandExamples": ["Example phrase 1", "Example phrase 2"],
          "industries": ["SaaS", "Technology"],
          "topics": ["AI", "automation"],
          "targetAudience": "B2B decision makers",
          "communicationGoals": ["awareness", "leads"],
          "additionalContext": "Additional brand context",
          "websiteUrl": "https://example.com"
        },
        "userContext": {
          "companyName": "Company",
          "industry": "Technology",
          "companySize": "50-100",
          "description": "Company description"
        }
      }
    },
    {
      "requestId": "uuid-2",
      "scheduledFor": "2026-01-16T09:00:00Z",
      "..."
    }
  ]
}
```

**Note**: The `brandProfile` object is automatically populated from the tenant's Brand Profile settings. If no brand profile exists, `brandProfile` will be `null`. N8N workflows should use this data to generate contextually relevant content.

**Flow**:
1. Frontend calls `/api/posts/schedule-batch` with `{ dates: [...], postsPerDate: n }`
2. Backend creates MULTIPLE `contentRequest` records (one per post), each with:
   - `requestType: "scheduled"`
   - `status: "pending"`
   - Unique `requestId`
   - Shared `batchId` for grouping
3. Backend calls N8N batch webhook with array of all requests
4. N8N receives batch and should use "Split in Batches" node (10-15 items recommended)
5. For each request, N8N:
   - Generates content
   - Writes to that request's `contentRequests.contentData`
   - Updates that request's status to `"completed"`
6. Frontend displays BatchStatusTracker showing progress
7. Notifications sent on batch start, completion, or errors

**Key differences from single post**:

| Aspect | Single Post | Batch Scheduling |
|--------|-------------|------------------|
| Database records | 1 contentRequest | N contentRequests (one per post) |
| Payload structure | Single object with criteria | Array of requests with requestIds |
| N8N processing | Sequential | Split in Batches pattern |
| Status tracking | Poll single request | BatchStatusTracker monitors batchId group |
| `requestType` value | `"single"` | `"scheduled"` |

---

#### Approval Routing (After Content Generation)

When posts are created from completed `contentRequests`, the `autoApproveAIPosts` tenant setting determines the destination:

**If `autoApproveAIPosts = true`**:
- Posts are created directly in the `posts` table with status `"scheduled"` or `"draft"`
- No approval step required
- User sees posts immediately in their calendar/queue

**If `autoApproveAIPosts = false`**:
- Posts are created in the `postApprovals` table with `approvalStatus: "pending_approval"`
- User must review and approve/reject each post
- Approved posts are then moved to the `posts` table

**Approval endpoints**:
- `GET /api/post-approvals` - List pending approvals
- `PATCH /api/post-approvals/:id/approve` - Approve a post
- `PATCH /api/post-approvals/:id/reject` - Reject a post
- `PATCH /api/post-approvals/:id` - Edit pending post content

### Scalability Optimizations (Feb 2026)
- **Database Indexes**: 30+ performance indexes added across all high-volume tables (posts, content_requests, notifications, audit_events, social_connectors, tenant_users, etc.) covering tenant-scoped queries, status filtering, and RLS subquery patterns.
- **Connection Pool**: Upgraded from fixed 20 to configurable pool (default 100). Env vars: `DB_POOL_SIZE`, `DB_IDLE_TIMEOUT`, `DB_CONNECT_TIMEOUT`, `DB_MAX_LIFETIME`. Prepared statements enabled.
- **Clerk API Caching**: In-memory LRU caches with TTL for Clerk user data (60s) and DB user/tenant lookups (30s). Reduces Clerk API calls by ~95% under normal usage. Cache invalidated on tenant switch/deletion. Env vars: `CLERK_CACHE_TTL_MS`, `CLERK_CACHE_MAX_SIZE`, `DB_USER_CACHE_TTL_MS`.
- **Token Refresh Service**: Batch processing with configurable concurrency (default 5 parallel, batch size 50). Prevents overlapping refresh cycles. Error isolation per connector. Env vars: `TOKEN_REFRESH_BATCH_SIZE`, `TOKEN_REFRESH_BATCH_DELAY_MS`, `TOKEN_REFRESH_CONCURRENCY`.
- **RLS Index Support**: Dedicated indexes for RLS subquery patterns on `tenant_users(tenant_id, user_id)`, `social_connectors(user_id)`, `social_profiles(connector_id)`.

---

#### N8N Workflow Best Practices

1. **Use "Split in Batches" node** for batch processing (10-15 items per batch)
2. **Write directly to database** - N8N has Supabase/PostgreSQL access
3. **Update status incrementally** - Set `processing` → `completed` or `failed`
4. **Include error details** - Write to `errorMessage` and `errorDetails` fields
5. **Handle double-escaped JSON** - The `parseN8NContentData` helper normalizes content
6. **Respect scheduledFor dates** - Use the provided timestamp for scheduling