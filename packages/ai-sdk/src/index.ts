/**
 * `@sproutsdata.ai/ai-sdk`: the SproutsData tools for the Vercel AI SDK.
 *
 * ```ts
 * import { generateText, stepCountIs } from 'ai';
 * import { raiseSproutsDataErrors, sproutsDataTools } from '@sproutsdata.ai/ai-sdk';
 *
 * const result = await generateText({
 *   model,
 *   tools: sproutsDataTools(), // reads SPROUTSDATA_API_KEY
 *   stopWhen: [stepCountIs(5), raiseSproutsDataErrors],
 *   prompt: 'Find payments companies in Germany.',
 * });
 * ```
 *
 * A thin layer over `sproutsdata/tools`: `sprouts_search`, `sprouts_similar`
 * and `sprouts_entity_lookup`, with the SproutsData MCP server's input schemas and
 * result shape (it serves them as `sproutsdata_search`, `sproutsdata_similar_companies`
 * and `sproutsdata_record_lookup`). Transport, retries, validation, result shaping
 * and the error policy all live in the `sproutsdata` SDK.
 */

export { raiseSproutsDataErrors } from './raise.js';
export { sproutsDataTools, type SproutsDataTool, type SproutsDataToolsOptions } from './tools.js';
export { VERSION } from './version.js';
