# SocialConnect - Multi-Platform Social Media Management

## Overview

SocialConnect is a comprehensive social media management platform that enables businesses to manage multiple social media accounts across LinkedIn, X (Twitter), Instagram, and Facebook from a single unified interface. The application provides advanced scheduling, analytics, team collaboration, and billing management capabilities.

The platform follows a modular architecture with a React frontend, Express.js backend, PostgreSQL database using Drizzle ORM, and integrates with Clerk for authentication, Stripe for billing, and Supabase for real-time features.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript using Vite as the build tool
- **UI Library**: Radix UI components with shadcn/ui design system
- **Styling**: Tailwind CSS with custom design tokens following Material Design principles
- **State Management**: TanStack Query for server state management
- **Routing**: Wouter for client-side routing
- **Theme**: Dark mode primary with optional light mode support

### Backend Architecture
- **Framework**: Express.js with TypeScript
- **Authentication**: Clerk SDK for user management and JWT token verification
- **Database ORM**: Drizzle ORM with PostgreSQL
- **API Design**: RESTful endpoints with middleware-based authentication
- **Error Handling**: Centralized error handling with structured responses

### Database Schema
- **Users**: Company profiles with tier-based billing (basic/premium/enterprise)
- **Social Accounts**: OAuth token management for multiple platforms per user
- **Posts**: Content scheduling with platform-specific targeting
- **Subscriptions**: Stripe integration for billing management
- **Data Relationships**: User-centric with cascading deletes for data integrity

### Authentication & Authorization
- **Primary Auth**: Clerk for user authentication and session management
- **API Security**: JWT token verification middleware for all protected routes
- **Role-based Access**: Tier-based feature restrictions (basic/premium/enterprise)
- **Resource Ownership**: User-scoped data access with ownership validation

### UI/UX Design System
- **Color Palette**: Modern blue primary with dark mode focus
- **Typography**: Inter font family with JetBrains Mono for technical data
- **Layout**: Collapsible sidebar navigation with platform-specific sections
- **Components**: Material Design patterns optimized for data-dense interfaces
- **Responsive**: Mobile-first design with adaptive layouts

## External Dependencies

### Authentication Services
- **Clerk**: User authentication, session management, and user profile data
- **Integration**: JWT token verification and user metadata synchronization

### Payment Processing
- **Stripe**: Subscription billing, payment processing, and customer management
- **Features**: Tiered pricing, automatic billing, and usage-based restrictions

### Database & Storage
- **Neon Database**: Managed PostgreSQL hosting with connection pooling
- **Supabase**: Real-time features and additional database utilities
- **Drizzle ORM**: Type-safe database operations and schema migrations

### Social Media APIs
- **Platform Integrations**: LinkedIn, X (Twitter), Instagram, Facebook APIs
- **OAuth Management**: Secure token storage and automatic refresh handling
- **Content Publishing**: Cross-platform posting with platform-specific formatting

### Development Tools
- **Vite**: Frontend build tool with hot module replacement
- **TypeScript**: Type safety across frontend and backend
- **Tailwind CSS**: Utility-first styling with custom design tokens
- **TanStack Query**: Server state management and caching

## Recent Changes

### Connector-Based Multi-Tenant Social Architecture (October 2025)

Implemented a new connector-based architecture to support multiple team members connecting their own social accounts, with those accounts becoming shared resources for the entire tenant.

**Database Schema:**
- `social_connectors`: Stores OAuth credentials (encrypted) tied to individual users
- `social_profiles`: Individual social media profiles/pages discovered from connectors (e.g., LinkedIn personal, LinkedIn company page)
- `tenant_social_profiles`: Sharing layer - links profiles to tenants with permissions (canPost, canViewAnalytics)
- Row-Level Security (RLS): Enforces proper isolation - users only access their connectors, tenants only see shared profiles

**OAuth Abstraction Layer:**
- `OAuthProvider` base class: Standardized interface for token exchange, encryption, and profile discovery
- `LinkedInProvider`: Implements OAuth 2.0 with Organization Access Control API for personal + company page discovery
- `TwitterProvider`: Implements OAuth 2.0 with PKCE for secure authorization, Twitter v2 API for profile/posting
- `FacebookProvider`: Implements OAuth 2.0 with long-lived tokens, discovers both Facebook Pages and Instagram Business accounts
- `ProviderFactory`: Registry pattern for multi-platform support
- URN Handling: Stores full LinkedIn URNs (urn:li:person:xxx, urn:li:organization:xxx) for correct API posting
- PKCE Support: Twitter provider generates code_verifier/code_challenge per request, stores verifier in OAuth state map
- Facebook Token Management: Exchanges short-lived for long-lived tokens (60-day expiry), page-specific tokens stored in profile metadata
- Instagram Integration: Discovered via Facebook Pages, auto-detects platform via facebook_page_id in metadata for correct routing

**API Endpoints:**
- `GET /api/connectors/:platform/auth` - Generate OAuth URL with CSRF state
- `GET /api/connectors/:platform/callback` - Exchange code for tokens, discover profiles, create connector+profiles
- `POST /api/connectors/share` - Share profiles with tenant (enforces membership)
- `GET /api/profiles/shared` - List tenant's shared profiles (RLS enforced)
- `DELETE /api/connectors/:id` - Remove connector (owner only)
- `DELETE /api/profiles/shared/:id` - Unshare profile (owner only)

**Security Measures:**
- OAuth State Validation: Server-side state storage with 5-minute TTL to prevent CSRF attacks
- Tenant Membership Checks: Verify user belongs to tenant before allowing profile sharing
- RLS Helper Function: Parameterized SQL queries using Drizzle sql`` template to prevent injection
- Token Encryption: Provider-specific encryption for OAuth tokens at rest
- Owner Authorization: Only connector owner can delete or share their profiles

**Design Notes:**
- Connectors are personal (each user owns their OAuth connection)
- Profiles are sharable resources (team can use shared profiles for posting)
- OAuth flow requires individual authentication (can't add someone else's account - by design for security)
- In-memory OAuth state storage documented; consider persistent storage for multi-process scaling
- LinkedIn requires full URNs for posting (not just numeric IDs)

### Batch-Based Posts Architecture (October 2025)

Refactored from array-based multi-profile posts to one-post-per-profile design with batch grouping for simplified scheduler logic and granular status tracking.

**Database Schema Changes:**
- `posts` table refactored to store one post per social profile
- New fields:
  - `profileId`: Single social profile ID (replaces profileIds array)
  - `platform`: Platform name (linkedin/twitter/facebook/instagram)
  - `batchId`: UUID grouping posts created together (optional, for multi-profile posts)
  - `clientRequestId`: Idempotency key for duplicate request detection
- Legacy fields (`profileIds`, `platforms` arrays) retained temporarily for migration
- Simplified scheduler: Process individual posts without array iteration

**API Endpoints:**
- `POST /api/posts/publish` - Immediate posting with transaction safety
  - Creates one post record per selected profile with shared batchId
  - Rollback entire batch on any profile failure
  - Returns per-account success/failure results
- `POST /api/posts` - Schedule posts with idempotency protection
  - Uses clientRequestId + tenantId for duplicate detection
  - Creates one post per profile grouped by batchId
  - Transaction-safe: All-or-nothing batch creation
- `GET /api/calendar/upcoming` - Batch-aware calendar view
  - Groups posts by batchId for unified display
  - Returns aggregated metadata: platforms array, profileIds array, postCount
  - Single posts (no batchId) returned as-is

**Frontend Changes:**
- `PostComposer`:
  - Generates clientRequestId (crypto.randomUUID()) for idempotent requests
  - Displays per-account results after scheduling/publishing
  - Smart form clearing: Only clears on successful submission
  - Batch response handling with detailed success/error breakdown
- `Calendar`:
  - Displays batched posts as single cards
  - Shows "X profiles" badge for multi-profile batches
  - Aggregated platform badges from batch metadata
  - Uses batchId for keys/testids with fallback to post.id

**Technical Implementation:**
- Transaction Safety: All batch post creation wrapped in Drizzle transactions
- Idempotency: Schedule endpoint checks existing clientRequestId before insertion
- Error Handling: Partial failures trigger rollback, return detailed error messages
- Scheduler Logic: Processes individual posts (no array iteration required)
- Status Tracking: Per-post status updates (published/failed) isolated to single records

**Migration Strategy:**
- Migration script needed: Split existing multi-profile posts into separate records
- Query posts with profileIds.length > 1
- Create new rows: One per profileId with same batchId
- Preserve all metadata (content, scheduledFor, status, etc.)
- Run `npm run db:push --force` after schema changes to enforce NOT NULL constraints

**Architectural Benefits:**
- Simplified scheduler: No array iteration, direct post processing
- Granular status: Individual post success/failure tracking
- Better retry logic: Retry single failed posts without affecting batch
- Clear data model: One row = one post to one profile
- Transaction safety: All-or-nothing batch creation prevents partial states

### n8n Webhook Feedback System (October 2025)

Implemented async AI content generation with status tracking and user feedback mechanisms.

**Database Schema:**
- `contentRequests` table enhanced with status lifecycle fields:
  - `status`: Enum (pending → processing → completed/failed)
  - `startedAt`, `completedAt`: Timestamp tracking
  - `errorMessage`, `errorDetails`: Error handling
  - `progressDetail`: User-facing progress messages
  - `batchId`, `generatedPostIds`: Link generated content to posts

**Backend Architecture:**
- **Async Webhook Pattern**: AI endpoints return immediately with status "pending"
  - `POST /api/ai/generate-post` - Single post generation (fire-and-forget)
  - `POST /api/ai/generate-posts` - Batch post generation (fire-and-forget)
  - Endpoints call n8n webhook async, don't wait for response
  - Include callbackUrl in payload for n8n to report back
- **Webhook Callback**: `POST /api/ai/webhook-callback`
  - **Security**: Requires `N8N_WEBHOOK_SECRET` env var for authentication
  - n8n must send secret in `X-Webhook-Secret` header or `Authorization: Bearer <secret>`
  - Updates contentRequest with status, content, or errors
  - Handles completed/failed/processing status updates
- **Status Endpoints**:
  - `GET /api/ai/requests` - List all tenant requests
  - `GET /api/ai/requests/:id` - Get specific request status

**Frontend Implementation:**
- **Polling System**: PostComposer polls request status every 3s for up to 3 minutes
  - Handles pending → processing → completed/failed transitions
  - Shows progress updates via toast notifications
  - Populates generated content into composer on completion
  - Displays error messages from backend on failure
  - Replaces Supabase real-time subscriptions with reliable HTTP polling
- **Status Indicators**: Real-time status messages shown in AI dialog
  - "Sending to AI..." - Initial request submission
  - "AI is generating content..." - Processing state
  - "Creating posts..." - Converting to posts/approvals
  - Custom progress messages from n8n webhook updates
- **User Feedback**: Toast notifications at each status change
  - "Generation Started" on submission
  - "Progress Update" when progressDetail changes
  - "Post Generated!" on completion (single post)
  - "Posts Created!" with "View Calendar" button (batch, auto-approved)
  - "Posts Ready for Review!" with "View Queue" button (batch, manual approval)
  - "Generation Failed" with error message on failure
- **Navigation Assistance**: Action buttons in success toasts
  - Batch posts (auto-approved): "View Calendar" button navigates to /calendar
  - Batch posts (manual approval): "View Queue" button navigates to /approvals
  - Automatically invalidates relevant query caches for fresh data display

**Security:**
- Webhook callback protected by shared secret verification
- **Required**: Set `N8N_WEBHOOK_SECRET` environment variable
- **n8n Configuration**: Send secret in request headers:
  - `X-Webhook-Secret: <your-secret>` OR
  - `Authorization: Bearer <your-secret>`
- Rejects unauthenticated webhook calls with 401

**Environment Variables:**
- `N8N_WEBHOOK_GENERATE_SINGLE_POST`: URL for single post generation
- `N8N_WEBHOOK_GENERATE_BATCH_POSTS`: URL for batch generation
- `N8N_WEBHOOK_SECRET`: Shared secret for callback authentication (REQUIRED)

**n8n Workflow Requirements:**
1. Receive webhook from SocialConnect with requestId and criteria
2. Generate content using AI
3. Send callback to provided callbackUrl with:
   - Headers: `X-Webhook-Secret: <configured-secret>`
   - Body: `{ requestId, status: "completed", content: {...} }` on success
   - Body: `{ requestId, status: "failed", error: "message" }` on failure
4. Optional: Send processing updates with `status: "processing"` and progress message