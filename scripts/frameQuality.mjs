// Serialized into the test browser. Sample the scene center so a minimap or
// title overlay cannot make a blank world appear to be a successful capture.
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
  return high - low >= 5;
}
