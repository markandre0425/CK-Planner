import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Film,
  Image as ImageIcon,
  Lock,
  LogOut,
  RefreshCw,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Loader2,
  Check,
  AlertCircle,
  FolderArchive,
  KeyRound,
  Pencil,
  RotateCcw,
  Sticker,
  Sun,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BoothLayout, BoothPhotoRecord, BoothSessionResponse } from '../types.js';
import {
  deleteBoothPhoto,
  fetchBoothPhotos,
  fetchBoothSession,
  logoutBoothSession,
  unlockBoothWithPin,
  uploadBoothPhoto,
} from '../api.js';
import { formatDurationShort } from '../utils/bookingSummary.js';
import { playCountdownBeep, playShutterSound, unlockBoothAudio } from './boothAudio.js';
import { buildStoreZip } from './boothZip.js';
import {
  BOOTH_CUSTOM_STICKERS,
  BOOTH_DOODLE_COLORS,
  BOOTH_EXPORT_FORMATS,
  BOOTH_FILTER_OPTIONS,
  BOOTH_FRAME_OPTIONS,
  BOOTH_LAYOUT_OPTIONS,
  BOOTH_STICKER_PACKS,
  BOOTH_STRIP_COLORS,
  BoothBeautySettings,
  BoothCustomStickerGlyph,
  BoothDoodleStroke,
  BoothExportFormat,
  BoothFilterId,
  BoothFrameCategory,
  BoothFrameId,
  BoothPlacedSticker,
  BoothStampFlags,
  BoothStickerPackId,
  BoothStripColorId,
  DEFAULT_BEAUTY_SETTINGS,
  buildExportCanvas,
  canvasToJpegBlob,
  composeBoothBaseCanvas,
  drawCustomOverlays,
  getSlotCountForLayout,
  loadImageFile,
} from './boothCanvas.js';
import {
  BOOTH_LENS_CATALOG,
  DEFAULT_BOOTH_FX_STATE,
  hasActiveFx,
  type BoothFaceArId,
  type BoothFxState,
  type BoothLensCategory,
  type BoothLensItem,
  type BoothParticleId,
  type BoothRetroId,
  type BoothWarpId,
} from './fx/fxTypes.js';
import { ensureFaceArLoaded, type FaceArStatus } from './fx/faceArEngine.js';
import { FxPipeline } from './fx/fxPipeline.js';
import type { TimeWarpStatus } from './fx/timeWarpEngine.js';
import {
  BOOTH_POSE_GUIDES,
  type BoothPoseGuideId,
  getRandomPosePrompt,
} from './boothPoseCoach.js';
import { buildBoomerangGifBlob } from './boothGif.js';

type BoothUiTheme = 'lodge' | 'paper' | 'seasonal';
type BoothTimerSeconds = 0 | 3 | 5;

function parseRouteParams(): { token?: string; bookingId?: string } {
  if (typeof window === 'undefined') return {};
  const pathname = window.location.pathname || '';
  const match = pathname.match(/^\/booth\/s\/([^/]+)\/?$/);
  const search = new URLSearchParams(window.location.search);
  const bookingId = search.get('bookingId') || undefined;
  return {
    token: match ? decodeURIComponent(match[1]) : undefined,
    bookingId,
  };
}

function formatStayDatesShort(whenIso?: string, untilWhenIso?: string): string {
  if (!whenIso || !untilWhenIso) return '';
  try {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const [y1, m1, d1] = whenIso.split('-').map(Number);
    const [, m2, d2] = untilWhenIso.split('-').map(Number);
    if (m1 === m2) return `${months[m1 - 1]} ${d1}–${d2}, ${y1}`;
    return `${months[m1 - 1]} ${d1} – ${months[m2 - 1]} ${d2}, ${y1}`;
  } catch {
    return `${whenIso} – ${untilWhenIso}`;
  }
}

function formatPhTimestamp(ms?: number): string {
  if (!ms) return '';
  const ph = new Date(ms + 8 * 60 * 60 * 1000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const h24 = ph.getUTCHours();
  const h12 = h24 % 12 || 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const min = String(ph.getUTCMinutes()).padStart(2, '0');
  return `${months[ph.getUTCMonth()]} ${ph.getUTCDate()}, ${ph.getUTCFullYear()} · ${h12}:${min} ${ampm}`;
}

export function StayBoothApp() {
  const [uiTheme, setUiTheme] = useState<BoothUiTheme>('lodge');
  const [session, setSession] = useState<BoothSessionResponse | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  // PIN unlock state
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);

  // Active tab inside booth
  const [activeTab, setActiveTab] = useState<'booth' | 'album'>('booth');

  // Composer state
  const [inputMode, setInputMode] = useState<'camera' | 'upload'>('camera');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [timerSeconds, setTimerSeconds] = useState<BoothTimerSeconds>(0);
  const [soundOn, setSoundOn] = useState(true);
  const [softFillOn, setSoftFillOn] = useState(false);
  const [softFillActive, setSoftFillActive] = useState(false);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const [layout, setLayout] = useState<BoothLayout>('strip');
  const [frameCategory, setFrameCategory] = useState<'all' | BoothFrameCategory>('all');
  const [frameId, setFrameId] = useState<BoothFrameId>('minimal-white');
  const [stripColorId, setStripColorId] = useState<BoothStripColorId>('theme');
  const [stickerPackId, setStickerPackId] = useState<BoothStickerPackId>('none');
  const [filterId, setFilterId] = useState<BoothFilterId>('clean');
  const [beauty, setBeauty] = useState<BoothBeautySettings>(DEFAULT_BEAUTY_SETTINGS);
  const [fxState, setFxState] = useState<BoothFxState>(DEFAULT_BOOTH_FX_STATE);
  const [lensCategory, setLensCategory] = useState<BoothLensCategory>('all');
  const [faceArStatus, setFaceArStatus] = useState<FaceArStatus>('idle');
  const [faceArError, setFaceArError] = useState<string | null>(null);
  const [timeWarpStatus, setTimeWarpStatus] = useState<TimeWarpStatus>('idle');
  const [exportFormat, setExportFormat] = useState<BoothExportFormat>('standard');
  const [decorateMode, setDecorateMode] = useState<'off' | 'sticker' | 'draw'>('off');
  const [activeStickerGlyph, setActiveStickerGlyph] = useState<BoothCustomStickerGlyph>('heart');
  const [doodleColor, setDoodleColor] = useState<string>('#FFFFFF');
  const [doodleWidth, setDoodleWidth] = useState<number>(8);
  const [placedStickers, setPlacedStickers] = useState<BoothPlacedSticker[]>([]);
  const [doodleStrokes, setDoodleStrokes] = useState<BoothDoodleStroke[]>([]);
  const [decorateHistory, setDecorateHistory] = useState<Array<'sticker' | 'stroke'>>([]);
  const [stamps, setStamps] = useState<BoothStampFlags>({
    temp: false,
    elev: false,
    seal: false,
    dates: true,
    qr: false,
  });
  const [poseGuide, setPoseGuide] = useState<BoothPoseGuideId>('none');
  const [posePrompt, setPosePrompt] = useState<string | null>(null);
  const [controlTab, setControlTab] = useState<'frame' | 'look' | 'stamps'>('frame');
  const [burstTray, setBurstTray] = useState<Array<{ id: string; canvas: HTMLCanvasElement; thumbUrl: string }>>([]);
  const [swapSourceSlot, setSwapSourceSlot] = useState<number | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [caption, setCaption] = useState('Good Times');
  const [authorName, setAuthorName] = useState('');
  const [slots, setSlots] = useState<Array<HTMLImageElement | HTMLCanvasElement | null>>([
    null,
    null,
    null,
    null,
  ]);
  const [isUploading, setIsUploading] = useState(false);
  const [isBuildingGif, setIsBuildingGif] = useState(false);
  const [uploadRetryError, setUploadRetryError] = useState<string | null>(null);
  const [fallbackSaveUrl, setFallbackSaveUrl] = useState<string | null>(null);
  const [dismissedInAppBanner, setDismissedInAppBanner] = useState(false);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);
  const [baseRenderTick, setBaseRenderTick] = useState(0);
  const [notice, setNotice] = useState<{ level: 'success' | 'error'; text: string } | null>(null);

  // Group Album state
  const [photos, setPhotos] = useState<BoothPhotoRecord[]>([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<string | null>(null);

  const isInAppBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /FBAN|FBAV|Instagram|Line\/|TikTok|MicroMessenger/i.test(navigator.userAgent || '');
  }, []);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewfinderCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxPipelineRef = useRef<FxPipeline | null>(null);
  const liveRenderRef = useRef({
    fxState,
    filterId,
    beauty,
    facingMode,
  });
  liveRenderRef.current = { fxState, filterId, beauty, facingMode };
  const streamRef = useRef<MediaStream | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewSectionRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replacingSlotRef = useRef<number | null>(null);
  const isDrawingRef = useRef(false);

  const showNotice = useCallback((text: string, level: 'success' | 'error' = 'success') => {
    setNotice({ text, level });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing: 'user' | 'environment' = facingMode) => {
      stopCamera();
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera is unavailable in this browser. Switch to Camera Roll Upload below.');
        return;
      }
      try {
        setCameraError(null);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: targetFacing, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => { });
        }
      } catch {
        setCameraError('Camera permission denied or unavailable. You can still upload from your Camera Roll.');
        setCameraActive(false);
      }
    },
    [facingMode, stopCamera]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Lazily instantiate unified WebGL2 + 2D + MediaPipe FX pipeline on client mount
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const pipeline = new FxPipeline();
    fxPipelineRef.current = pipeline;
    return () => {
      pipeline.dispose();
      if (fxPipelineRef.current === pipeline) {
        fxPipelineRef.current = null;
      }
    };
  }, []);

  // Unified 60fps viewfinder rAF loop (pauses when hidden or off camera tab)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!cameraActive || activeTab !== 'booth' || inputMode !== 'camera') {
      fxPipelineRef.current?.clearFaceCache();
      return;
    }
    let rafId = 0;
    let lastMs = performance.now();
    let lastWarpStatus: TimeWarpStatus = 'idle';

    const tick = (nowMs: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastMs = nowMs;
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const videoEl = videoRef.current;
      const canvas = viewfinderCanvasRef.current;
      const pipeline = fxPipelineRef.current;
      if (!videoEl || !canvas || !pipeline || videoEl.readyState < 2) return;

      if (canvas.width !== 640 || canvas.height !== 480) {
        canvas.width = 640;
        canvas.height = 480;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cur = liveRenderRef.current;
      pipeline.renderFrame(ctx, videoEl, 640, 480, {
        fx: cur.fxState,
        filterId: cur.filterId,
        beauty: cur.beauty,
        mirror: cur.facingMode === 'user',
        dtSec,
        timeSec: nowMs / 1000,
        isCapture: false,
      });

      if (cur.fxState.warpId === 'time-warp') {
        const st = pipeline.getTimeWarpStatus();
        if (st !== lastWarpStatus) {
          lastWarpStatus = st;
          setTimeWarpStatus(st);
        }
      } else if (lastWarpStatus !== 'idle') {
        lastWarpStatus = 'idle';
        setTimeWarpStatus('idle');
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraActive, activeTab, inputMode]);

  // Live countdown ticker every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowTickMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const loadAlbum = useCallback(async (adminBookingId?: string) => {
    try {
      setIsLoadingPhotos(true);
      const list = await fetchBoothPhotos(adminBookingId);
      setPhotos(list);
    } catch {
      // Handled gracefully in UI
    } finally {
      setIsLoadingPhotos(false);
    }
  }, []);

  // Initial session resolution
  useEffect(() => {
    let cancelled = false;
    const { token, bookingId } = parseRouteParams();

    fetchBoothSession({ token, bookingId })
      .then((res) => {
        if (cancelled) return;
        setSession(res);
        if (res.nowMs) {
          setServerOffsetMs(res.nowMs - Date.now());
        }
        if (res.error) {
          setSessionError(res.error);
        }
        if (res.authenticated) {
          if (token && typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/booth');
          }
          if (res.state === 'grace_download_only' || res.isAdminViewer) {
            setActiveTab('album');
          }
          if (res.isAdminViewer || res.state === 'active_stay' || res.state === 'grace_download_only') {
            void loadAlbum(res.isAdminViewer ? res.bookingId : undefined);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSession({ authenticated: false });
          setSessionError('Could not connect to CK Photo Booth.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadAlbum]);

  // Re-compose preview canvas whenever layout, frame, filter, stamps, caption, or slots change
  const stayDatesLabel = useMemo(
    () => formatStayDatesShort(session?.when, session?.untilWhen),
    [session?.when, session?.untilWhen]
  );

  const requiredSlots = getSlotCountForLayout(layout);
  const filledSlotCount = slots.slice(0, requiredSlots).filter(Boolean).length;

  // Re-render canvas once locally bundled fonts finish loading
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) setFontsLoadedTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Heavy base layer pass (cached offscreen so doodling/stamping runs at 60fps)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!baseCanvasRef.current) {
      baseCanvasRef.current = document.createElement('canvas');
    }
    composeBoothBaseCanvas(baseCanvasRef.current, {
      layout,
      frameId,
      filterId,
      beauty,
      stripColorId,
      stickerPackId,
      stamps,
      qrUrl: typeof window !== 'undefined' ? `${window.location.origin}/booth` : 'https://cktransientinn.tech/booth',
      caption,
      guestName: session?.guestName || 'CK Guest',
      stayDatesLabel,
      slots: slots.slice(0, requiredSlots),
    });
    setBaseRenderTick((t) => t + 1);
  }, [layout, frameId, filterId, beauty, stripColorId, stickerPackId, stamps, caption, session?.guestName, stayDatesLabel, slots, requiredSlots, fontsLoadedTick]);

  // Keyboard navigation for Group Album fullscreen lightbox
  useEffect(() => {
    if (typeof window === 'undefined' || lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + photos.length) % photos.length));
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % photos.length));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, photos.length]);

  useEffect(() => {
    if (lightboxIndex !== null && lightboxIndex >= photos.length) {
      setLightboxIndex(photos.length > 0 ? photos.length - 1 : null);
    }
  }, [lightboxIndex, photos.length]);

  // Fast overlay composite pass (blits cached base + draws user doodles/stickers + mirrors mobile mini preview)
  useEffect(() => {
    const base = baseCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!base || !preview || base.width === 0 || base.height === 0) return;
    preview.width = base.width;
    preview.height = base.height;
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(base, 0, 0);
    drawCustomOverlays(ctx, preview.width, preview.height, doodleStrokes, placedStickers);

    const mini = miniPreviewCanvasRef.current;
    if (mini) {
      const miniH = 56;
      const miniW = Math.max(24, Math.round((preview.width / preview.height) * miniH));
      mini.width = miniW;
      mini.height = miniH;
      const mctx = mini.getContext('2d');
      if (mctx) {
        mctx.drawImage(preview, 0, 0, miniW, miniH);
      }
    }
  }, [baseRenderTick, doodleStrokes, placedStickers, activeTab]);

  const getNormalizedCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (decorateMode === 'off') return;
    const pt = getNormalizedCanvasPoint(e);
    if (!pt) return;
    e.preventDefault();
    if (decorateMode === 'sticker') {
      const nextSticker: BoothPlacedSticker = {
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        glyph: activeStickerGlyph,
        x: pt.x,
        y: pt.y,
        scale: 1,
        rotation: (Math.random() - 0.5) * 0.28,
      };
      setPlacedStickers((prev) => [...prev, nextSticker]);
      setDecorateHistory((prev) => [...prev, 'sticker']);
      return;
    }
    if (decorateMode === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      const nextStroke: BoothDoodleStroke = {
        id: `dr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        color: doodleColor,
        width: doodleWidth,
        points: [pt],
      };
      setDoodleStrokes((prev) => [...prev, nextStroke]);
      setDecorateHistory((prev) => [...prev, 'stroke']);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || decorateMode !== 'draw') return;
    const pt = getNormalizedCanvasPoint(e);
    if (!pt) return;
    e.preventDefault();
    setDoodleStrokes((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const prevPt = last.points[last.points.length - 1];
      if (prevPt && Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y) < 0.0025) {
        return prev;
      }
      const updated = { ...last, points: [...last.points, pt] };
      return [...prev.slice(0, -1), updated];
    });
  };

  const handleCanvasPointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleUndoDecoration = () => {
    if (decorateHistory.length === 0) return;
    const lastType = decorateHistory[decorateHistory.length - 1];
    setDecorateHistory((prev) => prev.slice(0, -1));
    if (lastType === 'sticker') {
      setPlacedStickers((prev) => prev.slice(0, -1));
    } else {
      setDoodleStrokes((prev) => prev.slice(0, -1));
    }
  };

  const handleClearDecorations = () => {
    setPlacedStickers([]);
    setDoodleStrokes([]);
    setDecorateHistory([]);
  };

  const effectiveNowMs = nowTickMs + serverOffsetMs;
  const remainingBadgeText = useMemo(() => {
    if (!session?.authenticated || !session.graceEndsAtMs || !session.checkInAtMs) return '';
    if (session.state === 'before_checkin') {
      return `Opens in ${formatDurationShort(session.checkInAtMs - effectiveNowMs)}`;
    }
    if (session.state === 'expired') return 'Expired';
    return `${formatDurationShort(session.graceEndsAtMs - effectiveNowMs)} left`;
  }, [session, effectiveNowMs]);

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4}$/.test(cleaned)) {
      setPinError('Enter the 4-digit Booth PIN from your confirmation.');
      return;
    }
    try {
      setIsUnlocking(true);
      setPinError(null);
      const res = await unlockBoothWithPin(cleaned);
      setSession(res);
      if (res.nowMs) setServerOffsetMs(res.nowMs - Date.now());
      if (res.state === 'grace_download_only') setActiveTab('album');
      if (res.state === 'active_stay' || res.state === 'grace_download_only') {
        void loadAlbum();
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Invalid Booth PIN.');
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleSelectLens = (item: BoothLensItem) => {
    setFxState((prev) => {
      if (item.kind === 'warp') {
        const nextWarp: BoothWarpId = prev.warpId === item.value ? 'none' : (item.value as BoothWarpId);
        if (nextWarp === 'time-warp') {
          fxPipelineRef.current?.startTimeWarp();
          setTimeWarpStatus('scanning');
        } else if (prev.warpId === 'time-warp') {
          fxPipelineRef.current?.resetTimeWarp();
          setTimeWarpStatus('idle');
        }
        return { ...prev, warpId: nextWarp };
      }
      if (item.kind === 'retro') {
        const nextRetro: BoothRetroId = prev.retroId === item.value ? 'none' : (item.value as BoothRetroId);
        return { ...prev, retroId: nextRetro };
      }
      if (item.kind === 'particle') {
        const nextParticle: BoothParticleId =
          prev.particleId === item.value ? 'none' : (item.value as BoothParticleId);
        return { ...prev, particleId: nextParticle };
      }
      const nextFaceAr: BoothFaceArId =
        prev.faceArId === item.value ? 'none' : (item.value as BoothFaceArId);
      if (nextFaceAr !== 'none') {
        void ensureFaceArLoaded((status, err) => {
          setFaceArStatus(status);
          setFaceArError(err ?? null);
          if (status === 'error' && err) {
            showNotice(err, 'error');
          }
        });
      }
      return { ...prev, faceArId: nextFaceAr };
    });
  };

  const handleResetFx = () => {
    setFxState(DEFAULT_BOOTH_FX_STATE);
    fxPipelineRef.current?.resetTimeWarp();
    setTimeWarpStatus('idle');
  };

  const isLensActive = (item: BoothLensItem): boolean => {
    if (item.kind === 'warp') return fxState.warpId === item.value;
    if (item.kind === 'retro') return fxState.retroId === item.value;
    if (item.kind === 'particle') return fxState.particleId === item.value;
    return fxState.faceArId === item.value;
  };

  const captureSingleVideoFrame = (): HTMLCanvasElement | null => {
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.readyState < 2) return null;
    const pipeline = fxPipelineRef.current;
    if (pipeline) {
      // Keep Film Look & Beauty non-destructive so boothCanvas.ts applies them uniformly to both camera & uploads
      const shot = pipeline.captureFrame(videoEl, {
        fx: liveRenderRef.current.fxState,
        filterId: 'clean',
        beauty: DEFAULT_BEAUTY_SETTINGS,
        mirror: liveRenderRef.current.facingMode === 'user',
        timeSec: performance.now() / 1000,
      });
      if (shot) return shot;
    }
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = videoEl.videoWidth || 960;
    frameCanvas.height = videoEl.videoHeight || 720;
    const ctx = frameCanvas.getContext('2d');
    if (!ctx) return null;
    if (facingMode === 'user') {
      ctx.save();
      ctx.translate(frameCanvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(videoEl, 0, 0, frameCanvas.width, frameCanvas.height);
      ctx.restore();
    } else {
      ctx.drawImage(videoEl, 0, 0, frameCanvas.width, frameCanvas.height);
    }
    return frameCanvas;
  };

  const getNextEmptySlotIndex = (currentSlots: Array<HTMLImageElement | HTMLCanvasElement | null>, total: number) => {
    for (let i = 0; i < total; i++) {
      if (!currentSlots[i]) return i;
    }
    return 0;
  };

  const handleCountdownShoot = async (singleSlotIndex?: number) => {
    if (isCapturing) return;
    if (soundOn) unlockBoothAudio();
    if (!cameraActive) {
      await startCamera(facingMode);
      await new Promise((r) => setTimeout(r, 350));
    }
    if (!videoRef.current || videoRef.current.readyState < 2) {
      setCameraError('Start camera first, or switch to Camera Roll Upload.');
      return;
    }
    setIsCapturing(true);
    const totalShots = getSlotCountForLayout(layout);
    const isInstantSingle = typeof singleSlotIndex !== 'number' && timerSeconds === 0;
    const targetIndices =
      typeof singleSlotIndex === 'number'
        ? [singleSlotIndex]
        : isInstantSingle
          ? [getNextEmptySlotIndex(slots, totalShots)]
          : Array.from({ length: totalShots }, (_, idx) => idx);
    const captured: Array<HTMLImageElement | HTMLCanvasElement | null> = [...slots];
    const beatMs = timerSeconds === 5 ? 900 : 800;

    try {
      for (let step = 0; step < targetIndices.length; step++) {
        const slotIdx = targetIndices[step];
        if (step > 0 && targetIndices.length > 1) {
          setPosePrompt((prev) => (prev ? getRandomPosePrompt(prev) : prev));
        }
        for (let sec: number = timerSeconds; sec >= 1; sec--) {
          const prefix =
            typeof singleSlotIndex === 'number'
              ? `Retake ${slotIdx + 1} · `
              : totalShots > 1
                ? `Shot ${slotIdx + 1}/${totalShots} · `
                : '';
          setCountdownLabel(`${prefix}${sec}`);
          if (soundOn) playCountdownBeep(sec === 1);
          await new Promise((r) => setTimeout(r, beatMs));
        }
        setCountdownLabel(null);

        if (softFillOn && facingMode === 'user') {
          setSoftFillActive(true);
          await new Promise((r) => setTimeout(r, 320));
        }

        if (liveRenderRef.current.fxState.particleId === 'confetti') {
          fxPipelineRef.current?.triggerConfettiBurst();
        }
        if (soundOn) playShutterSound();
        setFlashOn(true);
        captured[slotIdx] = captureSingleVideoFrame();
        setSlots([...captured]);
        setUploadRetryError(null);
        await new Promise((r) => setTimeout(r, 220));
        setFlashOn(false);
        setSoftFillActive(false);
      }

      const snappedIdx = targetIndices[0];
      showNotice(
        typeof singleSlotIndex === 'number'
          ? `Updated Shot ${singleSlotIndex + 1}!`
          : isInstantSingle
            ? `Snapped Shot ${snappedIdx + 1} of ${totalShots}!`
            : 'Photos captured! Tap any shot below to retake.'
      );
    } finally {
      setSoftFillActive(false);
      setFlashOn(false);
      setCountdownLabel(null);
      setIsCapturing(false);
    }
  };

  const handleShootSixAndPick = async () => {
    if (isCapturing) return;
    if (soundOn) unlockBoothAudio();
    if (!cameraActive) {
      await startCamera(facingMode);
      await new Promise((r) => setTimeout(r, 350));
    }
    if (!videoRef.current || videoRef.current.readyState < 2) {
      setCameraError('Start camera first, or switch to Camera Roll Upload.');
      return;
    }
    setIsCapturing(true);
    setSwapSourceSlot(null);
    const totalBurst = 6;
    const secPerShot = timerSeconds === 0 ? 2 : timerSeconds;
    const beatMs = timerSeconds === 5 ? 900 : 750;
    const tray: Array<{ id: string; canvas: HTMLCanvasElement; thumbUrl: string }> = [];

    try {
      for (let i = 0; i < totalBurst; i++) {
        if (i > 0) {
          setPosePrompt((prev) => (prev ? getRandomPosePrompt(prev) : prev));
        }
        for (let sec = secPerShot; sec >= 1; sec--) {
          setCountdownLabel(`Pick 6 · Shot ${i + 1}/${totalBurst} · ${sec}`);
          if (soundOn) playCountdownBeep(sec === 1);
          await new Promise((r) => setTimeout(r, beatMs));
        }
        setCountdownLabel(null);
        if (softFillOn && facingMode === 'user') {
          setSoftFillActive(true);
          await new Promise((r) => setTimeout(r, 280));
        }
        if (liveRenderRef.current.fxState.particleId === 'confetti') {
          fxPipelineRef.current?.triggerConfettiBurst();
        }
        if (soundOn) playShutterSound();
        setFlashOn(true);
        const shot = captureSingleVideoFrame();
        if (shot) {
          const thumb = document.createElement('canvas');
          thumb.width = 160;
          thumb.height = 120;
          const tctx = thumb.getContext('2d');
          if (tctx) tctx.drawImage(shot, 0, 0, 160, 120);
          tray.push({
            id: `burst_${Date.now()}_${i}`,
            canvas: shot,
            thumbUrl: thumb.toDataURL('image/jpeg', 0.72),
          });
          setBurstTray([...tray]);
        }
        await new Promise((r) => setTimeout(r, 200));
        setFlashOn(false);
        setSoftFillActive(false);
      }

      if (tray.length > 0) {
        const totalSlots = getSlotCountForLayout(layout);
        const nextSlots: Array<HTMLImageElement | HTMLCanvasElement | null> = [null, null, null, null];
        for (let i = 0; i < Math.min(totalSlots, tray.length); i++) {
          nextSlots[i] = tray[i].canvas;
        }
        setSlots(nextSlots);
        setUploadRetryError(null);
        showNotice(`Captured ${tray.length} shots! Tap your favorites below to fill ${totalSlots} slots.`);
      }
    } finally {
      setSoftFillActive(false);
      setFlashOn(false);
      setCountdownLabel(null);
      setIsCapturing(false);
    }
  };

  const handleToggleBurstPick = (item: { id: string; canvas: HTMLCanvasElement; thumbUrl: string }) => {
    setSlots((prev) => {
      const next = [...prev];
      const existingIdx = next.slice(0, requiredSlots).findIndex((s) => s === item.canvas);
      if (existingIdx !== -1) {
        next[existingIdx] = null;
        return next;
      }
      const emptyIdx = next.slice(0, requiredSlots).findIndex((s) => !s);
      if (emptyIdx !== -1) {
        next[emptyIdx] = item.canvas;
      } else {
        next[requiredSlots - 1] = item.canvas;
      }
      return next;
    });
  };

  const handleSwapSlot = (idx: number) => {
    if (swapSourceSlot === null) {
      setSwapSourceSlot(idx);
      return;
    }
    if (swapSourceSlot === idx) {
      setSwapSourceSlot(null);
      return;
    }
    const fromIdx = swapSourceSlot;
    setSlots((prev) => {
      const next = [...prev];
      const tmp = next[fromIdx];
      next[fromIdx] = next[idx];
      next[idx] = tmp;
      return next;
    });
    setSwapSourceSlot(null);
    showNotice(`Swapped Shot ${fromIdx + 1} and Shot ${idx + 1}.`);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    try {
      const loaded = await Promise.all(files.slice(0, requiredSlots).map(loadImageFile));
      setSlots((prev) => {
        const next = [...prev];
        if (replacingSlotRef.current !== null && loaded.length === 1) {
          next[replacingSlotRef.current] = loaded[0];
          replacingSlotRef.current = null;
          return next;
        }
        let cursor = 0;
        for (const img of loaded) {
          while (cursor < requiredSlots && next[cursor] && loaded.length < requiredSlots) {
            cursor++;
          }
          if (cursor >= requiredSlots) cursor = 0;
          next[cursor] = img;
          cursor++;
        }
        return next;
      });
      showNotice(`Loaded ${loaded.length} photo${loaded.length === 1 ? '' : 's'} into frame.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not load selected photo.', 'error');
    }
  };

  const handleSaveOrShare = async (forceFallbackModal = false) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const exportCanvas = buildExportCanvas(canvas, exportFormat, layout);
    if (forceFallbackModal) {
      setFallbackSaveUrl(exportCanvas.toDataURL('image/jpeg', 0.92));
      return;
    }
    try {
      const blob = await canvasToJpegBlob(exportCanvas, 0.92);
      const suffix = exportFormat === 'standard' ? layout : exportFormat;
      const fileName = `CK-Unit-4-224-${suffix}-${Date.now()}.jpg`;
      const file = new File([blob], fileName, { type: 'image/jpeg' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: 'CK Transient Inn · Baguio Stay Booth',
        });
        showNotice('Shared photo!');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showNotice('Saved photo to device!');
    } catch {
      setFallbackSaveUrl(exportCanvas.toDataURL('image/jpeg', 0.92));
    }
  };

  const boomerangFrames = useMemo(() => {
    const slotFrames = slots
      .slice(0, requiredSlots)
      .filter((s): s is HTMLImageElement | HTMLCanvasElement => Boolean(s));
    if (slotFrames.length >= 2) return slotFrames;
    if (burstTray.length >= 2) return burstTray.map((b) => b.canvas);
    return [];
  }, [slots, requiredSlots, burstTray]);

  const handleSaveBoomerangGif = async () => {
    if (isBuildingGif || boomerangFrames.length < 2) return;
    setIsBuildingGif(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const blob = buildBoomerangGifBlob({
        frames: boomerangFrames,
        filterId,
        beauty,
        stripColorId,
        caption,
        stayDatesLabel,
      });
      const fileName = `CK-Unit-4-224-boomerang-${Date.now()}.gif`;
      const file = new File([blob], fileName, { type: 'image/gif' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: 'CK Transient Inn · Baguio Boomerang Strip',
        });
        showNotice('Shared Boomerang GIF!');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      showNotice('Saved Boomerang GIF!');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not create Boomerang GIF.', 'error');
    } finally {
      setIsBuildingGif(false);
    }
  };

  const handlePostToAlbum = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas || filledSlotCount === 0) {
      showNotice('Capture or upload at least one photo first.', 'error');
      return;
    }
    try {
      setIsUploading(true);
      setUploadRetryError(null);
      const imageDataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const created = await uploadBoothPhoto(
        {
          imageDataUrl,
          authorName: authorName.trim() || session?.guestName || 'Guest',
          layout,
          frameId,
          caption: caption.trim(),
        },
        session?.isAdminViewer ? session.bookingId : undefined
      );
      setPhotos((prev) => [created, ...prev]);
      setActiveTab('album');
      stopCamera();
      showNotice('Added to your Group Stay Album!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed — check Wi-Fi and retry.';
      setUploadRetryError(msg);
      showNotice(msg, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadAlbumPhoto = async (photo: BoothPhotoRecord) => {
    try {
      const resp = await fetch(photo.url, { credentials: 'include' });
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const fileName = `CK-4224-${photo.authorName.replace(/\s+/g, '-')}-${photo.id.slice(-4)}.jpg`;
      const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file], title: photo.caption || 'CK Stay Booth' });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showNotice('Saved photo!');
    } catch {
      showNotice('Could not download photo.', 'error');
    }
  };

  const handleDownloadAllZip = async () => {
    if (photos.length === 0 || zipProgress) return;
    try {
      const entries: Array<{ name: string; data: Uint8Array }> = [];
      const BATCH_SIZE = 3;
      for (let i = 0; i < photos.length; i += BATCH_SIZE) {
        const batch = photos.slice(i, i + BATCH_SIZE);
        setZipProgress(`Zipping ${Math.min(i + batch.length, photos.length)}/${photos.length}...`);
        const results = await Promise.all(
          batch.map(async (photo, offset) => {
            const resp = await fetch(photo.url, { credentials: 'include' });
            if (!resp.ok) return null;
            const buf = await resp.arrayBuffer();
            const safeName = photo.authorName.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 18) || 'Guest';
            const idx = String(i + offset + 1).padStart(2, '0');
            return {
              name: `CK-4224-${idx}-${safeName}-${photo.id.slice(-4)}.jpg`,
              data: new Uint8Array(buf),
            };
          })
        );
        for (const item of results) {
          if (item) entries.push(item);
        }
      }
      if (entries.length === 0) {
        showNotice('Could not download album photos.', 'error');
        return;
      }
      const zipBlob = buildStoreZip(entries);
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `CK-Unit-4-224-Stay-Album-${entries.length}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      showNotice(`Downloaded ${entries.length} photos as ZIP!`);
    } catch {
      showNotice('Could not create ZIP archive.', 'error');
    } finally {
      setZipProgress(null);
    }
  };

  const handleAdminDelete = async (photoId: string) => {
    try {
      setDeletingId(photoId);
      await deleteBoothPhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      showNotice('Removed photo from album.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not delete photo.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  // Theme tokens grounded in brand/BRAND_GUIDELINES.md
  const themeStyles =
    uiTheme === 'paper'
      ? {
        page: 'bg-[#FAF6EE] text-[#161A18]',
        card: 'bg-white border-[#1E4D3B]/20',
        header: 'bg-white/95 border-[#1E4D3B]/20',
        muted: 'text-[#52645B]',
        accentBg: 'bg-[#1E4D3B] text-[#FAF6EE] hover:bg-[#173d2f]',
        pill: 'bg-[#1E4D3B]/10 text-[#1E4D3B] border-[#1E4D3B]/25',
        input: 'bg-[#FAF6EE] border-[#1E4D3B]/25 text-[#161A18]',
        ckFill: '#1E4D3B',
      }
      : uiTheme === 'seasonal'
        ? {
          page: 'bg-[#fdf6f4] text-[#4a232d]',
          card: 'bg-white border-[#b85d6f]/25',
          header: 'bg-[#f7e6ea]/95 border-[#b85d6f]/25',
          muted: 'text-[#7d5660]',
          accentBg: 'bg-[#b85d6f] text-white hover:bg-[#9d4a5b]',
          pill: 'bg-[#b85d6f]/12 text-[#7d2e40] border-[#b85d6f]/30',
          input: 'bg-[#fdf6f4] border-[#b85d6f]/30 text-[#4a232d]',
          ckFill: '#1E4D3B',
        }
        : {
          page: 'bg-[#161A18] text-[#FAF6EE]',
          card: 'bg-[#1c2320] border-[#C89B54]/25',
          header: 'bg-[#1E4D3B]/95 border-[#C89B54]/35',
          muted: 'text-[#b5c7be]',
          accentBg: 'bg-[#C89B54] text-[#161A18] hover:bg-[#d8ad68]',
          pill: 'bg-[#C89B54]/15 text-[#f0d29c] border-[#C89B54]/40',
          input: 'bg-[#121614] border-[#C89B54]/30 text-[#FAF6EE]',
          ckFill: '#FAF6EE',
        };

  return (
    <div className={`min-h-[100dvh] ${themeStyles.page} transition-colors duration-200`}>
      {/* Sticky Brand Header */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${themeStyles.header}`}>
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg viewBox="46 18 182 210" width="32" height="32" className="w-8 h-8 shrink-0" role="img" aria-label="CK Transient Inn">
              <path fill="#C89B54" d="M 128 24 L 202 98 H 168 L 128 58 L 88 98 H 54 Z" />
              <path fill={themeStyles.ckFill} d="M 128.2 129.8 A 54 54 0 1 0 128.2 206.2 L 111.2 189.2 A 30 30 0 1 1 111.2 146.8 Z" />
              <path fill={themeStyles.ckFill} d="M 144 116 H 168 V 136 L 188 116 H 220 L 168 168 L 220 220 H 188 L 168 200 V 220 H 144 Z" />
            </svg>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold tracking-wide truncate">
                CK PHOTO BOOTH
              </div>
              <div className={`text-xs truncate ${themeStyles.muted}`}>
                {session?.authenticated
                  ? `${session.guestName} · Unit 4-224`
                  : 'Unit 4-224 · The Courtyards, Baguio'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {remainingBadgeText && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${themeStyles.pill}`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{remainingBadgeText}</span>
              </span>
            )}
            <div className="inline-flex rounded-lg border border-current/15 p-0.5 text-xs">
              {(
                [
                  ['lodge', 'Pine'],
                  ['paper', 'Paper'],
                  ['seasonal', 'Bloom'],
                ] as Array<[BoothUiTheme, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setUiTheme(id)}
                  className={`min-h-[34px] px-2 rounded-md font-medium transition-colors ${uiTheme === id ? themeStyles.accentBg : 'opacity-70 hover:opacity-100'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {session?.authenticated && !session.isAdminViewer && (
              <button
                type="button"
                aria-label="Leave Stay Booth"
                title="Leave Stay Booth"
                onClick={async () => {
                  stopCamera();
                  await logoutBoothSession();
                  setSession({ authenticated: false });
                  setPhotos([]);
                }}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-current/20 opacity-80 hover:opacity-100"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-5 sm:py-6 space-y-4 sm:space-y-5">
        {remainingBadgeText && (
          <div className="sm:hidden flex justify-end">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${themeStyles.pill}`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{remainingBadgeText}</span>
            </span>
          </div>
        )}

        {isInAppBrowser && !dismissedInAppBanner && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start justify-between gap-2.5 ${themeStyles.pill}`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Using an in-app browser (Messenger / IG / TikTok)? If camera or photo saving is blocked, tap <strong>⋯ → Open in Safari / Chrome</strong>.
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss browser notice"
              onClick={() => setDismissedInAppBanner(true)}
              className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-lg hover:bg-current/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {isLoadingSession ? (
          <div className={`rounded-2xl border p-6 space-y-4 animate-pulse ${themeStyles.card}`}>
            <div className="h-5 w-48 rounded bg-current/15" />
            <div className="h-64 w-full rounded-xl bg-current/10" />
            <div className="grid grid-cols-3 gap-3">
              <div className="h-11 rounded-xl bg-current/10" />
              <div className="h-11 rounded-xl bg-current/10" />
              <div className="h-11 rounded-xl bg-current/10" />
            </div>
          </div>
        ) : !session?.authenticated ? (
          /* PIN Entry Gate */
          <section className={`max-w-md mx-auto rounded-2xl border p-6 space-y-5 ${themeStyles.card}`}>
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border border-[#C89B54]/40 bg-[#1E4D3B] text-[#C89B54]">
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              </div>
              <h1 className="text-lg font-bold tracking-tight">Unlock Unit 4-224 Stay Booth</h1>
              <p className={`text-xs leading-relaxed ${themeStyles.muted}`}>
                Enter the 4-digit <strong>Booth PIN</strong> from your CK Transient Inn confirmation or receipt, or tap your private stay link.
              </p>
            </div>

            {sessionError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{sessionError}</span>
              </div>
            )}

            <form onSubmit={handlePinUnlock} className="space-y-4">
              <div className="relative">
                <input
                  id="booth-pin-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="one-time-code"
                  placeholder=" "
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setPinError(null);
                  }}
                  className={`peer w-full min-h-[52px] px-4 pt-5 pb-1.5 rounded-xl border font-mono text-lg tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-[#C89B54] ${themeStyles.input}`}
                />
                <label
                  htmlFor="booth-pin-input"
                  className={`pointer-events-none absolute left-4 top-3.5 text-xs transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px] ${themeStyles.muted}`}
                >
                  4-Digit Stay Booth PIN
                </label>
              </div>

              {pinError && (
                <p role="alert" className="text-xs text-rose-400">
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                disabled={isUnlocking || pinInput.length !== 4}
                className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors ${themeStyles.accentBg}`}
              >
                {isUnlocking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Checking Stay Window...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>Open Stay Photo Booth</span>
                  </>
                )}
              </button>
            </form>

            <p className={`text-xs text-center ${themeStyles.muted}`}>
              Access opens at Check-in (2:00 PM) and stays downloadable until Check-out + 3 days.
            </p>
          </section>
        ) : session.state === 'before_checkin' && !session.isAdminViewer ? (
          /* Before Check-in Screen */
          <section className={`max-w-md mx-auto rounded-2xl border p-6 text-center space-y-4 ${themeStyles.card}`}>
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border border-[#C89B54]/40 bg-[#C89B54]/15 text-[#C89B54]">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold">Welcome, {session.guestName}</h1>
              <p className={`text-xs leading-relaxed ${themeStyles.muted}`}>
                Your Unit 4-224 Stay Booth unlocks automatically at check-in:{' '}
                <strong className="text-current">{formatPhTimestamp(session.checkInAtMs)}</strong>.
              </p>
            </div>
            <div className={`p-3.5 rounded-xl border text-xs font-mono ${themeStyles.pill}`}>
              {remainingBadgeText}
            </div>
          </section>
        ) : session.state === 'expired' && !session.isAdminViewer ? (
          /* Expired Screen */
          <section className={`max-w-md mx-auto rounded-2xl border p-6 text-center space-y-4 ${themeStyles.card}`}>
            <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border border-rose-500/35 bg-rose-500/15 text-rose-400">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold">Thank you for staying at CK Transient Inn</h1>
              <p className={`text-xs leading-relaxed ${themeStyles.muted}`}>
                The 3-day post-checkout download window ended on{' '}
                <strong className="text-current">{formatPhTimestamp(session.graceEndsAtMs)}</strong>.
              </p>
            </div>
          </section>
        ) : (
          /* Active Stay / Grace Download-Only / Admin Viewer */
          <div className="space-y-5">
            {session.isAdminViewer && (
              <div className="p-3 rounded-xl border border-[#C89B54]/40 bg-[#C89B54]/12 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Admin Preview Mode</strong> · Viewing {session.guestName} ({session.when} →{' '}
                  {session.untilWhen})
                </span>
                <span className="font-mono uppercase">{session.state}</span>
              </div>
            )}

            {session.state === 'grace_download_only' && (
              <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${themeStyles.pill}`}>
                <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">Download-Only Grace Window · {remainingBadgeText}</div>
                  <div className="opacity-85">
                    Camera shooting closed at check-out (11:00 AM). Save all your group strips before{' '}
                    {formatPhTimestamp(session.graceEndsAtMs)}.
                  </div>
                </div>
              </div>
            )}

            {/* Main Booth / Group Album Switcher */}
            <div className={`grid grid-cols-2 gap-2 p-1 rounded-xl border ${themeStyles.card}`}>
              <button
                type="button"
                disabled={session.state !== 'active_stay'}
                onClick={() => setActiveTab('booth')}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${activeTab === 'booth' ? themeStyles.accentBg : themeStyles.muted
                  }`}
              >
                {session.state === 'active_stay' ? (
                  <Camera className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{session.state === 'active_stay' ? 'Photo Booth' : 'Booth Closed'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setActiveTab('album');
                  void loadAlbum(session.isAdminViewer ? session.bookingId : undefined);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${activeTab === 'album' ? themeStyles.accentBg : themeStyles.muted
                  }`}
              >
                <ImageIcon className="w-4 h-4" aria-hidden="true" />
                <span>Group Album ({photos.length})</span>
              </button>
            </div>

            {activeTab === 'booth' && session.state === 'active_stay' ? (
              <div className="space-y-4">
                {/* Mobile Sticky Mini-Preview Bar */}
                <div className={`lg:hidden sticky top-[57px] z-20 rounded-xl border px-3 py-2 backdrop-blur-md shadow-md flex items-center justify-between gap-2.5 ${themeStyles.header}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <canvas
                      ref={miniPreviewCanvasRef}
                      className="h-14 w-auto rounded shadow border border-current/15 shrink-0 bg-black/20"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {filledSlotCount}/{requiredSlots} shot{requiredSlots === 1 ? '' : 's'} ready
                      </div>
                      <div className={`text-[11px] truncate ${themeStyles.muted}`}>
                        Live strip preview
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => previewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="min-h-[38px] px-2.5 rounded-lg border border-current/20 text-xs font-semibold"
                    >
                      Preview / Art
                    </button>
                    <button
                      type="button"
                      disabled={filledSlotCount === 0}
                      onClick={() => void handleSaveOrShare()}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold disabled:opacity-40 ${themeStyles.accentBg}`}
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left: Camera / Camera Roll Input + Controls */}
                <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${themeStyles.card}`}>
                  {/* Capture Mode Toggle */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setInputMode('camera')}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${inputMode === 'camera' ? themeStyles.accentBg + ' border-transparent' : 'border-current/15'
                        }`}
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      <span>Live Countdown</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        setInputMode('upload');
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${inputMode === 'upload' ? themeStyles.accentBg + ' border-transparent' : 'border-current/15'
                        }`}
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>Camera Roll Photos</span>
                    </button>
                  </div>

                  {inputMode === 'camera' ? (
                    <div className="space-y-3">
                      <div className="relative rounded-2xl overflow-hidden border border-current/20 bg-black aspect-[4/3] flex items-center justify-center">
                        {/* Keep video mounted & visible-sized (1px, opacity-0) so iOS Safari keeps decoding frames */}
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="absolute w-px h-px opacity-0 pointer-events-none"
                        />
                        <canvas
                          ref={viewfinderCanvasRef}
                          className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                        />
                        {cameraActive && poseGuide !== 'none' && (
                          <svg
                            viewBox="0 0 400 300"
                            className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
                            aria-hidden="true"
                          >
                            {poseGuide === 'solo' && (
                              <g fill="none" stroke="#FAF6EE" strokeWidth="2.5" strokeDasharray="6 5">
                                <ellipse cx="200" cy="118" rx="46" ry="56" />
                                <path d="M 118 292 C 122 222, 152 194, 200 194 C 248 194, 278 222, 282 292" />
                              </g>
                            )}
                            {poseGuide === 'couple' && (
                              <g fill="none" stroke="#FAF6EE" strokeWidth="2.5" strokeDasharray="6 5">
                                <ellipse cx="150" cy="122" rx="38" ry="47" />
                                <path d="M 86 292 C 90 228, 114 202, 150 202 C 178 202, 196 218, 204 252" />
                                <ellipse cx="250" cy="122" rx="38" ry="47" />
                                <path d="M 314 292 C 310 228, 286 202, 250 202 C 222 202, 204 218, 196 252" />
                              </g>
                            )}
                            {poseGuide === 'barkada' && (
                              <g fill="none" stroke="#FAF6EE" strokeWidth="2.2" strokeDasharray="6 5">
                                <ellipse cx="200" cy="104" rx="33" ry="41" />
                                <path d="M 148 242 C 154 196, 174 176, 200 176 C 226 176, 246 196, 252 242" />
                                <ellipse cx="110" cy="138" rx="31" ry="38" />
                                <path d="M 56 292 C 62 238, 82 214, 110 214 C 138 214, 156 234, 162 292" />
                                <ellipse cx="290" cy="138" rx="31" ry="38" />
                                <path d="M 238 292 C 244 234, 262 214, 290 214 C 318 214, 338 238, 344 292" />
                              </g>
                            )}
                          </svg>
                        )}
                        {cameraActive && posePrompt && (
                          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-10 max-w-[78%] inline-flex items-center gap-1.5 rounded-full bg-black/75 backdrop-blur-sm border border-[#C89B54]/55 px-3 py-1 text-white text-[11px] font-semibold shadow-lg">
                            <button
                              type="button"
                              onClick={() => setPosePrompt((prev) => getRandomPosePrompt(prev))}
                              className="truncate hover:text-[#f0d29c] transition-colors"
                              title="Tap for another pose idea"
                            >
                              {posePrompt}
                            </button>
                            <button
                              type="button"
                              aria-label="Hide pose prompt"
                              onClick={() => setPosePrompt(null)}
                              className="opacity-75 hover:opacity-100 shrink-0"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        {!cameraActive && (
                          <button
                            type="button"
                            onClick={() => void startCamera(facingMode)}
                            className={`absolute min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 ${themeStyles.accentBg}`}
                          >
                            <Camera className="w-4 h-4" aria-hidden="true" />
                            <span>Enable Camera</span>
                          </button>
                        )}
                        {cameraActive && fxState.faceArId !== 'none' && (
                          <div className="absolute top-2.5 left-2.5 max-w-[65%] px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-sm text-white text-[11px] font-medium inline-flex items-center gap-1.5">
                            {faceArStatus === 'loading' ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin text-[#C89B54]" aria-hidden="true" />
                                <span>Loading Face AR...</span>
                              </>
                            ) : faceArStatus === 'error' ? (
                              <span className="text-amber-300 truncate">{faceArError || 'Face AR unavailable'}</span>
                            ) : (
                              <span>Best for 1–2 faces</span>
                            )}
                          </div>
                        )}
                        {cameraActive && fxState.warpId === 'time-warp' && (
                          <button
                            type="button"
                            onClick={() => {
                              fxPipelineRef.current?.startTimeWarp();
                              setTimeWarpStatus('scanning');
                            }}
                            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 min-h-[36px] px-3.5 py-1.5 rounded-full bg-cyan-500/90 hover:bg-cyan-400 text-slate-950 text-xs font-bold shadow-lg inline-flex items-center gap-1.5"
                          >
                            <span>{timeWarpStatus === 'scanning' ? 'Restart Scan' : timeWarpStatus === 'done' ? 'Rescan' : 'Start Scan'}</span>
                          </button>
                        )}
                        {countdownLabel && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-2xl font-bold">
                            {countdownLabel}
                          </div>
                        )}
                        {flashOn && <div className="absolute inset-0 bg-white pointer-events-none" />}
                        {cameraActive && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = facingMode === 'user' ? 'environment' : 'user';
                              setFacingMode(next);
                              fxPipelineRef.current?.clearFaceCache();
                              fxPipelineRef.current?.resetTimeWarp();
                              setTimeWarpStatus('idle');
                              void startCamera(next);
                            }}
                            className="absolute top-2.5 right-2.5 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-black/65 text-white text-xs font-medium inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Flip</span>
                          </button>
                        )}
                      </div>
                      {cameraError && <p className="text-xs text-amber-400">{cameraError}</p>}

                      {/* Snapchat / TikTok Style Live Effects Carousel */}
                      <div className="rounded-xl border border-current/15 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                            <span className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                              Live Lenses
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {(
                              [
                                ['all', 'All'],
                                ['face-ar', 'Face AR'],
                                ['warps', 'Warps'],
                                ['retro', 'Retro'],
                                ['vibes', 'Vibes'],
                              ] as Array<[BoothLensCategory, string]>
                            ).map(([cat, label]) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setLensCategory(cat)}
                                className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold transition-colors ${lensCategory === cat
                                  ? themeStyles.accentBg
                                  : 'border border-current/15 opacity-75 hover:opacity-100'
                                  }`}
                              >
                                {label}
                              </button>
                            ))}
                            {hasActiveFx(fxState) && (
                              <button
                                type="button"
                                onClick={handleResetFx}
                                className="min-h-[28px] px-2 rounded-lg text-[11px] font-semibold text-amber-400 hover:underline"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 overflow-x-auto pb-1 pt-0.5" role="list" aria-label="Live camera lenses">
                          <button
                            type="button"
                            role="listitem"
                            onClick={handleResetFx}
                            className="flex flex-col items-center gap-1 shrink-0 w-14 group"
                          >
                            <span
                              className={`w-12 h-12 rounded-full flex items-center justify-center text-base border-2 transition-transform ${!hasActiveFx(fxState)
                                ? 'border-[#C89B54] ring-2 ring-[#C89B54]/60 scale-105 bg-current/10'
                                : 'border-current/20 opacity-80 group-hover:opacity-100'
                                }`}
                            >
                              ∅
                            </span>
                            <span className={`text-[10px] font-medium truncate w-full text-center ${!hasActiveFx(fxState) ? 'text-[#C89B54] font-semibold' : themeStyles.muted}`}>
                              Normal
                            </span>
                          </button>

                          {BOOTH_LENS_CATALOG.filter(
                            (item) => lensCategory === 'all' || item.category === lensCategory
                          ).map((item) => {
                            const active = isLensActive(item);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                role="listitem"
                                aria-pressed={active}
                                onClick={() => handleSelectLens(item)}
                                className="flex flex-col items-center gap-1 shrink-0 w-14 group"
                              >
                                <span
                                  className={`w-12 h-12 rounded-full flex items-center justify-center text-xl border-2 shadow-sm transition-transform ${active
                                    ? 'border-[#C89B54] ring-2 ring-[#C89B54]/70 scale-105'
                                    : 'border-white/25 opacity-90 group-hover:opacity-100 group-hover:scale-105'
                                    }`}
                                  style={{ background: item.swatch }}
                                >
                                  <span role="img" aria-hidden="true">{item.badge}</span>
                                </span>
                                <span
                                  className={`text-[10px] font-medium truncate w-full text-center ${active ? 'text-[#C89B54] font-semibold' : themeStyles.muted}`}
                                >
                                  {item.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Fill Light + Sound + Pose Coach Toggles */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isCapturing}
                          onClick={() => setSoftFillOn((prev) => !prev)}
                          aria-pressed={softFillOn}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${softFillOn
                            ? 'border-[#C89B54] bg-[#C89B54]/20'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                            }`}
                        >
                          <Sun className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                          <span>Fill: {softFillOn ? 'On' : 'Off'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isCapturing}
                          onClick={() => {
                            const next = !soundOn;
                            setSoundOn(next);
                            if (next) unlockBoothAudio();
                          }}
                          aria-pressed={soundOn}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${soundOn
                            ? 'border-[#C89B54] bg-[#C89B54]/20'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                            }`}
                        >
                          {soundOn ? (
                            <Volume2 className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                          )}
                          <span>Sound: {soundOn ? 'On' : 'Off'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isCapturing}
                          onClick={() => {
                            const idx = BOOTH_POSE_GUIDES.findIndex((g) => g.id === poseGuide);
                            const next = BOOTH_POSE_GUIDES[(idx + 1) % BOOTH_POSE_GUIDES.length];
                            setPoseGuide(next.id);
                          }}
                          aria-pressed={poseGuide !== 'none'}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${poseGuide !== 'none'
                            ? 'border-[#C89B54] bg-[#C89B54]/20'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                            }`}
                        >
                          <Users className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                          <span>Pose: {BOOTH_POSE_GUIDES.find((g) => g.id === poseGuide)?.label ?? 'Off'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isCapturing}
                          onClick={() => setPosePrompt((prev) => getRandomPosePrompt(prev))}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${posePrompt
                            ? 'border-[#C89B54] bg-[#C89B54]/20'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                            }`}
                        >
                          <Shuffle className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                          <span>Pose Idea</span>
                        </button>
                      </div>

                      {/* Timer Selector + Main Shutter */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-xl border border-current/20 p-1 shrink-0" role="group" aria-label="Capture timer mode">
                          {(
                            [
                              [0, 'Instant'],
                              [3, '3s'],
                              [5, '5s'],
                            ] as Array<[BoothTimerSeconds, string]>
                          ).map(([sec, label]) => (
                            <button
                              key={sec}
                              type="button"
                              disabled={isCapturing}
                              onClick={() => setTimerSeconds(sec)}
                              className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${timerSeconds === sec
                                ? themeStyles.accentBg
                                : 'opacity-75 hover:opacity-100'
                                }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={isCapturing}
                          onClick={() => void handleCountdownShoot()}
                          className={`flex-1 min-w-[150px] min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 ${themeStyles.accentBg}`}
                        >
                          <Camera className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {isCapturing
                              ? 'Shooting...'
                              : timerSeconds === 0
                                ? requiredSlots === 1
                                  ? 'Instant Snap'
                                  : `Instant Snap (${getNextEmptySlotIndex(slots, requiredSlots) + 1}/${requiredSlots})`
                                : `Shoot ${requiredSlots} (${timerSeconds}s)`}
                          </span>
                        </button>
                        {requiredSlots > 1 && (
                          <button
                            type="button"
                            disabled={isCapturing}
                            onClick={() => void handleShootSixAndPick()}
                            className="min-h-[48px] px-3 py-2 rounded-xl border border-[#C89B54]/60 bg-[#C89B54]/12 hover:bg-[#C89B54]/22 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
                            title="Shoot 6 frames and pick your favorite shots for the strip"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                            <span>Shoot 6 &amp; Pick</span>
                          </button>
                        )}
                      </div>

                      {/* Shoot 6 & Pick Thumbnail Tray */}
                      {burstTray.length > 0 && (
                        <div className="rounded-xl border border-[#C89B54]/35 bg-[#C89B54]/8 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold">
                              Pick {requiredSlots} favorites ({filledSlotCount}/{requiredSlots} selected)
                            </span>
                            <button
                              type="button"
                              onClick={() => setBurstTray([])}
                              className={`text-[11px] hover:underline ${themeStyles.muted}`}
                            >
                              Clear Tray
                            </button>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                            {burstTray.map((item) => {
                              const slotIdx = slots.slice(0, requiredSlots).findIndex((s) => s === item.canvas);
                              const selected = slotIdx !== -1;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleToggleBurstPick(item)}
                                  className={`relative rounded-lg overflow-hidden border-2 aspect-[4/3] transition-transform ${selected
                                    ? 'border-[#C89B54] ring-2 ring-[#C89B54]/60 scale-[1.02]'
                                    : 'border-current/20 opacity-80 hover:opacity-100'
                                    }`}
                                >
                                  <img src={item.thumbUrl} alt="Captured burst shot" className="w-full h-full object-cover" />
                                  {selected && (
                                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#C89B54] text-[#161A18] text-[10px] font-bold inline-flex items-center justify-center shadow">
                                      {slotIdx + 1}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Per-Shot Retake / Swap / Clear Strip */}
                      {swapSourceSlot !== null && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#C89B54]/50 bg-[#C89B54]/12 px-2.5 py-1.5 text-[11px]">
                          <span>Tap another slot&apos;s swap icon to swap with Shot {swapSourceSlot + 1}.</span>
                          <button
                            type="button"
                            onClick={() => setSwapSourceSlot(null)}
                            className="font-semibold underline"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Array.from({ length: requiredSlots }).map((_, idx) => {
                          const hasShot = Boolean(slots[idx]);
                          const isSwapOrigin = swapSourceSlot === idx;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center rounded-xl border overflow-hidden ${isSwapOrigin ? 'border-[#C89B54] ring-1 ring-[#C89B54]' : 'border-current/20'}`}
                            >
                              <button
                                type="button"
                                disabled={isCapturing}
                                onClick={() => void handleCountdownShoot(idx)}
                                className="flex-1 min-h-[40px] px-1.5 py-1.5 text-xs font-medium inline-flex items-center justify-center gap-1 hover:bg-current/5 disabled:opacity-50"
                                title={hasShot ? `Retake Shot ${idx + 1}` : `Shoot Slot ${idx + 1}`}
                              >
                                {hasShot ? (
                                  <RotateCcw className="w-3.5 h-3.5 text-[#C89B54]" aria-hidden="true" />
                                ) : (
                                  <Camera className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                                )}
                                <span>{hasShot ? `Retake ${idx + 1}` : `Shot ${idx + 1}`}</span>
                              </button>
                              {hasShot && requiredSlots > 1 && filledSlotCount >= 2 && (
                                <button
                                  type="button"
                                  disabled={isCapturing}
                                  aria-label={`Swap Shot ${idx + 1}`}
                                  title={isSwapOrigin ? 'Cancel swap' : `Swap Shot ${idx + 1}`}
                                  onClick={() => handleSwapSlot(idx)}
                                  className={`min-h-[40px] px-1.5 border-l border-current/15 text-xs disabled:opacity-40 ${isSwapOrigin ? 'bg-[#C89B54] text-[#161A18]' : 'opacity-75 hover:opacity-100'}`}
                                >
                                  <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                              {hasShot && (
                                <button
                                  type="button"
                                  disabled={isCapturing}
                                  aria-label={`Clear Shot ${idx + 1}`}
                                  onClick={() => {
                                    if (swapSourceSlot === idx) setSwapSourceSlot(null);
                                    setSlots((prev) => {
                                      const next = [...prev];
                                      next[idx] = null;
                                      return next;
                                    });
                                  }}
                                  className="min-h-[40px] px-2 border-l border-current/15 text-xs opacity-70 hover:opacity-100 hover:text-rose-400 disabled:opacity-40"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple={requiredSlots > 1}
                        onChange={handleFilesSelected}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          replacingSlotRef.current = null;
                          fileInputRef.current?.click();
                        }}
                        className={`w-full min-h-[52px] px-4 py-3 rounded-xl border-2 border-dashed border-current/25 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:border-[#C89B54] transition-colors`}
                      >
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        <span>
                          Pick up to {requiredSlots} Baguio photo{requiredSlots === 1 ? '' : 's'} from Camera Roll
                        </span>
                      </button>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Array.from({ length: requiredSlots }).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              replacingSlotRef.current = idx;
                              fileInputRef.current?.click();
                            }}
                            className="min-h-[44px] px-2 py-1.5 rounded-xl border border-current/20 text-xs font-medium inline-flex items-center justify-center gap-1"
                          >
                            {slots[idx] ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                            )}
                            <span>Slot {idx + 1}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Compact 3-Tab Controls: Frame | Look | Stamps */}
                  <div className="pt-1 border-t border-current/15 space-y-3.5">
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl border border-current/15" role="tablist" aria-label="Booth customization tabs">
                      {(
                        [
                          ['frame', 'Frame'],
                          ['look', 'Look'],
                          ['stamps', 'Stamps'],
                        ] as Array<['frame' | 'look' | 'stamps', string]>
                      ).map(([tabId, tabLabel]) => (
                        <button
                          key={tabId}
                          type="button"
                          role="tab"
                          aria-selected={controlTab === tabId}
                          onClick={() => setControlTab(tabId)}
                          className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${controlTab === tabId
                            ? themeStyles.accentBg
                            : 'opacity-75 hover:opacity-100'
                            }`}
                        >
                          {tabLabel}
                        </button>
                      ))}
                    </div>

                    {controlTab === 'frame' && (
                      <div className="space-y-4">
                        {/* Layout Picker */}
                        <div className="space-y-1.5">
                          <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                            Layout
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {BOOTH_LAYOUT_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setLayout(opt.id)}
                                className={`min-h-[44px] px-2 py-2 rounded-xl border text-center transition-colors ${layout === opt.id
                                  ? themeStyles.accentBg + ' border-transparent'
                                  : 'border-current/15'
                                  }`}
                              >
                                <div className="text-xs font-semibold">{opt.label}</div>
                                <div className="text-[11px] opacity-75">{opt.sublabel}</div>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Theme Picker */}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                              Booth Theme
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(
                                [
                                  ['all', 'All'],
                                  ['trending', 'Trending'],
                                  ['cute', 'Cute'],
                                  ['editorial', 'Editorial'],
                                  ['classic', 'Classic'],
                                ] as Array<['all' | BoothFrameCategory, string]>
                              ).map(([cat, label]) => (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => setFrameCategory(cat)}
                                  className={`min-h-[30px] px-2.5 py-0.5 rounded-lg text-[11px] font-semibold transition-colors ${frameCategory === cat
                                    ? themeStyles.accentBg
                                    : 'border border-current/15 opacity-75 hover:opacity-100'
                                    }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {BOOTH_FRAME_OPTIONS.filter(
                              (f) => frameCategory === 'all' || f.category === frameCategory
                            ).map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setFrameId(f.id)}
                                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${frameId === f.id ? 'border-[#C89B54] bg-[#C89B54]/15' : 'border-current/15'
                                  }`}
                              >
                                <span
                                  className="w-4 h-4 rounded shrink-0 border"
                                  style={{ background: f.swatch, borderColor: f.borderSwatch }}
                                />
                                <span className="text-xs font-medium truncate">{f.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Life4Cuts Strip Color Picker */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                              Strip Color
                            </div>
                            <span className={`text-[11px] font-medium ${themeStyles.muted}`}>
                              {BOOTH_STRIP_COLORS.find((c) => c.id === stripColorId)?.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Strip background color">
                            {BOOTH_STRIP_COLORS.map((c) => {
                              const active = stripColorId === c.id;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  aria-label={c.label}
                                  title={c.label}
                                  onClick={() => setStripColorId(c.id)}
                                  className={`w-9 h-9 rounded-full border-2 transition-transform ${active ? 'scale-110 ring-2 ring-[#C89B54] ring-offset-2 ring-offset-transparent' : 'opacity-85 hover:opacity-100 hover:scale-105'}`}
                                  style={{ background: c.swatch, borderColor: c.ring }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {controlTab === 'look' && (
                      <div className="space-y-4">
                        {/* Film Look */}
                        <div className="space-y-1.5">
                          <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                            Film Look
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {BOOTH_FILTER_OPTIONS.map((flt) => (
                              <button
                                key={flt.id}
                                type="button"
                                onClick={() => setFilterId(flt.id)}
                                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${filterId === flt.id
                                  ? themeStyles.accentBg + ' border-transparent'
                                  : 'border-current/15'
                                  }`}
                              >
                                {flt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Beauty / Soft-Glow & Brightness */}
                        <div className="rounded-xl border border-current/15 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                              Beauty &amp; Light
                            </div>
                            {(beauty.brightness !== 0 || beauty.softGlow !== 0) && (
                              <button
                                type="button"
                                onClick={() => setBeauty(DEFAULT_BEAUTY_SETTINGS)}
                                className={`text-[11px] font-medium hover:underline ${themeStyles.muted}`}
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="block space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium">Brightness</span>
                                <span className={`font-mono text-[11px] ${themeStyles.muted}`}>
                                  {beauty.brightness > 0 ? `+${beauty.brightness}%` : `${beauty.brightness}%`}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-20}
                                max={30}
                                step={5}
                                value={beauty.brightness}
                                onChange={(e) =>
                                  setBeauty((prev) => ({ ...prev, brightness: Number(e.target.value) }))
                                }
                                className="w-full accent-[#C89B54] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium">Soft Glow</span>
                                <span className={`font-mono text-[11px] ${themeStyles.muted}`}>
                                  {beauty.softGlow}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={beauty.softGlow}
                                onChange={(e) =>
                                  setBeauty((prev) => ({ ...prev, softGlow: Number(e.target.value) }))
                                }
                                className="w-full accent-[#C89B54] cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Fun Sticker Packs */}
                        <div className="space-y-1.5">
                          <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                            Sticker Pack
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {BOOTH_STICKER_PACKS.map((pack) => (
                              <button
                                key={pack.id}
                                type="button"
                                onClick={() => setStickerPackId(pack.id)}
                                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${stickerPackId === pack.id
                                  ? themeStyles.accentBg + ' border-transparent'
                                  : 'border-current/15'
                                  }`}
                              >
                                {pack.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {controlTab === 'stamps' && (
                      <div className="space-y-4">
                        {/* Vector Stamps + Album QR */}
                        <div className="space-y-1.5">
                          <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                            Optional Stamps
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                ['temp', '16°C Sweater Weather'],
                                ['elev', 'Elev. 1,540m · Baguio'],
                                ['seal', 'Unit 4-224 Brass Seal'],
                                ['dates', 'Stay Dates'],
                                ['qr', 'Album QR Stamp'],
                              ] as Array<[keyof BoothStampFlags, string]>
                            ).map(([key, label]) => (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  setStamps((prev) => ({ ...prev, [key]: !prev[key] }))
                                }
                                className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-medium text-left transition-colors ${stamps[key]
                                  ? 'border-[#C89B54] bg-[#C89B54]/15'
                                  : 'border-current/15 opacity-70'
                                  }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Floating-label Caption & Guest Name Tag */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-current/15">
                          <div className="relative">
                            <input
                              id="booth-caption-input"
                              type="text"
                              maxLength={36}
                              placeholder=" "
                              value={caption}
                              onChange={(e) => setCaption(e.target.value)}
                              className={`peer w-full min-h-[48px] px-3 pt-5 pb-1.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-[#C89B54] ${themeStyles.input}`}
                            />
                            <label
                              htmlFor="booth-caption-input"
                              className={`pointer-events-none absolute left-3 top-3.5 text-xs transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px] ${themeStyles.muted}`}
                            >
                              Strip Caption
                            </label>
                          </div>
                          <div className="relative">
                            <input
                              id="booth-author-input"
                              type="text"
                              maxLength={24}
                              placeholder=" "
                              value={authorName}
                              onChange={(e) => setAuthorName(e.target.value)}
                              className={`peer w-full min-h-[48px] px-3 pt-5 pb-1.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-[#C89B54] ${themeStyles.input}`}
                            />
                            <label
                              htmlFor="booth-author-input"
                              className={`pointer-events-none absolute left-3 top-3.5 text-xs transition-all peer-focus:top-1.5 peer-focus:text-[11px] peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[11px] ${themeStyles.muted}`}
                            >
                              Your Name (for Album)
                            </label>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Live Composited Strip Preview + Save / Post Actions */}
                <div
                  ref={previewSectionRef}
                  className={`lg:col-span-6 scroll-mt-24 rounded-2xl border p-4 sm:p-5 space-y-4 ${themeStyles.card}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles className="w-4 h-4 text-[#C89B54]" aria-hidden="true" />
                      <span>Live Strip Preview</span>
                    </div>
                    {filledSlotCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setSlots([null, null, null, null])}
                        className={`text-xs inline-flex items-center gap-1 hover:underline ${themeStyles.muted}`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Clear Shots</span>
                      </button>
                    )}
                  </div>

                  {/* Tap-to-Place Stickers & Doodle Pen Toolbar */}
                  <div className="rounded-xl border border-current/15 p-2.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg border border-current/15 p-0.5 text-xs" role="group" aria-label="Decorate strip mode">
                        <button
                          type="button"
                          onClick={() => setDecorateMode('off')}
                          className={`min-h-[34px] px-2.5 rounded-md font-medium transition-colors ${decorateMode === 'off' ? themeStyles.accentBg : 'opacity-75 hover:opacity-100'}`}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setDecorateMode('sticker')}
                          className={`min-h-[34px] px-2.5 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${decorateMode === 'sticker' ? themeStyles.accentBg : 'opacity-75 hover:opacity-100'}`}
                        >
                          <Sticker className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Stickers</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDecorateMode('draw')}
                          className={`min-h-[34px] px-2.5 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${decorateMode === 'draw' ? themeStyles.accentBg : 'opacity-75 hover:opacity-100'}`}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Doodle</span>
                        </button>
                      </div>

                      {(placedStickers.length > 0 || doodleStrokes.length > 0) && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleUndoDecoration}
                            className="min-h-[34px] px-2.5 rounded-lg border border-current/20 text-xs font-medium inline-flex items-center gap-1 hover:bg-current/5"
                          >
                            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Undo</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleClearDecorations}
                            className={`min-h-[34px] px-2 text-xs hover:underline ${themeStyles.muted}`}
                          >
                            Clear Art
                          </button>
                        </div>
                      )}
                    </div>

                    {decorateMode === 'sticker' && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          {BOOTH_CUSTOM_STICKERS.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setActiveStickerGlyph(st.id)}
                              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${activeStickerGlyph === st.id ? themeStyles.accentBg + ' border-transparent' : 'border-current/15'}`}
                            >
                              <span>{st.icon}</span>
                              <span>{st.label}</span>
                            </button>
                          ))}
                        </div>
                        <p className={`text-[11px] ${themeStyles.muted}`}>
                          Tap anywhere on the preview below to stamp a sticker.
                        </p>
                      </div>
                    )}

                    {decorateMode === 'draw' && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {BOOTH_DOODLE_COLORS.map((c) => (
                              <button
                                key={c.color}
                                type="button"
                                aria-label={c.label}
                                title={c.label}
                                onClick={() => setDoodleColor(c.color)}
                                className={`w-8 h-8 rounded-full border-2 transition-transform ${doodleColor === c.color ? 'scale-110 ring-2 ring-[#C89B54] border-white' : 'border-current/25 opacity-85 hover:opacity-100'}`}
                                style={{ backgroundColor: c.color }}
                              />
                            ))}
                          </div>
                          <div className="inline-flex rounded-lg border border-current/15 p-0.5 text-[11px]">
                            {([
                              [5, 'S'],
                              [8, 'M'],
                              [14, 'L'],
                            ] as Array<[number, string]>).map(([w, lbl]) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => setDoodleWidth(w)}
                                className={`min-h-[28px] px-2 rounded font-semibold ${doodleWidth === w ? themeStyles.accentBg : 'opacity-70'}`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className={`text-[11px] ${themeStyles.muted}`}>
                          Draw with your finger or mouse directly on the preview below.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-center">
                    <canvas
                      ref={previewCanvasRef}
                      onPointerDown={handleCanvasPointerDown}
                      onPointerMove={handleCanvasPointerMove}
                      onPointerUp={handleCanvasPointerUp}
                      onPointerCancel={handleCanvasPointerUp}
                      className={`max-w-full max-h-[540px] w-auto h-auto rounded-lg shadow-2xl ${decorateMode !== 'off' ? 'touch-none cursor-crosshair ring-2 ring-[#C89B54]/70' : ''}`}
                    />
                  </div>

                  {/* Export Format Selector */}
                  <div className="space-y-1.5">
                    <div className={`text-xs font-semibold uppercase tracking-wide ${themeStyles.muted}`}>
                      Save Format
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Export format">
                      {BOOTH_EXPORT_FORMATS.map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setExportFormat(fmt.id)}
                          className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-center transition-colors ${exportFormat === fmt.id
                            ? themeStyles.accentBg + ' border-transparent'
                            : 'border-current/15'
                            }`}
                        >
                          <div className="text-xs font-semibold leading-tight">{fmt.label}</div>
                          <div className="text-[10px] opacity-75 leading-tight mt-0.5">{fmt.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={filledSlotCount === 0}
                      onClick={() => void handleSaveOrShare()}
                      className={`min-h-[48px] px-4 py-2.5 rounded-xl border border-current/20 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40`}
                    >
                      <Share2 className="w-4 h-4" aria-hidden="true" />
                      <span>Save / Share to Phone</span>
                    </button>
                    <button
                      type="button"
                      disabled={filledSlotCount === 0 || isUploading || !session.driveConfigured}
                      onClick={() => void handlePostToAlbum()}
                      className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40 ${themeStyles.accentBg}`}
                    >
                      {isUploading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Posting...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" aria-hidden="true" />
                          <span>Post to Group Album</span>
                        </>
                      )}
                    </button>
                  </div>

                  {boomerangFrames.length >= 2 && (
                    <button
                      type="button"
                      disabled={isBuildingGif}
                      onClick={() => void handleSaveBoomerangGif()}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-[#C89B54]/50 bg-[#C89B54]/10 hover:bg-[#C89B54]/20 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                    >
                      {isBuildingGif ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#C89B54]" aria-hidden="true" />
                          <span>Creating Boomerang GIF...</span>
                        </>
                      ) : (
                        <>
                          <Film className="w-4 h-4 text-[#C89B54]" aria-hidden="true" />
                          <span>Save Boomerang GIF ({boomerangFrames.length} shots)</span>
                        </>
                      )}
                    </button>
                  )}

                  {filledSlotCount > 0 && (
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => void handleSaveOrShare(true)}
                        className={`text-xs underline-offset-2 hover:underline ${themeStyles.muted}`}
                      >
                        Having trouble saving? Tap &amp; hold image
                      </button>
                    </div>
                  )}

                  {uploadRetryError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">{uploadRetryError}</span>
                      </div>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => void handlePostToAlbum()}
                        className="min-h-[34px] px-3 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 disabled:opacity-50 shrink-0"
                      >
                        Retry Upload
                      </button>
                    </div>
                  )}

                  {!session.driveConfigured && (
                    <p className={`text-xs text-center ${themeStyles.muted}`}>
                      Group Album cloud sync is not connected yet — you can still save strips directly to your phone.
                    </p>
                  )}
                </div>
              </div>
              </div>
            ) : (
              /* Shared Group Stay Album */
              <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${themeStyles.card}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">
                      {session.guestName} · Shared Stay Album
                    </h2>
                    <p className={`text-xs ${themeStyles.muted}`}>
                      Private to your Unit 4-224 booking · Downloadable until{' '}
                      {formatPhTimestamp(session.graceEndsAtMs)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {photos.length > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(zipProgress)}
                        onClick={() => void handleDownloadAllZip()}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${themeStyles.accentBg}`}
                      >
                        {zipProgress ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{zipProgress || 'Download All (ZIP)'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void loadAlbum(session.isAdminViewer ? session.bookingId : undefined)
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-current/20 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingPhotos ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {isLoadingPhotos ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-current/15 p-3 space-y-2 animate-pulse"
                      >
                        <div className="aspect-[3/4] rounded-lg bg-current/10" />
                        <div className="h-3.5 w-2/3 rounded bg-current/15" />
                        <div className="h-9 w-full rounded-lg bg-current/10" />
                      </div>
                    ))}
                  </div>
                ) : photos.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <ImageIcon className="w-8 h-8 mx-auto opacity-45" aria-hidden="true" />
                    <p className="text-sm font-semibold">No photos in this stay album yet</p>
                    <p className={`text-xs ${themeStyles.muted}`}>
                      {session.state === 'active_stay'
                        ? 'Switch to Photo Booth to take your first Baguio strip or frame a camera-roll photo.'
                        : 'No photos were posted to the shared album during this stay.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {photos.map((photo, idx) => (
                      <article
                        key={photo.id}
                        className="rounded-xl border border-current/15 p-2.5 flex flex-col gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(idx)}
                          className="block w-full rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-[#C89B54] cursor-zoom-in"
                          aria-label={`View ${photo.caption || `stay photo by ${photo.authorName}`} fullscreen`}
                        >
                          <img
                            src={photo.url}
                            alt={photo.caption || `Stay photo by ${photo.authorName}`}
                            loading="lazy"
                            className="w-full h-auto rounded-lg transition-transform hover:scale-[1.01]"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold truncate">{photo.authorName}</div>
                          {photo.caption && (
                            <div className={`text-xs truncate ${themeStyles.muted}`}>
                              {photo.caption}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDownloadAlbumPhoto(photo)}
                            className={`flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${themeStyles.accentBg}`}
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Save</span>
                          </button>
                          {session.isAdminViewer && (
                            <button
                              type="button"
                              disabled={deletingId === photo.id}
                              onClick={() => void handleAdminDelete(photo.id)}
                              aria-label="Delete photo"
                              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {softFillActive && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-[#FFF8EE]" aria-hidden="true" />
      )}

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Group album photo preview"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm p-3 sm:p-6 flex flex-col items-center justify-center gap-3"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="w-full max-w-2xl flex items-center justify-between gap-2 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {photos[lightboxIndex].authorName} · {lightboxIndex + 1}/{photos.length}
              </div>
              {photos[lightboxIndex].caption && (
                <div className="text-[11px] text-white/75 truncate">{photos[lightboxIndex].caption}</div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleDownloadAlbumPhoto(photos[lightboxIndex])}
                className="min-h-[38px] px-3 rounded-lg bg-[#C89B54] text-[#161A18] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save</span>
              </button>
              {session?.isAdminViewer && (
                <button
                  type="button"
                  disabled={deletingId === photos[lightboxIndex].id}
                  onClick={() => void handleAdminDelete(photos[lightboxIndex].id)}
                  aria-label="Delete photo"
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-rose-500/50 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label="Close photo viewer"
                onClick={() => setLightboxIndex(null)}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-white/25 text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="relative w-full max-w-2xl flex-1 min-h-0 flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {photos.length > 1 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + photos.length) % photos.length))}
                className="absolute left-1 sm:left-2 z-10 min-h-[44px] min-w-[44px] rounded-full bg-black/65 border border-white/20 text-white inline-flex items-center justify-center hover:bg-black/85"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <img
              src={photos[lightboxIndex].url}
              alt={photos[lightboxIndex].caption || `Stay photo by ${photos[lightboxIndex].authorName}`}
              className="max-h-[78dvh] max-w-full w-auto h-auto rounded-xl shadow-2xl object-contain"
            />
            {photos.length > 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % photos.length))}
                className="absolute right-1 sm:right-2 z-10 min-h-[44px] min-w-[44px] rounded-full bg-black/65 border border-white/20 text-white inline-flex items-center justify-center hover:bg-black/85"
              >
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {fallbackSaveUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Save photo"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex items-center justify-center"
          onClick={() => setFallbackSaveUrl(null)}
        >
          <div
            className={`max-w-sm w-full rounded-2xl border p-4 space-y-3 shadow-2xl ${themeStyles.card}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold">Press &amp; Hold Image to Save</div>
              <button
                type="button"
                aria-label="Close save modal"
                onClick={() => setFallbackSaveUrl(null)}
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-current/20"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex justify-center max-h-[65dvh] overflow-y-auto">
              <img
                src={fallbackSaveUrl}
                alt="CK Photo Booth strip ready to save"
                className="max-w-full h-auto rounded-lg shadow-lg select-none"
              />
            </div>
            <p className={`text-xs text-center ${themeStyles.muted}`}>
              Long-press the photo above and tap <strong>Save to Photos</strong> or <strong>Download Image</strong>.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div
          role={notice.level === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-semibold flex items-center gap-2 max-w-[92vw] ${notice.level === 'error'
            ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
            : 'bg-[#161A18]/95 border-[#C89B54]/60 text-[#FAF6EE]'
            }`}
        >
          {notice.level === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="w-4 h-4 text-[#C89B54] shrink-0" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}

export default StayBoothApp;
