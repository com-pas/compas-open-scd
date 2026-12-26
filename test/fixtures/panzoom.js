export default function panzoom() {
  return {
    dispose() {},
    pause() {},
    resume() {},
    moveBy() {},
    zoomAbs() {},
    getTransform() {
      return { x: 0, y: 0, scale: 1 };
    },
  };
}
