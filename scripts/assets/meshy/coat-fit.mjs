/**
 * Let small regions of the fitted coat follow the joints at a garment opening.
 * Bind-space coordinates in mm, measured along the body axes. Fade each
 * adjustment to zero at the edge, keeping the four largest skin influences.
 * Only this coat's joint indices and weights change. Its natural counterpart
 * may share the original accessors, so give the adjusted rows their own data.
 */
export function fitCoat(document, mesh, { yaw, regions }) {
  const nodes = document.getRoot().listNodes().filter((n) => n.getMesh() === mesh);
  const bones = nodes[0]?.getSkin()?.listJoints();
  if (nodes.length !== 1 || !bones || !regions.length || !Number.isFinite(yaw)) {
    throw new Error('Check the fitted coat and its rig.');
  }
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const rules = regions.map(({ follow, centre, radii, amount, feather }) => {
    const joint = bones.findIndex((b) => b.getName() === follow);
    if (joint < 0 || centre.length !== 3 || !centre.every(Number.isFinite) || radii.length !== 3 ||
        !radii.every((r) => Number.isFinite(r) && r > 0) || !(amount > 0 && amount <= 1 && feather > 0 && feather <= 1)) {
      throw new Error('Check the coat region, blend and joint.');
    }
    return { joint, centre, radii, amount, feather, touched: 0 };
  });
  for (const prim of mesh.listPrimitives()) {
    const j = prim.getAttribute('JOINTS_0');
    const w = prim.getAttribute('WEIGHTS_0');
    if (!j || !(w?.getArray() instanceof Float32Array) || prim.getAttribute('JOINTS_1')) {
      throw new Error('Fitting expects four float weights per point.');
    }
    const positions = prim.getAttribute('POSITION');
    const indices = j.getArray().slice();
    const weights = w.getArray().slice();
    for (let i = 0; i < positions.getCount(); i++) {
      const [x, y, z] = positions.getElement(i, []);
      const local = [1000 * (c * x + s * z), 1000 * y, 1000 * (s * x - c * z)];
      for (const rule of rules) {
        const { joint, centre, radii, amount, feather } = rule;
        const d = Math.max(...local.map((v, k) => Math.abs(v - centre[k]) / radii[k]));
        if (d >= 1) continue;
        const t = Math.min(1, (1 - d) / feather);
        const fraction = amount * t * t * (3 - 2 * t);
        const row = new Map();
        for (let k = 4 * i; k < 4 * i + 4; k++) {
          if (weights[k]) row.set(indices[k], (row.get(indices[k]) ?? 0) + weights[k] * (1 - fraction));
        }
        row.set(joint, (row.get(joint) ?? 0) + fraction);
        const keep = [...row].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const total = keep.reduce((sum, [, weight]) => sum + weight, 0);
        for (let k = 0; k < 4; k++) {
          indices[4 * i + k] = keep[k]?.[0] ?? 0;
          weights[4 * i + k] = (keep[k]?.[1] ?? 0) / total;
        }
        rule.touched++;
      }
    }
    prim.setAttribute('JOINTS_0', j.clone().setArray(indices));
    prim.setAttribute('WEIGHTS_0', w.clone().setArray(weights));
  }
  if (rules.some((rule) => !rule.touched)) throw new Error('Check that each coat region covers the intended points.');
}
