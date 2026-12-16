"use client";

import { createContext, useContext } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/config";

/** Who is using the chat, for cards that must know before sending. */
export interface ChatViewer {
  readonly userId: string | null;
  readonly isGuest: boolean;
}

export const ChatViewerContext = createContext<ChatViewer>({ userId: null, isGuest: false });

export function useChatViewer(): ChatViewer {
  return useContext(ChatViewerContext);
}

/**
 * Whether sending now needs a trip to the sign-in page. Never in the demo
 * (nothing to sign in to). A guest can send most things; some, like a vaccine
 * booking, need a real account.
 */
export function needsSignIn(viewer: ChatViewer, accountRequired = false): boolean {
  if (!isSupabaseConfigured()) return false;
  return viewer.userId === null || (accountRequired && viewer.isGuest);
}
