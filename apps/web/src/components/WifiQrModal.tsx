import React, { useEffect, useMemo, useState } from 'react';
import { X, Wifi, Copy, Check, Download, Save, Loader2 } from 'lucide-react';
import { buildWifiQrPayload, generateQrMatrix } from '../utils/qrCode.js';

export const DEFAULT_WIFI_SSID = 'CK Transient Inn 4-224';
export const UNIT_WIFI_PASSWORD = '224@CKtransientinn';

interface WifiQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSsid?: string;
  initialPassword?: string;
  onSaveWifi?: (next: { wifiSsid: string; wifiPassword: string }) => Promise<void> | void;
}

export const WifiQrModal: React.FC<WifiQrModalProps> = ({
  isOpen,
  onClose,
  initialSsid = DEFAULT_WIFI_SSID,
  initialPassword = UNIT_WIFI_PASSWORD,
  onSaveWifi,
}) => {
  const [ssid, setSsid] = useState<string>(initialSsid || DEFAULT_WIFI_SSID);
  const [password, setPassword] = useState<string>(initialPassword || UNIT_WIFI_PASSWORD);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSsid(initialSsid || DEFAULT_WIFI_SSID);
    setPassword(initialPassword || UNIT_WIFI_PASSWORD);
    setSaveError(null);
    setSavedOk(false);
  }, [isOpen, initialSsid, initialPassword]);

  const effectiveSsid = ssid.trim() || DEFAULT_WIFI_SSID;
  const effectivePassword = password.trim() || UNIT_WIFI_PASSWORD;
  const hasUnsavedChanges =
    effectiveSsid !== (initialSsid || DEFAULT_WIFI_SSID) ||
    effectivePassword !== (initialPassword || UNIT_WIFI_PASSWORD);

  const qrPayload = useMemo(
    () => buildWifiQrPayload(effectiveSsid, effectivePassword),
    [effectiveSsid, effectivePassword]
  );
  const qrMatrix = useMemo(() => {
    try {
      return generateQrMatrix(qrPayload);
    } catch {
      return null;
    }
  }, [qrPayload]);

  if (!isOpen) return null;

  const handleSave = async () => {
    const trimmedSsid = ssid.trim();
    const trimmedPassword = password.trim();
    if (!trimmedSsid || trimmedSsid.length > 64) {
      setSaveError('Wi-Fi network name (SSID) must be 1 to 64 characters.');
      return;
    }
    if (trimmedPassword.length < 4 || trimmedPassword.length > 64) {
      setSaveError('Wi-Fi password must be 4 to 64 characters.');
      return;
    }
    if (!onSaveWifi) return;
    try {
      setIsSaving(true);
      setSaveError(null);
      setSavedOk(false);
      await onSaveWifi({ wifiSsid: trimmedSsid, wifiPassword: trimmedPassword });
      setSavedOk(true);
      window.setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save Wi-Fi settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPassword = () => {
    void navigator.clipboard?.writeText(effectivePassword);
    setCopiedPassword(true);
    window.setTimeout(() => setCopiedPassword(false), 2000);
  };

  const handleCopyGuestMessage = () => {
    const msg = [
      'CK Transient Inn — Unit 4-224 Wi-Fi',
      `Network (SSID): ${effectiveSsid}`,
      `Password: ${effectivePassword}`,
    ].join('\n');
    void navigator.clipboard?.writeText(msg);
    setCopiedCard(true);
    window.setTimeout(() => setCopiedCard(false), 2000);
  };

  const handleDownloadPng = () => {
    if (!qrMatrix) return;
    const size = qrMatrix.length;
    const quiet = 4;
    const scale = 10;
    const qrPx = (size + quiet * 2) * scale;
    const cardW = qrPx + 80;
    const cardH = qrPx + 170;

    const canvas = document.createElement('canvas');
    canvas.width = cardW;
    canvas.height = cardH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cardW, cardH);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CK Transient Inn — Unit 4-224 Wi-Fi', cardW / 2, 38);

    ctx.fillStyle = '#4b5563';
    ctx.font = '14px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Scan QR code to connect automatically', cardW / 2, 62);

    const offsetX = (cardW - qrPx) / 2;
    const offsetY = 78;
    ctx.fillStyle = '#111827';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (qrMatrix[r][c]) {
          ctx.fillRect(offsetX + (c + quiet) * scale, offsetY + (r + quiet) * scale, scale, scale);
        }
      }
    }

    ctx.fillStyle = '#111827';
    ctx.font = '600 15px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`Network: ${effectiveSsid}`, cardW / 2, offsetY + qrPx + 26);

    ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`Password: ${effectivePassword}`, cardW / 2, offsetY + qrPx + 54);

    const link = document.createElement('a');
    link.download = 'CK-Unit-4-224-WiFi-QR.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wifi-modal-title"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Wifi className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="wifi-modal-title" className="text-sm font-semibold text-zinc-50">
                Unit 4-224 Guest Wi-Fi
              </h2>
              <p className="text-xs text-zinc-400">Scan QR, copy password, or update saved Wi-Fi</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Wi-Fi dialog"
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* QR Code Preview */}
          <div className="flex flex-col items-center justify-center p-5 bg-white rounded-xl border border-zinc-200">
            {qrMatrix ? (
              <svg
                viewBox={`-4 -4 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                className="w-48 h-48"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`Wi-Fi QR code for ${effectiveSsid}`}
              >
                <rect x={-4} y={-4} width={qrMatrix.length + 8} height={qrMatrix.length + 8} fill="#ffffff" />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#111827" /> : null
                  )
                )}
              </svg>
            ) : (
              <p className="text-xs text-rose-600">Wi-Fi credentials are too long for QR code.</p>
            )}
            <p className="mt-2 text-[11px] font-medium text-zinc-600">
              Point phone camera to join automatically
            </p>
          </div>

          {/* Editable Network Name (SSID) */}
          <div>
            <label htmlFor="wifi-ssid-input" className="block text-xs font-medium text-zinc-400 mb-1">
              Wi-Fi Network Name (SSID)
            </label>
            <input
              id="wifi-ssid-input"
              type="text"
              maxLength={64}
              value={ssid}
              onChange={(e) => {
                setSsid(e.target.value);
                setSavedOk(false);
              }}
              placeholder={DEFAULT_WIFI_SSID}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Editable Password + Copy */}
          <div>
            <label htmlFor="wifi-password-input" className="block text-xs font-medium text-zinc-400 mb-1">
              Wi-Fi Password
            </label>
            <div className="flex items-center gap-2">
              <input
                id="wifi-password-input"
                type="text"
                maxLength={64}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setSavedOk(false);
                }}
                placeholder={UNIT_WIFI_PASSWORD}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-sm font-semibold text-emerald-300 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleCopyPassword}
                className="shrink-0 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedPassword ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {saveError && (
            <p role="alert" className="text-xs text-rose-400">
              {saveError}
            </p>
          )}

          {onSaveWifi && (
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !hasUnsavedChanges}
              className="w-full py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Saving Wi-Fi Settings...</span>
                </>
              ) : savedOk ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Saved to CK-Planner</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save Wi-Fi Settings</span>
                </>
              )}
            </button>
          )}

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={handleCopyGuestMessage}
              className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedCard ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-400">Copied Guest Text</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Guest Text</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrMatrix}
              className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download QR Card PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
