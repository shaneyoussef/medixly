import { ChatShell } from "@/components/chat/ChatShell";
import { getViewer } from "@/lib/auth/session";
import { loadSavedDelivery } from "@/lib/profile/deliveryDetails";

// This page depends on who is signed in, so it must never be cached as a
// static page built before the session existed.
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  // Read on the server so the menu never briefly shows the wrong state.
  const viewer = await getViewer();
  const savedDelivery = viewer && !viewer.isGuest ? await loadSavedDelivery(viewer) : null;

  return (
    <ChatShell
      userId={viewer?.id ?? null}
      savedDelivery={savedDelivery}
      persistDelivery={viewer !== null && !viewer.isGuest}
      viewer={
        viewer && { isGuest: viewer.isGuest, displayName: viewer.fullName ?? viewer.phone ?? null }
      }
    />
  );
}
