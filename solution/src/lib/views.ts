export function mapUser(r: any) {
  return { id: r.id, name: r.name, role: r.role, siteId: r.site_id || null, receiverId: r.receiver_id || null, active: !!r.active };
}
export function mapItem(r: any) {
  return { id: r.id, residentId: r.resident_id, siteId: r.site_id, categoryId: r.category_id, title: r.title, qty: r.qty, condition: r.condition, intent: r.intent, description: r.description, status: r.status, rejectReason: r.reject_reason || null, returnCount: r.return_count || 0, createdAt: r.created_at, updatedAt: r.updated_at };
}
export function mapPhoto(r: any) {
  return { id: r.id, ownerType: r.owner_type, ownerId: r.owner_id, mime: r.mime, width: r.width, height: r.height, bytes: r.bytes, sha256: r.sha256, createdAt: r.created_at, mainUrl: "/api/photos/" + r.id + "?variant=main", thumbUrl: "/api/photos/" + r.id + "?variant=thumb" };
}
export function mapAmendment(r: any) {
  let patch = null;
  try { patch = r.patch_json ? JSON.parse(r.patch_json) : null; } catch (e) { patch = r.patch_json; }
  return { id: r.id, itemId: r.item_id, actorId: r.actor_id, note: r.note, patch, createdAt: r.created_at, requestId: r.request_id || null };
}
export function mapAppointment(r: any, extra?: any) {
  return Object.assign({ id: r.id, itemId: r.item_id, residentId: r.resident_id, siteId: r.site_id, slotStart: r.slot_start, slotEnd: r.slot_end, buildingId: r.building_id, route: r.route, status: r.status, pickerId: r.picker_id || null, taskId: r.task_id || null, createdAt: r.created_at, updatedAt: r.updated_at, cancelledBy: r.cancelled_by || null, cancelReason: r.cancel_reason || null }, extra || {});
}
export function mapTask(r: any, extra?: any) {
  let check = null, handover = null;
  try { check = r.check_json ? JSON.parse(r.check_json) : null; } catch (e) {}
  try { handover = r.handover_json ? JSON.parse(r.handover_json) : null; } catch (e) {}
  return Object.assign({ id: r.id, appointmentId: r.appointment_id, itemId: r.item_id, pickerId: r.picker_id, siteId: r.site_id, status: r.status, assignedAt: r.assigned_at, departedAt: r.departed_at || null, completedAt: r.completed_at || null, returnedAt: r.returned_at || null, returnReason: r.return_reason || null, check, handover }, extra || {});
}
export function mapAssignment(r: any) {
  if (!r) return null;
  return { itemId: r.item_id, receiverId: r.receiver_id, matchedBy: r.matched_by, matchedAt: r.matched_at, transitAt: r.transit_at || null, receivedAt: r.received_at || null };
}
export function mapLedger(r: any) {
  return { id: r.id, userId: r.user_id, delta: r.delta, kind: r.kind, refType: r.ref_type, refId: r.ref_id, reason: r.reason, ruleVersion: r.rule_version || null, requestKey: r.request_key, actorId: r.actor_id, createdAt: r.created_at };
}
export function mapDispute(r: any, photos?: any[]) {
  return { id: r.id, itemId: r.item_id, openedBy: r.opened_by, openerRole: r.opener_role, reason: r.reason, status: r.status, outcome: r.outcome || null, ruledBy: r.ruled_by || null, ruledAt: r.ruled_at || null, ruleNote: r.rule_note || null, createdAt: r.created_at, photos: photos || [] };
}
export function mapOffer(r: any, extra?: any) {
  return Object.assign({ id: r.id, itemA: r.item_a, itemB: r.item_b, proposerId: r.proposer_id, partnerId: r.partner_id, status: r.status, createdAt: r.created_at, closedAt: r.closed_at || null, dealId: r.deal_id || null }, extra || {});
}
export function mapAdjustment(r: any) {
  return { id: r.id, requestedBy: r.requested_by, userId: r.user_id, delta: r.delta, reason: r.reason, status: r.status, reviewedBy: r.reviewed_by || null, reviewedAt: r.reviewed_at || null, createdAt: r.created_at };
}
export function mapAudit(r: any) {
  let before = null, after = null;
  try { before = r.before_json ? JSON.parse(r.before_json) : null; } catch (e) { before = r.before_json; }
  try { after = r.after_json ? JSON.parse(r.after_json) : null; } catch (e) { after = r.after_json; }
  return { id: r.id, actorId: r.actor_id || null, actorRole: r.actor_role || null, action: r.action, objectType: r.object_type || null, objectId: r.object_id || null, itemId: r.item_id || null, before, after, requestId: r.request_id || null, result: r.result, createdAt: r.created_at };
}
export function mapUserRow(db: any, id: string) {
  const r = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return r ? mapUser(r) : null;
}