/**
 * Shared API & WebSocket configuration for Zyntra.
 *
 * Directs all client requests directly to the FastAPI backend (port 8000 by default)
 * instead of falling back to Next.js routes (port 3000).
 */
export const API_BASE_URL: string =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export const WS_BASE_URL: string =
  process.env.NEXT_PUBLIC_WS_URL || "ws://127.0.0.1:8000";
