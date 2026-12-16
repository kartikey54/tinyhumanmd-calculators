/* TinyHumanMD analytics (open-source build).
   No-op stand-in for the hosted site's analytics loader. It keeps the
   window.TinyTrack API that calculator pages call, but sends nothing
   anywhere and loads no third-party scripts. */
(function () {
  'use strict';
  function noop() {}
  window.TinyTrack = {
    event: noop,
    calcUsed: noop,
    toolView: noop,
    buttonClick: noop,
    formInteraction: noop,
    searchUsed: noop,
    errorOccurred: noop
  };
})();
