// Run against a built playground preview on reference hardware.
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import measurements from "./warp.json";

const [preset, preview, through = "6"] = process.argv.slice(2);
if (!preset || !preview) throw new Error("Usage: bun verify.ts PRESET PREVIEW_URL [LAST_FRAME]");
const lastFrame = Number(through);
if (!Number.isInteger(lastFrame) || lastFrame < 1 || lastFrame > measurements.frames.length)
  throw new Error("LAST_FRAME must be between 1 and " + measurements.frames.length);
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
if (sha256(await readFile(preset)) !== measurements.presetSha256)
  throw new Error("Unexpected preset bytes");

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu"] });
try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
  });
  await page.addInitScript(() => {
    // For this pinned preset the warp is the first render pass on each manual step.
    const textures = new WeakMap<GPUTextureView, GPUTexture>();
    const create = GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture = function (desc) {
      const capture =
        desc.format === "rgba8unorm" && desc.usage & GPUTextureUsage.RENDER_ATTACHMENT;
      return create.call(
        this,
        capture ? { ...desc, usage: desc.usage | GPUTextureUsage.COPY_SRC } : desc,
      );
    };
    const view = GPUTexture.prototype.createView;
    GPUTexture.prototype.createView = function (desc) {
      const result = view.call(this, desc);
      textures.set(result, this);
      return result;
    };
    const state = window as unknown as { armWarp?: boolean; captureWarp?: () => Promise<string> };
    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    const encoderDevices = new WeakMap<GPUCommandEncoder, GPUDevice>();
    const encode = GPUDevice.prototype.createCommandEncoder;
    GPUDevice.prototype.createCommandEncoder = function (desc) {
      const encoder = encode.call(this, desc);
      encoderDevices.set(encoder, this);
      return encoder;
    };
    GPUCommandEncoder.prototype.beginRenderPass = function (desc) {
      const pass = begin.call(this, desc);
      if (!state.armWarp) return pass;
      state.armWarp = false;
      const attachment = Array.from(desc.colorAttachments)[0];
      const tex = textures.get(attachment?.view as GPUTextureView);
      if (!tex || tex.width !== 640 || tex.height !== 400 || tex.format !== "rgba8unorm")
        throw new Error("Unexpected first render target");
      const device = encoderDevices.get(this)!;
      const row = 640 * 4;
      const buffer = device.createBuffer({
        size: row * 400,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      const end = pass.end.bind(pass);
      pass.end = () => {
        end();
        this.copyTextureToBuffer({ texture: tex }, { buffer, bytesPerRow: row }, [640, 400]);
      };
      state.captureWarp = async () => {
        try {
          await buffer.mapAsync(GPUMapMode.READ);
          const bytes = new Uint8Array(buffer.getMappedRange());
          const digest = await crypto.subtle.digest("SHA-256", bytes);
          return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join(
            "",
          );
        } finally {
          buffer.destroy();
        }
      };
      return pass;
    };
  });
  await page.goto(new URL("/?probe&clock=manual", preview).href);
  await page.getByRole("status").filter({ hasText: "Ready" }).waitFor();
  await page.addStyleTag({
    content: "canvas{position:fixed;top:0;left:0;width:640px;height:400px}",
  });
  // Loading a preset renders its first frame immediately in manual mode.
  await page.evaluate(() => {
    (window as unknown as { armWarp: boolean }).armWarp = true;
  });
  await page.getByLabel("MilkDrop preset").setInputFiles(resolve(preset));
  await page.getByRole("status").filter({ hasText: "Loaded ORB - Pastel Primer.milk" }).waitFor();
  for (const frame of measurements.frames.filter((f) => f.frame <= lastFrame)) {
    const hash = await page.evaluate(async (step) => {
      const state = window as unknown as {
        armWarp: boolean;
        captureWarp: () => Promise<string>;
        widmoGraph: { step(): void };
      };
      if (step) {
        state.armWarp = true;
        state.widmoGraph.step();
      }
      if (state.armWarp) throw new Error("No warp draw");
      return state.captureWarp();
    }, frame.frame > 1);
    if (hash !== frame.nativeSha256)
      throw new Error("Frame " + frame.frame + " warp differed: " + hash);
    console.log("Frame " + frame.frame + " warp matched " + hash);
  }
} finally {
  await browser.close();
}
