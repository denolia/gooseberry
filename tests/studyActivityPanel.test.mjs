import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { loadSourceModule } from "./helpers/sourceModule.mjs";
import { i18n } from "./helpers/i18n.mjs";

const base = {
  studyDay: { timeZone: "UTC", nextStartAt: "2026-11-11T02:00:00Z" },
  today: { date: "2026-11-10", completions: 27, leaves: 1, progress: 7 },
  totalLeaves: 4,
  currentStreak: 2,
  longestStreak: 3,
  days: [
    { date: "2026-11-09", completions: 0, leaves: 0 },
    { date: "2026-11-10", completions: 27, leaves: 1 },
  ],
};
function render(query, component = "StudyActivityPanel") {
  const panel = loadSourceModule(
    "src/components/review/StudyActivityPanel.tsx",
    {
      "@/i18n/client": i18n,
      "./useStudyActivity": { useStudyActivity: () => query },
      "./StudyActivityPanel.module.css": { default: {} },
    },
  );
  return renderToStaticMarkup(createElement(panel[component]));
}

test("Study Sets keeps lifetime leaves and the current streak on a fresh day", () => {
  const data = {
    ...base,
    today: { date: "2026-11-11", completions: 0, leaves: 0, progress: 0 },
  };
  const html = render({ data }, "StudyActivityCounters");
  assert.match(html, /<strong aria-hidden="true">4<\/strong>/);
  assert.match(html, /<strong aria-hidden="true">2<\/strong>/);
});

test("activity summary shows lifetime leaves alongside daily progress and history", () => {
  const html = render({ data: base });
  assert.match(html, /role="img" aria-label="4 leaves in total"/);
  assert.match(html, /<strong>7<\/strong><span>\/ 20<\/span>/);
  assert.match(html, /role="img" aria-label="2 day streak"/);
  assert.match(
    html,
    /role="progressbar"[^>]*aria-valuemin="0"[^>]*aria-valuemax="20"[^>]*aria-valuenow="7"[^>]*aria-label="Progress toward the next leaf"/,
  );
  assert.match(html, /aria-valuetext="27 saved exercises today · 7\/20/);
  assert.doesNotMatch(html, /<p>27 saved exercises today/);
  assert.match(html, /data-level="0"/);
  assert.match(html, /data-level="3"/);
  assert.match(html, /<table>/);
  assert.match(
    html,
    /<th scope="row"><time dateTime="2026-11-09">2026-11-09<\/time><\/th><td>0<\/td><td>0<\/td>/,
  );
  assert.match(html, /4 leaves earned/);
  assert.match(html, /Longest streak: 3 days/);
});

test("the activity calendar starts each column on Monday across month and year boundaries", () => {
  const days = Array.from({ length: 365 }, (_, index) => ({
    date: new Date(Date.UTC(2025, 11, 31 + index)).toISOString().slice(0, 10),
    completions: 0,
    leaves: 0,
  }));
  const html = render({ data: { ...base, days } });
  assert.match(html, />Mon<.*>Wed<.*>Fri<.*>Sun</);
  assert.match(html, />Jan<.*>Feb</);
  assert.equal(html.match(/data-level=/g).length, days.length);
  // The first row and column hold labels.
  assert.match(html, /grid-column:2;grid-row:4" title="2025-12-31/);
  assert.match(html, /grid-column:2;grid-row:5" title="2026-01-01/);
  assert.match(html, /grid-column:2;grid-row:8" title="2026-01-04/);
  assert.match(html, /grid-column:3;grid-row:2" title="2026-01-05/);
  assert.match(html, /grid-column:54;grid-row:4" title="2026-12-30/);
});

test("empty, loading and failed activity never invent rewards and failures offer retry", () => {
  assert.match(render({}), /Loading activity/);
  const html = render({ isError: true, refetch() {} });
  assert.match(html, /Could not load your activity/);
  assert.match(html, />Retry<\/button>/);
  assert.doesNotMatch(html, /role="progressbar"/);
  assert.match(
    render({
      data: {
        ...base,
        today: { ...base.today, completions: 0, leaves: 0, progress: 0 },
      },
    }),
    /0 saved exercises today/,
  );
  assert.match(
    render({ data: base, isError: true }),
    /Showing the last confirmed progress/,
  );
});
