import React from "react";

export function HomeNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-home ${className}`}
      style={style}
      aria-hidden="true"
    >
      <path className="cc-home-roof" d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5" />
      <path className="cc-home-door" d="M9.5 21v-6a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v6" />
    </svg>
  );
}

export function CompassNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-compass ${className}`}
      style={style}
      aria-hidden="true"
    >
      <circle className="cc-compass-ring" cx="12" cy="12" r="9.5" />
      <polygon className="cc-compass-needle" points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

export function SearchNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-search ${className}`}
      style={style}
      aria-hidden="true"
    >
      <circle className="cc-search-lens" cx="11" cy="11" r="7.5" />
      <path className="cc-search-handle" d="M20 20l-3.8-3.8" />
    </svg>
  );
}

export function ChatNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-chat ${className}`}
      style={style}
      aria-hidden="true"
    >
      <path
        className="cc-chat-bubble"
        d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
      />
      <circle className="cc-chat-dot cc-chat-dot-1" cx="8.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <circle className="cc-chat-dot cc-chat-dot-2" cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
      <circle className="cc-chat-dot cc-chat-dot-3" cx="15.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function UsersNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-users ${className}`}
      style={style}
      aria-hidden="true"
    >
      <g className="cc-users-primary">
        <circle cx="9" cy="7.5" r="3.2" />
        <path d="M3 19.5v-1.2A4.8 4.8 0 0 1 7.8 13.5h2.4a4.8 4.8 0 0 1 4.8 4.8v1.2" />
      </g>
      <g className="cc-users-secondary">
        <path d="M16.5 4.8a3 3 0 0 1 0 5.4" />
        <path d="M18 14a4.2 4.2 0 0 1 3 4v1.5" />
      </g>
    </svg>
  );
}

export function AwardNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-award ${className}`}
      style={style}
      aria-hidden="true"
    >
      <circle className="cc-award-medal" cx="12" cy="8.5" r="5.5" />
      <path className="cc-award-ribbon-l" d="M8.5 13.2L7 21l5-2.6" />
      <path className="cc-award-ribbon-r" d="M15.5 13.2L17 21l-5-2.6" />
    </svg>
  );
}

export function UserNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-user ${className}`}
      style={style}
      aria-hidden="true"
    >
      <circle className="cc-user-head" cx="12" cy="7.5" r="3.8" />
      <path className="cc-user-body" d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

export function GearNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-gear ${className}`}
      style={style}
      aria-hidden="true"
    >
      <path
        className="cc-gear-teeth"
        d="M12 2v2.2M12 19.8V22M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2 12h2.2M19.8 12H22M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"
      />
      <circle className="cc-gear-teeth" cx="12" cy="12" r="6" />
      <circle className="cc-gear-core" cx="12" cy="12" r="2.2" />
    </svg>
  );
}

export function ShieldNavIcon({ size = 17, className = "", style }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cc-icon-shield ${className}`}
      style={style}
      aria-hidden="true"
    >
      <path className="cc-shield-body" d="M12 2.5l7.5 3.2v5.8c0 5-3.2 8.7-7.5 10-4.3-1.3-7.5-5-7.5-10V5.7L12 2.5z" />
      <path className="cc-shield-tick" d="M9 12l2 2 4-4" />
    </svg>
  );
}
