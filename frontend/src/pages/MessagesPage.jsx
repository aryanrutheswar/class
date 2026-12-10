import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Mic,
  Pause,
  Play,
  Plus,
  Send,
  Square,
  Users,
  X,
} from "lucide-react";
import Avatar from "../components/Avatar";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { apiFetch, getStoredToken } from "../utils/api";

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

export default function MessagesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(() => {
    const param = searchParams.get("conv");
    return param ? parseInt(param, 10) : null;
  });
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [typingUsers, setTypingUsers] = useState({});
  const [showNewModal, setShowNewModal] = useState(false);
  const [students, setStudents] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const [sendError, setSendError] = useState("");
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef(null);
  const endRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const loadConversations = useCallback(async () => {
    const list = await apiFetch("/api/conversations");
    setConversations(list);
    if (!activeIdRef.current && list.length > 0) {
      setActiveId(list[0].id);
    }
  }, []);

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

  const loadActiveMessages = useCallback(async (convId) => {
    if (!convId) {
      setMessages([]);
      return;
    }
    try {
      const list = await apiFetch(`/api/conversations/${convId}/messages`);
      if (activeIdRef.current === convId && Array.isArray(list)) {
        setMessages((prev) => {
          if (
            prev.length === list.length &&
            prev[prev.length - 1]?.id === list[list.length - 1]?.id
          ) {
            return prev;
          }
          return list;
        });
      }
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    loadActiveMessages(activeId);
  }, [activeId, loadActiveMessages]);

  // Polling fallback for serverless environments (e.g. Vercel) where WebSockets are not persistent
  useEffect(() => {
    const timer = setInterval(() => {
      loadConversations().catch(() => {});
      if (activeIdRef.current) {
        loadActiveMessages(activeIdRef.current);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [loadConversations, loadActiveMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // WebSocket connection
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${protocol}://${window.location.host}/ws/chat?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.event === "new_message" && data.message) {
          const msg = data.message;
          if (msg.conversation_id === activeIdRef.current) {
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
          }
          loadConversations();
        } else if (data.event === "typing" && data.conversation_id === activeIdRef.current) {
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

    return () => {
      setWsConnected(false);
      ws.close();
    };
  }, [loadConversations]);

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

  const handleSendText = async (e) => {
    e.preventDefault();
    if (!activeId || !text.trim() || sending) return;
    const content = text.trim();
    const tempId = -Date.now();
    const optimistic = {
      id: tempId,
      conversation_id: activeId,
      sender_id: user?.id,
      sender: user,
      content,
      message_type: "text",
      voice_duration_sec: null,
      audio_data: null,
      created_at: new Date().toISOString().replace("Z", ""),
    };
    setSendError("");
    setText("");
    setSending(true);
    setMessages((prev) => [...prev, optimistic]);
    try {
      const created = await apiFetch(`/api/conversations/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({ content, message_type: "text" }),
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        return withoutTemp.some((m) => m.id === created.id)
          ? withoutTemp
          : [...withoutTemp, created];
      });
      loadConversations();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setText(content);
      setSendError(err.message || "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleTyping = (val) => {
    setText(val);
    if (wsRef.current?.readyState === WebSocket.OPEN && activeId) {
      wsRef.current.send(
        JSON.stringify({ event: "typing", conversation_id: activeId })
      );
    }
  };

  const openNewChatModal = async () => {
    setShowNewModal(true);
    const list = await apiFetch("/api/users");
    setStudents(list.filter((s) => s.id !== user?.id));
  };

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
          loadConversations();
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

  return (
    <Layout showRightSidebar={false}>
      <div className="cc-card cc-no-pop overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-9.5rem)] min-h-[520px]">
        {/* Left: Conversation List */}
        <aside
          className="md:col-span-4 border-b md:border-b-0 md:border-r flex flex-col max-h-60 md:max-h-none"
          style={{ borderColor: "var(--border)" }}
        >
          <div
            className="p-4 border-b flex items-center justify-between"
            style={{ borderColor: "var(--border)" }}
          >
            <h1 className="font-display font-bold text-base">Messages</h1>
            <button
              type="button"
              onClick={openNewChatModal}
              className="cc-btn-accent px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} />
              <span>New Chat</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
                No conversations yet. Start a direct or group chat!
              </div>
            ) : (
              conversations.map((conv) => {
                const active = conv.id === activeId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setActiveId(conv.id);
                      setSearchParams({ conv: String(conv.id) });
                    }}
                    className="w-full p-3.5 text-left flex items-center gap-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-soft)"
                        : "transparent",
                      borderColor: "var(--border)",
                    }}
                  >
                    <Avatar
                      name={getConversationTitle(conv)}
                      size="sm"
                      highlight={active}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">
                          {getConversationTitle(conv)}
                        </span>
                        {conv.is_group && (
                          <Users
                            size={12}
                            style={{ color: "var(--accent-ink)" }}
                          />
                        )}
                      </div>
                      <p
                        className="text-xs truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {conv.last_message
                          ? conv.last_message.message_type === "voice"
                            ? "Voice message"
                            : conv.last_message.content
                          : `${conv.members.length} members`}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: Active Chat */}
        <section className="md:col-span-8 flex flex-col min-h-0">
          {!activeConversation ? (
            <div
              className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3"
              style={{ color: "var(--text-secondary)" }}
            >
              <p className="text-sm">Select a conversation or start a new chat.</p>
              <button
                type="button"
                onClick={openNewChatModal}
                className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Start Conversation
              </button>
            </div>
          ) : (
            <>
              <div
                className="p-4 border-b flex items-center justify-between"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    name={getConversationTitle(activeConversation)}
                    size="sm"
                    highlight
                  />
                  <div>
                    <div className="text-sm font-semibold">
                      {getConversationTitle(activeConversation)}
                    </div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {Object.keys(typingUsers).length > 0 ? (
                        <span style={{ color: "var(--accent-ink)" }}>
                          Typing...
                        </span>
                      ) : activeConversation.is_group ? (
                        `${activeConversation.members.length} participants • ${wsConnected ? "Live" : "Auto-sync"}`
                      ) : (
                        wsConnected ? "Real-time WebSocket chat" : "Auto-sync chat"
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div data-lenis-prevent className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  const isMine = m.sender_id === user?.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isMine ? "items-end" : "items-start"
                      }`}
                    >
                      {!isMine && activeConversation.is_group && (
                        <span
                          className="text-[11px] mb-1 px-1"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {m.sender.full_name}
                        </span>
                      )}
                      <div
                        className="max-w-[80%] sm:max-w-[70%] px-3.5 py-2.5 rounded-2xl text-sm"
                        style={{
                          backgroundColor: isMine
                            ? "var(--accent-color)"
                            : "var(--surface-elevated)",
                          color: isMine
                            ? "var(--accent-fg)"
                            : "var(--text-primary)",
                          border: isMine
                            ? "none"
                            : "1px solid var(--border)",
                        }}
                      >
                        {m.message_type === "voice" ? (
                          <VoiceBubble message={m} isMine={isMine} />
                        ) : (
                          <p className="whitespace-pre-wrap break-words">
                            {m.content}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {(voiceError || sendError) && (
                <div className="px-4 pb-1 text-xs text-rose-400">
                  {voiceError || sendError}
                </div>
              )}

              <form
                onSubmit={handleSendText}
                className="p-3.5 border-t flex items-center gap-2"
                style={{ borderColor: "var(--border)" }}
              >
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

                <input
                  type="text"
                  value={text}
                  onChange={(e) => handleTyping(e.target.value)}
                  placeholder="Write a message..."
                  className="cc-input flex-1 px-3.5 py-2.5 text-sm"
                />

                <button
                  type="submit"
                  disabled={!text.trim()}
                  className="cc-btn-accent px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send size={14} />
                  <span className="hidden sm:inline">Send</span>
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
              {students.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  No other verified students yet.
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
                        <Avatar name={s.full_name} size="xs" />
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
    </Layout>
  );
}
