import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { 
  insertUserSchema, 
  insertSocialAccountSchema, 
  insertPostSchema,
  updateUserSchema,
  updateSocialAccountSchema,
  updatePostSchema,
  TIER_LIMITS,
  socialPlatformEnum,
  type SocialPlatform,
  type BillingTier
} from "@shared/schema";
import Stripe from 'stripe';
import { 
  authenticateClerk, 
  authorizeUser, 
  authorizeSocialAccountOwner,
  authorizePostOwner
} from './clerk-auth';
import { createSafeSocialAccounts, createSafeSocialAccount } from '@shared/types';
// Direct Stripe integration approach (removed complex sync engine)

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-11-20.acacia',
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Public endpoint to get Clerk configuration
  app.get("/api/config/clerk", (req, res) => {
    res.json({ 
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY || "" 
    });
  });

  // Direct Stripe billing integration (secure, consolidated)

  app.get("/api/billing/subscription", authenticateClerk, async (req, res) => {
    try {
      // Find customer by email
      const customers = await stripe.customers.list({
        email: req.user!.email,
        limit: 1,
      });

      if (customers.data.length === 0) {
        return res.json({ subscription: null, customer: null });
      }

      const customer = customers.data[0];
      
      // Get active subscriptions
      const subscriptions = await stripe.subscriptions.list({
        customer: customer.id,
        status: 'active',
        limit: 1,
      });

      const subscription = subscriptions.data.length > 0 ? subscriptions.data[0] : null;

      res.json({ subscription, customer });
    } catch (error) {
      console.error('Error fetching subscription:', error);
      res.status(500).json({ error: "Failed to fetch subscription" });
    }
  });

  // Require authentication for products (security improvement)
  app.get("/api/billing/products", authenticateClerk, async (req, res) => {
    try {
      const products = await stripe.products.list({
        active: true,
        expand: ['data.default_price'],
      });

      res.json({ products: products.data });
    } catch (error) {
      console.error('Error fetching products:', error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  // Simple Stripe webhook for subscription updates
  app.post("/api/webhooks/stripe", express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
    
    if (!sig || !endpointSecret) {
      return res.status(400).json({ error: 'Missing webhook signature or secret' });
    }

    try {
      const event = stripe.webhooks.constructEvent(req.body, sig as string, endpointSecret);
      
      // Handle subscription events
      switch (event.type) {
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          console.log(`Handled ${event.type}:`, event.data.object.id);
          // TODO: Update user tier in database based on subscription status
          break;
        case 'checkout.session.completed':
          console.log('Checkout completed:', event.data.object.id);
          break;
        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      res.json({ received: true });
    } catch (error) {
      console.error('Stripe webhook error:', error);
      res.status(400).json({ error: 'Webhook processing failed' });
    }
  });

  // User profile management (Clerk handles authentication)
  app.get("/api/user/profile", authenticateClerk, async (req, res) => {
    try {
      const user = await storage.getUser(req.user!.id);
      if (!user) {
        return res.status(404).json({ error: "User profile not found" });
      }
      res.json({ user: {
        id: user.id,
        email: user.email,
        companyName: user.companyName,
        industry: user.industry,
        companySize: user.companySize,
        description: user.description,
        tier: user.tier
      } });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch user profile" });
    }
  });

  app.put("/api/user/profile", authenticateClerk, async (req, res) => {
    try {
      const updates = updateUserSchema.parse(req.body);
      const user = await storage.updateUser(req.user!.id, updates);
      
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      res.json({ user: {
        id: user.id,
        email: user.email,
        companyName: user.companyName,
        industry: user.industry,
        companySize: user.companySize,
        description: user.description,
        tier: user.tier
      } });
    } catch (error) {
      res.status(400).json({ error: "Failed to update profile" });
    }
  });

  // Social account management (protected routes)
  app.get("/api/social-accounts/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      const accounts = await storage.getSocialAccounts(userId);
      const safeAccounts = createSafeSocialAccounts(accounts);
      res.json({ accounts: safeAccounts });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch social accounts" });
    }
  });

  app.post("/api/social-accounts", authenticateClerk, async (req, res) => {
    try {
      const accountData = insertSocialAccountSchema.parse(req.body);
      const userId = req.user?.id; // Use authenticated user's ID

      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Check tier limits
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      const existingAccounts = await storage.getSocialAccountsByPlatform(userId, accountData.platform as SocialPlatform);
      const tierLimits = TIER_LIMITS[user.tier as BillingTier];
      const platformLimit = tierLimits[accountData.platform as SocialPlatform];

      if (platformLimit !== -1 && existingAccounts.length >= platformLimit) {
        return res.status(400).json({ 
          error: `Account limit reached for ${accountData.platform}. Upgrade your plan to add more accounts.` 
        });
      }

      const account = await storage.createSocialAccount({ ...accountData, userId });
      const safeAccount = createSafeSocialAccount(account);
      res.json({ account: safeAccount });
    } catch (error) {
      res.status(400).json({ error: "Failed to create social account" });
    }
  });

  app.put("/api/social-accounts/:id", authenticateClerk, authorizeSocialAccountOwner, async (req, res) => {
    try {
      const { id } = req.params;
      const updates = updateSocialAccountSchema.parse(req.body);
      const account = await storage.updateSocialAccount(id, updates);
      
      if (!account) {
        return res.status(404).json({ error: "Social account not found" });
      }

      const safeAccount = createSafeSocialAccount(account);
      res.json({ account: safeAccount });
    } catch (error) {
      res.status(500).json({ error: "Failed to update social account" });
    }
  });

  app.delete("/api/social-accounts/:id", authenticateClerk, authorizeSocialAccountOwner, async (req, res) => {
    try {
      const { id } = req.params;
      const success = await storage.deleteSocialAccount(id);
      
      if (!success) {
        return res.status(404).json({ error: "Social account not found" });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete social account" });
    }
  });

  // Post management
  app.get("/api/posts/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      const posts = await storage.getPosts(userId);
      res.json({ posts });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch posts" });
    }
  });

  app.get("/api/posts/:userId/scheduled", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      const posts = await storage.getScheduledPosts(userId);
      res.json({ posts });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch scheduled posts" });
    }
  });

  app.post("/api/posts", authenticateClerk, async (req, res) => {
    try {
      const postData = insertPostSchema.parse(req.body);
      const userId = req.user?.id; // Use authenticated user's ID

      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      // Check tier limits for posts
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      const existingPosts = await storage.getPosts(userId);
      const tierLimits = TIER_LIMITS[user.tier as BillingTier];

      if (tierLimits.maxPosts !== -1 && existingPosts.length >= tierLimits.maxPosts) {
        return res.status(400).json({ 
          error: `Post limit reached. Upgrade your plan to create more posts.` 
        });
      }

      const post = await storage.createPost({ ...postData, userId });
      res.json({ post });
    } catch (error) {
      res.status(400).json({ error: "Failed to create post" });
    }
  });

  app.put("/api/posts/:id", authenticateClerk, authorizePostOwner, async (req, res) => {
    try {
      const { id } = req.params;
      const updates = updatePostSchema.parse(req.body);
      const post = await storage.updatePost(id, updates);
      
      if (!post) {
        return res.status(404).json({ error: "Post not found" });
      }

      res.json({ post });
    } catch (error) {
      res.status(500).json({ error: "Failed to update post" });
    }
  });

  app.delete("/api/posts/:id", authenticateClerk, authorizePostOwner, async (req, res) => {
    try {
      const { id } = req.params;
      const success = await storage.deletePost(id);
      
      if (!success) {
        return res.status(404).json({ error: "Post not found" });
      }

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete post" });
    }
  });

  // Billing and subscription management
  app.post("/api/billing/create-checkout-session", authenticateClerk, async (req, res) => {
    try {
      const { tier, priceId } = req.body;
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }
      
      // Validate tier and priceId mapping (security)
      const validTierPrices = {
        'basic': ['price_1S1sbnF0ZEMt3ZfqG4L76bek'], // SEED
        'premium': ['price_1S1seZF0ZEMt3ZfqtqFdlsIQ'], // GROW  
        'enterprise': ['price_1S1shGF0ZEMt3ZfqsCycpOcp'] // FARM
      };
      
      if (!tier || !validTierPrices[tier as keyof typeof validTierPrices]?.includes(priceId)) {
        return res.status(400).json({ error: "Invalid tier or price combination" });
      }
      
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      // Create or retrieve Stripe customer
      let customerId = user.stripeCustomerId;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: { userId: user.id },
        });
        customerId = customer.id;
        await storage.updateUser(userId, { stripeCustomerId: customerId });
      }

      // Create checkout session
      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        line_items: [{
          price: priceId,
          quantity: 1,
        }],
        mode: 'subscription',
        success_url: `${process.env.APP_BASE_URL || 'http://localhost:5000'}/billing?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.APP_BASE_URL || 'http://localhost:5000'}/billing`,
        metadata: {
          userId,
          tier,
        },
      });

      res.json({ sessionId: session.id });
    } catch (error) {
      console.error('Error creating checkout session:', error);
      res.status(500).json({ error: "Failed to create checkout session" });
    }
  });

  app.get("/api/billing/subscription/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      const subscription = await storage.getSubscription(userId);
      res.json({ subscription });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch subscription" });
    }
  });

  // Analytics endpoints
  app.get("/api/analytics/dashboard/:userId", authenticateClerk, authorizeUser, async (req, res) => {
    try {
      const { userId } = req.params;
      
      // Get user's social accounts and posts for analytics
      const socialAccounts = await storage.getSocialAccounts(userId);
      const posts = await storage.getPosts(userId);
      const scheduledPosts = await storage.getScheduledPosts(userId);

      // Mock analytics data - in real app, this would come from platform APIs
      const stats = {
        totalAccounts: socialAccounts.length,
        scheduledPosts: scheduledPosts.length,
        totalEngagement: Math.floor(Math.random() * 50000) + 10000,
        monthlyGrowth: Math.floor(Math.random() * 30) + 5,
        recentPosts: posts.slice(0, 5).map(post => ({
          platform: post.platforms[0],
          content: post.content,
          scheduledFor: post.scheduledFor ? new Date(post.scheduledFor).toLocaleDateString() : 'Published',
          status: post.status,
          engagement: post.engagement || {
            likes: Math.floor(Math.random() * 500),
            shares: Math.floor(Math.random() * 100),
            comments: Math.floor(Math.random() * 50),
            views: Math.floor(Math.random() * 5000),
          },
        })),
        platformStats: ['linkedin', 'twitter', 'instagram', 'facebook'].map(platform => ({
          platform,
          followers: Math.floor(Math.random() * 20000) + 1000,
          engagement: Math.floor(Math.random() * 100) + 20,
          posts: posts.filter(p => p.platforms.includes(platform)).length,
        })),
      };

      res.json({ stats });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch analytics" });
    }
  });

  // User profile and onboarding
  app.put("/api/users/:id/onboarding", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Ensure user can only update their own profile
      if (req.user?.id !== id) {
        return res.status(403).json({ error: "Access denied - insufficient permissions" });
      }
      const { companyName, industry, companySize, description } = req.body;
      
      const user = await storage.updateUser(id, {
        companyName,
        industry,
        companySize,
        description,
      });

      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      res.json({ user });
    } catch (error) {
      res.status(500).json({ error: "Failed to update user profile" });
    }
  });

  app.get("/api/users/:id", authenticateClerk, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Ensure user can only access their own profile
      if (req.user?.id !== id) {
        return res.status(403).json({ error: "Access denied - insufficient permissions" });
      }
      const user = await storage.getUser(id);
      
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      // Send safe user response (Clerk handles passwords)
      const safeUser = {
        id: user.id,
        email: user.email,
        companyName: user.companyName,
        industry: user.industry,
        companySize: user.companySize,
        description: user.description,
        tier: user.tier
      };
      res.json({ user: safeUser });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  const httpServer = createServer(app);

  return httpServer;
}
