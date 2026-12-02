import { GoogleGenAI } from '@google/genai';
import type { GenieKeyInput, WorldSetupPayload } from './worldLogic';

export interface GenieWorldSessionHandle {
  sendKey: (action: 'key_down' | 'key_up', input: GenieKeyInput) => Promise<void>;
  steerWorld: (text: string) => Promise<boolean>;
  stop: () => Promise<void>;
}

export async function requestGenieEphemeralSession(): Promise<{
  interactionId: string;
  authToken: string;
}> {
  const response = await fetch('/api/genie/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });

  const data = (await response.json().catch(() => ({}))) as {
    interactionId?: string;
    authToken?: string;
    error?: string;
  };

  if (!response.ok || !data.interactionId || !data.authToken) {
    throw new Error(
      data.error || `Failed to create live world session (HTTP ${response.status}).`,
    );
  }

  return {
    interactionId: data.interactionId,
    authToken: data.authToken,
  };
}

export async function startGenieWorld(params: {
  videoEl: HTMLVideoElement;
  interactionId: string;
  authToken: string;
  worldSetup: WorldSetupPayload;
  onError: (message: string) => void;
  onEnded: () => void;
}): Promise<GenieWorldSessionHandle> {
  const { videoEl, interactionId, authToken, worldSetup, onError, onEnded } = params;

  const clientAi = new GoogleGenAI({
    apiKey: authToken,
    apiVersion: 'v1beta',
  });

  const session = await clientAi.interactions.connect(interactionId, {
    transport: 'webrtc',
  });

  session.transport.setVideoElement(videoEl);

  let closed = false;
  let stopPromise: Promise<void> | null = null;

  const ended = (async () => {
    try {
      for await (const event of session.receive()) {
        if (event.event_type === 'error') {
          onError(event.error?.message ?? 'Live world stream encountered an error.');
        } else if (event.event_type === 'interaction.completed') {
          closed = true;
          onEnded();
        }
      }
    } catch (err) {
      if (!closed) {
        onError(err instanceof Error ? err.message : String(err));
      }
    }
  })();

  await session.send(worldSetup as Parameters<typeof session.send>[0]);

  const sendKey = async (action: 'key_down' | 'key_up', input: GenieKeyInput) => {
    if (closed) return;
    try {
      await session.send({
        event_type: 'user_action',
        action,
        input,
      });
    } catch {
      // Ignore send errors during teardown
    }
  };

  let cooldownUntil = 0;
  const steerWorld = async (text: string): Promise<boolean> => {
    const trimmed = text.trim();
    if (!trimmed || closed || Date.now() < cooldownUntil) {
      return false;
    }
    cooldownUntil = Date.now() + 2000;
    for (let i = 0; i < 10; i++) {
      if (closed) break;
      try {
        await session.send(trimmed);
      } catch {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return true;
  };

  const stop = async () => {
    if (stopPromise) return stopPromise;
    stopPromise = (async () => {
      closed = true;
      try {
        await session.complete();
        await ended;
      } catch {
        session.detach();
      }
    })();
    return stopPromise;
  };

  return {
    sendKey,
    steerWorld,
    stop,
  };
}
