import { useMemo, useRef, useState } from 'react';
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
    <section className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-medium">全場共用投票 QR Code</h2>
        <p className="text-xs text-[#A3A098]">
          所有輪次皆共用同一個網址與 QR Code，參與者掃碼一次即可同步跟隨所有輪次與開票。
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6">
        <div
          ref={canvasContainerRef}
          className="bg-[#F5F4F0] p-4 rounded-2xl shrink-0"
        >
          <QRCodeCanvas
            value={votingUrl}
            size={200}
            level="H"
            bgColor="#F5F4F0"
            fgColor="#141413"
          />
        </div>

        <div className="flex-1 w-full space-y-3">
          <div className="p-3 rounded-xl bg-[#141413] border border-[#2B2B27] font-mono text-xs text-[#A3A098] break-all">
            {votingUrl}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="py-2.5 px-3 rounded-xl bg-[#6F9475] hover:bg-[#7FA685] text-[#141413] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4" /> 下載 PNG
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="py-2.5 px-3 rounded-xl bg-[#262623] hover:bg-[#31312D] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Maximize2 className="w-4 h-4" /> 全螢幕投影
            </button>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="py-2.5 px-3 rounded-xl bg-[#262623] hover:bg-[#31312D] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-[#8BB892]" /> 已複製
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#141413] flex flex-col items-center justify-center p-8 space-y-6">
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="absolute top-6 right-6 p-3 rounded-xl bg-[#1E1E1C] border border-[#31312D] hover:bg-[#262623]"
            aria-label="關閉全螢幕 QR Code"
          >
            <X className="w-6 h-6" />
          </button>

          <h3 className="text-3xl font-medium text-center">{eventTitle}</h3>
          <div className="bg-[#F5F4F0] p-6 rounded-3xl">
            <QRCodeSVG
              value={votingUrl}
              size={360}
              level="H"
              bgColor="#F5F4F0"
              fgColor="#141413"
            />
          </div>
          <p className="text-lg text-[#A3A098] font-mono">{votingUrl}</p>
        </div>
      )}
    </section>
  );
}
