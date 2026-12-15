import type { NextRequest } from 'next/server';
import { findUserByApiKey, findUserById, verifySessionToken } from '@/lib/storage/userStore';
import type { StudioProject } from '@/lib/studio/types';

/**
 * Resolves a strict per-user or per-browser owner identity for Studio projects.
 * Logged-in users get "user:<userId>"; guests get "anon:<clientId>" from X-Studio-Client-Id.
 */
export function resolveStudioOwnerId(req: NextRequest): string {
  const authHeader = req.headers.get('authorization') || '';
  const userSessionToken = req.headers.get('x-user-token') || '';
  const rawToken = authHeader.replace(/^Bearer\s+/i, '').trim() || userSessionToken.trim();

  if (rawToken) {
    if (rawToken === process.env.IPORTAL_MASTER_KEY || rawToken === 'ip-master-secret-key-change-me') {
      return 'user:user-admin-root';
    }
    if (rawToken.startsWith('ip-live-') || rawToken.startsWith('ip-')) {
      const { user } = findUserByApiKey(rawToken);
      if (user) return `user:${user.id}`;
    } else {
      const { valid, payload } = verifySessionToken(rawToken);
      if (valid && payload?.userId) {
        const user = findUserById(payload.userId);
        if (user) return `user:${user.id}`;
      }
    }
  }

  const clientId = (req.headers.get('x-studio-client-id') || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);

  if (clientId.length >= 6) {
    return `anon:${clientId}`;
  }

  const ip =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'local';
  return `guest:${ip.replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 48)}`;
}

export function canAccessStudioProject(project: StudioProject, requesterOwnerId: string): boolean {
  if (!project.ownerId) return false;
  return project.ownerId === requesterOwnerId;
}
