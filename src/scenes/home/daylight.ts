/** Ordinary local-time light for the painted room. All colour changes belong to the scene. */
import { DAYPART_STARTS, LOCAL_DAYPARTS, localDaypartAt, type LocalDaypart } from '../../game/dayparts';
import { PARK_PALETTE } from './palette';

type Triple = readonly [number, number, number];
export type DaylightWeights = readonly [number, number, number, number];

export type ParkPalette = {
  readonly [K in keyof typeof PARK_PALETTE]: (typeof PARK_PALETTE)[K] extends readonly string[] ? readonly string[] : string;
};

export interface LightingPreset {
  readonly fillIntensity: number;
  readonly fillColour: string;
  readonly groundColour: string;
  readonly fillDirection: Triple;
  readonly keyIntensity: number;
  readonly keyColour: string;
  readonly keyDirection: Triple;
  readonly keyPosition: Triple;
  readonly shadowDarkness: number;
  readonly sunbeam: number;
  readonly lamplight: number;
  readonly park: ParkPalette;
  /** A few windows far away; the rest keep their usual building-window colour. */
  readonly windowLight: number;
}

export const DAYLIGHT_PRESETS: Readonly<Record<LocalDaypart, LightingPreset>> = {
  morning: {
    fillIntensity: 0.72, fillColour: '#FFF6E7', groundColour: '#C8AD8C', fillDirection: [0.15, 1, 0.45],
    keyIntensity: 0.57, keyColour: '#FFE6BD', keyDirection: [0.48, -0.61, 0.52], keyPosition: [-3, 4, -4],
    shadowDarkness: 0.42, sunbeam: 0.92, lamplight: 0, windowLight: 0,
    park: { ...PARK_PALETTE, skyTop: '#D1E0DE', skyHaze: '#F4E6CC', horizon: '#F8E8CF', lawn: '#A4BE84', lawnShade: '#91AC74' },
  },
  midday: {
    fillIntensity: 0.74, fillColour: '#FFF8EC', groundColour: '#C8AD8C', fillDirection: [0.15, 1, 0.45],
    keyIntensity: 0.6, keyColour: '#FFF0D4', keyDirection: [0.35, -0.78, 0.52], keyPosition: [-2.5, 6, -5],
    shadowDarkness: 0.38, sunbeam: 1, lamplight: 0, windowLight: 0, park: PARK_PALETTE,
  },
  evening: {
    fillIntensity: 0.67, fillColour: '#FFF4E3', groundColour: '#C4A786', fillDirection: [0.6, 0.5, 0.7],
    keyIntensity: 0.51, keyColour: '#FFE4BC', keyDirection: [0.7, -0.36, 0.5], keyPosition: [-3.5, 2.2, -3],
    shadowDarkness: 0.48, sunbeam: 0.2, lamplight: 0.5, windowLight: 0.6,
    park: {
      skyTop: '#637D94', skyHaze: '#939EAB', horizon: '#B0ABAA', building: ['#927F82', '#8B7679', '#A28D8B'],
      buildingWindow: '#716F79', trunk: '#665B5A', leaf: ['#687D6E', '#526C61', '#81917B', '#3C5952', '#8A9A80'],
      lawn: '#7F8D6D', lawnShade: '#667B60', path: '#A47C76', pathEdge: '#826764',
      hydrangea: ['#8295AC', '#A49DB5', '#B49CA3', '#8CA1B4', '#C2B6A5'],
    },
  },
  night: {
    fillIntensity: 0.65, fillColour: '#FFF1DF', groundColour: '#BC9F80', fillDirection: [0.65, 0.4, 0.65],
    keyIntensity: 0.47, keyColour: '#FFE0B4', keyDirection: [0.76, -0.3, 0.48], keyPosition: [-3.8, 1.9, -3],
    shadowDarkness: 0.53, sunbeam: 0, lamplight: 0.85, windowLight: 1,
    park: {
      skyTop: '#263950', skyHaze: '#344A65', horizon: '#536479', building: ['#526173', '#4C576B', '#606978'],
      buildingWindow: '#3D4B5F', trunk: '#43505C', leaf: ['#3E5960', '#334D56', '#4E6970', '#2B424D', '#58767A'],
      lawn: '#516B65', lawnShade: '#3B5558', path: '#666A74', pathEdge: '#4B565F',
      hydrangea: ['#617584', '#716B84', '#806F7E', '#647F8F', '#8A8990'],
    },
  },
};

const MIDDAY: DaylightWeights = [0, 1, 0, 0];
const TRANSITION_MINUTES = 30;

/** A half-hour before and after each boundary, ease between the neighbouring profiles. */
export function daylightWeightsAt(date: Date | null): DaylightWeights {
  if (!date) return MIDDAY;
  const minute = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  for (let i = 0; i < LOCAL_DAYPARTS.length; i++) {
    const delta = minute - DAYPART_STARTS[LOCAL_DAYPARTS[i]] * 60;
    if (Math.abs(delta) > TRANSITION_MINUTES) continue;
    const u = (delta + TRANSITION_MINUTES) / (2 * TRANSITION_MINUTES);
    const share = u * u * (3 - 2 * u);
    const weights: [number, number, number, number] = [0, 0, 0, 0];
    weights[(i + 3) % 4] = 1 - share;
    weights[i] = share;
    return weights;
  }
  const weights: [number, number, number, number] = [0, 0, 0, 0];
  weights[LOCAL_DAYPARTS.indexOf(localDaypartAt(date))] = 1;
  return weights;
}

/** Ease even when the device clock or the Settings choice changes by many hours. */
export function easeDaylight(current: DaylightWeights, target: DaylightWeights, seconds: number): DaylightWeights {
  if (current.every((value, i) => Math.abs(value - target[i]) < 0.001)) return target;
  const share = 1 - Math.exp(-Math.max(0, seconds) / 3.2);
  const next = current.map((value, i) => value + (target[i] - value) * share) as unknown as DaylightWeights;
  return next.every((value, i) => Math.abs(value - target[i]) < 0.001) ? target : next;
}

const presets = LOCAL_DAYPARTS.map((id) => DAYLIGHT_PRESETS[id]);
const mixNumber = (values: readonly number[], weights: DaylightWeights): number => values.reduce((sum, value, i) => sum + value * weights[i], 0);
function mixHex(colours: readonly string[], weights: DaylightWeights): string {
  const integers = colours.map((colour) => parseInt(colour.slice(1), 16));
  const channels = [16, 8, 0].map((shift) => Math.round(mixNumber(integers.map((value) => (value >> shift) & 255), weights)));
  return '#' + channels.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** The smaller light-only profile can be updated each rendered frame while the painted view eases. */
export function mixLighting(weights: DaylightWeights): Omit<LightingPreset, 'park'> {
  const number = (key: 'fillIntensity' | 'keyIntensity' | 'shadowDarkness' | 'sunbeam' | 'lamplight' | 'windowLight') => mixNumber(presets.map((p) => p[key]), weights);
  const hex = (key: 'fillColour' | 'groundColour' | 'keyColour') => mixHex(presets.map((p) => p[key]), weights);
  const vector = (key: 'fillDirection' | 'keyDirection' | 'keyPosition'): Triple => [0, 1, 2].map((axis) => mixNumber(presets.map((p) => p[key][axis]), weights)) as unknown as Triple;
  return {
    fillIntensity: number('fillIntensity'), fillColour: hex('fillColour'), groundColour: hex('groundColour'), fillDirection: vector('fillDirection'),
    keyIntensity: number('keyIntensity'), keyColour: hex('keyColour'), keyDirection: vector('keyDirection'), keyPosition: vector('keyPosition'),
    shadowDarkness: number('shadowDarkness'), sunbeam: number('sunbeam'), lamplight: number('lamplight'), windowLight: number('windowLight'),
  };
}

/** The garden picture keeps its painted geometry; only the palette and a few window lights change. */
export function mixPark(weights: DaylightWeights): ParkPalette {
  const hex = (key: 'skyTop' | 'skyHaze' | 'horizon' | 'buildingWindow' | 'trunk' | 'lawn' | 'lawnShade' | 'path' | 'pathEdge') => mixHex(presets.map((p) => p.park[key]), weights);
  const series = (key: 'building' | 'leaf' | 'hydrangea') => PARK_PALETTE[key].map((_, index) => mixHex(presets.map((p) => p.park[key][index]), weights));
  return {
    skyTop: hex('skyTop'), skyHaze: hex('skyHaze'), horizon: hex('horizon'), building: series('building'), buildingWindow: hex('buildingWindow'),
    trunk: hex('trunk'), leaf: series('leaf'), lawn: hex('lawn'), lawnShade: hex('lawnShade'), path: hex('path'), pathEdge: hex('pathEdge'), hydrangea: series('hydrangea'),
  };
}
