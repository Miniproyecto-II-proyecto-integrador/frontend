import type { RespuestaAck } from "../types/webrtc";

export type AvatarUpdate = { uid: string; avatar: string };
export type MessageWithAvatar = {
  senderUid: string | null;
  senderAvatar?: string | null;
};
export type UserWithAvatar = { uid: string; avatar?: string | null };

type AvatarUpdateRequest = AvatarUpdate & {
  type: "avatar:update-request";
  requestId: string;
};
type AvatarUpdateResult = {
  type: "avatar:update-result";
  requestId: string;
  response: RespuestaAck;
};

const CHANNEL_NAME = "study-room:avatar-updates";
const ACK_TIMEOUT_MS = 6000;

function isAvatarUpdateRequest(value: unknown): value is AvatarUpdateRequest {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message.type === "avatar:update-request" &&
    typeof message.requestId === "string" &&
    typeof message.uid === "string" &&
    message.uid.length > 0 &&
    typeof message.avatar === "string" &&
    message.avatar.length > 0 &&
    message.avatar.length <= 2048
  );
}

function noActiveRoom(): RespuestaAck {
  return {
    ok: false,
    code: "NO_ACTIVE_ROOM",
    message:
      "El perfil se guardó, pero no se pudo notificar a una sala activa. El avatar se sincronizará al reconectar.",
  };
}

export function updateMessageAvatars<T extends MessageWithAvatar>(
  messages: T[],
  update: AvatarUpdate,
): T[] {
  return messages.map((message) =>
    message.senderUid === update.uid
      ? { ...message, senderAvatar: update.avatar }
      : message,
  );
}

export function updateUserAvatars<T extends UserWithAvatar>(
  users: T[],
  update: AvatarUpdate,
): T[] {
  return users.map((user) =>
    user.uid === update.uid ? { ...user, avatar: update.avatar } : user,
  );
}

export function resolveAvatar(
  uid: string,
  updates: ReadonlyMap<string, string>,
  fallback?: string | null,
): string | null {
  if (updates.has(uid)) return updates.get(uid) || null;
  return fallback?.trim() || null;
}

export function notifyAvatarUpdate(
  update: AvatarUpdate,
): Promise<RespuestaAck> {
  if (typeof BroadcastChannel === "undefined") {
    return Promise.resolve(noActiveRoom());
  }

  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return Promise.resolve(noActiveRoom());
  }

  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise((resolve) => {
    let firstFailure: RespuestaAck | undefined;
    const finish = (response: RespuestaAck) => {
      clearTimeout(timeout);
      channel.removeEventListener("message", receive);
      channel.close();
      resolve(response);
    };
    const receive = (event: MessageEvent<unknown>) => {
      if (typeof event.data !== "object" || event.data === null) return;
      const result = event.data as Partial<AvatarUpdateResult>;
      if (
        result.type !== "avatar:update-result" ||
        result.requestId !== requestId ||
        !result.response
      ) {
        return;
      }
      if (result.response.ok) {
        finish(result.response);
      } else {
        firstFailure ??= result.response;
      }
    };
    const timeout = setTimeout(
      () => finish(firstFailure ?? noActiveRoom()),
      ACK_TIMEOUT_MS,
    );

    channel.addEventListener("message", receive);
    try {
      channel.postMessage({
        type: "avatar:update-request",
        requestId,
        ...update,
      } satisfies AvatarUpdateRequest);
    } catch {
      finish(noActiveRoom());
    }
  });
}

export function subscribeToAvatarUpdates(
  onUpdate: (update: AvatarUpdate) => Promise<RespuestaAck>,
): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};

  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    return () => {};
  }

  const receive = (event: MessageEvent<unknown>) => {
    if (!isAvatarUpdateRequest(event.data)) return;
    const { requestId, uid, avatar } = event.data;
    const update = { uid, avatar };
    void Promise.resolve()
      .then(() => onUpdate(update))
      .then((response) => {
        const result: AvatarUpdateResult = {
          type: "avatar:update-result",
          requestId,
          response,
        };
        channel.postMessage(result);
      })
      .catch(() => {
        channel.postMessage({
          type: "avatar:update-result",
          requestId,
          response: {
            ok: false,
            code: "AVATAR_UPDATE_FAILED",
            message: "No se pudo notificar el avatar al servidor.",
          },
        } satisfies AvatarUpdateResult);
      });
  };
  channel.addEventListener("message", receive);
  return () => {
    channel.removeEventListener("message", receive);
    channel.close();
  };
}
