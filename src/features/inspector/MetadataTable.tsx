import { useLanguage } from '../../i18n';
import { useState } from 'react';
import type { BinaryChunkInfo, ParsedMetadata } from '../../types/metadata';

function HexView({ source, chunk, prefix }: { source: ArrayBuffer; chunk: BinaryChunkInfo; prefix: number }) {
  const [page, setPage] = useState(0);
  const size = Math.min(source.byteLength - chunk.offset, chunk.length + prefix);
  const start = chunk.offset + page * 128;
  const bytes = new Uint8Array(source, start, Math.min(size - page * 128, 128));
  return (
    <div className="space-y-2 py-2">
      <p className="text-signal">Hex at 0x{start.toString(16).toUpperCase()}</p>
      <p>{Array.from(bytes, n => n.toString(16).padStart(2, '0')).join(' ')}</p>
      <p>{Array.from(bytes, n => n >= 32 && n < 127 ? String.fromCharCode(n) : '.').join('')}</p>
      {size > 128 && <div className="flex gap-4">
        <button className="p-2 underline disabled:opacity-50" disabled={!page} onClick={() => setPage(page-1)}>Previous</button>
        <button className="p-2 underline disabled:opacity-50" disabled={(page+1)*128 >= size} onClick={() => setPage(page+1)}>Next bytes</button>
      </div>}
    </div>
  );
}

const categories = ['all', 'device', 'location', 'datetime', 'software', 'camera', 'other', 'chunks'];
const limit = 30;
export function MetadataTable({ metadata, source }: { metadata: ParsedMetadata; source: ArrayBuffer }) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const entries = metadata.entries.filter(e =>
    (category === 'all' || category === e.category) && (!query || [e.label,e.key,e.value].some(v => v.toLowerCase().includes(query))));
  const chunks = ['all','chunks'].includes(category) ? metadata.binaryChunks.filter(c =>
    !query || [c.type, c.preview, '0x' + c.offset.toString(16)].some(v => v?.toLowerCase().includes(query))) : [];
  const total = entries.length + chunks.length;
  const start = page * limit;
  const prefix = metadata.format === 'png' ? 12 : metadata.format === 'jpeg' ? 4 : 8;

  return (
    <details className="terminal">
      <summary className="font-semibold text-signal py-2">Tag &amp; chunk explorer · {metadata.entries.length + metadata.binaryChunks.length}</summary>
      <div className="flex flex-wrap gap-2 py-4">
        <input type="search" aria-label={t('Search tags and chunks')} placeholder={t('Search tags and chunks')} value={search}
          onChange={e => { setSearch(e.target.value); setPage(0); }}
          className="min-w-0 flex-1 rounded-control border border-signal bg-matrix p-2 placeholder:text-value" />
        <select aria-label="Filter category" value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}
          className="rounded-control border border-signal bg-matrix p-2 capitalize">
          {categories.map(c => <option key={c} value={c}>{c === 'datetime' ? 'Date/time' : c === 'chunks' ? 'Binary chunks' : c}</option>)}
        </select>
      </div>
      {total === 0 && <p>No matching fields or blocks.</p>}
      {entries.slice(start, start + limit).map(e =>
        <div key={e.key} className="border-t border-signal/30 py-2">
          <span className={e.isSensitive ? 'text-caution' : 'text-signal'}>{e.isSensitive ? '[LEAK]' : '[TAG]'} {e.label}</span>
          {e.value.length > 240 ? <details><summary>{e.value.slice(0, 96)}…</summary><p className="whitespace-pre-wrap">{e.value}</p></details> : <p>{e.value}</p>}
        </div>)}
      {chunks.slice(Math.max(0,start-entries.length), Math.max(0,start+limit-entries.length)).map(c =>
        <details key={c.offset} className="border-t border-signal/30">
          <summary className="py-2">
            <span className={c.isPrivacyMetadata ? 'text-caution' : 'text-signal'}>[CHUNK] {c.type}</span> · 0x{c.offset.toString(16)} · {c.length} B
            {c.isValidCrc !== undefined && <span className={c.isValidCrc ? 'text-signal' : 'text-leak'}> {c.isValidCrc ? 'CRC OK' : 'CRC FAIL'}</span>}
          </summary>
          {c.preview && <p className="whitespace-pre-wrap">{c.preview}</p>}
          <HexView source={source} chunk={c} prefix={c.type === 'Trailing' ? 0 : prefix} />
        </details>)}
      {total > limit && <div className="flex flex-wrap justify-between items-center">
        <button disabled={!page} className="underline p-2 disabled:opacity-50" onClick={() => setPage(page-1)}>Previous</button>
        {page+1} / {Math.ceil(total/limit)}
        <button disabled={start+limit >= total} className="underline p-2 disabled:opacity-50" onClick={() => setPage(page+1)}>Next</button>
      </div>}
    </details>
  );
}
