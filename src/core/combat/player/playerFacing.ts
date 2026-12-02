import type { NpcActor } from '../../actors/NpcActor';
import type { PlayerActor } from '../../actors/PlayerActor';
import { exactBearing } from '../../coordinates';

export function facePlayerTowardNpc(player: PlayerActor, npc: NpcActor): void {
  const npcCenterX = npc.position[0] + npc.size / 2;
  const npcCenterY = npc.position[1] + npc.size / 2;
  const playerCenterX = player.position[0] + 0.5;
  const playerCenterY = player.position[1] + 0.5;
  const faceDx = npcCenterX - playerCenterX;
  const faceDy = npcCenterY - playerCenterY;
  if (faceDx === 0 && faceDy === 0) return;
  player.facing = exactBearing(faceDx, faceDy);
}
