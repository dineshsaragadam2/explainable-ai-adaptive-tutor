import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  explanations,
  learningHistory,
  notifications,
  performanceRecords,
  quizAttempts,
  recommendations,
  studentAnswers,
  students,
  subjects,
  topics,
  type ExplanationFactor,
} from '../db/schema.ts';

export function determineRecommendedDifficulty(accuracyPercent: number): {
  difficulty: 'Easy' | 'Medium' | 'Hard';
  actionType: 'revise' | 'practice' | 'advance';
  masteryLevel: 'Beginner' | 'Developing' | 'Proficient' | 'Mastered';
} {
  if (accuracyPercent < 50) {
    return {
      difficulty: 'Easy',
      actionType: 'revise',
      masteryLevel: 'Beginner',
    };
  }
  if (accuracyPercent <= 70) {
    return {
      difficulty: 'Medium',
      actionType: 'practice',
      masteryLevel: 'Developing',
    };
  }
  if (accuracyPercent < 85) {
    return {
      difficulty: 'Hard',
      actionType: 'advance',
      masteryLevel: 'Proficient',
    };
  }
  return {
    difficulty: 'Hard',
    actionType: 'advance',
    masteryLevel: 'Mastered',
  };
}

export async function recomputeStudentAnalyticsAndRecommendations(
  studentId: number,
  userIdForNotifications?: number,
): Promise<void> {
  // Fetch all completed quiz attempts for this student ordered newest first
  const attempts = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.studentId, studentId), eq(quizAttempts.status, 'completed')))
    .orderBy(desc(quizAttempts.completedAt));

  if (attempts.length === 0) {
    return;
  }

  // Group attempts by topicId
  const byTopic = new Map<number, typeof attempts>();
  for (const att of attempts) {
    const arr = byTopic.get(att.topicId) ?? [];
    arr.push(att);
    byTopic.set(att.topicId, arr);
  }

  // Compute global baseline average response time for comparison
  const totalRespSum = attempts.reduce((acc, a) => acc + (a.avgResponseTimeSeconds || 0), 0);
  const globalAvgResponseTime = totalRespSum / attempts.length || 18;

  // Clear previous uncompleted recommendations for fresh rule evaluation
  await db
    .delete(recommendations)
    .where(and(eq(recommendations.studentId, studentId), eq(recommendations.isCompleted, false)));

  const allTopics = await db.select().from(topics);
  const allSubjects = await db.select().from(subjects);
  const topicMap = new Map(allTopics.map((t) => [t.id, t]));
  const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));

  const generatedRecs: Array<{
    topicId: number;
    subjectId: number;
    topicTitle: string;
    subjectName: string;
    priorityScore: number;
    recommendedDifficulty: 'Easy' | 'Medium' | 'Hard';
    actionType: 'revise' | 'practice' | 'advance';
    summaryReason: string;
    headline: string;
    factors: ExplanationFactor[];
    causalNote: string;
    conclusion: string;
  }> = [];

  for (const [topicId, topicAttempts] of byTopic.entries()) {
    const topic = topicMap.get(topicId);
    if (!topic) continue;
    const subject = subjectMap.get(topic.subjectId);
    if (!subject) continue;

    const totalQuestions = topicAttempts.reduce((s, a) => s + a.totalQuestions, 0);
    const totalCorrect = topicAttempts.reduce((s, a) => s + a.correctCount, 0);
    const totalIncorrect = topicAttempts.reduce((s, a) => s + a.incorrectCount, 0);
    const accuracyPercent = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 1000) / 10 : 0;

    // Recent accuracy: average of up to 2 most recent attempts
    const recentSlice = topicAttempts.slice(0, 2);
    const recentAccuracyPercent =
      Math.round(
        (recentSlice.reduce((s, a) => s + a.accuracyPercent, 0) / recentSlice.length) * 10,
      ) / 10;

    // Trend delta: newest attempt vs older baseline
    const trendDelta =
      topicAttempts.length >= 2
        ? Math.round((topicAttempts[0].accuracyPercent - topicAttempts[topicAttempts.length - 1].accuracyPercent) * 10) / 10
        : 0;

    const avgResponseTimeSeconds =
      Math.round(
        (topicAttempts.reduce((s, a) => s + a.avgResponseTimeSeconds, 0) / topicAttempts.length) * 10,
      ) / 10;

    const { difficulty, actionType, masteryLevel } = determineRecommendedDifficulty(accuracyPercent);

    // Upsert performance_records
    await db
      .insert(performanceRecords)
      .values({
        studentId,
        subjectId: topic.subjectId,
        topicId,
        attemptsCount: topicAttempts.length,
        totalAnswered: totalQuestions,
        totalCorrect,
        accuracyPercent,
        recentAccuracyPercent,
        avgResponseTimeSeconds,
        masteryLevel,
        trendDelta,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [performanceRecords.studentId, performanceRecords.topicId],
        set: {
          attemptsCount: topicAttempts.length,
          totalAnswered: totalQuestions,
          totalCorrect,
          accuracyPercent,
          recentAccuracyPercent,
          avgResponseTimeSeconds,
          masteryLevel,
          trendDelta,
          updatedAt: new Date(),
        },
      });

    // Compute priority score for adaptive recommendation ranking
    const responseRatio = globalAvgResponseTime > 0 ? avgResponseTimeSeconds / globalAvgResponseTime : 1;
    const responsePenalty = Math.max(0, Math.min(25, (responseRatio - 1) * 20));
    const declinePenalty = trendDelta < 0 ? Math.min(20, Math.abs(trendDelta) * 0.5) : 0;
    const accuracyGap = Math.max(0, 100 - accuracyPercent);
    const priorityScore = Math.round((accuracyGap * 0.65 + responsePenalty + declinePenalty) * 10) / 10;

    const responseSpeedLabel =
      responseRatio > 1.2 ? 'High' : responseRatio < 0.85 ? 'Fast' : 'Normal';

    const recentWindowQ = recentSlice.reduce((s, a) => s + a.totalQuestions, 0);
    const recentWindowWrong = recentSlice.reduce((s, a) => s + a.incorrectCount, 0);

    let summaryReason = '';
    if (accuracyPercent < 50) {
      summaryReason = `Your ${topic.title} accuracy is ${accuracyPercent}%, below the 50% foundational threshold. Revisiting Easy-level drills will rebuild core concepts.`;
    } else if (accuracyPercent <= 70) {
      summaryReason = `Your recent ${topic.title} accuracy is ${accuracyPercent}%, which is lower than your stronger ${subject.name} topics.`;
    } else {
      summaryReason = `You achieved ${accuracyPercent}% accuracy in ${topic.title}. Advancing to Hard-level problems will challenge deeper mastery.`;
    }

    const factors: ExplanationFactor[] = [
      {
        factor: 'Topic accuracy',
        value: `${accuracyPercent}%`,
        impact: accuracyPercent < 70 ? 'negative' : 'positive',
        weight: 0.45,
        description:
          accuracyPercent < 50
            ? 'Below 50% threshold — triggers foundational Easy rule.'
            : accuracyPercent <= 70
            ? 'Between 50% and 70% — triggers Medium consolidation rule.'
            : 'Above 70% threshold — triggers Hard mastery rule.',
      },
      {
        factor: 'Recent accuracy',
        value: `${recentAccuracyPercent}%`,
        impact:
          trendDelta < -2
            ? 'negative'
            : recentAccuracyPercent >= 70
            ? 'positive'
            : 'neutral',
        weight: 0.25,
        description:
          trendDelta < 0
            ? `Declined by ${Math.abs(trendDelta)}% compared to earlier attempts.`
            : trendDelta > 0
            ? `Improved by +${trendDelta}% over recent attempts.`
            : 'Steady recent score across latest quiz attempts.',
      },
      {
        factor: 'Average response time',
        value: `${responseSpeedLabel} (${avgResponseTimeSeconds}s/q)`,
        impact: responseRatio > 1.2 ? 'negative' : 'positive',
        weight: 0.15,
        description: `Compared against your ${Math.round(globalAvgResponseTime * 10) / 10}s/q cross-topic baseline.`,
      },
      {
        factor: 'Recent mistakes',
        value: `${recentWindowWrong}/${recentWindowQ}`,
        impact: recentWindowWrong > recentWindowQ * 0.35 ? 'negative' : 'neutral',
        weight: 0.15,
        description: `${totalIncorrect} cumulative incorrect answers across ${topicAttempts.length} attempt(s).`,
      },
    ];

    const causalNote =
      accuracyPercent < 50
        ? `Rule-based decision: Overall topic accuracy (${accuracyPercent}%) < 50% directly triggered Easy revision mode rather than simple correlation with study hours.`
        : accuracyPercent <= 70
        ? `Rule-based decision: Topic accuracy (${accuracyPercent}%) falls in the 50%–70% consolidation band; combined with ${recentWindowWrong}/${recentWindowQ} recent mistakes and ${responseSpeedLabel.toLowerCase()} response latency, Medium practice was selected.`
        : `Rule-based decision: Topic accuracy (${accuracyPercent}%) exceeds 70%, unlocking Hard-difficulty synthesis questions.`;

    const conclusion = `Therefore, the system recommends additional ${difficulty}-level ${topic.title} ${actionType === 'revise' ? 'revision' : actionType === 'advance' ? 'challenge' : 'practice'} before moving on.`;

    generatedRecs.push({
      topicId,
      subjectId: topic.subjectId,
      topicTitle: topic.title,
      subjectName: subject.name,
      priorityScore,
      recommendedDifficulty: difficulty,
      actionType,
      summaryReason,
      headline: `Why ${topic.title}?`,
      factors,
      causalNote,
      conclusion,
    });
  }

  // Also recommend up to 1 unattempted topic if student has fewer than 3 recommendations
  if (generatedRecs.length < 3) {
    const attemptedTopicIds = new Set(byTopic.keys());
    const nextTopic = allTopics.find((t) => !attemptedTopicIds.has(t.id));
    if (nextTopic) {
      const subject = subjectMap.get(nextTopic.subjectId);
      if (subject) {
        generatedRecs.push({
          topicId: nextTopic.id,
          subjectId: nextTopic.subjectId,
          topicTitle: nextTopic.title,
          subjectName: subject.name,
          priorityScore: 35,
          recommendedDifficulty: 'Easy',
          actionType: 'practice',
          summaryReason: `You have not yet attempted ${nextTopic.title} in ${subject.name}. Starting at Easy difficulty builds a baseline for adaptive calibration.`,
          headline: `Why ${nextTopic.title}?`,
          factors: [
            {
              factor: 'Topic attempts',
              value: '0 attempts',
              impact: 'neutral',
              weight: 0.6,
              description: 'No diagnostic baseline recorded yet for this topic.',
            },
            {
              factor: 'Curriculum sequence',
              value: `Topic #${nextTopic.sortOrder}`,
              impact: 'positive',
              weight: 0.4,
              description: `Next logical module in ${subject.name}.`,
            },
          ],
          causalNote:
            'Rule-based decision: Zero recorded attempts for this curriculum topic triggered an Easy-level baseline diagnostic recommendation.',
          conclusion: `Therefore, the system recommends starting with Easy-level ${nextTopic.title} practice to measure your initial mastery.`,
        });
      }
    }
  }

  // Sort by priorityScore descending and insert top 5 recommendations + explanations
  generatedRecs.sort((a, b) => b.priorityScore - a.priorityScore);
  const topRecs = generatedRecs.slice(0, 5);

  for (const item of topRecs) {
    const [insertedRec] = await db
      .insert(recommendations)
      .values({
        studentId,
        subjectId: item.subjectId,
        topicId: item.topicId,
        recommendedDifficulty: item.recommendedDifficulty,
        actionType: item.actionType,
        priorityScore: item.priorityScore,
        summaryReason: item.summaryReason,
        isCompleted: false,
      })
      .returning();

    await db.insert(explanations).values({
      recommendationId: insertedRec.id,
      studentId,
      topicId: item.topicId,
      engineType: 'rule_based',
      headline: item.headline,
      contributingFactors: item.factors,
      causalNote: item.causalNote,
      conclusion: item.conclusion,
    });
  }

  if (topRecs[0] && userIdForNotifications) {
    await db.insert(notifications).values({
      userId: userIdForNotifications,
      title: `New Adaptive Recommendation: ${topRecs[0].topicTitle}`,
      message: `${topRecs[0].recommendedDifficulty}-level ${topRecs[0].topicTitle} practice recommended based on your latest quiz performance.`,
      category: 'recommendation',
      isRead: false,
    });
  }
}

export async function getStudentIncorrectAnswers(studentId: number, topicId?: number) {
  const rows = await db
    .select({
      answerId: studentAnswers.id,
      questionId: studentAnswers.questionId,
      responseTimeSeconds: studentAnswers.responseTimeSeconds,
      answeredAt: studentAnswers.answeredAt,
      attemptTopicId: quizAttempts.topicId,
    })
    .from(studentAnswers)
    .innerJoin(quizAttempts, eq(studentAnswers.attemptId, quizAttempts.id))
    .where(
      topicId
        ? and(
            eq(quizAttempts.studentId, studentId),
            eq(studentAnswers.isCorrect, false),
            eq(quizAttempts.topicId, topicId),
          )
        : and(eq(quizAttempts.studentId, studentId), eq(studentAnswers.isCorrect, false)),
    )
    .orderBy(desc(studentAnswers.answeredAt))
    .limit(10);
  return rows;
}

export async function logLearningHistoryEvent(params: {
  studentId: number;
  subjectId?: number | null;
  topicId?: number | null;
  activityType: string;
  title: string;
  scorePercent?: number | null;
  performanceStatus?: string | null;
  details: string;
}): Promise<void> {
  await db.insert(learningHistory).values({
    studentId: params.studentId,
    subjectId: params.subjectId ?? null,
    topicId: params.topicId ?? null,
    activityType: params.activityType,
    title: params.title,
    scorePercent: params.scorePercent ?? null,
    performanceStatus: params.performanceStatus ?? null,
    details: params.details,
  });
}

export async function getOrCreateStudentIdForUser(userId: number): Promise<number> {
  const existing = await db
    .select()
    .from(students)
    .where(eq(students.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0].id;
  const [inserted] = await db.insert(students).values({ userId }).returning();
  return inserted.id;
}
