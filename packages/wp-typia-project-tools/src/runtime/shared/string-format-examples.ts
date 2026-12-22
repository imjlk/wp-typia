// Deterministic sample data shared by block previews and migration inputs.
// These values are never used as defaults for saved content.
const examples = new Map([
  ['date', '2026-01-01'],
  ['date-time', '2026-01-01T00:00:00.000Z'],
  ['email', 'example@example.com'],
  ['hostname', 'example.com'],
  ['ipv4', '192.0.2.1'],
  ['ipv6', '2001:db8::1'],
  ['time', '00:00:00Z'],
  ['uri', 'https://example.com/'],
  ['uuid', '00000000-0000-4000-8000-000000000000'],
]);

export function stringFormatExample(
  format?: string | null,
): string | undefined {
  return format ? examples.get(format) : undefined;
}
