/** G26 round 7. All hours here are local visual time. Each saved picture covers five view steps. */
export const lampStudies = [
  { id: 'dusk', start: 16, boundary: 17, camera: 'near', lookFor: 'The light passes from the window to the four shades. Watch the two floor shadows.' },
  { id: 'evening', start: 19, camera: 'far', lookFor: 'Both dogs and their shadows by lamplight. The two shades at the arch are in view.' },
  { id: 'later', start: 19, boundary: 21, camera: 'far', lookFor: 'The park darkens while the same four lamps light the room.' },
  { id: 'night', start: 23, camera: 'near', lookFor: 'Coats, eyes and the soft shadows in a steady night room.' },
  { id: 'dawn', start: 4, boundary: 5, camera: 'far', lookFor: 'The window takes over from the lamps as morning comes.' },
  { id: 'sill', start: 19, visitor: true, camera: 'near', lookFor: 'One quiet visit across the evening sill. Both dogs stay engaged with the room.' },
];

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

/** Check the live view readbacks, including the frames on either side of the visit. */
export function auditLampStudy(shot, frames, fps, clock) {
  const first = frames[0];
  if (![first, frames.at(-1)].every(eyesOpen)) throw new Error('Choose open eyes at both ends.');
  let lampsOnly = 0;
  for (const [i, { room, probe }] of frames.entries()) {
    if (probe.dogs.length !== 2 || !probe.dogs.every((dog) => dog.gaze.face.z > 0.1)
      || !(Math.abs(probe.simTime - first.probe.simTime - i / fps) < 1e-6)) {
      throw new Error('Keep both faces in the room and each step at real speed.');
    }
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
  const visit = frames.filter(({ room }) => room.visitor);
  if (!shot.visitor) {
    if (visit.length || clock.visitSteps) throw new Error('Keep the sill still for the lamp card.');
    return { lampsOnly };
  }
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
  return { lampsOnly, visitFrames: visit.length, perchFrames, visitAt: firstVisit / hz, firstFrame: start };
}
