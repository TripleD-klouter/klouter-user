import type { Response } from 'express';

interface SSEClient {
  res: Response;
  userId: string;
  tenantId: string;
  connectedAt: number;
  lastPingAt: number;
}

const clients = new Map<string, SSEClient>();

const HEARTBEAT_INTERVAL_MS = 30000;
let heartbeatTimer: NodeJS.Timeout | null = null;

function clientKey(userId: string, connectionId: string): string {
  return `${userId}:${connectionId}`;
}

export function addSSEClient(
  res: Response,
  userId: string,
  tenantId: string,
  connectionId: string
): void {
  const key = clientKey(userId, connectionId);
  clients.set(key, {
    res,
    userId,
    tenantId,
    connectedAt: Date.now(),
    lastPingAt: Date.now(),
  });

  res.on('close', () => {
    clients.delete(key);
  });

  if (!heartbeatTimer) {
    startHeartbeat();
  }
}

export function removeSSEClient(userId: string, connectionId: string): void {
  clients.delete(clientKey(userId, connectionId));
}

export function broadcastNotification(
  tenantId: string,
  userId: string,
  notification: {
    id?: string;
    type: string;
    title: string;
    message: string;
    metadata?: any;
  }
): void {
  const event = JSON.stringify({
    type: 'notification',
    data: notification,
  });

  let sent = 0;
  const entries = Array.from(clients.entries());
  for (let i = 0; i < entries.length; i++) {
    const [key, client] = entries[i];
    if (client.tenantId === tenantId && client.userId === userId) {
      try {
        client.res.write(`data: ${event}\n\n`);
        sent++;
      } catch {
        clients.delete(key);
      }
    }
  }

  if (sent > 0) {
    console.log(`[SSE] Broadcast notification to ${sent} connection(s) for user ${userId.slice(0, 8)}...`);
  }
}

export function broadcastTenantEvent(
  tenantId: string,
  event: { type: string; data: any }
): void {
  const eventStr = JSON.stringify(event);
  let sent = 0;

  const entries = Array.from(clients.entries());
  for (let i = 0; i < entries.length; i++) {
    const [key, client] = entries[i];
    if (client.tenantId === tenantId) {
      try {
        client.res.write(`data: ${eventStr}\n\n`);
        sent++;
      } catch {
        clients.delete(key);
      }
    }
  }

  if (sent > 0) {
    console.log(`[SSE] Broadcast tenant event '${event.type}' to ${sent} connection(s)`);
  }
}

export function broadcastContentRequestUpdate(
  tenantId: string,
  update: {
    requestId: string;
    batchId?: string | null;
    status: string;
    progressDetail?: string | null;
    completedCount?: number;
    totalCount?: number;
  }
): void {
  broadcastTenantEvent(tenantId, {
    type: 'content_request_update',
    data: update,
  });
}

function startHeartbeat(): void {
  heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const entries = Array.from(clients.entries());
    for (let i = 0; i < entries.length; i++) {
      const [key, client] = entries[i];
      try {
        client.res.write(`:heartbeat\n\n`);
        client.lastPingAt = now;
      } catch {
        clients.delete(key);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
}

export function stopSSE(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  const entries = Array.from(clients.entries());
  for (let i = 0; i < entries.length; i++) {
    const [, client] = entries[i];
    try {
      client.res.end();
    } catch {}
  }
  clients.clear();
  console.log('[SSE] Stopped, all connections closed');
}

export function getSSEStats(): {
  totalConnections: number;
  uniqueUsers: number;
  uniqueTenants: number;
} {
  const users = new Set<string>();
  const tenants = new Set<string>();

  const allClients = Array.from(clients.values());
  for (let i = 0; i < allClients.length; i++) {
    users.add(allClients[i].userId);
    tenants.add(allClients[i].tenantId);
  }

  return {
    totalConnections: clients.size,
    uniqueUsers: users.size,
    uniqueTenants: tenants.size,
  };
}
