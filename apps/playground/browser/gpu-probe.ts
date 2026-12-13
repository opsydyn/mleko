// Browser-only observation. All calls still execute the browser's WebGPU implementation.
export function observeGpu() {
  const stats = {
    textures: 0,
    destroyedTextures: 0,
    buffers: 0,
    destroyedBuffers: 0,
    pipelines: 0,
    destroyedDevices: 0,
    unconfigured: 0,
    adapter: "",
    fallback: false,
  };
  const probe = { stats, loseDevice: () => {} };
  Object.assign(window, { mlekoProbe: probe });
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (descriptor) {
    const info = this.info;
    stats.adapter = [info.vendor, info.architecture, info.description, info.device]
      .filter(Boolean)
      .join(" / ");
    stats.fallback = info.isFallbackAdapter;
    const device = await request.call(this, descriptor);
    probe.loseDevice = () => device.destroy();
    return device;
  };
  const create = GPUDevice.prototype.createBuffer;
  GPUDevice.prototype.createBuffer = function (descriptor) {
    const buffer = create.call(this, descriptor);
    stats.buffers++;
    return buffer;
  };
  const release = GPUBuffer.prototype.destroy;
  GPUBuffer.prototype.destroy = function () {
    stats.destroyedBuffers++;
    return release.call(this);
  };
  const createTexture = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) {
    stats.textures++;
    return createTexture.call(this, d);
  };
  const releaseTexture = GPUTexture.prototype.destroy;
  GPUTexture.prototype.destroy = function () {
    stats.destroyedTextures++;
    return releaseTexture.call(this);
  };
  const syncPipeline = GPUDevice.prototype.createRenderPipeline;
  GPUDevice.prototype.createRenderPipeline = function (d) {
    stats.pipelines++;
    return syncPipeline.call(this, d);
  };
  const pipeline = GPUDevice.prototype.createRenderPipelineAsync;
  GPUDevice.prototype.createRenderPipelineAsync = function (descriptor) {
    stats.pipelines++;
    return pipeline.call(this, descriptor);
  };
  const destroy = GPUDevice.prototype.destroy;
  GPUDevice.prototype.destroy = function () {
    stats.destroyedDevices++;
    return destroy.call(this);
  };
  const unconfigure = GPUCanvasContext.prototype.unconfigure;
  GPUCanvasContext.prototype.unconfigure = function () {
    stats.unconfigured++;
    return unconfigure.call(this);
  };
  return probe;
}

declare global {
  interface Window {
    readonly mlekoProbe: ReturnType<typeof observeGpu>;
  }
}
