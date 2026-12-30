import { ModelTrigger } from '../../components/common/AiModelsDrawer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

function Choice<T extends string>({ title, values, current, choose }: {
  title: string; values: readonly T[]; current: T; choose: (value: T) => void;
}) {
  return <div role="group" aria-label={title} className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="flex gap-1 rounded-table bg-surface-0 p-1">
      {values.map(value => <button key={value} aria-pressed={current === value} onClick={() => choose(value)}
        className="rounded-control px-2 py-2 capitalize aria-pressed:bg-accent aria-pressed:text-accent-ink sm:px-3">{value}</button>)}
    </div>
  </div>;
}

export function SettingsView() {
  const { preference, collapsed, layers, configure, showToast } = useWorkspaceStore();
  return <>
    <header className="space-y-2">
      <h2 className="text-3xl font-bold tracking-tight">Settings</h2>
      <p className="text-ink-secondary">Customize your workspace and manage downloads for this browser.</p>
    </header>
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <section className="space-y-5">
        <h2>Appearance &amp; Workspace</h2>
        <Choice title="Theme" values={['light', 'dark', 'system'] as const} current={preference}
          choose={value => configure({ preference: value })} />
        <Choice title="Sidebar default" values={['expanded', 'collapsed']} current={collapsed ? 'collapsed' : 'expanded'}
          choose={value => configure({ collapsed: value === 'collapsed' })} />
        <label className="flex items-center justify-between border-t border-border-subtle pt-5 font-semibold">3D Layer Stack
          <input className="size-5 accent-accent" type="checkbox" checked={layers}
            onChange={e => configure({ layers: e.target.checked })} />
        </label>
      </section>
      <section className="flex flex-col items-start gap-4">
        <div>
          <h2>Local AI Models &amp; Storage</h2>
          <p className="max-w-prose">Choose models and manage downloads cached in this browser.</p>
        </div>
        <ModelTrigger />
        <div className="mt-auto w-full space-y-3 border-t border-border-subtle pt-4">
          <p className="max-w-prose">Workspace preferences are saved locally. Resetting them leaves your images and cached models unchanged.</p>
          <button className="rounded-table border border-border-subtle px-4 py-2 font-semibold hover:bg-surface-2" onClick={() => {
            configure({ preference: 'system', collapsed: false, layers: true });
            showToast('Preferences reset. Images and cached models are unchanged.', 'success');
          }}>Reset Local Preferences</button>
        </div>
      </section>
    </div>
  </>;
}
