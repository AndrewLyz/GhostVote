import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, Maximize2, X } from 'lucide-react';
import { getVotingUrl } from '../../utils/url';

interface QrCodeSectionProps {
  eventTitle: string;
}

export function QrCodeSection({ eventTitle }: QrCodeSectionProps) {
  const votingUrl = useMemo(() => getVotingUrl(), []);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const handleDownloadPng = () => {
    const canvas = canvasContainerRef.current?.querySelector('canvas');
    if (!canvas) return;
    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `ghostvote-qrcode.png`;
    link.click();
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(votingUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked in non-HTTPS contexts
    }
  };

  return (
    <section className="glass-card rounded-2xl p-6 space-y-5 animate-stage-enter">
      <div className="space-y-1">
        <h2 className="text-base font-medium text-[#F6F5F0]">
          全場共用投票 QR Code
        </h2>
        <p className="text-xs text-[#A5A29A]">
          所有輪次皆共用同一個網址與 QR Code，參與者掃碼一次即可同步跟隨所有輪次與開票。
        </p>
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
          <div className="p-3.5 rounded-xl bg-black/35 border border-white/[0.08] font-mono text-xs text-[#A5A29A] break-all">
            {votingUrl}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="py-2.5 px-3 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4" /> 下載 PNG
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="py-2.5 px-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Maximize2 className="w-4 h-4" /> 全螢幕投影
            </button>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="py-2.5 px-3 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#92BD9A]" /> 已複製
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> 複製網址
                </>
              )}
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
