// Tiny external store used to keep two comparison canvases on the same camera pose.
// Each scene publishes its pose when its own controls move; the other scene applies it without
// echoing back (the source id prevents feedback loops).

export interface CameraPose {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
}

export const DEFAULT_POSE: CameraPose = { px: 250, py: 205, pz: 250, tx: 0, ty: 0, tz: 0 };

class CameraBus {
  pose: CameraPose = { ...DEFAULT_POSE };
  version = 0;
  source = "";

  publish(source: string, pose: CameraPose): void {
    this.pose = { ...pose };
    this.source = source;
    this.version += 1;
  }
}

export const cameraBus = new CameraBus();
