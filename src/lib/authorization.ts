export function canChangeUserRole(actorRole: string, currentRole: string, newRole: string): boolean {
  if (actorRole === 'owner') return true;
  return actorRole === 'admin' &&
    !['admin', 'owner'].includes(currentRole) &&
    !['admin', 'owner'].includes(newRole);
}