import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SpriteManifest } from '../../../../scripts/assets/spriteRecipes';
import { HITSPLAT_SPRITE_BY_TYPE } from '../hitsplatSprites';

const manifest = JSON.parse(
  readFileSync(join(process.cwd(), 'scripts/assets/sprite-manifest.json'), 'utf8'),
) as SpriteManifest;
const recipeFor = (url: string) => manifest.sprites.find((recipe) => recipe.path === `public${url}`);

describe('HITSPLAT_SPRITE_BY_TYPE', () => {
  it('draws every hitsplat from a sprite npm run setup builds', () => {
    for (const [type, url] of Object.entries(HITSPLAT_SPRITE_BY_TYPE)) {
      expect(recipeFor(url), `${type}: ${url}`).toBeDefined();
    }
  });

  it("draws bleed from hitsplat definition 67's background sprite, uncoloured", () => {
    // Cache 2772 (build 242), config index 2 group 32 file 67, decoded with RuneLite's HitSplatLoader (BSD-2-Clause, cache/src/main/java/net/runelite/cache/definitions/loaders/HitSplatLoader.java at ba34df51158d41e86365be1250ae018e62b96d14): background sprite 4564, no left or right sprite, format "%1", 50 display cycles. RuneLite's HitsplatID (same commit) names 67 BLEED.
    const recipe = recipeFor(HITSPLAT_SPRITE_BY_TYPE.bleed);
    expect(recipe).toEqual({
      path: 'public/assets/ui/hitsplat-bleed.png',
      size: [23, 23],
      layers: [{ sprite: 4564, frame: 0, at: [0, 0] }],
    });
  });
});
