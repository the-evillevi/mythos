import { describe, expect, it } from 'vitest';

import {
  findSubscriberMatches,
  isWithinOneEdit,
  normalizeText,
  subscriberMatchesQuery,
} from './fuzzy-search';

describe('normalizeText', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalizeText('José Ángel')).toBe('jose angel');
  });
});

describe('isWithinOneEdit', () => {
  it('accepts equal strings', () => {
    expect(isWithinOneEdit('ana', 'ana')).toBe(true);
  });

  it('accepts a single substitution', () => {
    expect(isWithinOneEdit('marta', 'marca')).toBe(true);
  });

  it('accepts a single insertion or deletion', () => {
    expect(isWithinOneEdit('martha', 'marta')).toBe(true);
    expect(isWithinOneEdit('marta', 'martha')).toBe(true);
  });

  it('accepts an adjacent transposition', () => {
    expect(isWithinOneEdit('gabriel', 'gabreil')).toBe(true);
  });

  it('rejects two or more edits', () => {
    expect(isWithinOneEdit('carlos', 'karlas')).toBe(false);
    expect(isWithinOneEdit('ana', 'anita')).toBe(false);
  });
});

describe('subscriberMatchesQuery', () => {
  const ana = { name: 'Ana José García', phoneNumber: '+52 55 1122 3344' };

  it('matches everything on an empty query', () => {
    expect(subscriberMatchesQuery(ana, '   ')).toBe(true);
  });

  it('matches accented names from an unaccented query', () => {
    expect(subscriberMatchesQuery(ana, 'jose')).toBe(true);
  });

  it('tolerates a single typo in a name word', () => {
    expect(subscriberMatchesQuery({ name: 'Martha López' }, 'marta')).toBe(true);
  });

  it('matches a partial phone by digits, ignoring formatting', () => {
    expect(subscriberMatchesQuery(ana, '5511')).toBe(true);
    expect(subscriberMatchesQuery(ana, '2233')).toBe(true);
  });

  it('requires every token to match', () => {
    expect(subscriberMatchesQuery(ana, 'ana garcia')).toBe(true);
    expect(subscriberMatchesQuery(ana, 'ana perez')).toBe(false);
  });

  it('does not fuzzy-match very short tokens', () => {
    // "ojo" is one edit from "ana"? no — but guards against loose 3-char noise.
    expect(subscriberMatchesQuery({ name: 'Ivan' }, 'ban')).toBe(false);
  });
});

describe('findSubscriberMatches', () => {
  const subscribers = [
    { checkInCode: '482913', name: 'José Ramírez', phoneNumber: '+52 55 1111 2222' },
    { checkInCode: '112233', name: 'Martha López', phoneNumber: '+52 55 4829 1300' },
    { checkInCode: '774829', name: 'Lucía Santos', phoneNumber: '+52 55 3333 4444' },
  ];

  it('ranks an exact phone ahead of partial phone matches', () => {
    expect(
      findSubscriberMatches(subscribers, '+52 55 4829 1300').map((subscriber) => subscriber.name),
    ).toEqual(['Martha López']);
  });

  it('finds normalized and one-edit names', () => {
    expect(findSubscriberMatches(subscribers, 'jose')[0]?.name).toBe('José Ramírez');
    expect(findSubscriberMatches(subscribers, 'marta')[0]?.name).toBe('Martha López');
  });

  it('matches across stored and typed phone formats', () => {
    const mixed = [
      { name: 'Ana Torres', phoneNumber: '5511223344' },
      { name: 'Beto Ruiz', phoneNumber: '+52 55 9988 7766' },
    ];

    // Stored bare, searched with a country code: used to return nothing at all,
    // because '5511223344'.includes('525511223344') is false.
    expect(findSubscriberMatches(mixed, '+52 55 1122 3344').map(({ name }) => name)).toEqual([
      'Ana Torres',
    ]);
    // And the reverse direction.
    expect(findSubscriberMatches(mixed, '5599887766').map(({ name }) => name)).toEqual([
      'Beto Ruiz',
    ]);
  });

  it('finds formatted phone digits but never check-in-code fragments', () => {
    expect(findSubscriberMatches(subscribers, '11112222')[0]?.name).toBe('José Ramírez');
    expect(findSubscriberMatches(subscribers, '7748')).toEqual([]);
    expect(findSubscriberMatches(subscribers, '774829')).toEqual([]);
  });

  it('requires two characters and caps the result list', () => {
    expect(findSubscriberMatches(subscribers, '4')).toEqual([]);
    expect(findSubscriberMatches(subscribers, '55', 2)).toHaveLength(2);
  });
});
