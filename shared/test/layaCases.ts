import type { Message } from '../types';
import fixtures from './layaCases.json';

export const layaCases = fixtures.map((fixture) => ({
  ...fixture,
  history: fixture.history.map((entry, index): Message => ({
    id: `fixture-${index}`,
    contactId: 'fixture-contact',
    platform: 'instagram',
    sender: entry.sender === 'me' ? 'me' : 'them',
    text: entry.text,
    status: 'received',
    timestamp: new Date(Date.now() - 60000).toISOString(),
  })),
}));
