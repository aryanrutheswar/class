import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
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
    <div ref={wrapRef} className="relative flex-1 max-w-md mx-2 sm:mx-4">
      <form onSubmit={handleSubmit} className="relative">
        <Search
          size={15}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: "var(--text-muted)" }}
        />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search..."
          aria-label="Search"
          className="cc-input w-full pl-9 pr-8 py-1.5 sm:py-2 text-xs sm:text-sm"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md cursor-pointer"
            style={{ color: "var(--text-muted)" }}
          >
            <X size={13} />
          </button>
        )}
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
