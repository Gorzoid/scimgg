import type { Mesh3DCommand, RenderCommand } from '../../core/commands';

export interface Mesh3DBuckets {
  readonly opaque: Mesh3DCommand[];
  readonly sorted: Mesh3DCommand[];
  /** `drawOverActor` commands, opaque and translucent alike, in queue order. */
  readonly overActor: Mesh3DCommand[];
  readonly transparent: Mesh3DCommand[];
  readonly noDepth: Mesh3DCommand[];
}

/** Whether a command draws translucently (blended, not writing depth unless `readwrite`). */
export function isTranslucentMesh3D(command: Mesh3DCommand): boolean {
  return command.depth === 'read' || command.blend === 'normal';
}

export function classifyMesh3DCommands(commands: readonly RenderCommand[]): Mesh3DBuckets {
  const opaque: Mesh3DCommand[] = [];
  const sorted: Mesh3DCommand[] = [];
  const overActor: Mesh3DCommand[] = [];
  const transparent: Mesh3DCommand[] = [];
  const noDepth: Mesh3DCommand[] = [];

  for (let i = 0; i < commands.length; i++) {
    const command = commands[i];
    if (command.kind !== 'mesh3d') {
      continue;
    }

    if (command.depth === 'none') {
      noDepth.push(command);
      continue;
    }

    if (command.depth === 'sorted') {
      sorted.push(command);
      continue;
    }

    if (command.drawOverActor) {
      overActor.push(command);
      continue;
    }

    if (isTranslucentMesh3D(command)) {
      transparent.push(command);
      continue;
    }

    opaque.push(command);
  }

  return { opaque, sorted, overActor, transparent, noDepth };
}
