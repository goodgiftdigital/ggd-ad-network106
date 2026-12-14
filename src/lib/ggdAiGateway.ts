import { supabase } from "@/integrations/supabase/client";

const GGD_AI_GATEWAY_URL =
  import.meta.env.VITE_GGD_AI_GATEWAY_URL ||
  "https://dpbhnvqnlgskcehuknpa.supabase.co/functions/v1/ggd-ai";

const GGD_AI_GATEWAY_PUBLIC_KEY =
  import.meta.env.VITE_GGD_AI_GATEWAY_PUBLISHABLE_KEY ||
  "sb_publishable_VfRL2yM6BhArghnOAJ6D7g_0oLUxgwj";

export interface GgdAiGatewayResult<T> {
  data: T;
  totalMs: number;
  requestMs: number;
}

export async function callGgdAiGateway<T>(
  payload: Record<string, unknown>,
  options: { signal?: AbortSignal } = {},
): Promise<GgdAiGatewayResult<T>> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;

  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("Please sign in again to use GGD AI.");

  const startedAt = Date.now();
  const response = await fetch(GGD_AI_GATEWAY_URL, {
    method: "POST",
    signal: options.signal,
    headers: {
      "Content-Type": "application/json",
      apikey: GGD_AI_GATEWAY_PUBLIC_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const requestMs = Date.now() - startedAt;
  const result = await response.json().catch(() => null);

  if (!response.ok || result?.ok === false) {
    throw new Error(result?.error || `GGD AI request failed (${response.status}).`);
  }

  return {
    data: result as T,
    requestMs,
    totalMs: Date.now() - startedAt,
  };
}
