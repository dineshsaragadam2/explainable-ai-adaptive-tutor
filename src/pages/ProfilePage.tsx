import React, { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';
import type {
  NotificationPrefs,
  PrivacyPrefs,
  StudentProfile,
  UserProfile,
  UserRole,
} from '../types/api.ts';

interface ProfilePageProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onUserUpdated,
  onLogout,
}) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [ageGroup, setAgeGroup] = useState(user.ageGroup || '16-18');
  const [role, setRole] = useState<UserRole>(user.role);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [gradeLevel, setGradeLevel] = useState('Undergraduate / CS Track');
  const [learningGoal, setLearningGoal] = useState('Master core concepts');
  const [dailyTarget, setDailyTarget] = useState(45);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    quizReminders: true,
    recommendationAlerts: true,
    weeklyDigest: true,
    parentUpdates: true,
  });
  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPrefs>({
    shareDetailedScoresWithParent: true,
    allowTeacherAnalytics: true,
    ageAppropriateMode: false,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadMe = async () => {
      const res = await authFetch('/api/auth/me');
      const json = await res.json();
      if (res.ok && json.user) {
        setFullName(json.user.fullName);
        setAgeGroup(json.user.ageGroup || '16-18');
        setRole(json.user.role);
        if (json.user.notificationPrefs) setNotifPrefs(json.user.notificationPrefs);
        if (json.user.privacyPrefs) setPrivacyPrefs(json.user.privacyPrefs);
        if (json.studentProfile) {
          setStudentProfile(json.studentProfile);
          setGradeLevel(json.studentProfile.gradeLevel);
          setLearningGoal(json.studentProfile.learningGoal);
          setDailyTarget(json.studentProfile.dailyTargetMinutes);
        }
      }
    };
    void loadMe();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (role !== user.role) {
        await authFetch('/api/auth/role', {
          method: 'PATCH',
          body: JSON.stringify({ role }),
        });
      }
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          ageGroup,
          gradeLevel,
          learningGoal,
          dailyTargetMinutes: dailyTarget,
          notificationPrefs: notifPrefs,
          privacyPrefs,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update profile.');
      onUserUpdated({ ...json.user, role });
      setMessage('Profile, notification, and privacy preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not change password.');
    } else {
      setMessage(json.message);
      setCurrentPassword('');
      setNewPassword('');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#14223B]">
            Profile & Account Settings
          </h1>
          <p className="text-sm text-[#52627A] mt-1">
            Manage personal information, workspace role, privacy consent, and security.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold"
        >
          Sign Out
        </button>
      </div>

      {message && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
          {message}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
      >
        <h2 className="font-display text-base font-bold text-[#14223B]">
          Account & Role Settings
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-[#52627A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">
              Active Workspace Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="student">Student</option>
              <option value="parent">Parent</option>
              <option value="teacher">Teacher / Admin</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">Age Group</label>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="10-13">10–13 years</option>
              <option value="14-15">14–15 years</option>
              <option value="16-18">16–18 years</option>
              <option value="19-24">19–24 years</option>
              <option value="25+">25+ / Adult</option>
            </select>
          </div>
        </div>

        {(role === 'student' || studentProfile) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Grade / Academic Track
              </label>
              <input
                type="text"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Learning Goal
              </label>
              <input
                type="text"
                value={learningGoal}
                onChange={(e) => setLearningGoal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52627A] mb-1">
                Daily Target (minutes)
              </label>
              <input
                type="number"
                min={10}
                max={240}
                value={dailyTarget}
                onChange={(e) => setDailyTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#14223B]">Notification Preferences</h3>
            {(
              [
                ['quizReminders', 'Quiz & practice reminders'],
                ['recommendationAlerts', 'New adaptive recommendation alerts'],
                ['weeklyDigest', 'Weekly mastery summary'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-xs text-[#52627A]">
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#3478F6]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#14223B]">Privacy & Consent Controls</h3>
            {(
              [
                ['shareDetailedScoresWithParent', 'Share detailed quiz scores with linked parents'],
                ['allowTeacherAnalytics', 'Allow teacher performance analytics visibility'],
                ['ageAppropriateMode', 'Enable age-appropriate guided study tone'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-xs text-[#52627A]">
                <input
                  type="checkbox"
                  checked={privacyPrefs[key]}
                  onChange={(e) =>
                    setPrivacyPrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#3478F6]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-[#3478F6] hover:bg-[#2563EB] text-white text-xs font-semibold"
        >
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <form
        onSubmit={handleChangePassword}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
      >
        <h2 className="font-display text-base font-bold text-[#14223B]">Password Security</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">
              Current Password (if set)
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52627A] mb-1">
              New Password (min 6 chars)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#14223B]"
        >
          Update Password
        </button>
      </form>
    </div>
  );
};
