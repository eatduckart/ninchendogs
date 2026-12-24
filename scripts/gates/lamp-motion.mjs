/** G26 round 7. All hours here are local visual time. Each saved picture covers five view steps. */
export const lampStudies = [
  { id: 'dusk', start: 16, boundary: 17, camera: 'near', lookFor: 'The light passes from the window to the four shades. Watch the two floor shadows.' },
  { id: 'evening', start: 19, camera: 'far', lookFor: 'Both dogs and their shadows by lamplight. The two shades at the arch are in view.' },
  { id: 'later', start: 19, boundary: 21, camera: 'far', lookFor: 'The park darkens while the same four lamps light the room.' },
  { id: 'night', start: 23, camera: 'near', lookFor: 'Coats, eyes and the soft shadows in a steady night room.' },
  { id: 'dawn', start: 4, boundary: 5, camera: 'far', lookFor: 'The window takes over from the lamps as morning comes.' },
  { id: 'sill', start: 19, visitor: true, camera: 'near', lookFor: 'One quiet visit across the evening sill. Both dogs stay engaged with the room.' },
];

/** Round 8 has its own take in the approved daylight room. */
export const daylightVisit = {
  id: 'daylight-sill', start: 13, visitor: true, camera: 'near',
  lookFor: 'A quiet arrival, a perch and a flight along the sill. Both dogs face the room.',
};

/** Keep the shots, evidence and clock of each round together. A number selects the local port. */
export function lightStudy(args) {
  const flags = args.filter((arg) => !/^\d+$/.test(arg));
  if (flags.length > 1) throw new Error('Run one study at a time.');
  if (flags[0] === '--daylight-visitor') return {
    round: 8, item: 'g26-daylight-sill', shots: [daylightVisit], args: flags,
    about: 'One daytime visit on the sill, with the pocket park and both dogs.',
    cameras: 'Follow, ordinary starting idle scene',
    timing: 'Fixed at 13:00. The visitor follows its own schedule. 120 view steps per second including the wait. Save every fifth step during the film.',
    audit: (_shot, frames, fps, clock) => auditDaylightVisit(frames, fps, clock),
    reason: 'The four lamps remain on hold. This visit is a look only. The phone check follows the choice.',
  };
  if (flags[0] === '--lamps') return {
    round: 7, item: 'g26-lamp-motion-fine', shots: lampStudies, args: flags, lamps: true,
    about: 'The four lamps and a separate visit on the evening sill.',
    cameras: 'Follow and reduced-motion whole floor, ordinary starting idle scene',
    timing: '120 view steps per second throughout. Save every fifth step. Steady at 19 or 23. For dusk, later and dawn, only the visual clock crosses 62 minutes in eight seconds.',
    audit: auditLampStudy,
    reason: 'The visitor appears only on its own card. The phone checks follow the motion choices.',
  };
  if (flags.length) throw new Error('Choose a known light study.');
  return {
    round: 5, item: 'g26-motion',
    shots: [
      { id: 'morning-midday', start: 8, boundary: 11, camera: 'near' },
      { id: 'midday-evening', start: 13, boundary: 17, camera: 'near' },
      { id: 'evening-night', start: 19, boundary: 21, camera: 'near' },
      { id: 'whole-floor-evening', start: 13, boundary: 17, camera: 'far' },
    ],
    about: 'Gradual changes through the four light profiles with the approved pocket park.',
    cameras: 'Follow and whole-floor view, ordinary starting idle scene',
    reason: 'Side lamps and garden visitor are kept off for this separately approved light and garden round. Phone acceptance follows.',
  };
}

export function lampMinute({ start, boundary }, seconds) {
  if (!boundary) return start * 60;
  return boundary * 60 - 31 + Math.max(0, Math.min(1, (seconds - 1) / 8)) * 62;
}

function eyesOpen({ probe }) {
  return probe.dogs.length === 2 && probe.dogs.every((dog) => dog.blink === null && dog.eyesOpen.seconds > 0.2
    && Object.entries(dog.morphs).every(([name, value]) => /breath/i.test(name) || value < 0.05));
}

/** Keep a short rolling lead-in. Never place the bird, reset its timer or skip a rendered step. */
export async function* lampSequence(shot, fps, read, waitSecond) {
  const frame = async (n) => {
    const minute = lampMinute(shot, n / fps);
    return { minute, ...await read(minute) };
  };
  const lead = [];
  if (shot.visitor) {
    // Visits start no sooner than 150 s. Wait out the initial quiet interval in the view.
    for (let i = 0; i < 147; i++) if (await waitSecond() >= 147) break;
    for (let i = 0; i < 126 * fps; i++) {
      const next = await frame(0);
      lead.push(next);
      if (lead.length > 2 * fps + 1) lead.shift();
      if (next.room.visitor) break;
    }
    if (!lead.at(-1)?.room.visitor) throw new Error('The sill stayed quiet. Hold the visitor card.');
  } else {
    for (let i = 0; i < 2 * fps; i++) {
      const next = await frame(0);
      if (eyesOpen(next)) { lead.push(next); break; }
    }
  }
  const first = lead.findIndex(eyesOpen);
  if (first < 0) throw new Error('Choose an open-eye start.');
  yield* lead.slice(first);
  const length = (shot.boundary ? 14 : 12) * fps;
  for (let n = lead.length - first; n < length + 2 * fps; n++) {
    const next = await frame(n);
    yield next;
    if (n >= length - 1 && eyesOpen(next)) return;
  }
  throw new Error('Choose an open-eye finish.');
}

function checkSubjects(frames, fps) {
  const first = frames[0];
  if (![first, frames.at(-1)].every(eyesOpen)) throw new Error('Choose open eyes at both ends.');
  for (const [i, { probe }] of frames.entries()) {
    if (probe.dogs.length !== 2 || !probe.dogs.every((dog) => dog.gaze.face.z > 0.1)
      || !(Math.abs(probe.simTime - first.probe.simTime - i / fps) < 1e-6)) {
      throw new Error('Keep both faces in the room and each step at real speed.');
    }
  }
}

/** Check the live view readbacks, including the frames on either side of the visit. */
export function auditLampStudy(shot, frames, fps, clock) {
  checkSubjects(frames, fps);
  let lampsOnly = 0;
  for (const { room } of frames) {
    const { daylight, lamps, shadows } = room;
    if (daylight.length !== 2 || lamps.length !== 4 || ![...daylight, ...lamps].every((v) => Number.isFinite(v) && v >= 0)) {
      throw new Error('Check all six room lights.');
    }
    if (daylight.every((v) => v === 0)) {
      if (shadows !== 2 || !lamps.every((v) => v > 0)) throw new Error('Check the four lamps and two shadows.');
      lampsOnly++;
    } else if (shot.boundary !== 17 && shot.boundary !== 5) throw new Error('Check the light at the window.');
  }
  const transition = shot.boundary === 17 || shot.boundary === 5;
  if (lampsOnly < fps || (transition && frames.length - lampsOnly < fps)) {
    throw new Error('Show the steady lamps and both sides of each change.');
  }
  if (transition && frames.some(({ room }, i) => {
    const night = shot.boundary === 5 ? i < lampsOnly : i >= frames.length - lampsOnly;
    return room.daylight.some((value) => (value === 0) !== night);
  })) throw new Error('Check the direction of the light across dawn or dusk.');
  if (!shot.visitor) {
    if (frames.some(({ room }) => room.visitor) || clock.visitSteps) throw new Error('Keep the sill still for the lamp card.');
    return { lampsOnly };
  }
  return { lampsOnly, ...checkVisit(frames, fps, clock) };
}

/** Daytime uses the window shadow map, with no wall lamps. */
export function auditDaylightVisit(frames, fps, clock) {
  if (fps !== 24 || clock.hz !== 120) throw new Error('Check the five view steps per picture.');
  checkSubjects(frames, fps);
  for (const { minute, room: { daylight, lamps, shadows } } of frames) {
    if (minute !== daylightVisit.start * 60 || daylight.length !== 2 || !daylight.includes(0.74)
      || !daylight.includes(0.6) || lamps.length || shadows !== 2) {
      throw new Error('Check the midday window, fill and both shadows.');
    }
  }
  return checkVisit(frames, fps, clock);
}

function checkVisit(frames, fps, clock) {
  const visit = frames.filter(({ room }) => room.visitor);
  const start = frames.indexOf(visit[0]);
  const perchFrames = visit.filter(({ room }) => room.visitor.perched).length;
  // Arrival can fall between two output pictures. Count every view step and match the
  // start and end to the exact subset the encoder sees.
  const { hz, firstVisit, visitSteps } = clock;
  if (start < fps || start + visit.length > frames.length - fps || visitSteps !== 6.6 * hz
    || firstVisit < 150 * hz || Math.abs(perchFrames / fps - 3.6) > 1 / fps || frames.some(({ probe, room }) => {
      const offset = Math.round(probe.simTime * hz) - firstVisit;
      return !!room.visitor !== (offset >= 0 && offset < visitSteps);
    })) {
    throw new Error('Check the natural wait, full visit and quiet time at both ends.');
  }
  const entry = visit[0].room.visitor;
  const direction = -Math.sign(entry.x);
  if (!(direction * visit.at(-1).room.visitor.x > 0) || !visit.every((frame, i) => {
    const { x, y, perched } = frame.room.visitor;
    return frames[start + i] === frame && y === entry.y && (!perched || x === 0)
      && (!i || direction * (x - visit[i - 1].room.visitor.x) >= 0);
  })) throw new Error('Check one uninterrupted level crossing and a settled perch.');
  return { visitFrames: visit.length, perchFrames, visitAt: firstVisit / hz, firstFrame: start };
}
