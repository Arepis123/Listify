import { ImageResponse } from "next/og";

// iOS ignores SVG icons for the Home Screen, so render a PNG
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#2f7d4f" }}>
        <svg width="120" height="120" viewBox="0 0 64 64">
          <path d="M10 14h5l6 26h24l5-18H19" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="50" r="4" fill="#fff" />
          <circle cx="42" cy="50" r="4" fill="#fff" />
        </svg>
      </div>
    ),
    size,
  );
}
