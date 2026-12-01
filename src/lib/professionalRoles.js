export const PROFESSIONAL_ROLES = [
  { value: 'actor', label: 'Actor' },
  { value: 'director', label: 'Director' },
  { value: 'producer', label: 'Producer' },
  { value: 'writer', label: 'Writer' },
  { value: 'cinematographer', label: 'Cinematographer' },
  { value: 'editor', label: 'Editor' },
  { value: 'composer', label: 'Composer' },
  { value: 'costume_designer', label: 'Costume Designer' },
  { value: 'production_designer', label: 'Production Designer' },
  { value: 'critic', label: 'Film Critic / Reviewer' },
  { value: 'other', label: 'Other' },
];

export function professionalRoleLabel(value) {
  return PROFESSIONAL_ROLES.find((role) => role.value === value)?.label
    || String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

export function isCriticOnlyUser(user) {
  const roles = Array.isArray(user?.professional_roles) ? user.professional_roles : [];
  return roles.includes('critic') && roles.length === 1;
}

export function getProDashboardPath(user, effectiveRole = null) {
  const role = effectiveRole || user?.role;
  if (role === 'admin' || role === 'admin_limited') return '/admin';
  if (user?.user_metadata?.default_dashboard) return user.user_metadata.default_dashboard;
  if (role === 'professional') {
    return isCriticOnlyUser(user) ? '/critic-dashboard' : '/pro-dashboard';
  }
  if (user?.hasCompany) return '/company/dashboard';
  return '/dashboard';
}
