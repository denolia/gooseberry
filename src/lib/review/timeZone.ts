const TIME_ZONE_HEADER = "X-Study-Time-Zone";

export function requestTimeZone(request: Request) {
  return request.headers.get(TIME_ZONE_HEADER);
}

function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

// Read the device zone for each request, including retries and resumed tabs.
export function fetchStudy(url: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  const zone = deviceTimeZone();
  if (zone) headers.set(TIME_ZONE_HEADER, zone);
  return fetch(url, { ...init, headers });
}

// Set lists don't include the server's next reset. Use the device's calendar
// to schedule their refresh, including on 23- and 25-hour days.
function nextLocalReset() {
  const now = new Date();
  const reset = new Date(now);
  reset.setHours(2, 0, 0, 0);
  if (reset <= now) reset.setHours(26, 0, 0, 0);
  return reset.getTime();
}

export function watchStudyDay(
  refresh: (zoneChanged: boolean) => void,
  {
    nextStartAt,
    refreshOnFocus = false,
  }: { nextStartAt?: string; refreshOnFocus?: boolean } = {},
) {
  let zone = deviceTimeZone();
  let reset = nextStartAt ? Date.parse(nextStartAt) : nextLocalReset();
  let timer: ReturnType<typeof setTimeout>;

  // Browsers have no time-zone change event. Check locally at minute boundaries
  // and on wake, without polling the server.
  function check(focused = false) {
    clearTimeout(timer);
    if (window.document?.visibilityState === "hidden") return;
    const current = deviceTimeZone();
    const changed = current !== zone;
    if (changed || Date.now() >= reset) {
      zone = current;
      reset = nextLocalReset();
      refresh(changed);
    } else if (focused && refreshOnFocus) {
      refresh(false);
    }
    const now = Date.now();
    timer = setTimeout(check, Math.min(60_000 - (now % 60_000), reset - now));
  }
  const focus = () => check(true);
  const visibility = () => check();
  window.addEventListener("focus", focus);
  window.document?.addEventListener("visibilitychange", visibility);
  check();
  return () => {
    clearTimeout(timer);
    window.removeEventListener("focus", focus);
    window.document?.removeEventListener("visibilitychange", visibility);
  };
}
