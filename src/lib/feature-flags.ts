// UI switches for schema/RPC capabilities tracked in docs/lovable-schema-requests.md.
// Every flag is off until the corresponding migration is applied.
function enabled(name: string): boolean {
  return import.meta.env?.[name] === "true";
}

export const features = {
  walkInEnrollment: enabled("VITE_FEATURE_WALK_IN"),
  roleManagement: enabled("VITE_FEATURE_ROLE_MANAGEMENT"),
  deletionProcessing: enabled("VITE_FEATURE_DELETION_PROCESSING"),
  suspendedStatus: enabled("VITE_FEATURE_SUSPENDED"),
} as const;
