import { AlertTriangle } from 'lucide-react';

export function FirebaseSetupNotice() {
  return (
    <div className="min-h-screen bg-[#141413] text-[#EBE9E4] flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-[#1E1E1C] border border-[#31312D] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-3 text-[#C99A52]">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <h1 className="text-lg font-medium tracking-wide">
            尚未設定 Firebase 環境變數
          </h1>
        </div>
        <p className="text-sm text-[#A3A098] leading-relaxed">
          請複製專案根目錄的 <code className="px-1.5 py-0.5 rounded bg-[#262623] text-[#EBE9E4]">.env.example</code> 為{' '}
          <code className="px-1.5 py-0.5 rounded bg-[#262623] text-[#EBE9E4]">.env</code>，並填入您的 Firebase Web App 設定與{' '}
          <code className="px-1.5 py-0.5 rounded bg-[#262623] text-[#EBE9E4]">VITE_ADMIN_PASSWORD</code> 後重新啟動開發伺服器。
        </p>
        <p className="text-xs text-[#726F68]">
          詳細設定步驟請參閱專案根目錄的 README.md。
        </p>
      </div>
    </div>
  );
}
