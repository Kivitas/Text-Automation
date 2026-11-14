import { MemoryFact, Message } from '../types';

export class MemoryExtractor {
  /**
   * Scans a message for personal facts, pets, food, schedules, and preferences.
   */
  extractFacts(message: Message): Array<Omit<MemoryFact, 'id' | 'detectedAt'>> {
    const text = message.text.toLowerCase();
    const results: Array<Omit<MemoryFact, 'id' | 'detectedAt'>> = [];

    // 1. Pets detection (guard against bereavement/crisis contexts)
    const isBereavementOrCrisis = /\b(died|passed away|put down|euthanized|dead|funeral|surgery|vet emergency)\b/i.test(text);
    const petMatch = !isBereavementOrCrisis
      ? text.match(/(my dog|my cat|my puppy|my kitten|golden retriever|labrador|poodle|frenchie|corgi|cat named|dog named) ([a-zA-Z]+)/i)
      : null;
    if (petMatch && !/\b(died|passed|dead|sick)\b/i.test(petMatch[2])) {
      results.push({
        contactId: message.contactId,
        category: 'pet',
        fact: `Has a pet: ${petMatch[0]}`,
      });
    }

    // 2. Preferences (food, drinks, music, activities)
    const prefMatch = text.match(/(i love|i'm obsessed with|obsessed with|my favorite is|i really like|i drink|i usually get) ([a-zA-Z\s]{3,30})/i);
    if (prefMatch && prefMatch[2]) {
      const cleanItem = prefMatch[2].replace(/[.,!?;].*$/, '').trim();
      if (cleanItem.length > 2 && !['it', 'this', 'that', 'you'].includes(cleanItem)) {
        results.push({
          contactId: message.contactId,
          category: 'preference',
          fact: `Likes/Obsessed with: ${cleanItem}`,
        });
      }
    }

    // 3. Schedules & Plans
    const schedMatch = text.match(/(i work at|working until|heading to|traveling to|flying to|exam on|studying|graduating in) ([a-zA-Z0-9\s]{3,35})/i);
    if (schedMatch && schedMatch[2]) {
      const cleanSched = schedMatch[0].replace(/[.,!?;].*$/, '').trim();
      results.push({
        contactId: message.contactId,
        category: 'schedule',
        fact: cleanSched,
      });
    }

    // 4. Inside jokes / Nicknames
    const jokeMatch = text.match(/(our joke|call me|you always say|remember when) ([a-zA-Z0-9\s]{3,35})/i);
    if (jokeMatch) {
      results.push({
        contactId: message.contactId,
        category: 'inside_joke',
        fact: jokeMatch[0].trim(),
      });
    }

    return results;
  }
}

export const memoryExtractor = new MemoryExtractor();
