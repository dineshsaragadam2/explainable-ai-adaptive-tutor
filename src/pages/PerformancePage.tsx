import React, { useEffect, useState } from 'react';
import {
  Chart as ChartJS,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { authFetch } from '../lib/firebase.ts';

ChartJS.register(
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
);

interface PerformanceOverview {
  overallAccuracy: number;
  totalAttempts: number;
  totalAnswered: number;
  avgResponseTime: number;
  strongCount: number;
  weakCount: number;
  difficultyBreakdown: Array<{
    difficulty: string;
    totalAnswered: number;
    correctCount: number;
    accuracyPercent: number;
  }>;
  trendSeries: Array<{
    index: number;
    label: string;
    date: string;
    accuracyPercent: number;
    avgResponseTimeSeconds: number;
  }>;
  topicBreakdown: Array<{
    id: number;
    subjectName: string;
    topicTitle: string;
    attemptsCount: number;
    totalAnswered: number;
    accuracyPercent: number;
    recentAccuracyPercent: number;
    avgResponseTimeSeconds: number;
    masteryLevel: string;
    trendDelta: number;
  }>;
}

export const PerformancePage: React.FC = () => {
  const [data, setData] = useState<PerformanceOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await authFetch('/api/performance/overview');
        const json = await res.json();
        if (res.ok) setData(json);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (loading) {
    return <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />;
  }

  if (!data) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-[#52627A]">
        Unable to load performance metrics.
      </div>
    );
  }

  const trendData = {
    labels: data.trendSeries.length ? data.trendSeries.map((t) => `${t.date} · ${t.label}`) : ['No attempts'],
    datasets: [
      {
        label: 'Accuracy (%)',
        data: data.trendSeries.length ? data.trendSeries.map((t) => t.accuracyPercent) : [0],
        borderColor: '#3478F6',
        backgroundColor: 'rgba(52,120,246,0.12)',
        tension: 0.3,
        borderWidth: 2.5,
      },
    ],
  };

  const diffData = {
    labels: data.difficultyBreakdown.map((d) => d.difficulty),
    datasets: [
      {
        label: 'Accuracy by Difficulty (%)',
        data: data.difficultyBreakdown.map((d) => d.accuracyPercent),
        backgroundColor: ['#20B486', '#3478F6', '#FF9F1C'],
        borderRadius: 6,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">
          Performance Analytics
        </h1>
        <p className="text-sm text-[#52627A] mt-1">
          Computed directly from your completed quiz attempts and question-level response times.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-[#52627A]">Overall Accuracy</p>
          <p className="font-display text-2xl font-bold text-[#3478F6] tabular-nums mt-1">
            {data.overallAccuracy}%
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-[#52627A]">Completed Quizzes</p>
          <p className="font-display text-2xl font-bold text-[#14223B] tabular-nums mt-1">
            {data.totalAttempts}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-[#52627A]">Avg Response Time</p>
          <p className="font-display text-2xl font-bold text-[#14223B] tabular-nums mt-1">
            {data.avgResponseTime}s
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-[#52627A]">Strong vs Weak Topics</p>
          <p className="font-display text-2xl font-bold text-[#14223B] tabular-nums mt-1">
            <span className="text-[#20B486]">{data.strongCount}</span> /{' '}
            <span className="text-[#FF9F1C]">{data.weakCount}</span>
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-[#14223B] mb-4">
            Improvement Trend Over Attempts
          </h2>
          <div className="h-64">
            <Line
              data={trendData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, max: 100 } },
              }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-[#14223B] mb-4">
            Difficulty-Wise Accuracy
          </h2>
          <div className="h-64">
            <Bar
              data={diffData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, max: 100 } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Topic Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="font-display text-base font-bold text-[#14223B] mb-4">
          Topic-Wise Mastery Breakdown
        </h2>
        {data.topicBreakdown.length === 0 ? (
          <p className="text-sm text-[#52627A] py-6 text-center">
            No topic analytics recorded yet. Complete a quiz to view detailed topic performance.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#52627A]">
                  <th className="py-2.5 pr-4">Topic</th>
                  <th className="py-2.5 pr-4">Subject</th>
                  <th className="py-2.5 pr-4 text-right">Attempts</th>
                  <th className="py-2.5 pr-4 text-right">Overall Accuracy</th>
                  <th className="py-2.5 pr-4 text-right">Recent Accuracy</th>
                  <th className="py-2.5 pr-4 text-right">Avg Time</th>
                  <th className="py-2.5 pl-4 text-right">Mastery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.topicBreakdown.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-semibold text-[#14223B]">{t.topicTitle}</td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">{t.subjectName}</td>
                    <td className="py-3 pr-4 text-right font-mono-num tabular-nums">
                      {t.attemptsCount}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num font-semibold tabular-nums">
                      {t.accuracyPercent}%
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num tabular-nums">
                      {t.recentAccuracyPercent}%
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-num tabular-nums">
                      {t.avgResponseTimeSeconds}s
                    </td>
                    <td className="py-3 pl-4 text-right text-xs font-semibold">
                      <span
                        className={
                          t.accuracyPercent >= 70
                            ? 'text-[#20B486]'
                            : t.accuracyPercent >= 50
                            ? 'text-[#3478F6]'
                            : 'text-[#FF9F1C]'
                        }
                      >
                        {t.masteryLevel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
