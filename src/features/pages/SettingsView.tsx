import { ModelTrigger } from '../../components/common/AiModelsDrawer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

function Choice<T extends string>({ title, values, current, choose }: {
  title: string; values: readonly T[]; current: T; choose: (value: T) => void;
}) {
  return <div role="group" aria-label={title} className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="flex gap-1 rounded-table bg-surface-0 p-1">
      {values.map(value => <button key={value} aria-pressed={current === value} onClick={() => choose(value)}
        className="rounded-control px-3 py-2 capitalize aria-pressed:bg-accent aria-pressed:text-accent-ink">{value}</button>)}
    </div>
  </div>;
}

export function SettingsView() {
  const { preference, collapsed, layers, configure, showToast } = useWorkspaceStore();
  return <main className="info-page">
    <h2 className="text-3xl font-bold">Settings</h2>
    <p>Everything here is stored in this browser only.</p>
    <section className="space-y-5">
      <Choice title="Theme" values={['light', 'dark', 'system'] as const} current={preference}
        choose={value => configure({ preference: value })} />
      <Choice title="Sidebar default" values={['expanded', 'collapsed']} current={collapsed ? 'collapsed' : 'expanded'}
        choose={value => configure({ collapsed: value === 'collapsed' })} />
      <label className="flex items-center justify-between font-semibold">3D Layer Stack
        <input className="size-5 accent-accent" type="checkbox" checked={layers}
          onChange={e => configure({ layers: e.target.checked })} />
      </label>
    </section>
    <section className="flex flex-wrap items-center justify-between gap-3">
      <div><h2>Local AI Models</h2><p>Manage cached downloads on this device.</p></div>
      <ModelTrigger />
    </section>
    <button className="rounded-table border border-border-subtle bg-surface-1 px-4 py-3 font-semibold" onClick={() => {
      configure({ preference: 'system', collapsed: false, layers: true });
      showToast('Preferences reset. Images and cached models are unchanged.', 'success');
    }}>Reset Local Preferences</button>
  </main>;
}
