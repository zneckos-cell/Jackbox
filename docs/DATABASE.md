# Databasplan

Lokal Supabase Auth och PostgREST har verifierats med riktiga testidentiteter och profil-RLS. Se [lokala kontoprovet](../apps/server/README.md) och [testloggen](TESTING.md). Ingen extern databas har anslutits.

Fas 1 har en första migration för privata profiler och preferenser. `pnpm test:db` tillämpar den i en isolerad Postgres i minnet och provar RLS, kolumnrättigheter och kaskadradering med simulerade Auth-identiteter. Provet täcker SQL. Supabase Auth och PostgREST återstår att verifiera i en fullständig lokal miljö. [SQL-testmiljön](decisions/0006-local-sql-tests.md) · [Profilmigrationen](../supabase/README.md)

Supabase Postgres, Auth, Storage, Realtime är föreslagna. Färdiga SQL-migrationer och RLS måste utvecklas och testas i fas 0–2 efter schema- och behörighetsbeslut. Tabellenamn nedan är utkast. Primärnycklar opaque UUID, foreign keys, constraints, indexes, timestamptz för händelser. Skriv auktoritativa transitions i transaktioner med revision/version.

| Tabell | Centrala fält / relation / constraints |
| --- | --- |
| profiles | account_id PK/FK auth identity, nickname, avatar_ref, visibility default private, created_at; aldrig publika e-postfält |
| user_preferences | account_id PK, locale, sound, drawing_mode, panels, updated_at |
| guest_identities | id PK, credential hash eller verifierad anonym auth identity, expiry, linked_account_id (säker upgrade) |
| rooms | id, code UNIQUE, host_member_id, status, locked, revision, settings JSON schema validated, expires_at |
| room_members | id/player_id, room_id FK, identity_ref (account eller gäst), nickname normalized, role, ready, start_confirmed, joined_at, last_seen, removed_at; unik aktiv identity i rum och normalized nickname |
| game_sessions | id, room_id, game_key, status, revision, phase_key, phase_revision, deadline_at, paused_remaining_ms, settings_frozen, turn_seed, created_at, finished_at |
| session_participants | session_id, member_id, starting_role, turn_index, current_role, eligible_for_total, participation_status, unique session/member |
| rounds | id, session_id, round_index unique within session, chooser_id, prompt_id/custom_text, prompt_locale, status |
| prompt_catalog | id, sv, en, category tags, adult, enabled; index kategorier; safe text |
| relay_chains | id, session_id, chain_index, final_drawing_id |
| relay_steps | id, chain_id, step_index unique, describer_id, drawer_id, instruction, before_revision/ref, after_revision/ref, status |
| drawings | id, session_id, round_id/relay_chain_id, author_member_id, format_version, current_revision, final_revision, final_image_ref, submitted_at, status; unik final per relevant assignment |
| drawing_operations | drawing_id, op_id unique, server_revision unique per drawing, schemaVersion, payload_ref or bounded json, author_id, committed_at |
| drawing_snapshots | id, drawing_id, revision unique per drawing, storage_ref, content_hash, created_at |
| votes | drawing_id, voter_member_id, rating CHECK 1..10, confirmed_at; PK drawing/voter |
| reactions | drawing_id, voter_member_id, reaction_type, created_at; PK drawing/voter/type (delete toggles before freeze) |
| award_results | session_id, category, scope, subject_id, value and rank; support ties |
| player_statistics | account_id PK + derived totals, version, update only from trusted aggregation, idempotent per completed session |
| command_receipts | actor/session + command_id UNIQUE, result, created_at |
| game_events | session_id, revision unique, safe event type/payload, at; internal/full payload not directly exposed |
| jobs/deadlines | session_id, expected_phase_revision, due_at, status; unique job keys, retry/recovery, worker only |
| studio_projects | owner account, document refs, timestamps; optional after local Studio |

Further relational integrity: enforce member/round/drawing belongs to same session and room with composite FKs or validated transactions. CHECK role enums and constraints; resource ID alone not sufficient. Auth identity is bound by backend, never caller-supplied identity. Anonymous guest model must not grant broad access; choose secure anonymous Auth or signed membership/session tokens in phase 0. For freeform text strip control characters, bound size, safe rendering; don't accept raw SVG/HTML uploads.

## RLS / server access matrix
| Data | Guest/member | Host | Server |
| --- | --- | --- | --- |
| Room summary/participants | only own room, sanitized | same + admin commands | full validated |
| Room settings, status | read own room | authorized commands only | transactional write |
| Draw in progress | assigned current canvas only, no others | no special cross-drawing permission if active | validated writes |
| Spectator read | role + room + phase + setting-specific | follows current participant role | grants/revokes |
| Private finals | only authorized viewing phase/gallery; anonymized refs before reveal | same (unless authorized moderation flow) | full, immutable after freeze |
| Votes and reactions | submit own allowed commands; aggregate result reads once allowed | advance/close, cannot inject votes | validate/store/aggregate |
| Account/private prefs | own only | no additional access | explicit limited service tasks |
| Prompt source and used IDs | allowed subset only as appropriate for phase | config | catalog/admin restricted |
| Statistics | own or explicit safe public view | no additional access | idempotent finalization |

No broad SELECT on raw game state, internal events, in-progress ops or vote identity data. Membership-restricted private channels, signed/authorized storage path access only; expiry short for live and sensitive phases, avoid leaked cached URLs, revocation on role switch/kick. Prevent guessing codes with limits, no cross-room privilege; validate both HTTP/API and realtime. Test unauthenticated requests default deny. Auth anon/public keys used only as intended, service-role secret is server only.

## Retention and export

En konkret plan för export, radering, delade bilder och återförsök finns i [ADR 0040](decisions/0040-account-data-lifecycle.md). Lagringstider och hantering av gemensamma verk väntar på beslut.
ÖPPET: propose room TTL e.g. 24 h inactivity for temporary sessions, limited grace and deletion of orphan drafts/ops. Confirm storage cost and retention with Robert; account galleries persistent only as selected, delete/export policies and retention of backups. Guest transfer requires verified original session. Use lifecycle job to remove deleted object refs/files, avoid breaking referenced finals. Account deletion must define what happens to shared relay/artwork and anonymized session records. No advertising/data harvesting. If children ever register publicly, review requirements first.

## Migration process
Commit schema migrations once reviewed by auth/data owner and architect. Apply on fresh test DB, seed illustrative prompts from docs, validate constraints + RLS + hostile cross-room and role tests. Apply on staging only with configuration. Rollback or forward repair documented. No production apply, new project creation or service connection without Robert. Keep secrets out of env example and test logs.
