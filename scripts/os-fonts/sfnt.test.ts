import { describe, expect, it } from 'vitest';
import { collectionMember, isCollection, preferredMember } from './sfnt';

function collectionOf(content: string, tag = 'head'): Uint8Array {
  const bytes = new Uint8Array(12 + 4 + 12 + 16 + 8);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('ttcf'), 0);
  view.setUint32(8, 1);
  view.setUint32(12, 16);
  view.setUint32(16, 0x00010000);
  view.setUint16(20, 1);
  bytes.set(new TextEncoder().encode(tag), 28);
  view.setUint32(36, 44);
  view.setUint32(40, content.length);
  bytes.set(new TextEncoder().encode(content), 44);
  return bytes;
}

describe('collectionMember', () => {
  it('recognizes collections', () => {
    expect(isCollection(collectionOf('abcd'))).toBe(true);
    expect(isCollection(new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
  });

  it('extracts a standalone font with relocated tables', () => {
    const member = collectionMember(collectionOf('abcd'), 0);
    const view = new DataView(member.buffer);
    expect(view.getUint32(0)).toBe(0x00010000);
    expect(view.getUint16(4)).toBe(1);
    const offset = view.getUint32(12 + 8);
    expect(new TextDecoder().decode(member.subarray(offset, offset + 4))).toBe('abcd');
  });

  it('empties the listed tables', () => {
    const member = collectionMember(collectionOf('abcd'), 0, new Set(['head']));
    const view = new DataView(member.buffer);
    expect(view.getUint16(4)).toBe(1);
    expect(view.getUint32(12 + 12)).toBe(0);
  });

  it('zeroes the glyph locations instead of removing them', () => {
    const member = collectionMember(collectionOf('abcd', 'loca'), 0, new Set(['loca']));
    const view = new DataView(member.buffer);
    expect(view.getUint32(12 + 12)).toBe(4);
    expect(view.getUint32(12 + 8)).toBeGreaterThan(0);
    expect([...member.subarray(view.getUint32(12 + 8), view.getUint32(12 + 8) + 4)]).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('rejects out-of-range members', () => {
    expect(() => collectionMember(collectionOf('abcd'), 1)).toThrow();
  });

  it('adds empty outline tables to a member that has none', () => {
    const tables = { head: new Uint8Array(54), hvgl: new Uint8Array(8), maxp: new Uint8Array(6) };
    new DataView(tables.maxp.buffer).setUint16(4, 3);
    const tags = Object.keys(tables);
    const bytes = new Uint8Array(12 + tags.length * 16 + 80);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x00010000);
    view.setUint16(4, tags.length);
    let offset = 12 + tags.length * 16;
    tags.forEach((tag, table) => {
      const data = tables[tag as keyof typeof tables];
      bytes.set(new TextEncoder().encode(tag), 12 + table * 16);
      view.setUint32(12 + table * 16 + 8, offset);
      view.setUint32(12 + table * 16 + 12, data.length);
      bytes.set(data, offset);
      offset += Math.ceil(data.length / 4) * 4;
    });
    const member = collectionMember(bytes, 0, new Set(['glyf', 'loca', 'hvgl']));
    const out = new DataView(member.buffer);
    const found = new Map<string, number>();
    for (let table = 0; table < out.getUint16(4); table++) {
      const record = 12 + table * 16;
      found.set(
        new TextDecoder().decode(member.subarray(record, record + 4)),
        out.getUint32(record + 12),
      );
    }
    expect(found.get('hvgl')).toBe(0);
    expect(found.get('glyf')).toBe(0);
    expect(found.get('loca')).toBe(16);
  });
});

describe('preferredMember', () => {
  const members = [
    { family: 'Songti SC', subfamily: 'Black' },
    { family: 'Songti SC', subfamily: 'Regular' },
    { family: 'Songti TC', subfamily: 'Bold' },
    { family: 'Songti TC', subfamily: 'Regular' },
  ];

  it('prefers the Regular face of the family', () => {
    expect(preferredMember(members, 'Songti SC')).toBe(1);
    expect(preferredMember(members, 'Songti TC')).toBe(3);
  });

  it('picks the wanted subfamily', () => {
    expect(preferredMember(members, 'Songti TC', 'Bold')).toBe(2);
    expect(preferredMember(members, 'Songti SC', 'Black')).toBe(0);
  });

  it('falls back to the first member of the family', () => {
    expect(preferredMember([{ family: 'A', subfamily: 'Thin' }], 'A')).toBe(0);
    expect(preferredMember(members.slice(2, 3), 'Songti TC')).toBe(0);
  });

  it('rejects a missing family', () => {
    expect(() => preferredMember(members, 'Other')).toThrow();
  });
});
