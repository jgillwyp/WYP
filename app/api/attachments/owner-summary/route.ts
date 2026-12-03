import { createViewUrls, getForwardedClient, getOwnerStorageStatus, getServiceRoleClient } from '../_shared'

export const runtime = 'nodejs'

/**
 * POST /api/attachments/owner-summary — the data source for the Storage
 * Management screen (app/components/StorageManagementForm.tsx, 2026-09-03),
 * converting design/screens/WYP_storage_maintenance_palette1.html to live.
 * Requires an `Authorization: Bearer <token>` header — owner-only, no
 * anonymous or recipient path (unlike the other attachments routes), since
 * this screen is reached only from the signed-in owner's own Account
 * Options.
 *
 * Returns every real `kind = 'file'` attachment across every Request/ToDo
 * the caller owns — not scoped to one requestId, unlike
 * app/api/attachments/list/route.ts — plus the same usedBytes/limitBytes/
 * tier getOwnerStorageStatus() already computes for the upload route, so
 * the screen's own usage bar and the server's own enforcement never
 * disagree.
 *
 * Identity is verified via the forwarded client's own getUser() (RLS-scoped,
 * same as every other route's owner path) before any service_role read
 * happens; service_role is then used for the actual data fetch and signed
 * URLs, matching this file's own established posture (attachments.uploaded_
 * by/owner data spans multiple tables in ways RLS's per-row policies don't
 * cleanly join, and Storage signed URLs need service_role regardless, since
 * migration 026 grants no Storage RLS to authenticated at all).
 *
 * source.isOpen (2026-10-09, owner-reported: "the app was not distinguishing
 * Open items when looking at attachments in Storage Management") — derived
 * from the owning Request/ToDo's own done_date, now also selected. Drives
 * the screen's "Exclude if 'Open'" filter and its per-row "Open" tag; a
 * still-open item's attachment is a worse deletion candidate than a Done
 * item's, since the task it belongs to isn't finished yet.
 */
export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader) {
    return Response.json({ error: 'unauthenticated' }, { status: 401 })
  }

  const forwarded = getForwardedClient(authHeader)
  const { data: userData } = await forwarded.auth.getUser()
  if (!userData.user) {
    return Response.json({ error: 'unauthenticated' }, { status: 401 })
  }
  const ownerId = userData.user.id

  const admin = getServiceRoleClient()

  // 2026-12-03: the storage total and the attachment list now run side by
  // side, the list is one query joined to its owning Request (it used to
  // fetch every Request id and send them all back in the URL), and the view
  // links are made in one Storage call instead of two calls per file. The
  // download link is made only when Download is clicked
  // (/api/attachments/download-url).
  type OwningRequest = {
    owner_id: string
    description: string | null
    contact_id: string | null
    done_date: string | null
    contacts: { display_name: string | null } | { display_name: string | null }[] | null
  }
  const [status, listResult] = await Promise.all([
    getOwnerStorageStatus(admin, ownerId),
    admin
      .from('attachments')
      .select(
        'id, request_id, file_name, size_bytes, mime_type, uploaded_by_label, created_at, storage_path, requests!inner(owner_id, description, contact_id, done_date, contacts(display_name))'
      )
      .eq('requests.owner_id', ownerId)
      .eq('kind', 'file')
      .is('deleted_at', null),
  ])
  const { usedBytes, limitBytes, tier } = status
  const { data: rows, error } = listResult

  if (error || !rows) {
    return Response.json({ error: 'read_failed' }, { status: 500 })
  }

  const viewUrls = await createViewUrls(
    admin,
    rows.map((r) => r.storage_path).filter((p): p is string => !!p)
  )

  const attachments = rows.map((row) => {
    const reqField = row.requests as unknown as OwningRequest | OwningRequest[] | null
    const owningRequest = Array.isArray(reqField) ? reqField[0] : reqField
    const contactField = owningRequest?.contacts
    const contactName = Array.isArray(contactField)
      ? (contactField[0]?.display_name ?? null)
      : (contactField?.display_name ?? null)

    return {
      id: row.id,
      request_id: row.request_id,
      file_name: row.file_name,
      size_bytes: row.size_bytes,
      mime_type: row.mime_type,
      uploaded_by_label: row.uploaded_by_label,
      created_at: row.created_at,
      url: row.storage_path ? (viewUrls.get(row.storage_path) ?? null) : null,
      source: {
        kind: (owningRequest?.contact_id ? 'request' : 'todo') as 'request' | 'todo',
        description: owningRequest?.description ?? '',
        contactName,
        isOpen: !owningRequest?.done_date,
      },
    }
  })

  return Response.json({ usedBytes, limitBytes, tier, attachments })
}
