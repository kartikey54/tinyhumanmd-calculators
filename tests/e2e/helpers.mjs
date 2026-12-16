// @ts-check
/* Shared helpers for e2e specs.

   stubExternalNetwork: route-block third-party requests so tests aren't
   flaky on network and so console-error filters stay clean. Call this
   inside individual tests (no shared state). */
export async function stubExternalNetwork(page) {
  const blockedHosts = [
    'google-analytics.com',
    'googletagmanager.com',
    'sentry.io',
    'sentry-cdn.com',
    'posthog.com',
    'i.posthog.com',
    'us.i.posthog.com',
    'clarity.ms',
    'ip-api.com',
    'cdn-cgi',
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'supabase.co',
  ];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (blockedHosts.some((h) => url.includes(h))) {
      return route.fulfill({ status: 204, body: '' });
    }
    return route.continue();
  });
}

/* Returns a console-error collector that ignores noise we don't care
   about in chart/dom regression tests. */
export function attachConsoleCollector(page) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (!text) return;
    if (
      /sentry|posthog|google-analytics|gtag|clarity|ip-api|cdn-cgi|favicon|net::ERR/i.test(
        text
      )
    ) {
      return;
    }
    errors.push(text);
  });
  return errors;
}
