import type { Request, Response, NextFunction } from 'express';
import { rateLimitCheck } from './redis';

interface RateLimitConfig {
  windowSeconds: number;
  maxRequests: number;
  keyPrefix: string;
  keyExtractor?: (req: Request) => string;
}

const DEFAULT_CONFIGS: Record<string, RateLimitConfig> = {
  api: {
    windowSeconds: 60,
    maxRequests: parseInt(process.env.RATE_LIMIT_API_MAX || '100', 10),
    keyPrefix: 'rl:api',
  },
  auth: {
    windowSeconds: 60,
    maxRequests: parseInt(process.env.RATE_LIMIT_AUTH_MAX || '20', 10),
    keyPrefix: 'rl:auth',
  },
  ai: {
    windowSeconds: 60,
    maxRequests: parseInt(process.env.RATE_LIMIT_AI_MAX || '10', 10),
    keyPrefix: 'rl:ai',
  },
  webhook: {
    windowSeconds: 60,
    maxRequests: parseInt(process.env.RATE_LIMIT_WEBHOOK_MAX || '30', 10),
    keyPrefix: 'rl:webhook',
  },
};

function getClientKey(req: Request): string {
  if (req.user?.id) return `user:${req.user.id}`;
  if (req.user?.tenantId) return `tenant:${req.user.tenantId}`;
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip || 'unknown';
  return `ip:${ip}`;
}

export function rateLimit(configName: string = 'api', overrides?: Partial<RateLimitConfig>) {
  const baseConfig = DEFAULT_CONFIGS[configName] || DEFAULT_CONFIGS.api;
  const config = { ...baseConfig, ...overrides };

  return async (req: Request, res: Response, next: NextFunction) => {
    const clientKey = config.keyExtractor ? config.keyExtractor(req) : getClientKey(req);
    const key = `${config.keyPrefix}:${clientKey}`;

    const result = await rateLimitCheck(key, config.windowSeconds, config.maxRequests);

    res.set({
      'X-RateLimit-Limit': String(config.maxRequests),
      'X-RateLimit-Remaining': String(result.remaining),
      'X-RateLimit-Reset': String(Math.ceil(result.resetMs / 1000)),
    });

    if (!result.allowed) {
      return res.status(429).json({
        error: 'Too many requests',
        retryAfter: Math.ceil(result.resetMs / 1000),
      });
    }

    next();
  };
}

export function rateLimitByTenant(configName: string = 'api', overrides?: Partial<RateLimitConfig>) {
  return rateLimit(configName, {
    ...overrides,
    keyExtractor: (req: Request) => {
      if (req.user?.tenantId) return `tenant:${req.user.tenantId}`;
      return getClientKey(req);
    },
  });
}
