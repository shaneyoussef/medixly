/**
 * Preview transport for a browser that is not connected to Supabase.
 *
 * Two tabs in the same browser exchange public keys and sealed envelopes
 * through BroadcastChannel. Private keys stay in each tab's device store.
 * Nothing here is delivered to a real pharmacy, and a reload drops the
 * envelopes — only the live database keeps them.
 */

export const DEMO_CONVERSATION_ID = "demo";
export const DEMO_PATIENT_ID = "demo-patient";
export const DEMO_PHARMACY_ID = "demo-pharmacy";

const CHANNEL = "medixly-e2e-demo";

export interface DemoKeyAnnouncement {
  readonly userId: string;
  readonly publicKey: string;
  readonly displayName: string;
}

export interface DemoMessage {
  readonly id: string;
  readonly at: number;
  readonly senderId: string;
  readonly senderPublicKey: string;
  readonly envelope: string;
  readonly authorLabel: string | null;
}

type Wire =
  | { type: "hello"; key: DemoKeyAnnouncement }
  | { type: "sync"; keys: readonly DemoKeyAnnouncement[]; messages: readonly DemoMessage[] };

const keys = new Map<string, DemoKeyAnnouncement>();
const messages: DemoMessage[] = [];
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function ingestKeys(incoming: readonly DemoKeyAnnouncement[]): void {
  let changed = false;
  for (const key of incoming) {
    if (!key?.userId || !key.publicKey) continue;
    const previous = keys.get(key.userId);
    if (previous?.publicKey === key.publicKey && previous.displayName === key.displayName) continue;
    keys.set(key.userId, key);
    changed = true;
  }
  if (changed) emit();
}

function ingestMessages(incoming: readonly DemoMessage[]): void {
  let changed = false;
  for (const message of incoming) {
    if (!message?.id || messages.some((existing) => existing.id === message.id)) continue;
    messages.push(message);
    changed = true;
  }
  if (changed) {
    messages.sort((a, b) => a.at - b.at);
    emit();
  }
}

function broadcast(wire: Wire): void {
  ensureChannel();
  channel?.postMessage(wire);
}

function broadcastSync(): void {
  broadcast({ type: "sync", keys: [...keys.values()], messages: [...messages] });
}

function ensureChannel(): void {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<Wire>) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.type === "hello") {
      ingestKeys([data.key]);
      broadcastSync();
      return;
    }
    if (data.type === "sync") {
      ingestKeys(data.keys);
      ingestMessages(data.messages);
    }
  };
}

export function announceDemoKey(key: DemoKeyAnnouncement): void {
  ensureChannel();
  const previous = keys.get(key.userId);
  keys.set(key.userId, key);
  if (!previous || previous.publicKey !== key.publicKey) emit();
  broadcast({ type: "hello", key });
}

export function publishDemoMessage(message: DemoMessage): void {
  ensureChannel();
  if (!messages.some((existing) => existing.id === message.id)) {
    messages.push(message);
    messages.sort((a, b) => a.at - b.at);
    emit();
  }
  broadcastSync();
}

export function demoKeys(): readonly DemoKeyAnnouncement[] {
  return [...keys.values()];
}

export function demoMessages(): readonly DemoMessage[] {
  return [...messages];
}

export function subscribeDemoBus(listener: () => void): () => void {
  ensureChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetDemoBus(): void {
  keys.clear();
  messages.length = 0;
  listeners.clear();
  channel?.close();
  channel = null;
}
