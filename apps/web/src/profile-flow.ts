import { PrivateProfile, type Profiles } from "@jackbox/types";

type Settings = Pick<PrivateProfile, "locale" | "sound" | "drawingMode">;
export type ProfileEdits = Partial<Settings> & { nickname?: string | null };
export type ProfileFlowState = {
  profile: PrivateProfile | null;
  pending: boolean;
  error: "load" | "invalid" | "save" | "accountChanged" | null;
};

// The gateway owns authorization. A response must still match the loaded account.
export function createProfileFlow(profiles: Profiles) {
  let state: ProfileFlowState = { profile: null, pending: false, error: null };
  const snapshot = (): ProfileFlowState => ({
    ...state,
    profile: state.profile ? structuredClone(state.profile) : null,
  });
  async function load() {
    if (state.pending) return false;
    state = { profile: null, pending: true, error: null };
    try {
      state = { ...state, profile: PrivateProfile.parse(await profiles.getMine()) };
      return true;
    } catch (error) {
      state = { ...state, profile: null, error: error instanceof Error && error.message === "accountChanged" ? "accountChanged" : "load" };
      return false;
    } finally {
      state = { ...state, pending: false };
    }
  }
  async function save(edits: ProfileEdits) {
    if (state.pending || !state.profile) return false;
    const current = state.profile;
    if (edits.nickname === null && current.profile?.avatarRef) {
      state = { ...state, error: "invalid" };
      return false;
    }
    const { accountId, ...settings } = current;
    const candidate = {
      accountId,
      locale: edits.locale ?? settings.locale,
      sound: edits.sound ?? settings.sound,
      drawingMode: edits.drawingMode ?? settings.drawingMode,
      profile: edits.nickname === null ? undefined : edits.nickname !== undefined
        ? { ...settings.profile, nickname: edits.nickname } : settings.profile,
    };
    const parsed = PrivateProfile.safeParse(candidate);
    if (!parsed.success) {
      state = { ...state, error: "invalid" };
      return false;
    }
    state = { ...state, pending: true, error: null };
    try {
      const { accountId: _accountId, ...changes } = parsed.data;
      const updated = PrivateProfile.parse(await profiles.updateMine(changes));
      if (updated.accountId !== accountId) {
        state = { ...state, profile: null, error: "save" };
        return false;
      }
      state = { ...state, profile: updated };
      return true;
    } catch (error) {
      state = error instanceof Error && error.message === "accountChanged"
        ? { ...state, profile: null, error: "accountChanged" } : { ...state, error: "save" };
      return false;
    } finally {
      state = { ...state, pending: false };
    }
  }
  return { getState: snapshot, load, save };
}
