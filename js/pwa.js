(function(){
  // Service workers require an http/https origin. Do not attempt registration
  // when the application is opened directly with file:// during local testing.
  if('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)){
    window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(err=>console.warn('PWA service worker unavailable:',err.message)));
  }
  let deferredPrompt = null;
  const installButton = document.getElementById('installAppBtn');

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    installButton?.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installButton?.classList.add('hidden');
  });

  document.addEventListener('click', async event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('#installAppBtn');
    if (!button || !deferredPrompt) return;

    const prompt = deferredPrompt;
    deferredPrompt = null;
    button.classList.add('hidden');
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch (error) {
      console.warn('PWA installation prompt failed:', error);
    }
  });
})();
