import assert from "node:assert/strict";
import { test } from "node:test";
import {
  notifyAvatarUpdate,
  resolveAvatar,
  subscribeToAvatarUpdates,
  updateMessageAvatars,
  updateUserAvatars,
} from "../src/utils/avatarUpdates.ts";

class FakeBroadcastChannel {
  static channels = new Set<FakeBroadcastChannel>();
  private listeners = new Set<(event: MessageEvent<unknown>) => void>();

  constructor() {
    FakeBroadcastChannel.channels.add(this);
  }

  addEventListener(
    _type: string,
    listener: (event: MessageEvent<unknown>) => void,
  ) {
    this.listeners.add(listener);
  }

  removeEventListener(
    _type: string,
    listener: (event: MessageEvent<unknown>) => void,
  ) {
    this.listeners.delete(listener);
  }

  postMessage(data: unknown) {
    for (const channel of FakeBroadcastChannel.channels) {
      if (channel === this) continue;
      for (const listener of channel.listeners) {
        listener({ data } as MessageEvent<unknown>);
      }
    }
  }

  close() {
    FakeBroadcastChannel.channels.delete(this);
  }
}

test("avatar updates replace message and participant copies by UID", () => {
  const update = { uid: "user-1", avatar: "https://cdn.example/new.png" };
  const messages = [
    { senderUid: "user-1", senderAvatar: "https://cdn.example/old.png" },
    { senderUid: "user-2", senderAvatar: "avatar-2" },
    { senderUid: null, senderAvatar: null },
  ];
  const participants = [
    { uid: "user-1", avatar: "https://cdn.example/old.png" },
    { uid: "user-2", avatar: "avatar-2" },
  ];

  assert.deepEqual(updateMessageAvatars(messages, update), [
    { senderUid: "user-1", senderAvatar: update.avatar },
    messages[1],
    messages[2],
  ]);
  assert.deepEqual(updateUserAvatars(participants, update), [
    { uid: "user-1", avatar: update.avatar },
    participants[1],
  ]);
  assert.equal(resolveAvatar("user-1", new Map([["user-1", update.avatar]]), "old"), update.avatar);
  assert.equal(resolveAvatar("unknown", new Map(), null), null);
});

test("avatar update relay returns the authenticated room handler ACK", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "BroadcastChannel",
  );
  Object.defineProperty(globalThis, "BroadcastChannel", {
    configurable: true,
    value: FakeBroadcastChannel,
  });

  const expected = {
    uid: "user-1",
    avatar: "https://cdn.example/new.png",
  };
  let received: typeof expected | undefined;
  const unsubscribe = subscribeToAvatarUpdates(async (update) => {
    received = update;
    return {
      ok: false,
      code: "SOCKET_NOT_READY",
      message: "No active room",
    };
  });

  try {
    const response = await notifyAvatarUpdate(expected);
    assert.deepEqual(received, expected);
    assert.deepEqual(response, {
      ok: false,
      code: "SOCKET_NOT_READY",
      message: "No active room",
    });
  } finally {
    unsubscribe();
    if (descriptor) {
      Object.defineProperty(globalThis, "BroadcastChannel", descriptor);
    } else {
      Reflect.deleteProperty(globalThis, "BroadcastChannel");
    }
  }
});
