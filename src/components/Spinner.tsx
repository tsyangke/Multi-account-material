"use client";

export default function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block w-3 h-3 border-2 border-bd border-t-ac rounded-full ${className}`}
      style={{ animation: "spin .5s linear infinite" }}
    />
  );
}
