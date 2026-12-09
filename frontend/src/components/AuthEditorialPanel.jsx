import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import ApolloLogo from "./ApolloLogo";
import { prefersReducedMotion } from "../utils/theme";

export default function AuthEditorialPanel({ mode = "login" }) {
  const rootRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion() || !rootRef.current) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      tl.fromTo(
        ".auth-hero-tag",
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.7 }
      )
        .fromTo(
          ".auth-hero-line",
          { y: 42, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.9, stagger: 0.14 },
          "-=0.45"
        )
        .fromTo(
          ".auth-hero-sub",
          { y: 20, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75 },
          "-=0.5"
        )
        .fromTo(
          ".auth-hero-stat",
          { y: 16, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.65, stagger: 0.1 },
          "-=0.45"
        );
    }, rootRef);
    return () => ctx.revert();
  }, []);

  return (
    <div
      ref={rootRef}
      className="cc-pop-front hidden lg:flex flex-col justify-between p-10 rounded-3xl border min-h-[540px] relative overflow-hidden theme-transition"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Subtle monochrome grid accent */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--text-primary) 1px, transparent 1px), linear-gradient(to bottom, var(--text-primary) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-4">
        <ApolloLogo className="h-11" />
        <span className="cc-label-line auth-hero-tag">ClassConnect</span>
      </div>

      <div className="relative z-10 space-y-5 my-auto py-8">
        <h2 className="font-display font-extrabold text-4xl xl:text-5xl leading-[1.06] tracking-tight">
          <span className="block auth-hero-line">
            {mode === "register" ? "Craft your campus" : "Where student"}
          </span>
          <span className="block auth-hero-line">
            {mode === "register" ? (
              <>
                story <em className="cc-editorial-em">together.</em>
              </>
            ) : (
              <>
                ambition <em className="cc-editorial-em">connects.</em>
              </>
            )}
          </span>
        </h2>
        <p
          className="text-sm leading-relaxed max-w-md auth-hero-sub"
          style={{ color: "var(--text-secondary)" }}
        >
          Share verified milestones, collaborate in real-time study rooms, and
          connect across your university network.
        </p>
      </div>

      <div
        className="relative z-10 pt-6 border-t grid grid-cols-3 gap-4"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="auth-hero-stat">
          <div className="font-display font-bold text-lg">Live</div>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            WebSocket Chat
          </div>
        </div>
        <div className="auth-hero-stat">
          <div className="font-display font-bold text-lg">Verified</div>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Campus Network
          </div>
        </div>
        <div className="auth-hero-stat">
          <div className="font-display font-bold text-lg">MySQL</div>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Synced Profiles
          </div>
        </div>
      </div>
    </div>
  );
}
