import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMiniMaxReleases, parseQwenReleases } from '../scripts/china-tech.mjs';

test('Qwen keeps dated, released model identifiers without inferring rollout or publisher cities', () => {
  const notes = `# Project
## News
- 2026-08-14: Qwen3.8-2.1T-A12B and Qwen3.8-15B are now available on [Hugging Face Hub](https://huggingface.co/Qwen/demo). Examples refer to Tokyo and Singapore.
- 2026-08: We release Qwen3.9.
- 2026-02-30: We release Qwen3.9.
- 2026-08-15: Qwen3.8-15B is now available in Singapore and US (Virginia).
- 2026-08-15: Qwen3.8-15B is retired in Beijing.
- 2026-08-17: We release Qwen3.7-preview in Singapore.
- 2026-08-18: We release Qwen3.9. Do not reproduce this description.
## Deployment
- 2026-08-19: We release Qwen4.0.
`;
  const records = parseQwenReleases(notes);
  assert.deepEqual(records.map(({ publishedAt, title, url, locations }) => ({ publishedAt, title, url, locations })), [
    { publishedAt: '2026-08-14', title: 'Qwen3.8-2.1T-A12B、Qwen3.8-15B 发布', url: 'https://github.com/QwenLM/Qwen3.8/blob/main/README.md#news', locations: undefined },
    { publishedAt: '2026-08-18', title: 'Qwen3.9 发布', url: 'https://github.com/QwenLM/Qwen3.8/blob/main/README.md#news', locations: undefined },
  ]);
  assert.doesNotMatch(JSON.stringify(records), /reproduce|Tokyo|Singapore|Virginia/);
});

test('MiniMax uses the dated notes permalink and skips undated and non-launch cards', () => {
  const notes = `# Models
#### Dec. 3, 2026

> [card] MiniMax M8
>
> Synthetic announcement, not a source excerpt.

#### Nov. 10, 2026
> [card] [MiniMax H8 Image](https://www.minimax.io/blog/example)
>
> A new model. The example story is set in Shanghai.

#### Oct. 6, 2026
> [card] MiniMax M8
>
> Now available in Singapore.
> [card] MiniMax H8 Image
>
> Rolling upgrade for existing deployments.
> [card] MiniMax M7
>
> This model was retired.
> [card] MiniMax API update
>
> An API control changed.

#### Apr. 2026
> [card] Music-7.0
>
> A new model, without a precise date.

#### Feb. 29, 2026
> [card] Speech-8.0
>
> A new model, with an invalid date.
`;
  const records = parseMiniMaxReleases(notes);
  assert.deepEqual(records.map(({ publishedAt, title, url, locations }) => ({ publishedAt, title, url, locations })), [
    { publishedAt: '2026-12-03', title: 'MiniMax M8 发布', url: 'https://platform.minimax.io/docs/release-notes/models#dec-3-2026', locations: undefined },
    { publishedAt: '2026-11-10', title: 'MiniMax H8 Image 发布', url: 'https://platform.minimax.io/docs/release-notes/models#nov-10-2026', locations: undefined },
  ]);
  assert.doesNotMatch(JSON.stringify(records), /Synthetic announcement|Shanghai|Singapore/);
});
