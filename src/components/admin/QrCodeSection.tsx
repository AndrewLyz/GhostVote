import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, Maximize2, X } from 'lucide-react';
import { getAppRouteUrl, getVotingUrl } from '../../utils/url';

interface QrCodeSectionProps {
  eventId: string;
  eventTitle: string;
}

export function QrCodeSection({ eventId, eventTitle }: QrCodeSectionProps) {
  const votingUrl = useMemo(() => getVotingUrl(eventId), [eventId]);
  const resultsUrl = useMemo(
    () => getAppRouteUrl('/results', eventId),
    [eventId]
  );
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const [copiedKey, setCopiedKey] = useState<'vote' | 'results' | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const safeSlug = eventId.replace(/[^a-z0-9-_]+/gi, '_');

  const handleDownloadPng = () => {
    const canvas = canvasContainerRef.current?.querySelector('canvas');
    if (!canvas) return;
    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `ghostvote-${safeSlug}-qrcode.png`;
    link.click();
  };

  const handleDownloadSvg = () => {
    const svg = svgContainerRef.current?.querySelector('svg');
    if (!svg) return;
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(svg);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ghostvote-${safeSlug}-qrcode.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyUrl = async (url: string, key: 'vote' | 'results') => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard may be blocked in non-HTTPS contexts
    }
  };

  return (
    <section className="glass-card rounded-2xl p-6 space-y-5 animate-stage-enter">
      <div className="space-y-1">
        <h2 className="text-base font-medium text-[#F6F5F0]">
          「{eventTitle}」專屬投票 QR Code
        </h2>
        <p className="text-xs text-[#A5A29A]">
          本活動專屬網址（代碼 <code className="font-mono text-[#EEEDE8]">{eventId}</code>），所有輪次皆共用此 QR Code。
        </p>
      </div>

      {/* Hidden high-res SVG for crisp vector download */}
      <div ref={svgContainerRef} className="hidden" aria-hidden="true">
        <QRCodeSVG
          value={votingUrl}
          size={512}
          level="H"
          bgColor="#F6F5F0"
          fgColor="#131312"
          includeMargin
        />
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6">
        <div
          ref={canvasContainerRef}
          className="bg-[#F6F5F0] p-4 rounded-2xl shrink-0"
        >
          <QRCodeCanvas
            value={votingUrl}
            size={200}
            level="H"
            bgColor="#F6F5F0"
            fgColor="#131312"
          />
        </div>

        <div className="flex-1 w-full space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] text-[#74716A]">參與者投票網址</p>
            <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] font-mono text-xs text-[#A5A29A] break-all">
              {votingUrl}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="py-2.5 px-3 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> 下載 PNG
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="py-2.5 px-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> 下載 SVG
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="py-2.5 px-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" /> 全螢幕
            </button>
            <button
              type="button"
              onClick={() => handleCopyUrl(votingUrl, 'vote')}
              className="py-2.5 px-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              {copiedKey === 'vote' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#92BD9A]" /> 已複製
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> 複製連結
                </>
              )}
            </button>
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#74716A] font-mono truncate max-w-full">
              投影看板：{resultsUrl}
            </span>
            <button
              type="button"
              onClick={() => handleCopyUrl(resultsUrl, 'results')}
              className="text-[#92BD9A] hover:underline shrink-0"
            >
              {copiedKey === 'results' ? '已複製投影網址' : '複製投影網址'}
            </button>
          </div>
        </div>
      </div>

      {modalOpen &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-[#131312] flex flex-col items-center justify-center p-8 space-y-6 animate-stage-enter">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute top-6 right-6 p-3 rounded-xl glass-pill hover:bg-white/[0.08]"
              aria-label="關閉全螢幕 QR Code"
            >
              <X className="w-6 h-6" />
            </button>

            <h3 className="text-3xl font-medium text-center text-[#F6F5F0]">
              {eventTitle}
            </h3>
            <div className="bg-[#F6F5F0] p-6 rounded-3xl w-full max-w-[380px]">
              <QRCodeSVG
                value={votingUrl}
                size={340}
                style={{ width: '100%', height: 'auto' }}
                level="H"
                bgColor="#F6F5F0"
                fgColor="#131312"
              />
            </div>
            <p className="text-base md:text-lg text-[#A5A29A] font-mono break-all text-center">
              {votingUrl}
            </p>
          </div>,
          document.body
        )}
    </section>
  );
}
