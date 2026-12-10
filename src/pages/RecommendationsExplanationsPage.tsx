import React, { useEffect, useState } from 'react';
import { Lightbulb, Play, ShieldAlert, Sparkles } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ExplanationItem } from '../types/api.ts';

interface RecommendationItem {
  id: number;
  subjectName: string;
  topicTitle: string;
  recommendedDifficulty: string;
  actionType: string;
  priorityScore: number;
  summaryReason: string;
  quizId: number | null;
  explanation: ExplanationItem | null;
}

interface RecommendationsExplanationsPageProps {
  mode: 'recommendations' | 'explanations';
  onStartQuiz: (quizId: number, difficulty?: string) => void;
}

export const RecommendationsExplanationsPage: React.FC<
  RecommendationsExplanationsPageProps
> = ({ mode, onStartQuiz }) => {
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([]);
  const [explanations, setExplanations] = useState<ExplanationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        if (mode === 'recommendations') {
          const res = await authFetch('/api/recommendations');
          const json = await res.json();
          if (res.ok) setRecommendations(json.recommendations ?? []);
        } else {
          const res = await authFetch('/api/explanations');
          const json = await res.json();
          if (res.ok) setExplanations(json.explanations ?? []);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [mode]);

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2].map((n) => (
          <div key={n} className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        ))}
      </div>
    );
  }

  if (mode === 'recommendations') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#14223B]">
            Adaptive Recommendations
          </h1>
          <p className="text-sm text-[#52627A] mt-1">
            Transparent rule-based learning path: &lt;50% triggers Easy revision, 50%–70% triggers
            Medium practice, and &gt;70% unlocks Hard challenges.
          </p>
        </div>

        {recommendations.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-[#52627A]">
            No adaptive recommendations yet. Complete a quiz to calibrate your personalized path.
          </div>
        ) : (
          <div className="space-y-5">
            {recommendations.map((rec) => (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#52627A]">
                      {rec.subjectName} · Difficulty: {rec.recommendedDifficulty} · Action:{' '}
                      <span className="capitalize font-semibold text-[#14223B]">
                        {rec.actionType}
                      </span>{' '}
                      · Priority Score:{' '}
                      <span className="font-mono-num tabular-nums">{rec.priorityScore}</span>
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#1D3152] mt-1 flex items-center gap-2">
                      <Lightbulb className="h-5 w-5 text-[#FF9F1C]" />
                      <span>Practice {rec.topicTitle}</span>
                    </h2>
                  </div>

                  {rec.quizId && (
                    <button
                      type="button"
                      onClick={() => onStartQuiz(rec.quizId!, rec.recommendedDifficulty)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold shrink-0"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Start {rec.recommendedDifficulty} Practice</span>
                    </button>
                  )}
                </div>

                <p className="text-sm text-[#14223B] leading-relaxed">{rec.summaryReason}</p>

                {rec.explanation && (
                  <div className="bg-[#F5F8FC] rounded-xl p-4 space-y-2 border border-slate-100">
                    <p className="text-xs font-semibold text-[#1D3152]">
                      {rec.explanation.headline} ({rec.explanation.engineType.replace('_', '-')} logic)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                      {rec.explanation.contributingFactors.map((f) => (
                        <div key={f.factor} className="bg-white rounded-lg p-3 border border-slate-200/80">
                          <p className="text-[11px] text-[#52627A]">{f.factor}</p>
                          <p
                            className={`font-mono-num text-sm font-bold tabular-nums mt-0.5 ${
                              f.impact === 'negative'
                                ? 'text-[#FF9F1C]'
                                : f.impact === 'positive'
                                ? 'text-[#20B486]'
                                : 'text-[#14223B]'
                            }`}
                          >
                            {f.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#14223B]">
          Explainable AI Decision Trace
        </h1>
        <p className="text-sm text-[#52627A] mt-1">
          Every adaptive recommendation includes exact rule triggers, weighted contributing factors,
          and an explicit distinction between correlation and causal rule evaluation.
        </p>
      </div>

      {explanations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-[#52627A]">
          No AI explanations generated yet. Complete a quiz to inspect decision factors.
        </div>
      ) : (
        <div className="space-y-6">
          {explanations.map((exp) => (
            <article
              key={exp.id}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-[#52627A]">
                    {exp.subjectName} · Engine:{' '}
                    <span className="font-semibold text-[#3478F6]">
                      Rule-Based Transparent Engine (Auditable)
                    </span>
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#14223B] mt-1 flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-[#3478F6]" />
                    <span>{exp.headline}</span>
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[#1D3152]">
                  Recommended: {exp.recommendedDifficulty}
                </span>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#52627A]">
                  Contributing Factors & Feature Weights
                </h3>
                <div className="divide-y divide-slate-100">
                  {exp.contributingFactors.map((f) => (
                    <div
                      key={f.factor}
                      className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-3">
                        <p className="text-sm font-semibold text-[#14223B]">{f.factor}</p>
                        <p className="text-[11px] text-[#52627A] tabular-nums">
                          Weight: {Math.round(f.weight * 100)}%
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <span
                          className={`font-mono-num text-sm font-bold tabular-nums ${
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
                      <div className="sm:col-span-6 text-xs text-[#52627A]">{f.description}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="bg-[#F5F8FC] rounded-xl p-4">
                  <p className="text-xs font-semibold text-[#1D3152] flex items-center gap-1.5 mb-1">
                    <ShieldAlert className="h-4 w-4 text-[#3478F6]" />
                    <span>Causal vs Correlation Clarity</span>
                  </p>
                  <p className="text-xs text-[#52627A] leading-relaxed">{exp.causalNote}</p>
                </div>
                <div className="bg-[#F5F8FC] rounded-xl p-4">
                  <p className="text-xs font-semibold text-[#1D3152] mb-1">Decision Conclusion</p>
                  <p className="text-xs text-[#14223B] leading-relaxed font-medium">
                    {exp.conclusion}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
