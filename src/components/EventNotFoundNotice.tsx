import { AlertCircle } from 'lucide-react';
import { getAppRouteUrl } from '../utils/url';

interface EventNotFoundNoticeProps {
  requestedEventId: string;
  targetRoute: '/' | '/results';
}

export function EventNotFoundNotice({
  requestedEventId,
  targetRoute,
}: EventNotFoundNoticeProps) {
  return (
    <div className="min-h-screen bg-[#131312] text-[#EEEDE8] flex items-center justify-center p-6">
      <div className="max-w-sm w-full glass-card border-[#D4A459]/35 rounded-2xl p-8 text-center space-y-4 animate-card-reveal">
        <div className="w-12 h-12 mx-auto rounded-full bg-[#D4A459]/15 border border-[#D4A459]/35 flex items-center justify-center">
          <AlertCircle className="w-6 h-6 text-[#E3B873]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-medium text-[#F6F5F0]">找不到此活動</h1>
          <p className="text-xs text-[#A5A29A] leading-relaxed">
            活動代碼{' '}
            <code className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[#EEEDE8] font-mono">
              {requestedEventId}
            </code>{' '}
            不存在或已被主持人刪除，請重新掃描現場提供的最新 QR Code。
          </p>
        </div>
        <a
          href={getAppRouteUrl(targetRoute)}
          className="inline-flex items-center justify-center w-full py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium text-[#EEEDE8] transition-colors"
        >
          前往目前預設活動
        </a>
      </div>
    </div>
  );
}
