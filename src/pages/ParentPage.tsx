import React, { useEffect, useState } from 'react';
import { Lock, UserPlus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface LinkedStudent {
  linkId: number;
  relationship: string;
  studentId: number;
  fullName: string;
  email: string;
  ageGroup: string | null;
  gradeLevel: string;
  shareDetailedScores: boolean;
  overallProgress: number;
  learningConsistency: string;
  strongTopics: Array<{ title: string; accuracy: number | null }>;
  weakTopics: Array<{ title: string; accuracy: number | null }>;
  completedAssessments: Array<{
    id: number;
    topicTitle: string;
    subjectName: string;
    accuracyPercent: number;
    performanceStatus: string;
    completedAt: string;
  }>;
  recommendations: Array<{
    topicTitle: string;
    recommendedDifficulty: string;
    summaryReason: string;
  }>;
}

export const ParentPage: React.FC = () => {
  const [linkedStudents, setLinkedStudents] = useState<LinkedStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [studentEmail, setStudentEmail] = useState('');
  const [relationship, setRelationship] = useState('Mother');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadParentOverview = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/parent/overview');
      const json = await res.json();
      if (res.ok) setLinkedStudents(json.linkedStudents ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadParentOverview();
  }, []);

  const handleLinkStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await authFetch('/api/parent/link-student', {
      method: 'POST',
      body: JSON.stringify({ studentEmail, relationship }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not link student.');
    } else {
      setFeedback(json.message);
      setStudentEmail('');
      await loadParentOverview();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">Parent Portal</h1>
        <p className="text-sm text-[#52627A] mt-1">
          View authorized, consent-approved progress summaries for linked students.
        </p>
      </div>

      {/* Link Student Form */}
      <form
        onSubmit={handleLinkStudent}
        className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row items-end gap-4"
      >
        <div className="flex-1 w-full">
          <label className="block text-xs font-semibold text-[#52627A] mb-1">
            Link Authorized Student Email
          </label>
          <input
            type="email"
            required
            value={studentEmail}
            onChange={(e) => setStudentEmail(e.target.value)}
            placeholder="alex.student@adaptivetutor.edu"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
        <div className="w-full md:w-44">
          <label className="block text-xs font-semibold text-[#52627A] mb-1">
            Relationship
          </label>
          <select
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="Mother">Mother</option>
            <option value="Father">Father</option>
            <option value="Guardian">Guardian</option>
          </select>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Link Student</span>
        </button>
      </form>

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}
      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-48 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      ) : linkedStudents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-[#52627A]">
          No students are currently linked to your parent account. Enter a consenting student’s
          email above to link.
        </div>
      ) : (
        <div className="space-y-6">
          {linkedStudents.map((st) => (
            <section
              key={st.linkId}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-[#52627A]">
                    {st.relationship} · {st.gradeLevel} · Age group {st.ageGroup || 'N/A'}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#14223B] mt-0.5">
                    {st.fullName}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#52627A]">Overall Progress</p>
                  <p className="font-display text-2xl font-bold text-[#3478F6] tabular-nums">
                    {Math.round(st.overallProgress)}%
                  </p>
                </div>
              </div>

              {!st.shareDetailedScores && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-[#F5F8FC] text-xs text-[#52627A]">
                  <Lock className="h-4 w-4 text-[#3478F6]" />
                  <span>
                    Detailed quiz scores are hidden per the student’s privacy consent settings.
                    Topic summaries remain visible.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <h3 className="text-xs font-semibold text-[#52627A] mb-2">Strong Topics</h3>
                  <ul className="space-y-1.5 text-sm">
                    {st.strongTopics.length === 0 ? (
                      <li className="text-xs text-[#52627A]">None recorded yet</li>
                    ) : (
                      st.strongTopics.map((t) => (
                        <li key={t.title} className="flex justify-between">
                          <span className="font-medium text-[#14223B]">{t.title}</span>
                          {t.accuracy !== null && (
                            <span className="font-mono-num text-[#20B486] font-semibold tabular-nums">
                              {t.accuracy}%
                            </span>
                          )}
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#52627A] mb-2">
                    Needs Improvement
                  </h3>
                  <ul className="space-y-1.5 text-sm">
                    {st.weakTopics.length === 0 ? (
                      <li className="text-xs text-[#52627A]">None flagged</li>
                    ) : (
                      st.weakTopics.map((t) => (
                        <li key={t.title} className="flex justify-between">
                          <span className="font-medium text-[#14223B]">{t.title}</span>
                          {t.accuracy !== null && (
                            <span className="font-mono-num text-[#FF9F1C] font-semibold tabular-nums">
                              {t.accuracy}%
                            </span>
                          )}
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#52627A] mb-2">
                    Recommended Next Steps
                  </h3>
                  <ul className="space-y-2 text-xs text-[#52627A]">
                    {st.recommendations.map((r) => (
                      <li key={r.topicTitle}>
                        <span className="font-semibold text-[#14223B]">
                          {r.topicTitle} ({r.recommendedDifficulty}):
                        </span>{' '}
                        {r.summaryReason}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {st.shareDetailedScores && st.completedAssessments.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-[#52627A] mb-3">
                    Recent Completed Assessments ({st.learningConsistency})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[#52627A]">
                          <th className="py-2 pr-4">Date</th>
                          <th className="py-2 pr-4">Subject</th>
                          <th className="py-2 pr-4">Topic</th>
                          <th className="py-2 pr-4 text-right">Accuracy</th>
                          <th className="py-2 pl-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {st.completedAssessments.map((a) => (
                          <tr key={a.id}>
                            <td className="py-2 pr-4 font-mono-num text-[#52627A]">
                              {new Date(a.completedAt).toLocaleDateString()}
                            </td>
                            <td className="py-2 pr-4">{a.subjectName}</td>
                            <td className="py-2 pr-4 font-medium text-[#14223B]">
                              {a.topicTitle}
                            </td>
                            <td className="py-2 pr-4 text-right font-mono-num font-semibold tabular-nums">
                              {a.accuracyPercent}%
                            </td>
                            <td className="py-2 pl-4 text-right font-semibold">
                              {a.performanceStatus}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
