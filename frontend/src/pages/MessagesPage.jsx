import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Download,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Mic,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import Avatar from "../components/Avatar";
import CameraCaptureModal from "../components/CameraCaptureModal";
import Layout from "../components/Layout";
import MediaLightbox from "../components/MediaLightbox";
import { useAuth } from "../context/AuthContext";
import { apiFetch, getStoredToken, uploadMediaFile, withMediaToken } from "../utils/api";
import { notifyDeviceNewMessage } from "../utils/deviceNotifications";

const EmojiPicker = React.lazy(() => import("emoji-picker-react"));

function formatVoiceDuration(sec) {
  if (!sec || sec <= 0) return "Voice";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function ChatMediaAsset({ asset, onOpenImage }) {
  const [retryCount, setRetryCount] = useState(0);
  const [failed, setFailed] = useState(false);

  const src = `${withMediaToken(asset.url)}${retryCount > 0 ? `&r=${retryCount}` : ""}`;

  const handleMediaError = () => {
    if (retryCount < 2) {
      setTimeout(() => setRetryCount((n) => n + 1), 350);
    } else {
      setFailed(true);
    }
  };

  if (failed) {
    return (
      <div className="p-3 rounded-xl bg-black/20 text-xs flex items-center justify-between gap-2">
        <span className="truncate opacity-85">{asset.original_filename || "Media unavailable"}</span>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setRetryCount((n) => n + 1);
          }}
          className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <RefreshCw size={11} />
          Retry
        </button>
      </div>
    );
  }

  if (asset.media_type === "image") {
    return (
      <div className="relative group">
        <img
          src={src}
          alt={asset.original_filename}
          onClick={() => onOpenImage(asset)}
          onError={handleMediaError}
          className="max-h-64 w-full rounded-xl object-cover cursor-pointer"
        />
        <a
          href={withMediaToken(asset.download_url)}
          download={asset.original_filename}
          title="Download image"
          aria-label="Download image"
          className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/65 text-white opacity-90 hover:opacity-100"
        >
          <Download size={13} />
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <video
        src={src}
        controls
        playsInline
        preload="metadata"
        onError={handleMediaError}
        className="max-h-64 w-full rounded-xl bg-black"
      />
      <a
        href={withMediaToken(asset.download_url)}
        download={asset.original_filename}
        className="inline-flex items-center gap-1 text-[11px] opacity-80 hover:opacity-100 underline"
      >
        <Download size={11} />
        Download video
      </a>
    </div>
  );
}

function encodeWavPcm16(chunks, inputSampleRate, targetSampleRate = 16000) {
  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  if (!totalLength) return null;

  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  let samples = merged;
  let sampleRate = inputSampleRate || targetSampleRate;
  if (sampleRate > targetSampleRate) {
    const ratio = sampleRate / targetSampleRate;
    const newLength = Math.max(1, Math.floor(merged.length / ratio));
    const resampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i += 1) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = merged[idx] || 0;
      const s1 = merged[Math.min(idx + 1, merged.length - 1)] || 0;
      resampled[i] = s0 + (s1 - s0) * frac;
    }
    samples = resampled;
    sampleRate = targetSampleRate;
  }

  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (pos, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, "data");
  view.setUint32(40, dataLength, true);

  let byteOffset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(byteOffset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function dataUrlToBlobUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return "";
  if (!dataUrl.startsWith("data:")) return dataUrl;
  try {
    const [meta, b64] = dataUrl.split(",", 2);
    if (!b64) return dataUrl;
    const mimeMatch = /data:([^;]+)/i.exec(meta || "");
    const mime = mimeMatch ? mimeMatch[1] : "audio/webm";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return dataUrl;
  }
}

function VoiceBubble({ message, isMine }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [audioSrc, setAudioSrc] = useState("");

  useEffect(() => {
    setPlayError(false);
    setPlaying(false);
    setPlayProgress(0);
    if (!message.audio_data) {
      setAudioSrc("");
      return;
    }
    const objUrl = dataUrlToBlobUrl(message.audio_data);
    setAudioSrc(objUrl);
    return () => {
      if (objUrl && objUrl.startsWith("blob:")) {
        URL.revokeObjectURL(objUrl);
      }
    };
  }, [message.audio_data]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) {
      setPlayError(true);
      return;
    }
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      setPlayError(false);
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
        setPlayError(true);
      }
    }
  };

  return (
    <div className="space-y-1 min-w-[200px]">
      <div className="flex items-center gap-2.5">
        {audioSrc && (
          <audio
            ref={audioRef}
            src={audioSrc}
            preload="auto"
            onTimeUpdate={(e) => {
              const a = e.currentTarget;
              if (a.duration && Number.isFinite(a.duration)) {
                setPlayProgress(Math.min(100, (a.currentTime / a.duration) * 100));
              }
            }}
            onEnded={() => {
              setPlaying(false);
              setPlayProgress(0);
            }}
            onError={() => {
              setPlaying(false);
              setPlayError(true);
            }}
          />
        )}
        <button
          type="button"
          onClick={togglePlay}
          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
          style={{
            backgroundColor: isMine ? "var(--accent-fg)" : "var(--accent-color)",
            color: isMine ? "var(--accent-color)" : "var(--accent-fg)",
          }}
          aria-label={playing ? "Pause voice message" : "Play voice message"}
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <div className="flex-1 flex items-center gap-1 h-5" aria-hidden="true">
          {[40, 75, 55, 90, 45, 80, 60, 95, 50, 70].map((h, idx) => {
            const barPct = ((idx + 1) / 10) * 100;
            const activeBar = playProgress >= barPct - 5;
            return (
              <span
                key={idx}
                className="flex-1 rounded-full transition-opacity"
                style={{
                  height: `${h}%`,
                  opacity: activeBar ? 1 : 0.45,
                  backgroundColor: isMine ? "var(--accent-fg)" : "var(--accent-ink)",
                }}
              />
            );
          })}
        </div>
        <span className="text-[11px] font-mono opacity-85">
          {formatVoiceDuration(message.voice_duration_sec)}
        </span>
      </div>
      {playError && (
        <div className="text-[10px] opacity-80">Audio unavailable in this browser</div>
      )}
    </div>
  );
}

function parseUtcDate(iso) {
  if (!iso) return null;
  const normalized = iso.endsWith("Z") || iso.includes("+") ? iso : `${iso}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateLabel(iso) {
  const d = parseUtcDate(iso);
  if (!d) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}

function formatConvTime(iso) {
  const d = parseUtcDate(iso);
  if (!d) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥"];

function applyOptimisticReaction(reactions = [], emoji, targetReacted) {
  const list = Array.isArray(reactions) ? reactions.map((r) => ({ ...r })) : [];
  const idx = list.findIndex((r) => r.emoji === emoji);
  if (targetReacted) {
    if (idx >= 0) {
      if (!list[idx].reacted_by_me) {
        list[idx].count = (list[idx].count || 0) + 1;
        list[idx].reacted_by_me = true;
      }
    } else {
      list.push({ emoji, count: 1, reacted_by_me: true });
    }
  } else if (idx >= 0 && list[idx].reacted_by_me) {
    const nextCount = (list[idx].count || 1) - 1;
    if (nextCount <= 0) {
      list.splice(idx, 1);
    } else {
      list[idx].count = nextCount;
      list[idx].reacted_by_me = false;
    }
  }
  return list;
}

const MessageItem = React.memo(function MessageItem({
  m,
  isMine,
  isGroup,
  onOpenImage,
  onRetry,
  onReply,
  onReact,
  onOpenReactionPicker,
  onDelete,
}) {
  const isSending = m._status === "sending";
  const isFailed = m._status === "failed";
  const isDeleted = Boolean(m.is_deleted);
  const parsedDate = parseUtcDate(m.created_at);
  const timeLabel = parsedDate
    ? parsedDate.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  return (
    <div className={`group flex flex-col ${isMine ? "items-end" : "items-start"}`}>
      <div
        className={`flex items-end gap-2 max-w-[85%] sm:max-w-[74%] ${
          isMine ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {!isMine && (
          <div className="shrink-0 mb-0.5">
            <Avatar
              name={m.sender?.full_name || "Student"}
              src={m.sender?.avatar_url}
              size="xs"
            />
          </div>
        )}

        <div className="flex flex-col min-w-0">
          {!isMine && isGroup && m.sender?.full_name && (
            <span
              className="text-[11px] font-medium mb-1 px-1"
              style={{ color: "var(--brand-teal)" }}
            >
              {m.sender.full_name}
            </span>
          )}
          <div
            className={`px-3.5 py-2.5 rounded-2xl text-sm shadow-xs transition-opacity ${
              isMine ? "rounded-br-sm" : "rounded-bl-sm"
            }`}
            style={{
              backgroundColor: isMine
                ? "var(--brand-teal)"
                : "var(--surface)",
              color: isMine ? "#FFFFFF" : "var(--text-primary)",
              border: isFailed
                ? "1px solid #f43f5e"
                : isMine
                ? "none"
                : "1px solid var(--border)",
              opacity: isSending ? 0.78 : 1,
            }}
          >
            {isDeleted ? (
              <p className="italic text-xs opacity-75">Message unsent</p>
            ) : (
              <>
                {m.reply_to && (
                  <div
                    className="mb-2 px-2.5 py-1.5 rounded-xl text-xs border-l-2"
                    style={{
                      backgroundColor: isMine
                        ? "rgba(255, 255, 255, 0.14)"
                        : "var(--surface-elevated)",
                      borderColor: isMine ? "#EBBA27" : "var(--brand-teal)",
                    }}
                  >
                    <div className="font-semibold text-[11px] opacity-90 truncate">
                      {m.reply_to.sender_name}
                    </div>
                    <div className="truncate opacity-80 text-[11px]">
                      {m.reply_to.is_deleted
                        ? "Message unsent"
                        : m.reply_to.content || m.reply_to.message_type}
                    </div>
                  </div>
                )}

                {m.shared_post && (
                  <Link
                    to={`/profile/${m.shared_post.author?.username}`}
                    className="block mb-2 rounded-xl overflow-hidden border transition-opacity hover:opacity-95"
                    style={{
                      backgroundColor: isMine
                        ? "rgba(255, 255, 255, 0.14)"
                        : "var(--surface-elevated)",
                      borderColor: isMine
                        ? "rgba(255, 255, 255, 0.25)"
                        : "var(--border)",
                    }}
                  >
                    {m.shared_post.thumb_url && (
                      <img
                        src={withMediaToken(m.shared_post.thumb_url)}
                        alt={m.shared_post.title || "Shared post"}
                        className="w-full max-h-36 object-cover"
                      />
                    )}
                    <div className="p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Avatar
                          name={m.shared_post.author?.full_name || "Student"}
                          src={m.shared_post.author?.avatar_url}
                          size="xs"
                        />
                        <span className="text-[11px] font-semibold truncate">
                          {m.shared_post.author?.full_name}
                        </span>
                      </div>
                      {m.shared_post.title && (
                        <div className="text-xs font-bold leading-snug line-clamp-1">
                          {m.shared_post.title}
                        </div>
                      )}
                      {m.shared_post.content && (
                        <p className="text-[11px] opacity-85 line-clamp-2">
                          {m.shared_post.content}
                        </p>
                      )}
                    </div>
                  </Link>
                )}

                {m.message_type === "voice" ? (
                  <VoiceBubble message={m} isMine={isMine} />
                ) : (
                  <div className="space-y-2">
                {Array.isArray(m.media) && m.media.length > 0 && (
                  <div className="space-y-2">
                    {m.media.map((asset) => (
                      <ChatMediaAsset
                        key={asset.id}
                        asset={asset}
                        onOpenImage={onOpenImage}
                      />
                    ))}
                  </div>
                )}
                {m.content && (
                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                    {m.content}
                  </p>
                )}
              </div>
            )}
              </>
            )}

            <div
              className="mt-1 flex items-center justify-end gap-1 text-[10px]"
              style={{
                color: isMine
                  ? "rgba(255, 255, 255, 0.85)"
                  : "var(--text-muted)",
              }}
            >
              <span>{timeLabel}</span>
              {isMine && isSending && (
                <Loader2 size={10} className="animate-spin" />
              )}
              {isMine && !isSending && !isFailed && m.id > 0 && !isDeleted && (
                <span
                  className="inline-flex items-center"
                  title={m.read_by_other ? "Read" : "Sent"}
                  style={{
                    color: m.read_by_other ? "#7DD3FC" : "rgba(255, 255, 255, 0.85)",
                  }}
                >
                  <CheckCheck size={12} />
                </span>
              )}
            </div>
          </div>

          {Array.isArray(m.reactions) && m.reactions.length > 0 && !isDeleted && (
            <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? "justify-end" : "justify-start"}`}>
              {m.reactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onReact(m.id, r.emoji)}
                  className="px-1.5 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 border cursor-pointer"
                  style={{
                    backgroundColor: r.reacted_by_me
                      ? "var(--accent-soft)"
                      : "var(--surface)",
                    borderColor: r.reacted_by_me
                      ? "var(--accent-color)"
                      : "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span>{r.emoji}</span>
                  {r.count > 1 && <span className="text-[10px] font-semibold">{r.count}</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {!isDeleted && !isSending && !isFailed && m.id > 0 && (
          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0 mb-1">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onReact(m.id, emoji)}
                className="w-6 h-6 rounded-full text-xs hover:scale-110 transition-transform flex items-center justify-center cursor-pointer"
                title={`React ${emoji}`}
              >
                {emoji}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onOpenReactionPicker(m.id)}
              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
              title="All emojis"
              aria-label="Choose any emoji reaction"
            >
              <Smile size={13} />
            </button>
            <button
              type="button"
              onClick={() => onReply(m)}
              className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
              title="Reply"
              aria-label="Reply to message"
            >
              <Reply size={13} />
            </button>
            {isMine && (
              <button
                type="button"
                onClick={() => onDelete(m.id)}
                className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer text-rose-500 hover:opacity-80"
                title="Unsend message"
                aria-label="Unsend message"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      {isMine && isFailed && (
        <div className="mt-1 inline-flex items-center gap-2 text-[11px] text-rose-500">
          <span className="inline-flex items-center gap-1">
            <AlertCircle size={11} />
            Failed to send
          </span>
          <button
            type="button"
            onClick={() => onRetry(m)}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RefreshCw size={10} />
            Retry
          </button>
        </div>
      )}
    </div>
  );
});

export default function MessagesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(() => {
    const param = searchParams.get("conv");
    return param ? parseInt(param, 10) : null;
  });
  const [messages, setMessages] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});
  const [showNewModal, setShowNewModal] = useState(false);
  const [students, setStudents] = useState([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [recording, setRecording] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const [sendError, setSendError] = useState("");
  const [wsStatus, setWsStatus] = useState("connecting");
  const [wsFailed, setWsFailed] = useState(false);
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);
  const [pendingMedia, setPendingMedia] = useState(null); // { file, type, previewUrl }
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [lightboxItems, setLightboxItems] = useState([]);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(() =>
    Boolean(searchParams.get("conv"))
  );
  const [convSearch, setConvSearch] = useState("");
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const reactInFlightRef = useRef(new Set());
  const imageInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const mobileCameraInputRef = useRef(null);
  const attachMenuRef = useRef(null);

  const wsRef = useRef(null);
  const endRef = useRef(null);
  const scrollBoxRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const forceScrollRef = useRef(false);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const recordingStartedAtRef = useRef(0);
  const recordingCancelledRef = useRef(false);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const lastSyncRef = useRef(0);

  const updateConversationPreview = useCallback((msg) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === msg.conversation_id);
      if (idx === -1) return prev;
      const updated = { ...prev[idx], last_message: msg };
      const rest = prev.filter((_, i) => i !== idx);
      return [updated, ...rest];
    });
  }, []);

  const mergeServerMessages = useCallback((serverList) => {
    setMessages((prev) => {
      const pendingLocal = prev.filter(
        (m) => m.id < 0 && (m._status === "sending" || m._status === "failed")
      );
      const serverIds = new Set(serverList.map((m) => m.id));
      const dedupedPending = pendingLocal.filter((p) => !serverIds.has(p.id));
      const merged = [...serverList, ...dedupedPending];

      if (
        prev.length === merged.length &&
        prev[prev.length - 1]?.id === merged[merged.length - 1]?.id &&
        prev[prev.length - 1]?._status === merged[merged.length - 1]?._status
      ) {
        return prev;
      }
      return merged;
    });
  }, []);

  const loadConversations = useCallback(async () => {
    const list = await apiFetch("/api/conversations");
    lastSyncRef.current = Date.now();
    setConversations(list);
    if (!activeIdRef.current && list.length > 0) {
      setActiveId(list[0].id);
    }
  }, []);

  const loadActiveMessages = useCallback(
    async (convId) => {
      if (!convId) {
        setMessages([]);
        return;
      }
      try {
        const list = await apiFetch(`/api/conversations/${convId}/messages`);
        lastSyncRef.current = Date.now();
        if (activeIdRef.current === convId && Array.isArray(list)) {
          mergeServerMessages(list);
        }
      } catch {
        // Ignore transient sync errors
      }
    },
    [mergeServerMessages]
  );

  const markReadLatest = useCallback((convId, list) => {
    if (!convId || !Array.isArray(list) || list.length === 0) return;
    const latestOther = [...list]
      .reverse()
      .find((m) => m.id > 0 && m.sender_id !== user?.id);
    if (!latestOther) return;
    apiFetch(`/api/conversations/${convId}/read`, {
      method: "POST",
      body: JSON.stringify({ last_read_message_id: latestOther.id }),
    }).catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    loadConversations();
    apiFetch("/api/conversations/online")
      .then((res) => {
        if (Array.isArray(res?.online_user_ids)) {
          setOnlineUserIds(res.online_user_ids);
        }
      })
      .catch(() => {});
  }, [loadConversations]);

  useEffect(() => {
    const param = searchParams.get("conv");
    if (param) {
      const parsed = parseInt(param, 10);
      if (!Number.isNaN(parsed)) setActiveId(parsed);
    }
  }, [searchParams]);

  useEffect(() => {
    forceScrollRef.current = true;
    isNearBottomRef.current = true;
    setHasUnseenBelow(false);
    if (activeId) {
      setUnreadCounts((prev) => {
        if (!prev[activeId]) return prev;
        const next = { ...prev };
        delete next[activeId];
        return next;
      });
    }
    setReplyTo(null);
    loadActiveMessages(activeId);
  }, [activeId, loadActiveMessages]);

  useEffect(() => {
    if (activeId && messages.length > 0) {
      markReadLatest(activeId, messages);
    }
  }, [activeId, messages, markReadLatest]);

  // Smart auto-scroll: only scroll when near bottom or user just sent/switched chat
  useEffect(() => {
    if (forceScrollRef.current || isNearBottomRef.current) {
      forceScrollRef.current = false;
      setHasUnseenBelow(false);
      requestAnimationFrame(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
      });
    } else if (messages.length > 0) {
      setHasUnseenBelow(true);
    }
  }, [messages]);

  const handleScrollMessages = () => {
    const box = scrollBoxRef.current;
    if (!box) return;
    const distanceFromBottom = box.scrollHeight - box.scrollTop - box.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnseenBelow(false);
    }
  };

  const scrollToBottom = () => {
    forceScrollRef.current = true;
    setHasUnseenBelow(false);
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // WebSocket connection with automatic exponential-backoff reconnect & heartbeat
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    let disposed = false;
    let reconnectTimer = null;
    let heartbeatTimer = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;

      // Prevent duplicate sockets
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      setWsStatus(attempt === 0 ? "connecting" : "reconnecting");
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const envWsBase = (import.meta.env.VITE_WS_BASE_URL || "").trim().replace(/\/$/, "");
      const wsBase = envWsBase
        ? envWsBase.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:")
        : `${protocol}://${window.location.host}`;
      const wsUrl = `${wsBase}/ws/chat?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsStatus("live");
        setWsFailed(false);
        ws.send(JSON.stringify({ event: "subscribe_presence" }));

        // Fetch missed messages only on reconnect or if not recently synced
        if (Date.now() - lastSyncRef.current > 2000) {
          loadConversations().catch(() => {});
          if (activeIdRef.current) {
            loadActiveMessages(activeIdRef.current);
          }
        }

        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === "new_message" && data.message) {
            const msg = data.message;
            updateConversationPreview(msg);

            if (msg.conversation_id === activeIdRef.current) {
              setMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
              );
              if (msg.sender_id !== user?.id && document.hidden) {
                notifyDeviceNewMessage(msg, {
                  onClick: () => setActiveId(msg.conversation_id),
                });
              }
            } else if (msg.sender_id !== user?.id) {
              setUnreadCounts((prev) => ({
                ...prev,
                [msg.conversation_id]: (prev[msg.conversation_id] || 0) + 1,
              }));
              notifyDeviceNewMessage(msg, {
                onClick: () => setActiveId(msg.conversation_id),
              });
            }
          } else if (
            data.event === "message_deleted" &&
            data.conversation_id === activeIdRef.current
          ) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === data.message_id
                  ? { ...m, is_deleted: true, content: "", media: [], reactions: [] }
                  : m
              )
            );
          } else if (
            data.event === "message_reaction" &&
            data.conversation_id === activeIdRef.current
          ) {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== data.message_id) return m;
                const prevMine = new Set(
                  (m.reactions || []).filter((r) => r.reacted_by_me).map((r) => r.emoji)
                );
                if (data.actor_id === user?.id) {
                  if (data.reacted) prevMine.add(data.emoji);
                  else prevMine.delete(data.emoji);
                }
                const nextReactions = (data.reactions || []).map((r) => ({
                  ...r,
                  reacted_by_me: prevMine.has(r.emoji),
                }));
                return { ...m, reactions: nextReactions };
              })
            );
          } else if (
            data.event === "messages_read" &&
            data.conversation_id === activeIdRef.current &&
            data.reader_id !== user?.id
          ) {
            setMessages((prev) =>
              prev.map((m) =>
                m.sender_id === user?.id && m.id > 0 && m.id <= data.last_read_message_id
                  ? { ...m, read_by_other: true }
                  : m
              )
            );
          } else if (data.event === "presence_snapshot" && Array.isArray(data.online_user_ids)) {
            setOnlineUserIds(data.online_user_ids);
          } else if (data.event === "presence" && data.user_id) {
            setOnlineUserIds((prev) => {
              const has = prev.includes(data.user_id);
              if (data.online && !has) return [...prev, data.user_id];
              if (!data.online && has) return prev.filter((id) => id !== data.user_id);
              return prev;
            });
          } else if (
            data.event === "typing" &&
            data.conversation_id === activeIdRef.current
          ) {
            setTypingUsers((prev) => ({
              ...prev,
              [data.user_id]: Date.now(),
            }));
            setTimeout(() => {
              setTypingUsers((prev) => {
                const next = { ...prev };
                if (Date.now() - (next[data.user_id] || 0) >= 2200) {
                  delete next[data.user_id];
                }
                return next;
              });
            }, 2400);
          }
        } catch {
          // Ignore malformed packets
        }
      };

      ws.onclose = () => {
        clearInterval(heartbeatTimer);
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed) return;
        setWsStatus("reconnecting");
        if (attempt >= 2) {
          setWsFailed(true);
        }
        const delayMs = Math.min(15000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus("disconnected");
    };
  }, [loadActiveMessages, loadConversations, updateConversationPreview, user?.id]);

  // Fallback sync only while WebSocket is not live and tab is visible
  useEffect(() => {
    if (wsStatus === "live") return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      loadConversations().catch(() => {});
      if (activeIdRef.current) {
        loadActiveMessages(activeIdRef.current);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [wsStatus, loadConversations, loadActiveMessages]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );

  const getConversationTitle = (conv) => {
    if (!conv) return "";
    if (conv.is_group) return conv.name || "Study Group";
    const other = conv.members.find((m) => m.id !== user?.id);
    return other ? other.full_name : `${user?.full_name || "You"} (You)`;
  };

  const dispatchTextMessage = async (
    convId,
    content,
    existingTempId = null,
    replyTarget = null
  ) => {
    const tempId = existingTempId ?? -Date.now() - Math.floor(Math.random() * 1000);
    const optimistic = {
      id: tempId,
      conversation_id: convId,
      sender_id: user?.id,
      sender: user,
      content,
      message_type: "text",
      voice_duration_sec: null,
      audio_data: null,
      reply_to: replyTarget
        ? {
            id: replyTarget.id,
            sender_id: replyTarget.sender_id,
            sender_name: replyTarget.sender?.full_name || "Student",
            content: replyTarget.content || "",
            message_type: replyTarget.message_type,
            is_deleted: false,
          }
        : null,
      created_at: new Date().toISOString().replace("Z", ""),
      _status: "sending",
    };

    setSendError("");
    forceScrollRef.current = true;
    setMessages((prev) =>
      existingTempId
        ? prev.map((m) => (m.id === tempId ? optimistic : m))
        : [...prev, optimistic]
    );
    updateConversationPreview(optimistic);

    try {
      const created = await apiFetch(`/api/conversations/${convId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          content,
          message_type: "text",
          reply_to_id: replyTarget?.id || null,
        }),
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        return withoutTemp.some((m) => m.id === created.id)
          ? withoutTemp
          : [...withoutTemp, created];
      });
      updateConversationPreview(created);
    } catch (err) {
      const errMsg = err.message || "Failed to send message";
      setSendError(errMsg);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, _status: "failed", _error: errMsg } : m
        )
      );
    }
  };

  const stageChatMediaFile = (file, type) => {
    setSendError("");
    if (!file) return;
    const maxBytes = type === "image" ? 10 * 1024 * 1024 : 100 * 1024 * 1024;
    if (file.size > maxBytes) {
      setSendError(
        `${type === "image" ? "Image" : "Video"} exceeds ${
          type === "image" ? "10 MB" : "100 MB"
        } limit.`
      );
      return;
    }
    if (pendingMedia?.previewUrl) {
      URL.revokeObjectURL(pendingMedia.previewUrl);
    }
    setPendingMedia({
      file,
      type,
      previewUrl: URL.createObjectURL(file),
    });
  };

  const handleSelectChatMedia = (type) => (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    stageChatMediaFile(file, type);
  };

  const handleOpenChatCamera = () => {
    setShowAttachMenu(false);
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile) {
      mobileCameraInputRef.current?.click();
    } else {
      setCameraOpen(true);
    }
  };

  useEffect(() => {
    if (!showAttachMenu) return;
    const handleOutside = (e) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target)) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showAttachMenu]);

  const clearPendingMedia = () => {
    if (pendingMedia?.previewUrl) {
      URL.revokeObjectURL(pendingMedia.previewUrl);
    }
    setPendingMedia(null);
    setUploadProgress(0);
  };

  const handleSendText = async (e) => {
    e.preventDefault();
    if (!activeId || (!text.trim() && !pendingMedia) || uploadingMedia) return;
    const content = text.trim();

    if (pendingMedia) {
      const attachment = pendingMedia;
      setSendError("");
      setUploadingMedia(true);
      setUploadProgress(0);
      try {
        const uploaded = await uploadMediaFile(attachment.file, {
          scope: "chat",
          conversationId: activeId,
          onProgress: setUploadProgress,
        });
        clearPendingMedia();
        setText("");
        forceScrollRef.current = true;
        const created = await apiFetch(`/api/conversations/${activeId}/messages`, {
          method: "POST",
          body: JSON.stringify({
            content,
            message_type: uploaded.media_type,
            media_ids: [uploaded.id],
          }),
        });
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
        updateConversationPreview(created);
      } catch (err) {
        setSendError(err.message || "Failed to send attachment");
      } finally {
        setUploadingMedia(false);
        setUploadProgress(0);
      }
      return;
    }

    const replyTarget = replyTo;
    setText("");
    setReplyTo(null);
    await dispatchTextMessage(activeId, content, null, replyTarget);
  };

  const handleReactMessage = async (messageId, emoji) => {
    if (!activeId || messageId <= 0) return;
    const opKey = `${messageId}:${emoji}`;
    if (reactInFlightRef.current.has(opKey)) return;

    const targetMsg = messages.find((m) => m.id === messageId);
    const wasReacted = Boolean(
      targetMsg?.reactions?.find((r) => r.emoji === emoji)?.reacted_by_me
    );
    const targetReacted = !wasReacted;

    reactInFlightRef.current.add(opKey);
    setSendError("");

    // Optimistic UI update
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? {
              ...m,
              reactions: applyOptimisticReaction(m.reactions, emoji, targetReacted),
            }
          : m
      )
    );

    try {
      const updated = await apiFetch(
        `/api/conversations/${activeId}/messages/${messageId}/reactions`,
        {
          method: "POST",
          body: JSON.stringify({ emoji }),
        }
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: updated } : m))
      );
    } catch (err) {
      // Roll back only our optimistic toggle while preserving any concurrent WS reactions
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                reactions: applyOptimisticReaction(m.reactions, emoji, wasReacted),
              }
            : m
        )
      );
      setSendError(err?.message || "Failed to update reaction.");
    } finally {
      reactInFlightRef.current.delete(opKey);
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!activeId || messageId <= 0) return;
    try {
      await apiFetch(`/api/conversations/${activeId}/messages/${messageId}`, {
        method: "DELETE",
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, is_deleted: true, content: "", media: [], reactions: [] }
            : m
        )
      );
    } catch {
      // Ignore transient errors
    }
  };

  const handleRetryMessage = async (failedMsg) => {
    if (!failedMsg) return;
    await dispatchTextMessage(
      failedMsg.conversation_id,
      failedMsg.content,
      failedMsg.id
    );
  };

  const handleTyping = (val) => {
    setText(val);
    if (wsRef.current?.readyState === WebSocket.OPEN && activeId) {
      wsRef.current.send(
        JSON.stringify({ event: "typing", conversation_id: activeId })
      );
    }
  };

  const openNewChatModal = () => {
    setShowNewModal(true);
    setStudentQuery("");
    setStudents([]);
  };

  useEffect(() => {
    if (!showNewModal) return;
    const trimmed = studentQuery.trim();
    if (!trimmed) {
      setStudents([]);
      setSearchingStudents(false);
      return;
    }
    let active = true;
    setSearchingStudents(true);
    const timer = setTimeout(async () => {
      try {
        const list = await apiFetch(`/api/users?q=${encodeURIComponent(trimmed)}`);
        if (active && Array.isArray(list)) {
          setStudents(list.filter((s) => s.id !== user?.id));
        }
      } catch {
        if (active) setStudents([]);
      } finally {
        if (active) setSearchingStudents(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showNewModal, studentQuery, user?.id]);

  const handleCreateConversation = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    const isGroup = selectedIds.length > 1 || Boolean(groupName.trim());
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({
        member_ids: selectedIds,
        is_group: isGroup,
        name: isGroup ? groupName.trim() || null : null,
      }),
    });
    setShowNewModal(false);
    setSelectedIds([]);
    setGroupName("");
    await loadConversations();
    setActiveId(conv.id);
    setMobileShowChat(true);
    setSearchParams({ conv: String(conv.id) });
  };

  const sendVoiceBlob = (blob, elapsedSec) => {
    if (!blob || blob.size === 0) {
      setVoiceError("Recording was empty. Please check your microphone and try again.");
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setUploadingVoice(false);
      setVoiceError("Could not process recorded audio.");
    };
    reader.onloadend = async () => {
      if (!activeIdRef.current || !reader.result) {
        setUploadingVoice(false);
        return;
      }
      setUploadingVoice(true);
      try {
        forceScrollRef.current = true;
        const created = await apiFetch(
          `/api/conversations/${activeIdRef.current}/messages`,
          {
            method: "POST",
            body: JSON.stringify({
              content: "Voice message",
              message_type: "voice",
              voice_duration_sec: Math.min(600, Math.max(1, elapsedSec)),
              audio_data: reader.result,
            }),
          }
        );
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
        updateConversationPreview(created);
      } catch (err) {
        setVoiceError(err?.message || "Failed to send voice message.");
      } finally {
        setUploadingVoice(false);
      }
    };
    reader.readAsDataURL(blob);
  };

  const startVoiceRecording = async () => {
    setVoiceError("");
    if (recording || uploadingVoice) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || (!AudioCtx && typeof MediaRecorder === "undefined")) {
      setVoiceError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceError("No microphone input track found.");
        return;
      }
      audioTracks.forEach((t) => {
        t.enabled = true;
      });

      recordingCancelledRef.current = false;
      recordingStartedAtRef.current = Date.now();

      if (AudioCtx) {
        try {
          const audioCtx = new AudioCtx();
          if (audioCtx.state === "suspended") {
            await audioCtx.resume();
          }
          const source = audioCtx.createMediaStreamSource(stream);
          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          const muteGain = audioCtx.createGain();
          muteGain.gain.value = 0;

          const pcmChunks = [];
          let stopped = false;

          processor.onaudioprocess = (ev) => {
            if (stopped) return;
            const channelData = ev.inputBuffer.getChannelData(0);
            pcmChunks.push(new Float32Array(channelData));
          };

          source.connect(processor);
          processor.connect(muteGain);
          muteGain.connect(audioCtx.destination);

          recorderRef.current = {
            stop: () => {
              if (stopped) return;
              stopped = true;
              try {
                processor.disconnect();
                source.disconnect();
                muteGain.disconnect();
              } catch {
                // ignore disconnect errors
              }
              stream.getTracks().forEach((t) => t.stop());
              clearInterval(timerRef.current);
              const elapsedSec = Math.max(
                1,
                Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
              );
              setRecordSeconds(0);
              const inputRate = audioCtx.sampleRate || 44100;
              audioCtx.close().catch(() => {});

              if (recordingCancelledRef.current) {
                pcmChunks.length = 0;
                return;
              }

              const wavBlob = encodeWavPcm16(pcmChunks, inputRate, 16000);
              pcmChunks.length = 0;
              if (!wavBlob || wavBlob.size <= 44) {
                setVoiceError("Recording was empty. Please check your microphone and try again.");
                return;
              }
              sendVoiceBlob(wavBlob, elapsedSec);
            },
          };

          setRecording(true);
          setRecordSeconds(0);
          timerRef.current = setInterval(() => {
            setRecordSeconds(
              Math.max(0, Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
            );
          }, 250);
          return;
        } catch {
          // Fall back to MediaRecorder if AudioContext setup fails
        }
      }

      if (typeof MediaRecorder === "undefined") {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceError("Voice recording is not supported in this browser.");
        return;
      }

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === "function"
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ""
          : "";
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(timerRef.current);
        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
        );
        setRecordSeconds(0);

        if (recordingCancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const rawMime =
          recorder.mimeType || supportedMime || chunksRef.current[0]?.type || "audio/webm";
        const cleanMime = rawMime.split(";")[0] || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        chunksRef.current = [];
        sendVoiceBlob(blob, elapsedSec);
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds(
          Math.max(0, Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
        );
      }, 250);
    } catch {
      setVoiceError("Microphone permission denied or unavailable.");
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recording) {
      recordingCancelledRef.current = false;
      recorderRef.current.stop();
      setRecording(false);
    }
  };

  const cancelVoiceRecording = () => {
    if (recorderRef.current && recording) {
      recordingCancelledRef.current = true;
      recorderRef.current.stop();
      setRecording(false);
      setRecordSeconds(0);
    }
  };

  const getConversationAvatar = useCallback(
    (conv) => {
      if (!conv || conv.is_group) return "";
      const other = conv.members.find((m) => m.id !== user?.id);
      return other?.avatar_url || user?.avatar_url || "";
    },
    [user?.id, user?.avatar_url]
  );

  const getConversationHandle = useCallback(
    (conv) => {
      if (!conv || conv.is_group) return "";
      const other = conv.members.find((m) => m.id !== user?.id);
      return other?.username ? `@${other.username}` : "Message yourself";
    },
    [user?.id]
  );

  const handleOpenSelfDm = async () => {
    if (!user?.id) return;
    try {
      const conv = await apiFetch("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          member_ids: [user.id],
          is_group: false,
        }),
      });
      setConversations((prev) =>
        prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]
      );
      setActiveId(conv.id);
      setMobileShowChat(true);
      setShowNewModal(false);
      setSearchParams({ conv: String(conv.id) });
    } catch (err) {
      setSendError(err?.message || "Could not open self DM");
    }
  };

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const title = getConversationTitle(conv).toLowerCase();
      const preview = (conv.last_message?.content || "").toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [conversations, convSearch, getConversationTitle]);

  return (
    <Layout showRightSidebar={false} hideMobileChrome={mobileShowChat}>
      <div
        className={`grid grid-cols-1 md:grid-cols-12 md:gap-4 md:h-[calc(100vh-6.75rem)] md:min-h-[540px] ${
          mobileShowChat
            ? "max-md:fixed max-md:inset-0 max-md:z-[60] max-md:h-dvh"
            : "max-md:h-[calc(100dvh-10.5rem)] max-md:min-h-[420px]"
        }`}
      >
        {/* Left: Conversation List */}
        <aside
          className={`${
            mobileShowChat ? "hidden md:flex" : "flex"
          } cc-card cc-no-pop overflow-hidden md:col-span-4 flex-col min-h-0`}
        >
          <div
            className="p-3.5 md:p-4 border-b space-y-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle
                  size={18}
                  className="shrink-0"
                  style={{ color: "var(--brand-teal)" }}
                />
                <h1 className="font-display font-bold text-base truncate">
                  Messages
                </h1>
              </div>
              <button
                type="button"
                onClick={openNewChatModal}
                className="cc-btn-accent px-3 py-1.5 max-md:min-h-[38px] rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 shadow-xs"
              >
                <Plus size={14} />
                <span>New Chat</span>
              </button>
            </div>

            {user && (
              <button
                type="button"
                onClick={handleOpenSelfDm}
                className="w-full p-2.5 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={user.full_name} src={user.avatar_url} size="sm" highlight />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {user.full_name} (You)
                    </div>
                    <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                      Message yourself • Notes &amp; saved links
                    </div>
                  </div>
                </div>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                  }}
                >
                  Open
                </span>
              </button>
            )}

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="text"
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                placeholder="Search conversations..."
                className="cc-input w-full pl-9 pr-3 py-2 text-xs rounded-full"
              />
            </div>
          </div>

          <div
            data-lenis-prevent
            className="flex-1 overflow-y-auto divide-y"
            style={{ borderColor: "var(--border)" }}
          >
            {filteredConversations.length === 0 ? (
              <div
                className="p-6 text-center flex flex-col items-center justify-center gap-3 h-full"
                style={{ color: "var(--text-secondary)" }}
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    color: "var(--brand-teal)",
                  }}
                >
                  <MessageCircle size={22} />
                </div>
                <p className="text-xs max-w-[200px]">
                  {conversations.length === 0
                    ? "No conversations yet. Start a direct or group chat!"
                    : "No matching conversations."}
                </p>
                {conversations.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewChatModal}
                    className="cc-btn-accent px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
                  >
                    Start Conversation
                  </button>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.id === activeId;
                const unread = unreadCounts[conv.id] || 0;
                const convTime = formatConvTime(
                  conv.last_message?.created_at || conv.updated_at || conv.created_at
                );
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveId(conv.id);
                      setMobileShowChat(true);
                      setSearchParams({ conv: String(conv.id) });
                    }}
                    className="w-full px-3.5 py-3 text-left flex items-center gap-3 cursor-pointer transition-colors max-md:min-h-[64px]"
                    style={{
                      backgroundColor: active
                        ? "var(--surface-elevated)"
                        : "transparent",
                      borderColor: "var(--border)",
                    }}
                  >
                    <Avatar
                      name={getConversationTitle(conv)}
                      src={getConversationAvatar(conv)}
                      size="sm"
                      highlight={active}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate flex items-center gap-1.5">
                          <span className="truncate">
                            {getConversationTitle(conv)}
                          </span>
                          {conv.is_group && (
                            <Users
                              size={12}
                              className="shrink-0"
                              style={{ color: "var(--brand-teal)" }}
                            />
                          )}
                        </span>
                        {convTime && (
                          <span
                            className="text-[11px] shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {convTime}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className="text-xs truncate"
                          style={{
                            color:
                              unread > 0
                                ? "var(--text-primary)"
                                : "var(--text-secondary)",
                            fontWeight: unread > 0 ? 600 : 400,
                          }}
                        >
                          {conv.last_message
                            ? conv.last_message.message_type === "voice"
                              ? "Voice message"
                              : conv.last_message.message_type === "image"
                              ? "Photo"
                              : conv.last_message.message_type === "video"
                              ? "Video"
                              : conv.last_message.content
                            : `${conv.members.length} members`}
                        </p>
                        {unread > 0 && (
                          <span
                            className="min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: "var(--brand-teal)",
                              color: "#FFFFFF",
                            }}
                          >
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: Active Chat */}
        <section
          className={`${
            mobileShowChat ? "flex" : "hidden md:flex"
          } cc-card cc-no-pop overflow-hidden md:col-span-8 flex-col min-h-0 relative ${
            mobileShowChat ? "max-md:rounded-none max-md:border-0" : ""
          }`}
        >
          {!activeConversation ? (
            <div
              className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4"
              style={{
                color: "var(--text-secondary)",
                backgroundColor: "var(--surface-elevated)",
              }}
            >
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-xs"
                style={{
                  backgroundColor: "var(--surface)",
                  color: "var(--brand-teal)",
                  border: "1px solid var(--border)",
                }}
              >
                <MessageCircle size={30} />
              </div>
              <div className="space-y-1">
                <h2
                  className="font-display font-bold text-lg"
                  style={{ color: "var(--text-primary)" }}
                >
                  Your conversations start here
                </h2>
                <p className="text-xs max-w-xs mx-auto">
                  Select a student or group from the left, or start a new UniCrew chat.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewChatModal}
                className="cc-btn-accent px-5 py-2.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                <span>New Chat</span>
              </button>
            </div>
          ) : (
            <>
              <div
                className="p-3 md:px-5 md:py-3.5 max-md:pt-[calc(0.75rem+env(safe-area-inset-top))] border-b flex items-center justify-between gap-2"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface)",
                }}
              >
                <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    aria-label="Back to conversations"
                    className="md:hidden w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border cursor-pointer"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <Avatar
                    name={getConversationTitle(activeConversation)}
                    src={getConversationAvatar(activeConversation)}
                    size="sm"
                    highlight
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {getConversationTitle(activeConversation)}
                    </div>
                    <div
                      className="text-[11px] flex items-center gap-1.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {Object.keys(typingUsers).length > 0 ? (
                        <span
                          className="font-medium"
                          style={{ color: "var(--brand-teal)" }}
                        >
                          Typing...
                        </span>
                      ) : activeConversation.is_group ? (
                        <span>
                          {activeConversation.members.length} participants
                        </span>
                      ) : (() => {
                        const otherMember = activeConversation.members.find(
                          (m) => m.id !== user?.id
                        );
                        const isOnline =
                          otherMember && onlineUserIds.includes(otherMember.id);
                        return isOnline ? (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Online
                          </span>
                        ) : (
                          <span>{getConversationHandle(activeConversation)}</span>
                        );
                      })()}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={openNewChatModal}
                  title="New conversation"
                  aria-label="Conversation options"
                  className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors hover:opacity-80"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <MoreVertical size={17} />
                </button>
              </div>

              <div
                ref={scrollBoxRef}
                onScroll={handleScrollMessages}
                data-lenis-prevent
                className="flex-1 overflow-y-auto p-4 md:p-5 space-y-3"
                style={{ backgroundColor: "var(--surface-elevated)" }}
              >
                {messages.map((m, idx) => {
                  const currentDay = formatDateLabel(m.created_at);
                  const prevDay =
                    idx > 0 ? formatDateLabel(messages[idx - 1].created_at) : "";
                  const showDateDivider = currentDay && currentDay !== prevDay;
                  return (
                    <React.Fragment key={m.id}>
                      {showDateDivider && (
                        <div className="flex justify-center my-2">
                          <span
                            className="px-3 py-1 rounded-full text-[11px] font-medium shadow-xs"
                            style={{
                              backgroundColor: "var(--surface)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {currentDay}
                          </span>
                        </div>
                      )}
                      <MessageItem
                        m={m}
                        isMine={m.sender_id === user?.id}
                        isGroup={activeConversation.is_group}
                        onOpenImage={(asset) => {
                          setLightboxItems([asset]);
                          setLightboxOpen(true);
                        }}
                        onRetry={handleRetryMessage}
                        onReply={(targetMsg) => setReplyTo(targetMsg)}
                        onReact={handleReactMessage}
                        onOpenReactionPicker={(msgId) => {
                          setShowEmojiBar(false);
                          setReactionPickerMessageId((prev) => (prev === msgId ? null : msgId));
                        }}
                        onDelete={handleDeleteMessage}
                      />
                    </React.Fragment>
                  );
                })}
                <div ref={endRef} />
              </div>

              {hasUnseenBelow && (
                <button
                  type="button"
                  onClick={scrollToBottom}
                  className="cc-btn-accent absolute bottom-20 right-5 px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1 shadow-lg cursor-pointer"
                >
                  <ArrowDown size={13} />
                  New messages
                </button>
              )}

              {(voiceError || sendError) && (
                <div className="px-4 pb-1 text-xs text-rose-500">
                  {voiceError || sendError}
                </div>
              )}

              {/* Pending Photo / Video Attachment Preview */}
              {pendingMedia && (
                <div
                  className="mx-3.5 mb-2 p-2.5 rounded-2xl border flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {pendingMedia.type === "image" ? (
                      <img
                        src={pendingMedia.previewUrl}
                        alt={pendingMedia.file.name}
                        className="w-14 h-14 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <video
                        src={pendingMedia.previewUrl}
                        muted
                        playsInline
                        className="w-16 h-14 rounded-xl object-cover bg-black shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-semibold truncate">
                        {pendingMedia.file.name}
                      </div>
                      <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        {(pendingMedia.file.size / (1024 * 1024)).toFixed(2)} MB •{" "}
                        {uploadingMedia ? `Uploading ${uploadProgress}%` : "Ready to send"}
                      </div>
                      {uploadingMedia && (
                        <div className="h-1 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--border)" }}>
                          <div
                            className="h-full transition-all duration-150"
                            style={{
                              width: `${uploadProgress}%`,
                              backgroundColor: "var(--accent-color)",
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={clearPendingMedia}
                    aria-label="Cancel attachment"
                    className="p-1.5 rounded-lg cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}

              {showEmojiBar && (
                <div
                  data-lenis-prevent
                  data-lenis-prevent-wheel
                  data-lenis-prevent-touch
                  onWheel={(e) => e.stopPropagation()}
                  className="border-t px-2 pt-2 pb-1 relative shrink-0 overscroll-contain"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--surface-elevated)",
                  }}
                >
                  <div className="flex items-center justify-between px-1 pb-1.5">
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      All Emojis
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowEmojiBar(false)}
                      className="w-6 h-6 rounded-full flex items-center justify-center hover:opacity-80 cursor-pointer"
                      style={{ color: "var(--text-secondary)" }}
                      aria-label="Close emoji picker"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <Suspense
                    fallback={
                      <div
                        className="h-[340px] flex items-center justify-center text-xs gap-2"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Loader2 size={15} className="animate-spin" />
                        Loading emojis...
                      </div>
                    }
                  >
                    <EmojiPicker
                      width="100%"
                      height={340}
                      theme={
                        typeof document !== "undefined" &&
                        document.documentElement.classList.contains("dark")
                          ? "dark"
                          : "light"
                      }
                      lazyLoadEmojis
                      searchPlaceholder="Search any emoji..."
                      onEmojiClick={(emojiData) => {
                        if (emojiData?.emoji) {
                          handleTyping(`${text}${emojiData.emoji}`);
                        }
                      }}
                    />
                  </Suspense>
                </div>
              )}

              {reactionPickerMessageId && (
                <div
                  data-lenis-prevent
                  data-lenis-prevent-wheel
                  data-lenis-prevent-touch
                  onWheel={(e) => e.stopPropagation()}
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overscroll-contain"
                  onClick={() => setReactionPickerMessageId(null)}
                >
                  <div
                    className="rounded-2xl overflow-hidden shadow-2xl border max-w-[360px] w-full"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div
                      className="flex items-center justify-between px-3 py-2 border-b"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span
                        className="text-xs font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        React with any emoji
                      </span>
                      <button
                        type="button"
                        onClick={() => setReactionPickerMessageId(null)}
                        className="w-7 h-7 rounded-full flex items-center justify-center hover:opacity-80 cursor-pointer"
                        style={{ color: "var(--text-secondary)" }}
                        aria-label="Close reaction picker"
                      >
                        <X size={15} />
                      </button>
                    </div>
                    <Suspense
                      fallback={
                        <div
                          className="h-[360px] flex items-center justify-center text-xs gap-2"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          <Loader2 size={15} className="animate-spin" />
                          Loading emojis...
                        </div>
                      }
                    >
                      <EmojiPicker
                        width="100%"
                        height={360}
                        theme={
                          typeof document !== "undefined" &&
                          document.documentElement.classList.contains("dark")
                            ? "dark"
                            : "light"
                        }
                        lazyLoadEmojis
                        searchPlaceholder="Search any emoji..."
                        onEmojiClick={(emojiData) => {
                          if (emojiData?.emoji && reactionPickerMessageId) {
                            const targetId = reactionPickerMessageId;
                            setReactionPickerMessageId(null);
                            handleReactMessage(targetId, emojiData.emoji);
                          }
                        }}
                      />
                    </Suspense>
                  </div>
                </div>
              )}

              {replyTo && (
                <div
                  className="px-4 py-2 border-t flex items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="min-w-0 border-l-2 pl-2.5" style={{ borderColor: "var(--brand-teal)" }}>
                    <div className="font-semibold text-[11px]" style={{ color: "var(--brand-teal)" }}>
                      Replying to {replyTo.sender?.full_name || "Student"}
                    </div>
                    <div className="truncate opacity-80">
                      {replyTo.content || replyTo.message_type}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="p-1 rounded-full cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                    aria-label="Cancel reply"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <form
                onSubmit={handleSendText}
                className="p-2.5 md:p-3.5 max-md:pb-[calc(0.625rem+env(safe-area-inset-bottom))] border-t flex items-center gap-1.5 md:gap-2"
                style={{ borderColor: "var(--border)" }}
              >
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleSelectChatMedia("image")}
                  className="hidden"
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleSelectChatMedia("video")}
                  className="hidden"
                />
                <input
                  ref={mobileCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleSelectChatMedia("image")}
                  className="hidden"
                />

                <div ref={attachMenuRef} className="relative shrink-0">
                  {showAttachMenu && (
                    <div
                      className="absolute bottom-12 left-0 w-44 rounded-2xl border shadow-xl p-1.5 space-y-1 z-30"
                      style={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--border)",
                      }}
                    >
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => {
                          setShowAttachMenu(false);
                          imageInputRef.current?.click();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer hover:opacity-85"
                        style={{
                          backgroundColor: "var(--surface-elevated)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <ImageIcon size={15} style={{ color: "var(--accent-ink)" }} />
                        <span>Upload Pics</span>
                      </button>
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={handleOpenChatCamera}
                        className="w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer hover:opacity-85"
                        style={{
                          backgroundColor: "var(--surface-elevated)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <Camera size={15} style={{ color: "var(--accent-ink)" }} />
                        <span>Camera</span>
                      </button>
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => {
                          setShowAttachMenu(false);
                          videoInputRef.current?.click();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer hover:opacity-85"
                        style={{
                          backgroundColor: "var(--surface-elevated)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <Video size={15} style={{ color: "var(--accent-ink)" }} />
                        <span>Video</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => setShowAttachMenu((v) => !v)}
                    className="p-2.5 rounded-full border cursor-pointer shrink-0 transition-transform active:scale-95"
                    style={{
                      backgroundColor: showAttachMenu
                        ? "var(--accent-soft)"
                        : "var(--surface-elevated)",
                      borderColor: showAttachMenu
                        ? "var(--accent-border)"
                        : "var(--border)",
                      color: "var(--accent-ink)",
                    }}
                    title="Attach media"
                    aria-label="Attach media"
                  >
                    <Plus size={17} />
                  </button>
                </div>

                {!recording ? (
                  <button
                    type="button"
                    disabled={uploadingVoice}
                    onClick={startVoiceRecording}
                    className="p-2.5 rounded-xl border cursor-pointer shrink-0 transition-colors disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--accent-ink)",
                    }}
                    title="Record voice message"
                    aria-label="Record voice message"
                  >
                    {uploadingVoice ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Mic size={16} />
                    )}
                  </button>
                ) : (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={cancelVoiceRecording}
                      className="p-2 rounded-xl border cursor-pointer text-rose-500"
                      style={{
                        backgroundColor: "var(--surface-elevated)",
                        borderColor: "var(--border)",
                      }}
                      title="Cancel recording"
                      aria-label="Cancel voice recording"
                    >
                      <X size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={stopVoiceRecording}
                      className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer bg-rose-500 text-white"
                      title="Stop and send voice message"
                    >
                      <Square size={12} fill="currentColor" />
                      <span>{formatVoiceDuration(recordSeconds)}</span>
                    </button>
                  </div>
                )}

                <textarea
                  rows={1}
                  value={text}
                  onChange={(e) => handleTyping(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendText(e);
                    }
                  }}
                  placeholder="Type a message..."
                  className="cc-input flex-1 min-w-0 px-3.5 py-2 md:py-2.5 text-sm rounded-2xl resize-none max-h-28 overflow-y-auto leading-snug"
                />

                <button
                  type="button"
                  onClick={() => setShowEmojiBar((v) => !v)}
                  className="p-2 rounded-full border cursor-pointer shrink-0 transition-colors"
                  style={{
                    backgroundColor: showEmojiBar
                      ? "var(--accent-soft)"
                      : "var(--surface-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--accent-ink)",
                  }}
                  title="Emoji"
                  aria-label="Insert emoji"
                >
                  <Smile size={16} />
                </button>

                <button
                  type="submit"
                  disabled={(!text.trim() && !pendingMedia) || uploadingMedia}
                  aria-label="Send message"
                  className="cc-btn-accent w-10 h-10 rounded-full text-xs font-semibold flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
                >
                  {uploadingMedia ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {/* New Conversation Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateConversation}
            className="cc-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">
                Start a Conversation
              </h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>

            {user && (
              <button
                type="button"
                onClick={handleOpenSelfDm}
                className="w-full p-2.5 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={user.full_name} src={user.avatar_url} size="sm" highlight />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {user.full_name} (You)
                    </div>
                    <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                      Message yourself • Notes &amp; saved links
                    </div>
                  </div>
                </div>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                  }}
                >
                  Open
                </span>
              </button>
            )}

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search by name or @username..."
                className="cc-input w-full pl-9 pr-3.5 py-2 text-sm"
              />
            </div>

            {selectedIds.length > 1 && (
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name"
                className="cc-input w-full px-3.5 py-2 text-sm"
              />
            )}

            <div className="max-h-60 overflow-y-auto space-y-2">
              {searchingStudents ? (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Searching students...
                </p>
              ) : !studentQuery.trim() ? (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Type a classmate&apos;s name or @username to start a chat.
                </p>
              ) : students.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  No matching students found.
                </p>
              ) : (
                students.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="p-2.5 rounded-xl flex items-center justify-between gap-3 cursor-pointer border"
                      style={{
                        backgroundColor: checked
                          ? "var(--accent-soft)"
                          : "var(--surface-elevated)",
                        borderColor: checked
                          ? "var(--accent-border)"
                          : "var(--border)",
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar name={s.full_name} src={s.avatar_url} size="xs" />
                        <div>
                          <div className="text-xs font-semibold">{s.full_name}</div>
                          <div
                            className="text-[11px]"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            @{s.username}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(s.id)
                              ? prev.filter((id) => id !== s.id)
                              : [...prev, s.id]
                          )
                        }
                      />
                    </label>
                  );
                })
              )}
            </div>

            <button
              type="submit"
              disabled={selectedIds.length === 0}
              className="cc-btn-accent w-full py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {selectedIds.length > 1 ? "Create Group Chat" : "Open Direct Message"}
            </button>
          </form>
        </div>
      )}
      {lightboxOpen && (
        <MediaLightbox
          items={lightboxItems}
          initialIndex={0}
          onClose={() => setLightboxOpen(false)}
        />
      )}
      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => stageChatMediaFile(file, "image")}
      />
    </Layout>
  );
}
