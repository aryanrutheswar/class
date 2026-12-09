import React from "react";

export default function ApolloLogo({
  variant = "banner",
  className = "",
}) {
  if (variant === "icon") {
    return (
      <img
        src="/apollo-logo.jpg"
        alt="The Apollo University"
        className={`h-9 w-9 rounded-xl object-cover bg-white p-0.5 border shrink-0 ${className}`}
        style={{ borderColor: "var(--border)" }}
      />
    );
  }

  return (
    <img
      src="/apollo-logo.jpg"
      alt="The Apollo University"
      className={`h-10 w-auto rounded-xl object-contain bg-white px-2.5 py-1 border shrink-0 ${className}`}
      style={{ borderColor: "var(--border)" }}
    />
  );
}
