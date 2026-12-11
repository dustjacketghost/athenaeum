import type { JsonSchema } from '../ai/ai-client.types';

export const SCENE_SKIP_MAX_OUTPUT_TOKENS = 1_500;

export const SCENE_SKIP_SYSTEM = [
  'You help a listener skip the sex scenes of an audiobook they otherwise enjoy. You get one passage of the book at a time.',
  'Find every sex scene in the passage: on-page sexual activity described in physical detail. Leave out kissing, flirting,',
  'desire or tension without sexual activity, a scene that cuts away before anything happens, and later mentions of what happened.',
  'For each scene, copy its first sentence and its last sentence exactly as the passage has them, word for word.',
  'Start where the sexual activity begins, not at the chapter or the conversation before it. End where it is over.',
  'When a scene is still going at the end of the passage, give "last" as null. When the passage starts in the middle of a scene,',
  'give the passage\'s first sentence as "first".',
  'Answer with JSON only: {"scenes": [{"first": "...", "last": "..."}]}, and {"scenes": []} when there are none.',
].join(' ');

export const SCENE_SKIP_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { first: { type: 'string' }, last: { type: ['string', 'null'] } },
        required: ['first', 'last'],
        additionalProperties: false,
      },
    },
  },
  required: ['scenes'],
  additionalProperties: false,
};

export function sceneSkipUser(passage: string): string {
  return `<passage>\n${passage}\n</passage>`;
}

export interface QuotedScene {
  first: string;
  last: string | null;
}

/** The scenes in a reply, or null when the reply has no `scenes` list. Entries without a first sentence are dropped. */
export function parseScenes(json: unknown): QuotedScene[] | null {
  if (!json || typeof json !== 'object') return null;
  const scenes = (json as { scenes?: unknown }).scenes;
  if (!Array.isArray(scenes)) return null;
  return scenes.flatMap((entry): QuotedScene[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { first, last } = entry as { first?: unknown; last?: unknown };
    if (typeof first !== 'string' || first.trim().length === 0) return [];
    return [{ first: first.trim(), last: typeof last === 'string' && last.trim().length > 0 ? last.trim() : null }];
  });
}
