# klouter.ai - Multi-Platform Social Media Management

## Overview
klouter.ai is a comprehensive social media management platform designed to help businesses manage social media accounts across LinkedIn, X (Twitter), Instagram, and Facebook from a single interface. It provides advanced scheduling, analytics, team collaboration, and billing management. The platform features a modular architecture to facilitate efficient social media presence management, content optimization, and performance tracking, aiming to enhance user engagement and provide actionable insights for businesses.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript (Vite)
- **UI**: Radix UI components with shadcn/ui design system, Tailwind CSS
- **State Management**: TanStack Query
- **Routing**: Wouter
- **Theme**: Dark mode primary with optional light mode

### Backend Architecture
- **Framework**: Express.js with TypeScript
- **Authentication**: Clerk SDK
- **Database ORM**: Drizzle ORM with PostgreSQL
- **API Design**: RESTful endpoints with middleware-based authentication
- **Error Handling**: Centralized with structured responses

### Database Schema
- **Core Entities**: Users (company profiles with tier-based billing), Social Accounts (OAuth token management), Posts (content scheduling with platform-specific targeting), Subscriptions (Stripe integration), Brand Profiles (brand voice and marketing context), Notifications (user alerts and system events).
- **Data Relationships**: User-centric with cascading deletes.
- **Multi-Tenant Social Architecture**: `social_connectors` (OAuth credentials), `social_profiles` (individual social media profiles), `tenant_social_profiles` (sharing layer with permissions).
- **Posts Refactoring**: `posts` table now stores one post per social profile, including `profileId`, `platform`, `batchId` (for grouping), and `clientRequestId` (for idempotency).
- **AI Content Requests**: `contentRequests` table tracks status (`pending`, `processing`, `completed`, `failed`), timestamps, error details, progress, and `batchId` for grouping related requests.
- **AI Learning**: `posts` table extended with `performanceScore`, `engagementRate`, `topicsExtracted`, `industryTag`, `contentType`. `tenants` table includes `shareDataForAILearning` opt-in. `postPerformanceMetrics` stores aggregated benchmarks.
- **Brand Profiles**: `brandProfiles` table stores comprehensive brand information per tenant including website URL, brand voice summary, tone traits, target audience, industries, topics, brand keywords, communication goals, and document URLs. Features Firecrawl integration for automated brand analysis.
- **Notifications**: `notifications` table stores user alerts with fields for tenantId, userId, type, title, message, metadata (JSON), isRead status, and timestamps. Supports real-time updates via Supabase subscriptions with strict tenant and user isolation.

### Authentication & Authorization
- **Primary Auth**: Clerk for user and session management.
- **API Security**: JWT token verification for protected routes.
- **Access Control**: Role-based (tier-based) and resource ownership validation.

### UI/UX Design System
- **Color Palette**: Modern blue primary with dark mode focus.
- **Typography**: Inter font family, JetBrains Mono for technical data.
- **Layout**: Collapsible sidebar navigation, mobile-first, adaptive layouts.
- **Components**: Material Design patterns.

### Technical Implementations
- **Connector-Based Multi-Tenant Social Architecture**: Supports multiple team members connecting social accounts, shared as resources. Includes OAuth abstraction layer for various providers (LinkedIn, Twitter, Facebook) with secure token management and profile discovery. API endpoints for OAuth flow, sharing, and management.
- **Batch-Based Posts Architecture**: Refactored to one-post-per-profile with batch grouping for simplified scheduling and granular status tracking. API endpoints support immediate and scheduled posting with idempotency and transaction safety.
- **n8n Webhook Feedback System**: Implements asynchronous AI content generation with status tracking. AI endpoints return immediately, and n8n webhooks report status updates and content back to a secure callback. Frontend polls for status updates and provides user feedback via toasts.
- **Agentic AI Learning System**: Tracks post performance and enables cross-tenant AI learning. Posts are scored based on engagement, reach, and platform-specific metrics. Data is anonymized for cross-tenant learning. API endpoints provide learning context, top performers, and insights for AI content generation. Frontend displays post history with performance metrics and insights.
- **Brand Profile System with Firecrawl Integration**: Comprehensive brand profile capture during onboarding (6-step wizard) and management in Settings (admin-only). Features automated website analysis using Firecrawl AI to extract brand voice, tone traits, target audience, industries, topics, and keywords from website content. API endpoints (GET, POST, PATCH, analyze) with proper authorization. Supports document URL storage and manual editing of all brand attributes. Onboarding data automatically saved to brand profile on completion (create-only to preserve user edits).
- **GDPR-Compliant Account Management**: Complete implementation of user rights including logout (Clerk signOut), comprehensive data export (downloads all user/tenant/post/social account data as JSON with tokens redacted), and multi-stage account deletion (warning dialog → typed confirmation → permanent deletion with full cleanup). Account deletion properly removes: 1) Clerk organization via clerkClient.organizations.deleteOrganization(), 2) Tenant storage bucket folders (root and brand-docs) via Supabase storage API, 3) Clerk user account, and 4) All database records with cascading deletes. Fixed foreign key constraints (invitedBy, sharedBy fields) with proper onDelete: "set null" behavior to prevent deletion failures. Auth middleware includes upsert strategy to handle edge cases where user records persist after deletion. All features accessible from Settings page with proper UI/UX and error handling.
- **Clerk Organization Management**: Backend checks for existing Clerk organizations before creating new ones, preventing duplicates when Clerk auto-creates personal workspaces. Uses existing org and updates metadata instead of creating duplicates.
- **Onboarding UX Enhancements**: File upload loading indicators with spinner, completion loading screen ("Loading your profile..."), and brand profile data persistence from wizard to Settings page.
- **Batch Post Scheduling System**: Calendar-based batch scheduling allows users to select multiple dates and specify posts per date. ScheduleBatchDialog component with calendar multi-select and quick presets (daily, 3x/week for 3 weeks, etc.). Backend endpoint creates multiple content_requests with unique requestIds grouped by batchId. N8n webhook receives batch payload with "Split in Batches" processing pattern (10-15 items recommended) for optimal performance. Batch scheduling respects tenant autoApproveAIPosts setting for approval workflow.
- **Real-Time Notification System**: NotificationBell component in header shows unread count with dropdown panel. Secure Supabase real-time subscriptions filtered by both tenantId and userId to prevent cross-tenant/user data leakage. Notifications table stores alerts for batch scheduling events (scheduled, ready for approval, completed, errors). Backend API endpoints (GET, PATCH read status, DELETE) with proper multi-tenant isolation. Toast notifications for real-time user feedback. Uses lucide icons (Calendar, CheckCircle, PartyPopper, AlertTriangle, Megaphone) for visual consistency.
- **Batch Status Tracking**: BatchStatusTracker component displays real-time progress of active batch operations. Shows completion percentage, status badges (processing, pending, failed, done), and progress bars. Supabase subscriptions update UI as content requests change status. Integrated into Calendar page for immediate visibility. Automatically filters to show only active batches (pending or processing items).

## External Dependencies

### Authentication Services
- **Clerk**: User authentication, session management, user profiles, and JWT token verification.

### Payment Processing
- **Stripe via Replit Connector**: Subscription billing using stripe-replit-sync for automatic data synchronization. Credentials fetched securely from Replit connection API (not environment variables). Webhook registered at `/api/stripe/webhook` BEFORE express.json() middleware for proper signature verification. Stripe data synced to `stripe` schema in PostgreSQL. Key files: `server/stripeClient.ts` (credential fetching), `server/webhookHandlers.ts` (event processing), `server/stripeService.ts` (database queries), `server/index.ts` (initialization).

### Database & Storage
- **Neon Database**: Managed PostgreSQL hosting.
- **Supabase**: Real-time features and database utilities (used for initial real-time features, now polling is primary).
- **Drizzle ORM**: Type-safe database operations and schema migrations.

### Social Media APIs
- **LinkedIn API**: For content publishing and profile management.
- **X (Twitter) API**: For content publishing and profile management.
- **Instagram API**: For content publishing and profile management.
- **Facebook API**: For content publishing and page management.

### AI & Content Analysis
- **Firecrawl**: Website scraping and AI-powered content extraction for automated brand profile analysis. Extracts brand voice, tone, target audience, and topics from website content.

### Development Tools
- **Vite**: Frontend build tool.
- **TypeScript**: Type safety across the stack.
- **Tailwind CSS**: Utility-first styling.
- **TanStack Query**: Server state management and caching.