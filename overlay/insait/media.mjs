import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tool } from '@langchain/core/tools';
import { createRequire } from 'node:module';
import { meterGeneration } from './metering.mjs';

const { getToolDefinition } = createRequire(import.meta.url)('@librechat/api');
const mediaRoot = fileURLToPath(new URL('../client/public/images/', import.meta.url));
function localGateway() {
  const gateway = new URL(process.env.GOOGLE_REVERSE_PROXY ?? '');
  if (
    gateway.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(gateway.hostname) ||
    gateway.username || gateway.password || gateway.search || gateway.hash ||
    gateway.pathname !== '/'
  ) {
    throw new Error('Configure a loopback Gemini gateway origin.');
  }
  return gateway.origin;
}

async function generate(endpoint, body, signal) {
  const response = await fetch(localGateway() + '/v1beta' + endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(225_000)].filter(Boolean)),
    headers: {
      'content-type': 'application/json',
      ...(endpoint === '/interactions' && { 'Api-Revision': '2026-05-20' }),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error('INSAIT returned HTTP ' + response.status + '.');
  }
  return response.json();
}

async function generateImage(account, { prompt, model = 'gemini-nano-banana-2.1' }, signal) {
  const result = await meterGeneration(account, 'image', model, () =>
    generate(
      '/models/' + model + ':generateContent',
      {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      },
      signal,
    ),
  );
  const parts = result.candidates?.[0]?.content?.parts ?? [];
  const image = parts.find(
    (p) =>
      !p.thought &&
      p.inlineData?.data &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(p.inlineData.mimeType),
  )?.inlineData;
  if (!image) throw new Error('INSAIT returned no generated image.');
  return [
    [{ type: 'text', text: 'The generated image is attached. Model: ' + model }],
    {
      content: [
        { type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.data}` } },
      ],
      file_ids: [randomUUID()],
    },
  ];
}

async function generateVideo(account, { prompt, seconds = 3 }, signal) {
  const owner = account.id;
  const result = await meterGeneration(account, 'video', 'gemini-omni-1.2-flash', () =>
    generate(
      '/interactions',
      {
        model: 'gemini-omni-1.2-flash',
        input: prompt,
        response_format: { type: 'video', duration: seconds + 's' },
      },
      signal,
    ),
  );
  const outputs = (result.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .concat(result.outputs ?? []);
  const video = outputs.find((p) => p.type === 'video' && p.mime_type === 'video/mp4' && p.data);
  if (!video) throw new Error('INSAIT returned no MP4 clip.');
  const bytes = Buffer.from(video.data, 'base64');
  if (bytes.toString('ascii', 4, 8) !== 'ftyp')
    throw new Error('INSAIT returned invalid MP4 data.');
  const name = 'omni-' + randomUUID() + '.mp4';
  const directory = path.join(mediaRoot, owner);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(directory, name), bytes, { flag: 'wx', mode: 0o600 });
  return '[Play or download MP4](/images/' + owner + '/' + name + ')';
}

export function createMediaTool(kind, user, signal) {
  const id = String(user?.id ?? '');
  if (!/^[a-f0-9]{24}$/.test(id))
    throw new Error('An authenticated LibreChat account is required.');
  const account = { id, tenantId: user.tenantId };
  const definition = getToolDefinition('insait_generate_' + kind);
  return tool(async (args, config) => {
    if (typeof args.prompt !== 'string' || !args.prompt.trim() || args.prompt.length > 12000)
      throw new Error('Invalid media prompt.');
    const signals = [signal, config?.signal].filter(Boolean);
    const abort = AbortSignal.any(signals);
    if (kind === 'image') {
      if (args.model && !definition.schema.properties.model.enum.includes(args.model))
        throw new Error('Unknown image model.');
      return generateImage(account, args, abort);
    }
    if (
      args.seconds != null &&
      (!Number.isInteger(args.seconds) || args.seconds < 3 || args.seconds > 15)
    )
      throw new Error('Invalid video duration.');
    return generateVideo(account, args, abort);
  }, definition);
}
