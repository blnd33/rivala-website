import { describe, expect, it } from 'vitest';
import { LOCALES } from '@rivala/shared';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import ckb from '../messages/ckb.json';
import kmr from '../messages/kmr.json';

type Messages = { [key: string]: string | Messages };
const FILES: Record<string, Messages> = { en, ar, ckb, kmr };

function flatten(o: Messages, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v]] : Object.entries(flatten(v, `${prefix}${k}.`)))),
  );
}

/** `{name}` and `{count, plural, …}` arguments a message expects. */
function placeholders(message: string) {
  return [...message.matchAll(/\{\s*([a-zA-Z_]\w*)\s*[,}]/g)].map((m) => m[1]).sort();
}

const english = flatten(en);

describe('message files', () => {
  it('has a file for every supported locale', () => {
    expect(Object.keys(FILES).sort()).toEqual([...LOCALES].sort());
  });

  for (const locale of ['ar', 'ckb', 'kmr']) {
    const messages = flatten(FILES[locale]);

    it(`${locale} has exactly the English keys`, () => {
      expect(Object.keys(messages).filter((k) => !(k in english))).toEqual([]);
      expect(Object.keys(english).filter((k) => !(k in messages))).toEqual([]);
    });

    it(`${locale} uses the same placeholders as English`, () => {
      const mismatched = Object.keys(english).filter(
        (k) => k in messages && placeholders(english[k]).join() !== placeholders(messages[k]).join(),
      );
      expect(mismatched).toEqual([]);
    });
  }
});
