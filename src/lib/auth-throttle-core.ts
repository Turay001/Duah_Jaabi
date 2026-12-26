export type ThrottleRow = {
  key: string;
  window_started_at: string;
  fail_count: number;
  blocked_until: string | null;
};

export function throttleKeys(phone: string, ip: string) {
  return {
    loginIp: `login:ip:${ip}`,
    loginPhone: `login:phone:${phone}`,
    registerIp: `reg:ip:${ip}`,
    registerPhone: `reg:phone:${phone}`,
  };
}

export function throttleDecision(
  row: ThrottleRow | null,
  now: Date,
  limit: number,
  windowSeconds: number,
  blockSeconds: number,
) {
  if (row?.blocked_until && new Date(row.blocked_until) > now) {
    return {
      allowed: false,
      failCount: Number(row.fail_count || 0),
      inWindow: true,
      blockedUntil: row.blocked_until,
    };
  }
  const started = row?.window_started_at ? new Date(row.window_started_at) : null;
  const inWindow = Boolean(started && now.getTime() - started.getTime() < windowSeconds * 1000);
  const failCount = inWindow && row ? Number(row.fail_count || 0) : 0;
  if (failCount >= limit) {
    return {
      allowed: false,
      failCount,
      inWindow,
      blockedUntil: new Date(now.getTime() + blockSeconds * 1000).toISOString(),
    };
  }
  return { allowed: true, failCount, inWindow, blockedUntil: null };
}

export function failureUpdate(row: ThrottleRow | null, now: Date, windowSeconds: number) {
  const started = row?.window_started_at ? new Date(row.window_started_at) : null;
  const inWindow = Boolean(started && now.getTime() - started.getTime() < windowSeconds * 1000);
  return {
    window_started_at: inWindow && row ? row.window_started_at : now.toISOString(),
    fail_count: inWindow && row ? Number(row.fail_count || 0) + 1 : 1,
    blocked_until: null as string | null,
  };
}
