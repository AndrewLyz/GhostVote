import { useState, type FormEvent } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { signInAdminWithEmail } from '../../services/firebase';

interface AdminAuthGateProps {
  isFirebaseAdmin: boolean;
  children: React.ReactNode;
}

export function AdminAuthGate({
  isFirebaseAdmin,
  children,
}: AdminAuthGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  if (isFirebaseAdmin) {
    return <>{children}</>;
  }

  const handleFirebaseAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInAdminWithEmail(email, password);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `主持人登入失敗：${err.message}`
          : '主持人登入失敗，請確認帳號密碼。'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 pt-safe pb-safe bg-[#131312] text-[#EEEDE8]">
      <div className="max-w-md w-full glass-card rounded-2xl p-6 sm:p-8 space-y-6 animate-card-reveal">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.25em] text-[#74716A]">
            GhostVote Admin
          </p>
          <h1 className="text-xl font-medium text-[#F6F5F0]">主持人後台登入</h1>
          <p className="text-xs text-[#A5A29A] leading-relaxed">
            請使用 Firebase 主持人帳號登入，以控場、管理題目並檢視匿名交叉分析。
          </p>
        </div>

        <form onSubmit={handleFirebaseAdminSubmit} className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#92BD9A] bg-[#74A07D]/12 border border-[#74A07D]/30 rounded-xl px-3.5 py-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>權限由 Firestore 安全規則直接驗證，保護所有投票者隱私</span>
          </div>

          <div className="space-y-2">
            <label htmlFor="admin-email" className="text-xs text-[#A5A29A]">
              主持人 Email
            </label>
            <input
              id="admin-email"
              name="username"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#F6F5F0]"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="admin-password" className="text-xs text-[#A5A29A]">
              主持人密碼
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#F6F5F0]"
            />
          </div>

          {authError && (
            <p className="text-xs text-[#E59789] leading-relaxed">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="w-full py-3.5 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            登入主持人後台
          </button>
        </form>
      </div>

      <p className="mt-6 text-[11px] font-mono text-[#74716A]">
        {__APP_VERSION__}
      </p>
    </div>
  );
}
