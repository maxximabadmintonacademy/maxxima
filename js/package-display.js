// Read-only display model. The stored balance and the visible session history
// are separate facts: an imported or scoped history can be incomplete.
export function packageDisplay(pkg, visibleUsed, remaining, historyLoaded = true) {
  const total = Number(pkg?.sessions_total);
  const rawUsed = pkg?.sessions_used;
  const used = rawUsed == null || rawUsed === '' ? null : Number(rawUsed);
  const balance = Number(remaining);
  const known = Number.isFinite(total) && total > 0 && used !== null && Number.isFinite(used)
    && used >= 0 && Number.isFinite(balance) && balance >= 0;
  return {
    used: known ? used : null,
    balance: known ? balance : null,
    total: known ? total : null,
    historyIncomplete: !historyLoaded || !known || !Number.isFinite(visibleUsed) || Math.abs(used - visibleUsed) > 0.005,
  };
}
