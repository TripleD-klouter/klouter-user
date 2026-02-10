# klouter.ai - Multi-Platform Social Media Management

## Overview
klouter.ai is a comprehensive social media management platform for businesses to manage social media accounts across LinkedIn, X (Twitter), Instagram, and Facebook from a single interface. It provides advanced scheduling, analytics, team collaboration, and billing management. The platform aims to enhance user engagement and provide actionable insights through efficient social media presence management, content optimization, and performance tracking.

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
- **Navigation Simplification (Feb 2026)**: Sidebar reduced from 7+ nav items to 5 main items + 3 account items. Calendar/History/Approvals merged into unified Posts page with tabs. MyConnectors/SharedProfiles/Connected Platforms merged into unified Accounts page with tabs. Privacy settings merged into Settings page as a card section. Old URLs redirect to new locations.
- **In-App Guidance**: SetupChecklist component on Dashboard for new users, HelpTooltip component for contextual help throughout the app.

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
- **Real-Time Notification System**: Server-side SSE fan-out for real-time notifications with polling fallback, replacing per-user Supabase real-time subscriptions. Strict tenant and user isolation. SSE also broadcasts `content_request_update` events for live AI generation progress.
- **Activity Tracker**: Persistent header component (`ActivityTracker.tsx`) showing active N8N content generation jobs with live progress, adaptive polling (5s active / 30s idle), and SSE-driven instant updates. Groups batch requests with progress bars.
- **Paginated Lists**: Post History and Approval Queue use server-side pagination (20 items/page) with improved skeleton loading states and in-page navigation controls.
- **Batch Post Scheduling System**: Calendar-based scheduling with presets, enabling creation of multiple content requests grouped by a `batchId`.
- **Approval Workflow**: Posts can require approval based on tenant settings before being published.
- **Scalability Optimizations**: Database indexes, configurable connection pooling, Redis-backed caching for Clerk API and DB lookups, and a token refresh service with Redis for distributed locks. HTTP response compression (gzip). Combined auth `set_config` calls into single SQL statement.
- **Aggregate API Endpoints (Feb 2026)**: `/api/dashboard/all` combines dashboard stats, approval count, setup checklist data, and account counts into one request (60s Redis cache). `/api/calendar/all` combines calendar stats, upcoming posts, and AI suggestions into one request. Dashboard page fires 1 API call instead of 5+. Posts page calendar tab fires 1 call instead of 3.
- **Redis API Response Caching**: Connectors (300s TTL), shared profiles (300s TTL), dashboard aggregate (60s TTL) — with mutation-triggered invalidation on create/delete/share operations.
- **Redis Infrastructure**: Uses Upstash Redis for multi-instance coordination, including rate limiting, a webhook job queue with circuit breaker, a stale request checker, distributed locks for services like token refreshing, and API response caching.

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
- **Supabase**: PostgreSQL database hosting.
- **Drizzle ORM**: Type-safe database operations.
- **Upstash Redis**: REST-based Redis for caching, rate limiting, job queues, and distributed locks.

### Social Media APIs
- **LinkedIn API**: Content publishing and profile management.
- **X (Twitter) API**: Content publishing and profile management.
- **Instagram API**: Content publishing and profile management.
- **Facebook API**: Content publishing and page management.

### AI & Content Analysis
- **Firecrawl**: Website scraping and AI-powered content extraction for brand profile analysis.
- **n8n Workflow Integration**: Used for asynchronous AI content generation, with separate webhooks for single post generation and batch post scheduling. N8N workflows interact directly with the database to update content and status.