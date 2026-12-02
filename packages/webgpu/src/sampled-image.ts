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

export function uploadSampledImage(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  sampler: GPUSampler,
  image: Pick<ImageData, "data" | "width" | "height">,
) {
  const size = { width: image.width, height: image.height };
  const texture = device.createTexture({
    size,
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  try {
    device.queue.writeTexture({ texture }, image.data, { bytesPerRow: image.width * 4 }, size);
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
