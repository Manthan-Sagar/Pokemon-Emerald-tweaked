// Serialized into the test browser. Sample the scene center so a minimap or
// title overlay cannot make a blank world appear to be a successful capture,
// and reject flat horizontally banded occlusion spanning the full height.
export function hasSceneDetail(pixels, width, height) {
  if (width < 4 || height < 4 || pixels.length !== width * height * 4) return false;
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let y = Math.floor(height / 4); y < height * 0.75; y++) {
    for (let x = Math.floor(width / 4); x < width * 0.75; x++) {
      const i = (y * width + x) * 4;
      const luma = (pixels[i] * 3 + pixels[i + 1] * 6 + pixels[i + 2]) / 10;
      histogram[Math.round(luma * pixels[i + 3] / 255)]++;
      count++;
    }
  }
  let low = 0, high = 255;
  let trim = count * 0.01;
  while (histogram[low] <= trim) trim -= histogram[low++];
  trim = count * 0.01;
  while (histogram[high] <= trim) trim -= histogram[high--];
  if (high - low < 5) return false;

  // Reject a flat slab whose only contrast comes from horizontal bands/grooves.
  // Exclude the top/bottom right corner where the minimap can sit in either
  // canvas or bottom-up gl.readPixels coordinates, and ignore narrow edge slivers.
  const xStart = Math.floor(width * 0.05);
  const xEndFull = Math.ceil(width * 0.95);
  const xEndCorner = Math.ceil(width * 0.75);
  let prevAnchor = -1;
  let prevDir = 0;
  let reversals = 0;
  for (let y = 0; y < height; y++) {
    const xEnd = y < height * 0.25 || y >= height * 0.75 ? xEndCorner : xEndFull;
    let minL = 255, maxL = 0, sumL = 0, prevL = -1;
    for (let x = xStart; x < xEnd; x++) {
      const i = (y * width + x) * 4;
      const l = (pixels[i] * 3 + pixels[i + 1] * 6 + pixels[i + 2]) / 10 * pixels[i + 3] / 255;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
      sumL += l;
      if (prevL >= 0 && Math.abs(l - prevL) >= 2) return true;
      prevL = l;
    }
    if (maxL - minL >= 10) return true;
    const meanL = sumL / (xEnd - xStart);
    if (prevAnchor < 0) {
      prevAnchor = meanL;
    } else {
      const diff = meanL - prevAnchor;
      if (Math.abs(diff) >= 1) {
        const dir = diff > 0 ? 1 : -1;
        if (prevDir !== 0 && dir !== prevDir) reversals++;
        prevDir = dir;
        prevAnchor = meanL;
      }
    }
  }
  return reversals < 1;
}
