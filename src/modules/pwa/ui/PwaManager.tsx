import { useEffect, useState } from 'preact/hooks';
import { type Locale, localizeHref, messagesFor } from '@/common/i18n';
import { Button } from '@/common/ui';
import { startupNotice } from '../lib/version';
import './pwa.css';

const STORAGE_KEY = 'fontstay:version';
const CHECK_INTERVAL_MS = 30 * 60 * 1000;

type Toast =
  | { kind: 'update'; version: string | undefined }
  | { kind: 'updated'; from: string; to: string };

const cacheLocale = (worker: ServiceWorker | null | undefined) =>
  worker?.postMessage('CACHE_LOCALE');

const currentVersion = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0');

export function PwaManager({ locale }: { locale: Locale }) {
  const t = messagesFor(locale);
  const [toast, setToast] = useState<Toast>();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();

  useEffect(() => {
    const current = currentVersion();
    let last: string | null = null;
    try {
      last = localStorage.getItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_KEY, current);
    } catch {
      // storage may be unavailable
    }
    const notice = startupNotice(last, current);
    if (notice.kind === 'updated') setToast(notice);
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const offer = async () => {
      let version: string | undefined;
      try {
        const response = await fetch('/version.json', { cache: 'no-store' });
        version = ((await response.json()) as { version?: string }).version;
      } catch {
        version = undefined;
      }
      setToast((existing) =>
        existing?.kind === 'update'
          ? existing
          : { kind: 'update', version: version === currentVersion() ? undefined : version },
      );
    };
    let active: ServiceWorkerRegistration | undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void active?.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    const onTakeover = () => cacheLocale(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', onTakeover);
    void navigator.serviceWorker.ready.then((ready) => cacheLocale(ready.active));
    const watch = (worker: ServiceWorker | null) =>
      worker?.addEventListener('statechange', () => {
        if (worker.state !== 'installed' || !navigator.serviceWorker.controller) return;
        cacheLocale(worker);
        void offer();
      });
    void navigator.serviceWorker
      .register('/sw.js')
      .catch(() => undefined)
      .then((reg) => {
        if (!reg) return;
        active = reg;
        setRegistration(reg);
        if (reg.waiting && navigator.serviceWorker.controller) {
          cacheLocale(reg.waiting);
          void offer();
        }
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        timer = setInterval(() => void reg.update().catch(() => undefined), CHECK_INTERVAL_MS);
      });
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('controllerchange', onTakeover);
    };
  }, []);

  if (!toast) return null;
  const changelog = (since: string) =>
    `${localizeHref('/changelog/', { locale })}?since=${encodeURIComponent(since)}`;

  const apply = () => {
    const waiting = registration?.waiting;
    if (!waiting) {
      location.reload();
      return;
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
      once: true,
    });
    waiting.postMessage('SKIP_WAITING');
  };

  return (
    <div class="ff-toasts" role="status">
      <div class="ff-toast">
        {toast.kind === 'update' ? (
          <>
            <p class="ff-toast__text">
              {toast.version
                ? t.pwa_update_available_version({ version: toast.version })
                : t.pwa_update_available()}
            </p>
            <div class="ff-toast__actions">
              <Button variant="primary" onClick={apply}>
                {t.pwa_update()}
              </Button>
              <a class="ff-link ff-link--tap" href={changelog(currentVersion())}>
                {t.pwa_changelog()}
              </a>
              <Button onClick={() => setToast(undefined)} aria-label={t.pwa_dismiss()}>
                <span aria-hidden="true">×</span>
              </Button>
            </div>
          </>
        ) : (
          <>
            <p class="ff-toast__text">{t.pwa_updated({ from: toast.from, to: toast.to })}</p>
            <div class="ff-toast__actions">
              <a class="ff-link ff-link--tap" href={changelog(toast.from)}>
                {t.pwa_whats_new()}
              </a>
              <Button onClick={() => setToast(undefined)} aria-label={t.pwa_dismiss()}>
                <span aria-hidden="true">×</span>
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
