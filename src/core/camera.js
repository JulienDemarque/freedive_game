import { freefallBlend } from "./buoyancy.js";
import { damp } from "./math.js";

/**
 * Playable OTS framing — closer than legacy sim CAM_OFFSET so the monofin
 * silhouette fills a readable share of the phone/desktop frame.
 */
export const OTS_CAM_OFFSET = Object.freeze({ x: 0.48, y: 1.58, z: 2.25 });

/** Shoulder-cam Z pull-back scale from free-fall + speed. */
export function cameraPullScale(depth, speed) {
  const ff = freefallBlend(depth);
  return 1 + ff * 0.15 + Math.min(speed, 10) * 0.015;
}

/** Look-ahead distance along facing. */
export function lookAheadDistance(speed) {
  return 1.65 + speed * 0.12;
}

/** Extra look-down bias in free-fall. */
export function lookDownBias(depth) {
  return -0.05 - freefallBlend(depth) * 0.22;
}

/** Target FOV for speed / depth feel. */
export function targetFov(depth, speed) {
  return 42 + Math.min(speed, 10) * 0.25 + freefallBlend(depth) * 1.4;
}

/**
 * Apply over-the-shoulder follow (mutates camera + lookSmooth).
 * Expects Three.js Vector3 / Camera / Quaternion-like objects.
 */
export function updateOverTheShoulderCamera({
  camera,
  diverPosition,
  diverQuaternion,
  forward,
  velocityLength,
  depth,
  dt,
  lookReady,
  camOffset = OTS_CAM_OFFSET,
  tmp,
  camPos,
  lookTarget,
  lookSmooth,
}) {
  const speed = velocityLength;
  const ff = freefallBlend(depth);

  tmp.set(camOffset.x, camOffset.y, camOffset.z * cameraPullScale(depth, speed));
  tmp.applyQuaternion(diverQuaternion);
  camPos.copy(diverPosition).add(tmp);

  forward.set(0, 0, -1).applyQuaternion(diverQuaternion);
  lookTarget
    .copy(diverPosition)
    .add(forward.multiplyScalar(lookAheadDistance(speed)));
  lookTarget.y += lookDownBias(depth);

  let ready = lookReady;
  if (!ready) {
    lookSmooth.copy(lookTarget);
    camera.position.copy(camPos);
    ready = true;
  } else {
    const posL = 4.4 + Math.min(speed, 8) * 0.12;
    camera.position.x = damp(camera.position.x, camPos.x, posL, dt);
    camera.position.y = damp(camera.position.y, camPos.y, posL, dt);
    camera.position.z = damp(camera.position.z, camPos.z, posL, dt);
    lookSmooth.x = damp(lookSmooth.x, lookTarget.x, 5.5, dt);
    lookSmooth.y = damp(lookSmooth.y, lookTarget.y, 5.5, dt);
    lookSmooth.z = damp(lookSmooth.z, lookTarget.z, 5.5, dt);
  }

  camera.lookAt(lookSmooth);
  camera.fov = damp(camera.fov, targetFov(depth, speed), 3, dt);
  camera.updateProjectionMatrix();

  return ready;
}
