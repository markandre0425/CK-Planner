import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Sparkles,
  Send,
  Square,
  Loader2,
  Trash2,
  AlertTriangle,
  Mic,
  CheckCircle2,
  Car,
  Home,
  Wrench,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AiVoiceEntryResponse,
  OpsAssistantMessage,
  UnauthorizedError,
  addTaxiWednesdayNote,
  askOpsAssistant,
  parseVoiceEntryWithAi,
  saveTaxiDay,
  synthesizeAiSpeech,
} from '../api.js';
import { CreateBookingPayload } from '../types.js';

export type AdminAiTab = 'ops' | 'entry';

interface AdminAiDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrefilledBooking: (draft: Partial<CreateBookingPayload>) => void;
  onTaxiUpdated: () => void;
  onUnauthorized?: () => void;
  initialTab?: AdminAiTab;
}

const QUICK_PROMPTS = [
  'Which Baguio holiday weekends are still open?',
  "Compare this month's Unit 4-224 profit + Taxi boundary vs last month",
  'Who still has an unpaid balance checking in this week?',
  'Any pending Taxi expenses or upcoming PMS / LTO renewals?',
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export const AdminAiDrawer: React.FC<AdminAiDrawerProps> = ({
  isOpen,
  onClose,
  onOpenPrefilledBooking,
  onTaxiUpdated,
  onUnauthorized,
  initialTab = 'ops',
}) => {
  const [activeTab, setActiveTab] = useState<AdminAiTab>(initialTab);

  // Ops & Profit Q&A state
  const [messages, setMessages] = useState<OpsAssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoSpeakVoice, setAutoSpeakVoice] = useState(true);
  const [speakingMsgIdx, setSpeakingMsgIdx] = useState<number | null>(null);
  const [loadingTtsIdx, setLoadingTtsIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const lastEntryWasVoiceRef = useRef(false);

  // Quick Taglish Voice Entry state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [manualText, setManualText] = useState('');
  const [isProcessingEntry, setIsProcessingEntry] = useState(false);
  const [entryStatusText, setEntryStatusText] = useState<string | null>(null);
  const [isSavingTaxi, setIsSavingTaxi] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entrySuccessMsg, setEntrySuccessMsg] = useState<string | null>(null);
  const [parsed, setParsed] = useState<AiVoiceEntryResponse | null>(null);

  const [taxiDate, setTaxiDate] = useState('');
  const [taxiDriverId, setTaxiDriverId] = useState('');
  const [taxiBoundary, setTaxiBoundary] = useState('');
  const [taxiCashbond, setTaxiCashbond] = useState('');
  const [taxiNote, setTaxiNote] = useState('');
  const [wedDate, setWedDate] = useState('');
  const [wedDriverId, setWedDriverId] = useState('');
  const [wedText, setWedText] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopTtsPlayback = () => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingMsgIdx(null);
    setLoadingTtsIdx(null);
  };

  const stopMicStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore already-stopped recorder
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
  };

  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      stopTtsPlayback();
      stopMicStream();
      setEntryError(null);
      setEntrySuccessMsg(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      stopTtsPlayback();
      stopMicStream();
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'ops' && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeTab, messages, isLoading, statusText]);

  if (!isOpen) return null;

  const handleSwitchTab = (nextTab: AdminAiTab) => {
    if (nextTab === activeTab) return;
    stopMicStream();
    stopTtsPlayback();
    setActiveTab(nextTab);
  };

  const handleStopOps = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    stopTtsPlayback();
  };

  const speakAssistantText = async (answerText: string, messageIndex: number) => {
    const trimmedAnswer = answerText.trim();
    if (!trimmedAnswer) return;
    stopTtsPlayback();
    const ttsController = new AbortController();
    ttsAbortRef.current = ttsController;
    setLoadingTtsIdx(messageIndex);
    try {
      const ttsResponse = await synthesizeAiSpeech(trimmedAnswer, ttsController.signal);
      if (ttsController.signal.aborted) return;
      const binaryString = window.atob(ttsResponse.audioBase64);
      const audioBytes = new Uint8Array(binaryString.length);
      for (let byteIdx = 0; byteIdx < binaryString.length; byteIdx++) {
        audioBytes[byteIdx] = binaryString.charCodeAt(byteIdx);
      }
      const audioBlob = new Blob([audioBytes], { type: ttsResponse.mimeType || 'audio/wav' });
      const objectUrl = URL.createObjectURL(audioBlob);
      audioUrlRef.current = objectUrl;
      const audioEl = audioRef.current ?? new Audio();
      audioRef.current = audioEl;
      audioEl.src = objectUrl;
      audioEl.onended = () => stopTtsPlayback();
      audioEl.onerror = () => stopTtsPlayback();
      setLoadingTtsIdx(null);
      setSpeakingMsgIdx(messageIndex);
      await audioEl.play();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        stopTtsPlayback();
        return;
      }
      if (!(err instanceof Error && err.name === 'NotAllowedError')) {
        setError(err instanceof Error ? err.message : 'Failed to play voice reply.');
      }
      stopTtsPlayback();
    }
  };

  const sendQuestion = async (
    rawQuestion: string,
    options?: { bypassLoadingCheck?: boolean; autoSpeak?: boolean }
  ) => {
    const question = rawQuestion.trim();
    if (!question || (isLoading && !options?.bypassLoadingCheck)) return;
    stopTtsPlayback();
    setError(null);
    setInput('');
    const priorHistory = messages;
    const assistantMsgIdx = priorHistory.length + 1;
    setMessages((prev) => [...prev, { role: 'user', text: question }]);
    setIsLoading(true);
    setStatusText('Connecting to Ops Assistant…');

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let hasStreamedChunk = false;
    let streamedAnswer = '';

    try {
      const res = await askOpsAssistant(question, priorHistory, {
        signal: controller.signal,
        onStatus: (text) => {
          if (!hasStreamedChunk) {
            setStatusText(text);
          }
        },
        onChunk: (delta) => {
          streamedAnswer += delta;
          if (!hasStreamedChunk) {
            hasStreamedChunk = true;
            setStatusText(null);
            setMessages((prev) => [...prev, { role: 'assistant', text: delta }]);
          } else {
            setMessages((prev) => {
              if (prev.length === 0) return prev;
              const next = prev.slice();
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, text: last.text + delta };
              return next;
            });
          }
        },
      });
      if (!hasStreamedChunk && res.answer) {
        setMessages((prev) => [...prev, { role: 'assistant', text: res.answer }]);
      }
      const finalAnswer = (streamedAnswer || res.answer || '').trim();
      if (options?.autoSpeak && autoSpeakVoice && finalAnswer) {
        void speakAssistantText(finalAnswer, assistantMsgIdx);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to get answer from Ops Assistant.');
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
      setStatusText(null);
    }
  };

  const hydrateParsedState = (res: AiVoiceEntryResponse) => {
    setParsed(res);
    if (res.result.taxiDay) {
      setTaxiDate(res.result.taxiDay.date || '');
      setTaxiDriverId(res.result.taxiDay.driverId || '');
      setTaxiBoundary(String(res.result.taxiDay.boundary ?? 0));
      setTaxiCashbond(String(res.result.taxiDay.cashbond ?? 0));
      setTaxiNote(res.result.taxiDay.note || '');
    }
    if (res.result.taxiWednesdayNote) {
      setWedDate(res.result.taxiWednesdayNote.date || '');
      setWedDriverId(res.result.taxiWednesdayNote.driverId || '');
      setWedText(res.result.taxiWednesdayNote.text || '');
    }
  };

  const handOffToOpsQuestion = (rawQuestion: string, autoSpeak = false) => {
    const trimmedQuestion = rawQuestion.trim();
    if (!trimmedQuestion) return;
    stopMicStream();
    handleStopOps();
    setParsed(null);
    setEntryError(null);
    setEntrySuccessMsg(null);
    setActiveTab('ops');
    void sendQuestion(trimmedQuestion, { bypassLoadingCheck: true, autoSpeak });
  };

  const runVoiceParse = async (
    payload: { audioBase64?: string; audioMimeType?: string; text?: string },
    sourceTab: AdminAiTab = 'entry'
  ) => {
    const isVoiceInput = Boolean(payload.audioBase64);
    lastEntryWasVoiceRef.current = isVoiceInput;
    if (sourceTab === 'ops') {
      setError(null);
      setIsLoading(true);
      setStatusText('Transcribing voice question…');
      try {
        const voiceResponse = await parseVoiceEntryWithAi(payload, {
          onStatus: (text) => setStatusText(text),
        });
        const parsedIntent = voiceResponse.result.intent;
        if (
          parsedIntent === 'unit_booking' ||
          parsedIntent === 'taxi_day' ||
          parsedIntent === 'taxi_wednesday_note'
        ) {
          hydrateParsedState(voiceResponse);
          setActiveTab('entry');
          setIsLoading(false);
          setStatusText(null);
          return;
        }
        const spokenQuestion = (
          voiceResponse.result.opsQuestion ||
          voiceResponse.result.transcript ||
          ''
        ).trim();
        if (!spokenQuestion) {
          setError('Could not hear a clear question. Please try speaking again.');
          setIsLoading(false);
          setStatusText(null);
          return;
        }
        await sendQuestion(spokenQuestion, { bypassLoadingCheck: true, autoSpeak: isVoiceInput });
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          onUnauthorized?.();
          setIsLoading(false);
          setStatusText(null);
          return;
        }
        setError(err instanceof Error ? err.message : 'Could not transcribe voice question.');
        setIsLoading(false);
        setStatusText(null);
      }
      return;
    }

    setEntryError(null);
    setEntrySuccessMsg(null);
    setIsProcessingEntry(true);
    setEntryStatusText('Connecting to Gemini…');
    try {
      const response = await parseVoiceEntryWithAi(payload, {
        onStatus: (text) => setEntryStatusText(text),
      });
      if (response.result.intent === 'ops_question') {
        const routedQuestion = (
          response.result.opsQuestion ||
          response.result.transcript ||
          ''
        ).trim();
        if (routedQuestion) {
          setManualText('');
          setIsProcessingEntry(false);
          setEntryStatusText(null);
          handOffToOpsQuestion(routedQuestion, isVoiceInput);
          return;
        }
      }
      hydrateParsedState(response);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setEntryError(err instanceof Error ? err.message : 'Could not parse voice command.');
    } finally {
      setIsProcessingEntry(false);
      setEntryStatusText(null);
    }
  };

  const startRecording = async (sourceTab: AdminAiTab = 'entry') => {
    stopTtsPlayback();
    const setActiveError = (messageText: string | null) => {
      if (sourceTab === 'ops') {
        setError(messageText);
      } else {
        setEntryError(messageText);
      }
    };
    setActiveError(null);
    if (sourceTab === 'entry') {
      setEntrySuccessMsg(null);
      setParsed(null);
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setActiveError(
        sourceTab === 'ops'
          ? 'Microphone recording is not supported in this browser. Type your question below instead.'
          : 'Microphone recording is not supported in this browser. Type your Taglish command below instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorderOptions: MediaRecorderOptions = { audioBitsPerSecond: 32000 };
      if (preferredMime) {
        recorderOptions.mimeType = preferredMime;
      }
      const recorder = new MediaRecorder(stream, recorderOptions);

      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stopMicStream();
        if (blob.size < 200) {
          setActiveError('Recording was too short. Try speaking for at least 1–2 seconds.');
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          await runVoiceParse({ audioBase64: base64, audioMimeType: mimeType }, sourceTab);
        } catch (err) {
          setActiveError(err instanceof Error ? err.message : 'Failed to process audio clip.');
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            recorder.stop();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopMicStream();
      setActiveError(
        sourceTab === 'ops'
          ? 'Microphone permission denied. Allow mic access or type your question below.'
          : 'Microphone permission denied. Allow mic access or type your Taglish command below.'
      );
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      stopMicStream();
    }
  };

  const handleConfirmUnitBooking = () => {
    const bk = parsed?.result.booking;
    if (!bk) return;
    onOpenPrefilledBooking({
      who: bk.who,
      where: bk.where,
      when: bk.when,
      untilWhen: bk.untilWhen,
      amount: bk.amount,
      dp: bk.dp,
      notes: bk.notes,
      status: 'confirmed',
    });
    setParsed(null);
    onClose();
  };

  const handleConfirmTaxiSave = async () => {
    if (!parsed) return;
    setEntryError(null);
    setEntrySuccessMsg(null);
    setIsSavingTaxi(true);
    try {
      const savedParts: string[] = [];

      if (parsed.result.taxiDay && taxiDate && taxiDriverId) {
        await saveTaxiDay(taxiDate, {
          driverId: taxiDriverId,
          boundary: Number(taxiBoundary) || 0,
          cashbond: Number(taxiCashbond) || 0,
          note: taxiNote.trim(),
        });
        savedParts.push(`Taxi boundary saved for ${taxiDate}`);
      }

      if (parsed.result.taxiWednesdayNote && wedDate && wedText.trim()) {
        await addTaxiWednesdayNote(wedDate, {
          driverId: wedDriverId || null,
          text: wedText.trim(),
        });
        savedParts.push(`Wednesday note added for ${wedDate}`);
      }

      if (savedParts.length === 0) {
        setEntryError('Select a driver/date or enter a Wednesday note before saving.');
        return;
      }

      onTaxiUpdated();
      setEntrySuccessMsg(savedParts.join(' · '));
      setParsed(null);
      window.setTimeout(() => {
        onClose();
      }, 900);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setEntryError(err instanceof Error ? err.message : 'Failed to save Taxi entry.');
    } finally {
      setIsSavingTaxi(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ops-ai-drawer-title"
        className="w-full max-w-lg h-full bg-[#111113] border-l border-zinc-800 shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="px-4 pt-3.5 pb-3 border-b border-zinc-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-lg border flex items-center justify-center ${
                  activeTab === 'ops'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400'
                }`}
              >
                {activeTab === 'ops' ? (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
              </div>
              <div>
                <h2 id="ops-ai-drawer-title" className="text-sm font-semibold text-zinc-50">
                  CK AI Assistant
                </h2>
                <p className="text-[11px] text-zinc-400">
                  {activeTab === 'ops'
                    ? 'Ops & Profit Q&A · Live Unit 4-224 + Taxi data'
                    : 'Quick Taglish Voice & Text Entry'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {activeTab === 'ops' && (
                <button
                  type="button"
                  onClick={() => {
                    if (autoSpeakVoice) {
                      stopTtsPlayback();
                    }
                    setAutoSpeakVoice((prev) => !prev);
                  }}
                  aria-label={autoSpeakVoice ? 'Mute voice replies' : 'Enable voice replies'}
                  title={autoSpeakVoice ? 'Auto-speak voice replies: ON' : 'Auto-speak voice replies: OFF'}
                  className={`p-2 rounded-lg transition-colors ${
                    autoSpeakVoice
                      ? 'text-emerald-400 hover:bg-zinc-800'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  {autoSpeakVoice ? (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
              {activeTab === 'ops' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleStopOps();
                    setMessages([]);
                    setError(null);
                  }}
                  title="Clear chat"
                  className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label="Close AI Assistant"
                onClick={onClose}
                className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="AI Assistant mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ops'}
              onClick={() => handleSwitchTab('ops')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'ops'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask Ops</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'entry'}
              onClick={() => handleSwitchTab('entry')}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === 'entry'
                  ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Quick Entry</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Ops & Profit Q&A */}
        {activeTab === 'ops' ? (
          <>
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Ask anything about Unit 4-224 bookings, open Baguio holiday weekends, unpaid guest balances, or Taxi boundary &amp; maintenance profit.
                  </p>
                  <div className="space-y-2">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendQuestion(prompt)}
                        className="w-full text-left px-3 py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-emerald-500/40 text-xs text-zinc-200 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, idx) => {
                const isThisLoadingTts = loadingTtsIdx === idx;
                const isThisSpeaking = speakingMsgIdx === idx;
                const canSpeak = msg.role === 'assistant' && (!isLoading || idx < messages.length - 1);
                return (
                  <div
                    key={idx}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] px-3.5 py-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-emerald-500 text-zinc-950 font-medium'
                          : 'bg-zinc-950 border border-zinc-800 text-zinc-100'
                      }`}
                    >
                      <div>{msg.text}</div>
                      {canSpeak && (
                        <div className="mt-2 pt-1.5 border-t border-zinc-800/80 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              if (isThisLoadingTts || isThisSpeaking) {
                                stopTtsPlayback();
                              } else {
                                void speakAssistantText(msg.text, idx);
                              }
                            }}
                            className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                              isThisSpeaking
                                ? 'text-rose-300 hover:text-rose-200'
                                : 'text-zinc-400 hover:text-emerald-300'
                            }`}
                            aria-label={isThisSpeaking ? 'Stop audio' : 'Read answer aloud'}
                          >
                            {isThisLoadingTts ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                <span>Loading voice…</span>
                              </>
                            ) : isThisSpeaking ? (
                              <>
                                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3" aria-hidden="true" />
                                <span>Listen</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {isRecording && (
                <div className="flex items-center gap-2 text-xs text-rose-300 px-1" role="status">
                  <Mic className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
                  <span>Listening… 0:{String(recordingSeconds).padStart(2, '0')} (Tap stop to ask)</span>
                </div>
              )}

              {isLoading && statusText && (
                <div className="flex items-center gap-2 text-xs text-zinc-400 px-1" role="status">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" aria-hidden="true" />
                  <span>{statusText}</span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuestion(input);
              }}
              className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about bookings, balances, Taxi net..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={isLoading && !isRecording}
                onClick={() => (isRecording ? stopRecording() : void startRecording('ops'))}
                className={`p-2.5 rounded-lg border transition-colors ${
                  isRecording
                    ? 'bg-rose-500 hover:bg-rose-400 border-rose-400 text-white animate-pulse'
                    : 'bg-[#111113] hover:bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-emerald-300 disabled:opacity-40'
                }`}
                aria-label={isRecording ? 'Stop voice question' : 'Ask by voice'}
                title={
                  isRecording
                    ? `Listening… 0:${String(recordingSeconds).padStart(2, '0')} (Tap to send)`
                    : 'Ask by voice (Taglish or English)'
                }
              >
                {isRecording ? (
                  <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStopOps}
                  className="p-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 transition-colors"
                  aria-label="Stop generating"
                  title="Stop generating"
                >
                  <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="p-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-40 transition-colors"
                  aria-label="Send question"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </form>
          </>
        ) : (
          /* Tab 2: Quick Taglish Voice & Text Entry */
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="flex flex-col items-center justify-center p-5 rounded-xl bg-zinc-950 border border-zinc-800 gap-3">
              <button
                type="button"
                disabled={isProcessingEntry}
                onClick={() => (isRecording ? stopRecording() : void startRecording('entry'))}
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-all shadow-lg ${
                  isRecording
                    ? 'bg-rose-500 hover:bg-rose-400 text-white animate-pulse'
                    : 'bg-indigo-500 hover:bg-indigo-400 text-white disabled:opacity-50'
                }`}
                aria-label={isRecording ? 'Stop recording' : 'Start voice recording'}
              >
                {isProcessingEntry ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : isRecording ? (
                  <Square className="w-6 h-6 fill-current" />
                ) : (
                  <Mic className="w-7 h-7" />
                )}
              </button>
              <div className="text-center">
                <p className="text-xs font-medium text-zinc-200">
                  {isProcessingEntry
                    ? entryStatusText || 'Transcribing & extracting with Gemini...'
                    : isRecording
                    ? `Listening... 0:${String(recordingSeconds).padStart(2, '0')} (Tap to stop)`
                    : 'Tap mic & speak in Taglish or English'}
                </p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  e.g. &ldquo;Book Maria Santos from Facebook, Dec 22 to 24, 6500 total, 2000 DP&rdquo;
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualText.trim() || isProcessingEntry) return;
                void runVoiceParse({ text: manualText.trim() });
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder='Or type Taglish: "Si Kuya Jun nag-remit today, Wed note: pa-change oil"'
                className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={isProcessingEntry || !manualText.trim()}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Parse</span>
              </button>
            </form>

            {entryError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{entryError}</span>
              </div>
            )}

            {entrySuccessMsg && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{entrySuccessMsg}</span>
              </div>
            )}

            {parsed && (
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    {parsed.result.intent === 'unit_booking'
                      ? 'Unit 4-224 Booking'
                      : parsed.result.intent === 'taxi_day'
                      ? 'Taxi Boundary Entry'
                      : parsed.result.intent === 'taxi_wednesday_note'
                      ? 'Taxi Wednesday Note'
                      : 'Parsed Command'}
                  </span>
                  <span className="text-[11px] text-zinc-400">{parsed.result.summary}</span>
                </div>

                {parsed.result.transcript && (
                  <p className="text-xs text-zinc-300 italic bg-zinc-900/80 px-3 py-2 rounded-lg border border-zinc-800/80">
                    &ldquo;{parsed.result.transcript}&rdquo;
                  </p>
                )}

                {parsed.result.intent === 'unit_booking' && parsed.result.booking && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                        <div className="text-[10px] text-zinc-500 uppercase">Guest</div>
                        <div className="font-medium text-zinc-100">{parsed.result.booking.who || '—'}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                        <div className="text-[10px] text-zinc-500 uppercase">Platform</div>
                        <div className="font-medium text-zinc-100">{parsed.result.booking.where}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                        <div className="text-[10px] text-zinc-500 uppercase">Dates</div>
                        <div className="font-medium text-zinc-100 tabular-nums">
                          {parsed.result.booking.when || '?'} → {parsed.result.booking.untilWhen || '?'}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                        <div className="text-[10px] text-zinc-500 uppercase">Rate / DP</div>
                        <div className="font-medium text-zinc-100 tabular-nums">
                          ₱{parsed.result.booking.amount.toLocaleString()} / DP ₱{parsed.result.booking.dp.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {parsed.availability && (
                      <div
                        className={`flex items-start gap-2 p-2.5 rounded-lg text-xs border ${
                          parsed.availability.available
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                        }`}
                      >
                        {parsed.availability.available ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>Unit 4-224 is open for these dates.</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{parsed.availability.conflict?.reason || 'Conflict detected on Unit 4-224.'}</span>
                          </>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleConfirmUnitBooking}
                      className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Home className="w-4 h-4" aria-hidden="true" />
                      <span>Open Pre-filled Booking Form</span>
                    </button>
                  </div>
                )}

                {(parsed.result.intent === 'taxi_day' || parsed.result.intent === 'taxi_wednesday_note') && (
                  <div className="space-y-3">
                    {parsed.result.taxiDay && (
                      <div className="p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                          <Car className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                          <span>Taxi Boundary Log</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={taxiDate}
                            onChange={(e) => setTaxiDate(e.target.value)}
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                          />
                          <select
                            value={taxiDriverId}
                            onChange={(e) => setTaxiDriverId(e.target.value)}
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                          >
                            <option value="">Select driver...</option>
                            {parsed.drivers.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="0"
                            value={taxiBoundary}
                            onChange={(e) => setTaxiBoundary(e.target.value)}
                            placeholder="Boundary (₱)"
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 tabular-nums"
                          />
                          <input
                            type="number"
                            min="0"
                            value={taxiCashbond}
                            onChange={(e) => setTaxiCashbond(e.target.value)}
                            placeholder="Cashbond (₱)"
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 tabular-nums"
                          />
                        </div>
                        <input
                          type="text"
                          value={taxiNote}
                          onChange={(e) => setTaxiNote(e.target.value)}
                          placeholder="Day note (optional)"
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                        />
                      </div>
                    )}

                    {parsed.result.taxiWednesdayNote && (
                      <div className="p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                          <Wrench className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                          <span>Wednesday Coding Note</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={wedDate}
                            onChange={(e) => setWedDate(e.target.value)}
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                          />
                          <select
                            value={wedDriverId}
                            onChange={(e) => setWedDriverId(e.target.value)}
                            className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                          >
                            <option value="">Admin</option>
                            {parsed.drivers.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          type="text"
                          value={wedText}
                          onChange={(e) => setWedText(e.target.value)}
                          placeholder="Wednesday maintenance note"
                          className="w-full px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isSavingTaxi}
                      onClick={handleConfirmTaxiSave}
                      className="w-full py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 disabled:opacity-50 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {isSavingTaxi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>{isSavingTaxi ? 'Saving to Taxi Planner...' : 'Confirm & Save to Taxi Planner'}</span>
                    </button>
                  </div>
                )}

                {parsed.result.intent === 'unknown' && (
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Could not classify this as a Unit 4-224 booking or Taxi entry. Try mentioning a guest name &amp; dates, or a driver name / Wednesday note.
                      </span>
                    </div>
                    {parsed.result.transcript && (
                      <button
                        type="button"
                        onClick={() => handOffToOpsQuestion(parsed.result.transcript, lastEntryWasVoiceRef.current)}
                        className="w-full py-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>Ask Ops anyway</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
