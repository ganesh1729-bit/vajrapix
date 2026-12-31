import { isNative } from '../../lib/nativeBridge';
import { useLanguage } from '../../i18n';
import { LanguagePicker } from '../../i18n/LanguagePicker';
import { TactileToggle } from '../../components/common/TactileToggle';
import { ModelTrigger } from '../../components/common/AiModelsDrawer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { clearOfflineCache, hasSession, useUpdatePrompt } from '../../pwa';

function Choice<T extends string>({ title, values, current, choose }: {
  title: string; values: readonly T[]; current: T; choose: (value: T) => void;
}) {
  const { label: translate } = useLanguage();
  return <div role="group" aria-label={title} className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="flex flex-wrap gap-1 rounded-table bg-surface-0 p-1">
      {values.map(value => <button key={value} aria-pressed={current === value} onClick={() => choose(value)}
        className="rounded-control px-2 py-2 capitalize aria-pressed:bg-accent aria-pressed:text-accent-ink sm:px-3">{translate(value)}</button>)}
    </div>
  </div>;
}

export function SettingsView() {
  const busy = useWorkspaceStore(hasSession);
  const { t } = useLanguage();
  const { preference, collapsed, layers, configure, showToast } = useWorkspaceStore();
  return <>
    <header className="space-y-2">
      <h2 className="text-3xl font-bold tracking-tight">{t('Settings')}</h2>
      <p className="text-ink-secondary">{t('Customize your workspace and manage downloads for this browser.')}</p>
    </header>
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <section className="space-y-5">
        <h2>{t('Appearance & Workspace')}</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('Language')}</h3>
          <LanguagePicker />
        </div>
        <Choice title={t('Theme')} values={['light', 'dark', 'system'] as const} current={preference}
          choose={value => configure({ preference: value })} />
        <Choice title={t('Sidebar default')} values={['expanded', 'collapsed']} current={collapsed ? 'collapsed' : 'expanded'}
          choose={value => configure({ collapsed: value === 'collapsed' })} />
        <div className="border-t border-border-subtle pt-4">
          <TactileToggle label={t('3D Layer Stack')} checked={layers} onChange={value => configure({ layers: value })} />
        </div>
      </section>
      <section className="flex flex-col items-start gap-4">
        <div>
          <h2>{t('Local AI Models & Storage')}</h2>
          <p className="max-w-prose">{t('Choose models and manage downloads cached in this browser.')}</p>
        </div>
        <ModelTrigger />
        {!isNative() && <div className="flex flex-wrap gap-2 text-xs">
          <button className="rounded-control border border-border-subtle px-3 py-2 font-semibold hover:bg-surface-2"
            onClick={async () => {
              try {
                if (useUpdatePrompt.getState().available) {
                  useUpdatePrompt.setState({ visible: true });
                  return;
                }
                const registration = await navigator.serviceWorker.getRegistration();
                if (!registration) throw new Error();
                await registration.update();
                showToast(t('Update check complete.'), 'success');
              } catch {
                showToast(t('Update failed. Check your connection and try again.'), 'danger');
              }
            }}>{t('Check for updates')}</button>
          <button disabled={busy} className="rounded-control border border-border-subtle px-3 py-2 font-semibold hover:bg-surface-2 disabled:opacity-50"
            onClick={() => {
              if (!navigator.onLine) return showToast(t('Update failed. Check your connection and try again.'), 'danger');
              void clearOfflineCache().catch(() => showToast(t('Update failed. Check your connection and try again.'), 'danger'));
            }}>{t('Clear offline cache & reload')}</button>
        </div>}
        <div className="mt-auto w-full space-y-3 border-t border-border-subtle pt-4">
          <p className="max-w-prose">{t('Workspace preferences are saved locally. Resetting them leaves your images and cached models unchanged.')}</p>
          <button className="rounded-table border border-border-subtle px-4 py-2 font-semibold hover:bg-surface-2" onClick={() => {
            configure({ preference: 'system', collapsed: false, layers: true });
            showToast(t('Preferences reset. Images and cached models are unchanged.'), 'success');
          }}>{t('Reset Local Preferences')}</button>
        </div>
      </section>
    </div>
  </>;
}
