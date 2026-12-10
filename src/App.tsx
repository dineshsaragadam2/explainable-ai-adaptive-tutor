import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Layout } from './components/Layout.tsx';
import {
  auth,
  authFetch,
  getLocalSessionToken,
  logOutAll,
} from './lib/firebase.ts';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { ParentPage } from './pages/ParentPage.tsx';
import { PerformancePage } from './pages/PerformancePage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { QuizPage } from './pages/QuizPage.tsx';
import { RecommendationsExplanationsPage } from './pages/RecommendationsExplanationsPage.tsx';
import { SubjectsPage } from './pages/SubjectsPage.tsx';
import { TeacherPage } from './pages/TeacherPage.tsx';
import { TutorPage } from './pages/TutorPage.tsx';
import type { NavSection, NotificationItem, UserProfile } from './types/api.ts';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [pendingQuizId, setPendingQuizId] = useState<number | null>(null);
  const [pendingQuizDifficulty, setPendingQuizDifficulty] = useState<string | undefined>(
    undefined,
  );

  const fetchCurrentUserAndNotifications = async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await res.json();
      setUser(data.user);
      if (data.user.role === 'parent') {
        setActiveNav('parent');
      } else if (data.user.role === 'teacher' || data.user.role === 'admin') {
        setActiveNav('teacher');
      } else {
        setActiveNav('dashboard');
      }
      const nRes = await authFetch('/api/notifications');
      if (nRes.ok) {
        const nJson = await nRes.json();
        setNotifications(nJson.notifications ?? []);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthChecking(false);
    }
  };

  useEffect(() => {
    const localToken = getLocalSessionToken();
    if (localToken) {
      void fetchCurrentUserAndNotifications();
      return;
    }

    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser || getLocalSessionToken()) {
        void fetchCurrentUserAndNotifications();
      } else {
        setUser(null);
        setAuthChecking(false);
      }
    });
    return () => unsub();
  }, []);

  const handleAuthSuccess = async (loggedInUser: UserProfile) => {
    setUser(loggedInUser);
    if (loggedInUser.role === 'parent') {
      setActiveNav('parent');
    } else if (loggedInUser.role === 'teacher' || loggedInUser.role === 'admin') {
      setActiveNav('teacher');
    } else {
      setActiveNav('dashboard');
    }
    try {
      const nRes = await authFetch('/api/notifications');
      if (nRes.ok) {
        const nJson = await nRes.json();
        setNotifications(nJson.notifications ?? []);
      }
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logOutAll();
    setUser(null);
    setNotifications([]);
    setActiveNav('dashboard');
  };

  const handleMarkAllRead = async () => {
    const res = await authFetch('/api/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  };

  const handleStartQuiz = (quizId: number, difficulty?: string) => {
    setPendingQuizId(quizId);
    setPendingQuizDifficulty(difficulty);
    setActiveNav('quiz');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F5F8FC] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 rounded-full border-2 border-[#3478F6] border-t-transparent animate-spin mx-auto" />
          <p className="text-xs font-medium text-[#52627A]">
            Loading Explainable AI Adaptive Tutor...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <Layout
      user={user}
      activeNav={activeNav}
      onNavigate={setActiveNav}
      notifications={notifications}
      onMarkAllRead={handleMarkAllRead}
      onLogout={handleLogout}
    >
      {activeNav === 'dashboard' && (
        <DashboardPage
          user={user}
          onNavigate={setActiveNav}
          onStartQuiz={handleStartQuiz}
        />
      )}
      {activeNav === 'subjects' && <SubjectsPage onStartQuiz={handleStartQuiz} />}
      {activeNav === 'quiz' && (
        <QuizPage
          initialQuizId={pendingQuizId}
          initialDifficulty={pendingQuizDifficulty}
          onClearInitialQuiz={() => {
            setPendingQuizId(null);
            setPendingQuizDifficulty(undefined);
          }}
          onNavigate={setActiveNav}
        />
      )}
      {activeNav === 'performance' && <PerformancePage />}
      {activeNav === 'recommendations' && (
        <RecommendationsExplanationsPage
          mode="recommendations"
          onStartQuiz={handleStartQuiz}
        />
      )}
      {activeNav === 'explanations' && (
        <RecommendationsExplanationsPage
          mode="explanations"
          onStartQuiz={handleStartQuiz}
        />
      )}
      {activeNav === 'history' && <HistoryPage />}
      {activeNav === 'tutor' && <TutorPage />}
      {activeNav === 'parent' && <ParentPage />}
      {activeNav === 'teacher' && <TeacherPage />}
      {activeNav === 'profile' && (
        <ProfilePage
          user={user}
          onUserUpdated={setUser}
          onLogout={handleLogout}
        />
      )}
    </Layout>
  );
}
