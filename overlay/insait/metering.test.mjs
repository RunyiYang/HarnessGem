import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mediaUsage } from './metering.mjs';

test('separates image tokens from text and reasoning without counting thoughts twice', () => {
  const usageMetadata = {
    promptTokenCount: 20,
    candidatesTokenCount: 1122,
    thoughtsTokenCount: 7,
    totalTokenCount: 1149,
    candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1120 }],
  };
  const result = mediaUsage('image', 'gemini-nano-banana-2.1', { usageMetadata });
  assert.deepEqual(result, {
    input: 20,
    output: 1129,
    mediaTokens: 1120,
    estimatedUsd: (20 * 1.5 + 9 * 7.5 + 1120 * 30) / 1e6,
  });
});
test('charges Omni video output at the video rate', () => {
  const usage = {
    total_input_tokens: 10,
    total_tokens: 17401,
    total_output_tokens: 17376,
    total_thought_tokens: 15,
    output_tokens_by_modality: [{ modality: 'video', tokens: 17376 }],
  };
  const result = mediaUsage('video', 'gemini-omni-1.2-flash', { usage });
  assert.equal(result.estimatedUsd, (10 * 1.5 + 15 * 9 + 17376 * 12) / 1e6);
});
test('keeps missing metadata, missing modality breakdowns and unknown tariffs unpriced', () => {
  assert.equal(mediaUsage('video', 'gemini-omni-1.2-flash', {}).estimatedUsd, null);
  const usageMetadata = { promptTokenCount: 20, candidatesTokenCount: 100 };
  assert.equal(mediaUsage('image', 'gemini-2.5-flash-image', { usageMetadata }).estimatedUsd, null);
  usageMetadata.candidatesTokensDetails = [{ modality: 'IMAGE', tokenCount: 90 }];
  assert.equal(mediaUsage('image', 'unknown', { usageMetadata }).estimatedUsd, null);
});
