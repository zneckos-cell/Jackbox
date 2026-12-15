import { PrivateProfile, Subject, type Profiles } from "@jackbox/types";

export type ProfileChanges = Omit<PrivateProfile, "accountId">;
export type ProfileStore = {
  read(accountId: PrivateProfile["accountId"]): Promise<unknown>;
  write(accountId: PrivateProfile["accountId"], changes: ProfileChanges): Promise<unknown>;
};

// The identity function must be supplied by a trusted server authentication adapter.
// The store must enforce account ownership atomically on every write.
export function createPrivateProfiles(
  identity: () => Promise<unknown>,
  store: ProfileStore,
): Profiles {
  async function account() {
    const subject = Subject.safeParse(await identity());
    if (!subject.success || subject.data.kind !== "account") throw Error("profileDenied");
    return subject.data.accountId;
  }
  function owned(value: unknown, accountId: PrivateProfile["accountId"]) {
    const profile = PrivateProfile.parse(value);
    if (profile.accountId !== accountId) throw Error("profileDenied");
    return profile;
  }
  return {
    async getMine() {
      const id = await account();
      return owned(await store.read(id), id);
    },
    async updateMine(changes) {
      const id = await account();
      // Strict parsing rejects identity fields and unknown properties at runtime.
      const parsed = PrivateProfile.omit({ accountId: true }).parse(changes);
      return owned(await store.write(id, parsed), id);
    },
  };
}
