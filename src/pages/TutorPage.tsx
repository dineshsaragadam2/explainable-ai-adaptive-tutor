import React, { useEffect, useState } from 'react';
import { Bot, Send } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

interface TopicOption {
  id: number;
  title: string;
  subjectName: string;
}

interface TutorMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  engineMode: string;
  createdAt: string;
}

export const TutorPage: React.FC = () => {
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<number | ''>('');
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const [topicsRes, msgRes] = await Promise.all([
        authFetch('/api/topics'),
        authFetch('/api/tutor/messages'),
      ]);
      const topicsJson = await topicsRes.json();
      const msgJson = await msgRes.json();
      if (topicsRes.ok) {
        const list = topicsJson.topics ?? [];
        setTopics(list);
        const arrays = list.find((t: TopicOption) => t.title.toLowerCase().includes('arrays'));
        if (arrays) setSelectedTopicId(arrays.id);
      }
      if (msgRes.ok) setMessages(msgJson.messages ?? []);
    };
    void load();
  }, []);

  const sendPrompt = async (
    text: string,
    mode?: 'ask' | 'simple' | 'example' | 'practice' | 'review_mistakes',
  ) => {
    if (!text.trim() || sending) return;
    setError(null);
    setSending(true);
    const userMsg: TutorMessage = {
      id: Date.now(),
      role: 'user',
      content: text.trim(),
      engineMode: 'user_prompt',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (mode === 'ask' || !mode) setInput('');

    try {
      const res = await authFetch('/api/tutor/ask', {
        method: 'POST',
        body: JSON.stringify({
          message: text.trim(),
          topicId: selectedTopicId === '' ? null : Number(selectedTopicId),
          mode: mode ?? 'ask',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Tutor request failed.');
      setMessages((prev) => [...prev, json.message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach AI Tutor.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/tutor_companion_badge_1796908213437.jpg"
            alt="AI Learning Assistant"
            referrerPolicy="no-referrer"
            className="h-12 w-12 rounded-xl object-cover border border-slate-200"
          />
          <div>
            <h1 className="font-display text-2xl font-bold text-[#14223B]">
              AI Learning Assistant
            </h1>
            <p className="text-xs text-[#52627A]">
              Ask questions, request simple explanations, practice problems, or review missed answers.
            </p>
          </div>
        </div>

        <div className="w-full sm:w-72">
          <label className="block text-[11px] font-semibold text-[#52627A] mb-1">
            Focus Topic Context
          </label>
          <select
            value={selectedTopicId}
            onChange={(e) => setSelectedTopicId(e.target.value ? Number(e.target.value) : '')}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#3478F6]/30"
          >
            <option value="">All Topics / General</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.subjectName} — {t.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Study Prompt Buttons */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => sendPrompt('Explain this topic in simple terms.', 'simple')}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#3478F6] text-xs font-semibold text-[#14223B]"
        >
          Explain Simply
        </button>
        <button
          type="button"
          onClick={() => sendPrompt('Give me a worked example for this topic.', 'example')}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#3478F6] text-xs font-semibold text-[#14223B]"
        >
          Worked Example
        </button>
        <button
          type="button"
          onClick={() => sendPrompt('Give me a practice question to try.', 'practice')}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#3478F6] text-xs font-semibold text-[#14223B]"
        >
          Practice Question
        </button>
        <button
          type="button"
          onClick={() => sendPrompt('Review my recent incorrect answers.', 'review_mistakes')}
          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#3478F6] text-xs font-semibold text-[#14223B]"
        >
          Review My Mistakes
        </button>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Chat Transcript */}
      <div className="bg-white border border-slate-200 rounded-2xl flex flex-col h-[500px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
              <Bot className="h-10 w-10 text-[#3478F6]" />
              <p className="font-display text-base font-bold text-[#14223B]">
                Start a study conversation
              </p>
              <p className="text-xs text-[#52627A]">
                Choose a topic above or tap one of the quick study actions. Each answer clearly
                indicates whether live Gemini AI or the Rule-Based Curriculum Tutor responded.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#3478F6] text-white'
                      : 'bg-[#F5F8FC] text-[#14223B] border border-slate-200'
                  }`}
                >
                  {m.content}
                </div>
                {m.role === 'assistant' && (
                  <span className="text-[11px] text-[#52627A] mt-1 px-1">
                    Source:{' '}
                    {m.engineMode === 'gemini'
                      ? 'Gemini AI Tutor (Live)'
                      : 'Rule-Based Curriculum Tutor (Fallback)'}
                  </span>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="text-xs text-[#52627A] px-2">Tutor is analyzing your topic context...</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input, 'ask');
          }}
          className="p-4 border-t border-slate-200 flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about Arrays, OOP, SQL Joins, or any topic..."
            className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#3478F6]/30"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3478F6] hover:bg-[#2563EB] text-white text-sm font-semibold disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
