import React, { useEffect, useMemo, useState } from 'react';
import { X, Wifi, Copy, Check, Download, Save, Loader2, KeyRound, HardDrive, Camera } from 'lucide-react';
import { buildWifiQrPayload, generateQrMatrix } from '../utils/qrCode.js';
import { DEFAULT_PUBLIC_BOOTH_ORIGIN, DEFAULT_UNIT_LOCKBOX_PIN } from '../utils/bookingSummary.js';
import { fetchBoothDriveStatus, testBoothDriveConnection } from '../api.js';

export const DEFAULT_WIFI_SSID = 'CK Transient Inn 4-224';
export const UNIT_WIFI_PASSWORD = '224@CKtransientinn';

const CK_GABLE_PATH = 'M 128 24 L 202 98 H 168 L 128 58 L 88 98 H 54 Z';
const CK_C_PATH =
  'M 128.2 129.8 A 54 54 0 1 0 128.2 206.2 L 111.2 189.2 A 30 30 0 1 1 111.2 146.8 Z';
const CK_K_PATH =
  'M 144 116 H 168 V 136 L 188 116 H 220 L 168 168 L 220 220 H 188 L 168 200 V 220 H 144 Z';

interface WifiQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSsid?: string;
  initialPassword?: string;
  initialLockboxPin?: string;
  onSaveWifi?: (next: {
    wifiSsid: string;
    wifiPassword: string;
    lockboxPin: string;
  }) => Promise<void> | void;
  onNotice?: (message: string, level?: 'success' | 'error') => void;
}

export const WifiQrModal: React.FC<WifiQrModalProps> = ({
  isOpen,
  onClose,
  initialSsid = DEFAULT_WIFI_SSID,
  initialPassword = UNIT_WIFI_PASSWORD,
  initialLockboxPin = DEFAULT_UNIT_LOCKBOX_PIN,
  onSaveWifi,
  onNotice,
}) => {
  const [ssid, setSsid] = useState<string>(initialSsid || DEFAULT_WIFI_SSID);
  const [password, setPassword] = useState<string>(initialPassword || UNIT_WIFI_PASSWORD);
  const [lockboxPin, setLockboxPin] = useState<string>(
    initialLockboxPin || DEFAULT_UNIT_LOCKBOX_PIN
  );
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [driveStatus, setDriveStatus] = useState<{
    configured: boolean;
    connected?: boolean;
    folderName?: string;
    error?: string;
  } | null>(null);
  const [isTestingDrive, setIsTestingDrive] = useState(false);
  const [driveTestMessage, setDriveTestMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSsid(initialSsid || DEFAULT_WIFI_SSID);
    setPassword(initialPassword || UNIT_WIFI_PASSWORD);
    setLockboxPin(initialLockboxPin || DEFAULT_UNIT_LOCKBOX_PIN);
    setSaveError(null);
    setSavedOk(false);
    setDriveTestMessage(null);

    let cancelled = false;
    fetchBoothDriveStatus()
      .then((res) => {
        if (!cancelled) setDriveStatus({ configured: res.configured, connected: Boolean(res.rootFolderId) });
      })
      .catch(() => {
        if (!cancelled) setDriveStatus(null);
      });

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, initialSsid, initialPassword, initialLockboxPin, onClose]);

  const effectiveSsid = ssid.trim() || DEFAULT_WIFI_SSID;
  const effectivePassword = password.trim() || UNIT_WIFI_PASSWORD;
  const effectiveLockbox = lockboxPin.trim() || DEFAULT_UNIT_LOCKBOX_PIN;
  const hasUnsavedChanges =
    effectiveSsid !== (initialSsid || DEFAULT_WIFI_SSID) ||
    effectivePassword !== (initialPassword || UNIT_WIFI_PASSWORD) ||
    effectiveLockbox !== (initialLockboxPin || DEFAULT_UNIT_LOCKBOX_PIN);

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

  const boothQrMatrix = useMemo(() => {
    try {
      return generateQrMatrix(`${DEFAULT_PUBLIC_BOOTH_ORIGIN}/booth`);
    } catch {
      return null;
    }
  }, []);

  if (!isOpen) return null;

  const handleSave = async () => {
    const trimmedSsid = ssid.trim();
    const trimmedPassword = password.trim();
    const trimmedLockbox = lockboxPin.trim();
    if (!trimmedSsid || trimmedSsid.length > 64) {
      setSaveError('Wi-Fi network name (SSID) must be 1 to 64 characters.');
      return;
    }
    if (trimmedPassword.length < 4 || trimmedPassword.length > 64) {
      setSaveError('Wi-Fi password must be 4 to 64 characters.');
      return;
    }
    if (!/^[A-Za-z0-9#* -]{3,12}$/.test(trimmedLockbox)) {
      setSaveError('Lockbox PIN must be 3 to 12 digits or characters.');
      return;
    }
    if (!onSaveWifi) return;
    try {
      setIsSaving(true);
      setSaveError(null);
      setSavedOk(false);
      await onSaveWifi({
        wifiSsid: trimmedSsid,
        wifiPassword: trimmedPassword,
        lockboxPin: trimmedLockbox,
      });
      setSavedOk(true);
      window.setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save guest access settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestDrive = async () => {
    try {
      setIsTestingDrive(true);
      setDriveTestMessage(null);
      const res = await testBoothDriveConnection();
      const folder = res.folderName || 'CK Stay Booth — Unit 4-224';
      setDriveStatus({
        configured: true,
        connected: Boolean(res.connected),
        folderName: folder,
      });
      const msg = `Verified! Connected to "${folder}" in Google Drive.`;
      setDriveTestMessage(msg);
      onNotice?.(msg, 'success');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Google Drive connection failed.';
      setDriveStatus({
        configured: Boolean(driveStatus?.configured),
        connected: false,
        error: errMsg,
      });
      setDriveTestMessage(null);
      onNotice?.(errMsg, 'error');
    } finally {
      setIsTestingDrive(false);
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

  const handleDownloadTabletopDualCard = () => {
    if (!qrMatrix || !boothQrMatrix) return;
    const cardW = 1080;
    const cardH = 740;
    const canvas = document.createElement('canvas');
    canvas.width = cardW;
    canvas.height = cardH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm Paper + Brass double border
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(0, 0, cardW, cardH);
    ctx.strokeStyle = '#C89B54';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, cardW - 36, cardH - 36);
    ctx.strokeStyle = 'rgba(30, 77, 59, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, cardW - 60, cardH - 60);

    // Official Gable-Roof CK mark
    if (typeof Path2D !== 'undefined') {
      ctx.save();
      ctx.translate(64, 48);
      ctx.scale(0.38, 0.38);
      ctx.fillStyle = '#C89B54';
      ctx.fill(new Path2D(CK_GABLE_PATH));
      ctx.fillStyle = '#1E4D3B';
      ctx.fill(new Path2D(CK_C_PATH));
      ctx.fill(new Path2D(CK_K_PATH));
      ctx.restore();
    }

    ctx.fillStyle = '#1E4D3B';
    ctx.font = '800 32px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CK TRANSIENT INN', 170, 95);
    ctx.fillStyle = '#52645B';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('UNIT 4-224 · THE COURTYARDS · BAGUIO CITY', 170, 126);

    const drawQrCard = (
      matrix: boolean[][],
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      line1: string,
      line2: string,
      borderColor: string,
      qrColor: string
    ) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = '#1E4D3B';
      ctx.font = '800 22px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, x + w / 2, y + 44);

      const size = matrix.length;
      const qrBox = 280;
      const cell = qrBox / (size + 4);
      const qx = x + (w - qrBox) / 2;
      const qy = y + 66;
      ctx.fillStyle = qrColor;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (matrix[r][c]) {
            ctx.fillRect(qx + (c + 2) * cell, qy + (r + 2) * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }

      ctx.fillStyle = '#161A18';
      ctx.font = '700 19px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(line1, x + w / 2, qy + qrBox + 42);
      ctx.fillStyle = '#52645B';
      ctx.font = '500 16px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(line2, x + w / 2, qy + qrBox + 72);
    };

    drawQrCard(
      qrMatrix,
      64,
      172,
      456,
      484,
      '1. GUEST WI-FI',
      effectivePassword,
      `Network: ${effectiveSsid}`,
      'rgba(30, 77, 59, 0.28)',
      '#1E4D3B'
    );

    drawQrCard(
      boothQrMatrix,
      560,
      172,
      456,
      484,
      '2. STAY PHOTO BOOTH',
      'cktransientinn.tech/booth',
      'Enter the 4-digit Booth PIN on your receipt',
      '#C89B54',
      '#161A18'
    );

    const link = document.createElement('a');
    link.download = 'CK-Unit-4-224-Tabletop-WiFi-Booth-Card.png';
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
        className="w-full max-w-md max-h-[90dvh] flex flex-col bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Wifi className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="wifi-modal-title" className="text-sm font-semibold text-zinc-50">
                Unit 4-224 Guest Wi-Fi &amp; Access
              </h2>
              <p className="text-xs text-zinc-400">Wi-Fi QR, Lockbox PIN &amp; Stay Booth storage</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Wi-Fi dialog"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto min-h-0">
          {/* QR Code Preview */}
          <div className="flex flex-col items-center justify-center p-4 bg-white rounded-xl border border-zinc-200">
            {qrMatrix ? (
              <svg
                viewBox={`-4 -4 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                className="w-40 h-40"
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

          {/* Floating-label Wi-Fi SSID */}
          <div className="relative">
            <input
              id="wifi-ssid-input"
              type="text"
              maxLength={64}
              value={ssid}
              onChange={(e) => {
                setSsid(e.target.value);
                setSavedOk(false);
              }}
              placeholder=" "
              className="peer w-full min-h-[48px] px-3 pt-5 pb-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 text-sm focus:outline-none focus:border-emerald-500"
            />
            <label
              htmlFor="wifi-ssid-input"
              className="pointer-events-none absolute left-3 top-3.5 text-xs text-zinc-400 transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px]"
            >
              Wi-Fi Network Name (SSID)
            </label>
          </div>

          {/* Floating-label Wi-Fi Password + Copy */}
          <div className="flex items-stretch gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                id="wifi-password-input"
                type="text"
                maxLength={64}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setSavedOk(false);
                }}
                placeholder=" "
                className="peer w-full min-h-[48px] px-3 pt-5 pb-1.5 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-sm font-semibold text-emerald-300 focus:outline-none focus:border-emerald-500"
              />
              <label
                htmlFor="wifi-password-input"
                className="pointer-events-none absolute left-3 top-3.5 text-xs text-zinc-400 transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px]"
              >
                Wi-Fi Password
              </label>
            </div>
            <button
              type="button"
              onClick={handleCopyPassword}
              className="shrink-0 min-h-[48px] px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors"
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

          {/* Floating-label Default Lockbox PIN */}
          <div className="relative">
            <input
              id="lockbox-pin-input"
              type="text"
              maxLength={12}
              value={lockboxPin}
              onChange={(e) => {
                setLockboxPin(e.target.value);
                setSavedOk(false);
              }}
              placeholder=" "
              className="peer w-full min-h-[48px] pl-9 pr-3 pt-5 pb-1.5 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-sm font-semibold text-amber-300 focus:outline-none focus:border-amber-500"
            />
            <KeyRound className="w-4 h-4 text-amber-400/80 absolute left-3 top-4 pointer-events-none" aria-hidden="true" />
            <label
              htmlFor="lockbox-pin-input"
              className="pointer-events-none absolute left-9 top-3.5 text-xs text-zinc-400 transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-focus:text-amber-400 peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px]"
            >
              Default Lockbox PIN (Change Anytime)
            </label>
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
              className="w-full min-h-[44px] py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Saving Access Settings...</span>
                </>
              ) : savedOk ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Saved to CK-Planner</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save Access Settings</span>
                </>
              )}
            </button>
          )}

          {/* Stay Booth Google Drive Status Strip */}
          <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-200 truncate">
                    Stay Booth Google Drive
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {driveStatus?.connected
                      ? `Connected (${driveStatus.folderName || 'CK Stay Booth — Unit 4-224'})`
                      : driveStatus?.configured
                      ? 'OAuth keys detected · Click Test to initialize folder'
                      : 'Add Drive OAuth keys in .env / Vercel to enable shared albums'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTestDrive}
                disabled={isTestingDrive}
                className="shrink-0 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {isTestingDrive ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Testing...</span>
                  </>
                ) : driveTestMessage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-300">Verified</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Test Drive</span>
                  </>
                )}
              </button>
            </div>
            {driveTestMessage && (
              <p role="status" className="text-[11px] text-emerald-400 font-medium">
                {driveTestMessage}
              </p>
            )}
            {driveStatus?.error && (
              <p role="alert" className="text-[11px] text-rose-400">{driveStatus.error}</p>
            )}
          </div>

          {/* Bottom Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={handleCopyGuestMessage}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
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
              className="min-h-[44px] px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download QR Card PNG</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTabletopDualCard}
              disabled={!qrMatrix || !boothQrMatrix}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Wi-Fi + Stay Booth Tabletop Card PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
