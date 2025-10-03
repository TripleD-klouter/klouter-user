# n8n AI Content Generation Setup

This document describes how to configure n8n webhooks for AI-powered LinkedIn post generation.

## Overview

The application integrates with n8n workflows to generate LinkedIn posts using AI (OpenAI). Users can generate:
- **Single posts**: Generate one post based on topics, tone, and context
- **Batch posts**: Generate multiple posts for scheduling (daily, weekly, bi-weekly, monthly)

## Architecture

1. **User Input**: User provides preferences (topics, tone, audience, context) via the AI Generate Dialog
2. **Backend Request**: Frontend sends validated request to `/api/ai/generate-post` or `/api/ai/generate-posts`
3. **Content Request**: Backend creates a `contentRequest` record with status "pending"
4. **n8n Webhook**: Backend calls configured n8n webhook with request data
5. **AI Generation**: n8n workflow uses OpenAI to generate content and images
6. **Response Handling**: 
   - Synchronous: n8n returns generated content immediately
   - Asynchronous: Backend returns "pending" status, frontend polls until complete

## Environment Variables

Add these environment variables to your Replit project:

```bash
# Single post generation webhook
N8N_WEBHOOK_GENERATE_SINGLE_POST=https://your-n8n-instance.com/webhook/generate-single-post

# Batch posts generation webhook  
N8N_WEBHOOK_GENERATE_BATCH_POSTS=https://your-n8n-instance.com/webhook/generate-batch-posts
```

## n8n Webhook Payload Format

### Single Post Generation

**Endpoint**: Configured via `N8N_WEBHOOK_GENERATE_SINGLE_POST`

**Request Payload**:
```json
{
  "requestId": "uuid-of-content-request",
  "tenantId": "tenant-uuid",
  "userId": "user-uuid",
  "criteria": {
    "topics": ["Product Launch", "Industry Trends"],
    "tone": "professional",
    "targetAudience": "Tech professionals",
    "additionalContext": "Focus on innovation",
    "userContext": {
      "companyName": "Acme Corp",
      "industry": "Technology",
      "companySize": "51-200",
      "description": "Leading SaaS provider"
    }
  }
}
```

**Expected Response** (Generated):
```json
{
  "text": "The generated LinkedIn post content...",
  "image": "https://url-to-generated-image.jpg",
  "metadata": {
    "model": "gpt-4",
    "tokens": 150
  }
}
```

**Alternative Response** (Queued):
```json
{
  "status": "queued",
  "message": "Generation in progress"
}
```

### Batch Posts Generation

**Endpoint**: Configured via `N8N_WEBHOOK_GENERATE_BATCH_POSTS`

**Request Payload**:
```json
{
  "requestId": "uuid-of-content-request",
  "tenantId": "tenant-uuid",
  "userId": "user-uuid",
  "postsCount": 5,
  "criteria": {
    "timeframe": "week",
    "topics": ["Product Updates", "Customer Success"],
    "tone": "friendly",
    "targetAudience": "Small business owners",
    "additionalContext": "Focus on practical tips",
    "userContext": {
      "companyName": "Acme Corp",
      "industry": "Technology",
      "companySize": "51-200",
      "description": "Leading SaaS provider"
    }
  }
}
```

**Expected Response** (Generated):
```json
[
  {
    "text": "First post content...",
    "image": "https://url-to-image-1.jpg",
    "scheduledDate": "2024-01-15T10:00:00Z"
  },
  {
    "text": "Second post content...",
    "image": "https://url-to-image-2.jpg",
    "scheduledDate": "2024-01-16T10:00:00Z"
  }
]
```

## n8n Workflow Template

Your n8n workflow should:

1. **Receive webhook** with request payload
2. **Extract criteria** from the payload
3. **Call OpenAI API** to generate content based on:
   - Topics
   - Tone
   - Target audience
   - User context (company info)
   - Additional context
4. **Generate images** (optional) using DALL-E or similar
5. **Return response** in expected format

### Example n8n Nodes:

1. **Webhook Node**: Receives POST request
2. **Set Node**: Extract and prepare data for OpenAI
3. **OpenAI Node**: Generate post content
4. **HTTP Request Node**: Generate image (optional)
5. **Respond to Webhook Node**: Return generated content

## Database Schema

The `contentRequests` table tracks generation requests:

```typescript
{
  id: string,              // UUID
  tenantId: string,        // Tenant UUID
  userId: string,          // User UUID  
  requestType: "single" | "batch",
  postsCount: number,      // Number of posts (1 for single)
  criteriaJson: object,    // User preferences
  status: "pending" | "generated" | "approved" | "rejected",
  generatedAt: Date,       // When generation completed
  contentData: object,     // Generated content from n8n
  externalServiceId: string // Optional n8n workflow ID
}
```

## Frontend Flow

1. User clicks "Generate with AI" button in PostComposer
2. AIGenerateDialog opens with tabs for Single/Batch posts
3. User fills in preferences:
   - Topics (optional, array of strings)
   - Tone (professional, casual, friendly, authoritative, conversational)
   - Target audience (optional)
   - Additional context (optional)
   - For batch: posts count (1-30) and timeframe
4. User clicks "Generate"
5. Frontend validates input and sends request
6. If response is "generated": Content populates immediately
7. If response is "pending": Frontend polls status every 2 seconds (max 1 minute)
8. On success: Post content appears in composer (single) or posts list (batch)

## Testing Without n8n

If webhooks are not configured, the system will:
1. Create contentRequest with status "pending"
2. Return response: `{ requestId: "...", status: "pending", message: "..." }`
3. Frontend will show toast and begin polling
4. Polling will timeout after 1 minute with appropriate message

## Error Handling

- **Validation errors**: Return 400 with field-level errors
- **Missing tenant**: Return 400 with error message
- **n8n webhook failure**: Update request status to "rejected"
- **Polling timeout**: Show timeout message to user
- **Network errors**: Show error toast and close dialog

## Security

- All endpoints require Clerk authentication
- User can only access their tenant's content requests
- Zod validation prevents malformed payloads
- n8n webhook URLs stored as environment variables (not in code)
- Tenant context automatically included in all requests

## Future Enhancements

- Support for webhook callbacks (n8n calls back when ready)
- Store generated posts directly in database
- Support for post editing/refinement
- Analytics on generation usage
- Custom AI prompts per tenant
