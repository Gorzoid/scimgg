import type { InterfacePress } from './encounters/types';
import type { EngineAction } from './SimulationEngine';

/** Every interface press a recording holds, in the order they were made (`EngineAction` `interfacePress`). */
export function interfacePressesIn(
  frames: readonly { readonly actions?: readonly EngineAction[] }[],
): InterfacePress[] {
  const presses: InterfacePress[] = [];
  for (const frame of frames) {
    for (const action of frame.actions ?? []) {
      if (action.type !== 'interfacePress') continue;
      presses.push({ interfaceId: action.interfaceId, component: action.component, cycle: action.cycle });
    }
  }
  return presses;
}
