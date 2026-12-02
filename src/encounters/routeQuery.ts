/**
 * The address-bar query an encounter declares for its own route (`EncounterControls.routeQuery`), kept generic so routing never names a boss: the saved setup is written beside the path while the encounter is the route, and an address that opens the route is read back into the run setup.
 */
import type { EncounterRouteQueryCodec } from '../core/encounters/types';
import type { RouteQuery } from '../hooks/useRouting';
import type { MechanicsConfig } from '../types/simulation';
import { ENCOUNTER_CORE_MODULES, encounterControlsForKind } from './modules';

/** Every parameter any encounter's route query reads or writes, so leaving its route drops them wherever the app goes. */
export const ENCOUNTER_ROUTE_QUERY_PARAMS: readonly string[] = [
  ...new Set(
    ENCOUNTER_CORE_MODULES.flatMap((module) =>
      [module.controls, ...Object.values(module.variantControls ?? {})].flatMap(
        (controls) => controls.routeQuery?.params ?? [],
      ),
    ),
  ),
];

function codecFor(kind: string | null): EncounterRouteQueryCodec | undefined {
  return kind === null ? undefined : encounterControlsForKind(kind)?.routeQuery;
}

export function hasEncounterRouteQuery(kind: string | null): boolean {
  return codecFor(kind) !== undefined;
}

/** The run setup the address's `search` asks of the `kind` route it opens; null when it asks nothing. Never throws. */
export function encounterRouteMechanics(kind: string, search: string): Partial<MechanicsConfig> | null {
  return codecFor(kind)?.read(new URLSearchParams(search)) ?? null;
}

/**
 * The address bar's query: `kind`'s own, from its saved `mechanics`, when the route (`kind`, null for none) declares one, else `fallback` (the Inferno's setup mirror). It owns every encounter parameter and the fallback's, so none is left behind on another route.
 */
export function composeRouteQuery(
  kind: string | null,
  mechanics: Readonly<Partial<MechanicsConfig>>,
  fallback: RouteQuery,
): RouteQuery {
  const codec = codecFor(kind);
  return {
    params: [...new Set([...fallback.params, ...ENCOUNTER_ROUTE_QUERY_PARAMS])],
    query: codec ? codec.write(mechanics) : fallback.query,
  };
}
