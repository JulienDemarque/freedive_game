/**
 * Joint proxies so kick-math can write `.rotation.x` / `.rotation.z` the same
 * way it does for procedural Groups, while skinned bones keep a streamline
 * base pose and paired limbs stay in sync.
 */

/**
 * Proxy that applies kick deltas on top of a frozen base Euler (+ optional
 * position deltas for shoulder orbit). updateDolphinKick assigns absolute
 * small angles; we treat those as deltas from the streamline / bind base.
 *
 * @param {{
 *   rotation: { x: number, y: number, z: number },
 *   position?: { x: number, y: number, z: number },
 *   scale?: { x: number, y: number, z: number },
 * }} bone
 * @param {{ x?: number, y?: number, z?: number }} base
 */
export function offsetJoint(bone, base = {}) {
  const bx = base.x ?? 0;
  const by = base.y ?? 0;
  const bz = base.z ?? 0;
  bone.rotation.x = bx;
  bone.rotation.y = by;
  bone.rotation.z = bz;
  const px = bone.position?.x ?? 0;
  const py = bone.position?.y ?? 0;
  const pz = bone.position?.z ?? 0;
  return {
    rotation: {
      get x() {
        return bone.rotation.x - bx;
      },
      set x(v) {
        bone.rotation.x = bx + v;
      },
      get y() {
        return bone.rotation.y - by;
      },
      set y(v) {
        bone.rotation.y = by + v;
      },
      get z() {
        return bone.rotation.z - bz;
      },
      set z(v) {
        bone.rotation.z = bz + v;
      },
    },
    position: {
      get x() {
        return (bone.position?.x ?? 0) - px;
      },
      set x(v) {
        if (bone.position) bone.position.x = px + v;
      },
      get y() {
        return (bone.position?.y ?? 0) - py;
      },
      set y(v) {
        if (bone.position) bone.position.y = py + v;
      },
      get z() {
        return (bone.position?.z ?? 0) - pz;
      },
      set z(v) {
        if (bone.position) bone.position.z = pz + v;
      },
      set(x, y, z) {
        if (!bone.position) return;
        bone.position.x = px + x;
        bone.position.y = py + y;
        bone.position.z = pz + z;
      },
    },
    scale: bone.scale,
  };
}

/**
 * Sync kick deltas across paired bones while preserving each bone's own base
 * Euler (needed for mirrored thighs / arms).
 *
 * @param {Array<{ rotation: { x: number, y: number, z: number } }>} bones
 * @param {Array<{ x?: number, y?: number, z?: number }> | { x?: number, y?: number, z?: number }} [bases]
 *        Per-bone bases, or one shared base applied to all.
 */
export function syncedJoint(bones, bases) {
  const resolved = bones.map((bone, i) => {
    const b = Array.isArray(bases) ? bases[i] ?? {} : bases ?? {};
    return {
      x: b.x ?? bone.rotation.x,
      y: b.y ?? bone.rotation.y,
      z: b.z ?? bone.rotation.z,
    };
  });
  bones.forEach((bone, i) => {
    bone.rotation.x = resolved[i].x;
    bone.rotation.y = resolved[i].y;
    bone.rotation.z = resolved[i].z;
  });
  const lead = bones[0];
  const leadBase = resolved[0];
  return {
    rotation: {
      get x() {
        return lead.rotation.x - leadBase.x;
      },
      set x(v) {
        bones.forEach((bone, i) => {
          bone.rotation.x = resolved[i].x + v;
        });
      },
      get y() {
        return lead.rotation.y - leadBase.y;
      },
      set y(v) {
        bones.forEach((bone, i) => {
          bone.rotation.y = resolved[i].y + v;
        });
      },
      get z() {
        return lead.rotation.z - leadBase.z;
      },
      set z(v) {
        bones.forEach((bone, i) => {
          bone.rotation.z = resolved[i].z + v;
        });
      },
    },
  };
}
