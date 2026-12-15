import { AccountId, PrivateProfile } from "@jackbox/types";
import type { ProfileStore } from "@jackbox/profiles";
import type { Pool, PoolClient } from "pg";

type ProfileRow = {
  nickname: string | null; locale: string | null; sound: boolean | null; drawing_mode: string | null;
};

// This adapter is for a trusted backend pool. The caller must obtain account IDs
// from verified authentication. Never expose the store directly to HTTP clients.
export function createPostgresProfileStore(pool: Pick<Pool, "query" | "connect">): ProfileStore {
  async function read(client: Pick<PoolClient, "query"> | Pick<Pool, "query">, rawId: PrivateProfile["accountId"]) {
    const accountId = AccountId.parse(rawId);
    const result = await client.query<ProfileRow>(`
      select p.nickname, u.locale, u.sound, u.drawing_mode
      from public.profiles p left join public.user_preferences u on u.account_id=p.account_id
      where p.account_id=$1`, [accountId]);
    const row = result.rows[0];
    return PrivateProfile.parse({ accountId,
      ...(row?.nickname ? { profile: { nickname: row.nickname } } : {}),
      locale: row?.locale ?? "sv", sound: row?.sound ?? true, drawingMode: row?.drawing_mode ?? "simple",
    });
  }
  return {
    read: (id) => read(pool, id),
    async write(rawId, changes) {
      const accountId = AccountId.parse(rawId);
      const profile = PrivateProfile.parse({ ...changes, accountId });
      if (profile.profile?.avatarRef) throw Error("unsupportedProfileAvatar");
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(`insert into public.profiles(account_id,nickname) values($1,$2)
          on conflict(account_id) do update set nickname=excluded.nickname`, [accountId, profile.profile?.nickname ?? null]);
        await client.query(`insert into public.user_preferences(account_id,locale,sound,drawing_mode) values($1,$2,$3,$4)
          on conflict(account_id) do update set locale=excluded.locale,sound=excluded.sound,drawing_mode=excluded.drawing_mode`,
        [accountId, profile.locale, profile.sound, profile.drawingMode]);
        const updated = await read(client, accountId);
        await client.query("commit");
        return updated;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally { client.release(); }
    },
  };
}
