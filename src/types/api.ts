export type UserRole = 'student' | 'parent' | 'teacher' | 'admin';

export type NavSection =
  | 'dashboard'
  | 'subjects'
  | 'quiz'
  | 'performance'
  | 'recommendations'
  | 'explanations'
  | 'history'
  | 'tutor'
  | 'parent'
  | 'teacher'
  | 'profile';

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

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl: string | null;
  ageGroup: string | null;
  notificationPrefs?: NotificationPrefs;
  privacyPrefs?: PrivacyPrefs;
}

export interface StudentProfile {
  id: number;
  userId: number;
  gradeLevel: string;
  learningGoal: string;
  dailyTargetMinutes: number;
  consentGiven: boolean;
}

export interface ExplanationFactor {
  factor: string;
  value: string;
  impact: 'positive' | 'negative' | 'neutral';
  weight: number;
  description: string;
}

export interface ExplanationItem {
  id: number;
  recommendationId: number;
  topicId: number;
  topicTitle?: string;
  subjectName?: string;
  recommendedDifficulty?: string;
  actionType?: string;
  engineType: string;
  headline: string;
  contributingFactors: ExplanationFactor[];
  causalNote: string;
  conclusion: string;
  createdAt: string;
}

export interface DashboardData {
  hasAttempts: boolean;
  overallProgress: number;
  totalAttempts: number;
  strongTopics: Array<{
    topicId: number;
    title: string;
    subjectName: string;
    accuracy: number;
    masteryLevel: string;
  }>;
  weakTopics: Array<{
    topicId: number;
    title: string;
    subjectName: string;
    accuracy: number;
    masteryLevel: string;
  }>;
  subjectProgress: Array<{
    subjectId: number;
    name: string;
    slug: string;
    accentColor: string;
    progressPercent: number;
    topicsCovered: number;
    totalTopics: number;
  }>;
  performanceChart: Array<{
    label: string;
    date: string;
    accuracy: number;
    attemptsCumulative: number;
    responseTime: number;
  }>;
  topRecommendation: {
    id: number;
    topicId: number;
    subjectId: number;
    topicTitle: string;
    subjectName: string;
    recommendedDifficulty: string;
    actionType: string;
    summaryReason: string;
    quizId: number | null;
  } | null;
  topExplanation: ExplanationItem | null;
  recentActivity: Array<{
    id: number;
    occurredAt: string;
    activityType: string;
    title: string;
    subjectName: string;
    topicTitle: string;
    scorePercent: number | null;
    performanceStatus: string | null;
    details: string;
  }>;
}

export interface SubjectSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  difficultyLevel: string;
  accentColor: string;
  topicCount: number;
  questionCount: number;
  quizCount: number;
  progressPercent: number;
}

export interface QuizSummary {
  id: number;
  subjectId: number;
  topicId: number;
  title: string;
  description: string;
  difficulty: string;
  timeLimitSeconds: number;
  questionCount: number;
  subjectName: string;
  topicTitle: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}
