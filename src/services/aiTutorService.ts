import { GoogleGenAI } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  performanceRecords,
  questionOptions,
  questions,
  quizAttempts,
  studentAnswers,
  subjects,
  topics,
} from '../db/schema.ts';

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

export interface TutorReplyResult {
  reply: string;
  engineMode: 'gemini' | 'rule_based_fallback';
  modelLabel: string;
}

export async function generateTutorReply(params: {
  studentId: number | null;
  topicId: number | null;
  userMessage: string;
  mode?: 'ask' | 'simple' | 'example' | 'practice' | 'review_mistakes';
}): Promise<TutorReplyResult> {
  // Gather grounded context from PostgreSQL
  let topicContext = '';
  let topicTitle = 'General Computer Science & STEM';
  let learningMaterial = '';
  let subjectName = '';

  if (params.topicId) {
    const [topicRow] = await db
      .select()
      .from(topics)
      .where(eq(topics.id, params.topicId))
      .limit(1);
    if (topicRow) {
      topicTitle = topicRow.title;
      learningMaterial = topicRow.learningMaterial;
      const [subj] = await db
        .select()
        .from(subjects)
        .where(eq(subjects.id, topicRow.subjectId))
        .limit(1);
      subjectName = subj?.name ?? '';
      topicContext = `Subject: ${subjectName}\nTopic: ${topicRow.title}\nSummary: ${topicRow.summary}\nStudy Material:\n${topicRow.learningMaterial}`;
    }
  }

  let perfSummary = 'No quiz history recorded yet.';
  let recentMistakesText = 'No incorrect answers recorded yet.';

  if (params.studentId) {
    const perfRows = await db
      .select()
      .from(performanceRecords)
      .where(
        params.topicId
          ? and(
              eq(performanceRecords.studentId, params.studentId),
              eq(performanceRecords.topicId, params.topicId),
            )
          : eq(performanceRecords.studentId, params.studentId),
      )
      .limit(5);

    if (perfRows.length > 0) {
      perfSummary = perfRows
        .map(
          (p) =>
            `Topic #${p.topicId}: Accuracy ${p.accuracyPercent}%, Recent ${p.recentAccuracyPercent}%, Avg Response ${p.avgResponseTimeSeconds}s, Mastery: ${p.masteryLevel}`,
        )
        .join(' | ');
    }

    const mistakes = await db
      .select({
        questionText: questions.questionText,
        explanation: questions.explanation,
        difficulty: questions.difficulty,
        selectedOptionId: studentAnswers.selectedOptionId,
        questionId: questions.id,
      })
      .from(studentAnswers)
      .innerJoin(quizAttempts, eq(studentAnswers.attemptId, quizAttempts.id))
      .innerJoin(questions, eq(studentAnswers.questionId, questions.id))
      .where(
        params.topicId
          ? and(
              eq(quizAttempts.studentId, params.studentId),
              eq(studentAnswers.isCorrect, false),
              eq(quizAttempts.topicId, params.topicId),
            )
          : and(eq(quizAttempts.studentId, params.studentId), eq(studentAnswers.isCorrect, false)),
      )
      .orderBy(desc(studentAnswers.answeredAt))
      .limit(3);

    if (mistakes.length > 0) {
      const formattedMistakes: string[] = [];
      for (const m of mistakes) {
        const opts = await db
          .select()
          .from(questionOptions)
          .where(eq(questionOptions.questionId, m.questionId));
        const correct = opts.find((o) => o.isCorrect);
        const chosen = opts.find((o) => o.id === m.selectedOptionId);
        formattedMistakes.push(
          `Q: "${m.questionText}" | You answered: "${chosen?.optionText ?? 'Skipped'}" | Correct: "${correct?.optionText ?? 'N/A'}" | Why: ${m.explanation}`,
        );
      }
      recentMistakesText = formattedMistakes.join('\n');
    }
  }

  // Sample practice question from question bank if requested
  let sampleQuestionBlock = '';
  if (params.topicId) {
    const topicQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.topicId, params.topicId))
      .limit(2);
    if (topicQuestions[0]) {
      const opts = await db
        .select()
        .from(questionOptions)
        .where(eq(questionOptions.questionId, topicQuestions[0].id));
      sampleQuestionBlock = `Practice Question (${topicQuestions[0].difficulty}): ${topicQuestions[0].questionText}\nOptions: ${opts
        .map((o) => `${o.optionLabel}) ${o.optionText}`)
        .join(' | ')}`;
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = [
        `Student Request Mode: ${params.mode || 'ask'}`,
        `Student Question: ${params.userMessage}`,
        topicContext ? `\nCurriculum Context:\n${topicContext}` : '',
        `\nStudent Performance Telemetry:\n${perfSummary}`,
        `\nRecent Incorrect Answers:\n${recentMistakesText}`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Explainable AI Adaptive Tutor. Explain concepts clearly, step-by-step, tailored to the student performance context. Never invent fake scores. Keep responses structured, encouraging, concise (under 240 words), and include concrete examples when asked.',
        },
      });

      const text = response.text?.trim();
      if (text) {
        return {
          reply: text,
          engineMode: 'gemini',
          modelLabel: 'Gemini AI Tutor (Live)',
        };
      }
    } catch (err) {
      console.warn('Gemini API unavailable, falling back to rule-based tutor:', err);
    }
  }

  // Transparent, clearly labeled rule-based fallback
  const lower = params.userMessage.toLowerCase();
  const mode =
    params.mode ??
    (lower.includes('mistake') || lower.includes('wrong') || lower.includes('incorrect')
      ? 'review_mistakes'
      : lower.includes('example') || lower.includes('code')
      ? 'example'
      : lower.includes('practice') || lower.includes('question')
      ? 'practice'
      : lower.includes('simple') || lower.includes('easy') || lower.includes('eli5')
      ? 'simple'
      : 'ask');

  let reply = '';
  if (mode === 'review_mistakes') {
    reply =
      recentMistakesText === 'No incorrect answers recorded yet.'
        ? `Great news — you do not have any recorded mistakes${params.topicId ? ` in ${topicTitle}` : ''} yet! Complete a quiz in this topic and I will break down every missed question step by step.`
        : `Here is a review of your recent incorrect answers${params.topicId ? ` for ${topicTitle}` : ''}:\n\n${recentMistakesText}\n\nNext step: Focus on why the correct option satisfies the rule above, then retry a Medium practice set.`;
  } else if (mode === 'practice') {
    reply = sampleQuestionBlock
      ? `Here is a grounded practice question from your ${topicTitle} question bank:\n\n${sampleQuestionBlock}\n\nTry working through it and reply with your reasoning, or launch the full timed Quiz for ${topicTitle}.`
      : `Select a specific topic (such as Java Arrays or SQL Joins) from the topic selector above and I will pull a calibrated practice question directly from the database.`;
  } else if (mode === 'example') {
    reply = learningMaterial
      ? `Worked Guide for ${topicTitle} (${subjectName}):\n\n${learningMaterial.slice(0, 650)}\n\nTip: Trace each step with sample inputs on paper before running a timed quiz.`
      : `Here is a structured approach to working through examples:\n1. Identify the input constraints and expected output.\n2. Trace a small 3-element case by hand.\n3. Check edge cases (empty input, boundary index, or null values).\nSelect a topic in the dropdown to view topic-specific worked code and diagrams.`;
  } else if (mode === 'simple') {
    reply = learningMaterial
      ? `Simple Breakdown — ${topicTitle}:\n${learningMaterial.split('\n').slice(0, 4).join('\n')}\n\nYour current telemetry: ${perfSummary}`
      : `Simple Rule-Based Study Guide:\nBreak ${topicTitle} into 3 core ideas: (1) What problem it solves, (2) Its core syntax or formula, and (3) The top mistake students make under time pressure. Choose a specific topic above to inspect its curated notes.`;
  } else {
    reply = learningMaterial
      ? `Topic Notes for ${topicTitle} (${subjectName}):\n${learningMaterial.slice(0, 520)}\n\nPerformance Snapshot: ${perfSummary}\n\nAsk for "simple explanation", "worked example", "practice question", or "review mistakes" for targeted help.`
      : `I am running in transparent Rule-Based Tutor Mode (grounded in your database curriculum and quiz telemetry).\n\nYour current telemetry: ${perfSummary}\n\nSelect a topic above or ask me to explain a concept simply, show a worked example, give a practice question, or review your recent incorrect answers.`;
  }

  return {
    reply,
    engineMode: 'rule_based_fallback',
    modelLabel: 'Rule-Based Curriculum Tutor (Fallback)',
  };
}
