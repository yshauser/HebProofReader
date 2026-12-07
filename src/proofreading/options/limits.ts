/** Hard limits for user-supplied configuration (also applied to imported profiles, which are untrusted). */
export const OPTION_LIMITS = {
  maxGroups: 500,
  maxVariantsPerGroup: 50,
  maxTermLength: 100,
  maxWords: 5000,
} as const;
