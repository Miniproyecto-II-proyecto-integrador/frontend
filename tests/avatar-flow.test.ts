import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AvatarSaveError, saveAvatar } from '../src/utils/avatarFlow.ts';
import { MAX_AVATAR_SIZE, validateAvatarFile } from '../src/utils/avatarPolicy.ts';

const file = { type: 'image/png', size: 512 } as File;
const upload = { url: 'https://storage.example/avatars/user/photo.png', operationId: 'operation' };

test('accepts supported image types through the 5 MB limit', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(validateAvatarFile({ type, size: MAX_AVATAR_SIZE }), null);
  }
});

test('rejects unsupported, empty, and oversized files with clear errors', () => {
  assert.match(validateAvatarFile({ type: 'image/gif', size: 1 }) ?? '', /JPG, PNG o WebP/);
  assert.match(validateAvatarFile({ type: 'image/png', size: 0 }) ?? '', /vacío/);
  assert.match(validateAvatarFile({ type: 'image/png', size: MAX_AVATAR_SIZE + 1 }) ?? '', /5 MB/);
});

test('patches only the avatar and deletes the previous image after the patch succeeds', async () => {
  const calls: string[] = [];
  const result = await saveAvatar(file, 'user', 'https://old-avatar', {
    currentUid: () => 'user',
    upload: async () => {
      calls.push('upload');
      return upload;
    },
    patchAvatar: async (body) => {
      calls.push(`patch:${JSON.stringify(body)}`);
      return { uid: 'user', avatar: body.avatar };
    },
    deleteUploaded: async () => { calls.push('delete-new'); },
    deletePrevious: async () => { calls.push('delete-old'); },
  });

  assert.deepEqual(calls, [
    'upload',
    `patch:${JSON.stringify({ avatar: upload.url })}`,
    'delete-old',
  ]);
  assert.deepEqual(result.profile, { uid: 'user', avatar: upload.url });
  assert.equal(result.previousAvatarCleanupFailed, false);
});

test('preserves the previous avatar and cleans up the new upload when the profile patch fails', async () => {
  const calls: string[] = [];
  await assert.rejects(
    saveAvatar(file, 'user', 'https://old-avatar', {
      currentUid: () => 'user',
      upload: async () => upload,
      patchAvatar: async () => {
        calls.push('patch');
        throw new Error('API unavailable');
      },
      deleteUploaded: async () => { calls.push('delete-new'); },
      deletePrevious: async () => { calls.push('delete-old'); },
    }),
    (error: unknown) => error instanceof AvatarSaveError && !error.cleanupFailed,
  );
  assert.deepEqual(calls, ['patch', 'delete-new']);
});

test('does not delete an upload after the authenticated user changes', async () => {
  let currentUid = 'user';
  const calls: string[] = [];
  await assert.rejects(
    saveAvatar(file, 'user', 'https://old-avatar', {
      currentUid: () => currentUid,
      upload: async () => {
        currentUid = 'another-user';
        return upload;
      },
      patchAvatar: async () => { calls.push('patch'); return {}; },
      deleteUploaded: async () => { calls.push('delete-new'); },
      deletePrevious: async () => { calls.push('delete-old'); },
    }),
    (error: unknown) => error instanceof AvatarSaveError && error.cleanupFailed,
  );
  assert.deepEqual(calls, []);
});
