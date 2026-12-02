/** The average colour (0 to 255 each) of a small patch of the photo around a point (0 to 1 across and down). */
export function sampleColor(
  bitmap: ImageBitmap,
  u: number,
  v: number,
): [number, number, number] {
  const radius = 4;
  const span = radius * 2 + 1;
  const width = Math.min(span, bitmap.width);
  const height = Math.min(span, bitmap.height);
  const x = Math.min(
    Math.max(0, Math.round(u * bitmap.width) - radius),
    bitmap.width - width,
  );
  const y = Math.min(
    Math.max(0, Math.round(v * bitmap.height) - radius),
    bitmap.height - height,
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [128, 128, 128];
  ctx.drawImage(bitmap, x, y, width, height, 0, 0, width, height);

  const data = ctx.getImageData(0, 0, width, height).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const count = width * height;
  for (let i = 0; i < count; i++) {
    r += data[i * 4];
    g += data[i * 4 + 1];
    b += data[i * 4 + 2];
  }
  return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
}
