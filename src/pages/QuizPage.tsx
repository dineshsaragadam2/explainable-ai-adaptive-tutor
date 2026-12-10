import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NavSection, QuizSummary } from '../types/api.ts';

interface QuizPageProps {
  initialQuizId: number | null;
  initialDifficulty?: string;
  onClearInitialQuiz: () => void;
  onNavigate: (nav: NavSection) => void;
}

interface ActiveQuizSession {
  attemptId: number;
  quiz: {
    id: number;
    title: string;
    timeLimitSeconds: number;
  };
  subjectName: string;
  topicTitle: string;
  questions: Array<{
    id: number;
    questionText: string;
    difficulty: string;
    marks: number;
    options: Array<{
      id: number;
      optionLabel: string;
      optionText: string;
    }>;
  }>;
}

interface QuizResult {
  attemptId: number;
  quizTitle: string;
  topicTitle: string;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  totalMarks: number;
  earnedMarks: number;
  accuracyPercent: number;
  durationSeconds: number;
  avgResponseTimeSeconds: number;
  performanceStatus: string;
  reviewItems: Array<{
    questionId: number;
    questionText: string;
    difficulty: string;
    selectedOptionText: string | null;
    correctOptionText: string;
    isCorrect: boolean;
    explanation: string;
  }>;
}

export const QuizPage: React.FC<QuizPageProps> = ({
  initialQuizId,
  initialDifficulty,
  onClearInitialQuiz,
  onNavigate,
}) => {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [session, setSession] = useState<ActiveQuizSession | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [questionStartMs, setQuestionStartMs] = useState<number>(Date.now());
  const [questionTimings, setQuestionTimings] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [quizStartedAtMs, setQuizStartedAtMs] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadQuizzes = async () => {
      setLoadingList(true);
      try {
        const res = await authFetch('/api/quizzes');
        const json = await res.json();
        if (res.ok) setQuizzes(json.quizzes ?? []);
      } finally {
        setLoadingList(false);
      }
    };
    void loadQuizzes();
  }, []);

  const startQuiz = async (quizId: number, difficulty?: string) => {
    setError(null);
    setResult(null);
    try {
      const res = await authFetch(`/api/quizzes/${quizId}/start`, {
        method: 'POST',
        body: JSON.stringify({ difficulty }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start quiz.');
      setSession(json);
      setCurrentIdx(0);
      setSelectedAnswers({});
      setQuestionTimings({});
      setSecondsLeft(json.quiz.timeLimitSeconds || 300);
      const now = Date.now();
      setQuizStartedAtMs(now);
      setQuestionStartMs(now);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start quiz.');
    }
  };

  useEffect(() => {
    if (initialQuizId) {
      void startQuiz(initialQuizId, initialDifficulty);
      onClearInitialQuiz();
    }
  }, [initialQuizId]);

  useEffect(() => {
    if (!session || result) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [session, result]);

  const recordTimeForCurrentQuestion = () => {
    if (!session) return;
    const q = session.questions[currentIdx];
    if (!q) return;
    const elapsedSec = (Date.now() - questionStartMs) / 1000;
    setQuestionTimings((prev) => ({
      ...prev,
      [q.id]: (prev[q.id] ?? 0) + elapsedSec,
    }));
    setQuestionStartMs(Date.now());
  };

  const goToQuestion = (nextIdx: number) => {
    recordTimeForCurrentQuestion();
    setCurrentIdx(nextIdx);
  };

  const handleSubmitQuiz = async () => {
    if (!session) return;
    setSubmitting(true);
    setConfirmOpen(false);
    const currentQ = session.questions[currentIdx];
    const finalElapsed = (Date.now() - questionStartMs) / 1000;
    const updatedTimings = currentQ
      ? {
          ...questionTimings,
          [currentQ.id]: (questionTimings[currentQ.id] ?? 0) + finalElapsed,
        }
      : questionTimings;

    const totalDuration = Math.max(1, Math.round((Date.now() - quizStartedAtMs) / 1000));

    try {
      const res = await authFetch('/api/quizzes/submit', {
        method: 'POST',
        body: JSON.stringify({
          attemptId: session.attemptId,
          durationSeconds: totalDuration,
          answers: session.questions.map((q) => ({
            questionId: q.id,
            selectedOptionId: selectedAnswers[q.id] ?? null,
            responseTimeSeconds: Math.max(2, Math.round((updatedTimings[q.id] ?? 10) * 10) / 10),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed.');
      setResult(json.result);
      setSession(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Post-Submission Results View
  if (result) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <p className="text-xs font-semibold text-[#3478F6]">
                Assessment Completed · {result.topicTitle}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#14223B] mt-1">
                {result.quizTitle}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('recommendations')}
                className="px-4 py-2 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
              >
                View Updated AI Recommendation
              </button>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#14223B]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>All Quizzes</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-6">
            <div className="p-4 rounded-xl bg-[#F5F8FC]">
              <p className="text-xs text-[#52627A]">Accuracy</p>
              <p className="font-display text-2xl font-bold text-[#3478F6] tabular-nums mt-1">
                {result.accuracyPercent}%
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F8FC]">
              <p className="text-xs text-[#52627A]">Score</p>
              <p className="font-display text-2xl font-bold text-[#14223B] tabular-nums mt-1">
                {result.earnedMarks}/{result.totalMarks}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F8FC]">
              <p className="text-xs text-[#52627A]">Correct</p>
              <p className="font-display text-2xl font-bold text-[#20B486] tabular-nums mt-1">
                {result.correctCount}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F8FC]">
              <p className="text-xs text-[#52627A]">Incorrect</p>
              <p className="font-display text-2xl font-bold text-[#FF9F1C] tabular-nums mt-1">
                {result.incorrectCount}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F5F8FC]">
              <p className="text-xs text-[#52627A]">Time Taken</p>
              <p className="font-display text-2xl font-bold text-[#14223B] tabular-nums mt-1">
                {formatClock(result.durationSeconds)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#14223B]">
            Question-by-Question Review & Explanations
          </h2>
          <div className="divide-y divide-slate-100">
            {result.reviewItems.map((item, idx) => (
              <div key={item.questionId} className="py-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-semibold text-[#14223B]">
                    {idx + 1}. {item.questionText}
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                      item.isCorrect ? 'text-[#20B486]' : 'text-rose-600'
                    }`}
                  >
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    {item.isCorrect ? 'Correct' : 'Incorrect'}
                  </span>
                </div>
                <p className="text-xs text-[#52627A]">
                  Your answer:{' '}
                  <span className="font-medium text-[#14223B]">
                    {item.selectedOptionText || 'Not answered'}
                  </span>{' '}
                  · Correct answer:{' '}
                  <span className="font-semibold text-[#20B486]">{item.correctOptionText}</span>
                </p>
                <p className="text-xs text-[#1D3152] bg-[#F5F8FC] rounded-lg p-3">
                  Explanation: {item.explanation}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Active Quiz Taking View
  if (session) {
    const q = session.questions[currentIdx];
    const answeredCount = Object.keys(selectedAnswers).length;

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#52627A]">
              {session.subjectName} · {session.topicTitle}
            </p>
            <h1 className="font-display text-lg font-bold text-[#14223B]">{session.quiz.title}</h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-sm font-mono-num font-semibold text-[#1D3152] tabular-nums">
              <Clock className="h-4 w-4 text-[#3478F6]" />
              <span>{formatClock(secondsLeft)}</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="px-4 py-2 rounded-lg bg-[#20B486] hover:bg-[#199970] text-white text-xs font-semibold"
            >
              Submit Quiz
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between min-h-[380px]">
            <div>
              <div className="flex items-center justify-between text-xs text-[#52627A] mb-4">
                <span className="font-semibold text-[#3478F6]">
                  Question {currentIdx + 1} of {session.questions.length}
                </span>
                <span>
                  Difficulty: {q.difficulty} · {q.marks} mark(s)
                </span>
              </div>

              <h2 className="font-display text-lg sm:text-xl font-bold text-[#14223B] leading-snug">
                {q.questionText}
              </h2>

              <div className="mt-6 space-y-3">
                {q.options.map((opt) => {
                  const chosen = selectedAnswers[q.id] === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSelectedAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                      }
                      className={`w-full text-left p-4 rounded-xl border transition-colors flex items-center gap-3 ${
                        chosen
                          ? 'border-[#3478F6] bg-[#F5F8FC] text-[#14223B]'
                          : 'border-slate-200 hover:border-slate-300 bg-white text-[#14223B]'
                      }`}
                    >
                      <span
                        className={`h-7 w-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                          chosen
                            ? 'bg-[#3478F6] text-white'
                            : 'bg-slate-100 text-[#52627A]'
                        }`}
                      >
                        {opt.optionLabel}
                      </span>
                      <span className="text-sm font-medium">{opt.optionText}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-6 mt-6 border-t border-slate-100">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => goToQuestion(currentIdx - 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#14223B] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>

              {currentIdx < session.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToQuestion(currentIdx + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#20B486] hover:bg-[#199970] text-white text-xs font-semibold"
                >
                  <span>Finish & Submit</span>
                </button>
              )}
            </div>
          </div>

          {/* Question Navigator */}
          <aside className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 h-fit">
            <h3 className="font-display text-sm font-bold text-[#14223B]">Question Navigator</h3>
            <p className="text-xs text-[#52627A] tabular-nums">
              {answeredCount} of {session.questions.length} answered
            </p>
            <div className="grid grid-cols-5 gap-2">
              {session.questions.map((item, idx) => {
                const isAnswered = selectedAnswers[item.id] !== undefined;
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToQuestion(idx)}
                    className={`h-9 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      isCurrent
                        ? 'bg-[#3478F6] text-white'
                        : isAnswered
                        ? 'bg-[#20B486]/15 text-[#20B486] border border-[#20B486]/30'
                        : 'bg-slate-100 text-[#52627A]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* Confirmation Modal */}
        {confirmOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
              <h3 className="font-display text-lg font-bold text-[#14223B]">
                Submit Assessment?
              </h3>
              <p className="text-sm text-[#52627A]">
                You have answered {answeredCount} of {session.questions.length} questions. Once
                submitted, your score will be saved and your adaptive recommendations will
                recalculate automatically.
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#14223B]"
                >
                  Continue Quiz
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmitQuiz}
                  className="px-4 py-2 rounded-lg bg-[#20B486] hover:bg-[#199970] text-white text-xs font-semibold"
                >
                  {submitting ? 'Submitting...' : 'Confirm Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Quiz Selection List
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">
          Quizzes & Assessments
        </h1>
        <p className="text-sm text-[#52627A] mt-1">
          Select a topic quiz to test your understanding and trigger adaptive difficulty tuning.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {loadingList ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {quizzes.map((qz) => (
            <div
              key={qz.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs text-[#52627A]">
                  {qz.subjectName} · {qz.difficulty} · {qz.questionCount} questions
                </p>
                <h2 className="font-display text-base font-bold text-[#14223B] mt-1.5">
                  {qz.title}
                </h2>
                <p className="text-xs text-[#52627A] mt-2 leading-relaxed">{qz.description}</p>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-[#52627A] tabular-nums">
                  {Math.round(qz.timeLimitSeconds / 60)} min timer
                </span>
                <button
                  type="button"
                  disabled={qz.questionCount === 0}
                  onClick={() => startQuiz(qz.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Start Quiz</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
