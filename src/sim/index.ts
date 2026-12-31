/** The simulation's public surface for the shell, UI and engine. */
export { createWorld, stepWorld } from './world';
export { occupants, relayout } from './relayout';
export { noticeableWant, NOTICE_AT } from './wants';
export { SIM_DT, SIM_HZ, WANT_CAP } from './types';
export type * from './types';
