/** UI permissions follow the selected membership, never the account's global role. */
export function resolveTenantUser(account, societyId) {
  if (!account) return null;
  const membership = account.societies?.find(s => Number(s.id) === Number(societyId));
  return { ...account, role: account.isSuperadmin ? "ADMIN" : membership?.role ?? null,
    flatId: membership?.flat_id ?? null, currentSocietyId: societyId };
}
