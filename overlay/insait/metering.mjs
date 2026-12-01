import mongoose from 'mongoose';

// Standard USD per million tokens. Source: https://aistudio.google.com/docs/pricing (2026-11-30).
// Persist each estimate with the event so a later tariff change cannot reprice old media.
const rates = {
  'gemini-2.5-flash-image': [0.3, 2.5, 30],
  'gemini-3-pro-image': [2, 12, 120],
  'gemini-3.1-flash-image': [0.5, 3, 60],
  'gemini-3.1-flash-lite-image': [0.25, 1.5, 30],
  'gemini-nano-banana-2.1': [1.5, 7.5, 30],
  'gemini-omni-1.2-flash': [1.5, 9, 12],
};
const count = (n) => Number.isSafeInteger(n) && n >= 0;
export function mediaUsage(kind, model, response) {
  const image = kind === 'image';
  const usage = (image ? response.usageMetadata : response.usage) ?? {};
  const input = image ? usage.promptTokenCount : usage.total_input_tokens;
  const total = image ? usage.totalTokenCount : usage.total_tokens;
  const candidateTokens = image ? usage.candidatesTokenCount : usage.total_output_tokens;
  const thoughts = (image ? usage.thoughtsTokenCount : usage.total_thought_tokens) ?? 0;
  const output =
    count(total) && count(input) && total >= input
      ? total - input
      : count(candidateTokens) && count(thoughts)
        ? candidateTokens + thoughts
        : null;
  const parts = image ? usage.candidatesTokensDetails : usage.output_tokens_by_modality;
  const media = Array.isArray(parts) ? parts.filter((p) => p.modality?.toLowerCase() === kind) : [];
  let mediaTokens = null;
  if (media.length && media.every((p) => count(p.tokenCount ?? p.tokens))) {
    mediaTokens = media.reduce((sum, p) => sum + (p.tokenCount ?? p.tokens), 0);
  }
  const result = { input: count(input) ? input : null, output, mediaTokens, estimatedUsd: null };
  if (
    rates[model] &&
    count(input) &&
    count(output) &&
    count(mediaTokens) &&
    mediaTokens <= output
  ) {
    const [promptRate, textRate, mediaRate] = rates[model];
    result.estimatedUsd =
      (input * promptRate + (output - mediaTokens) * textRate + mediaTokens * mediaRate) / 1e6;
  }
  return result;
}

export async function meterGeneration(account, kind, model, call) {
  const owner = account.id;
  if (!/^[0-9a-f]{24}$/.test(owner))
    throw new Error('An authenticated LibreChat account is required.');
  let collection, insertedId;
  try {
    collection = mongoose.connection.db.collection('insait_media_usage');
    const result = await collection.insertOne({
      user: new mongoose.Types.ObjectId(owner),
      tenantId: account.tenantId ?? null,
      kind,
      model,
      status: 'pending',
      createdAt: new Date(),
      priceVersion: 'google-standard-2026-11-30',
    });
    insertedId = result.insertedId;
  } catch {
    throw new Error('Media usage storage is temporarily unavailable.');
  }
  try {
    const response = await call();
    const delivered =
      kind === 'image'
        ? response.candidates?.some((c) =>
            c.content?.parts?.some(
              (p) =>
                !p.thought && p.inlineData?.mimeType?.startsWith('image/') && p.inlineData?.data,
            ),
          )
        : [
            ...(response.outputs ?? []),
            ...(response.steps ?? [])
              .filter((s) => s.type === 'model_output')
              .flatMap((s) => s.content ?? []),
          ].some((p) => p.type === 'video' && p.data);
    const update = {
      ...mediaUsage(kind, model, response),
      status: delivered ? 'generated' : 'no_media',
    };
    // The upstream call has finished. Preserve its output if the accounting store is briefly offline.
    await collection
      .updateOne({ _id: insertedId }, { $set: update })
      .catch(() => console.error('Media usage reconciliation pending.'));
    return response;
  } catch (error) {
    await collection
      .updateOne({ _id: insertedId }, { $set: { status: 'unconfirmed' } })
      .catch(() => console.error('Media usage reconciliation pending.'));
    throw error;
  }
}
