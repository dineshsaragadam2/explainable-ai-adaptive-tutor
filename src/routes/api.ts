import crypto from 'crypto';
import { Router, type Response } from 'express';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  explanations,
  learningHistory,
  notifications,
  parents,
  passwordResetTokens,
  performanceRecords,
  questionOptions,
  questions,
  quizAttempts,
  quizzes,
  recommendations,
  studentAnswers,
  studentParentLinks,
  students,
  subjects,
  teachers,
  topics,
  tutorMessages,
  users,
} from '../db/schema.ts';
import { ensureSeeded, seedSampleBaselineForStudent } from '../db/seed.ts';
import {
  createSessionToken,
  hashPassword,
  hashResetToken,
  verifyPassword,
} from '../lib/crypto.ts';
import {
  ensureRoleProfile,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  getOrCreateStudentIdForUser,
  logLearningHistoryEvent,
  recomputeStudentAnalyticsAndRecommendations,
} from '../services/adaptiveEngine.ts';
import { generateTutorReply } from '../services/aiTutorService.ts';

export const apiRouter = Router();

// Lazily ensure curriculum seed data exists on first API call
apiRouter.use(async (_req, res, next) => {
  try {
    await ensureSeeded();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err);
    res.status(500).json({ error: 'Database initialization failed. Please try again.' });
  }
});

// ==================== MODULE 1: AUTHENTICATION ====================

apiRouter.post('/auth/register', async (req, res) => {
  try {
    const { email, password, fullName, role, ageGroup, gradeLevel } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
      role?: string;
      ageGroup?: string;
      gradeLevel?: string;
    };

    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const safeRole = ['student', 'parent', 'teacher'].includes(role ?? '')
      ? (role as string)
      : 'student';

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const uid = `local-${crypto.randomUUID()}`;
    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash: hashPassword(password),
        fullName: fullName.trim(),
        role: safeRole,
        ageGroup: ageGroup || '16-18',
      })
      .returning();

    if (safeRole === 'student') {
      await db.insert(students).values({
        userId: created.id,
        gradeLevel: gradeLevel?.trim() || 'High School / Undergraduate',
      });
    } else {
      await ensureRoleProfile(created.id, safeRole);
    }

    await db.insert(notifications).values({
      userId: created.id,
      title: 'Account Created',
      message: 'Welcome to Explainable AI Adaptive Tutor! Start with a subject quiz to calibrate your adaptive path.',
      category: 'system',
      isRead: false,
    });

    const token = createSessionToken({
      uid: created.uid,
      userId: created.id,
      email: created.email,
      role: created.role,
    });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
        ageGroup: created.ageGroup,
        avatarUrl: created.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!found || !verifyPassword(password, found.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    await ensureRoleProfile(found.id, found.role);

    const token = createSessionToken({
      uid: found.uid,
      userId: found.id,
      email: found.email,
      role: found.role,
    });

    res.json({
      token,
      user: {
        id: found.id,
        uid: found.uid,
        email: found.email,
        fullName: found.fullName,
        role: found.role,
        ageGroup: found.ageGroup,
        avatarUrl: found.avatarUrl,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

apiRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!found) {
      res.json({
        message: 'If an account matches that email, a password reset code has been generated.',
      });
      return;
    }

    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await db.insert(passwordResetTokens).values({
      userId: found.id,
      tokenHash,
      expiresAt,
    });

    // Return resetToken in dev/academic preview so supervisor can test Password Reset page end-to-end
    res.json({
      message: 'Password reset code generated (valid for 30 minutes).',
      previewResetToken: rawToken,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Could not generate password reset request.' });
  }
});

apiRouter.post('/auth/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body as { token?: string; newPassword?: string };
    if (!token || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Valid reset token and a new password (min 6 chars) are required.' });
      return;
    }

    const tokenHash = hashResetToken(token.trim());
    const [resetRecord] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      res.status(400).json({ error: 'Reset token is invalid or has expired.' });
      return;
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, resetRecord.userId));

    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, resetRecord.id));

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    let studentProfile = null;
    if (userRow.role === 'student') {
      const [s] = await db
        .select()
        .from(students)
        .where(eq(students.userId, userRow.id))
        .limit(1);
      studentProfile = s ?? null;
    }

    res.json({
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        fullName: userRow.fullName,
        role: userRow.role,
        avatarUrl: userRow.avatarUrl,
        ageGroup: userRow.ageGroup,
        notificationPrefs: userRow.notificationPrefs,
        privacyPrefs: userRow.privacyPrefs,
        createdAt: userRow.createdAt,
      },
      studentProfile,
    });
  } catch (error) {
    console.error('Fetch me error:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

apiRouter.patch('/auth/role', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { role } = req.body as { role?: string };
    if (!role || !['student', 'parent', 'teacher', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ role })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    await ensureRoleProfile(updated.id, role);
    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role,
        avatarUrl: updated.avatarUrl,
        ageGroup: updated.ageGroup,
      },
    });
  } catch (error) {
    console.error('Role update error:', error);
    res.status(500).json({ error: 'Failed to update role.' });
  }
});

apiRouter.patch('/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const {
      fullName,
      ageGroup,
      gradeLevel,
      learningGoal,
      dailyTargetMinutes,
      notificationPrefs,
      privacyPrefs,
    } = req.body as Record<string, unknown>;

    const updates: Record<string, unknown> = {};
    if (typeof fullName === 'string' && fullName.trim()) updates['fullName'] = fullName.trim();
    if (typeof ageGroup === 'string') updates['ageGroup'] = ageGroup;
    if (notificationPrefs && typeof notificationPrefs === 'object') {
      updates['notificationPrefs'] = notificationPrefs;
    }
    if (privacyPrefs && typeof privacyPrefs === 'object') {
      updates['privacyPrefs'] = privacyPrefs;
    }

    const [updated] =
      Object.keys(updates).length > 0
        ? await db
            .update(users)
            .set(updates)
            .where(eq(users.id, req.authUser!.id))
            .returning()
        : await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);

    if (req.authUser!.role === 'student') {
      const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
      const studentUpdates: Record<string, unknown> = {};
      if (typeof gradeLevel === 'string') studentUpdates['gradeLevel'] = gradeLevel;
      if (typeof learningGoal === 'string') studentUpdates['learningGoal'] = learningGoal;
      if (typeof dailyTargetMinutes === 'number') {
        studentUpdates['dailyTargetMinutes'] = dailyTargetMinutes;
      }
      if (Object.keys(studentUpdates).length > 0) {
        await db.update(students).set(studentUpdates).where(eq(students.id, studentId));
      }
      if (
        privacyPrefs &&
        typeof privacyPrefs === 'object' &&
        'shareDetailedScoresWithParent' in privacyPrefs
      ) {
        await db
          .update(studentParentLinks)
          .set({
            shareDetailedScores: Boolean(
              (privacyPrefs as { shareDetailedScoresWithParent?: boolean })
                .shareDetailedScoresWithParent,
            ),
          })
          .where(eq(studentParentLinks.studentId, studentId));
      }
    }

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role,
        avatarUrl: updated.avatarUrl,
        ageGroup: updated.ageGroup,
        notificationPrefs: updated.notificationPrefs,
        privacyPrefs: updated.privacyPrefs,
      },
    });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

apiRouter.post('/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);

    if (userRow?.passwordHash && (!currentPassword || !verifyPassword(currentPassword, userRow.passwordHash))) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, req.authUser!.id));

    res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

apiRouter.post('/auth/load-sample-baseline', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    await seedSampleBaselineForStudent(studentId, req.authUser!.id);
    res.json({ message: 'Starter learning baseline loaded into your student record.' });
  } catch (error) {
    console.error('Load baseline error:', error);
    res.status(500).json({ error: 'Failed to load starter baseline.' });
  }
});

// ==================== MODULE 2: STUDENT DASHBOARD ====================

apiRouter.get('/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);

    const allSubjects = await db.select().from(subjects).orderBy(subjects.sortOrder);
    const allTopics = await db.select().from(topics).orderBy(topics.sortOrder);
    const allQuizzes = await db.select().from(quizzes);

    const perfRows = await db
      .select()
      .from(performanceRecords)
      .where(eq(performanceRecords.studentId, studentId));

    const attempts = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.studentId, studentId), eq(quizAttempts.status, 'completed')))
      .orderBy(desc(quizAttempts.completedAt));

    const recRows = await db
      .select()
      .from(recommendations)
      .where(and(eq(recommendations.studentId, studentId), eq(recommendations.isCompleted, false)))
      .orderBy(desc(recommendations.priorityScore));

    const expRows = await db
      .select()
      .from(explanations)
      .where(eq(explanations.studentId, studentId))
      .orderBy(desc(explanations.createdAt));

    const historyRows = await db
      .select()
      .from(learningHistory)
      .where(eq(learningHistory.studentId, studentId))
      .orderBy(desc(learningHistory.occurredAt))
      .limit(8);

    const topicMap = new Map(allTopics.map((t) => [t.id, t]));
    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
    const quizByTopic = new Map(allQuizzes.map((q) => [q.topicId, q]));

    // Overall progress & accuracy from real performance records
    const overallProgress =
      perfRows.length > 0
        ? Math.round(
            (perfRows.reduce((s, p) => s + p.accuracyPercent, 0) / perfRows.length) * 10,
          ) / 10
        : 0;

    const strongTopics = perfRows
      .filter((p) => p.accuracyPercent >= 70)
      .sort((a, b) => b.accuracyPercent - a.accuracyPercent)
      .map((p) => ({
        topicId: p.topicId,
        title: topicMap.get(p.topicId)?.title ?? 'Topic',
        subjectName: subjectMap.get(p.subjectId)?.name ?? 'Subject',
        accuracy: p.accuracyPercent,
        masteryLevel: p.masteryLevel,
      }));

    const weakTopics = perfRows
      .filter((p) => p.accuracyPercent < 70)
      .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
      .map((p) => ({
        topicId: p.topicId,
        title: topicMap.get(p.topicId)?.title ?? 'Topic',
        subjectName: subjectMap.get(p.subjectId)?.name ?? 'Subject',
        accuracy: p.accuracyPercent,
        masteryLevel: p.masteryLevel,
      }));

    // Subject-wise progress
    const subjectProgress = allSubjects.map((subj) => {
      const subjPerfs = perfRows.filter((p) => p.subjectId === subj.id);
      const subjTopics = allTopics.filter((t) => t.subjectId === subj.id);
      const avgAcc =
        subjPerfs.length > 0
          ? Math.round((subjPerfs.reduce((s, p) => s + p.accuracyPercent, 0) / subjPerfs.length) * 10) / 10
          : 0;
      return {
        subjectId: subj.id,
        name: subj.name,
        slug: subj.slug,
        accentColor: subj.accentColor,
        progressPercent: avgAcc,
        topicsCovered: subjPerfs.length,
        totalTopics: subjTopics.length,
      };
    });

    // Performance Overview chart series (chronological completed quiz attempts)
    const chronoAttempts = [...attempts].reverse().slice(-10);
    const performanceChart = chronoAttempts.map((a, idx) => ({
      label: topicMap.get(a.topicId)?.title ?? `Quiz ${idx + 1}`,
      date: a.completedAt ? new Date(a.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '',
      accuracy: a.accuracyPercent,
      attemptsCumulative: idx + 1,
      responseTime: a.avgResponseTimeSeconds,
    }));

    const topRec = recRows[0] ?? null;
    const topExp = topRec
      ? expRows.find((e) => e.recommendationId === topRec.id) ?? null
      : null;

    const topRecommendation = topRec
      ? {
          id: topRec.id,
          topicId: topRec.topicId,
          subjectId: topRec.subjectId,
          topicTitle: topicMap.get(topRec.topicId)?.title ?? 'Recommended Topic',
          subjectName: subjectMap.get(topRec.subjectId)?.name ?? 'Subject',
          recommendedDifficulty: topRec.recommendedDifficulty,
          actionType: topRec.actionType,
          summaryReason: topRec.summaryReason,
          quizId: quizByTopic.get(topRec.topicId)?.id ?? null,
        }
      : null;

    const recentActivity = historyRows.map((h) => ({
      id: h.id,
      occurredAt: h.occurredAt,
      activityType: h.activityType,
      title: h.title,
      subjectName: h.subjectId ? subjectMap.get(h.subjectId)?.name ?? '' : '',
      topicTitle: h.topicId ? topicMap.get(h.topicId)?.title ?? '' : '',
      scorePercent: h.scorePercent,
      performanceStatus: h.performanceStatus,
      details: h.details,
    }));

    res.json({
      hasAttempts: attempts.length > 0,
      overallProgress,
      totalAttempts: attempts.length,
      strongTopics,
      weakTopics,
      subjectProgress,
      performanceChart,
      topRecommendation,
      topExplanation: topExp,
      recentActivity,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard data.' });
  }
});

// ==================== MODULE 3 & 4: SUBJECTS & TOPICS ====================

apiRouter.get('/subjects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId =
      req.authUser!.role === 'student'
        ? await getOrCreateStudentIdForUser(req.authUser!.id)
        : null;

    const allSubjects = await db.select().from(subjects).orderBy(subjects.sortOrder);
    const allTopics = await db.select().from(topics).orderBy(topics.sortOrder);
    const allQuestions = await db.select().from(questions);
    const allQuizzes = await db.select().from(quizzes);
    const perfRows = studentId
      ? await db.select().from(performanceRecords).where(eq(performanceRecords.studentId, studentId))
      : [];

    const result = allSubjects.map((s) => {
      const sTopics = allTopics.filter((t) => t.subjectId === s.id);
      const sQuestions = allQuestions.filter((q) => q.subjectId === s.id);
      const sQuizzes = allQuizzes.filter((q) => q.subjectId === s.id);
      const sPerfs = perfRows.filter((p) => p.subjectId === s.id);
      const progress =
        sPerfs.length > 0
          ? Math.round((sPerfs.reduce((sum, p) => sum + p.accuracyPercent, 0) / sPerfs.length) * 10) / 10
          : 0;

      return {
        ...s,
        topicCount: sTopics.length,
        questionCount: sQuestions.length,
        quizCount: sQuizzes.length,
        progressPercent: progress,
      };
    });

    res.json({ subjects: result });
  } catch (error) {
    console.error('Subjects list error:', error);
    res.status(500).json({ error: 'Failed to load subjects.' });
  }
});

apiRouter.get('/subjects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const subjectId = Number(req.params['id']);
    if (!Number.isFinite(subjectId)) {
      res.status(400).json({ error: 'Invalid subject id.' });
      return;
    }

    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, subjectId))
      .limit(1);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const subjectTopics = await db
      .select()
      .from(topics)
      .where(eq(topics.subjectId, subjectId))
      .orderBy(topics.sortOrder);

    const subjectQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.subjectId, subjectId));

    const subjectQuizzes = await db
      .select()
      .from(quizzes)
      .where(eq(quizzes.subjectId, subjectId));

    const studentId =
      req.authUser!.role === 'student'
        ? await getOrCreateStudentIdForUser(req.authUser!.id)
        : null;
    const perfRows = studentId
      ? await db
          .select()
          .from(performanceRecords)
          .where(
            and(
              eq(performanceRecords.studentId, studentId),
              eq(performanceRecords.subjectId, subjectId),
            ),
          )
      : [];

    const perfByTopic = new Map(perfRows.map((p) => [p.topicId, p]));

    const enrichedTopics = subjectTopics.map((t) => {
      const perf = perfByTopic.get(t.id);
      const tQuestions = subjectQuestions.filter((q) => q.topicId === t.id);
      const tQuizzes = subjectQuizzes.filter((q) => q.topicId === t.id);
      return {
        ...t,
        questionCount: tQuestions.length,
        quizzes: tQuizzes,
        progressPercent: perf?.accuracyPercent ?? 0,
        masteryLevel: perf?.masteryLevel ?? 'Not Started',
        attemptsCount: perf?.attemptsCount ?? 0,
      };
    });

    res.json({ subject, topics: enrichedTopics });
  } catch (error) {
    console.error('Subject detail error:', error);
    res.status(500).json({ error: 'Failed to load subject details.' });
  }
});

apiRouter.get('/topics', requireAuth, async (_req, res) => {
  try {
    const allTopics = await db.select().from(topics).orderBy(topics.sortOrder);
    const allSubjects = await db.select().from(subjects);
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
    res.json({
      topics: allTopics.map((t) => ({
        ...t,
        subjectName: subjMap.get(t.subjectId)?.name ?? '',
      })),
    });
  } catch (error) {
    console.error('Topics list error:', error);
    res.status(500).json({ error: 'Failed to load topics.' });
  }
});

apiRouter.get('/topics/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const topicId = Number(req.params['id']);
    if (!Number.isFinite(topicId)) {
      res.status(400).json({ error: 'Invalid topic id.' });
      return;
    }

    const [topic] = await db.select().from(topics).where(eq(topics.id, topicId)).limit(1);
    if (!topic) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }

    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, topic.subjectId))
      .limit(1);

    const topicQuizzes = await db.select().from(quizzes).where(eq(quizzes.topicId, topicId));
    const topicQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.topicId, topicId));

    const studentId =
      req.authUser!.role === 'student'
        ? await getOrCreateStudentIdForUser(req.authUser!.id)
        : null;
    const [perf] = studentId
      ? await db
          .select()
          .from(performanceRecords)
          .where(
            and(
              eq(performanceRecords.studentId, studentId),
              eq(performanceRecords.topicId, topicId),
            ),
          )
          .limit(1)
      : [];

    res.json({
      topic,
      subject,
      quizzes: topicQuizzes,
      questionCount: topicQuestions.length,
      performance: perf ?? null,
    });
  } catch (error) {
    console.error('Topic detail error:', error);
    res.status(500).json({ error: 'Failed to load topic details.' });
  }
});

apiRouter.post('/topics/:id/study', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const topicId = Number(req.params['id']);
    const [topic] = await db.select().from(topics).where(eq(topics.id, topicId)).limit(1);
    if (!topic) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    await logLearningHistoryEvent({
      studentId,
      subjectId: topic.subjectId,
      topicId: topic.id,
      activityType: 'material_studied',
      title: `Studied ${topic.title}`,
      details: `Completed reading study material for ${topic.title}.`,
    });
    res.json({ message: 'Study session recorded in Learning History.' });
  } catch (error) {
    console.error('Topic study log error:', error);
    res.status(500).json({ error: 'Failed to log study session.' });
  }
});

// ==================== MODULE 6: QUIZZES & ASSESSMENTS ====================

apiRouter.get('/quizzes', requireAuth, async (_req, res) => {
  try {
    const allQuizzes = await db.select().from(quizzes);
    const allSubjects = await db.select().from(subjects);
    const allTopics = await db.select().from(topics);
    const allQuestions = await db.select().from(questions);

    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));

    const enriched = allQuizzes.map((qz) => {
      const qCount = allQuestions.filter((q) => q.topicId === qz.topicId).length;
      return {
        ...qz,
        questionCount: qCount,
        subjectName: subjMap.get(qz.subjectId)?.name ?? '',
        topicTitle: topicMap.get(qz.topicId)?.title ?? '',
      };
    });

    res.json({ quizzes: enriched });
  } catch (error) {
    console.error('Quizzes list error:', error);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

apiRouter.post('/quizzes/:id/start', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Number(req.params['id']);
    const requestedDifficulty = (req.body as { difficulty?: string })?.difficulty;
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }

    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    let topicQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.topicId, quiz.topicId));

    if (requestedDifficulty && ['Easy', 'Medium', 'Hard'].includes(requestedDifficulty)) {
      const filtered = topicQuestions.filter((q) => q.difficulty === requestedDifficulty);
      if (filtered.length >= 2) {
        topicQuestions = filtered;
      }
    }

    if (topicQuestions.length === 0) {
      res.status(400).json({ error: 'No questions available for this quiz yet.' });
      return;
    }

    const qIds = topicQuestions.map((q) => q.id);
    const opts = await db
      .select({
        id: questionOptions.id,
        questionId: questionOptions.questionId,
        optionLabel: questionOptions.optionLabel,
        optionText: questionOptions.optionText,
      })
      .from(questionOptions)
      .where(inArray(questionOptions.questionId, qIds));

    const [attempt] = await db
      .insert(quizAttempts)
      .values({
        studentId,
        quizId: quiz.id,
        subjectId: quiz.subjectId,
        topicId: quiz.topicId,
        status: 'in_progress',
        totalQuestions: topicQuestions.length,
        totalMarks: topicQuestions.reduce((s, q) => s + q.marks, 0),
      })
      .returning();

    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, quiz.subjectId))
      .limit(1);
    const [topic] = await db.select().from(topics).where(eq(topics.id, quiz.topicId)).limit(1);

    res.json({
      attemptId: attempt.id,
      quiz,
      subjectName: subject?.name ?? '',
      topicTitle: topic?.title ?? '',
      questions: topicQuestions.map((q) => ({
        id: q.id,
        questionText: q.questionText,
        difficulty: q.difficulty,
        marks: q.marks,
        options: opts
          .filter((o) => o.questionId === q.id)
          .sort((a, b) => a.optionLabel.localeCompare(b.optionLabel)),
      })),
    });
  } catch (error) {
    console.error('Start quiz error:', error);
    res.status(500).json({ error: 'Failed to start quiz.' });
  }
});

apiRouter.post('/quizzes/submit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, durationSeconds, answers } = req.body as {
      attemptId?: number;
      durationSeconds?: number;
      answers?: Array<{
        questionId: number;
        selectedOptionId: number | null;
        responseTimeSeconds?: number;
      }>;
    };

    if (!attemptId || !Array.isArray(answers)) {
      res.status(400).json({ error: 'attemptId and answers array are required.' });
      return;
    }

    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const [attempt] = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.studentId, studentId)))
      .limit(1);

    if (!attempt) {
      res.status(404).json({ error: 'Quiz attempt not found.' });
      return;
    }
    if (attempt.status === 'completed') {
      res.status(400).json({ error: 'Quiz attempt has already been submitted.' });
      return;
    }

    const topicQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.topicId, attempt.topicId));
    const qMap = new Map(topicQuestions.map((q) => [q.id, q]));

    const qIds = topicQuestions.map((q) => q.id);
    const allOpts = qIds.length
      ? await db
          .select()
          .from(questionOptions)
          .where(inArray(questionOptions.questionId, qIds))
      : [];

    let correctCount = 0;
    let earnedMarks = 0;
    let totalResponseTime = 0;
    const reviewItems: Array<{
      questionId: number;
      questionText: string;
      difficulty: string;
      selectedOptionId: number | null;
      selectedOptionText: string | null;
      correctOptionId: number | null;
      correctOptionText: string;
      isCorrect: boolean;
      explanation: string;
    }> = [];

    for (const ans of answers) {
      const q = qMap.get(ans.questionId);
      if (!q) continue;
      const qOpts = allOpts.filter((o) => o.questionId === q.id);
      const correctOpt = qOpts.find((o) => o.isCorrect);
      const selectedOpt = qOpts.find((o) => o.id === ans.selectedOptionId);
      const isCorrect = Boolean(selectedOpt && correctOpt && selectedOpt.id === correctOpt.id);
      const respSec = Math.max(1, Math.round((ans.responseTimeSeconds ?? 12) * 10) / 10);

      totalResponseTime += respSec;
      if (isCorrect) {
        correctCount += 1;
        earnedMarks += q.marks;
      }

      await db.insert(studentAnswers).values({
        attemptId: attempt.id,
        questionId: q.id,
        selectedOptionId: selectedOpt?.id ?? null,
        isCorrect,
        responseTimeSeconds: respSec,
      });

      reviewItems.push({
        questionId: q.id,
        questionText: q.questionText,
        difficulty: q.difficulty,
        selectedOptionId: selectedOpt?.id ?? null,
        selectedOptionText: selectedOpt ? `${selectedOpt.optionLabel}) ${selectedOpt.optionText}` : null,
        correctOptionId: correctOpt?.id ?? null,
        correctOptionText: correctOpt ? `${correctOpt.optionLabel}) ${correctOpt.optionText}` : '',
        isCorrect,
        explanation: q.explanation,
      });
    }

    const totalQuestions = answers.length || attempt.totalQuestions || 1;
    const incorrectCount = totalQuestions - correctCount;
    const accuracyPercent = Math.round((correctCount / totalQuestions) * 1000) / 10;
    const safeDuration = Math.max(1, Math.round(durationSeconds ?? totalResponseTime));
    const avgResponseTimeSeconds = Math.round((totalResponseTime / totalQuestions) * 10) / 10;
    const performanceStatus =
      accuracyPercent >= 75
        ? 'Strong'
        : accuracyPercent >= 55
        ? 'Average'
        : 'Needs Improvement';

    const [updatedAttempt] = await db
      .update(quizAttempts)
      .set({
        status: 'completed',
        totalQuestions,
        correctCount,
        incorrectCount,
        earnedMarks,
        accuracyPercent,
        durationSeconds: safeDuration,
        avgResponseTimeSeconds,
        performanceStatus,
        completedAt: new Date(),
      })
      .where(eq(quizAttempts.id, attempt.id))
      .returning();

    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)).limit(1);
    const [topic] = await db.select().from(topics).where(eq(topics.id, attempt.topicId)).limit(1);

    await logLearningHistoryEvent({
      studentId,
      subjectId: attempt.subjectId,
      topicId: attempt.topicId,
      activityType: 'quiz_completed',
      title: quiz?.title ?? `${topic?.title ?? 'Topic'} Quiz`,
      scorePercent: accuracyPercent,
      performanceStatus,
      details: `Scored ${correctCount}/${totalQuestions} (${accuracyPercent}%) in ${safeDuration}s.`,
    });

    await recomputeStudentAnalyticsAndRecommendations(studentId, req.authUser!.id);

    res.json({
      result: {
        attemptId: updatedAttempt.id,
        quizTitle: quiz?.title ?? 'Assessment',
        topicTitle: topic?.title ?? '',
        totalQuestions,
        correctCount,
        incorrectCount,
        totalMarks: updatedAttempt.totalMarks,
        earnedMarks,
        accuracyPercent,
        durationSeconds: safeDuration,
        avgResponseTimeSeconds,
        performanceStatus,
        reviewItems,
      },
    });
  } catch (error) {
    console.error('Submit quiz error:', error);
    res.status(500).json({ error: 'Failed to submit quiz.' });
  }
});

// ==================== MODULE 7: PERFORMANCE ANALYTICS ====================

apiRouter.get('/performance/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);

    const perfRows = await db
      .select()
      .from(performanceRecords)
      .where(eq(performanceRecords.studentId, studentId));

    const attempts = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.studentId, studentId), eq(quizAttempts.status, 'completed')))
      .orderBy(quizAttempts.completedAt);

    const answers = await db
      .select({
        isCorrect: studentAnswers.isCorrect,
        difficulty: questions.difficulty,
        responseTimeSeconds: studentAnswers.responseTimeSeconds,
      })
      .from(studentAnswers)
      .innerJoin(quizAttempts, eq(studentAnswers.attemptId, quizAttempts.id))
      .innerJoin(questions, eq(studentAnswers.questionId, questions.id))
      .where(eq(quizAttempts.studentId, studentId));

    const allSubjects = await db.select().from(subjects);
    const allTopics = await db.select().from(topics);
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));

    const totalAnswered = answers.length;
    const totalCorrect = answers.filter((a) => a.isCorrect).length;
    const overallAccuracy =
      totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 1000) / 10 : 0;
    const avgResponseTime =
      totalAnswered > 0
        ? Math.round(
            (answers.reduce((s, a) => s + a.responseTimeSeconds, 0) / totalAnswered) * 10,
          ) / 10
        : 0;

    const difficultyBreakdown = (['Easy', 'Medium', 'Hard'] as const).map((diff) => {
      const slice = answers.filter((a) => a.difficulty === diff);
      const right = slice.filter((a) => a.isCorrect).length;
      return {
        difficulty: diff,
        totalAnswered: slice.length,
        correctCount: right,
        accuracyPercent: slice.length > 0 ? Math.round((right / slice.length) * 1000) / 10 : 0,
      };
    });

    const trendSeries = attempts.map((a, i) => ({
      index: i + 1,
      label: topicMap.get(a.topicId)?.title ?? `Attempt ${i + 1}`,
      date: a.completedAt ? new Date(a.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '',
      accuracyPercent: a.accuracyPercent,
      avgResponseTimeSeconds: a.avgResponseTimeSeconds,
    }));

    const topicBreakdown = perfRows.map((p) => ({
      ...p,
      subjectName: subjMap.get(p.subjectId)?.name ?? '',
      topicTitle: topicMap.get(p.topicId)?.title ?? '',
    }));

    res.json({
      overallAccuracy,
      totalAttempts: attempts.length,
      totalAnswered,
      avgResponseTime,
      strongCount: perfRows.filter((p) => p.accuracyPercent >= 70).length,
      weakCount: perfRows.filter((p) => p.accuracyPercent < 70).length,
      difficultyBreakdown,
      trendSeries,
      topicBreakdown,
    });
  } catch (error) {
    console.error('Performance overview error:', error);
    res.status(500).json({ error: 'Failed to load performance analytics.' });
  }
});

apiRouter.get('/performance/topics', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const perfRows = await db
      .select()
      .from(performanceRecords)
      .where(eq(performanceRecords.studentId, studentId));
    const allTopics = await db.select().from(topics);
    const allSubjects = await db.select().from(subjects);
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));

    res.json({
      topics: perfRows.map((p) => ({
        ...p,
        topicTitle: topicMap.get(p.topicId)?.title ?? '',
        subjectName: subjMap.get(p.subjectId)?.name ?? '',
      })),
    });
  } catch (error) {
    console.error('Performance topics error:', error);
    res.status(500).json({ error: 'Failed to load topic performance.' });
  }
});

// ==================== MODULE 8 & 9: RECOMMENDATIONS & EXPLANATIONS ====================

apiRouter.get('/recommendations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const recs = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.studentId, studentId))
      .orderBy(desc(recommendations.priorityScore));

    const exps = await db
      .select()
      .from(explanations)
      .where(eq(explanations.studentId, studentId));

    const allSubjects = await db.select().from(subjects);
    const allTopics = await db.select().from(topics);
    const allQuizzes = await db.select().from(quizzes);
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));
    const quizMap = new Map(allQuizzes.map((q) => [q.topicId, q]));
    const expByRecId = new Map(exps.map((e) => [e.recommendationId, e]));

    res.json({
      recommendations: recs.map((r) => ({
        ...r,
        subjectName: subjMap.get(r.subjectId)?.name ?? '',
        topicTitle: topicMap.get(r.topicId)?.title ?? '',
        quizId: quizMap.get(r.topicId)?.id ?? null,
        explanation: expByRecId.get(r.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('Recommendations error:', error);
    res.status(500).json({ error: 'Failed to load recommendations.' });
  }
});

apiRouter.get('/recommendations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const recId = Number(req.params['id']);
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const [rec] = await db
      .select()
      .from(recommendations)
      .where(and(eq(recommendations.id, recId), eq(recommendations.studentId, studentId)))
      .limit(1);

    if (!rec) {
      res.status(404).json({ error: 'Recommendation not found.' });
      return;
    }

    const [exp] = await db
      .select()
      .from(explanations)
      .where(eq(explanations.recommendationId, rec.id))
      .limit(1);

    res.json({ recommendation: rec, explanation: exp ?? null });
  } catch (error) {
    console.error('Recommendation detail error:', error);
    res.status(500).json({ error: 'Failed to load recommendation.' });
  }
});

apiRouter.get('/explanations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const exps = await db
      .select()
      .from(explanations)
      .where(eq(explanations.studentId, studentId))
      .orderBy(desc(explanations.createdAt));

    const recs = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.studentId, studentId));
    const allTopics = await db.select().from(topics);
    const allSubjects = await db.select().from(subjects);

    const recMap = new Map(recs.map((r) => [r.id, r]));
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));

    res.json({
      explanations: exps.map((e) => {
        const rec = recMap.get(e.recommendationId);
        const topic = topicMap.get(e.topicId);
        const subj = topic ? subjMap.get(topic.subjectId) : undefined;
        return {
          ...e,
          topicTitle: topic?.title ?? '',
          subjectName: subj?.name ?? '',
          recommendedDifficulty: rec?.recommendedDifficulty ?? 'Medium',
          actionType: rec?.actionType ?? 'practice',
        };
      }),
    });
  } catch (error) {
    console.error('Explanations error:', error);
    res.status(500).json({ error: 'Failed to load AI explanations.' });
  }
});

// ==================== MODULE 10: AI LEARNING ASSISTANT ====================

apiRouter.get('/tutor/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(tutorMessages)
      .where(eq(tutorMessages.userId, req.authUser!.id))
      .orderBy(tutorMessages.createdAt)
      .limit(50);

    res.json({ messages: rows });
  } catch (error) {
    console.error('Tutor messages error:', error);
    res.status(500).json({ error: 'Failed to load tutor conversation.' });
  }
});

apiRouter.post('/tutor/ask', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { message, topicId, mode } = req.body as {
      message?: string;
      topicId?: number | null;
      mode?: 'ask' | 'simple' | 'example' | 'practice' | 'review_mistakes';
    };

    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Please enter a question for the AI tutor.' });
      return;
    }

    const studentId =
      req.authUser!.role === 'student'
        ? await getOrCreateStudentIdForUser(req.authUser!.id)
        : null;

    await db.insert(tutorMessages).values({
      userId: req.authUser!.id,
      topicId: topicId ?? null,
      role: 'user',
      content: message.trim(),
      engineMode: 'user_prompt',
    });

    const replyResult = await generateTutorReply({
      studentId,
      topicId: topicId ?? null,
      userMessage: message.trim(),
      mode,
    });

    const [savedAssistant] = await db
      .insert(tutorMessages)
      .values({
        userId: req.authUser!.id,
        topicId: topicId ?? null,
        role: 'assistant',
        content: replyResult.reply,
        engineMode: replyResult.engineMode,
      })
      .returning();

    if (studentId) {
      await logLearningHistoryEvent({
        studentId,
        topicId: topicId ?? null,
        activityType: 'tutor_session',
        title: 'AI Tutor Consultation',
        details: `Asked tutor (${replyResult.modelLabel}): "${message.trim().slice(0, 90)}"`,
      });
    }

    res.json({
      message: savedAssistant,
      modelLabel: replyResult.modelLabel,
    });
  } catch (error) {
    console.error('Tutor ask error:', error);
    res.status(500).json({ error: 'AI Tutor failed to generate a reply.' });
  }
});

// ==================== MODULE 11: LEARNING HISTORY & NOTIFICATIONS ====================

apiRouter.get('/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const studentId = await getOrCreateStudentIdForUser(req.authUser!.id);
    const subjectId = req.query['subjectId'] ? Number(req.query['subjectId']) : null;
    const topicId = req.query['topicId'] ? Number(req.query['topicId']) : null;
    const from = req.query['from'] ? new Date(String(req.query['from'])) : null;
    const to = req.query['to'] ? new Date(String(req.query['to'])) : null;

    const conditions = [eq(learningHistory.studentId, studentId)];
    if (subjectId && Number.isFinite(subjectId)) {
      conditions.push(eq(learningHistory.subjectId, subjectId));
    }
    if (topicId && Number.isFinite(topicId)) {
      conditions.push(eq(learningHistory.topicId, topicId));
    }
    if (from && !Number.isNaN(from.getTime())) {
      conditions.push(gte(learningHistory.occurredAt, from));
    }
    if (to && !Number.isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(learningHistory.occurredAt, to));
    }

    const rows = await db
      .select()
      .from(learningHistory)
      .where(and(...conditions))
      .orderBy(desc(learningHistory.occurredAt))
      .limit(100);

    const allSubjects = await db.select().from(subjects);
    const allTopics = await db.select().from(topics);
    const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
    const topicMap = new Map(allTopics.map((t) => [t.id, t]));

    res.json({
      history: rows.map((h) => ({
        ...h,
        subjectName: h.subjectId ? subjMap.get(h.subjectId)?.name ?? 'General' : 'General',
        topicTitle: h.topicId ? topicMap.get(h.topicId)?.title ?? 'General' : 'General',
      })),
    });
  } catch (error) {
    console.error('Learning history error:', error);
    res.status(500).json({ error: 'Failed to load learning history.' });
  }
});

apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notifications error:', error);
    res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

// ==================== MODULE 12: PARENT DASHBOARD (PRIVACY-GATED) ====================

apiRouter.get(
  '/parent/overview',
  requireAuth,
  requireRole('parent', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const [parentRow] = await db
        .select()
        .from(parents)
        .where(eq(parents.userId, req.authUser!.id))
        .limit(1);

      if (!parentRow) {
        res.json({ linkedStudents: [] });
        return;
      }

      const links = await db
        .select()
        .from(studentParentLinks)
        .where(
          and(
            eq(studentParentLinks.parentId, parentRow.id),
            eq(studentParentLinks.status, 'active'),
            eq(studentParentLinks.consentApproved, true),
          ),
        );

      const allTopics = await db.select().from(topics);
      const allSubjects = await db.select().from(subjects);
      const topicMap = new Map(allTopics.map((t) => [t.id, t]));
      const subjMap = new Map(allSubjects.map((s) => [s.id, s]));

      const linkedStudents = [];
      for (const link of links) {
        const [student] = await db
          .select()
          .from(students)
          .where(eq(students.id, link.studentId))
          .limit(1);
        if (!student) continue;
        const [studentUser] = await db
          .select()
          .from(users)
          .where(eq(users.id, student.userId))
          .limit(1);
        if (!studentUser) continue;

        const perfRows = await db
          .select()
          .from(performanceRecords)
          .where(eq(performanceRecords.studentId, student.id));

        const attempts = await db
          .select()
          .from(quizAttempts)
          .where(and(eq(quizAttempts.studentId, student.id), eq(quizAttempts.status, 'completed')))
          .orderBy(desc(quizAttempts.completedAt))
          .limit(8);

        const recs = await db
          .select()
          .from(recommendations)
          .where(eq(recommendations.studentId, student.id))
          .orderBy(desc(recommendations.priorityScore))
          .limit(3);

        const overallProgress =
          perfRows.length > 0
            ? Math.round(
                (perfRows.reduce((s, p) => s + p.accuracyPercent, 0) / perfRows.length) * 10,
              ) / 10
            : 0;

        const shareScores =
          link.shareDetailedScores && studentUser.privacyPrefs.shareDetailedScoresWithParent;

        linkedStudents.push({
          linkId: link.id,
          relationship: link.relationship,
          studentId: student.id,
          fullName: studentUser.fullName,
          email: studentUser.email,
          ageGroup: studentUser.ageGroup,
          gradeLevel: student.gradeLevel,
          shareDetailedScores: shareScores,
          overallProgress,
          learningConsistency: `${attempts.length} completed assessment(s)`,
          strongTopics: perfRows
            .filter((p) => p.accuracyPercent >= 70)
            .map((p) => ({
              title: topicMap.get(p.topicId)?.title ?? '',
              accuracy: shareScores ? p.accuracyPercent : null,
            })),
          weakTopics: perfRows
            .filter((p) => p.accuracyPercent < 70)
            .map((p) => ({
              title: topicMap.get(p.topicId)?.title ?? '',
              accuracy: shareScores ? p.accuracyPercent : null,
            })),
          completedAssessments: shareScores
            ? attempts.map((a) => ({
                id: a.id,
                topicTitle: topicMap.get(a.topicId)?.title ?? '',
                subjectName: subjMap.get(a.subjectId)?.name ?? '',
                accuracyPercent: a.accuracyPercent,
                performanceStatus: a.performanceStatus,
                completedAt: a.completedAt,
              }))
            : [],
          recommendations: recs.map((r) => ({
            topicTitle: topicMap.get(r.topicId)?.title ?? '',
            recommendedDifficulty: r.recommendedDifficulty,
            summaryReason: r.summaryReason,
          })),
        });
      }

      res.json({ linkedStudents });
    } catch (error) {
      console.error('Parent overview error:', error);
      res.status(500).json({ error: 'Failed to load linked student summary.' });
    }
  },
);

apiRouter.post(
  '/parent/link-student',
  requireAuth,
  requireRole('parent', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const { studentEmail, relationship } = req.body as {
        studentEmail?: string;
        relationship?: string;
      };
      if (!studentEmail) {
        res.status(400).json({ error: 'Student email is required.' });
        return;
      }

      const [studentUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.email, studentEmail.trim().toLowerCase()), eq(users.role, 'student')))
        .limit(1);

      if (!studentUser) {
        res.status(404).json({ error: 'No student account found with that email.' });
        return;
      }

      const [studentRow] = await db
        .select()
        .from(students)
        .where(eq(students.userId, studentUser.id))
        .limit(1);
      if (!studentRow) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }

      if (!studentRow.consentGiven) {
        res.status(403).json({
          error: 'Student has disabled guardian data sharing in privacy settings.',
        });
        return;
      }

      await ensureRoleProfile(req.authUser!.id, 'parent');
      const [parentRow] = await db
        .select()
        .from(parents)
        .where(eq(parents.userId, req.authUser!.id))
        .limit(1);

      await db
        .insert(studentParentLinks)
        .values({
          studentId: studentRow.id,
          parentId: parentRow.id,
          relationship: relationship?.trim() || 'Guardian',
          status: 'active',
          shareDetailedScores: studentUser.privacyPrefs.shareDetailedScoresWithParent,
          consentApproved: studentRow.consentGiven,
        })
        .onConflictDoNothing();

      res.json({ message: `Linked to ${studentUser.fullName} successfully.` });
    } catch (error) {
      console.error('Link student error:', error);
      res.status(500).json({ error: 'Failed to link student.' });
    }
  },
);

// ==================== MODULE 13: TEACHER / ADMIN MANAGEMENT ====================

apiRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (_req, res) => {
    try {
      const studentUsers = await db
        .select()
        .from(users)
        .where(eq(users.role, 'student'));
      const allStudents = await db.select().from(students);
      const allPerfs = await db.select().from(performanceRecords);
      const allAttempts = await db
        .select()
        .from(quizAttempts)
        .where(eq(quizAttempts.status, 'completed'));
      const allSubjects = await db.select().from(subjects).orderBy(subjects.sortOrder);
      const allTopics = await db.select().from(topics).orderBy(topics.sortOrder);

      const studentList = allStudents.map((s) => {
        const u = studentUsers.find((usr) => usr.id === s.userId);
        const allowAnalytics = u?.privacyPrefs.allowTeacherAnalytics ?? true;
        const perfs = allPerfs.filter((p) => p.studentId === s.id);
        const attempts = allAttempts.filter((a) => a.studentId === s.id);
        const avgAccuracy =
          perfs.length > 0
            ? Math.round((perfs.reduce((sum, p) => sum + p.accuracyPercent, 0) / perfs.length) * 10) / 10
            : 0;
        return {
          studentId: s.id,
          fullName: u?.fullName ?? 'Student',
          email: u?.email ?? '',
          gradeLevel: s.gradeLevel,
          attemptsCount: attempts.length,
          overallAccuracy: allowAnalytics ? avgAccuracy : null,
          analyticsRestricted: !allowAnalytics,
        };
      });

      res.json({
        students: studentList,
        subjects: allSubjects,
        topics: allTopics,
        totalCompletedQuizzes: allAttempts.length,
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Failed to load management analytics.' });
    }
  },
);

apiRouter.get(
  '/admin/questions',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const topicId = req.query['topicId'] ? Number(req.query['topicId']) : null;
      const rows = topicId
        ? await db.select().from(questions).where(eq(questions.topicId, topicId))
        : await db.select().from(questions).orderBy(desc(questions.id));

      const qIds = rows.map((q) => q.id);
      const opts = qIds.length
        ? await db
            .select()
            .from(questionOptions)
            .where(inArray(questionOptions.questionId, qIds))
        : [];
      const allTopics = await db.select().from(topics);
      const allSubjects = await db.select().from(subjects);
      const topicMap = new Map(allTopics.map((t) => [t.id, t]));
      const subjMap = new Map(allSubjects.map((s) => [s.id, s]));

      res.json({
        questions: rows.map((q) => ({
          ...q,
          subjectName: subjMap.get(q.subjectId)?.name ?? '',
          topicTitle: topicMap.get(q.topicId)?.title ?? '',
          options: opts.filter((o) => o.questionId === q.id),
        })),
      });
    } catch (error) {
      console.error('Admin questions error:', error);
      res.status(500).json({ error: 'Failed to load question bank.' });
    }
  },
);

apiRouter.post(
  '/admin/questions',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        subjectId,
        topicId,
        questionText,
        explanation,
        difficulty,
        marks,
        options,
        correctIndex,
      } = req.body as {
        subjectId?: number;
        topicId?: number;
        questionText?: string;
        explanation?: string;
        difficulty?: string;
        marks?: number;
        options?: string[];
        correctIndex?: number;
      };

      if (
        !subjectId ||
        !topicId ||
        !questionText ||
        !explanation ||
        !Array.isArray(options) ||
        options.length !== 4
      ) {
        res.status(400).json({ error: 'All question fields and 4 options are required.' });
        return;
      }

      const [created] = await db
        .insert(questions)
        .values({
          subjectId,
          topicId,
          questionText: questionText.trim(),
          explanation: explanation.trim(),
          difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty ?? '')
            ? (difficulty as string)
            : 'Medium',
          marks: marks ?? 1,
          createdByUserId: req.authUser!.id,
        })
        .returning();

      const labels = ['A', 'B', 'C', 'D'];
      for (let i = 0; i < 4; i++) {
        await db.insert(questionOptions).values({
          questionId: created.id,
          optionLabel: labels[i],
          optionText: options[i].trim(),
          isCorrect: i === (correctIndex ?? 0),
        });
      }

      res.status(201).json({ question: created });
    } catch (error) {
      console.error('Create question error:', error);
      res.status(500).json({ error: 'Failed to create question.' });
    }
  },
);

apiRouter.delete(
  '/admin/questions/:id',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(questions).where(eq(questions.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete question error:', error);
      res.status(500).json({ error: 'Failed to delete question.' });
    }
  },
);

apiRouter.post(
  '/admin/subjects',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const { name, description, difficultyLevel } = req.body as {
        name?: string;
        description?: string;
        difficultyLevel?: string;
      };
      if (!name || !description) {
        res.status(400).json({ error: 'Subject name and description are required.' });
        return;
      }
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const [created] = await db
        .insert(subjects)
        .values({
          slug: `${slug}-${Date.now().toString(36)}`,
          name: name.trim(),
          description: description.trim(),
          difficultyLevel: difficultyLevel || 'Intermediate',
          accentColor: '#3478F6',
        })
        .returning();
      res.status(201).json({ subject: created });
    } catch (error) {
      console.error('Create subject error:', error);
      res.status(500).json({ error: 'Failed to create subject.' });
    }
  },
);

apiRouter.post(
  '/admin/topics',
  requireAuth,
  requireRole('teacher', 'admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const { subjectId, title, summary, learningMaterial, recommendedDifficulty } = req.body as {
        subjectId?: number;
        title?: string;
        summary?: string;
        learningMaterial?: string;
        recommendedDifficulty?: string;
      };
      if (!subjectId || !title || !summary) {
        res.status(400).json({ error: 'Subject, topic title, and summary are required.' });
        return;
      }
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const [created] = await db
        .insert(topics)
        .values({
          subjectId,
          slug: `${slug}-${Date.now().toString(36)}`,
          title: title.trim(),
          summary: summary.trim(),
          learningMaterial: learningMaterial?.trim() || summary.trim(),
          recommendedDifficulty: recommendedDifficulty || 'Medium',
        })
        .returning();

      await db.insert(quizzes).values({
        subjectId,
        topicId: created.id,
        title: `${created.title} Adaptive Assessment`,
        description: `Assessment for ${created.title}.`,
        difficulty: created.recommendedDifficulty,
        timeLimitSeconds: 300,
        questionCount: 0,
      });

      res.status(201).json({ topic: created });
    } catch (error) {
      console.error('Create topic error:', error);
      res.status(500).json({ error: 'Failed to create topic.' });
    }
  },
);
