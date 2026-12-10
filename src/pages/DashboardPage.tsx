import React, { useEffect, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Play,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DashboardData, NavSection, UserProfile } from '../types/api.ts';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend);

interface DashboardPageProps {
  user: UserProfile;
  onNavigate: (nav: NavSection) => void;
  onStartQuiz: (quizId: number, difficulty?: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  onNavigate,
  onStartQuiz,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seedingBaseline, setSeedingBaseline] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load dashboard.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleLoadStarterBaseline = async () => {
    setSeedingBaseline(true);
    try {
      const res = await authFetch('/api/auth/load-sample-baseline', { method: 'POST' });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setSeedingBaseline(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-36 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="h-60 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-60 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-60 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-6 text-rose-700 text-sm">
        {error || 'Unable to load dashboard.'}
      </div>
    );
  }

  const progress = Math.round(data.overallProgress);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.min(100, Math.max(0, progress)) / 100) * circumference;

  const lineChartData = {
    labels:
      data.performanceChart.length > 0
        ? data.performanceChart.map((p) => `${p.date} · ${p.label}`)
        : ['Baseline'],
    datasets: [
      {
        label: 'Quiz Accuracy (%)',
        data:
          data.performanceChart.length > 0
            ? data.performanceChart.map((p) => p.accuracy)
            : [0],
        borderColor: '#3478F6',
        backgroundColor: 'rgba(52, 120, 246, 0.10)',
        borderWidth: 2.5,
        pointRadius: 4,
        pointBackgroundColor: '#3478F6',
        tension: 0.32,
        fill: true,
      },
      {
        label: 'Avg Response Time (s)',
        data:
          data.performanceChart.length > 0
            ? data.performanceChart.map((p) => p.responseTime)
            : [0],
        borderColor: '#FF9F1C',
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderDash: [4, 4],
        pointRadius: 3,
        pointBackgroundColor: '#FF9F1C',
        tension: 0.3,
        fill: false,
      },
    ],
  };

  const lineChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          font: { family: 'DM Sans', size: 12 },
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        grid: { color: 'rgba(148, 163, 184, 0.15)' },
        ticks: { font: { family: 'JetBrains Mono', size: 11 } },
      },
      x: {
        grid: { display: false },
        ticks: {
          maxRotation: 0,
          autoSkip: true,
          font: { family: 'DM Sans', size: 11 },
        },
      },
    },
  };

  const firstName = user.fullName.split(' ')[0] || 'Student';

  return (
    <div className="space-y-6">
      {/* A. Welcome Section */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <p className="text-xs font-semibold text-[#3478F6]">
            Adaptive Learning Workspace · {user.role === 'student' ? 'Student Track' : `${user.role} Preview`}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#14223B] text-balance">
            Welcome back, {firstName}!
          </h1>
          <p className="text-sm sm:text-base text-[#52627A] leading-relaxed">
            Keep learning, keep growing. Your AI tutor is here to help you build the right skills
            at the right time.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {data.topRecommendation?.quizId ? (
              <button
                type="button"
                onClick={() =>
                  onStartQuiz(
                    data.topRecommendation!.quizId!,
                    data.topRecommendation!.recommendedDifficulty,
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                <span>Start Recommended Practice</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                <span>Start Diagnostic Quiz</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('tutor')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#14223B] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Bot className="h-4 w-4 text-[#3478F6]" />
              <span>Ask AI Tutor</span>
            </button>
            {!data.hasAttempts && (
              <button
                type="button"
                disabled={seedingBaseline}
                onClick={handleLoadStarterBaseline}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-[#F5F8FC] hover:bg-slate-100 text-[#1D3152] text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>{seedingBaseline ? 'Loading baseline...' : 'Load Sample Baseline'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full md:w-64 shrink-0 rounded-xl overflow-hidden bg-[#F5F8FC] border border-slate-100">
          <img
            src="/src/assets/images/ai_tutor_welcome_1796908215771.jpg"
            alt="Explainable AI study companion illustration"
            referrerPolicy="no-referrer"
            className="w-full h-44 object-cover"
          />
        </div>
      </section>

      {/* Row 2: B. Overall Progress + C. Strong Topics + D. Needs Improvement */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* B. Overall Progress */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#14223B]">Overall Progress</h2>
            <p className="text-xs text-[#52627A] mt-0.5">
              Measured across {data.totalAttempts} completed assessment(s)
            </p>
          </div>
          <div className="flex items-center gap-6 my-5">
            <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
              <svg className="h-32 w-32 -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  stroke="#E2E8F0"
                  strokeWidth="10"
                  fill="none"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={radius}
                  stroke="#3478F6"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>
              <span className="absolute font-display text-2xl font-bold text-[#14223B] tabular-nums">
                {progress}%
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <p className="text-[#52627A]">Strong Topics</p>
                <p className="font-semibold text-[#20B486] tabular-nums">
                  {data.strongTopics.length} mastered
                </p>
              </div>
              <div>
                <p className="text-[#52627A]">Needs Focus</p>
                <p className="font-semibold text-[#FF9F1C] tabular-nums">
                  {data.weakTopics.length} topic(s)
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('performance')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3478F6] hover:underline"
          >
            <span>View full performance report</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>

        {/* C. Strong Topics */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#14223B]">Strong Topics</h2>
              <p className="text-xs text-[#52627A]">Accuracy ≥ 70%</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-[#20B486]" />
          </div>
          {data.strongTopics.length === 0 ? (
            <p className="text-xs text-[#52627A] my-auto">
              Complete quizzes with 70%+ accuracy to unlock strong topic milestones.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.strongTopics.slice(0, 4).map((t) => (
                <div key={t.topicId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#14223B] truncate">{t.title}</p>
                    <p className="text-xs text-[#52627A] truncate">
                      {t.subjectName} · {t.masteryLevel}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-[#20B486] tabular-nums shrink-0">
                    {t.accuracy}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* D. Needs Improvement */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#14223B]">
                Needs Improvement
              </h2>
              <p className="text-xs text-[#52627A]">Priority areas below 70%</p>
            </div>
            <AlertTriangle className="h-5 w-5 text-[#FF9F1C]" />
          </div>
          {data.weakTopics.length === 0 ? (
            <p className="text-xs text-[#52627A] my-auto">
              No weak topics flagged yet. Take a quiz across subjects to calibrate.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.weakTopics.slice(0, 4).map((t) => (
                <div key={t.topicId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#14223B] truncate">{t.title}</p>
                    <p className="text-xs text-[#52627A] truncate">
                      {t.subjectName} · {t.masteryLevel}
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-[#FF9F1C] tabular-nums shrink-0">
                    {t.accuracy}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: E. Recommended Topic + I. AI Explanation Card */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* E. Recommended Topic */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-[#14223B]">
                Recommended Next Topic
              </h2>
              {data.topRecommendation && (
                <span className="text-xs font-semibold text-[#3478F6]">
                  Difficulty: {data.topRecommendation.recommendedDifficulty}
                </span>
              )}
            </div>

            {data.topRecommendation ? (
              <div className="mt-4 space-y-3">
                <div>
                  <p className="text-xs text-[#52627A]">
                    {data.topRecommendation.subjectName} · Action:{' '}
                    <span className="capitalize font-medium text-[#14223B]">
                      {data.topRecommendation.actionType}
                    </span>
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[#1D3152] mt-1">
                    {data.topRecommendation.topicTitle}
                  </h3>
                </div>
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-[#14223B] mb-1">Why?</p>
                  <p className="text-sm text-[#52627A] leading-relaxed">
                    {data.topRecommendation.summaryReason}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#52627A] mt-4">
                Complete your first quiz to receive personalized adaptive recommendations.
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {data.topRecommendation?.quizId && (
              <button
                type="button"
                onClick={() =>
                  onStartQuiz(
                    data.topRecommendation!.quizId!,
                    data.topRecommendation!.recommendedDifficulty,
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors"
              >
                <Play className="h-4 w-4" />
                <span>Start Practice</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('recommendations')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#3478F6] hover:underline"
            >
              <span>See all recommendations</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* I. AI Explanation Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#3478F6]" />
                <h2 className="font-display text-base font-bold text-[#14223B]">
                  {data.topExplanation?.headline || 'AI Explanation'}
                </h2>
              </div>
              <span className="text-xs font-medium text-[#52627A]">Rule-Based Attribution</span>
            </div>

            {data.topExplanation ? (
              <div className="mt-4 space-y-4">
                <div className="divide-y divide-slate-100">
                  {data.topExplanation.contributingFactors.map((f) => (
                    <div key={f.factor} className="py-2 flex items-center justify-between gap-4">
                      <span className="text-xs font-medium text-[#52627A]">{f.factor}</span>
                      <span
                        className={`font-mono-num text-xs font-semibold tabular-nums ${
                          f.impact === 'negative'
                            ? 'text-[#FF9F1C]'
                            : f.impact === 'positive'
                            ? 'text-[#20B486]'
                            : 'text-[#14223B]'
                        }`}
                      >
                        {f.value}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[#1D3152] bg-[#F5F8FC] rounded-lg p-3 leading-relaxed">
                  {data.topExplanation.conclusion}
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#52627A] mt-4">
                Transparent factor breakdowns appear here after your first quiz attempt.
              </p>
            )}
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onNavigate('explanations')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3478F6] hover:underline"
            >
              <span>Inspect full explainability trace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Row 4: F. Performance Overview Chart + G. Subject-wise Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* F. Performance Overview */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#14223B]">
                Performance Overview
              </h2>
              <p className="text-xs text-[#52627A]">
                Quiz accuracy & response time across recent attempts
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-[#3478F6]" />
          </div>
          <div className="h-64">
            <Line data={lineChartData} options={lineChartOptions} />
          </div>
        </section>

        {/* G. Subject-wise Progress */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#14223B]">
              Subject-wise Progress
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="text-xs font-semibold text-[#3478F6] hover:underline"
            >
              Explore
            </button>
          </div>
          <div className="space-y-4">
            {data.subjectProgress.slice(0, 6).map((subj) => (
              <div key={subj.subjectId}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#14223B] truncate pr-2">{subj.name}</span>
                  <span className="font-mono-num font-semibold text-[#52627A] tabular-nums shrink-0">
                    {Math.round(subj.progressPercent)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, subj.progressPercent))}%`,
                      backgroundColor:
                        subj.progressPercent >= 70
                          ? '#20B486'
                          : subj.progressPercent >= 50
                          ? '#3478F6'
                          : subj.progressPercent > 0
                          ? '#FF9F1C'
                          : '#CBD5E1',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Row 5: H. Recent Activity */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#14223B]">Recent Activity</h2>
            <p className="text-xs text-[#52627A]">Latest quizzes and study logs stored in Cloud SQL</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-semibold text-[#3478F6] hover:underline"
          >
            Full history
          </button>
        </div>

        {data.recentActivity.length === 0 ? (
          <p className="text-sm text-[#52627A] py-6 text-center">
            No learning activity recorded yet. Start a quiz to track your progress!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#52627A]">
                  <th className="py-2.5 pr-4">Date & Time</th>
                  <th className="py-2.5 pr-4">Activity</th>
                  <th className="py-2.5 pr-4">Subject / Topic</th>
                  <th className="py-2.5 pr-4 text-right">Score</th>
                  <th className="py-2.5 pl-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.recentActivity.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 text-xs text-[#52627A] font-mono-num whitespace-nowrap">
                      {new Date(act.occurredAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 pr-4 font-medium text-[#14223B]">{act.title}</td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">
                      {[act.subjectName, act.topicTitle].filter(Boolean).join(' · ') || 'General'}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num font-semibold text-[#14223B] tabular-nums">
                      {act.scorePercent !== null ? `${act.scorePercent}%` : '—'}
                    </td>
                    <td className="py-3 pl-4 text-right text-xs font-semibold">
                      {act.performanceStatus ? (
                        <span
                          className={
                            act.performanceStatus === 'Strong'
                              ? 'text-[#20B486]'
                              : act.performanceStatus === 'Needs Improvement'
                              ? 'text-[#FF9F1C]'
                              : 'text-[#3478F6]'
                          }
                        >
                          {act.performanceStatus}
                        </span>
                      ) : (
                        <span className="text-[#52627A]">Completed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
