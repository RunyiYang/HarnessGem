import assert from 'node:assert/strict';
import { readFile, unlink, rmdir } from 'node:fs/promises';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMediaTool } from './media.mjs';

test('native image and video calls return private media and meter each authenticated owner', async (t) => {
  const db = await MongoMemoryServer.create();
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.getUri());
  const origin = 'http://127.0.0.1:8766';
  process.env.GOOGLE_REVERSE_PROXY = origin;
  const imageUser = { id: new mongoose.Types.ObjectId().toString() };
  const videoUser = { id: new mongoose.Types.ObjectId().toString() };
  t.mock.method(globalThis, 'fetch', async (endpoint, options) => {
    assert.equal(new URL(endpoint).origin, origin);
    assert.deepEqual(Object.keys(options.headers).sort(), endpoint.endsWith('/interactions')
      ? ['Api-Revision', 'content-type'] : ['content-type']);
    assert.equal(options.redirect, 'error');
    assert(!options.body.includes(imageUser.id) && !options.body.includes(videoUser.id));
    if (endpoint.endsWith('/interactions')) {
      return Response.json({
        outputs: [{ type: 'video', mime_type: 'video/mp4', data: 'AAAAGGZ0eXBpc29t' }],
        usage: {
          total_input_tokens: 2,
          total_tokens: 202,
          output_tokens_by_modality: [{ modality: 'video', tokens: 199 }],
        },
      });
    }
    return Response.json({
      candidates: [
        { content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'aW1hZ2U=' } }] } },
      ],
      usageMetadata: {
        promptTokenCount: 2,
        totalTokenCount: 102,
        candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 90 }],
      },
    });
  });
  async function invoke(kind, account) {
    const media = createMediaTool(kind, account);
    return media.invoke({
      type: 'tool_call',
      name: media.name,
      id: 'test-' + kind,
      args: { prompt: 'fixture' },
    });
  }
  const [image, video] = await Promise.all([
    invoke('image', imageUser),
    invoke('video', videoUser),
  ]);
  assert.match(image.artifact.content[0].image_url.url, /^data:image\/png;base64,/);
  const [, clip] = video.content.match(/\]\((\/images\/[a-f0-9]+\/omni-[a-f0-9-]+\.mp4)\)/);
  assert(clip.includes(videoUser.id));
  const file = new URL('../client/public' + clip, import.meta.url);
  t.after(async () => {
    await unlink(file);
    await rmdir(new URL('.', file));
  });
  assert.equal((await readFile(file)).toString('ascii', 4, 8), 'ftyp');
  const events = await mongoose.connection.db.collection('insait_media_usage').find().toArray();
  assert.equal(events.length, 2);
  for (const row of events) {
    assert.equal(row.status, 'generated');
    assert(row.estimatedUsd > 0);
    assert.equal(String(row.user), row.kind === 'image' ? imageUser.id : videoUser.id);
  }
});
