import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/crypto.ts';
import { db } from '../db/index.ts';
import { parents, students, teachers, users } from '../db/schema.ts';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  avatarUrl: string | null;
  ageGroup: string | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export async function ensureRoleProfile(userId: number, role: string): Promise<void> {
  if (role === 'student') {
    await db
      .insert(students)
      .values({ userId })
      .onConflictDoNothing({ target: students.userId });
  } else if (role === 'parent') {
    await db
      .insert(parents)
      .values({ userId })
      .onConflictDoNothing({ target: parents.userId });
  } else if (role === 'teacher' || role === 'admin') {
    await db
      .insert(teachers)
      .values({ userId })
      .onConflictDoNothing({ target: teachers.userId });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    if (token.startsWith('app.')) {
      const session = verifySessionToken(token);
      if (!session) {
        res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
        return;
      }
      const [found] = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      if (!found) {
        res.status(401).json({ error: 'Unauthorized: User not found' });
        return;
      }
      req.authUser = {
        id: found.id,
        uid: found.uid,
        email: found.email,
        fullName: found.fullName,
        role: found.role,
        avatarUrl: found.avatarUrl,
        ageGroup: found.ageGroup,
      };
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? `${decoded.uid}@firebase.local`;
    const fullName = decoded.name || email.split('@')[0] || 'Learner';
    const avatarUrl = decoded.picture ?? null;

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    let userRecord = existing[0];
    if (!userRecord) {
      const byEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (byEmail[0]) {
        const updated = await db
          .update(users)
          .set({ uid: decoded.uid, avatarUrl: avatarUrl ?? byEmail[0].avatarUrl })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        userRecord = updated[0];
      } else {
        const inserted = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            email,
            fullName,
            role: 'student',
            avatarUrl,
          })
          .returning();
        userRecord = inserted[0];
        await ensureRoleProfile(userRecord.id, userRecord.role);
      }
    }

    req.authUser = {
      id: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      fullName: userRecord.fullName,
      role: userRecord.role,
      avatarUrl: userRecord.avatarUrl,
      ageGroup: userRecord.ageGroup,
    };
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Forbidden: Requires ${allowedRoles.join(' or ')} role`,
      });
      return;
    }
    next();
  };
};
