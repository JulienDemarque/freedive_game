/** 2D side-view prototype barrel. */

export {
  forwardFromPitch,
  stepPitch2d,
  stepPhysics2d,
  freefallAssistY2d,
  isUnderwater2d,
} from "./physics2d.js";

export {
  BODY_LEN_M,
  DIVER_DRAW_SCALE,
  STATIONS,
  buildCenterline,
  lateralAt,
  drawDiver,
  idleAmp,
  frameFocus,
  loadDiverSprites,
  spritesReady,
} from "./diver.js";

export {
  createWorld2d,
  updateWorld2d,
  focusWorld2d,
  drawWorld2d,
  drawJellyfish2d,
  drawScreenVeil,
  fillScreenFog,
  drawNearForeground,
  PARALLAX,
  parallaxShift,
} from "./world.js";

export {
  flow2d,
  createJellyfish2d,
  drawFlowViz2d,
  diverFlowDelta2d,
} from "./flow-life.js";

export {
  PX_PER_M,
  ZOOM_FULL,
  ZOOM_CLOSE,
  createCamera2d,
  updateCamera2d,
  frameCameraOnDiver,
  applyCameraTransform,
  viewBounds,
  titleCameraY,
} from "./camera2d.js";

export {
  createJuice2d,
  addCrestJuice,
  updateJuice2d,
  shakeOffset,
  drawJuice2d,
} from "./juice.js";
