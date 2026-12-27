export interface IdentityDeletionTarget {
  firebaseProjectId: string;
  firebaseUid: string;
}

export function planCanonicalAccountDeletion(input: {
  canonicalUid: string;
  identities: IdentityDeletionTarget[];
  currentProjectId: string;
  accessToProjects: ReadonlySet<string>;
}) {
  const externalKnownProjects = input.identities
    .filter((identity) => identity.firebaseProjectId !== input.currentProjectId)
    .map((identity) => identity.firebaseProjectId);

  return {
    canonicalUid: input.canonicalUid,
    revokeInProject: input.identities.filter((identity) => input.accessToProjects.has(identity.firebaseProjectId)),
    pendingProjectDeletion: input.identities.filter((identity) => !input.accessToProjects.has(identity.firebaseProjectId)),
    externalKnownProjects: [...new Set(externalKnownProjects)],
  };
}
