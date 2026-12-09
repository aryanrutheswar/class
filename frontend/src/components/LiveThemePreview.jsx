import React, { useState } from "react";
import { Award, Bell, Heart, MessageSquare, Sparkles, UserPlus } from "lucide-react";
import { buildAccentTokens, resolveThemeMode } from "../utils/theme";
import ApolloLogo from "./ApolloLogo";
import Avatar from "./Avatar";

export default function LiveThemePreview({
  accentColor,
  themeMode,
  studentName = "Your Name",
  studentHandle = "username",
  studentMajor = "Student Profile",
}) {
  const [liked, setLiked] = useState(true);
  const resolved = resolveThemeMode(themeMode);
  const tokens = buildAccentTokens(accentColor, resolved);

  const surfaceVars =
    resolved === "dark"
      ? {
          "--background": "#000000",
          "--surface": "#111111",
          "--surface-elevated": "#18181B",
          "--border": "#27272A",
          "--text-primary": "#FFFFFF",
          "--text-secondary": "#A1A1AA",
        }
      : {
          "--background": "#F6F6F7",
          "--surface": "#FFFFFF",
          "--surface-elevated": "#F4F4F5",
          "--border": "#E4E4E7",
          "--text-primary": "#09090B",
          "--text-secondary": "#52525B",
        };

  const scopedStyle = {
    ...surfaceVars,
    "--accent-color": tokens.accentColor,
    "--accent-fg": tokens.accentFg,
    "--accent-ink": tokens.accentInk,
    "--accent-soft": tokens.accentSoft,
    "--accent-border": tokens.accentBorder,
    backgroundColor: "var(--background)",
    color: "var(--text-primary)",
    borderColor: "var(--border)",
  };

  return (
    <div
      className="rounded-2xl border overflow-hidden theme-transition shadow-lg"
      style={scopedStyle}
    >
      {/* Preview Navigation Bar */}
      <div
        className="cc-pop-front px-4 py-3 border-b flex items-center justify-between gap-3 theme-transition"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <ApolloLogo className="h-7" />
        </div>

        <div className="hidden sm:flex items-center gap-3 text-xs font-medium">
          <span
            className="px-2.5 py-1 rounded-full"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
            }}
          >
            Feed
          </span>
          <span style={{ color: "var(--text-secondary)" }}>Messages</span>
          <span style={{ color: "var(--text-secondary)" }}>Students</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center relative"
            style={{ backgroundColor: "var(--surface-elevated)" }}
          >
            <Bell size={13} style={{ color: "var(--text-secondary)" }} />
            <span
              className="w-1.5 h-1.5 rounded-full absolute top-1.5 right-1.5"
              style={{ backgroundColor: "var(--accent-color)" }}
            />
          </span>
          <Avatar name={studentName} size="xs" highlight />
        </div>
      </div>

      {/* Preview Body */}
      <div className="p-4 space-y-3.5">
        {/* Student Profile Card */}
        <div
          className="cc-pop-front rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 theme-transition"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={studentName} size="md" highlight />
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate">{studentName}</div>
              <div
                className="text-xs truncate"
                style={{ color: "var(--text-secondary)" }}
              >
                @{studentHandle} • {studentMajor}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: "var(--accent-color)",
              color: "var(--accent-fg)",
            }}
          >
            <UserPlus size={13} />
            Connect
          </button>
        </div>

        {/* Achievement Post */}
        <div
          className="cc-pop-front rounded-xl p-4 border space-y-3 theme-transition"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
                border: "1px solid var(--accent-border)",
              }}
            >
              <Award size={11} />
              Achievement
            </span>
            <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
              Just now
            </span>
          </div>

          <div>
            <h4 className="font-display font-bold text-sm mb-1">
              Your achievement title
            </h4>
            <p
              className="text-xs leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              Preview how your posts, profile card, and accent controls look with
              your selected theme.
            </p>
          </div>

          <div
            className="pt-2.5 border-t flex items-center justify-between gap-2"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLiked((v) => !v)}
                className="px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all"
                style={{
                  backgroundColor: liked
                    ? "var(--accent-soft)"
                    : "var(--surface-elevated)",
                  color: liked ? "var(--accent-ink)" : "var(--text-secondary)",
                  border: liked
                    ? "1px solid var(--accent-border)"
                    : "1px solid transparent",
                }}
              >
                <Heart size={13} fill={liked ? "currentColor" : "none"} />
                {liked ? 1 : 0}
              </button>
              <span
                className="px-2.5 py-1 rounded-lg text-xs flex items-center gap-1.5"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  color: "var(--text-secondary)",
                }}
              >
                <MessageSquare size={13} />
                0
              </span>
            </div>

            <button
              type="button"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: "var(--accent-color)",
                color: "var(--accent-fg)",
              }}
            >
              <Sparkles size={12} />
              Share Milestone
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
