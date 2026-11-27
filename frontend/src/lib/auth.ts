/**
 * Authenticated server action: exchanges the Clerk session token for a bearer
 * token that is forwarded as Authorization: Bearer <token> to the FastAPI backend.
 * Call this inside any Server Component or Server Action that needs to hit the API.
 */
import { auth } from "@clerk/nextjs/server";

export async function getBackendToken(): Promise<string> {
  const { getToken } = await auth();
  const token = await getToken();
  if (!token) throw new Error("No Clerk session token available.");
  return token;
}
