import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  Search,
  Send,
  Smile,
  Square,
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

function VoiceBubble({ message, isMine }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play().catch(() => {});
      setPlaying(true);
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[190px]">
      {message.audio_data && (
        <audio
          ref={audioRef}
          src={message.audio_data}
          onEnded={() => setPlaying(false)}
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
        {[40, 75, 55, 90, 45, 80, 60, 95, 50, 70].map((h, idx) => (
          <span
            key={idx}
            className="flex-1 rounded-full opacity-80"
            style={{
              height: `${h}%`,
              backgroundColor: isMine ? "var(--accent-fg)" : "var(--accent-ink)",
            }}
          />
        ))}
      </div>
      <span className="text-[11px] font-mono opacity-80">
        {message.voice_duration_sec ? `${message.voice_duration_sec}s` : "Voice"}
      </span>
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

const MessageItem = React.memo(function MessageItem({
  m,
  isMine,
  isGroup,
  onOpenImage,
  onRetry,
}) {
  const isSending = m._status === "sending";
  const isFailed = m._status === "failed";
  const parsedDate = parseUtcDate(m.created_at);
  const timeLabel = parsedDate
    ? parsedDate.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

  return (
    <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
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
            {m.message_type === "voice" ? (
              <VoiceBubble message={m} isMine={isMine} />
            ) : (
              <div className="space-y-2">
                {Array.isArray(m.media) && m.media.length > 0 && (
                  <div className="space-y-2">
                    {m.media.map((asset) =>
                      asset.media_type === "image" ? (
                        <div key={asset.id} className="relative group">
                          <img
                            src={withMediaToken(asset.url)}
                            alt={asset.original_filename}
                            onClick={() => onOpenImage(asset)}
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
                      ) : (
                        <div key={asset.id} className="space-y-1">
                          <video
                            src={withMediaToken(asset.url)}
                            controls
                            muted
                            playsInline
                            preload="metadata"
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
                      )
                    )}
                  </div>
                )}
                {m.content && (
                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                    {m.content}
                  </p>
                )}
              </div>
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
              {isMine && !isSending && !isFailed && m.id > 0 && (
                <span className="inline-flex items-center" title="Sent">
                  <CheckCheck size={12} />
                </span>
              )}
            </div>
          </div>
        </div>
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
  const [typingUsers, setTypingUsers] = useState({});
  const [showNewModal, setShowNewModal] = useState(false);
  const [students, setStudents] = useState([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [recording, setRecording] = useState(false);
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
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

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

  useEffect(() => {
    loadConversations();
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
    loadActiveMessages(activeId);
  }, [activeId, loadActiveMessages]);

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
    return other ? other.full_name : "Direct Message";
  };

  const dispatchTextMessage = async (convId, content, existingTempId = null) => {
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
        body: JSON.stringify({ content, message_type: "text" }),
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

    setText("");
    await dispatchTextMessage(activeId, content);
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

  const startVoiceRecording = async () => {
    setVoiceError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(timerRef.current);
        const duration = Math.max(1, recordSeconds);
        setRecordSeconds(0);
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onloadend = async () => {
          if (!activeIdRef.current) return;
          forceScrollRef.current = true;
          const created = await apiFetch(
            `/api/conversations/${activeIdRef.current}/messages`,
            {
              method: "POST",
              body: JSON.stringify({
                content: "Voice message",
                message_type: "voice",
                voice_duration_sec: duration,
                audio_data: reader.result,
              }),
            }
          );
          setMessages((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [...prev, created]
          );
          updateConversationPreview(created);
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setVoiceError("Microphone permission denied or unavailable.");
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recording) {
      recorderRef.current.stop();
      setRecording(false);
    }
  };

  const getConversationAvatar = useCallback(
    (conv) => {
      if (!conv || conv.is_group) return "";
      const other = conv.members.find((m) => m.id !== user?.id);
      return other?.avatar_url || "";
    },
    [user?.id]
  );

  const getConversationHandle = useCallback(
    (conv) => {
      if (!conv || conv.is_group) return "";
      const other = conv.members.find((m) => m.id !== user?.id);
      return other?.username ? `@${other.username}` : "";
    },
    [user?.id]
  );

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
                      ) : (
                        <span>{getConversationHandle(activeConversation)}</span>
                      )}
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
                  className="px-3 py-2 border-t flex items-center gap-2 overflow-x-auto no-scrollbar"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--surface-elevated)",
                  }}
                >
                  {["👍", "❤️", "🎉", "🔥", "👏", "😂", "🙌", "✨", "🎓", "💯"].map(
                    (emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          handleTyping(`${text}${emoji}`);
                          setShowEmojiBar(false);
                        }}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-lg hover:scale-110 transition-transform cursor-pointer shrink-0"
                      >
                        {emoji}
                      </button>
                    )
                  )}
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
                    onClick={startVoiceRecording}
                    className="p-2.5 rounded-xl border cursor-pointer shrink-0 transition-colors"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--accent-ink)",
                    }}
                    title="Record voice message"
                    aria-label="Record voice message"
                  >
                    <Mic size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 bg-rose-500 text-white"
                  >
                    <Square size={12} fill="currentColor" />
                    <span>{recordSeconds}s</span>
                  </button>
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
