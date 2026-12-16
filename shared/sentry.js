/* TinyHumanMD error reporting (open-source build).
   The hosted site reports errors to its own Sentry project. This build
   reports nothing: if a Sentry loader is present on the page, the SDK is
   initialised with enabled:false so no events, sessions or client
   reports are sent. */
(function () {
  'use strict';
  var sentry = window.Sentry;
  if (!sentry || typeof sentry.onLoad !== 'function') return;
  try {
    sentry.onLoad(function () {
      window.Sentry.init({
        enabled: false,
        autoSessionTracking: false,
        sendClientReports: false,
        tracesSampleRate: 0
      });
    });
  } catch (e) { /* noop */ }
})();
