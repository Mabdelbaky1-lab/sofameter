/** The worker is a file of its own on the web, and sits inside the page in the one-file version. */
export async function startWorker(): Promise<Worker> {
  const { default: Make } = import.meta.env.MODE === 'single' ? await import('./worker.ts?worker&inline') : await import('./worker.ts?worker');
  return new Make();
}
