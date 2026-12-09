const _customElementsDefine = window.customElements.define;
window.customElements.define = (name, cl, conf) => {
  if (!customElements.get(name)) {
    _customElementsDefine.call(window.customElements, name, cl, conf);
  }
};

if ('serviceWorker' in navigator) {
  const hasServiceWorkerController = Boolean(
    navigator.serviceWorker.controller
  );
  let reloadingForServiceWorkerUpdate = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hasServiceWorkerController && !reloadingForServiceWorkerUpdate) {
      reloadingForServiceWorkerUpdate = true;
      window.location.reload();
    }
  });

  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then(registration => registration.update());
}

const openScd = document.querySelector("open-scd");
window.addEventListener("beforeunload", e => {
  if (openScd && openScd.doc) {
    e.preventDefault();
    return e.returnValue = "Are you sure you want to exit?";
  }
});
