/** The wardrobe fitting study is capture-only. These colours are fabric swatches. */
export const COLOURWAYS = Object.freeze({
  everyday: { cloth: '#618C9B', trim: '#E8D9B8' },
  halloween: { cloth: '#A96435', trim: '#E7C992' },
  christmas: { cloth: '#44735D', trim: '#F0E1BD' },
  winter: { cloth: '#566C8A', trim: '#D7E4E5' },
});

export function resolveOutfitPreview(shot) {
  if (shot.outfitPreview === undefined) return undefined;
  if (!shot.still) throw new Error('An outfit preview requires a still.');
  if (shot.posture && shot.posture !== 'stand') throw new Error('An outfit preview requires a standing pose.');
  const { piece, season } = shot.outfitPreview;
  if (!['ear-bow', 'back-kerchief'].includes(piece)) throw new Error('Choose an ear-bow or back-kerchief piece.');
  if (!Object.hasOwn(COLOURWAYS, season)) throw new Error('Choose one of the four preview seasons.');
  return { piece, season, colours: COLOURWAYS[season] };
}
