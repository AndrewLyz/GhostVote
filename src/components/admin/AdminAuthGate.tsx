import { useState, type FormEvent } from 'react';
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { signInAdminWithEmail } from '../../services/firebase';

const SESSION_KEY = 'ghostvote_admin_passcode_ok';

interface AdminAuthGateProps {
  isFirebaseAdmin: boolean;
  children: React.ReactNode;
}

export function AdminAuthGate({
  isFirebaseAdmin,
  children,
}: AdminAuthGateProps) {
  const configuredPassword =
    (import.meta.env.VITE_ADMIN_PASSWORD as string | undefined) ?? '';

  const [passcodeVerified, setPasscodeVerified] = useState<boolean>(() => {
    if (!configuredPassword) return true;
    return sessionStorage.getItem(SESSION_KEY) === '1';
  });

  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  if (passcodeVerified && isFirebaseAdmin) {
    return <>{children}</>;
  }

  const handlePasscodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (passcodeInput === configuredPassword) {
      sessionStorage.setItem(SESSION_KEY, '1');
      setPasscodeVerified(true);
      setPasscodeError(null);
    } else {
      setPasscodeError('管理密碼不正確，請重新輸入。');
    }
  };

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
          ? `Firebase 主持人登入失敗：${err.message}`
          : 'Firebase 主持人登入失敗，請確認帳號密碼。'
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
          <h1 className="text-xl font-medium">主持人後台驗證</h1>
          <p className="text-xs text-[#A3A098] leading-relaxed">
            為確保資料庫層級嚴格保護投票者隱私，後台採用「管理密碼 ＋ Firebase 主持人帳號」雙重驗證。
          </p>
        </div>

        {!passcodeVerified ? (
          <form onSubmit={handlePasscodeSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs text-[#A3A098] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                步驟 1 / 2：輸入後台管理密碼（VITE_ADMIN_PASSWORD）
              </label>
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="請輸入管理密碼"
                autoFocus
                className="w-full px-4 py-3 rounded-xl bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm"
              />
            </div>

            {passcodeError && (
              <p className="text-xs text-[#E59284]">{passcodeError}</p>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-[#6F9475] hover:bg-[#7FA685] text-[#141413] font-semibold text-sm transition-colors"
            >
              驗證管理密碼
            </button>
          </form>
        ) : (
          <form onSubmit={handleFirebaseAdminSubmit} className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-[#8BB892] bg-[#6F9475]/10 border border-[#6F9475]/30 rounded-lg px-3 py-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>管理密碼已驗證，請登入 Firebase 主持人帳號以存取完整資料</span>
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
        )}
      </div>
    </div>
  );
}
