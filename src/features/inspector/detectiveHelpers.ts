import type { InspectResult } from '../../types/metadata';

export function buildForensicReportJson(report: InspectResult): string {
  return JSON.stringify(report, (_key, value: unknown) =>
    value instanceof Uint8Array ? { byteLength: value.length, omitted: true } : value, 2);
}
