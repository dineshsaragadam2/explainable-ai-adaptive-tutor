import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface AdminOverview {
  students: Array<{
    studentId: number;
    fullName: string;
    email: string;
    gradeLevel: string;
    attemptsCount: number;
    overallAccuracy: number | null;
    analyticsRestricted: boolean;
  }>;
  subjects: Array<{ id: number; name: string; difficultyLevel: string }>;
  topics: Array<{ id: number; subjectId: number; title: string }>;
  totalCompletedQuizzes: number;
}

interface BankQuestion {
  id: number;
  subjectName: string;
  topicTitle: string;
  questionText: string;
  difficulty: string;
  marks: number;
  explanation: string;
  options: Array<{ id: number; optionLabel: string; optionText: string; isCorrect: boolean }>;
}

export const TeacherPage: React.FC = () => {
  const [tab, setTab] = useState<'students' | 'questions' | 'curriculum'>('students');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [questionsList, setQuestionsList] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add Question form
  const [qSubjectId, setQSubjectId] = useState<number>(0);
  const [qTopicId, setQTopicId] = useState<number>(0);
  const [qText, setQText] = useState('');
  const [qDifficulty, setQDifficulty] = useState('Medium');
  const [qMarks, setQMarks] = useState(2);
  const [qExplanation, setQExplanation] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);

  // Add Subject & Topic form
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectDesc, setNewSubjectDesc] = useState('');
  const [newTopicSubjectId, setNewTopicSubjectId] = useState<number>(0);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicSummary, setNewTopicSummary] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ovRes, qRes] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/questions'),
      ]);
      const ovJson = await ovRes.json();
      const qJson = await qRes.json();
      if (ovRes.ok) {
        setOverview(ovJson);
        if (ovJson.subjects?.[0] && !qSubjectId) {
          setQSubjectId(ovJson.subjects[0].id);
          setNewTopicSubjectId(ovJson.subjects[0].id);
          const firstTopic = ovJson.topics?.find(
            (t: { subjectId: number }) => t.subjectId === ovJson.subjects[0].id,
          );
          if (firstTopic) setQTopicId(firstTopic.id);
        }
      }
      if (qRes.ok) setQuestionsList(qJson.questions ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await authFetch('/api/admin/questions', {
      method: 'POST',
      body: JSON.stringify({
        subjectId: qSubjectId,
        topicId: qTopicId,
        questionText: qText,
        explanation: qExplanation,
        difficulty: qDifficulty,
        marks: qMarks,
        options: [optA, optB, optC, optD],
        correctIndex: correctIdx,
      }),
    });
    if (res.ok) {
      setFeedback('Question added to question bank.');
      setQText('');
      setQExplanation('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      await loadAll();
    }
  };

  const handleDeleteQuestion = async (id: number) => {
    const res = await authFetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setQuestionsList((prev) => prev.filter((q) => q.id !== id));
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/subjects', {
      method: 'POST',
      body: JSON.stringify({ name: newSubjectName, description: newSubjectDesc }),
    });
    if (res.ok) {
      setFeedback('Subject created.');
      setNewSubjectName('');
      setNewSubjectDesc('');
      await loadAll();
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/topics', {
      method: 'POST',
      body: JSON.stringify({
        subjectId: newTopicSubjectId,
        title: newTopicTitle,
        summary: newTopicSummary,
      }),
    });
    if (res.ok) {
      setFeedback('Topic and adaptive assessment created.');
      setNewTopicTitle('');
      setNewTopicSummary('');
      await loadAll();
    }
  };

  if (loading || !overview) {
    return <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />;
  }

  const filteredTopicsForQ = overview.topics.filter((t) => t.subjectId === qSubjectId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#14223B]">
            Teacher & Admin Console
          </h1>
          <p className="text-sm text-[#52627A] mt-1">
            Monitor student progress, manage subjects & topics, and author question bank items.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {(['students', 'questions', 'curriculum'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                tab === t
                  ? 'bg-[#3478F6] text-white'
                  : 'text-[#52627A] hover:text-[#14223B]'
              }`}
            >
              {t === 'questions' ? 'Question Bank' : t}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {feedback}
        </div>
      )}

      {tab === 'students' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#14223B]">
              Enrolled Students ({overview.students.length})
            </h2>
            <span className="text-xs text-[#52627A] tabular-nums">
              Total completed quizzes: {overview.totalCompletedQuizzes}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-[#52627A]">
                  <th className="py-2.5 pr-4">Student Name</th>
                  <th className="py-2.5 pr-4">Email</th>
                  <th className="py-2.5 pr-4">Track</th>
                  <th className="py-2.5 pr-4 text-right">Quizzes</th>
                  <th className="py-2.5 pl-4 text-right">Overall Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.students.map((st) => (
                  <tr key={st.studentId}>
                    <td className="py-3 pr-4 font-semibold text-[#14223B]">{st.fullName}</td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">{st.email}</td>
                    <td className="py-3 pr-4 text-xs text-[#52627A]">{st.gradeLevel}</td>
                    <td className="py-3 pr-4 text-right font-mono-num tabular-nums">
                      {st.attemptsCount}
                    </td>
                    <td className="py-3 pl-4 text-right font-mono-num font-semibold tabular-nums">
                      {st.analyticsRestricted
                        ? 'Restricted'
                        : st.overallAccuracy !== null
                        ? `${st.overallAccuracy}%`
                        : '0%'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'questions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleAddQuestion}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 h-fit"
          >
            <h2 className="font-display text-base font-bold text-[#14223B]">
              Add Question to Bank
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">Subject</label>
              <select
                value={qSubjectId}
                onChange={(e) => {
                  const sid = Number(e.target.value);
                  setQSubjectId(sid);
                  const first = overview.topics.find((t) => t.subjectId === sid);
                  setQTopicId(first?.id ?? 0);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {overview.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">Topic</label>
              <select
                value={qTopicId}
                onChange={(e) => setQTopicId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {filteredTopicsForQ.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#52627A] mb-1">
                  Difficulty
                </label>
                <select
                  value={qDifficulty}
                  onChange={(e) => setQDifficulty(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52627A] mb-1">Marks</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={qMarks}
                  onChange={(e) => setQMarks(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Question Text
              </label>
              <textarea
                required
                rows={2}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 gap-2">
              <input
                required
                placeholder="Option A"
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Option B"
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Option C"
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Option D"
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Correct Option
              </label>
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value={0}>Option A</option>
                <option value={1}>Option B</option>
                <option value={2}>Option C</option>
                <option value={3}>Option D</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Answer Explanation
              </label>
              <textarea
                required
                rows={2}
                value={qExplanation}
                onChange={(e) => setQExplanation(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
            >
              <Plus className="h-4 w-4" />
              <span>Save Question</span>
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#14223B]">
              Question Bank ({questionsList.length})
            </h2>
            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {questionsList.map((q) => (
                <div key={q.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#52627A]">
                      {q.subjectName} · {q.topicTitle} · {q.difficulty} · {q.marks} mark(s)
                    </p>
                    <p className="text-sm font-semibold text-[#14223B]">{q.questionText}</p>
                    <p className="text-xs text-[#20B486]">
                      Correct: {q.options.find((o) => o.isCorrect)?.optionText}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete question"
                    onClick={() => handleDeleteQuestion(q.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'curriculum' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleAddSubject}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[#14223B]">Create Subject</h2>
            <input
              required
              placeholder="Subject name (e.g. Cloud Computing)"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <textarea
              required
              rows={3}
              placeholder="Subject description"
              value={newSubjectDesc}
              onChange={(e) => setNewSubjectDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#3478F6] text-white text-xs font-semibold"
            >
              Add Subject
            </button>
          </form>

          <form
            onSubmit={handleAddTopic}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[#14223B]">Create Topic</h2>
            <select
              value={newTopicSubjectId}
              onChange={(e) => setNewTopicSubjectId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {overview.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Topic title (e.g. Recursion & Backtracking)"
              value={newTopicTitle}
              onChange={(e) => setNewTopicTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <textarea
              required
              rows={3}
              placeholder="Topic summary & study guide"
              value={newTopicSummary}
              onChange={(e) => setNewTopicSummary(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#20B486] text-white text-xs font-semibold"
            >
              Add Topic
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
