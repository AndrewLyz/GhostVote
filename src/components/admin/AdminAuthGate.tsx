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
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#141413] text-[#EBE9E4]">
      <div className="max-w-md w-full bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-[0.25em] text-[#726F68]">
            GhostVote Admin
          </p>
          <h1 className="text-xl font-medium">主持人後台登入</h1>
          <p className="text-xs text-[#A3A098] leading-relaxed">
            請使用 Firebase 主持人帳號登入，以控場、管理題目並檢視匿名交叉分析。
          </p>
        </div>

        <form onSubmit={handleFirebaseAdminSubmit} className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#8BB892] bg-[#6F9475]/10 border border-[#6F9475]/30 rounded-lg px-3 py-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>權限由 Firestore 安全規則直接驗證，保護所有投票者隱私</span>
          </div>

          <div className="space-y-2">
            <label className="text-xs text-[#A3A098]">主持人 Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs text-[#A3A098]">主持人密碼</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm"
            />
          </div>

          {authError && (
            <p className="text-xs text-[#E59284] leading-relaxed">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="w-full py-3.5 rounded-xl bg-[#6F9475] hover:bg-[#7FA685] text-[#141413] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            登入主持人後台
          </button>
        </form>
      </div>
    </div>
  );
}
