"use client";

/**
 * Hook for client components to retrieve a fresh Clerk session token before
 * opening the authenticated WebSocket connection to the FastAPI backend.
 *
 * Usage:
 *   const { getToken } = useClerkToken();
 *   const token = await getToken();
 *   const ws = new WebSocket(`${WS_URL}/ws/user-stream?token=${token}`);
 */
import { useAuth } from "@clerk/nextjs";

export function useClerkToken() {
  const { getToken, isSignedIn, userId } = useAuth();

  const getFreshToken = async (): Promise<string | null> => {
    if (!isSignedIn) return null;
    return getToken();
  };

  return { getToken: getFreshToken, isSignedIn, userId };
}
