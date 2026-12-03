/** Decode once during scene preparation. An ordinary ImageData needs no native handle. */
export async function decodeSampledImage(
  url: string,
  dimensionLimit: number,
  signal: AbortSignal,
): Promise<ImageData> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Texture load failed: " + response.status + " " + url);
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  try {
    signal.throwIfAborted();
    if (Math.max(bitmap.width, bitmap.height) > dimensionLimit)
      throw new Error("Texture exceeds device dimension limit");
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    if (!context) throw new Error("Texture decoder is unavailable");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export type SampledPixels = Pick<ImageData, "data" | "width" | "height"> & {
  readonly depth?: number;
};

export async function decodeVolume(
  volume: NonNullable<import("./graph").Stage["volume"]>,
  limit: number,
  signal: AbortSignal,
): Promise<SampledPixels> {
  const { width, height, depth, url } = volume;
  if (![width, height, depth].every((n) => Number.isSafeInteger(n) && n >= 1 && n <= limit))
    throw new Error("Invalid sampled volume dimensions");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Volume load failed: " + response.status + " " + url);
  const bytes = new Uint8ClampedArray(await response.arrayBuffer());
  if (bytes.length !== width * height * depth * 4)
    throw new Error("Invalid sampled RGBA volume length");
  return { width, height, depth, data: bytes };
}
export function uploadSampledImage(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  sampler: GPUSampler,
  image: SampledPixels,
) {
  const size = { width: image.width, height: image.height, depthOrArrayLayers: image.depth ?? 1 };
  const texture = device.createTexture({
    size,
    dimension: image.depth === undefined ? "2d" : "3d",
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  try {
    device.queue.writeTexture(
      { texture },
      image.data,
      { bytesPerRow: image.width * 4, rowsPerImage: image.height },
      size,
    );
    const group = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: texture.createView() },
        { binding: 1, resource: sampler },
      ],
    });
    return { texture, group };
  } catch (error) {
    texture.destroy();
    throw error;
  }
}
