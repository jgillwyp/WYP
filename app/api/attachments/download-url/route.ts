import { ATTACHMENT_SIGNED_URL_TTL_SECONDS, getForwardedClient, getServiceRoleClient } from '../_shared'

export const runtime = 'nodejs'

/**
 * POST /api/attachments/download-url — a download link for one attachment,
 * made when Download is clicked on Storage Management (2026-12-03). That
 * screen used to make a view link and a download link for every file up
 * front, each its own Storage request; now only the view links are made (in
 * one batch, owner-summary) and the download link waits for the click. A
 * fresh link on each click also can't have expired while the screen sat open.
 *
 * Owner-only, same as owner-summary: identity from the forwarded JWT, then
 * service_role confirms the attachment belongs to one of the caller's own
 * Requests/ToDos before signing anything.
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

  const body = (await request.json().catch(() => ({}))) as { attachmentId?: unknown }
  const attachmentId = typeof body.attachmentId === 'string' ? body.attachmentId : null
  if (!attachmentId) {
    return Response.json({ error: 'bad_request' }, { status: 400 })
  }

  const admin = getServiceRoleClient()
  const { data: row } = await admin
    .from('attachments')
    .select('storage_path, file_name, kind, deleted_at, requests!inner(owner_id)')
    .eq('id', attachmentId)
    .maybeSingle()

  const owner = row
    ? (Array.isArray(row.requests) ? row.requests[0]?.owner_id : (row.requests as { owner_id?: string } | null)?.owner_id)
    : null
  if (!row || owner !== userData.user.id || row.kind !== 'file' || row.deleted_at || !row.storage_path) {
    return Response.json({ error: 'not_found' }, { status: 404 })
  }

  const { data: signed } = await admin.storage
    .from('attachments')
    .createSignedUrl(row.storage_path, ATTACHMENT_SIGNED_URL_TTL_SECONDS, { download: row.file_name ?? 'attachment' })
  if (!signed?.signedUrl) {
    return Response.json({ error: 'sign_failed' }, { status: 500 })
  }
  return Response.json({ url: signed.signedUrl })
}
