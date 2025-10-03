# n8n AI Content Generation Setup Guide

This document describes how to configure n8n workflows for AI-powered social media post generation with SocialConnect.

## Overview

SocialConnect integrates with n8n using an **asynchronous webhook architecture**. The application sends generation requests to n8n and receives results via a secure webhook callback.

**Supported Features:**
- **Single Post Generation**: Generate one post based on topics, tone, and context
- **Batch Post Generation**: Generate multiple posts for scheduling (up to 30 posts)
- **Progress Updates**: n8n can send progress messages during generation
- **Approval Workflow**: Posts can require manual approval before publishing

---

## Architecture Flow

### Asynchronous Pattern (Required)

```
1. User Request → SocialConnect creates contentRequest (status: "pending")
2. SocialConnect → n8n Webhook (fire-and-forget)
3. SocialConnect → User (returns immediately with requestId)
4. User sees polling status updates every 3 seconds
5. n8n processes in background → Generates content with AI
6. n8n → SocialConnect Callback Endpoint (POST /api/ai/webhook-callback)
7. SocialConnect updates contentRequest (status: "completed")
8. User's frontend polls and receives generated content
```

**Key Points:**
- ✅ SocialConnect does NOT wait for n8n response
- ✅ n8n must call back to SocialConnect when done
- ✅ Use HTTP Request node (NOT "Respond to Webhook")
- ✅ Frontend polls for status updates (3-minute timeout)

---

## Required Environment Variables

Add these to your Replit project Secrets:

```bash
# Webhook URLs for triggering generation
N8N_WEBHOOK_GENERATE_SINGLE_POST=https://your-n8n-instance.com/webhook/generate-single-post
N8N_WEBHOOK_GENERATE_BATCH_POSTS=https://your-n8n-instance.com/webhook/generate-batch-posts

# Shared secret for callback authentication (REQUIRED)
N8N_WEBHOOK_SECRET=your-secure-random-secret-here
```

**Generate a secure secret:**
```bash
openssl rand -hex 32
# or
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

⚠️ **CRITICAL**: The `N8N_WEBHOOK_SECRET` is required for security. Without it, anyone could spoof generation results.

---

## n8n Workflow Configuration

### Webhook Node Setup

Your n8n webhook should be configured as shown in your screenshot:

**Settings:**
- **HTTP Method**: `GET` (n8n default for webhooks)
- **Path**: `/webhook-test/1242a59b-ad59-4a60-93bb-98042208fce3` (or your path)
- **Authentication**: JWT Auth (recommended) or None
- **Response Data**: First Entry JSON
- **Respond**: When Last Node Finishes

**Get your webhook URL from n8n:**
1. Click "Listen for test event" button
2. Copy the Test URL shown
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
  "callbackUrl": "https://your-replit-app.replit.app/api/ai/webhook-callback",
  "tenantId": "tenant-uuid",
  "userId": "user-uuid",
  "criteria": {
    "topics": ["Product Launch", "Industry Trends"],
    "tone": "professional",
    "targetAudience": "Tech professionals",
    "additionalContext": "Focus on innovation and practical benefits",
    "userContext": {
      "companyName": "Triple D Consulting Ltd",
      "industry": "Software Development",
      "companySize": "11-50",
      "description": "Leading provider of custom software solutions"
    }
  }
}
```

**Field Descriptions:**
- `requestId`: Unique ID for tracking this request (must include in callback)
- `callbackUrl`: Where to send results (use this URL for HTTP Request node)
- `tenantId`/`userId`: User context
- `criteria.topics`: Array of topics to cover (user-provided)
- `criteria.tone`: professional | casual | friendly | authoritative | conversational
- `criteria.targetAudience`: Who the post is aimed at
- `criteria.additionalContext`: Extra instructions
- `criteria.userContext`: Company info to personalize content

### Batch Posts Generation

Same structure, but includes:

```json
{
  "requestId": "uuid-of-content-request",
  "callbackUrl": "https://your-replit-app.replit.app/api/ai/webhook-callback",
  "postsCount": 5,
  "criteria": {
    "timeframe": "week",
    "topics": ["Product Updates", "Customer Success"],
    // ... same as single post
  }
}
```

**Additional Fields:**
- `postsCount`: Number of posts to generate (1-30)
- `criteria.timeframe`: day | week | biweek | month

---

## Required: Callback HTTP Request Node

⚠️ **IMPORTANT**: Do NOT use "Respond to Webhook" node. Instead, add an **HTTP Request** node at the end of your workflow.

### HTTP Request Node Configuration

**Replace "Respond to Webhook" with this:**

**Settings:**
- **Method**: `POST`
- **URL**: `{{ $('Webhook').json.body.callbackUrl }}`
  - This uses the callback URL from the incoming request
- **Authentication**: None (we use header-based auth)
- **Send Body**: Yes
- **Body Content Type**: JSON

**Headers:**
```
X-Webhook-Secret: your-secret-from-N8N_WEBHOOK_SECRET
```
Or alternatively:
```
Authorization: Bearer your-secret-from-N8N_WEBHOOK_SECRET
```

**Body (on successful completion):**
```json
{
  "requestId": "{{ $('Webhook').json.body.requestId }}",
  "status": "completed",
  "content": {
    "text": "{{ $('Your AI Node').json.message.content }}",
    "image": "{{ $('Image Generator').json.imageUrl }}",
    "metadata": {
      "model": "gpt-4",
      "tokens": 150
    }
  }
}
```

**Body (on failure):**
```json
{
  "requestId": "{{ $('Webhook').json.body.requestId }}",
  "status": "failed",
  "error": "{{ $error.message }}"
}
```

**Body (optional progress update):**
```json
{
  "requestId": "{{ $('Webhook').json.body.requestId }}",
  "status": "processing",
  "progressDetail": "Analyzing topics and generating outline..."
}
```

---

## Workflow Structure

### Single Post Workflow

```
1. Webhook (receive request)
   ↓
2. Extract Topics & Context (Set node)
   ↓
3. Generate Post Content (OpenAI/Claude)
   ↓
4. Optional: Generate Image (DALL-E)
   ↓
5. Format Response (Set node)
   ↓
6. HTTP Request → Callback URL
   (Send result back to SocialConnect)
```

### Batch Posts Workflow

```
1. Webhook (receive request)
   ↓
2. Extract Criteria (Set node)
   ↓
3. Loop: For each post (postsCount times)
   ├─ Generate unique content (OpenAI)
   ├─ Optional: Generate image
   └─ Calculate scheduled date
   ↓
4. Combine Posts (Set node)
   ↓
5. HTTP Request → Callback URL
   (Send array of posts)
```

---

## Response Formats

### Single Post Success Response

```json
{
  "requestId": "original-request-id",
  "status": "completed",
  "content": {
    "text": "The generated post content goes here...\n\nInclude multiple paragraphs, hashtags, and calls-to-action as appropriate.",
    "image": "https://url-to-generated-image.jpg",
    "metadata": {
      "model": "gpt-4-turbo",
      "tokens": 245,
      "generatedAt": "2025-01-15T10:30:00Z"
    }
  }
}
```

### Batch Posts Success Response

```json
{
  "requestId": "original-request-id",
  "status": "completed",
  "content": [
    {
      "text": "First post content...",
      "image": "https://url-to-image-1.jpg",
      "scheduledDate": "2025-01-15T10:00:00Z"
    },
    {
      "text": "Second post content...",
      "image": "https://url-to-image-2.jpg",
      "scheduledDate": "2025-01-16T10:00:00Z"
    }
  ]
}
```

### Error Response

```json
{
  "requestId": "original-request-id",
  "status": "failed",
  "error": "OpenAI API rate limit exceeded",
  "errorDetails": {
    "code": "rate_limit_exceeded",
    "retryAfter": 60
  }
}
```

### Progress Update (Optional)

Send multiple progress updates during processing:

```json
{
  "requestId": "original-request-id",
  "status": "processing",
  "progressDetail": "Analyzing topics and target audience..."
}
```

```json
{
  "requestId": "original-request-id",
  "status": "processing",
  "progressDetail": "Generating post content with AI..."
}
```

```json
{
  "requestId": "original-request-id",
  "status": "processing",
  "progressDetail": "Creating accompanying image..."
}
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

### Webhook Callback Authentication

**Your n8n workflow MUST include the shared secret in the callback request.**

**Option 1: Custom Header (Recommended)**
```
X-Webhook-Secret: your-configured-secret
```

**Option 2: Bearer Token**
```
Authorization: Bearer your-configured-secret
```

### What Happens Without Authentication

If you don't include the secret:
- ✅ SocialConnect will reject the callback with `401 Unauthorized`
- ⚠️ The contentRequest will remain in "pending" state
- ❌ Users will see timeout error after 3 minutes

### Request Validation

SocialConnect validates:
1. ✅ Secret matches configured `N8N_WEBHOOK_SECRET`
2. ✅ `requestId` exists in database
3. ✅ Request belongs to valid tenant
4. ✅ Status is valid enum value

---

## Testing Your Workflow

### Step 1: Test Without Callback

1. Set up your webhook in n8n
2. Click "Listen for test event"
3. Copy the webhook URL
4. Add it to Replit Secrets as `N8N_WEBHOOK_GENERATE_SINGLE_POST`
5. In SocialConnect, click "Generate with AI"
6. Check n8n execution logs to see if request was received

### Step 2: Test Callback Authentication

1. Set `N8N_WEBHOOK_SECRET` in Replit Secrets
2. Add HTTP Request node with `X-Webhook-Secret` header
3. Test with wrong secret - should get 401
4. Test with correct secret - should get 200

### Step 3: Test End-to-End

1. Generate a single post in SocialConnect
2. Watch n8n execution logs
3. Verify callback is sent with correct format
4. Check that post appears in SocialConnect within 3 minutes

### Step 4: Test Progress Updates (Optional)

1. Add multiple HTTP Request nodes in your workflow
2. Send `status: "processing"` updates at different stages
3. Verify user sees toast notifications with progress messages

---

## Common Issues & Troubleshooting

### Issue: "Webhook callback is insecure" error

**Cause**: `N8N_WEBHOOK_SECRET` not configured  
**Fix**: Add the secret to Replit environment variables

### Issue: Callback returns 401 Unauthorized

**Cause**: Secret mismatch or missing header  
**Fix**: Ensure `X-Webhook-Secret` header matches configured secret exactly

### Issue: Posts stay in "pending" forever

**Possible Causes:**
1. n8n workflow failed silently
2. Callback URL is wrong
3. HTTP Request node not configured
4. Network/firewall blocking callback

**Debug Steps:**
1. Check n8n execution logs for errors
2. Verify callback URL in n8n matches your Replit app URL
3. Test callback URL with curl/Postman
4. Check Replit application logs for callback attempts

### Issue: User sees "Generation Timeout" after 3 minutes

**Cause**: n8n didn't send callback or callback failed  
**Fix**: 
1. Check n8n workflow has HTTP Request node (not "Respond to Webhook")
2. Verify callback URL is correct
3. Check n8n execution logs for HTTP Request errors

### Issue: Content format is wrong

**Cause**: n8n response doesn't match expected schema  
**Fix**: Ensure callback body includes:
- `requestId` (string)
- `status` (completed/failed/processing)
- `content` (object for single, array for batch)

---

## Example n8n Workflow Export

Here's a minimal working workflow structure:

**Nodes:**
1. **Webhook** - Receives POST request
2. **Set (Extract Data)** - Prepare variables
3. **OpenAI Chat** - Generate content
4. **Set (Format Response)** - Build response JSON
5. **HTTP Request (Callback)** - Send result back

**Key Configurations:**

**Webhook Node:**
- Method: GET (n8n default)
- Authentication: JWT Auth (optional)
- Respond: When Last Node Finishes

**OpenAI Node:**
- Model: gpt-4-turbo or gpt-3.5-turbo
- System Message: "You are a professional social media content creator..."
- User Message: Build prompt from `criteria` fields

**HTTP Request Node:**
- URL: `{{ $('Webhook').json.body.callbackUrl }}`
- Method: POST
- Headers: `X-Webhook-Secret: your-secret`
- Body: JSON with requestId, status, content

---

## Database Schema Reference

### contentRequests Table

```typescript
{
  id: uuid,
  tenantId: varchar,
  userId: text,
  requestType: "single" | "batch",
  postsCount: integer,
  criteriaJson: jsonb,
  status: "pending" | "processing" | "completed" | "failed",
  requestedAt: timestamp,
  startedAt: timestamp,
  completedAt: timestamp,
  contentData: jsonb,        // Stored result from n8n
  errorMessage: text,
  errorDetails: jsonb,
  batchId: uuid,             // Links to generated posts
  generatedPostIds: uuid[],
  progressDetail: text,      // Latest progress message
  createdAt: timestamp,
  updatedAt: timestamp
}
```

### posts Table (for batch generation)

```typescript
{
  id: varchar,
  tenantId: varchar,
  userId: text,
  content: text,
  approvalStatus: "pending_approval" | "approved" | "rejected",
  contentRequestId: uuid,    // Links back to request
  scheduledFor: timestamp,
  status: "draft" | "scheduled" | "published" | "failed",
  // ... other fields
}
```

---

## Approval Workflow Integration

### Auto-Approve vs Manual Approval

Tenants can configure whether AI-generated posts require approval:

**Setting Location**: Settings page → "Require approval for AI-generated posts"

**Behavior:**
- ✅ **Auto-Approve** (default): Posts are created with `approvalStatus: "approved"` and can be scheduled immediately
- ⏸️ **Manual Approval**: Posts are created with `approvalStatus: "pending_approval"` and appear in Approval Queue

### Approval Queue

When manual approval is enabled:
1. Generated posts appear in Approval Queue
2. User can review each post
3. Actions available:
   - ✅ Approve → Set `approvalStatus: "approved"`, allow scheduling
   - ❌ Reject → Set `approvalStatus: "rejected"`, hide from calendar
   - 🔄 Request Rewrite → Send back to n8n with feedback

### Rewrite Request Format

When user rejects a post and requests rewrite:

```json
{
  "requestId": "new-uuid",
  "callbackUrl": "https://your-app/api/ai/webhook-callback",
  "originalRequestId": "uuid-of-original-request",
  "originalContent": "The content user rejected...",
  "rejectionFeedback": "Make it more engaging and add statistics",
  "criteria": {
    // Original criteria from first generation
  }
}
```

Your n8n workflow should handle rewrite requests by:
1. Including original content as context
2. Incorporating user feedback in prompt
3. Generating improved version

---

## Best Practices

### 1. Always Use Async Pattern
- Never use "Respond to Webhook" - use HTTP Request callback
- Don't make SocialConnect wait for generation
- Send progress updates for long-running tasks

### 2. Secure Your Callbacks
- Always include `X-Webhook-Secret` header
- Use HTTPS for all webhook URLs
- Rotate secrets periodically

### 3. Handle Errors Gracefully
- Catch all errors in n8n workflow
- Always send callback even on failure
- Include helpful error messages

### 4. Optimize for Speed
- Use faster models (gpt-3.5-turbo) when possible
- Cache common contexts
- Parallelize image generation if possible

### 5. Test Thoroughly
- Test with missing fields
- Test with network failures
- Test timeout scenarios (>3 minutes)

---

## Support & Resources

- **n8n Documentation**: https://docs.n8n.io/
- **OpenAI API Docs**: https://platform.openai.com/docs
- **SocialConnect Issues**: Check Replit console logs for errors
- **Debug Mode**: Check n8n execution logs for detailed request/response data

---

## Quick Checklist

Before going live, verify:

- [ ] `N8N_WEBHOOK_GENERATE_SINGLE_POST` configured
- [ ] `N8N_WEBHOOK_GENERATE_BATCH_POSTS` configured  
- [ ] `N8N_WEBHOOK_SECRET` configured (must match n8n)
- [ ] n8n webhook receives test requests
- [ ] HTTP Request node (not "Respond to Webhook") configured
- [ ] Callback URL uses `callbackUrl` from request
- [ ] `X-Webhook-Secret` header included in callback
- [ ] Response format matches schema
- [ ] Test single post generation end-to-end
- [ ] Test batch post generation end-to-end
- [ ] Error handling tested (wrong secret, missing fields)
- [ ] Approval workflow configured if needed

---

**Last Updated**: October 2025  
**Version**: 2.0 (Async Webhook Architecture)
