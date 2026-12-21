import type { AnimeStyle } from '../domain/index.js';

/**
 * Anime style presets.
 *
 * Each preset is a prompt fragment plus the models that serve that style
 * best. The fragment is composed into the prompt rather than sent as a
 * separate style parameter, so it works on any provider.
 */
export const ANIME_STYLES: readonly AnimeStyle[] = [
  {
    id: 'shonen-hero',
    label: 'Shonen Hero',
    promptFragment:
      'modern shonen anime style, bold kinetic action lines, saturated primary colors, dramatic speed trails, expressive heroic poses',
    negativeFragment: 'photorealistic, muted colors, western comic, 3d render, blurry',
    palette: ['#e63946', '#f1faee', '#1d3557', '#ffb703'],
    preferredModelIds: ['fal-ai/flux-lora', 'fal-ai/qwen-image', 'fal-ai/kling-video/v2.1/master/image-to-video'],
    notes: 'High-contrast action. Pair with WAN or Kling for the motion.',
  },
  {
    id: 'shoujo-sparkle',
    label: 'Shoujo Sparkle',
    promptFragment:
      'shoujo manga anime style, soft pastel gradients, sparkling highlights, flower and ribbon motifs, delicate linework, glossy eyes',
    negativeFragment: 'gritty, horror, photorealistic, heavy shadows, 3d render',
    palette: ['#ffafcc', '#bde0fe', '#cdb4db', '#ffc8dd'],
    preferredModelIds: ['fal-ai/nano-banana', 'fal-ai/qwen-image', 'fal-ai/bytedance/seedream/v4/text-to-image'],
  },
  {
    id: 'ghibli-pastoral',
    label: 'Painterly Pastoral',
    promptFragment:
      'hand-painted anime background, soft gouache textures, rolling countryside, cumulus clouds, warm afternoon light, gentle hand-drawn foliage',
    negativeFragment: 'harsh contrast, cyberpunk, photorealistic, noisy, oversaturated',
    palette: ['#a3c4f3', '#dfe7fd', '#f4a261', '#606c38'],
    preferredModelIds: ['fal-ai/flux-lora', 'fal-ai/nano-banana', 'fal-ai/wan/v2.2-a14b/image-to-video'],
    notes: 'The strongest fit for image-to-video model interpolation.',
  },
  {
    id: 'cyberpunk-neon',
    label: 'Cyberpunk Neon',
    promptFragment:
      'cyberpunk anime style, rain-slick streets, volumetric neon signage, cyan and magenta rim light, dense mechanical detail, cinematic wide framing',
    negativeFragment: 'pastoral, soft pastel, daylit, low detail, blurry',
    palette: ['#00f5d4', '#f20089', '#10002b', '#9ef01a'],
    preferredModelIds: ['fal-ai/bytedance/seedance/v1/pro/image-to-video', 'fal-ai/veo3', 'fal-ai/qwen-image'],
  },
  {
    id: 'retro-cel-90s',
    label: 'Retro Cel 90s',
    promptFragment:
      '1990s hand-painted anime cel animation, limited color palette, visible film grain, 4:3 cel look, analog cel shading, classic TV anime framing',
    negativeFragment: 'digital, modern anime, glossy 3d, widescreen, photorealistic',
    palette: ['#e56b6f', '#eaac8b', '#7d8597', '#4f5d75'],
    preferredModelIds: ['fal-ai/flux-lora', 'fal-ai/fast-sdxl'],
  },
  {
    id: 'sumi-ink',
    label: 'Sumi Ink',
    promptFragment:
      'sumi-e ink wash animation, expressive black brush strokes, negative space, minimal two-tone palette, flowing calligraphic linework',
    negativeFragment: 'colorful, neon, photorealistic, 3d render, dense background',
    palette: ['#1c1c1c', '#f5f0e1', '#8d99ae', '#6a994e'],
    preferredModelIds: ['fal-ai/flux-lora', 'fal-ai/qwen-image'],
  },
  {
    id: 'chibi-comedy',
    label: 'Chibi Comedy',
    promptFragment:
      'chibi anime comedy style, oversized heads, tiny bodies, exaggerated squash-and-stretch poses, bright flat colors, simple background',
    negativeFragment: 'realistic proportions, gritty, muted, complex background, photorealistic',
    palette: ['#ffd166', '#06d6a0', '#ef476f', '#118ab2'],
    preferredModelIds: ['fal-ai/qwen-image', 'fal-ai/nano-banana', 'fal-ai/ltx-video'],
  },
  {
    id: 'mecha-hardline',
    label: 'Mecha Hardline',
    promptFragment:
      'hardline mecha anime, detailed mechanical panel lines, industrial greebles, lens flares off metal plating, low horizon, heavy shadows',
    negativeFragment: 'pastoral, cute, chibi, soft pastel, blurry',
    palette: ['#495057', '#adb5bd', '#f03e3e', '#3a86ff'],
    preferredModelIds: ['fal-ai/bytedance/seedance/v1/pro/image-to-video', 'fal-ai/veo3', 'fal-ai/flux/dev'],
  },
  {
    id: 'isekai-fantasy',
    label: 'Isekai Fantasy',
    promptFragment:
      'isekai fantasy anime, ornate magic effects, floating runes and particles, grand medieval hall, dramatic rim lighting on armor, ultra detailed costume',
    negativeFragment: 'modern clothing, mundane, low detail, washed out, photorealistic',
    palette: ['#6d597a', '#e56b6f', '#f7ede2', '#43aa8b'],
    preferredModelIds: ['fal-ai/flux-lora', 'fal-ai/kling-video/v2.1/master/image-to-video', 'fal-ai/bytedance/seedream/v4/text-to-image'],
  },
  {
    id: 'studio-truetoon',
    label: 'Studio TrueToon',
    promptFragment:
      'modern broadcast anime keyframe, clean cel shading, professional inbetween-ready lineart, consistent character proportions, high production value',
    negativeFragment: 'sketch, unfinished, rough, western animation, photorealistic',
    palette: ['#1b263b', '#415a77', '#778da9', '#e0e1dd'],
    preferredModelIds: ['fal-ai/bytedance/seedream/v4/text-to-image', 'fal-ai/nano-banana', 'fal-ai/veo3'],
    notes: 'The safe default for anime production work.',
  },
];

export function findStyle(styleId: string): AnimeStyle | undefined {
  return ANIME_STYLES.find((style) => style.id === styleId);
}
