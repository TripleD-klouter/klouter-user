// Catch unhandled rejections and exceptions before they silently kill the process
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Fatal] Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Fatal] Uncaught exception:', err);
});
process.on('exit', (code) => {
  console.error(`[Fatal] Process exiting with code ${code}, stack: ${new Error().stack}`);
});

import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import session from "express-session";
import { runMigrations } from 'stripe-replit-sync';
import { registerRoutes } from "./routes";
import { log } from "./vite";
import { tokenRefreshService } from "./tokenRefreshService";
import { redisHealthCheck, isRedisAvailable } from "./redis";
import { startWebhookQueueProcessor, stopWebhookQueueProcessor } from "./webhookQueue";
import { startStaleRequestChecker, stopStaleRequestChecker } from "./staleRequestChecker";
import { stopSSE } from "./notificationSSE";
import { getStripeSync } from "./stripeClient";
import { WebhookHandlers } from "./webhookHandlers";
import { createServer as createViteServer, createLogger } from "vite";
import viteConfig from "../vite.config";
import { nanoid } from "nanoid";
import fs from "fs";
import path from "path";
import type { Server } from "http";
import type { Express } from "express";

const viteLogger = createLogger();

// Express 5 compatible version of setupVite
async function setupViteExpress5(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
      },
    },
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  // Catch-all middleware to serve the SPA (no path = matches all routes not handled above)
  app.use(async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html",
      );

      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

// Express 5 compatible version of serveStatic
function serveStaticExpress5(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath));

  // Catch-all to serve index.html for SPA routes
  app.use((_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}

const app = express();

// Health check endpoint — must be registered before any other middleware
// so Replit's health probes get an immediate 200 during startup
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Initialize Stripe schema and sync data on startup
async function initStripe() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.log('DATABASE_URL not set, skipping Stripe initialization');
    return;
  }

  try {
    console.log('Initializing Stripe schema...');
    await runMigrations({ 
      databaseUrl,
      schema: 'stripe'
    });
    console.log('Stripe schema ready');

    const stripeSync = await getStripeSync();

    console.log('Setting up managed webhook...');
    const webhookBaseUrl = `https://${process.env.REPLIT_DOMAINS?.split(',')[0]}`;
    const webhookResult = await stripeSync.findOrCreateManagedWebhook(
      `${webhookBaseUrl}/api/stripe/webhook`);
    console.log(`Webhook configured: ${webhookResult?.webhook?.url || webhookBaseUrl + '/api/stripe/webhook'}`);

    console.log('Syncing Stripe data...');
    stripeSync.syncBackfill()
      .then(() => {
        console.log('Stripe data synced');
      })
      .catch((err: any) => {
        console.error('Error syncing Stripe data:', err);
      });
  } catch (error) {
    console.error('Failed to initialize Stripe:', error);
  }
}


// CRITICAL: Register Stripe webhook route BEFORE express.json()
// Webhook needs raw Buffer for signature verification
app.post(
  '/api/stripe/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const signature = req.headers['stripe-signature'];

    if (!signature) {
      return res.status(400).json({ error: 'Missing stripe-signature' });
    }

    try {
      const sig = Array.isArray(signature) ? signature[0] : signature;

      if (!Buffer.isBuffer(req.body)) {
        console.error('STRIPE WEBHOOK ERROR: req.body is not a Buffer');
        return res.status(500).json({ error: 'Webhook processing error' });
      }

      await WebhookHandlers.processWebhook(req.body as Buffer, sig);

      res.status(200).json({ received: true });
    } catch (error: any) {
      console.error('Webhook error:', error.message);
      res.status(400).json({ error: 'Webhook processing error' });
    }
  }
);

// FIXED: Add secure session middleware for OAuth state management
app.use(session({
  secret: process.env.SESSION_SECRET || process.env.JWT_SECRET!,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 1000 * 60 * 15, // 15 minutes for OAuth flow
    sameSite: 'lax' // FIXED: Changed from 'strict' to 'lax' for OAuth cross-site redirects
  }
}));

app.use(compression());

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(this, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupViteExpress5(app, server);
  } else {
    serveStaticExpress5(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
  }, () => {
    log(`serving on port ${port}`);

    // Fire Stripe init AFTER port is bound so health probes don't race with it
    initStripe().catch(err => console.error('[Startup] Stripe init failed:', err));
    
    // Log N8N webhook configuration status
    console.log('[Startup] N8N_WEBHOOK_GENERATE_SINGLE_POST:', process.env.N8N_WEBHOOK_GENERATE_SINGLE_POST ? 'configured' : 'NOT CONFIGURED');
    console.log('[Startup] N8N_WEBHOOK_GENERATE_BATCH_POSTS:', process.env.N8N_WEBHOOK_GENERATE_BATCH_POSTS ? 'configured' : 'NOT CONFIGURED');

    tokenRefreshService.start(60);
    startWebhookQueueProcessor();
    startStaleRequestChecker();

    if (isRedisAvailable()) {
      redisHealthCheck().then(healthy => {
        console.log(`[Startup] Redis: ${healthy ? 'connected' : 'FAILED TO CONNECT'}`);
      });
    } else {
      console.log('[Startup] Redis: NOT CONFIGURED (in-memory fallbacks active)');
    }
  });

  function gracefulShutdown(signal: string) {
    console.log(`[Shutdown] Received ${signal}, shutting down gracefully...`);
    
    tokenRefreshService.stop();
    stopWebhookQueueProcessor();
    stopStaleRequestChecker();
    stopSSE();

    server.close(() => {
      console.log('[Shutdown] HTTP server closed');
      process.exit(0);
    });

    setTimeout(() => {
      console.error('[Shutdown] Forced shutdown after timeout');
      process.exit(1);
    }, 10000);
  }

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
})();
