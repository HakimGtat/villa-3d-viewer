// News about files that are still on their way.
//   modelloaded: a 3D model replaced its stand-in (detail: { file })
//   idle:        nothing is being loaded any more
export const loading = new EventTarget();
let pending = 0;

export const isLoading = () => pending > 0;

// Watches a download. A failure is reported once and gives null, never an error.
export function track(promise, what) {
  pending++;
  return promise
    .catch(error => {
      console.warn(`Could not load ${what}, so a simple version is shown.`, error?.message ?? error);
      return null;
    })
    .finally(() => {
      pending--;
      // Wait a moment so whoever asked for the file can use it first.
      setTimeout(() => { if (!pending) loading.dispatchEvent(new Event('idle')); });
    });
}
