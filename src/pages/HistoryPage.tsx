import React, { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';

interface HistoryItem {
  id: number;
  activityType: string;
  title: string;
  subjectName: string;
  topicTitle: string;
  scorePercent: number | null;
  performanceStatus: string | null;
  details: string;
  occurredAt: string;
}

export const HistoryPage: React.FC = () => {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([]);
  const [topics, setTopics] = useState<Array<{ id: number; title: string; subjectId: number }>>([]);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadFilters = async () => {
      const [sRes, tRes] = await Promise.all([
        authFetch('/api/subjects'),
        authFetch('/api/topics'),
      ]);
      const sJson = await sRes.json();
      const tJson = await tRes.json();
      if (sRes.ok) setSubjects(sJson.subjects ?? []);
      if (tRes.ok) setTopics(tJson.topics ?? []);
    };
    void loadFilters();
  }, []);

  useEffect(() => {
    const loadHistory = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (subjectId) params.set('subjectId', subjectId);
        if (topicId) params.set('topicId', topicId);
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
        const res = await authFetch(`/api/history?${params.toString()}`);
        const json = await res.json();
        if (res.ok) setHistory(json.history ?? []);
      } finally {
        setLoading(false);
      }
    };
    void loadHistory();
  }, [subjectId, topicId, fromDate, toDate]);

  const visibleTopics = subjectId
    ? topics.filter((t) => String(t.subjectId) === subjectId)
    : topics;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">Learning History</h1>
        <p className="text-sm text-[#52627A] mt-1">
          Complete audit log of completed quizzes, study material reviews, and AI tutor sessions.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-[#52627A] mb-1">Subject</label>
          <select
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setTopicId('');
            }}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#52627A] mb-1">Topic</label>
          <select
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="">All Topics</option>
            {visibleTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#52627A] mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#52627A] mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        {loading ? (
          <div className="h-44 animate-pulse bg-slate-50 rounded-xl" />
        ) : history.length === 0 ? (
          <p className="text-sm text-[#52627A] py-8 text-center">
            No learning history matches the selected filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#52627A]">
                  <th className="py-2.5 pr-4">Date & Time</th>
                  <th className="py-2.5 pr-4">Activity</th>
                  <th className="py-2.5 pr-4">Subject / Topic</th>
                  <th className="py-2.5 pr-4">Details</th>
                  <th className="py-2.5 pl-4 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 text-xs font-mono-num text-[#52627A] whitespace-nowrap">
                      {new Date(item.occurredAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-[#14223B]">{item.title}</td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">
                      {item.subjectName} · {item.topicTitle}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">{item.details}</td>
                    <td className="py-3 pl-4 text-right font-mono-num font-semibold tabular-nums">
                      {item.scorePercent !== null ? `${item.scorePercent}%` : '—'}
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
