import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface NotificationPrefs {
  quizReminders: boolean;
  recommendationAlerts: boolean;
  weeklyDigest: boolean;
  parentUpdates: boolean;
}

export interface PrivacyPrefs {
  shareDetailedScoresWithParent: boolean;
  allowTeacherAnalytics: boolean;
  ageAppropriateMode: boolean;
}

export interface ExplanationFactor {
  factor: string;
  value: string;
  impact: 'positive' | 'negative' | 'neutral';
  weight: number;
  description: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('student'), // 'student' | 'parent' | 'teacher' | 'admin'
  avatarUrl: text('avatar_url'),
  ageGroup: text('age_group').default('16-18'),
  notificationPrefs: jsonb('notification_prefs')
    .$type<NotificationPrefs>()
    .notNull()
    .default({
      quizReminders: true,
      recommendationAlerts: true,
      weeklyDigest: true,
      parentUpdates: true,
    }),
  privacyPrefs: jsonb('privacy_prefs')
    .$type<PrivacyPrefs>()
    .notNull()
    .default({
      shareDetailedScoresWithParent: true,
      allowTeacherAnalytics: true,
      ageAppropriateMode: false,
    }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  gradeLevel: text('grade_level').notNull().default('Undergraduate / CS Track'),
  learningGoal: text('learning_goal').notNull().default('Master core programming & problem solving'),
  dailyTargetMinutes: integer('daily_target_minutes').notNull().default(45),
  consentGiven: boolean('consent_given').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const parents = pgTable('parents', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  phone: text('phone'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  department: text('department').notNull().default('Computer Science & Engineering'),
  specialization: text('specialization').notNull().default('Adaptive Curriculum Design'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studentParentLinks = pgTable(
  'student_parent_links',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    parentId: integer('parent_id')
      .references(() => parents.id, { onDelete: 'cascade' })
      .notNull(),
    relationship: text('relationship').notNull().default('Guardian'),
    status: text('status').notNull().default('active'), // 'active' | 'pending' | 'revoked'
    shareDetailedScores: boolean('share_detailed_scores').notNull().default(true),
    consentApproved: boolean('consent_approved').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('student_parent_unique_idx').on(table.studentId, table.parentId),
  ],
);

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  iconName: text('icon_name').notNull().default('BookOpen'),
  difficultyLevel: text('difficulty_level').notNull().default('Intermediate'),
  accentColor: text('accent_color').notNull().default('#3478F6'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const topics = pgTable(
  'topics',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    learningMaterial: text('learning_material').notNull(),
    recommendedDifficulty: text('recommended_difficulty').notNull().default('Medium'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('topics_subject_slug_idx').on(table.subjectId, table.slug),
  ],
);

export const questions = pgTable(
  'questions',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: integer('topic_id')
      .references(() => topics.id, { onDelete: 'cascade' })
      .notNull(),
    questionText: text('question_text').notNull(),
    explanation: text('explanation').notNull(),
    difficulty: text('difficulty').notNull().default('Medium'), // 'Easy' | 'Medium' | 'Hard'
    marks: integer('marks').notNull().default(1),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('questions_topic_difficulty_idx').on(table.topicId, table.difficulty),
  ],
);

export const questionOptions = pgTable('question_options', {
  id: serial('id').primaryKey(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  optionLabel: text('option_label').notNull(), // 'A' | 'B' | 'C' | 'D'
  optionText: text('option_text').notNull(),
  isCorrect: boolean('is_correct').notNull().default(false),
});

export const quizzes = pgTable('quizzes', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id')
    .references(() => topics.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  difficulty: text('difficulty').notNull().default('Adaptive'), // 'Easy' | 'Medium' | 'Hard' | 'Adaptive'
  timeLimitSeconds: integer('time_limit_seconds').notNull().default(300),
  questionCount: integer('question_count').notNull().default(5),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    quizId: integer('quiz_id')
      .references(() => quizzes.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: integer('topic_id')
      .references(() => topics.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
    totalQuestions: integer('total_questions').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    incorrectCount: integer('incorrect_count').notNull().default(0),
    totalMarks: integer('total_marks').notNull().default(0),
    earnedMarks: integer('earned_marks').notNull().default(0),
    accuracyPercent: real('accuracy_percent').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    avgResponseTimeSeconds: real('avg_response_time_seconds').notNull().default(0),
    performanceStatus: text('performance_status').notNull().default('Average'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('quiz_attempts_student_idx').on(table.studentId, table.completedAt),
  ],
);

export const studentAnswers = pgTable('student_answers', {
  id: serial('id').primaryKey(),
  attemptId: integer('attempt_id')
    .references(() => quizAttempts.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  selectedOptionId: integer('selected_option_id').references(
    () => questionOptions.id,
    { onDelete: 'set null' },
  ),
  isCorrect: boolean('is_correct').notNull().default(false),
  responseTimeSeconds: real('response_time_seconds').notNull().default(0),
  answeredAt: timestamp('answered_at').defaultNow().notNull(),
});

export const performanceRecords = pgTable(
  'performance_records',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: integer('topic_id')
      .references(() => topics.id, { onDelete: 'cascade' })
      .notNull(),
    attemptsCount: integer('attempts_count').notNull().default(0),
    totalAnswered: integer('total_answered').notNull().default(0),
    totalCorrect: integer('total_correct').notNull().default(0),
    accuracyPercent: real('accuracy_percent').notNull().default(0),
    recentAccuracyPercent: real('recent_accuracy_percent').notNull().default(0),
    avgResponseTimeSeconds: real('avg_response_time_seconds').notNull().default(0),
    masteryLevel: text('mastery_level').notNull().default('Developing'),
    trendDelta: real('trend_delta').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('performance_student_topic_idx').on(table.studentId, table.topicId),
  ],
);

export const recommendations = pgTable('recommendations', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id')
    .references(() => topics.id, { onDelete: 'cascade' })
    .notNull(),
  recommendedDifficulty: text('recommended_difficulty').notNull(), // 'Easy' | 'Medium' | 'Hard'
  actionType: text('action_type').notNull().default('practice'), // 'practice' | 'revise' | 'advance'
  priorityScore: real('priority_score').notNull().default(0),
  summaryReason: text('summary_reason').notNull(),
  isCompleted: boolean('is_completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const explanations = pgTable('explanations', {
  id: serial('id').primaryKey(),
  recommendationId: integer('recommendation_id')
    .references(() => recommendations.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id')
    .references(() => topics.id, { onDelete: 'cascade' })
    .notNull(),
  engineType: text('engine_type').notNull().default('rule_based'), // 'rule_based' | 'weighted_model'
  headline: text('headline').notNull(),
  contributingFactors: jsonb('contributing_factors')
    .$type<ExplanationFactor[]>()
    .notNull(),
  causalNote: text('causal_note').notNull(),
  conclusion: text('conclusion').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const learningHistory = pgTable(
  'learning_history',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id').references(() => subjects.id, {
      onDelete: 'set null',
    }),
    topicId: integer('topic_id').references(() => topics.id, {
      onDelete: 'set null',
    }),
    activityType: text('activity_type').notNull(), // 'quiz_completed' | 'material_studied' | 'recommendation_generated' | 'tutor_session'
    title: text('title').notNull(),
    scorePercent: real('score_percent'),
    performanceStatus: text('performance_status'),
    details: text('details').notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [
    index('learning_history_student_date_idx').on(table.studentId, table.occurredAt),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('system'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tutorMessages = pgTable('tutor_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id').references(() => topics.id, {
    onDelete: 'set null',
  }),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  engineMode: text('engine_mode').notNull().default('rule_based_fallback'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  studentProfile: one(students, {
    fields: [users.id],
    references: [students.userId],
  }),
  parentProfile: one(parents, {
    fields: [users.id],
    references: [parents.userId],
  }),
  teacherProfile: one(teachers, {
    fields: [users.id],
    references: [teachers.userId],
  }),
  notifications: many(notifications),
}));

export const subjectsRelations = relations(subjects, ({ many }) => ({
  topics: many(topics),
  questions: many(questions),
  quizzes: many(quizzes),
}));

export const topicsRelations = relations(topics, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [topics.subjectId],
    references: [subjects.id],
  }),
  questions: many(questions),
  quizzes: many(quizzes),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [questions.subjectId],
    references: [subjects.id],
  }),
  topic: one(topics, {
    fields: [questions.topicId],
    references: [topics.id],
  }),
  options: many(questionOptions),
}));

export const questionOptionsRelations = relations(questionOptions, ({ one }) => ({
  question: one(questions, {
    fields: [questionOptions.questionId],
    references: [questions.id],
  }),
}));

export const recommendationsRelations = relations(recommendations, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [recommendations.subjectId],
    references: [subjects.id],
  }),
  topic: one(topics, {
    fields: [recommendations.topicId],
    references: [topics.id],
  }),
  explanations: many(explanations),
}));
