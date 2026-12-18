/*
From Uiverse.io by OnlyCodeChannel - https://uiverse.io/OnlyCodeChannel/ugly-penguin-43
MIT License, Copyright (c) OnlyCodeChannel (Amine Saradouni)
*/
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { apiFetch } from "../utils/api";
import Avatar from "./Avatar";

export default function StudentSearchBar() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const list = await apiFetch(
          `/api/users?q=${encodeURIComponent(trimmed)}`
        );
        if (active) setResults(Array.isArray(list) ? list : []);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const normalizedQuery = query.trim().replace(/^@/, "").toLowerCase();
  const isExactMatch = (student) =>
    normalizedQuery.length > 0 &&
    (student.full_name.toLowerCase() === normalizedQuery ||
      student.username.toLowerCase() === normalizedQuery);

  const openProfile = (username) => {
    setOpen(false);
    setQuery("");
    navigate(`/profile/${username}`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    let list = results;
    if (list.length === 0) {
      try {
        list = await apiFetch(`/api/users?q=${encodeURIComponent(trimmed)}`);
      } catch {
        list = [];
      }
    }

    const exact = list.find(isExactMatch);
    if (exact) {
      openProfile(exact.username);
      return;
    }
    if (list.length === 1) {
      openProfile(list[0].username);
      return;
    }

    setOpen(false);
    navigate(`/explore?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div ref={wrapRef} className="relative flex-1 max-w-[260px]">
      <form onSubmit={handleSubmit} className="cc-uiverse-search-box">
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search students..."
          aria-label="Search"
          className="cc-uiverse-search-input"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
            }}
            aria-label="Clear search"
            className="absolute right-10 top-1/2 -translate-y-1/2 p-1 rounded-full cursor-pointer"
            style={{ color: "var(--text-muted)" }}
          >
            <X size={12} />
          </button>
        )}
        <button
          type="submit"
          aria-label="Submit search"
          className="cc-uiverse-search-button"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 29 29"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M23.7953 23.9182L19.0585 19.1814M19.0585 19.1814C19.8188 18.4211 20.4219 17.5185 20.8333 16.5251C21.2448 15.5318 21.4566 14.4671 21.4566 13.3919C21.4566 12.3167 21.2448 11.252 20.8333 10.2587C20.4219 9.2653 19.8188 8.36271 19.0585 7.60242C18.2982 6.84214 17.3956 6.23905 16.4022 5.82759C15.4089 5.41612 14.3442 5.20435 13.269 5.20435C12.1938 5.20435 11.1291 5.41612 10.1358 5.82759C9.1424 6.23905 8.23981 6.84214 7.47953 7.60242C5.94407 9.13789 5.08145 11.2204 5.08145 13.3919C5.08145 15.5634 5.94407 17.6459 7.47953 19.1814C9.01499 20.7168 11.0975 21.5794 13.269 21.5794C15.4405 21.5794 17.523 20.7168 19.0585 19.1814Z"
              stroke="white"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </form>

      {open && query.trim().length > 0 && (
        <div
          className="absolute left-0 right-0 mt-2 rounded-2xl border overflow-hidden z-50 shadow-2xl"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          {loading ? (
            <div
              className="p-3.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              Searching students...
            </div>
          ) : results.length === 0 ? (
            <div
              className="p-3.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              No student found for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <div className="divide-y max-h-80 overflow-y-auto" style={{ borderColor: "var(--border)" }}>
              {results.slice(0, 8).map((student) => {
                const exact = isExactMatch(student);
                return (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => openProfile(student.username)}
                    className="w-full p-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                    style={{
                      backgroundColor: exact
                        ? "var(--accent-soft)"
                        : "transparent",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={student.full_name} src={student.avatar_url} size="sm" highlight={exact} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold truncate">
                            {student.full_name}
                          </span>
                          {exact && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                              style={{
                                backgroundColor: "var(--accent-color)",
                                color: "var(--accent-fg)",
                              }}
                            >
                              Exact match
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] truncate"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          @{student.username}
                          {student.major ? ` • ${student.major}` : ""}
                        </div>
                      </div>
                    </div>
                    <ArrowRight
                      size={14}
                      className="shrink-0"
                      style={{ color: "var(--accent-ink)" }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
