import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, ChevronRight, Play } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { SubjectSummary } from '../types/api.ts';

interface SubjectsPageProps {
  onStartQuiz: (quizId: number, difficulty?: string) => void;
}

interface TopicItem {
  id: number;
  subjectId: number;
  title: string;
  summary: string;
  learningMaterial: string;
  recommendedDifficulty: string;
  questionCount: number;
  progressPercent: number;
  masteryLevel: string;
  attemptsCount: number;
  quizzes: Array<{
    id: number;
    title: string;
    difficulty: string;
    timeLimitSeconds: number;
  }>;
}

export const SubjectsPage: React.FC<SubjectsPageProps> = ({ onStartQuiz }) => {
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<SubjectSummary | null>(null);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<TopicItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [studyToast, setStudyToast] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await authFetch('/api/subjects');
        const json = await res.json();
        if (res.ok) setSubjects(json.subjects ?? []);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const openSubject = async (subj: SubjectSummary) => {
    setSelectedSubject(subj);
    setSelectedTopic(null);
    const res = await authFetch(`/api/subjects/${subj.id}`);
    const json = await res.json();
    if (res.ok) {
      setTopics(json.topics ?? []);
    }
  };

  const handleMarkStudied = async (topicId: number) => {
    setStudyToast(null);
    const res = await authFetch(`/api/topics/${topicId}/study`, { method: 'POST' });
    const json = await res.json();
    if (res.ok) {
      setStudyToast(json.message);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-48 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        ))}
      </div>
    );
  }

  // Topic Detail View
  if (selectedSubject && selectedTopic) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedTopic(null)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#3478F6] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to {selectedSubject.name} topics</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <p className="text-xs font-medium text-[#52627A]">
                {selectedSubject.name} · Recommended: {selectedTopic.recommendedDifficulty} · Mastery:{' '}
                {selectedTopic.masteryLevel}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#14223B] mt-1">
                {selectedTopic.title}
              </h1>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handleMarkStudied(selectedTopic.id)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#14223B]"
              >
                <CheckCircle2 className="h-4 w-4 text-[#20B486]" />
                <span>Mark Material Studied</span>
              </button>
              {selectedTopic.quizzes[0] && (
                <button
                  type="button"
                  onClick={() =>
                    onStartQuiz(
                      selectedTopic.quizzes[0].id,
                      selectedTopic.recommendedDifficulty,
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
                >
                  <Play className="h-4 w-4" />
                  <span>Start Topic Quiz</span>
                </button>
              )}
            </div>
          </div>

          {studyToast && (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
              {studyToast}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              <h2 className="font-display text-base font-bold text-[#14223B]">
                Learning Material
              </h2>
              <div className="bg-[#F5F8FC] border border-slate-200 rounded-xl p-5 text-sm text-[#14223B] leading-relaxed whitespace-pre-line">
                {selectedTopic.learningMaterial}
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="font-display text-base font-bold text-[#14223B]">
                Topic Mastery Snapshot
              </h2>
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#52627A]">Current Accuracy</span>
                  <span className="font-mono-num font-bold text-[#14223B] tabular-nums">
                    {selectedTopic.progressPercent}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52627A]">Completed Attempts</span>
                  <span className="font-mono-num font-semibold tabular-nums">
                    {selectedTopic.attemptsCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52627A]">Available Questions</span>
                  <span className="font-mono-num font-semibold tabular-nums">
                    {selectedTopic.questionCount}
                  </span>
                </div>
              </div>

              {selectedTopic.quizzes.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#52627A]">Available Quizzes</h3>
                  {selectedTopic.quizzes.map((qz) => (
                    <button
                      key={qz.id}
                      type="button"
                      onClick={() => onStartQuiz(qz.id)}
                      className="w-full text-left p-3.5 rounded-xl border border-slate-200 hover:border-[#3478F6] hover:bg-[#F5F8FC] transition-colors flex items-center justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#14223B]">{qz.title}</p>
                        <p className="text-xs text-[#52627A]">
                          {qz.difficulty} · {Math.round(qz.timeLimitSeconds / 60)} min
                        </p>
                      </div>
                      <Play className="h-4 w-4 text-[#3478F6]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Subject Detail (Topics List)
  if (selectedSubject) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedSubject(null)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#3478F6] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All Subjects</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <p className="text-xs font-medium text-[#52627A]">
            {selectedSubject.difficultyLevel} · {topics.length} Topics
          </p>
          <h1 className="font-display text-2xl font-bold text-[#14223B] mt-1">
            {selectedSubject.name}
          </h1>
          <p className="text-sm text-[#52627A] mt-2 max-w-3xl">{selectedSubject.description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {topics.map((t) => (
            <div
              key={t.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between hover:border-[#3478F6] transition-colors"
            >
              <div>
                <p className="text-xs text-[#52627A]">
                  {t.masteryLevel} · {t.questionCount} questions
                </p>
                <h3 className="font-display text-lg font-bold text-[#14223B] mt-1">{t.title}</h3>
                <p className="text-xs text-[#52627A] mt-2 leading-relaxed">{t.summary}</p>
              </div>

              <div className="mt-5 space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#52627A]">Progress</span>
                    <span className="font-mono-num font-semibold tabular-nums">
                      {Math.round(t.progressPercent)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#3478F6]"
                      style={{ width: `${Math.min(100, t.progressPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(t)}
                    className="text-xs font-semibold text-[#3478F6] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Study & Details</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  {t.quizzes[0] && (
                    <button
                      type="button"
                      onClick={() => onStartQuiz(t.quizzes[0].id)}
                      className="px-3 py-1.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
                    >
                      Quiz
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Subjects Catalog Grid
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">Subjects Catalog</h1>
        <p className="text-sm text-[#52627A] mt-1">
          Explore structured curriculum subjects, study topic materials, and launch adaptive quizzes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {subjects.map((s) => (
          <div
            key={s.id}
            className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between hover:border-[#3478F6] transition-colors"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-white"
                  style={{ backgroundColor: s.accentColor || '#3478F6' }}
                >
                  <BookOpen className="h-5 w-5" />
                </div>
                <span className="text-xs font-medium text-[#52627A]">
                  {s.difficultyLevel} · {s.topicCount} topics
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#14223B] mt-4">{s.name}</h2>
              <p className="text-xs text-[#52627A] mt-2 leading-relaxed">{s.description}</p>
            </div>

            <div className="mt-6 space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#52627A]">{s.questionCount} questions available</span>
                  <span className="font-mono-num font-semibold text-[#14223B] tabular-nums">
                    {Math.round(s.progressPercent)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#3478F6]"
                    style={{ width: `${Math.min(100, s.progressPercent)}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => openSubject(s)}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-200 hover:bg-[#F5F8FC] text-xs font-semibold text-[#14223B] flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Open Subject</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
