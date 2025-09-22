# Design Guidelines for Social Media Management Platform

## Design Approach: Design System (Material Design)
**Justification**: This is a utility-focused productivity application for managing multiple social media accounts. Material Design provides excellent patterns for data-dense interfaces, complex forms, and multi-step workflows.

## Core Design Elements

### A. Color Palette
**Dark Mode Primary** (default):
- Primary: 220 70% 55% (Modern blue for trust and professionalism)
- Surface: 220 15% 12% (Dark background)
- Surface variant: 220 12% 18% (Cards and elevated surfaces)
- On-surface: 220 20% 92% (Primary text)
- Success: 140 50% 45% (Connected accounts, successful actions)
- Warning: 45 90% 60% (Account limits, tier restrictions)
- Error: 0 70% 55% (Disconnected accounts, failed posts)

**Light Mode** (optional):
- Primary: 220 70% 45%
- Surface: 0 0% 98%
- Surface variant: 220 20% 95%

### B. Typography
- **Primary**: Inter via Google Fonts
- **Secondary**: JetBrains Mono for API keys, account IDs
- Scale: text-sm (14px), text-base (16px), text-lg (18px), text-xl (20px)
- Weights: 400 (regular), 500 (medium), 600 (semibold)

### C. Layout System
**Tailwind Spacing Primitives**: 2, 4, 6, 8, 12, 16
- Consistent spacing: p-4, gap-6, m-8
- Component padding: p-6 for cards
- Section margins: mb-8, mt-12
- Grid gaps: gap-4 for dense layouts, gap-6 for comfortable spacing

### D. Component Library

**Navigation**:
- Collapsible sidebar with platform icons (LinkedIn, X, Instagram, Facebook)
- Tab-based navigation for multi-step onboarding wizard
- Breadcrumb navigation for deep settings

**Data Display**:
- Account connection cards with status indicators
- Metrics dashboard with clean charts
- Post preview cards with platform-specific styling
- Activity feed with timestamps and user actions

**Forms & Inputs**:
- Multi-step wizard with progress indicator
- Platform-specific connection flows
- Billing forms integrated with Stripe elements
- Company profile builder with drag-and-drop fields

**Overlays**:
- Modal dialogs for account disconnection confirmations
- Sliding panels for quick actions
- Toast notifications for real-time feedback

### E. Platform-Specific Design Elements
- **LinkedIn**: Corporate blue accents (201 90% 27%)
- **X/Twitter**: Minimal monochrome with blue highlights (203 89% 53%)
- **Instagram**: Subtle gradient hints (315 100% 72% to 45 100% 58%)
- **Facebook**: Classic blue integration (221 44% 41%)

## Key Design Principles
1. **Information Hierarchy**: Clear visual distinction between connected/disconnected accounts
2. **Progressive Disclosure**: Complex features revealed through expanding sections
3. **Status Communication**: Consistent iconography and color coding for account states
4. **Responsive Design**: Mobile-first approach with collapsible navigation
5. **Accessibility**: High contrast ratios, keyboard navigation, screen reader support

## Specialized Interactions
- Drag-and-drop for post scheduling
- One-click social account connection flows
- Inline editing for company profiles
- Batch operations for multiple account management

This design system prioritizes functionality and data clarity while maintaining visual appeal appropriate for a professional social media management tool.