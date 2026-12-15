import { ChainId, PlayerId, type Settings } from "@jackbox/types";

type RelaySettings = NonNullable<Settings["relaySettings"]>;
export type RelayAssignment = Readonly<{
  chainId: ChainId;
  step: number;
  describerId: PlayerId;
  drawerId: PlayerId;
  lockPrevious: boolean;
}>;

// The host supplies the locked, ordered roster and stable chain IDs at session start.
// The resulting plan stays internal to the authority until each view is authorized.
export function planRelay(
  roster: readonly PlayerId[],
  chainIds: readonly ChainId[],
  settings: Pick<RelaySettings, "mode" | "lockPrevious">,
): readonly (readonly RelayAssignment[])[] {
  const players = roster.map((id) => PlayerId.parse(id));
  const chains = chainIds.map((id) => ChainId.parse(id));
  const n = players.length;
  if (n < 2 || n > 12 || new Set(players).size !== n ||
    (settings.mode !== "shared" && settings.mode !== "parallel") ||
    typeof settings.lockPrevious !== "boolean" ||
    chains.length !== (settings.mode === "shared" ? 1 : n) || new Set(chains).size !== chains.length)
    throw Error("invalidRelayPlan");

  return Object.freeze(Array.from({ length: n }, (_, step) => Object.freeze(chains.map((chainId, j) => {
    const describerId = players[(j + step) % n];
    const drawerId = players[(j + step + 1) % n];
    if (!describerId || !drawerId) throw Error("invalidRelayPlan");
    return Object.freeze({ chainId, step, describerId, drawerId, lockPrevious: settings.lockPrevious });
  }))));
}
