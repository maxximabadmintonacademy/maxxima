/** Pure policy used by the onboarding UI. Step checkpoints are not consent. */
export const installRecoveryAvailable = ({ mobile, embedded, secure, serviceWorker }) =>
  !mobile || (!embedded && (!secure || !serviceWorker));
export const notificationUnavailable = ({ secure, serviceWorker, push, permission, ios, installed, embedded }) =>
  !embedded && (!ios || installed) && (!secure || !serviceWorker || !push || permission === 'na');
export function resumeIndex(steps, saved, { needsPassword, needsConsent } = {}) {
  const index = id => steps.findIndex(s => s.id === id);
  if (needsPassword && index('pw') >= 0) return index('pw');
  const pos = index(saved);
  if (pos < 0 || steps[pos]?.final) return 0;
  const consent = steps.findIndex(s => s.policy);
  if (needsConsent && consent >= 0 && pos > consent) return consent;
  return pos;
}
export function consentScrollReady(box) {
  return !!(box && box.clientHeight > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 12);
}
