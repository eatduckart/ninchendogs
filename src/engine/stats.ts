/**
 * Numbers for the dev overlay. Instrumentation is only created the first time someone asks,
 * so ordinary play pays nothing for it.
 */
import type { Engine } from '@babylonjs/core/Engines/engine';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';
import type { ViewStats } from './types';

/** Rough GPU memory for the scene's textures: RGBA8 with a full mip chain where mipmapped. */
function textureMemoryMB(scene: Scene): number {
  let bytes = 0;
  for (const texture of scene.textures) {
    const { width, height } = texture.getSize();
    const faces = texture.isCube ? 6 : 1;
    const mips = texture.noMipmap ? 1 : 4 / 3;
    bytes += width * height * 4 * faces * mips;
  }
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export interface StatsProbe {
  read(): ViewStats;
  dispose(): void;
}

export function createStatsProbe(engine: Engine, scene: Scene): StatsProbe {
  let instrumentation: SceneInstrumentation | null = null;
  let renderer: string | null = null;
  return {
    read() {
      if (!instrumentation) {
        instrumentation = new SceneInstrumentation(scene);
        instrumentation.captureFrameTime = true;
      }
      renderer ??= engine.getGlInfo().renderer;
      const frameMs = instrumentation.frameTimeCounter.lastSecAverage || engine.getDeltaTime();
      return {
        fps: Math.round(engine.getFps()),
        frameMs: Math.round(frameMs * 10) / 10,
        drawCalls: instrumentation.drawCallsCounter.current,
        activeMeshes: scene.getActiveMeshes().length,
        triangles: Math.round(scene.getActiveIndices() / 3),
        textureMemoryMB: textureMemoryMB(scene),
        renderer,
        hardwareScaling: engine.getHardwareScalingLevel(),
      };
    },
    dispose() {
      instrumentation?.dispose();
      instrumentation = null;
    },
  };
}
